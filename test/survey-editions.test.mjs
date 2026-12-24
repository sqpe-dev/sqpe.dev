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
  historyUrl,
} from '../scripts/survey-editions.mjs';
import { latexSource } from '../scripts/survey-latex.mjs';
import { surveyPage } from '../scripts/survey-page.mjs';

const read = (path) => readFile(path, 'utf8');
const json = async (path) => JSON.parse(await read(path));
const article = await json(articlePath);
const records = await json('data/catalog.json');
const people = await json('data/people.json');
const { current, references } = await json(publicationPath);

test('the shared navigation, indexed survey, PDF and BibTeX agree', async () => {
  const pages = (await readdir('dist', { recursive: true })).filter((file) =>
    file.endsWith('.html'),
  );
  for (const page of pages)
    assert.match(await read(join('dist', page)), /href="\/survey\/"[^>]*>Survey<\/a>/);
  const page = await read('dist/survey/index.html');
  assert.match(page, /href="\/survey\/" aria-current="page"/);
  assert.ok(
    page.includes(
      'Last updated <time datetime="' + current.date + '">' + displayDate(current.date) + '</time>',
    ),
  );
  assert.ok(
    (await read('dist/sitemap.xml')).includes(
      'https://sqpe.dev/survey/</loc><lastmod>' + current.date + '</lastmod>',
    ),
  );
  const graph = JSON.parse(
    page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1],
  )['@graph'];
  const data = graph.find((g) => g.mainEntity).mainEntity;
  assert.equal(data['@type'], 'ScholarlyArticle');
  assert.deepEqual(
    data.editor.map((e) => e.name),
    article.editors.map((e) => e.given + ' ' + e.family),
  );
  assert.equal(data.author, undefined);
  assert.equal(data.dateModified, current.date);
  assert.equal(data.encoding.contentUrl, 'https://sqpe.dev/' + pdfPath);
  assert.deepEqual(
    data.citation,
    references.map((r) => r.url),
  );
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, anchor] of page.matchAll(/href="#([^"]+)"/g))
    assert.ok(ids.includes(anchor), anchor);
  for (const { id, venue } of references)
    if (!venue) assert.ok(page.includes('href="/catalog/#' + id + '"'));
  const bib = await read('dist/survey/survey.bib');
  assert.equal(bib, surveyBibtex(current));
  assert.ok(page.includes('data-copy-bibtex='));
  assert.ok(page.includes('AI disclosure.') && page.includes(article.aiDisclosure));
  assert.match(article.aiDisclosure, /updated automatically/i);
  assert.match(bib, /editor = \{/);
  assert.doesNotMatch(bib, /^\s*(?:author|publisher)\s*=/im);
  assert.ok(page.includes('href="/' + pdfPath + '"'));
  assert.ok(page.includes('href="' + historyUrl + '"'));
  assert.doesNotMatch(page, /survey\/editions|\.pdf\?date=|\[@/);
  assert.deepEqual(await readFile('dist/' + pdfPath), await readFile(pdfPath));
  assert.ok(bib.includes('date = {' + current.date + '}'));
  assert.ok(bib.includes('Last updated ' + displayDate(current.date)));
  assert.ok(bib.includes('https://sqpe.dev/' + pdfPath));
  const blocks = article.sections.flatMap((s) => s.blocks);
  const figures = blocks.filter((b) => b.figure);
  assert.ok(figures.length > 0);
  assert.equal(page.match(/<figure id="fig-/g).length, figures.length);
  assert.equal(page.match(/role="math"/g).length, blocks.filter((b) => b.equation).length);
  assert.ok(page.includes('<code>COUNT(*)</code>'));
});

test('the PDF keeps the editor credit and AI disclosure in a first-page note without site branding', () => {
  const source = latexSource({
    ...numberArticle(article).article,
    references,
    label: displayDate(current.date),
    revised: displayDate(current.revised),
  });
  assert.doesNotMatch(source, /sqpe\.dev/i);
  const [front, body] = source.split('\\section{Introduction}');
  assert.ok(body);
  const [title, footnote] = front.split('\\footnotetext');
  assert.ok(footnote.includes('AI disclosure.') && footnote.includes(article.aiDisclosure));
  for (const editor of article.editors) {
    const name = editor.given + ' ' + editor.family;
    assert.ok(footnote.includes(name));
    assert.ok(!title.split('\\begin{document}')[1].includes(name));
  }
  assert.throws(() => numberArticle({ ...article, aiDisclosure: '' }));
});

test('article proposals preserve editors, sections and prior citations and require checked evidence', () => {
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
  validateArticleProposal(review);
  after.abstract += ' Revised.';
  assert.throws(() => validateArticleProposal(review), /article status/);
  review.report.status = 'updated';
  assert.throws(() => validateArticleProposal(review), /primary evidence/);
  review.report.sources.push(source);
  validateArticleProposal(review);
  assert.throws(() => validateArticleProposal({ ...review, checked: new Set() }), /Unchecked/);
  assert.throws(
    () => validateArticleProposal({ ...review, operation: 'newsletter' }),
    /Newsletter/,
  );
  after.editors.push({ given: 'Second', family: 'Editor' });
  assert.throws(() => validateArticleProposal(review), /Editor changes/);
  after.editors.pop();
  const section = after.sections.pop();
  assert.throws(() => validateArticleProposal(review), /links/);
  after.sections.push(section);
  after.sections[0].blocks.push('Unknown reference [@no-such-work].');
  assert.throws(() => validateArticleProposal(review), /verified paper/);
  after.sections[0].blocks.pop();
  const ref = references.at(-1);
  const short = JSON.parse(JSON.stringify(before).replaceAll('[@' + ref.id + ']', ''));
  assert.throws(() => validateArticleProposal({ ...review, after: short }), /citation removed/);
  assert.throws(() => validateArticleProposal({ ...review, before: short }), /checked evidence/);
  review.checked.add(ref.url);
  review.report.sources.push(ref.url);
  validateArticleProposal({ ...review, before: short });
  after.sections[0].blocks.push('Manual numbering [1].');
  assert.throws(() => numberArticle(after), /catalog IDs/);
});

test('reviews replace one PDF, preserve the original publication date and track revisions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'sqpe-editions-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'survey'));
  const save = (file, value) => writeFile(join(root, file), JSON.stringify(value));
  await save(publicationPath, { current: null, references: [] });
  await save(articlePath, article);
  const calls = [];
  const render = ({ date, label, revised }) => {
    calls.push([label, revised]);
    return Buffer.from('%PDF-1.4\n' + date + '\n%%EOF\n');
  };
  const publish = (date, overrides = {}) =>
    publishEdition({ root, article, records, people, render, date, ...overrides });
  const first = '2026-12-29',
    second = '2027-01-01',
    third = '2027-01-05';
  await assert.rejects(publish('2026-02-30'), /Invalid edition/);
  await assert.rejects(publish(first, { render: () => Buffer.from('html') }), /Invalid survey PDF/);
  await publish(first);
  const initial = await readFile(join(root, pdfPath));
  await publish(first);
  await publish(second);
  assert.deepEqual(calls, [
    [displayDate(first), displayDate(first)],
    [displayDate(second), displayDate(first)],
  ]);
  const edition = await buildSurvey(root);
  assert.equal(edition.current.revised, first);
  const html = surveyPage(edition, String);
  assert.match(html, /Text last revised/);
  assert.equal(edition.current.published, first);
  assert.equal(edition.current.date, second);
  assert.notDeepEqual(await readFile(join(root, pdfPath)), initial);
  await assert.rejects(
    publish(third, {
      render: () => {
        throw Error('typesetting failed');
      },
    }),
    /typesetting failed/,
  );
  assert.deepEqual(await buildSurvey(root), edition);
  await assert.rejects(publish(first), /backdate/);
  const revised = structuredClone(article);
  revised.editors.push({ given: 'A.', family: 'Smith' });
  await save(articlePath, revised);
  await assert.rejects(buildSurvey(root));
  await publish(third, { article: revised });
  const next = await buildSurvey(root);
  assert.equal(next.current.revised, third);
  assert.equal(next.current.published, first);
  assert.match(surveyBibtex(next.current), / and Smith, A\./);
  assert.match(surveyPage(next, String), /Editors &nbsp;/);
  assert.deepEqual((await readdir(join(root, 'survey'))).sort(), [
    'article.json',
    'publication.json',
    'survey.pdf',
  ]);
  await writeFile(join(root, pdfPath), 'wrong');
  await assert.rejects(buildSurvey(root), /checksum mismatch/);
  await assert.rejects(publish(third, { article: revised }), /checksum mismatch/);
  await writeFile(join(root, 'survey/private.pdf'), 'private');
  await assert.rejects(buildSurvey(root), /Only the current/);
});
