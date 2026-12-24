import { buildSurvey, editorName, pdfPath } from './survey-editions.mjs';
import { surveyPage } from './survey-page.mjs';
import { validateSurvey } from './survey.mjs';
import { peoplePage, validatePeopleCoverage } from './people.mjs';
import { bibtexEntry } from './bibtex.mjs';
import { validateCatalog } from './validate-catalog.mjs';
import { catalogPage as renderCatalogPage } from './catalog-page.mjs';
import {
  validateNewsletter,
  newsletterIndex,
  newsletterIssue,
  newsletterFeed,
  newestIssues,
  issuePath,
} from './newsletter.mjs';
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const catalogLock = JSON.parse(await readFile('data/catalog.lock.json', 'utf8'));
for (const [file, hash] of Object.entries(catalogLock.files)) {
  if (
    createHash('sha256')
      .update(await readFile('data/' + file))
      .digest('hex') !== hash
  )
    throw new Error('Catalog checksum mismatch: ' + file);
}
const bibliography = JSON.parse(await readFile('data/catalog.json', 'utf8'));
const newsletter = JSON.parse(await readFile('data/newsletter.json', 'utf8'));
validateNewsletter(newsletter, bibliography);
const latestIssue = newestIssues(newsletter)[0];
validateCatalog(bibliography, JSON.parse(await readFile('data/reference-inventory.json', 'utf8')));
validateSurvey(
  await readFile('references/state-of-the-art.md', 'utf8'),
  JSON.parse(await readFile('data/reference-inventory.json', 'utf8')),
);
const research = bibliography.filter((r) => r.profile && r.category !== 'Industry platform');
const industry = bibliography.filter((r) => r.profile && r.category === 'Industry platform');
const records = bibliography.filter((r) => r.profile);
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const repo = 'https://github.com/sqpe-dev/catalog';
const nav = [
  ['/', 'Overview'],
  ['/learn/', 'Learn'],
  ['/survey/', 'Survey'],
  ['/systems/', 'Systems'],
  ['/research/', 'Research'],
  ['/benchmarks/', 'Benchmarks'],
  ['/people/', 'People'],
  ['/catalog/', 'Catalog'],
  ['/newsletter/', 'Newsletter'],
];
const paths = [];
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('public', 'dist', {
  recursive: true,
  filter: (source) => {
    if (/\.pdf$/i.test(source) || source.split('/').includes('.local-research'))
      throw new Error('Private research material in public assets: ' + source);
    return true;
  },
});
await cp('src/styles.css', 'dist/styles.css');
await cp('src/app.js', 'dist/app.js');
const survey = await buildSurvey();
const surveyPDF = 'https://sqpe.dev/' + pdfPath(survey.current.date);
const surveyLinks = `<link rel="stylesheet" href="/survey.css">
        <link rel="alternate" type="application/pdf" href="${surveyPDF}">
        <link rel="alternate" type="application/x-bibtex" href="/survey/survey.bib">
        <meta name="citation_title" content="${esc(survey.article.title)}">
        <meta name="citation_publication_date" content="${survey.current.date.replaceAll('-', '/')}">
        <meta name="citation_pdf_url" content="${surveyPDF}">`;
const label = (n, t) =>
  /* HTML */ `<span class="eyebrow"><span class="dot"></span>${n} / ${t}</span>`;
const origin = 'https://sqpe.dev';
const siteId = `${origin}/#website`;
function structuredData(title, desc, path) {
  if (path === '/404.html') return '';
  const url = origin + path;
  const record = records.find((r) => linkRecord(r) === path);
  const collection = [
    '/research/',
    '/systems/',
    '/benchmarks/',
    '/catalog/',
    '/newsletter/',
    '/people/',
  ].includes(path);
  const webpage = {
    '@type': collection ? 'CollectionPage' : 'WebPage',
    '@id': url + '#webpage',
    url,
    name: title,
    description: desc,
    inLanguage: 'en',
    isPartOf: { '@id': siteId },
  };
  const graph = [
    {
      '@type': 'WebSite',
      '@id': siteId,
      url: origin + '/',
      name: 'sqpe.dev',
      description: 'An independent field guide to semantic query processing.',
      inLanguage: 'en',
    },
    webpage,
  ];
  if (path === '/survey/') {
    webpage.mainEntity = {
      '@type': 'ScholarlyArticle',
      '@id': url + '#article',
      headline: survey.article.title,
      abstract: survey.article.abstract,
      inLanguage: 'en',
      datePublished: survey.editions[0].date,
      dateModified: survey.current.date,
      editor: survey.article.editors.map((e) => ({ '@type': 'Person', name: editorName(e) })),
      encoding: {
        '@type': 'MediaObject',
        contentUrl: surveyPDF,
        encodingFormat: 'application/pdf',
      },
      citation: survey.references.map((r) => r.url),
    };
  }
  if (record) {
    // The profile describes a source; it is not the source paper itself.
    webpage.about = {
      '@type': record.category === 'Industry platform' ? 'CreativeWork' : 'ScholarlyArticle',
      name: record.title,
      url: record.url,
    };
  }
  if (path !== '/') {
    const crumbs = [['/', 'Overview']];
    if (record)
      crumbs.push(
        record.category === 'Industry platform'
          ? ['/systems/', 'Systems']
          : ['/research/', 'Research'],
      );
    crumbs.push([path, record?.name || title]);
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': url + '#breadcrumb',
      itemListElement: crumbs.map(([p, name], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name,
        item: origin + p,
      })),
    });
    webpage.breadcrumb = { '@id': url + '#breadcrumb' };
  }
  return /* HTML */ `<script type="application/ld+json">
    ${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c')}
  </script>`;
}
function layout(title, desc, body, path, active = path) {
  return /* HTML */ `<!doctype html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        ${path === '/404.html' ? '<meta name="robots" content="noindex">' : ''}${structuredData(title, desc, path)}
        <meta name="theme-color" content="#2d4059" />
        <title>${esc(title)} — sqpe.dev</title>
        <meta name="description" content="${esc(desc)}" />
        <link rel="canonical" href="https://sqpe.dev${path}" />
        <meta property="og:site_name" content="sqpe.dev" />
        <meta property="og:locale" content="en_US" />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="${esc(title)} — sqpe.dev" />
        <meta property="og:description" content="${esc(desc)}" />
        <meta property="og:url" content="https://sqpe.dev${path}" />
        <meta property="og:image" content="https://sqpe.dev/social.svg" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="stylesheet" href="/styles.css" />
        ${path === '/survey/' ? surveyLinks : ''}
        <link
          rel="alternate"
          type="application/atom+xml"
          title="sqpe.dev updates"
          href="/feed.xml"
        />
        <script src="/app.js" defer></script>
        <link
          rel="alternate"
          type="application/atom+xml"
          title="SQPE newsletter"
          href="/newsletter/feed.xml"
        />
      </head>
      <body>
        <a class="skip" href="#main">Skip to content</a>
        <header>
          <div class="wrap header-inner">
            <a class="brand" href="/" aria-label="sqpe.dev home"
              ><img src="/favicon.svg" width="32" height="32" alt="" />sqpe<span>.dev</span></a
            ><button class="menu-toggle" aria-expanded="false" aria-controls="main-nav">
              Menu
            </button>
            <nav class="nav" id="main-nav" aria-label="Main navigation">
              ${nav.map(([url, name]) => /* HTML */ `<a href="${url}" ${active === url ? 'aria-current="page"' : ''}>${name}</a>`).join('')}
            </nav>
            <a class="header-action" href="${repo}">Contribute <span aria-hidden="true">↗</span></a>
          </div>
        </header>
        <main id="main">${body}</main>
        <footer>
          <div class="wrap footer-inner">
            <div>
              <a class="brand" href="/">sqpe<span>.dev</span></a>
              <div class="footer-copy">
                An independent field guide to semantic query processing.
              </div>
            </div>
            <div class="footer-links">
              <a href="/about/">Editorial policy</a><a href="/newsletter/">Newsletter</a
              ><a href="/updates/">Updates</a><a href="/catalog/">Open catalog ↗</a
              ><a href="${repo}">GitHub ↗</a>
            </div>
          </div>
        </footer>
      </body>
    </html>`;
}
async function page(path, title, desc, body, active) {
  const file =
    path === '/'
      ? 'dist/index.html'
      : path === '/404.html'
        ? 'dist/404.html'
        : `dist${path}index.html`;
  await mkdir(resolve(file, '..'), { recursive: true });
  await writeFile(file, layout(title, desc, body, path, active));
  if (path != '/404.html') paths.push(path);
}
const head = (num, cat, title, desc) =>
  /* HTML */ `<div class="page-head">
    ${label(num, cat)}
    <h1>${title}</h1>
    <p>${desc}</p>
  </div>`;
