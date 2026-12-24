import {
  displayDate,
  editorName,
  pdfPath,
  revisionDate,
  surveyBibtex,
} from './survey-editions.mjs';

const time = (date) => `<time datetime="${date}">${displayDate(date)}</time>`;
const bibPath = (date) => `/survey/editions/${date}.bib`;

export function surveyPage({ article, editions, current, references }, esc) {
  const { title, editors, abstract, keywords, sections, disclosure } = article;
  const revised = revisionDate(editions);
  const bib = surveyBibtex(current);
  const pdf = '/' + pdfPath(current.date);
  const numbered = (text) =>
    esc(text)
      .replace(
        /\[(\d+)\]/g,
        '<a class="survey-ref" href="#ref-$1" aria-label="Reference $1">[$1]</a>',
      )
      .replace(/\^([a-z])\b/g, '<sup>$1</sup>');
  const renderBlock = (block, n) => {
    if (typeof block === 'string') return `<p>${numbered(block)}</p>`;
    if (block.heading) return `<h3>${n}.${block.number} &nbsp;${esc(block.heading)}</h3>`;
    if (block.code)
      return `<pre class="survey-code" tabindex="0" aria-label="Illustrative SQL"><code>${esc(block.code.join('\n'))}</code></pre>`;
    const rows = block.rows.map(([label, ...cells]) => {
      const values = cells.map((c) => `<td>${esc(c)}</td>`).join('');
      return `<tr><th scope="row">${esc(label)}</th>${values}</tr>`;
    });
    return `<div class="survey-table" tabindex="0" role="region" aria-label="Table ${block.number}">
        <table>
          <caption><strong>Table ${block.number}.</strong> ${esc(block.caption)}</caption>
          <thead><tr>${block.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${rows.join('')}</tbody>
        </table>
      </div>`;
  };
  const byline = editors.map((e) => {
    const name = esc(editorName(e));
    return e.personId ? `<a href="/people/#${e.personId}">${name}</a>` : name;
  });
  const links = sections.map(
    (s, i) => `<a href="#${s.id}"><span>${i + 1}</span>${esc(s.title)}</a>`,
  );
  const contents = `<a href="#abstract">Abstract</a>
    ${links.join('')}
    <a href="#references">References</a>
    <a href="#citation">Cite this survey</a>
    <a href="#editions">Edition history</a>`;
  const body = sections.map(
    (s, i) => `<section id="${s.id}">
          <h2><span>${i + 1}.</span> ${esc(s.title)}</h2>
          ${s.blocks.map((b) => renderBlock(b, i + 1)).join('\n')}
        </section>`,
  );
  const bibliography = references.map(
    (r, i) => `<li id="ref-${i + 1}"><span>[${i + 1}]</span>
            <div>${esc(r.authors)}. ${esc(r.year)}. <a href="${esc(r.url)}">${esc(r.title)}</a>.
              <a class="survey-record" href="/catalog/#${r.id}">Catalog</a></div>
            </li>`,
  );
  const history = editions.map((e, i) => {
    let status = 'First edition';
    if (i > 0) {
      const same = e.contentSha256 === editions[i - 1].contentSha256;
      status = same ? 'Reviewed, text unchanged' : 'Revised';
    }
    return `<li>
            ${time(e.date)}
            <span>${status}</span>
            <a href="/${pdfPath(e.date)}" download aria-label="Download PDF for ${displayDate(e.date)}">PDF</a>
            <a href="${bibPath(e.date)}" download aria-label="Download BibTeX for ${displayDate(e.date)}">BibTeX</a></li>`;
  });
  return `<div class="wrap survey">
    <div class="survey-heading">
      <p class="eyebrow">Survey article</p>
      <h1>${esc(title)}</h1>
      <div class="survey-credit">
        <p>${editors.length === 1 ? 'Editor' : 'Editors'} &nbsp;${byline.join(', ')}</p>
        <p>Last updated ${time(current.date)}</p>
        ${revised === current.date ? '' : `<p>Text last revised ${time(revised)}</p>`}
      </div>
      <div class="actions">
        <a class="btn" href="${pdf}" type="application/pdf">Read PDF <span aria-hidden="true">↗</span></a>
        <a class="text-link" href="#citation">Cite this survey</a>
        <a class="text-link" href="#editions">Edition history</a>
      </div>
    </div>
    <div class="survey-layout">
      <nav class="survey-contents" aria-label="Survey contents">
        <details open><summary>Contents</summary>${contents}</details>
      </nav>
      <article id="article" class="survey-text" aria-label="${esc(title)}">
        <section id="abstract">
          <h2>Abstract</h2>
          <p>${esc(abstract)}</p>
          <p class="survey-keywords"><strong>Keywords</strong> &nbsp;${keywords.map(esc).join(' · ')}</p>
        </section>
        ${body.join('\n')}
        <p class="survey-disclosure"><strong>Disclosure.</strong> ${esc(disclosure)}</p>
        <section id="references">
          <h2>References</h2>
          <ol>${bibliography.join('')}</ol>
        </section>
        <section id="citation" class="survey-citation">
          <h2>Cite this survey</h2>
          <p>${editors.map((e) => esc(editorName(e))).join(', ')} (${editors.length === 1 ? 'ed.' : 'eds.'}). ${current.date.slice(0, 4)}. <cite>${esc(title)}</cite>. sqpe.dev. Last updated ${time(current.date)}.</p>
          <pre><code>${esc(bib.trimEnd())}</code></pre>
          <div class="actions">
            <button type="button" class="btn" data-copy-bibtex="${esc(bib)}" hidden>Copy BibTeX</button>
            <a class="text-link" href="${bibPath(current.date)}" download>Download .bib</a>
          </div>
          <div class="bibtex-feedback" hidden><p role="status" aria-live="polite"></p>
            <label hidden>BibTeX for this edition<textarea readonly rows="9"></textarea></label>
          </div>
        </section>
        <section id="editions">
          <h2>Edition history</h2>
          <p>Each date identifies a fixed PDF and its citation. <a href="https://github.com/sqpe-dev/sqpe.dev/tree/main/survey/editions">Browse the archive on GitHub</a>.</p>
          <ol>${history.reverse().join('')}</ol>
        </section>
      </article>
    </div>
  </div>`;
}
