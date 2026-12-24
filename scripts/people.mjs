const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export function validatePeople(data) {
  const fail = (message) => {
    throw new Error('People: ' + message);
  };
  const ids = new Set();
  for (const p of data.people) {
    if (!/^[a-z0-9-]+$/.test(p.id) || ids.has(p.id) || !p.name) fail('invalid or duplicate person');
    ids.add(p.id);
  }
  const works = new Set(),
    urls = new Set(),
    credited = new Set();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.checkedDate)) fail('invalid check date');
  if (!data.classificationPolicy?.core || !data.classificationPolicy?.related)
    fail('missing classification policy');
  for (const w of data.works) {
    if (w.kind === 'paper') {
      if (!['core', 'related'].includes(w.originalScope)) fail('missing original scope');
      const review = w.classificationReview;
      if (w.scope !== w.originalScope && !review) fail('unreviewed classification change');
      if (
        review &&
        (review.scope !== w.scope ||
          !review.reason?.trim() ||
          !review.basis ||
          !/^\d{4}-\d{2}-\d{2}$/.test(review.checkedDate) ||
          review.checkedDate > data.checkedDate ||
          !review.source ||
          new URL(review.source).protocol !== 'https:')
      )
        fail('invalid classification review');
    }
    const canonical = w.url.replace(/v\d+$/, '');
    if (works.has(w.id) || urls.has(canonical)) fail('duplicate work');
    works.add(w.id);
    urls.add(canonical);
    if (
      !['core', 'related'].includes(w.scope) ||
      !w.title ||
      !w.topic ||
      !['paper', 'blog', 'post'].includes(w.kind)
    )
      fail('invalid work');
    if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(w.date) || w.date > data.checkedDate)
      fail('invalid work date');
    for (const url of [w.url, ...(w.affiliationSource ? [w.affiliationSource] : [])]) {
      if (new URL(url).protocol !== 'https:') fail('unsafe source URL');
    }
    if (!w.authors.length || new Set(w.authors.map((a) => a.personId)).size !== w.authors.length)
      fail('duplicate or missing authors');
    for (const a of w.authors) {
      if (!ids.has(a.personId) || !a.name || !Array.isArray(a.affiliations)) fail('unknown author');
      if (a.affiliations.length && !w.affiliationSource) fail('unsourced affiliation');
      credited.add(a.personId);
    }
  }
  if (credited.size !== ids.size) fail('person without a contribution');
}
export function validatePeopleCoverage(data, catalog, lock) {
  validatePeople(data);
  const expected = catalog
    .filter((r) => r.sourceType === 'Research paper')
    .map((r) => r.id)
    .sort();
  const actual = data.coverage.map((r) => r.catalogId).sort();
  if (data.catalogCommit !== lock.commit || JSON.stringify(expected) !== JSON.stringify(actual))
    throw new Error('People: catalog coverage is stale or incomplete');
  for (const row of data.coverage) {
    if (!['included', 'pending', 'excluded'].includes(row.status))
      throw new Error('People: invalid coverage status');
    if (
      row.status === 'included' &&
      !data.works.some((w) => w.id === row.workId && w.catalogIds.includes(row.catalogId))
    )
      throw new Error('People: coverage references missing work');
    if (row.status !== 'included' && !row.reason)
      throw new Error('People: missing exclusion reason');
  }
}
export function reconcilePeopleCoverage(data, catalog, lock) {
  const previous = new Map(data.coverage.map((row) => [row.catalogId, row]));
  const next = {
    ...data,
    catalogCommit: lock.commit,
    coverage: catalog
      .filter((record) => record.sourceType === 'Research paper')
      .map((record) =>
        previous.has(record.id)
          ? { ...previous.get(record.id), catalogTitle: record.title }
          : {
              catalogId: record.id,
              catalogTitle: record.title,
              status: 'pending',
              source: record.url,
              reason: 'Contributor metadata has not yet been reviewed for this catalog record.',
            },
      ),
  };
  validatePeopleCoverage(next, catalog, lock);
  return next;
}
export function peopleStats(data) {
  validatePeople(data);
  return data.people
    .map((p) => {
      const works = data.works.filter((w) => w.authors.some((a) => a.personId === p.id));
      const papers = works.filter((w) => w.kind === 'paper');
      return {
        ...p,
        works,
        papers: papers.length,
        core: papers.filter((w) => w.scope === 'core').length,
        related: papers.filter((w) => w.scope === 'related').length,
        writing: works.length - papers.length,
        fractional: papers.reduce((n, w) => n + 1 / w.authors.length, 0),
        latest: works
          .map((w) => w.date)
          .sort()
          .at(-1),
        topics: [...new Set(works.map((w) => w.topic))],
        affiliations: [
          ...new Set(works.flatMap((w) => w.authors.find((a) => a.personId === p.id).affiliations)),
        ],
        collaborators: [...new Set(works.flatMap((w) => w.authors.map((a) => a.personId)))].filter(
          (id) => id !== p.id,
        ),
      };
    })
    .sort((a, b) => b.core - a.core || a.name.localeCompare(b.name));
}
export function peoplePage(data) {
  const people = peopleStats(data),
    papers = data.works.filter((w) => w.kind === 'paper');
  const options = (values) =>
    [...new Set(values)]
      .sort()
      .map((v) => `<option>${esc(v)}</option>`)
      .join('');
  const leaders = people.filter((p) => p.core === people[0].core);
  return `<div class="wrap people-page">
    <div class="page-head"><span class="eyebrow">PEOPLE / RESEARCH & PRACTICE</span><h1>People of SQPE</h1><p>A source-linked directory of contributors to semantic query processing: the systems they study, the methods they develop, and the work they publish.</p></div>
    <div class="people-totals"><div><strong>${people.length}</strong><span>contributors</span></div><div><strong>${papers.length}</strong><span>research papers</span></div><div><strong>${data.works.length - papers.length}</strong><span>technical articles</span></div><div><strong>${papers.map((w) => w.date.slice(0, 4)).sort()[0]}–${papers
      .map((w) => w.date.slice(0, 4))
      .sort()
      .at(-1)}</strong><span>covered contributions</span></div></div>
    <section class="people-context" aria-labelledby="coverage"><h2 id="coverage">Explore documented contributions</h2><p>This directory accounts for every research-paper record in the pinned catalog: ${data.coverage.filter((r) => r.status === 'included').length} included, ${data.coverage.filter((r) => r.status === 'pending').length} unresolved and ${data.coverage.filter((r) => r.status === 'excluded').length} excluded. It also retains the separately reviewed MOAR paper and Quail article. Core SQPE research and related methods or background are counted separately, using the scope definitions below and source-backed corrections to the catalog’s classifications. Counts describe this collection, not a researcher’s complete publication record.</p><p><strong>Most core SQPE papers in this collection:</strong> ${leaders.map((p) => `<a href="#${p.id}">${esc(p.name)}</a>`).join(' and ')} (${people[0].core}${leaders.length > 1 ? ' each' : ''}). Use topics and the linked work to assess relevance to a research question. Publication volume does not measure research quality, individual contribution, or leadership.</p><p><a href="#methodology">Counting method and coverage</a> · <a href="/people/data.json">Download source data (JSON)</a> · Checked ${data.checkedDate}</p></section>
    <form class="people-controls" data-people-controls hidden role="search" aria-label="Find contributors"><label class="people-search">Search people, systems or work<input id="people-search" type="search" placeholder="Name, affiliation, paper title…"></label><label>Contributors with<select id="people-scope"><option value="all">Any covered contribution</option><option value="core">Core SQPE papers</option><option value="related">Related / background papers</option></select></label><label>Topic<select id="people-topic"><option value="all">All topics</option>${options(people.flatMap((p) => p.topics))}</select></label><label>Reported affiliation<select id="people-affiliation"><option value="all">All affiliations</option><option value="unknown">Not recorded</option>${options(people.flatMap((p) => p.affiliations))}</select></label><label>Order by<select id="people-sort"><option value="core">Most core SQPE papers</option><option value="papers">Most papers (all categories)</option><option value="related">Most related / background papers</option><option value="fractional">Fractional paper count</option><option value="latest">Latest contribution</option><option value="writing">Most technical articles</option><option value="name">Name A–Z</option></select></label><button type="reset" class="btn">Reset</button></form>
    <p id="people-count" role="status" aria-live="polite">${people.length} contributors</p><p id="people-empty" hidden>No contributors match these filters. Try a broader search or reset the filters.</p>
    <div class="people-grid">${people
      .map(
        (
          p,
        ) => `<article class="person" id="${p.id}" data-person data-name="${esc(p.name)}" data-search="${esc(
          [
            p.name,
            ...p.works.flatMap((w) => [
              w.id,
              w.title,
              ...w.authors.filter((a) => a.personId === p.id).map((a) => a.name),
            ]),
            ...p.affiliations,
            ...p.topics,
          ]
            .join(' ')
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
            .toLowerCase(),
        )}" data-topics="${esc(JSON.stringify(p.topics))}" data-affiliations="${esc(JSON.stringify(p.affiliations))}" data-core="${p.core}" data-related="${p.related}" data-papers="${p.papers}" data-fractional="${p.fractional}" data-latest="${p.latest}" data-writing="${p.writing}">
    <h2><a href="#${p.id}">${esc(p.name)}</a></h2>${p.identityNote ? `<p>${esc(p.identityNote)}</p>` : ''}<p class="person-affiliation">${esc(p.affiliations.join(' · ') || 'Affiliation not recorded')}<span>Affiliations reported in covered papers</span></p><p class="person-topics">${esc(p.topics.join(' / '))}</p><dl class="person-metrics"><div><dt>Core SQPE</dt><dd>${p.core}</dd></div><div><dt>Related</dt><dd>${p.related}</dd></div><div><dt>All papers</dt><dd>${p.papers}</dd></div><div><dt>Fractional</dt><dd>${p.fractional.toFixed(2)}</dd></div><div><dt>Articles</dt><dd>${p.writing}</dd></div></dl><p class="person-date">Latest covered contribution: <time datetime="${p.latest}">${p.latest}</time></p>
    <details><summary>Contributions & sources (${p.works.length})</summary><ul>${p.works
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((w) => {
        const a = w.authors.find((a) => a.personId === p.id);
        return `<li><a href="${esc(w.url)}">${esc(w.title)}</a><span>${w.kind === 'paper' ? (w.scope === 'core' ? 'Core SQPE paper' : 'Related / background paper') : 'Technical article'} · ${w.date}</span>${w.classificationReview ? `<small>Classification: ${esc(w.classificationReview.reason)} <a href="${esc(w.classificationReview.source)}">Source</a></small>` : ''}${a.affiliations.length ? `<small><a href="${esc(w.affiliationSource)}">Affiliation source</a>: ${esc(a.affiliations.join(' · '))}</small>` : a.affiliationNote ? `<small>${esc(a.affiliationNote)}</small>` : ''}</li>`;
      })
      .join(
        '',
      )}</ul><p class="person-colleagues">Coauthors in this collection: ${p.collaborators.map((id) => `<a href="#${id}">${esc(people.find((x) => x.id === id).name)}</a>`).join(', ')}.</p></details></article>`,
      )
      .join('')}</div>
    <section class="people-methodology" id="methodology"><h2>Counting method and coverage</h2><p>Each distinct paper counts once for every listed author. Preprint revisions are one work; the source links identify the version whose author list was checked. Fractional count assigns each author 1 divided by the number of authors on that paper. It describes team size, not the division of intellectual work. Fractional counts include all covered papers. Ties are ordered alphabetically. ${esc(data.classificationPolicy.core)} ${esc(data.classificationPolicy.related)} Classification is an editorial assessment of paper scope, not research quality or a person’s specialization. The directory retains the original classifications and records source-backed corrections independently of the pinned catalog. Classification notes appear beside reviewed contributions; they reflect abstract and publication-scope review, not full-paper validation.</p><p>Technical articles are counted separately from papers. Dates use the first preprint submission when available, otherwise the publication date reported by the source. Year-only and month-only dates retain that precision. Filters select people; their displayed counts always refer to the full collection. Coauthor links record shared authorship, not supervision or organizational relationships.</p><p>Author lists and publication metadata were retrieved from arXiv, publisher-deposited Crossref records, conference pages and paper author blocks. Affiliation sources are linked separately; an author without a recorded affiliation has not been assigned one by inference. This is a publication-record review, not a full-paper assessment, implementation audit or independent reproduction. Paper affiliations are historical; missing affiliations are left unrecorded. UC Berkeley department labels and MIT CSAIL are normalized to their parent universities. Aditya Parameswaran / Aditya G. Parameswaran and Fatma Ozcan / Fatma Özcan are reconciled across records; original author spellings remain in the data.</p><p>Coverage is pinned to catalog commit <code>${esc(data.catalogCommit.slice(0, 12))}</code>. Missing or incorrectly linked publications are recorded below and excluded from counts until resolved. Name variants are reconciled when supported by source context; identical names can still require further disambiguation. Social posts are not yet included. The directory links to primary sources. Copies of the cited papers remain outside the public archive.</p><details class="people-coverage"><summary>Catalog coverage audit (${data.coverage.length} records)</summary><ul>${data.coverage.map((r) => `<li><strong>${esc(r.status)}</strong> · ${r.source ? `<a href="${esc(r.source)}">${esc(r.catalogTitle)}</a>` : esc(r.catalogTitle)}${r.reason ? ` — ${esc(r.reason)}` : ''}${r.note ? ` — ${esc(r.note)}` : ''}</li>`).join('')}</ul></details><p><a href="https://github.com/sqpe-dev/sqpe.dev/issues/new">Suggest an addition or correction</a></p></section></div>`;
}