const tags = (r) =>
  /* HTML */ `<div class="tags">
    ${r.tags.map((t) => /* HTML */ `<span class="tag">${esc(t)}</span>`).join('')}
  </div>`;
const correctionLink = (r) =>
  repo +
  '/issues/new?template=correction.yml&record=' +
  encodeURIComponent(r.id + ' — https://sqpe.dev/catalog/#' + r.id);
const linkRecord = (r) => `/research/${r.id}/`;
function card(r, compare = false) {
  return /* HTML */ `<article
    class="record"
    data-record="${esc(r.id)}"
    data-category="${esc(r.category)}"
    data-year="${r.year}"
    data-search="${esc([r.name, r.title, r.summary, r.interface, ...r.tags].join(' ').toLowerCase())}"
  >
    <div class="record-type"><span>${esc(r.category)}</span><span>${r.year}</span></div>
    <h2><a href="${linkRecord(r)}">${esc(r.name)}</a></h2>
    <div class="paper-title">${esc(r.title)}</div>
    <p>${esc(r.summary)}</p>
    ${tags(r)}
    <div class="record-foot">
      <a href="${linkRecord(r)}">Read profile <span aria-hidden="true">↗</span></a
      >${compare ? /* HTML */ `<label><input type="checkbox" data-compare="${r.id}" aria-label="Compare ${esc(r.name)}" /> Compare</label>` : /* HTML */ `<span>${r.category === 'Industry platform' ? 'Vendor docs' : 'Primary source'}</span>`}
    </div>
  </article>`;
}
const diagram = /* HTML */ `<div
  class="diagram"
  role="img"
  aria-label="Conceptual query plan: a natural-language intent becomes semantic operators, an optimized plan, then SQL, retrieval and model execution, with quality checks."
>
  <div class="diagram-top mono"><span>INSIDE A SEMANTIC QUERY</span><span>FIG. 01</span></div>
  <div class="query-note">“Find papers that challenge<br />the conventional approach.”</div>
  <div class="plan-box">
    <span class="plan-symbol">σ</span>
    <div class="plan-copy">
      <strong>Describe the intent</strong><small>Declarative semantic operators</small>
    </div>
    <span class="plan-badge">QUERY</span>
  </div>
  <div class="plan-arrow">↓</div>
  <div class="plan-box optimizer">
    <span class="plan-symbol">⋈</span>
    <div class="plan-copy">
      <strong>Find a better plan</strong><small>Balance quality · cost · latency</small>
    </div>
    <span class="plan-badge">OPTIMIZER</span>
  </div>
  <div class="plan-arrow">↓</div>
  <div class="backends">
    <div class="backend">▤ &nbsp; SQL engine</div>
    <div class="backend">⌕ &nbsp; Retrieval</div>
    <div class="backend">✧ &nbsp; Models</div>
  </div>
  <div class="diagram-bottom mono">
    <span>EXECUTE → EVALUATE → REFINE</span><span>CONCEPTUAL VIEW</span>
  </div>
</div>`;
await page(
  '/',
  'Semantic Query Processing: Research, Systems & Fundamentals',
  'Explore the research, systems and ideas behind Semantic Query Processing Engines. An independent, cited guide to academia and industry.',
  /* HTML */ `<div class="wrap">
    <section class="hero">
      <div>
        ${label('THE FIELD GUIDE', 'FIRST EDITION · OCT 2026')}
        <h1>Semantic query<br /><em>processing.</em></h1>
        <p>
          Research, systems, and methods for querying structured and unstructured data with semantic
          operators.
        </p>
        <div class="actions">
          <a class="btn" href="/research/">Explore the research <span>↗</span></a
          ><a class="text-link" href="/learn/">Start with the fundamentals →</a>
        </div>
        <div class="hero-note">
          <span>↳ Primary sources, clearly cited</span><span>↳ Academia + industry</span>
        </div>
      </div>
      ${diagram}
    </section>
    <div class="stat-strip">
      <div class="eyebrow">COLLECTION OVERVIEW</div>
      <div><strong>${bibliography.length}</strong><span>catalog sources</span></div>
      <div><strong>${research.length}</strong><span>research profiles</span></div>
      <div><strong>${industry.length}</strong><span>industry platform profiles</span></div>
    </div>
    <p class="collection-note">
      Profiles cover a subset of the <a href="/catalog/">full catalog</a>, which includes research
      and product documentation.
      <a href="/catalog/?status=Metadata+pending+verification"
        >${bibliography.filter((r) => r.reviewStatus === 'Metadata pending verification').length}
        sources await metadata verification</a
      >; inclusion does not imply a full-paper review.
    </p>
    <section class="newsletter-home" aria-label="Latest newsletter">
      <div>
        <span class="eyebrow">LATEST NEWSLETTER · ${esc(latestIssue.date)}</span>
        <h2><a href="${issuePath(latestIssue)}">${esc(latestIssue.title)}</a></h2>
        <p>${esc(latestIssue.summary)}</p>
      </div>
      <a class="text-link" href="/newsletter/">Read the newsletter →</a>
    </section>
    <section class="section">
      <div class="section-head">
        <div>
          ${label('01', 'FIND YOUR STARTING POINT')}
          <h2>Explore the field</h2>
        </div>
        <p>Foundations, implementations, and current research.</p>
      </div>
      <div class="path-grid">
        <a class="path-card" href="/learn/"
          ><div class="card-top"><span>01 / THE FOUNDATIONS</span><span>↗</span></div>
          <h3>Foundations</h3>
          <p>
            What makes a query semantic? Learn the operators, architecture, and trade-offs that
            define an SQPE.
          </p>
          <div class="card-bottom">Read the field guide →</div></a
        ><a class="path-card" href="/systems/"
          ><div class="card-top"><span>02 / THE LANDSCAPE</span><span>↗</span></div>
          <h3>Systems</h3>
          <p>
            Navigate research engines and industry platforms. Compare interfaces, approaches, and
            evidence.
          </p>
          <div class="card-bottom">Browse the systems →</div></a
        ><a class="path-card" href="/research/"
          ><div class="card-top"><span>03 / THE LITERATURE</span><span>↗</span></div>
          <h3>Research</h3>
          <p>
            A searchable library of foundational papers and emerging work, with context and primary
            sources.
          </p>
          <div class="card-bottom">Open the library →</div></a
        >
      </div>
    </section>
    <section class="section">
      <div class="section-head">
        <div>
          ${label('02', 'ON THE READING DESK')}
          <h2>Selected reading</h2>
        </div>
        <a class="text-link" href="/research/">All research ↗</a>
      </div>
      <div class="reading-grid">
        <div class="feature">
          <div>
            ${label('FOUNDATIONAL READING', '2024')}
            <h3>Semantic operators as<br />a declarative abstraction</h3>
            <p>
              LOTUS makes natural-language operations part of a declarative data model—and asks how
              to execute them efficiently.
            </p>
          </div>
          <a class="text-link" href="/research/lotus/">Explore LOTUS →</a>
        </div>
        <div>
          ${['docetl', 'kalypso', 'run-to-run-variance']
            .map((id) => {
              const r = records.find((x) => x.id === id);
              return /* HTML */ `<a class="mini-row" href="${linkRecord(r)}"
                ><span class="mini-year mono">${r.year}</span>
                <div>
                  <h3>${esc(r.name)}</h3>
                  <p>
                    ${id === 'docetl' ? 'Rewriting document workflows into better execution plans.' : id === 'kalypso' ? 'Bringing the query plan into the model-serving layer.' : 'Why repeated runs belong in the evaluation protocol.'}
                  </p>
                </div>
                <span>↗</span></a
              >`;
            })
            .join('')}
        </div>
      </div>
    </section>
    <section class="callout">
      <div>
        ${label('03', 'SCOPE AND EVIDENCE')}
        <h2>Scope and evidence</h2>
        <p>
          This is a curated first edition, not an exhaustive survey or a performance leaderboard.
          <a class="text-link" href="/about/">How we curate →</a>
        </p>
      </div>
      <ul>
        <li>Research claims link to the original publication.</li>
        <li>Vendor documentation is labeled separately.</li>
        <li>Record review does not mean independent reproduction.</li>
        <li>Corrections and additions are welcome on GitHub.</li>
      </ul>
    </section>
  </div>`,
);
function catalogPage(items, type) {
  const systems = type === 'systems';
  return /* HTML */ `<div class="wrap">
    ${head(systems ? '02' : '03', systems ? 'THE LANDSCAPE' : 'THE LITERATURE', systems ? 'Systems directory' : 'The research library.', systems ? 'Explore research engines alongside commercial AI-in-SQL platforms. Select up to three profiles to compare their approaches.' : 'A curated, searchable collection of semantic query processing research. Follow an idea to its source, then understand the limits of the evidence.')}
    <div class="notice">
      ${systems ? 'These systems have different goals and maturity levels. Comparison describes documented approaches; it does not rank performance.' : 'Source records and abstracts reviewed on October 23, 2026. Experiments have not been independently reproduced. Years refer to the initial cited record.'}
    </div>
    <section data-catalog>
      <div class="toolbar">
        <label class="search-wrap"
          ><span aria-hidden="true">⌕</span><span class="sr-only">Search ${type}</span
          ><input
            id="search"
            type="search"
            placeholder="Search by name, idea, operator…"
            autocomplete="off" /></label
        ><label
          ><span class="sr-only">Filter by year</span
          ><select id="year">
            <option value="all">All years</option>
            ${[...new Set(items.map((r) => r.year))]
              .sort()
              .reverse()
              .map((y) => /* HTML */ `<option>${y}</option>`)
              .join('')}
          </select></label
        ><label
          ><span class="sr-only">Sort records</span
          ><select id="sort">
            <option value="editorial">Editorial order</option>
            <option value="newest">Newest year first</option>
            <option value="name">Name A–Z</option>
          </select></label
        >
      </div>
      <div class="chips" aria-label="Filter by category">
        ${['All', ...new Set(items.map((r) => r.category))].map((c, i) => /* HTML */ `<button class="chip" data-filter="${esc(c)}" aria-pressed="${!i}">${c === 'All' ? 'All records' : c}</button>`).join('')}
      </div>
      <div class="results-label">
        <span id="result-count" role="status" aria-live="polite">${items.length} records</span
        ><a href="/catalog/">Full bibliography and downloads →</a>
      </div>
      <div class="catalog">${items.map((r) => card(r, systems)).join('')}</div>
      <div class="empty" hidden>
        <h3>No matching records.</h3>
        <p>Try a broader term or reset the filters.</p>
        <button class="btn secondary" id="reset">Reset filters</button>
      </div>
      ${systems ? '<div class="compare-bar" hidden><span id="compare-status" role="status">0 selected</span><div><button class="clear" id="clear-compare">Clear</button> <button id="show-compare">Compare selected ↓</button></div></div><section class="compare-area" id="comparison" hidden tabindex="-1" aria-label="System comparison"><h2>Side by side.</h2><p class="caption">A comparison of documented approaches, not a performance ranking.</p><div class="table-scroll" id="comparison-table"></div></section>' : ''}
    </section>
  </div>`;
}
await page(
  '/research/',
  'Semantic Query Processing Research Library',
  'Browse papers on semantic query processing, LLM query optimization, semantic operators, and evaluation, with primary sources and evidence limitations.',
  catalogPage(research, 'research'),
);
await page(
  '/systems/',
  'Semantic Query Processing Engines & Systems',
  'Compare semantic query processing engines including LOTUS, Palimpzest, and DocETL with commercial AI-in-SQL platforms and their documented approaches.',
  catalogPage(
    records.filter((r) => ['Research engine', 'Industry platform'].includes(r.category)),
    'systems',
  ),
);
for (const r of records) {
  await page(
    linkRecord(r),
    `${r.name}: ${r.category === 'Industry platform' ? 'AI-in-SQL platform' : r.category.toLowerCase()} profile`,
    r.summary,
    /* HTML */ `<div class="wrap">
      <a class="back-link" href="${r.category === 'Industry platform' ? '/systems/' : '/research/'}"
        >← Back to ${r.category === 'Industry platform' ? 'systems' : 'research'}</a
      >${head(r.year, r.category, esc(r.name), esc(r.title))}
      <div class="details-layout">
        <article>
          <h2>What it contributes</h2>
          <p>${esc(r.summary)}</p>
          <h2>How to read the evidence</h2>
          <p>${esc(r.caveat)}</p>
          <div class="notice">
            ${r.reviewNote ? esc(r.reviewNote) : r.reviewStatus === 'Publication record checked' ? 'We checked the primary publication record and abstract. This profile summarizes author-reported work; it does not claim a full-paper audit, implementation audit, or independent reproduction.' : r.reviewStatus === 'Documentation checked' ? 'This profile is based on official product documentation. Features, availability and pricing can change; confirm requirements in the linked documentation before choosing a platform.' : esc(r.evidence)}
          </div>
          ${
            r.resources?.length
              ? /* HTML */ `<h2>Source materials</h2>
                  <ul>
                    ${r.resources.map((source) => /* HTML */ `<li><a class="text-link" href="${esc(source.url)}">${esc(source.label)} ↗</a></li>`).join('')}
                  </ul>`
              : ''
          }
          <h2>Explore the connections</h2>
          ${tags(r)}
          <ul>
            ${records
              .filter(
                (other) => other.id !== r.id && other.tags.some((tag) => r.tags.includes(tag)),
              )
              .sort(
                (a, b) =>
                  b.tags.filter((t) => r.tags.includes(t)).length -
                  a.tags.filter((t) => r.tags.includes(t)).length,
              )
              .slice(0, 3)
              .map(
                (other) =>
                  /* HTML */ `<li>
                    <a class="text-link" href="${linkRecord(other)}">${esc(other.name)}</a> —
                    ${esc(other.interface)}
                  </li>`,
              )
              .join('')}
          </ul>
          <div class="actions">
            <a class="text-link" href="/research/?q=${encodeURIComponent(r.tags[0])}"
              >Related research →</a
            ><a class="text-link" href="${esc(correctionLink(r))}">Suggest a correction ↗</a>
          </div>
        </article>
        <aside class="metadata">
          <dl>
            <dt>Source type</dt>
            <dd>
              ${r.category === 'Industry platform' ? 'Official product documentation' : 'Research publication / arXiv record'}
            </dd>
            <dt>Interface / focus</dt>
            <dd>${esc(r.interface)}</dd>
            <dt>Evidence</dt>
            <dd>${esc(r.evidence)}</dd>
            <dt>Last checked</dt>
            <dd><time datetime="${r.verifiedDate}">${esc(r.verifiedDate)}</time></dd>
            <dt>Catalog year</dt>
            <dd>
              ${r.year}${r.category === 'Industry platform' ? ' · documentation review' : ' · initial cited record'}
            </dd>
          </dl>
          <a class="btn" href="${esc(r.url)}"
            >Read ${r.category === 'Industry platform' ? 'documentation' : 'original paper'} ↗</a
          >
        </aside>
      </div>
    </div>`,
    r.category === 'Industry platform' ? '/systems/' : '/research/',
  );
}
const operators = [
  [
    'Filter',
    'Keep records that satisfy a natural-language condition. Example: reviews describing a battery failure.',
    'lotus',
  ],
  [
    'Map / extract',
    'Derive a typed field from content. Example: extract the failed component from each support ticket.',
    'docetl',
  ],
  [
    'Classify',
    'Assign labels from a defined set. Example: route a request to billing, delivery, or technical support.',
    'lotus',
  ],
  [
    'Join',
    'Match records by a semantic relationship. Example: connect product claims with supporting passages.',
    'semjoin',
  ],
  [
    'Rank',
    'Order records by an expressed criterion. Example: prioritize the most actionable customer complaints.',
    'llm-order-by',
  ],
  [
    'Aggregate / reduce',
    'Combine information across records or groups. Example: summarize recurring causes of delivery delays.',
    'palimpzest',
  ],
];
await page(
  '/learn/',
  'What Is Semantic Query Processing? Operators & Query Plans',
  'Learn how semantic query processing engines use model-backed filters, joins, extraction, ranking, and aggregation, and how to evaluate quality, cost, and latency.',
  /* HTML */ `<div class="wrap">
    ${head('01', 'THE FOUNDATIONS', 'Semantic query processing: an introduction', 'A practical introduction to semantic query processing: what changes when the database can ask a model, and why the query plan still matters.')}
    <div class="article-layout">
      <nav class="toc" aria-label="On this page">
        <span class="eyebrow">IN THIS GUIDE</span
        ><a href="#definition">01 · The working definition</a
        ><a href="#operators">02 · The operators</a><a href="#plan">03 · The query plan</a
        ><a href="#tradeoffs">04 · The trade-offs</a
        ><a href="#evaluation">05 · Evaluate carefully</a><a href="#reading">06 · Reading path</a>
      </nav>
      <article class="article">
        <section id="definition">
          <h2>What is an SQPE?</h2>
          <p>
            A Semantic Query Processing Engine extends a declarative data interface with operations
            that interpret meaning using learned models. You describe a task—filter, match, extract,
            rank, or summarize—and the engine chooses an execution strategy. SQL, dataframe APIs,
            and declarative pipelines can all serve as the interface.
          </p>
          <p>
            That is this site's working definition, not a formal industry standard.
            <a href="/research/lotus/">LOTUS</a>, <a href="/research/uqe/">UQE</a>, and
            <a href="/research/palimpzest/">Palimpzest</a> illustrate different approaches. The
            common systems question is how to make expensive, imperfect model-backed operations
            composable and efficient.
          </p>
          <div class="notice">
            Scope: modern model-backed data processing. RDF/SPARQL and ontology-based “semantic
            queries” are a different, related tradition. Text-to-SQL generates queries; an SQPE
            executes semantic operations inside a query or pipeline. Retrieval can be part of that
            execution.
          </div>
        </section>
        <section id="operators">
          <h2>Six useful operator concepts.</h2>
          <p>
            There is no universal operator vocabulary. These six concepts are an entry point;
            individual systems combine or divide them differently.
          </p>
          <div class="operator-grid">
            ${operators
              .map(
                ([n, d, id]) =>
                  /* HTML */ `<div class="operator">
                    <b>${n}</b>
                    <p>${d}</p>
                    <p><a href="/research/${id}/">Research example ↗</a></p>
                  </div>`,
              )
              .join('')}
          </div>
        </section>
        <section id="plan">
          <h2>Logical and physical query plans</h2>
          <p>
            Consider a collection of product reviews. A conventional predicate can restrict the
            product and date range. A semantic predicate can then ask whether each remaining review
            describes a safety concern.
          </p>
          <pre class="code"><code>-- Illustrative pseudocode, not portable SQL
SELECT product_id, review_text
FROM reviews
WHERE review_date &gt;= '2026-01-01'
  AND SEMANTIC_FILTER(
    review_text,
    'Describes a product safety concern'
  );</code></pre>
          <p class="caption">
            This example explains the operator boundary. Consult a system's documentation for
            executable syntax.
          </p>
          <p>
            A naive plan sends every row to a large model. An optimizer may first apply inexpensive
            relational predicates, reuse results, batch requests, or route suitable records through
            a cheaper proxy. Each choice changes cost and may affect answer quality.
            <a href="/research/plop/">PLOP</a> studies semantic-operator placement;
            <a href="/research/fast-semantic-filtering/">Fast semantic filtering</a> studies
            adaptive filtering strategies.
          </p>
          <h3>From logical intent to physical choices</h3>
          <ol>
            <li>
              <strong>Parse the request.</strong> Separate ordinary relational operations from
              semantic tasks.
            </li>
            <li>
              <strong>Construct a logical plan.</strong> Represent dependencies, inputs, output
              types, and task instructions.
            </li>
            <li>
              <strong>Choose a physical plan.</strong> Select models, access paths, batching
              strategies, and execution order.
            </li>
            <li>
              <strong>Execute and measure.</strong> Track latency, model calls, tokens, failures,
              and output quality.
            </li>
            <li>
              <strong>Validate the result.</strong> Inspect evidence, assess errors, and retain
              provenance for repeated runs.
            </li>
          </ol>
          <p>
            This is a conceptual architecture, not a claim that every listed system implements each
            layer. <a href="/research/kalypso/">Kalypso</a> explores how a serving layer can also
            exploit the query plan.
          </p>
        </section>
        <section id="tradeoffs">
          <h2>Optimization objectives and correctness</h2>
          <p>
            Traditional relational rewrites are judged by whether they preserve query semantics.
            With model-backed operators, changing the model, prompt, batch context, or candidate set
            can change the answer. “Faster” is meaningful only alongside an explicitly measured
            quality target.
          </p>
          <h3>Cost and latency are different</h3>
          <p>
            A smaller token bill does not necessarily produce a faster query. Concurrency, serving
            queues, network overhead, and cache behavior all matter. Report both end-to-end time and
            resource consumption, with model versions and configuration.
          </p>
          <h3>A proxy is not the oracle</h3>
          <p>
            A cheap classifier or embedding model can avoid some expensive calls. But pruning can
            miss relevant records. Distinguish guarantees of agreement with a reference model from
            correctness against human labels. <a href="/research/semviews/">SemViews</a> illustrates
            this distinction in reuse and certification.
          </p>
          <h3>Context is part of the execution</h3>
          <p>
            Batching records together can reduce overhead while changing the information the model
            sees. Caching can save repeated work, but only under a valid key that accounts for the
            input, prompt, model, and relevant settings.
            <a href="/research/nousdb/">NousDB</a> studies token-aware execution;
            <a href="/research/relational-llm-optimization/">relational LLM optimization</a> studies
            prefix reuse.
          </p>
        </section>
        <section id="evaluation">
          <h2>Evaluate the entire answer.</h2>
          <p>
            An accurate operator does not automatically yield an accurate final result. Errors may
            compound across filters and joins; aggregates can hide item-level disagreements. An
            evaluation should connect the operator-level metric to the user's actual task.
          </p>
          <ul>
            <li>Fix a documented workload, dataset version, model, prompt, and budget.</li>
            <li>Report precision and recall where appropriate, alongside latency and cost.</li>
            <li>
              Repeat runs and inspect answer variability, rather than reporting a single execution.
            </li>
            <li>Record timeouts, invalid outputs, retries, and omitted results.</li>
            <li>Use held-out human labels or a justified reference, and state its limitations.</li>
          </ul>
          <p>
            Start with <a href="/research/sembench/">SemBench</a> for end-to-end workloads,
            <a href="/research/lrobench/">LROBench</a> for a relational-operator view,
            <a href="/research/uda-bench/">UDA-Bench</a> for document analytics against annotated
            relational views, and
            <a href="/research/run-to-run-variance/">Same Query, Different Answer</a> for
            reproducibility. These are complementary perspectives, not interchangeable scorecards.
          </p>
        </section>
        <section id="reading">
          <h2>A reading path through the field.</h2>
          <ol>
            <li>
              <a href="/research/suql/">SUQL</a> — understand the structured/unstructured boundary.
            </li>
            <li>
              <a href="/research/lotus/">LOTUS</a> — see semantic operations as a declarative
              abstraction.
            </li>
            <li>
              <a href="/research/palimpzest/">Palimpzest</a> and
              <a href="/research/docetl/">DocETL</a> — examine pipeline optimization.
            </li>
            <li>
              <a href="/research/plop/">PLOP</a> and
              <a href="/research/llm-order-by/">LLM ORDER BY</a> — explore physical planning
              choices.
            </li>
            <li>
              <a href="/benchmarks/">Benchmarks and evaluation</a> — decide what evidence a system
              comparison needs.
            </li>
          </ol>
        </section>
      </article>
    </div>
  </div>`,
);
const benchmarkGroups = [
  {
    id: 'engine',
    title: 'Engine and operator benchmarks',
    description:
      'Workloads for evaluating semantic operators, document analytics, and query execution. Their schemas, labels, and operator coverage differ.',
  },
  {
    id: 'generation',
    title: 'Query-generation benchmarks',
    description:
      'Evaluate the translation of a request into SQL with AI functions or vector search. These measure a different stage from engine execution.',
  },
  {
    id: 'adjacent',
    title: 'Adjacent analytical workloads',
    description:
      'Broader tasks that combine database access with external evidence and agent coordination.',
  },
  {
    id: 'methodology',
    title: 'Evaluation methodology',
    description:
      'Studies of scoring and reproducibility. These inform experimental design; they are not interchangeable with benchmark workloads.',
  },
];
await page(
  '/benchmarks/',
  'Semantic Query Processing Benchmarks & Evaluation',
  'Benchmarks for semantic query engines, document analytics, query generation, and related evaluation methodology.',
  /* HTML */ `<div class="wrap">
    ${head('04', 'MEASUREMENT & EVIDENCE', 'Benchmarks and evaluation', 'Choose a benchmark for the question being evaluated: operator quality, end-to-end execution, query generation, or reproducibility.')}
    <nav class="chips" aria-label="Benchmark sections">
      ${benchmarkGroups.map((g) => /* HTML */ `<a class="chip" href="#${g.id}">${esc(g.title)}</a>`).join('')}
    </nav>
    <div class="notice">
      SemBench, LROBench, and UDA-Bench provide complementary views of semantic data processing.
      Shelob adds a focused join-scaling workload. Query-generation benchmarks and methodology
      studies are listed separately below.
    </div>
    ${benchmarkGroups
      .map(
        (g) =>
          /* HTML */ `<section
            class="section benchmark-section"
            id="${g.id}"
            aria-labelledby="${g.id}-heading"
          >
            <div class="section-head">
              <div>
                <h2 id="${g.id}-heading">${esc(g.title)}</h2>
                <p>${esc(g.description)}</p>
              </div>
            </div>
            <div class="benchmark-list">
              ${research
                .filter((r) => r.benchmarkGroup === g.id)
                .map(
                  (r) =>
                    /* HTML */ `<article class="record">
                      <div>
                        <span class="eyebrow">${r.year} / ${esc(r.category)}</span>
                        <h3><a href="${linkRecord(r)}">${esc(r.name)}</a></h3>
                        <p class="caption">${esc(r.interface)}</p>
                      </div>
                      <div>
                        <p>${esc(r.summary)}</p>
                        <p class="caption">${esc(r.caveat)}</p>
                        <a class="text-link" href="${linkRecord(r)}">Source and context ↗</a>
                      </div>
                    </article>`,
                )
                .join('')}
            </div>
          </section>`,
      )
      .join('')}
    <div class="article-layout">
      <div class="eyebrow">COMPARISON PROTOCOL</div>
      <article class="article">
        <h2>What a credible result reports</h2>
        <div class="operator-grid">
          <div class="operator">
            <b>01 / Quality</b>
            <p>
              Task-specific metrics, label provenance, held-out data, and confidence intervals where
              justified.
            </p>
          </div>
          <div class="operator">
            <b>02 / Cost</b>
            <p>
              Model and token usage, pricing date, infrastructure, and whether setup or training
              costs are included.
            </p>
          </div>
          <div class="operator">
            <b>03 / Latency</b>
            <p>End-to-end runtime, concurrency, caching, retries, rate limits, and failures.</p>
          </div>
          <div class="operator">
            <b>04 / Reproducibility</b>
            <p>
              Dataset and code versions, model identifiers, prompts, repeated runs, and answer-level
              variability.
            </p>
          </div>
        </div>
        <h2>Interpreting comparisons</h2>
        <p>
          A benchmark result applies to a particular workload, artifact version, model, and
          execution configuration. Dataset counts and public releases can differ from a paper's
          experimental workload. Record these distinctions before comparing results.
        </p>
        <p>
          We have not rerun the systems under a common protocol. The catalog therefore describes
          benchmark scope and evidence rather than ranking reported speedups. See
          <a href="/research/run-to-run-variance/">Same Query, Different Answer</a> for repeated-run
          evaluation and <a href="/research/stochastic-shift/">The Stochastic Shift</a> for scoring
          SQL with AI operators.
        </p>
        <a class="btn" href="${repo}/issues/new?title=Reproduction%20report"
          >Propose a reproduction report ↗</a
        >
      </article>
    </div>
  </div>`,
);
await page(
  '/about/',
  'Editorial policy',
  'Scope, provenance, review standards and contribution policy for sqpe.dev.',
  /* HTML */ `<div class="wrap">
    ${head('05', 'ABOUT THE FIELD GUIDE', 'Editorial policy', 'sqpe.dev is an independent resource for understanding model-backed query processing across research and industry.')}
    <div class="article-layout">
      <nav class="toc" aria-label="On this page">
        <a href="#scope">Scope</a><a href="#evidence">Evidence standards</a
        ><a href="#independence">Editorial independence</a><a href="#contribute">Contribute</a>
      </nav>
      <article class="article">
        <section id="scope">
          <h2>A curated first edition.</h2>
          <p>
            This release covers a selected set of engines, optimization techniques, evaluation
            studies, and three commercial platforms. It is designed to grow into a comprehensive
            resource. It does not claim complete coverage of the field today.
          </p>
          <p>
            The supplied research survey seeded the discovery process. Published profiles were
            checked against primary publication records or official documentation. The full
            bibliography includes imported references labeled as pending metadata verification.
            Detailed profiles retain their separate review statements.
          </p>
        </section>
        <section id="evidence">
          <h2>Review standards</h2>
          <ul>
            <li>
              <strong>Primary source reviewed:</strong> the publication record and abstract were
              checked for identity and the summarized contribution. This is not a full-paper audit
              or independent replication.
            </li>
            <li>
              <strong>Vendor documentation reviewed:</strong> official documentation supports the
              product description. It does not establish independent performance evidence.
            </li>
            <li>
              <strong>Reproduced:</strong> reserved for a future report with code, environment,
              data, and results that readers can inspect. No current profile carries this status.
            </li>
          </ul>
          <p>
            Each profile has a source, review date, and caveat. Research years refer to the initial
            cited record; industry years refer to documentation review. Preprints can change. We
            avoid inferring peer review or venue acceptance from an arXiv listing.
          </p>
          <p>
            Review dates identify when sources were checked. Quantitative comparisons require a
            documented experimental setup; unsupported comparisons are excluded.
          </p>
        </section>
        <section id="independence">
          <h2>Authorship and competing interests</h2>
          <p>
            Inclusion is not an endorsement. Research and vendor claims are kept distinct, and
            related-work lists should represent competing approaches fairly. Contributor-authored
            work is eligible under the same evidence rules as other work.
          </p>
          <p>
            The bibliography includes papers coauthored by Oktie Hassanzadeh, including SemViews and
            Same Query, Different Answer. Readers should consider this authorship overlap when
            evaluating curation in this repository. Neither paper is presented as independently
            reproduced or ranked above competing work.
          </p>
          <h2>Privacy</h2>
          <p>
            The site uses Cloudflare Web Analytics to measure page views and browser performance.
            Search and comparison run in your browser. The site has no accounts, advertising, or
            model calls. The hosting provider may also process ordinary request logs. Following an
            external source takes you to that provider's site.
          </p>
        </section>
        <section id="contribute">
          <h2>Contributions and corrections</h2>
          <p>
            Open an issue or pull request with the primary source, a proposed description, the
            relevant operator or system family, and any limitations. For corrections, identify the
            exact profile and explain what the source supports. Suggestions are checked for scope
            and duplicates. Imported bibliography entries awaiting verification are labeled
            separately from reviewed profiles.
          </p>
          <div class="actions">
            <a class="btn" href="${repo}/issues/new/choose">Suggest a source or correction ↗</a
            ><a class="text-link" href="${repo}/blob/main/CONTRIBUTING.md">Contribution guide →</a>
          </div>
        </section>
      </article>
    </div>
  </div>`,
  null,
);
await page(
  '/updates/',
  'Release notes',
  'A public record of additions and corrections to the SQPE field guide.',
  /* HTML */ `<div class="wrap">
    ${head('06', 'THE CHANGELOG', 'Release history', 'Dated releases make it easier to understand what changed—and what has actually been checked.')}
    <div class="article">
      <article class="release" id="open-catalog">
        <time datetime="2026-10-23">OCTOBER 23, 2026</time>
        <h3>Open bibliography and public contributions</h3>
        <p>
          The full maintained bibliography is searchable, with explicit review status and BibTeX,
          CSV and JSON downloads. A public catalog repository holds source records, provenance,
          corrections and addition requests. Website builds pin a catalog commit.
        </p>
        <a href="/catalog/">Browse the catalog →</a>
      </article>
      <article class="release" id="benchmark-coverage">
        <time datetime="2026-10-23">OCTOBER 23, 2026</time>
        <h3>Expanded benchmark coverage</h3>
        <p>
          Added UDA-Bench, Shelob, Spider 2.0-AIFunc, VectorSQLBench, HybridDeepResearch, and The
          Stochastic Shift. Separated engine workloads, query-generation benchmarks, adjacent
          analytical tasks, and evaluation methodology. Documented differences between paper
          workloads and released artifacts.
        </p>
      </article>
      <article class="release">
        <time datetime="2026-10-23">OCTOBER 23, 2026 · v0.1.0</time>
        <h3>The first field guide.</h3>
        <p>
          Published 22 research profiles, three industry-platform profiles, a six-operator
          introduction, a searchable library, system comparison, and an evaluation guide. Checked
          primary records and corrected PLOP's title, iPDB's title, and LROBench's operator naming
          relative to the supplied survey.
        </p>
      </article>
      <div class="actions">
        <a class="text-link" href="/feed.xml">Subscribe via Atom →</a
        ><a class="text-link" href="${repo}/releases">GitHub releases ↗</a>
      </div>
      <div class="section">
        <h2>What comes next</h2>
        <p>
          Deeper paper reviews, reproducible examples, broader industry coverage, and executable
          benchmark reports. These are proposed directions, not completed features.
        </p>
      </div>
    </div>
  </div>`,
  null,
);

