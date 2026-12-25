import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  preflight,
  validateProposal,
  deployedState,
  publishesSurvey,
} from '../scripts/maintenance.mjs';
import { productionPath, verifyDeployment } from '../scripts/verify-deployment.mjs';
import { newestIssues, validateNewsletter, publicationDecision } from '../scripts/newsletter.mjs';
import { auditCoverage } from '../scripts/coverage.mjs';

const before = JSON.parse(await readFile('data/newsletter.json'));
const records = JSON.parse(await readFile('data/catalog.json'));
const inventory = JSON.parse(await readFile('data/reference-inventory.json'));
const people = JSON.parse(await readFile('data/people.json'));
const article = JSON.parse(await readFile('survey/article.json'));
const survey = await readFile('references/state-of-the-art.md', 'utf8');
const latestIssueDate = newestIssues(before)[0].date;
const nextIssueDate = new Date(latestIssueDate);
nextIssueDate.setUTCDate(nextIssueDate.getUTCDate() + 1);
const date = nextIssueDate.toISOString().slice(0, 10);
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
    beforeArticle: article,
    article,
    beforeSurvey: survey,
    survey,
    beforePeople: people,
    people,
    operation: 'site',
    date,
    report: {
      status: 'completed',
      operation: 'site',
      date,
      summary: 'No changes required.',
      article: { status: 'unchanged', summary: 'No revision to the article.', sources: [] },
      survey: { status: 'unchanged', summary: 'No material survey changes required.', sources: [] },
      sources: [source],
      blockers: [],
      coverage: auditCoverage(before, records, people, { commit: people.catalogCommit }),
    },
  });
const newIssue = () => ({
  id: date,
  date,
  windowStart: date,
  windowEnd: date,
  title: 'Verified research developments',
  summary: 'A report of the verified developments.',
  introduction: 'This issue covers the verified developments accumulated since the previous issue.',
  itemIds: [],
  contextIds: [],
});
const withDevelopments = (count) => {
  const proposal = fixture();
  proposal.after = structuredClone(before);
  proposal.operation = proposal.report.operation = 'newsletter';
  for (let n = 0; n < count; n++)
    proposal.after.items.push({
      ...structuredClone(before.items[0]),
      id: `pending-${n}`,
      date,
      scope: n === 0 ? 'direct' : 'adjacent',
      sources: [{ label: 'Primary record', url: source.url }, ...before.items[0].sources],
    });
  proposal.report.coverage = auditCoverage(proposal.after, records, people, {
    commit: people.catalogCommit,
  });
  return proposal;
};

test('the editorial hold preserves the published survey during regular maintenance', () => {
  for (const operation of ['site', 'newsletter']) {
    assert.equal(publishesSurvey(operation), false);
    const proposal = fixture();
    proposal.report.operation = proposal.operation = operation;
    validateProposal(proposal);
    proposal.article = { ...proposal.article, abstract: 'An unpublished revision.' };
    proposal.report.article = { status: 'updated', summary: 'Draft', sources: [source.url] };
    assert.throws(() => validateProposal(proposal), /Survey publication is paused/);
  }
});

test('hosted deployment requires only its Cloudflare token and account', () => {
  assert.throws(() => preflight({}), /CLOUDFLARE_API_TOKEN.*CLOUDFLARE_ACCOUNT_ID/);
  assert.throws(() => preflight({ HAS_ACCOUNT: 'true' }), /CLOUDFLARE_API_TOKEN/);
  assert.throws(() => preflight({ HAS_DEPLOY_TOKEN: 'true' }), /CLOUDFLARE_ACCOUNT_ID/);
  preflight({ HAS_DEPLOY_TOKEN: 'true', HAS_ACCOUNT: 'true' });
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
      f.report.date = latestIssueDate;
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

test('weekly reviews retain smaller batches without publishing a short issue', () => {
  for (const count of [0, 1, 2]) {
    const proposal = withDevelopments(count);
    const pending = Array.from({ length: count }, (_, n) => `pending-${n}`);
    validateProposal(proposal);
    const decision = publicationDecision(proposal.after, pending);
    assert.equal(decision.ready, false);
    assert.deepEqual(
      decision.candidates.map((item) => item.id),
      pending,
    );
    proposal.after.issues.push({ ...newIssue(), itemIds: pending });
    assert.throws(() => validateNewsletter(proposal.after, records));
    assert.throws(() => validateProposal(proposal));
  }
});

test('newsletter publication requires three developments including one directly relevant item', () => {
  const proposal = withDevelopments(3);
  const pending = ['pending-0', 'pending-1', 'pending-2'];
  assert.equal(publicationDecision(proposal.after, pending).ready, true);
  proposal.after.issues.push({ ...newIssue(), itemIds: pending });
  validateProposal(proposal);
  proposal.operation = proposal.report.operation = 'site';
  assert.throws(() => validateProposal(proposal), /Site reviews/);
  proposal.operation = proposal.report.operation = 'newsletter';
  proposal.after.items.find((item) => item.id === 'pending-0').scope = 'adjacent';
  assert.throws(() => validateProposal(proposal));
  proposal.after.issues.pop();
  assert.equal(publicationDecision(proposal.after, pending).ready, false);
  validateProposal(proposal);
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
    await mkdir(join(directory, 'survey'), { recursive: true });
    await mkdir(join(directory, 'newsletter'));
    await mkdir(join(directory, 'people'));
    for (const file of [
      'index.html',
      '404.html',
      'newsletter/feed.xml',
      'survey/index.html',
      'survey.css',
      'survey/survey.bib',
      'survey/survey.pdf',
      'people/index.html',
      'people/data.json',
      'sitemap.xml',
    ])
      await writeFile(join(directory, file), file);
    const request = async (url) => {
      const path =
        url.pathname === '/'
          ? 'index.html'
          : url.pathname.startsWith('/__sqpe_')
            ? '404.html'
            : url.pathname.endsWith('/')
              ? url.pathname.slice(1) + 'index.html'
              : url.pathname.slice(1);
      return new Response(path, { status: path === '404.html' ? 404 : 200 });
    };
    await verifyDeployment(directory, 'https://example.test', request);
    const edition = 'survey/survey.pdf';
    await rm(join(directory, edition));
    await assert.rejects(
      verifyDeployment(directory, 'https://example.test', request),
      /missing survey PDF/,
    );
    await writeFile(join(directory, edition), edition);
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
    for (const file of [
      'people/index.html',
      'people/data.json',
      'survey/index.html',
      'survey.css',
      'survey/survey.bib',
    ]) {
      await rm(join(directory, file));
      let requests = 0;
      await assert.rejects(
        verifyDeployment(directory, 'https://example.test', async (url) => {
          requests++;
          return request(url);
        }),
        new RegExp(`Incomplete build: missing ${file}`),
      );
      assert.equal(requests, 0, 'Reject missing public pages before checking production');
      await writeFile(join(directory, file), file);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
