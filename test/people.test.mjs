import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  peopleStats,
  validatePeople,
  validatePeopleCoverage,
  reconcilePeopleCoverage,
} from '../scripts/people.mjs';
const data = JSON.parse(await readFile('data/people.json', 'utf8'));
test('catalog updates preserve reviewed contributions and queue new papers for contributor review', async () => {
  const catalog = JSON.parse(await readFile('data/catalog.json', 'utf8'));
  const original = structuredClone(data);
  const added = {
    id: 'new-paper',
    title: 'New paper awaiting contributor review',
    sourceType: 'Research paper',
    url: 'https://example.test/new-paper',
  };
  const lock = { commit: 'a'.repeat(40) };
  const next = reconcilePeopleCoverage(data, [...catalog, added], lock);
  assert.deepEqual(data, original);
  assert.deepEqual(next.people, original.people);
  assert.deepEqual(next.works, original.works);
  assert.equal(next.checkedDate, original.checkedDate);
  for (const row of original.coverage)
    assert.deepEqual(
      next.coverage.find((r) => r.catalogId === row.catalogId),
      row,
    );
  assert.equal(next.coverage.at(-1).status, 'pending');
  assert.equal(next.coverage.at(-1).source, added.url);
  assert.equal(next.catalogCommit, lock.commit);
  validatePeopleCoverage(next, [...catalog, added], lock);
  assert.deepEqual(reconcilePeopleCoverage(next, [...catalog, added], lock), next);
  assert.throws(
    () => validatePeopleCoverage(data, [...catalog, added], lock),
    /stale or incomplete/,
  );
});
test('paper counts conserve fractional credit and exclude articles', () => {
  const stats = peopleStats(data);
  assert.ok(
    Math.abs(
      stats.reduce((sum, p) => sum + p.fractional, 0) -
        data.works.filter((w) => w.kind === 'paper').length,
    ) < 1e-10,
  );
  const shreya = stats.find((p) => p.id === 'shreya-shankar');
  assert.equal(shreya.papers, 5);
  assert.equal(shreya.writing, 1);
  assert.equal(shreya.latest, '2026-09-24');
  assert.equal(stats.find((p) => p.id === 'aditya-g-parameswaran').papers, 6);
  assert.equal(stats.find((p) => p.id === 'fatma-ozcan').papers, 4);
});
test('invalid identities, duplicate versions and unsourced affiliations fail validation', () => {
  let bad = structuredClone(data);
  bad.works[0].authors[0].personId = 'missing';
  assert.throws(() => validatePeople(bad), /unknown author/);
  bad = structuredClone(data);
  bad.works.push({ ...bad.works[0], id: 'another', url: bad.works[0].url.replace('v3', 'v1') });
  assert.throws(() => validatePeople(bad), /duplicate work/);
  bad = structuredClone(data);
  delete bad.works[0].affiliationSource;
  assert.throws(() => validatePeople(bad), /unsourced affiliation/);
});
test('People is indexable, exported and linked between Benchmarks and Catalog', async () => {
  const page = await readFile('dist/people/index.html', 'utf8');
  const home = await readFile('dist/index.html', 'utf8');
  for (const html of [home, page]) {
    const nav = html.match(/<nav[\s\S]*?<\/nav>/)[0];
    assert.match(nav, /href="\/benchmarks\/"[\s\S]*href="\/people\/"[\s\S]*href="\/catalog\/"/);
  }
  assert.ok(!page.includes('noindex'));
  assert.match(await readFile('dist/sitemap.xml', 'utf8'), /https:\/\/sqpe.dev\/people\//);
  assert.deepEqual(JSON.parse(await readFile('dist/people/data.json', 'utf8')), data);
  assert.equal([...page.matchAll(/data-person /g)].length, data.people.length);
});

test('every catalog paper record is accounted for and core counts stay separate', async () => {
  const catalog = JSON.parse(await readFile('data/catalog.json', 'utf8'));
  const lock = JSON.parse(await readFile('data/catalog.lock.json', 'utf8'));
  validatePeopleCoverage(data, catalog, lock);
  for (const row of data.coverage.filter((r) => r.status === 'pending')) {
    assert.ok(row.reason);
    assert.ok(!data.works.some((work) => work.catalogIds.includes(row.catalogId)));
  }
  for (const p of peopleStats(data)) assert.equal(p.core + p.related, p.papers);
  const stale = structuredClone(data);
  stale.coverage.pop();
  assert.throws(() => validatePeopleCoverage(stale, catalog, lock), /coverage/);
  assert.ok(data.people.some((p) => p.id === 'hao-zhang-ucsd'));
  assert.match(data.works.find((w) => w.id === 'arxiv-2502-18470').url, /2505.19284/);
});
test('public build and Git index contain no private research copies', async () => {
  const { readdir } = await import('node:fs/promises');
  const { execFileSync } = await import('node:child_process');
  const { relative, join } = await import('node:path');
  const { editions } = JSON.parse(await readFile('survey/publication.json'));
  const publicPdfs = new Set(editions.map((e) => 'survey/editions/' + e.date + '.pdf'));
  const files = await readdir('dist', { recursive: true, withFileTypes: true });
  for (const file of files) {
    if (file.isFile() && publicPdfs.has(relative('dist', join(file.parentPath, file.name))))
      continue;
    assert.ok(!/\.pdf$/i.test(file.name) && file.name !== '.local-research');
    if (file.isFile())
      assert.notEqual(
        (await readFile(file.parentPath + '/' + file.name)).subarray(0, 5).toString(),
        '%PDF-',
      );
  }
  const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
  assert.ok(
    tracked.every(
      (p) => publicPdfs.has(p) || (!/\.pdf$/i.test(p) && !p.startsWith('.local-research/')),
    ),
  );
});

test('reviewed scope corrects semantic execution without counting adjacent retrieval as core', () => {
  const trummer = peopleStats(data).find((p) => p.id === 'immanuel-trummer');
  assert.equal(trummer.core, 3);
  assert.equal(trummer.related, 1);
  for (const id of ['arxiv-2505-14661', 'arxiv-2402-17882', 'arxiv-2603-17223'])
    assert.equal(data.works.find((w) => w.id === id).scope, 'core');
  for (const id of ['vectorsqlbench', 'hybrid-deep-research', 'arxiv-2304-09433', 'imlane'])
    assert.equal(data.works.find((w) => w.id === id).scope, 'related');
  const bad = structuredClone(data);
  const work = bad.works.find((w) => w.id === 'ref-d845a48dcc81');
  delete work.classificationReview;
  assert.throws(() => validatePeople(bad), /unreviewed classification/);
  work.classificationReview = {
    ...data.works.find((w) => w.id === work.id).classificationReview,
    scope: 'related',
  };
  assert.throws(() => validatePeople(bad), /invalid classification review/);
});
