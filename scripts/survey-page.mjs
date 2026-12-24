import { equations, surveySvg } from './survey-figures.mjs';
import { displayDate, editorName, pdfPath, historyUrl, surveyBibtex } from './survey-editions.mjs';

const time = (date) => `<time datetime="${date}">${displayDate(date)}</time>`;

export function surveyPage({ article, current, references }, esc) {
  const { title, editors, abstract, keywords, sections, disclosure, aiDisclosure } = article;
  const { revised } = current;
  const bib = surveyBibtex(current);
  const pdf = '/' + pdfPath;
  const numbered = (text) =>
    text
      .split(/(\x60[^\x60]+\x60|\*[^*]+\*|\[\d+\])/g)
      .map((s, i) => {
        if (i % 2 === 0)
          return esc(s).replace(
            /\b(Figure|Table) (\d+)\b/g,
            (_, kind, n) =>
              `<a class="survey-crossref" href="#${kind === 'Figure' ? 'fig' : 'table'}-${n}">${kind} ${n}</a>`,
          );
        const inner = esc(s.slice(1, -1));
        if (s.startsWith('['))
          return `<a class="survey-ref" href="#ref-${inner}" aria-label="Reference ${inner}">[${inner}]</a>`;
        return s.startsWith('*') ? `<em>${inner}</em>` : `<code>${inner}</code>`;
      })
      .join('');
  const renderBlock = (block, n) => {
    if (typeof block === 'string') return `<p>${numbered(block)}</p>`;
    if (block.heading) return `<h3>${n}.${block.number} &nbsp;${esc(block.heading)}</h3>`;
    if (block.figure) return surveySvg(block, esc);
    if (block.equation)
      return `<div class="survey-equation" id="eq-${block.number}" role="math" tabindex="0"><span>${equations[block.equation].html}</span><span>(${block.number})</span></div>`;
    if (block.code)
      return `<pre class="survey-code" tabindex="0" aria-label="Illustrative SQL"><code>${esc(block.code.join('\n'))}</code></pre>`;
    return `<div class="survey-table" id="table-${block.number}" tabindex="0" role="region" aria-label="Table ${block.number}">
        <table>
          <caption><strong>Table ${block.number}.</strong> ${esc(block.caption)}</caption>
          <thead><tr>${block.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${block.rows.map(([label, ...cells]) => `<tr><th scope="row">${numbered(label)}</th>${cells.map((c) => `<td>${numbered(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>`;
  };
  const contents = `<a href="#abstract">Abstract</a>
    ${sections.map((s, i) => `<a href="#${s.id}"><span>${i + 1}</span>${esc(s.title)}</a>`).join('')}
    <a href="#references">References</a>
    <a href="#citation">Cite this survey</a>
`;
  return `<div class="wrap survey">
    <div class="survey-heading">
      <p class="eyebrow">Survey article</p>
      <h1>${esc(title)}</h1>
      <div class="survey-credit">
        <p>${editors.length === 1 ? 'Editor' : 'Editors'} &nbsp;${editors.map((e) => (e.personId ? `<a href="/people/#${e.personId}">${esc(editorName(e))}</a>` : esc(editorName(e)))).join(', ')}</p>
        <p>Last updated ${time(current.date)}</p>
        ${revised === current.date ? '' : `<p>Text last revised ${time(revised)}</p>`}
      </div>
      <div class="actions">
        <a class="btn" href="${pdf}" type="application/pdf">Read PDF <span aria-hidden="true">↗</span></a>
        <a class="text-link" href="#citation">Cite this survey</a>
        <a class="text-link" href="${historyUrl}">PDF history on GitHub</a>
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
        ${sections
          .map(
            (s, i) => `<section id="${s.id}">
          <h2><span>${i + 1}.</span> ${esc(s.title)}</h2>
          ${s.blocks.map((b) => renderBlock(b, i + 1)).join('\n')}
        </section>`,
          )
          .join('\n')}
        <p class="survey-disclosure"><strong>AI disclosure.</strong> ${esc(aiDisclosure)}</p>
        <p class="survey-disclosure"><strong>Editorial disclosure.</strong> ${esc(disclosure)}</p>
        <section id="references">
          <h2>References</h2>
          <ol>${references
            .map(
              (r, i) => `<li id="ref-${i + 1}"><span>[${i + 1}]</span>
            <div>${esc(r.authors)}. ${esc(r.year)}. <a href="${esc(r.url)}">${esc(r.title)}</a>.
              ${r.venue ? esc(r.venue) + '.' : `<a class="survey-record" href="/catalog/#${r.id}">Catalog</a>`}</div>
            </li>`,
            )
            .join('')}</ol>
        </section>
        <section id="citation" class="survey-citation">
          <h2>Cite this survey</h2>
          <p>${editors.map((e) => esc(editorName(e))).join(', ')} (${editors.length === 1 ? 'ed.' : 'eds.'}). ${current.date.slice(0, 4)}. <cite>${esc(title)}</cite>. sqpe.dev. Last updated ${time(current.date)}.</p>
          <pre><code>${esc(bib.trimEnd())}</code></pre>
          <div class="actions">
            <button type="button" class="btn" data-copy-bibtex="${esc(bib)}" hidden>Copy BibTeX</button>
            <a class="text-link" href="/survey/survey.bib" download>Download .bib</a>
          </div>
          <div class="bibtex-feedback" hidden><p role="status" aria-live="polite"></p>
            <label hidden>BibTeX for this edition<textarea readonly rows="9"></textarea></label>
          </div>
          <p class="survey-history">For an earlier version, select a revision in the <a href="${historyUrl}">GitHub history of survey.pdf</a>.</p>
        </section>
      </article>
    </div>
  </div>`;
}
