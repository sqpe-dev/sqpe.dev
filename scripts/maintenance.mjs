import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, appendFile, lstat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { validateCatalog } from './validate-catalog.mjs';
import { validateNewsletter, newestIssues } from './newsletter.mjs';
import { verifyDeployment } from './verify-deployment.mjs';
import { auditCoverage } from './coverage.mjs';
import {
  surveyPath,
  syncSurveyReferences,
  referenceOnlyChange,
  validateSurveyProposal,
} from './survey.mjs';
import {
  articlePath,
  publicationPath,
  pdfPath,
  publishEdition,
  validateArticleProposal,
} from './survey-editions.mjs';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Editorial hold. Only resume scheduled editions after the editor lifts it.
const surveyPublicationPaused = true;
export function publishesSurvey(operation) {
  return operation === 'site' && !surveyPublicationPaused;
}

const catalog = resolve(site, '../catalog');
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const save = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const head = (cwd) => git(cwd, 'rev-parse', 'HEAD');
const remoteHead = (cwd) => git(cwd, 'ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0];
const checkHead = (cwd) =>
  assert.equal(head(cwd), remoteHead(cwd), 'Remote main changed; rerun on the current revision');
const output = async (key, value) => {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
};
const readState = async () => {
  try {
    return await json(resolve(site, 'data/maintenance-state.json'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
};

export function preflight(env) {
  const required = {
    HAS_DEPLOY_TOKEN: 'secret CLOUDFLARE_API_TOKEN',
    HAS_ACCOUNT: 'variable CLOUDFLARE_ACCOUNT_ID',
  };
  const missing = Object.entries(required)
    .filter(([key]) => env[key] !== 'true')
    .map(([, name]) => name);
  assert.equal(missing.length, 0, `Missing hosted configuration: ${missing.join(', ')}`);
}

export function validateProposal({
  before,
  after,
  records,
  oldRecords,
  inventory,
  beforePeople,
  people,
  beforeSurvey,
  survey,
  beforeArticle,
  article,
  report,
  operation,
  date,
}) {
  assert.ok(['site', 'newsletter'].includes(operation));
  assert.equal(
    report.status,
    'completed',
    `Incomplete review: ${(report.blockers || []).join('; ')}`,
  );
  assert.deepEqual(report.blockers, []);
  assert.equal(report.operation, operation);
  assert.equal(report.date, date);
  assert.ok(typeof report.summary === 'string' && report.summary.trim());
  assert.ok(
    Array.isArray(report.sources) && report.sources.length,
    'A completed review needs primary-source evidence',
  );
  const checked = new Set();
  for (const source of report.sources) {
    const url = new URL(source.url);
    assert.equal(url.protocol, 'https:');
    assert.ok(!url.username && !url.password);
    assert.ok(typeof source.finding === 'string' && source.finding.trim());
    checked.add(source.url);
  }
  validateSurveyProposal({
    before: beforeSurvey,
    after: survey,
    inventory,
    report: report.survey,
    checked,
    date,
    operation,
  });
  if (surveyPublicationPaused)
    assert.deepEqual(
      article,
      beforeArticle,
      'Survey publication is paused. Keep article.json unchanged.',
    );
  validateArticleProposal({
    before: beforeArticle,
    after: article,
    report: report.article,
    operation,
    checked,
    records,
    people,
  });
  assert.deepEqual(
    after.policy,
    before.policy,
    'Publication policy cannot change during maintenance',
  );
  validateCatalog(records, inventory);
  validateNewsletter(after, records);
  assert.deepEqual(
    people.classificationPolicy,
    beforePeople.classificationPolicy,
    'People classification policy cannot change during maintenance',
  );
  assert.deepEqual(
    report.coverage,
    auditCoverage(after, records, people, { commit: beforePeople.catalogCommit }),
    'The report must account for newsletter research and pending People records',
  );
  for (const person of beforePeople.people)
    assert.deepEqual(
      people.people.find((p) => p.id === person.id),
      person,
      `Existing contributor identity changed: ${person.id}`,
    );
  for (const work of beforePeople.works)
    assert.ok(
      people.works.some((w) => w.id === work.id),
      `Contribution removed: ${work.id}`,
    );
  for (const work of people.works) {
    const old = beforePeople.works.find((w) => w.id === work.id);
    if (!isDeepStrictEqual(old, work)) {
      assert.ok(
        checked.has(work.metadataSource || work.url),
        `Changed contribution needs checked metadata: ${work.id}`,
      );
      assert.equal(
        work.checkedDate,
        date,
        `Changed contribution needs today's verification: ${work.id}`,
      );
      if (work.authors.some((a) => a.affiliations.length))
        assert.ok(
          checked.has(work.affiliationSource),
          `Changed contribution needs a checked author block: ${work.id}`,
        );
    }
  }
  for (const row of people.coverage) {
    const old = beforePeople.coverage.find((r) => r.catalogId === row.catalogId);
    if (!isDeepStrictEqual(old, row))
      assert.ok(
        checked.has(row.source) || checked.has(records.find((r) => r.id === row.catalogId)?.url),
        `Changed coverage needs a checked source: ${row.catalogId}`,
      );
  }
  for (const record of oldRecords)
    assert.ok(
      records.some((r) => r.id === record.id),
      `Record removed: ${record.id}`,
    );
  for (const record of records) {
    const old = oldRecords.find((r) => r.id === record.id);
    if (!isDeepStrictEqual(old, record) && !referenceOnlyChange(old, record, inventory)) {
      assert.ok(
        checked.has(record.url),
        `Changed record needs its primary URL in the source report: ${record.id}`,
      );
      assert.equal(
        record.verifiedDate,
        date,
        `Changed record needs today's verification: ${record.id}`,
      );
    }
  }
  for (const issue of before.issues)
    assert.deepEqual(
      after.issues.find((i) => i.id === issue.id),
      issue,
      `Published issue changed: ${issue.id}`,
    );
  const covered = new Set(before.issues.flatMap((i) => [...i.itemIds, ...i.contextIds]));
  for (const item of before.items) {
    const updated = after.items.find((i) => i.id === item.id);
    assert.ok(updated, `Development removed: ${item.id}`);
    if (covered.has(item.id))
      assert.deepEqual(updated, item, `Published development changed: ${item.id}`);
  }
  for (const item of after.items) {
    if (
      !isDeepStrictEqual(
        before.items.find((i) => i.id === item.id),
        item,
      )
    ) {
      assert.ok(item.date <= date, `Future development: ${item.id}`);
      assert.ok(
        item.sources.some((s) => checked.has(s.url)),
        `Development lacks checked source: ${item.id}`,
      );
    }
  }
  const added = after.issues.filter((i) => !before.issues.some((old) => old.id === i.id));
  if (operation === 'site')
    assert.equal(added.length, 0, 'Site reviews cannot publish newsletter issues');
  else {
    assert.ok(added.length <= 1, 'At most one new issue per review');
    for (const issue of added) {
      assert.equal(issue.id, date);
      for (const id of [...issue.itemIds, ...issue.contextIds]) {
        const item = after.items.find((i) => i.id === id);
        assert.ok(
          item.sources.some((s) => checked.has(s.url)),
          `Covered development was not rechecked: ${id}`,
        );
      }
    }
  }
}

export function deployedState(newsletter, state) {
  const covered = new Set(newsletter.issues.flatMap((i) => [...i.itemIds, ...i.contextIds]));
  return {
    ...state,
    lastDeployedIssue: newestIssues(newsletter)[0].id,
    pendingItemIds: state.pendingItemIds.filter((id) => !covered.has(id)),
  };
}

function commitAndPush(cwd, files, message) {
  checkHead(cwd);
  git(cwd, 'add', '--', ...files);
  if (git(cwd, 'diff', '--cached', '--name-only')) {
    git(
      cwd,
      '-c',
      'user.name=github-actions[bot]',
      '-c',
      'user.email=41898282+github-actions[bot]@users.noreply.github.com',
      'commit',
      '-m',
      message,
    );
    git(
      cwd,
      '-c',
      'credential.helper=',
      '-c',
      'credential.helper=!gh auth git-credential',
      'push',
      'origin',
      'HEAD:main',
    );
  }
  return head(cwd);
}

async function accept(proposalDirectory) {
  const proposal = resolve(proposalDirectory);
  const files = [
    'site/data/newsletter.json',
    'catalog/data/records.json',
    'catalog/data/reference-inventory.json',
    'report.json',
    'site/data/people.json',
    'site/' + surveyPath,
    'site/' + articlePath,
  ];
  for (const file of files) {
    const stats = await lstat(resolve(proposal, file));
    assert.ok(
      stats.isFile() && !stats.isSymbolicLink() && stats.size < 10_000_000,
      `Invalid proposal file: ${file}`,
    );
  }
  const [
    before,
    after,
    oldRecords,
    proposedRecords,
    proposedInventory,
    report,
    beforePeople,
    people,
    beforeSurvey,
    survey,
    beforeArticle,
    article,
  ] = await Promise.all([
    json(resolve(site, 'data/newsletter.json')),
    json(resolve(proposal, files[0])),
    json(resolve(catalog, 'data/records.json')),
    json(resolve(proposal, files[1])),
    json(resolve(proposal, files[2])),
    json(resolve(proposal, files[3])),
    json(resolve(site, 'data/people.json')),
    json(resolve(proposal, files[4])),
    readFile(resolve(site, surveyPath), 'utf8'),
    readFile(resolve(proposal, files[5]), 'utf8'),
    json(resolve(site, articlePath)),
    json(resolve(proposal, files[6])),
  ]);
  const { records, inventory } = syncSurveyReferences(survey, proposedRecords, proposedInventory);
  validateProposal({
    before,
    after,
    oldRecords,
    records,
    inventory,
    beforePeople,
    people,
    beforeSurvey,
    survey,
    beforeArticle,
    article,
    report,
    operation: process.env.MAINTENANCE_OPERATION,
    date: process.env.MAINTENANCE_DATE,
  });
  if (publishesSurvey(report.operation)) {
    await publishEdition({ date: report.date, article, records, people });
    if (!isDeepStrictEqual(beforeArticle, article)) await save(resolve(site, articlePath), article);
  }
  if (beforeSurvey !== survey) await writeFile(resolve(site, surveyPath), survey);
  await save(resolve(site, 'data/newsletter.json'), after);
  if (!isDeepStrictEqual(beforePeople, people))
    await save(resolve(site, 'data/people.json'), people);
  // Preserve original upstream bytes when unchanged, avoiding formatting-only commits.
  if (!isDeepStrictEqual(oldRecords, records))
    await save(resolve(catalog, 'data/records.json'), records);
  if (!isDeepStrictEqual(await json(resolve(catalog, 'data/reference-inventory.json')), inventory))
    await save(resolve(catalog, 'data/reference-inventory.json'), inventory);
  const state = await json(resolve(site, 'data/newsletter-state.json'));
  const covered = new Set(before.issues.flatMap((i) => [...i.itemIds, ...i.contextIds]));
  state.pendingItemIds = [
    ...new Set([
      ...state.pendingItemIds,
      ...after.items.filter((i) => !covered.has(i.id)).map((i) => i.id),
    ]),
  ];
  if (report.operation === 'newsletter') {
    state.lastChecked = report.date;
    delete state.incompleteCheck;
  }
  await save(resolve(site, 'data/newsletter-state.json'), state);
  const maintenance = await readState();
  maintenance[report.operation] = report;
  maintenance.pendingPublication = { operation: report.operation, date: report.date };
  await save(resolve(site, 'data/maintenance-state.json'), maintenance);
}

async function main() {
  switch (process.argv[2]) {
    case 'preflight':
      preflight(process.env);
      console.log(
        'Required hosted settings are present. A live run is still required to validate access.',
      );
      break;
    case 'plan': {
      const operation =
        process.env.REQUESTED_OPERATION ||
        (process.env.SCHEDULE === '17 15 * * 0' ? 'newsletter' : 'site');
      assert.ok(['preflight', 'site', 'newsletter', 'deploy'].includes(operation));
      const state = await readState();
      const newsletter = await json(resolve(site, 'data/newsletter.json'));
      const newsletterState = await json(resolve(site, 'data/newsletter-state.json'));
      const recover = Boolean(
        state.pendingPublication ||
        newestIssues(newsletter)[0].id !== newsletterState.lastDeployedIssue,
      );
      await output('operation', operation);
      await output(
        'date',
        new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()),
      );
      await output('site_sha', head(site));
      await output(
        'catalog_sha',
        git(site, 'ls-remote', 'https://github.com/sqpe-dev/catalog.git', 'refs/heads/main').split(
          /\s/,
        )[0],
      );
      await output('recover', recover);
      break;
    }
    case 'accept':
      await accept(process.argv[3]);
      break;
    case 'sync-survey': {
      const next = syncSurveyReferences(
        await readFile(resolve(site, surveyPath), 'utf8'),
        await json(resolve(catalog, 'data/records.json')),
        await json(resolve(catalog, 'data/reference-inventory.json')),
      );
      await save(resolve(catalog, 'data/records.json'), next.records);
      await save(resolve(catalog, 'data/reference-inventory.json'), next.inventory);
      break;
    }
    case 'validate-catalog':
      validateCatalog(
        await json(resolve(catalog, 'data/records.json')),
        await json(resolve(catalog, 'data/reference-inventory.json')),
      );
      break;
    case 'push-catalog':
      commitAndPush(
        catalog,
        ['data/records.json', 'data/reference-inventory.json'],
        'Update verified research records',
      );
      break;
    case 'push-site': {
      const { pendingPublication } = await readState();
      const editionFiles = [];
      if (publishesSurvey(pendingPublication?.operation)) {
        const {
          current: { date },
        } = await json(resolve(site, publicationPath));
        assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
        assert.equal(date, pendingPublication.date, 'Site review is missing its survey edition');
        editionFiles.push(articlePath, publicationPath, pdfPath);
      } else {
        assert.equal(
          git(site, 'status', '--porcelain', '--', 'survey/'),
          '',
          'This run must preserve the published survey, including staged files',
        );
      }
      await output(
        'site_sha',
        commitAndPush(
          site,
          [
            'data/newsletter.json',
            'data/newsletter-state.json',
            'data/maintenance-state.json',
            'data/catalog.json',
            'data/reference-inventory.json',
            'data/catalog.lock.json',
            'data/people.json',
            surveyPath,
            ...editionFiles,
          ],
          'Update research coverage and prepare publication',
        ),
      );
      break;
    }
    case 'check-head':
      checkHead(site);
      break;
    case 'complete': {
      for (let attempt = 1; ; attempt++) {
        try {
          await verifyDeployment(resolve(site, 'dist'));
          break;
        } catch (error) {
          if (attempt === 3) throw error;
          console.warn(`Production verification attempt ${attempt} failed: ${error.message}`);
          await new Promise((done) => setTimeout(done, 15_000));
        }
      }
      const newsletter = await json(resolve(site, 'data/newsletter.json'));
      const state = await json(resolve(site, 'data/newsletter-state.json'));
      await save(resolve(site, 'data/newsletter-state.json'), deployedState(newsletter, state));
      const maintenance = await readState();
      delete maintenance.pendingPublication;
      maintenance.lastVerifiedAt = new Date().toISOString();
      maintenance.lastVerifiedCommit = head(site);
      await save(resolve(site, 'data/maintenance-state.json'), maintenance);
      const stateFiles = ['data/newsletter-state.json', 'data/maintenance-state.json'];
      const prettier = resolve(site, 'node_modules/.bin/prettier');
      execFileSync(prettier, ['--write', ...stateFiles], { cwd: site });
      commitAndPush(site, stateFiles, 'Record verified production publication');
      console.log('Production matches the checked build; publication state persisted.');
      break;
    }
    default:
      throw new Error(
        'Expected preflight, plan, accept, validate-catalog, push-catalog, push-site, check-head or complete',
      );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await main();
