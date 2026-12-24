import assert from 'node:assert/strict';
import { renderPDF, latexSource } from './survey-latex.mjs';
import { equations, figureNames } from './survey-figures.mjs';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, lstat, readdir, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { bibEscape } from './bibtex.mjs';

const site = fileURLToPath(new URL('../', import.meta.url));
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const hash = (data) => createHash('sha256').update(data).digest('hex');
export const articlePath = 'survey/article.json';
export const publicationPath = 'survey/publication.json';
export const pdfPath = 'survey/survey.pdf';
export const historyUrl = 'https://github.com/sqpe-dev/sqpe.dev/commits/main/' + pdfPath;
const { foundations, checked: primarySources } = await json(resolve(site, 'survey/sources.json'));
export const displayDate = (date) =>
  new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(date + 'T12:00:00Z'));
export const editorName = (editor) => editor.given + ' ' + editor.family;
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
function validateDate(date) {
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/, 'Expected an ISO edition date');
  assert.equal(new Date(date).toISOString().slice(0, 10), date, 'Invalid edition date');
}
function validateMetadata({ title, editors }) {
  assert.ok(isText(title) && Array.isArray(editors) && editors.length, 'Missing survey metadata');
  for (const editor of editors) {
    assert.ok(isText(editor.given) && isText(editor.family), 'Missing editor name');
    if (editor.personId) assert.match(editor.personId, /^[a-z0-9-]+$/);
  }
}

export function surveyBibtex({ date, title, editors }) {
  return `@book{sqpe${date.replaceAll('-', '')},
  editor = {${editors.map((e) => bibEscape(e.family + ', ' + e.given)).join(' and ')}},
  title = {{${bibEscape(title)}}},
  publisher = {sqpe.dev},
  year = {${date.slice(0, 4)}},
  date = {${date}},
  url = {https://sqpe.dev/${pdfPath}},
  note = {Last updated ${displayDate(date)}}
}
`;
}

