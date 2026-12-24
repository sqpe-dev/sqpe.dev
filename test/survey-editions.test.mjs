import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, mkdir, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  articlePath,
  publicationPath,
  pdfPath,
  displayDate,
  surveyBibtex,
  numberArticle,
  validateArticleProposal,
  publishEdition,
  buildSurvey,
  revisionDate,
} from '../scripts/survey-editions.mjs';
import { surveyPage } from '../scripts/survey-page.mjs';

const read = (path) => readFile(path, 'utf8');
const json = async (path) => JSON.parse(await read(path));
const article = await json(articlePath);
const records = await json('data/catalog.json');
const people = await json('data/people.json');
const { editions, references } = await json(publicationPath);
const current = editions.at(-1);

test('the shared navigation, indexed survey, PDF archive and BibTeX agree', async () => {
  const pages = await readdir('dist', { recursive: true });
  for (const path of pages.filter((file) => file.endsWith('.html'))) {
    const html = await read(join('dist', path));
    assert.match(html, /href="\/survey\/"[^>]*>Survey<\/a>/);
  }
  const page = await read('dist/survey/index.html');
  assert.match(page, /href="\/survey\/" aria-current="page"/);
  const date = `<time datetime="${current.date}">${displayDate(current.date)}</time>`;
  assert.ok(page.includes('Last updated ' + date));
  const sitemap = await read('dist/sitemap.xml');
  assert.ok(sitemap.includes(`https://sqpe.dev/survey/</loc><lastmod>${current.date}</lastmod>`));
  const script = page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const graph = JSON.parse(script[1])['@graph'];
  const data = graph.find((g) => g.mainEntity).mainEntity;
  assert.equal(data['@type'], 'ScholarlyArticle');
  assert.deepEqual(
    data.editor.map((e) => e.name),
    article.editors.map((e) => e.given + ' ' + e.family),
  );
  assert.equal(data.author, undefined);
  assert.equal(data.dateModified, current.date);
  assert.equal(data.encoding.contentUrl, 'https://sqpe.dev/' + pdfPath(current.date));
  const urls = references.map((r) => r.url);
  assert.deepEqual(data.citation, urls);
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, anchor] of page.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(ids.includes(anchor), anchor);
  }
  for (const { id } of references) assert.ok(page.includes(`href="/catalog/#${id}"`));
  const bib = await read('dist/survey/survey.bib');
  assert.equal(bib, surveyBibtex(current));
  assert.ok(page.includes('data-copy-bibtex='));
  assert.match(bib, /editor = \{/);
  assert.doesNotMatch(bib, /author = /);
  for (const e of editions) {
    const file = pdfPath(e.date);
    assert.ok(page.includes(`href="/${file}"`));
    assert.deepEqual(await readFile('dist/' + file), await readFile(file));
    const citation = await read('dist/' + file.replace(/\.pdf$/, '.bib'));
    assert.equal(citation, surveyBibtex(e));
    assert.ok(citation.includes('date = {' + e.date + '}'));
    assert.ok(citation.includes('Last updated ' + displayDate(e.date)));
    assert.ok(citation.includes('https://sqpe.dev/' + file));
  }
});

test('article proposals preserve editors and references and require checked evidence', () => {
  const before = structuredClone(article);
  const after = structuredClone(article);
  const source = references[0].url;
  const review = {
    before,
    after,
    operation: 'site',
    checked: new Set([source]),
    records,
    people,
    report: { status: 'unchanged', summary: 'No revision.', sources: [] },
  };
  const validate = (changes = {}) => validateArticleProposal({ ...review, ...changes });
  validate();
  after.abstract += ' Revised.';
  assert.throws(() => validate(), /article status/);
  review.report.status = 'updated';
  assert.throws(() => validate(), /primary evidence/);
  review.report.sources.push(source);
  validate();
  assert.throws(() => validate({ checked: new Set() }), /Unchecked/);
  assert.throws(() => validate({ operation: 'newsletter' }), /Newsletter/);
  after.editors.push({ given: 'Second', family: 'Editor' });
  assert.throws(() => validate(), /Editor changes/);
  after.editors.pop();
  const section = after.sections.pop();
  assert.throws(() => validate(), /links/);
  after.sections.push(section);
  after.sections[0].blocks.push('Unknown reference [@no-such-work].');
  assert.throws(() => validate(), /verified paper/);
  after.sections[0].blocks.pop();
  const ref = references.at(-1);
  const short = JSON.parse(JSON.stringify(before).replaceAll('[@' + ref.id + ']', ''));
  assert.throws(() => validate({ after: short }), /citation removed/);
  assert.throws(() => validate({ before: short }), /checked evidence/);
  review.checked.add(ref.url);
  review.report.sources.push(ref.url);
  validate({ before: short });
  after.sections[0].blocks.push('Manual numbering [1].');
  assert.throws(() => numberArticle(after), /catalog IDs/);
});

test('reviews append fixed editions, preserving past editors and revision dates', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'sqpe-editions-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'survey'));
  const save = (file, value) => writeFile(join(root, file), JSON.stringify(value));
  await save(publicationPath, { editions: [], references: [] });
  await save(articlePath, article);
  const calls = [];
  const render = ({ date, label, revised }) => {
    calls.push([label, revised]);
    return Buffer.from('%PDF-1.4\n' + date + '\n%%EOF\n');
  };
  const publish = (date, overrides = {}) =>
    publishEdition({ root, article, records, people, render, date, ...overrides });
  const first = '2026-12-29';
  const second = '2027-01-01';
  const third = '2027-01-05';
  await assert.rejects(publish('2026-02-30'), /Invalid edition/);
  const invalid = { render: () => Buffer.from('html') };
  await assert.rejects(publish(first, invalid), /Invalid survey PDF/);
  await publish(first);
  const initial = await readFile(join(root, pdfPath(first)));
  await publish(first);
  await publish(second);
  assert.deepEqual(calls, [
    [displayDate(first), displayDate(first)],
    [displayDate(second), displayDate(first)],
  ]);
  const edition = await buildSurvey(root);
  assert.equal(revisionDate(edition.editions), first);
  const html = surveyPage(edition, String);
  assert.match(html, /Reviewed, text unchanged/);
  assert.match(html, /Text last revised/);
  assert.ok(html.indexOf('id="editions"') < html.lastIndexOf(first));
  assert.ok(html.lastIndexOf(second) < html.lastIndexOf(first));
  await assert.rejects(publish(first), /backdate/);
  const revised = structuredClone(article);
  revised.editors.push({ given: 'A.', family: 'Smith' });
  await assert.rejects(publish(second, { article: revised }), /Cannot replace/);
  await save(articlePath, revised);
  await assert.rejects(buildSurvey(root));
  await publish(third, { article: revised });
  const next = await buildSurvey(root);
  assert.equal(revisionDate(next.editions), third);
  assert.equal(next.editions.length, 3);
  assert.match(surveyBibtex(next.current), / and Smith, A\./);
  assert.doesNotMatch(surveyBibtex(next.editions[0]), /Smith, A\./);
  assert.match(surveyPage(next, String), /Editors &nbsp;/);
  assert.deepEqual(await readFile(join(root, pdfPath(first))), initial);
  await writeFile(join(root, pdfPath(first)), 'wrong');
  await assert.rejects(buildSurvey(root), /checksum mismatch/);
  await writeFile(join(root, 'survey/editions/private.pdf'), 'private');
  await assert.rejects(buildSurvey(root), /Unlisted/);
});
