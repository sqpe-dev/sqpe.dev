import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditCoverage } from '../scripts/coverage.mjs';
import { validateProposal } from '../scripts/maintenance.mjs';
const read = async (name) => JSON.parse(await readFile('data/' + name + '.json'));
const [newsletter, records, people, lock, inventory] = await Promise.all(
  ['newsletter', 'catalog', 'people', 'catalog.lock', 'reference-inventory'].map(read),
);
const article = JSON.parse(await readFile('survey/article.json'));
const survey = await readFile('references/state-of-the-art.md', 'utf8');
test('every newsletter research item links the paper itself and reviewed contributors', () => {
  const audit = auditCoverage(newsletter, records, people, lock);
  assert.equal(
    audit.newsletterResearchItemIds.length,
    newsletter.items.filter((i) => i.kind === 'Research').length,
  );
  for (const mutate of [
    (n) => {
      n.items.find((i) => i.kind === 'Research').recordIds = ['snowflake'];
    },
    (n) => {
      n.items.find((i) => i.kind === 'Research').sources = [
        { url: 'https://example.org/unrelated' },
      ];
    },
  ]) {
    const n = structuredClone(newsletter);
    mutate(n);
    assert.throws(() => auditCoverage(n, records, people, lock), /paper record|does not match/);
  }
  const p = structuredClone(people);
  const row = p.coverage.find((r) => r.catalogId === newsletter.items[0].recordIds[0]);
  row.status = 'pending';
  row.reason = 'Byline unresolved';
  assert.throws(() => auditCoverage(newsletter, records, p, lock), /reviewed People metadata/);
});
test('maintenance accepts sourced contributor updates and rejects unreviewed or omitted data', () => {
  const fixture = () => ({
    before: newsletter,
    after: newsletter,
    records,
    oldRecords: records,
    inventory,
    beforeArticle: article,
    article,
    beforeSurvey: survey,
    survey,
    beforePeople: people,
    people: structuredClone(people),
    operation: 'site',
    date: '2026-11-29',
    report: {
      status: 'completed',
      operation: 'site',
      date: '2026-11-29',
      summary: 'Reviewed contributor metadata.',
      article: { status: 'unchanged', summary: 'No revision to the article.', sources: [] },
      survey: { status: 'unchanged', summary: 'Contributor-only review.', sources: [] },
      blockers: [],
      sources: [{ url: 'https://arxiv.org/list/cs.DB/recent', finding: 'Discovery review.' }],
      coverage: auditCoverage(newsletter, records, people, lock),
    },
  });
  const p = fixture();
  const work = p.people.works.find((w) => w.id === 'oasis');
  work.topic = 'Semantic filtering';
  work.checkedDate = p.date;
  assert.throws(() => validateProposal(p), /checked metadata/);
  p.report.sources.push({ url: work.metadataSource, finding: 'Checked byline and abstract.' });
  assert.throws(() => validateProposal(p), /author block/);
  p.report.sources.push({
    url: work.affiliationSource,
    finding: 'Checked individual author affiliations.',
  });
  validateProposal(p);
  delete p.report.coverage;
  assert.throws(() => validateProposal(p), /report must account/);
  const missing = fixture();
  missing.people.coverage.pop();
  assert.throws(() => validateProposal(missing), /coverage is stale or incomplete/);
  const removed = fixture();
  removed.people.works.pop();
  assert.throws(() => validateProposal(removed));
});
