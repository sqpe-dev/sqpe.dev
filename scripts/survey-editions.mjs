import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, lstat, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { bibEscape } from './bibtex.mjs';

const site = fileURLToPath(new URL('../', import.meta.url));
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const hash = (data) => createHash('sha256').update(data).digest('hex');
export const articlePath = 'survey/article.json';
export const publicationPath = 'survey/publication.json';
export const pdfPath = (date) => `survey/editions/${date}.pdf`;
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
  url = {https://sqpe.dev/${pdfPath(date)}},
  note = {Last updated ${displayDate(date)}}
}
`;
}

// Resolve references in order of first mention. Both renderers consume the same numbered text.
export function numberArticle(article) {
  validateMetadata(article);
  assert.ok(isText(article.disclosure) && isText(article.abstract));
  assert.ok(article.keywords.length && article.keywords.every(isText));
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
  const fixed = ['main', 'main-nav', 'article', 'abstract', 'references', 'citation', 'editions'];
  const anchors = new Set(fixed);
  let table = 0;
  for (const section of sections) {
    assert.match(section.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(!anchors.has(section.id) && !/^ref-\d+$/.test(section.id));
    assert.ok(isText(section.title) && section.blocks.length, 'Invalid survey section');
    anchors.add(section.id);
    let sub = 0;
    section.blocks = section.blocks.map((block) => {
      if (typeof block === 'string') return number(block);
      if (isText(block.heading)) return { heading: block.heading, number: ++sub };
      if (block.code) {
        assert.ok(block.code.length);
        assert.ok(block.code.every((line) => isText(line) && line.length <= 77));
        return block;
      }
      assert.ok(isText(block.caption), 'Missing table caption');
      assert.ok(block.columns.length === 3 && block.columns.every(isText));
      assert.ok(block.rows.length);
      assert.ok(block.rows.every((row) => row.length === 3 && row.every(isText)));
      return { ...block, number: ++table };
    });
  }
  assert.ok(ids.length && sections.length, 'Empty survey');
  return { ids, article: { ...article, sections } };
}

function referencesFor(ids, records, people) {
  return ids.map((id) => {
    const record = records.find((r) => r.id === id);
    const work = people.works.find((w) => w.kind === 'paper' && w.catalogIds.includes(id));
    assert.ok(record?.verifiedDate && work, 'Survey needs a verified paper and byline: ' + id);
    assert.ok(isText(work.title) && work.authors.length);
    assert.ok(
      work.authors.every((a) => isText(a.name)),
      'Missing survey byline: ' + id,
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

export function validateArticleProposal(proposal) {
  const { before, after, report, operation, checked, records, people } = proposal;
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
      [record.url, ref.url, ...(record.aliases || [])].some((u) => report.sources.includes(u)),
      'New article reference needs checked evidence: ' + ref.id,
    );
  }
}

const contentHash = (article, references) => hash(JSON.stringify({ article, references }));
export function validateEditions(editions) {
  let previous = '';
  for (const edition of editions) {
    validateDate(edition.date);
    validateMetadata(edition);
    assert.ok(edition.date > previous, 'Edition dates must increase');
    assert.match(edition.pdfSha256, /^[a-f0-9]{64}$/);
    assert.match(edition.contentSha256, /^[a-f0-9]{64}$/);
    previous = edition.date;
  }
}
export function revisionDate(editions) {
  let i = editions.length - 1;
  while (i > 0 && editions[i - 1].contentSha256 === editions[i].contentSha256) i--;
  return editions[i].date;
}

function renderPDF(input) {
  return execFileSync(
    process.env.SURVEY_PYTHON || 'python3',
    [resolve(site, 'scripts/survey-pdf.py')],
    { input: JSON.stringify(input), maxBuffer: 10_000_000 },
  );
}

// Only a completed site review (or an explicit editorial release) may append to the archive.
export async function publishEdition(options) {
  const { date, article, records, people, root = site, render = renderPDF } = options;
  validateDate(date);
  const numbered = numberArticle(article);
  const references = referencesFor(numbered.ids, records, people);
  const manifest = resolve(root, publicationPath);
  const { editions } = await json(manifest);
  validateEditions(editions);
  const previous = editions.at(-1);
  const digest = contentHash(numbered.article, references);
  if (previous?.date === date) {
    assert.equal(previous.contentSha256, digest, 'Cannot replace an existing survey edition');
    const existing = await readFile(resolve(root, pdfPath(date)));
    assert.equal(hash(existing), previous.pdfSha256, 'Survey PDF checksum mismatch');
    return;
  }
  assert.ok(!previous || previous.date < date, 'Cannot backdate a survey edition');
  const { title, editors } = article;
  const revised = previous?.contentSha256 === digest ? revisionDate(editions) : date;
  const pdf = render({
    ...numbered.article,
    references,
    date,
    label: displayDate(date),
    revised: displayDate(revised),
    url: 'https://sqpe.dev/' + pdfPath(date),
  });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', 'Invalid survey PDF');
  assert.ok(pdf.subarray(-10).toString().includes('%%EOF'), 'Invalid survey PDF');
  const entry = { date, title, editors, contentSha256: digest, pdfSha256: hash(pdf) };
  const publication = { editions: [...editions, entry], references };
  await mkdir(resolve(root, 'survey/editions'), { recursive: true });
  await writeFile(resolve(root, pdfPath(date)), pdf, { flag: 'wx' });
  await writeFile(manifest, JSON.stringify(publication, null, 2) + '\n');
}

// A newsletter may update the catalog. Keep the edition's bibliography frozen with its PDF.
export async function buildSurvey(root = site) {
  const { editions, references } = await json(resolve(root, publicationPath));
  validateEditions(editions);
  const current = editions.at(-1);
  assert.ok(current, 'Publish the first survey edition before building');
  const { article, ids } = numberArticle(await json(resolve(root, articlePath)));
  const referenceIds = references.map((r) => r.id);
  assert.deepEqual(referenceIds, ids, 'Survey reference order changed');
  for (const r of references) assert.equal(new URL(r.url).protocol, 'https:');
  assert.deepEqual(current.editors, article.editors);
  assert.equal(current.title, article.title);
  const digest = contentHash(article, references);
  assert.equal(current.contentSha256, digest, 'Publish a new edition after editing the survey');
  const archive = resolve(root, 'survey/editions');
  const listed = editions.map((e) => e.date + '.pdf');
  assert.deepEqual((await readdir(archive)).sort(), listed, 'Unlisted or missing survey PDF');
  const out = resolve(root, 'dist/survey/editions');
  await mkdir(out, { recursive: true });
  for (const edition of editions) {
    const file = resolve(root, pdfPath(edition.date));
    assert.ok((await lstat(file)).isFile(), 'Expected a regular survey PDF');
    const pdf = await readFile(file);
    const error = 'Survey PDF checksum mismatch: ' + edition.date;
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', error);
    assert.equal(hash(pdf), edition.pdfSha256, error);
    await writeFile(resolve(out, edition.date + '.pdf'), pdf);
    await writeFile(resolve(out, edition.date + '.bib'), surveyBibtex(edition));
  }
  await writeFile(resolve(out, '../survey.bib'), surveyBibtex(current));
  return { article, editions, current, references };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await publishEdition({
    date: process.argv[2],
    article: await json(articlePath),
    records: await json('data/catalog.json'),
    people: await json('data/people.json'),
  });
}
