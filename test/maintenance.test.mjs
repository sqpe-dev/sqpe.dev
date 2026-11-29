import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preflight, validateProposal, deployedState } from '../scripts/maintenance.mjs';
import { productionPath, verifyDeployment } from '../scripts/verify-deployment.mjs';
import {
  validateNewsletter,
  publicationDecision,
  newsletterIssue,
} from '../scripts/newsletter.mjs';

const before = JSON.parse(await readFile('data/newsletter.json'));
const records = JSON.parse(await readFile('data/catalog.json'));
const inventory = JSON.parse(await readFile('data/reference-inventory.json'));
const date = '2026-12-06';
const source = {
  url: 'https://arxiv.org/list/cs.DB/recent',
  finding: 'Reviewed publication records.',
};
const fixture = () =>
  structuredClone({
    before,
    after: before,
    oldRecords: records,
    records,
    inventory,
    operation: 'site',
    date,
    report: {
      status: 'completed',
      operation: 'site',
      date,
      summary: 'No changes required.',
      sources: [source],
      blockers: [],
    },
  });
const quietIssue = () => ({
  id: date,
  date,
  windowStart: '2026-11-30',
  windowEnd: date,
  title: 'Weekly research review',
  summary: 'A brief report of the sources checked.',
  introduction:
    'The sources checked in this review yielded no verified developments for inclusion.',
  itemIds: [],
  contextIds: [],
  checkedSources: [{ label: 'Database research records', url: source.url }],
});

test('missing hosted credentials fail before research or publication', () => {
  assert.throws(() => preflight({}), /OPENAI_API_KEY.*CLOUDFLARE_API_TOKEN.*CATALOG_PUSH_TOKEN/);
  preflight(
    Object.fromEntries(
      ['HAS_RESEARCH_KEY', 'HAS_DEPLOY_TOKEN', 'HAS_CATALOG_TOKEN', 'HAS_ACCOUNT', 'HAS_MODEL'].map(
        (key) => [key, 'true'],
      ),
    ),
  );
});

test('incomplete or unsupported research cannot be published', () => {
  validateProposal(fixture());
  for (const modify of [
    (f) => {
      f.report.status = 'incomplete';
      f.report.blockers = ['Source unavailable'];
    },
    (f) => {
      f.report.sources = [];
    },
    (f) => {
      f.report.date = '2026-12-05';
    },
    (f) => {
      f.after.policy.minimumUpdates = 1;
    },
    (f) => {
      f.after.issues[0].title = 'Rewritten history';
    },
    (f) => {
      f.after.items[0].summary = 'Changed published claim';
    },
    (f) => {
      f.records[0].summary = 'Unsupported change';
    },
    (f) => {
      f.records.pop();
    },
  ]) {
    const proposal = fixture();
    // structuredClone preserves shared references; use independent proposal data.
    proposal.after = structuredClone(before);
    proposal.records = structuredClone(records);
    modify(proposal);
    assert.throws(() => validateProposal(proposal));
  }
});

test('weekly issues can be brief but require checked sources and retain legacy thresholds', () => {
  const next = structuredClone(before);
  next.issues.push(quietIssue());
  validateNewsletter(next, records);
  assert.equal(publicationDecision(before, [], date).ready, true);
  assert.equal(publicationDecision(next, [], date).ready, false);
  next.issues.at(-1).checkedSources = [];
  assert.throws(() => validateNewsletter(next, records), /checked sources/);
  const legacy = structuredClone(before);
  legacy.issues[0].itemIds = [];
  assert.throws(() => validateNewsletter(legacy, records));
  const html = newsletterIssue(quietIssue(), before, records, (value) => value);
  assert.ok(html.includes('id="checked-sources"'));
  assert.ok(!html.includes('href="#research"') && !html.includes('href="#products"'));
});

test('site reviews cannot create issues; newsletter reviews must provide their weekly issue', () => {
  const proposal = fixture();
  proposal.after = structuredClone(before);
  proposal.after.issues.push(quietIssue());
  assert.throws(() => validateProposal(proposal), /Site reviews/);
  proposal.operation = proposal.report.operation = 'newsletter';
  validateProposal(proposal);
  proposal.after.issues.pop();
  assert.throws(() => validateProposal(proposal), /did not prepare/);
});

test('deployment completion removes only covered pending developments', () => {
  const state = {
    lastChecked: '2026-11-29',
    lastDeployedIssue: '2026-11-08',
    pendingItemIds: [before.issues.at(-1).itemIds[0], 'retained-pending'],
  };
  const result = deployedState(before, state);
  assert.equal(result.lastDeployedIssue, before.issues.at(-1).id);
  assert.deepEqual(result.pendingItemIds, ['retained-pending']);
  assert.equal(state.lastDeployedIssue, '2026-11-08');
});

test('production verification rejects wrong status or bytes and checks the 404 page', async () => {
  assert.equal(productionPath('index.html'), '/');
  assert.equal(productionPath('newsletter/2026-12-06/index.html'), '/newsletter/2026-12-06/');
  const directory = await mkdtemp(join(tmpdir(), 'sqpe-verification-'));
  try {
    await mkdir(join(directory, 'newsletter'));
    for (const file of ['index.html', '404.html', 'newsletter/feed.xml'])
      await writeFile(join(directory, file), file);
    const request = async (url) => {
      const path =
        url.pathname === '/'
          ? 'index.html'
          : url.pathname.startsWith('/__sqpe_')
            ? '404.html'
            : 'newsletter/feed.xml';
      return new Response(path, { status: path === '404.html' ? 404 : 200 });
    };
    await verifyDeployment(directory, 'https://example.test', request);
    await assert.rejects(
      verifyDeployment(directory, 'https://example.test', async () => new Response('wrong')),
      /differs|HTTP/,
    );
    await assert.rejects(
      verifyDeployment(
        directory,
        'https://example.test',
        async () => new Response('error', { status: 503 }),
      ),
      /HTTP 503/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