// Resolve references in order of first mention. Both renderers consume the same numbered text.
export function numberArticle(article) {
  validateMetadata(article);
  assert.ok(
    isText(article.disclosure) &&
      isText(article.aiDisclosure) &&
      isText(article.abstract) &&
      article.keywords.length &&
      article.keywords.every(isText),
  );
  const ids = [];
  function number(text) {
    assert.ok(isText(text) && !/\[\d+\]/.test(text), 'Use catalog IDs for survey citations');
    const result = text.replace(/\[@([a-z0-9-]+)\]/g, (_, id) => {
      if (!ids.includes(id)) ids.push(id);
      return '[' + (ids.indexOf(id) + 1) + ']';
    });
    assert.ok(!result.includes('[@'), 'Malformed survey citation');
    return result;
  }
  const sections = structuredClone(article.sections);
  const anchors = new Set([
    'main',
    'main-nav',
    'article',
    'abstract',
    'references',
    'citation',
    'history',
  ]);
  let table = 0,
    figure = 0,
    equation = 0;
  for (const section of sections) {
    assert.match(section.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(
      !anchors.has(section.id) &&
        !/^ref-\d+$/.test(section.id) &&
        isText(section.title) &&
        section.blocks.length,
      'Invalid survey section',
    );
    anchors.add(section.id);
    let sub = 0;
    section.blocks = section.blocks.map((block) => {
      if (typeof block === 'string') return number(block);
      if (isText(block.heading)) return { heading: block.heading, number: ++sub };
      if (block.figure) {
        assert.ok(figureNames.includes(block.figure) && isText(block.caption), 'Invalid figure');
        return { ...block, number: ++figure };
      }
      if (block.equation) {
        assert.ok(Object.hasOwn(equations, block.equation), 'Invalid equation');
        return { ...block, number: ++equation };
      }
      if (block.code) {
        assert.ok(
          block.code.length &&
            block.code.every((line) => isText(line) && line.length <= 56 && !/[\\\n\r]/.test(line)),
          'Invalid survey listing',
        );
        return block;
      }
      assert.ok(
        isText(block.caption) &&
          block.columns.length === 3 &&
          block.columns.every(isText) &&
          block.rows.length &&
          block.rows.every((row) => row.length === 3 && row.every(isText)),
        'Invalid survey table',
      );
      return { ...block, rows: block.rows.map((row) => row.map(number)), number: ++table };
    });
  }
  assert.ok(
    ids.length && sections.length && figure && table,
    'Survey needs references, figures and comparisons',
  );
  const prose = sections
    .flatMap((s) => s.blocks)
    .filter((b) => typeof b === 'string')
    .join(' ');
  for (const [kind, count] of [
    ['Figure', figure],
    ['Table', table],
  ]) {
    for (let i = 1; i <= count; i++)
      assert.ok(
        new RegExp(kind + ' ' + i + '\\b').test(prose),
        'Discuss ' + kind + ' ' + i + ' in the text',
      );
  }
  return { ids, article: { ...article, sections } };
}

function referencesFor(ids, records, people) {
  return ids.map((id) => {
    if (Object.hasOwn(foundations, id)) return { id, ...foundations[id] };
    const record = records.find((r) => r.id === id);
    const work = people.works.find((w) => w.kind === 'paper' && w.catalogIds.includes(id));
    assert.ok(
      record && work && (record.verifiedDate || primarySources[id] === work.url),
      'Survey needs a verified paper and byline: ' + id,
    );
    assert.ok(
      isText(work.title) && work.authors.length && work.authors.every((a) => isText(a.name)),
      'Missing survey reference metadata: ' + id,
    );
    assert.equal(new URL(work.url).protocol, 'https:');
    return {
      id,
      authors: work.authors.map((a) => a.name).join(', '),
      title: work.title,
      year: work.date.slice(0, 4),
      url: work.url,
    };
  });
}

export function validateArticleProposal({
  before,
  after,
  report,
  operation,
  checked,
  records,
  people,
}) {
  assert.ok(before && after, 'Missing public article');
  const changed = !isDeepStrictEqual(before, after);
  assert.ok(
    report?.summary?.trim() && Array.isArray(report.sources),
    'Missing public article review',
  );
  assert.equal(report.status, changed ? 'updated' : 'unchanged', 'Incorrect public article status');
  for (const url of report.sources) assert.ok(checked.has(url), 'Unchecked article source: ' + url);
  if (!changed) return;
  assert.equal(operation, 'site', 'Newsletter checks preserve the public article');
  assert.deepEqual(after.editors, before.editors, 'Editor changes require a separate revision');
  assert.equal(after.title, before.title, 'Title changes require a separate revision');
  assert.ok(report.sources.length, 'Article changes need primary evidence');
  const previous = numberArticle(before).ids;
  const current = numberArticle(after).ids;
  for (const block of before.sections.flatMap((s) => s.blocks).filter((b) => b.figure))
    assert.ok(
      after.sections.some((s) => s.blocks.some((b) => b.figure === block.figure)),
      'Preserve explanatory figures',
    );
  for (const section of before.sections)
    assert.ok(
      after.sections.some((s) => s.id === section.id),
      'Preserve existing survey links',
    );
  for (const id of previous) assert.ok(current.includes(id), 'Survey citation removed: ' + id);
  for (const ref of referencesFor(current, records, people)) {
    if (previous.includes(ref.id)) continue;
    const record = records.find((r) => r.id === ref.id);
    assert.ok(
      [record?.url, ref.url, ...(record?.aliases || [])].some((u) => report.sources.includes(u)),
      'New article reference needs checked evidence: ' + ref.id,
    );
  }
}

const contentHash = (article, references) => hash(JSON.stringify({ article, references }));
function validatePublication(current) {
  validateMetadata(current);
  for (const date of [current.published, current.date, current.revised]) validateDate(date);
  assert.ok(
    current.published <= current.revised && current.revised <= current.date,
    'Invalid survey dates',
  );
  for (const digest of [current.contentSha256, current.pdfSha256, current.texSha256])
    assert.match(digest, /^[a-f0-9]{64}$/);
}

function typesetting(article, references, current) {
  return {
    ...article,
    references,
    date: current.date,
    label: displayDate(current.date),
    revised: displayDate(current.revised),
  };
}

// Git records the history of a single stable file. Never import a PDF from a proposal.
export async function publishEdition({
  date,
  article,
  records,
  people,
  root = site,
  render = renderPDF,
}) {
  validateDate(date);
  const numbered = numberArticle(article);
  const references = referencesFor(numbered.ids, records, people);
  const manifest = resolve(root, publicationPath);
  const target = resolve(root, pdfPath);
  const { current: previous } = await json(manifest);
  if (previous) {
    validatePublication(previous);
    assert.ok(previous.date <= date, 'Cannot backdate the survey');
    assert.ok((await lstat(target)).isFile(), 'Expected a regular survey PDF');
    assert.equal(
      hash(await readFile(target)),
      previous.pdfSha256,
      'Existing survey PDF checksum mismatch',
    );
  }
  const digest = contentHash(numbered.article, references);
  const revised = previous?.contentSha256 === digest ? previous.revised : date;
  const current = {
    date,
    published: previous?.published || date,
    revised,
    title: article.title,
    editors: article.editors,
    contentSha256: digest,
  };
  const input = typesetting(numbered.article, references, current);
  const source = latexSource(input);
  assert.doesNotMatch(source, /sqpe\.dev/i, 'Keep the site address out of the PDF');
  current.texSha256 = hash(source);
  if (
    previous?.date === date &&
    current.texSha256 === previous.texSha256 &&
    previous.contentSha256 === digest
  )
    return;
  const pdf = render(input);
  assert.ok(
    pdf.subarray(0, 5).toString() === '%PDF-' && pdf.subarray(-16).toString().includes('%%EOF'),
    'Invalid survey PDF',
  );
  current.pdfSha256 = hash(pdf);
  const staging = await mkdtemp(resolve(root, 'survey/.publish-'));
  const tmp = resolve(staging, 'survey.pdf');
  const meta = resolve(staging, 'publication.json');
  try {
    await writeFile(tmp, pdf, { flag: 'wx' });
    await writeFile(meta, JSON.stringify({ current, references }, null, 2) + '\n', { flag: 'wx' });
    await rename(tmp, target);
    await rename(meta, manifest);
  } finally {
    await rm(staging, { force: true, recursive: true });
  }
}

// Ordinary builds are offline and use the reviewed PDF and its frozen reference list.
export async function buildSurvey(root = site) {
  const { current, references } = await json(resolve(root, publicationPath));
  validatePublication(current);
  const { article, ids } = numberArticle(await json(resolve(root, articlePath)));
  assert.deepEqual(
    references.map((r) => r.id),
    ids,
    'Survey reference order changed',
  );
  for (const r of references) assert.equal(new URL(r.url).protocol, 'https:');
  assert.deepEqual(current.editors, article.editors);
  assert.equal(current.title, article.title);
  assert.equal(
    current.contentSha256,
    contentHash(article, references),
    'Publish the edited survey',
  );
  assert.equal(
    current.texSha256,
    hash(latexSource(typesetting(article, references, current))),
    'Recompile the survey after a layout change',
  );
  const files = await readdir(resolve(root, 'survey'), { recursive: true });
  assert.deepEqual(
    files.filter((f) => /\.pdf$/i.test(f)),
    ['survey.pdf'],
    'Only the current survey PDF belongs in Git',
  );
  const file = resolve(root, pdfPath);
  assert.ok((await lstat(file)).isFile(), 'Expected a regular survey PDF');
  const pdf = await readFile(file);
  assert.ok(
    pdf.subarray(0, 5).toString() === '%PDF-' && hash(pdf) === current.pdfSha256,
    'Survey PDF checksum mismatch',
  );
  await mkdir(resolve(root, 'dist/survey'), { recursive: true });
  await writeFile(resolve(root, 'dist', pdfPath), pdf);
  await writeFile(resolve(root, 'dist/survey/survey.bib'), surveyBibtex(current));
  return { article, current, references };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await publishEdition({
    date: process.argv[2],
    article: await json(articlePath),
    records: await json('data/catalog.json'),
    people: await json('data/people.json'),
  });
}