await cp('src/survey.css', 'dist/survey.css');
await page(
  '/survey/',
  survey.article.title,
  'A survey of semantic operators, query plans, inference costs, and evaluation in semantic query processing engines, with dated PDF editions and BibTeX citations.',
  surveyPage(survey, esc),
);

await page(
  '/newsletter/',
  'SQPE newsletter',
  'Dated research and industry updates on semantic query processing, with primary sources and an issue archive.',
  newsletterIndex(newsletter, esc),
);
for (const issue of newestIssues(newsletter))
  await page(
    issuePath(issue),
    issue.title,
    issue.summary,
    newsletterIssue(issue, newsletter, bibliography, esc),
    '/newsletter/',
  );
await writeFile('dist/newsletter/feed.xml', newsletterFeed(newsletter, esc));
await writeFile('dist/newsletter.json', JSON.stringify(newsletter, null, 2) + '\n');

await page(
  '/catalog/',
  'Open SQPE catalog',
  'The complete maintained SQPE bibliography, with review status, source links, downloads and public contributions.',
  renderCatalogPage({ bibliography, repo, catalogLock, esc, correctionLink, linkRecord }),
);
const csvValue = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
const csvFields = [
  'id',
  'title',
  'year',
  'publicationDate',
  'publicationDateSource',
  'url',
  'sourceType',
  'relevance',
  'reviewStatus',
  'verifiedDate',
  'evidence',
];
await writeFile(
  'dist/catalog.csv',
  csvFields.join(',') +
    '\n' +
    bibliography.map((r) => csvFields.map((k) => csvValue(r[k])).join(',')).join('\n') +
    '\n',
);
await writeFile(
  'dist/catalog.bib',
  bibliography.map((r) => bibtexEntry(r, catalogLock.commit)).join('\n\n') + '\n',
);
await page(
  '/404.html',
  'Page not found',
  'This page could not be found.',
  /* HTML */ `<div class="wrap">
    ${head('404', 'NOT FOUND', 'Page not found', 'This page is not in the current field guide. Try the research library or return to the overview.')}
    <div class="actions">
      <a class="btn" href="/">Back to overview →</a
      ><a class="text-link" href="/research/">Search the research →</a>
    </div>
  </div>`,
  null,
);
await writeFile('dist/catalog.json', JSON.stringify(bibliography, null, 2) + '\n');
await writeFile('dist/profiles.json', JSON.stringify(records, null, 2) + '\n');
await cp('data/catalog.lock.json', 'dist/catalog-version.json');
await cp('data/reference-inventory.json', 'dist/reference-inventory.json');
const peopleData = JSON.parse(await readFile('data/people.json', 'utf8'));
validatePeopleCoverage(peopleData, bibliography, catalogLock);
auditCoverage(newsletter, bibliography, peopleData, catalogLock);
await page(
  '/people/',
  'People',
  'People of SQPE: source-linked contributors, affiliations and publication statistics in semantic query processing.',
  peoplePage(peopleData),
);
await cp('data/people.json', 'dist/people/data.json');
await writeFile(
  'dist/robots.txt',
  'User-agent: *\nAllow: /\nSitemap: https://sqpe.dev/sitemap.xml\n',
);
const sitemapEntry = (path) => {
  const updated = path === '/survey/' ? `<lastmod>${survey.current.date}</lastmod>` : '';
  return `<url><loc>https://sqpe.dev${path}</loc>${updated}</url>`;
};
await writeFile(
  'dist/sitemap.xml',
  /* HTML */ `<?xml version="1.0" encoding="UTF-8"?><urlset
      xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
      >${paths.map(sitemapEntry).join('')}</urlset
    >`,
);
await writeFile(
  'dist/feed.xml',
  /* HTML */ `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"
      ><title>sqpe.dev updates</title><id>https://sqpe.dev/</id
      ><link href="https://sqpe.dev/feed.xml" rel="self" /><link
        href="https://sqpe.dev/updates/"
      /><updated>${latestIssue.date}T12:00:00Z</updated><author><name>sqpe.dev</name></author
      >${newestIssues(newsletter)
        .map(
          (i) =>
            `<entry><id>https://sqpe.dev${issuePath(i)}</id><title>${esc(i.title)}</title><link href="https://sqpe.dev${issuePath(i)}"/><updated>${i.date}T12:00:00Z</updated><summary>${esc(i.summary)}</summary></entry>`,
        )
        .join('')}<entry
        ><id>https://sqpe.dev/updates/#open-catalog</id
        ><title>Open bibliography and public contributions</title
        ><link href="https://sqpe.dev/catalog/" /><updated>2026-10-24T02:00:00Z</updated>
        <summary>
          Full maintained bibliography, explicit verification status, reusable exports and a public
          contribution workflow.
        </summary></entry
      ><entry
        ><id>https://sqpe.dev/updates/#benchmark-coverage</id
        ><title>Expanded benchmark coverage</title
        ><link href="https://sqpe.dev/benchmarks/" /><updated>2026-10-24T02:00:00Z</updated>
        <summary>
          Added UDA-Bench and five related records; separated engine workloads, query generation,
          adjacent tasks, and evaluation methodology.
        </summary></entry
      ><entry
        ><id>https://sqpe.dev/updates/#v0.1.0</id><title>v0.1.0 — The first field guide</title
        ><link href="https://sqpe.dev/updates/" /><updated>2026-10-23T23:00:00Z</updated>
        <summary>
          22 research records, three industry profiles, learning guides and source-backed system
          comparison.
        </summary></entry
      ></feed
    >`,
);
await writeFile(
  'dist/social.svg',
  /* HTML */ `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="#faf9f6" />
    <text x="80" y="110" font-family="Arial" font-size="36" fill="#2d4059">
      sqpe.dev / THE FIELD GUIDE
    </text>
    <text x="80" y="285" font-family="Georgia" font-size="85" fill="#2d4059">Semantic query</text>
    <text x="80" y="385" font-family="Georgia" font-size="85" fill="#64758b">processing.</text>
    <text x="80" y="530" font-family="Arial" font-size="26" fill="#58616e">
      Semantic Query Processing Engines · Research + Industry
    </text>
  </svg>`,
);
console.log(
  `Built ${paths.length} pages, 404, and ${bibliography.length} catalog records and ${records.length} profiles.`,
);
import { auditCoverage } from './coverage.mjs';
