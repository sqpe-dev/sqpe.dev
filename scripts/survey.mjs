import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

export const surveyPath = 'references/state-of-the-art.md';
const headings = (text) => text.match(/^#{1,6} .+$/gm) || [];
const links = (text) => [...text.matchAll(/\]\((https:\/\/[^\s)]+)\)/g)].map((m) => m[1]);
const dateLabel = (date) =>
  new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date + 'T12:00:00Z'));
const preserveSequence = (before, after, message) => {
  let index = 0;
  for (const value of after) if (value === before[index]) index++;
  assert.equal(index, before.length, message);
};

export function surveyReferences(text) {
  const lines = text.split('\n');
  const start = lines.indexOf('## References');
  assert.ok(start >= 0, 'Survey: missing References section');
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .flatMap((line, index) =>
      line.startsWith('- ') ? [{ line: start + index + 2, citation: line.slice(2) }] : [],
    );
}

export function validateSurvey(text, inventory) {
  assert.ok(
    text.startsWith('# State of the Art in Semantic Query Processing Engines (SQPEs)\n'),
    'Survey: title changed',
  );
  assert.equal(
    headings(text)
      .filter((line) => line.startsWith('## '))
      .at(-1),
    '## Changelog',
    'Survey: Changelog must remain at the end',
  );
  assert.equal((text.match(/^## Changelog$/gm) || []).length, 1, 'Survey: expected one Changelog');
  assert.match(
    text,
    /^_Last updated: [A-Z][a-z]+ \d{1,2}, \d{4}\. See the \[Changelog\]\(#changelog\)\._$/m,
  );
  assert.deepEqual(
    inventory.map((r) => r.citation),
    surveyReferences(text).map((r) => r.citation),
    'Survey: citation inventory does not match References',
  );
}

/** Preserve import-time line numbers; prose edits must not rewrite historical provenance. */
export function syncSurveyReferences(text, records, inventory) {
  const next = structuredClone(records);
  const remaining = new Map();
  for (const row of inventory) {
    if (!remaining.has(row.citation)) remaining.set(row.citation, []);
    remaining.get(row.citation).push(row);
  }
  const rows = surveyReferences(text).map((reference) => {
    const existing = remaining.get(reference.citation)?.shift();
    if (existing) return existing;
    const url = reference.citation.match(/^\[[^\]]+\]\((https:\/\/[^\s)]+)\)/)?.[1];
    const record = next.find((r) => [r.url, ...r.aliases].includes(url));
    assert.ok(
      record,
      `Survey: add a verified catalog record or alias before citing ${url || reference.citation}`,
    );
    assert.notEqual(
      record.reviewStatus,
      'Metadata pending verification',
      'Survey: new reference needs verified catalog metadata',
    );
    const row = { ...reference, recordId: record.id };
    if (!record.provenance.some((p) => p.line === row.line && p.citation === row.citation))
      record.provenance.push({ line: row.line, citation: row.citation, source: surveyPath });
    return row;
  });
  validateSurvey(text, rows);
  return { records: next, inventory: rows };
}

export function referenceOnlyChange(before, after, inventory) {
  if (!before || !isDeepStrictEqual({ ...before, provenance: [] }, { ...after, provenance: [] }))
    return false;
  if (!before.provenance.every((p, i) => isDeepStrictEqual(p, after.provenance[i]))) return false;
  return after.provenance
    .slice(before.provenance.length)
    .every(
      (p) =>
        p.source === surveyPath &&
        inventory.some(
          (r) => r.recordId === after.id && r.line === p.line && r.citation === p.citation,
        ),
    );
}

export function validateSurveyProposal({
  before,
  after,
  inventory,
  report,
  checked,
  date,
  operation,
}) {
  validateSurvey(after, inventory);
  assert.ok(
    report && ['updated', 'unchanged'].includes(report.status),
    'Survey: missing review result',
  );
  assert.ok(report.summary?.trim(), 'Survey: missing review summary');
  assert.ok(Array.isArray(report.sources), 'Survey: missing source list');
  for (const url of report.sources)
    assert.ok(checked.has(url), `Survey: source was not checked: ${url}`);
  if (before === after) {
    assert.equal(report.status, 'unchanged', 'Survey: unchanged document cannot claim an update');
    return;
  }
  assert.equal(operation, 'site', 'Survey: document updates belong to twice-weekly site reviews');
  assert.equal(report.status, 'updated', 'Survey: changed document must be reported');
  assert.ok(report.sources.length, 'Survey: update needs primary sources');
  preserveSequence(
    headings(before),
    headings(after),
    'Survey: preserve existing headings and order',
  );
  const tables = (text) =>
    text
      .split('\n')
      .filter(
        (line, index, lines) =>
          line.startsWith('|') && /^\|[\s:|-]+\|$/.test(lines[index + 1] || ''),
      );
  preserveSequence(tables(before), tables(after), 'Survey: preserve table headers');
  preserveSequence(
    before.match(/^```[^\n]*$/gm) || [],
    after.match(/^```[^\n]*$/gm) || [],
    'Survey: preserve code and diagram fences',
  );
  const previousLog = before.split('\n## Changelog\n')[1];
  const nextLog = after.split('\n## Changelog\n')[1];
  assert.ok(previousLog && nextLog, 'Survey: missing historical changelog');
  preserveSequence(
    previousLog.split('\n'),
    nextLog.split('\n'),
    'Survey: preserve all historical changelog content',
  );
  const label = dateLabel(date);
  assert.ok(
    after.includes(`_Last updated: ${label}. See the [Changelog](#changelog)._`),
    'Survey: update date must match the review',
  );
  const oldRows = previousLog.split('\n');
  assert.ok(
    nextLog.split('\n').some((line) => line.startsWith(`| ${label} |`) && !oldRows.includes(line)),
    'Survey: add a dated Timeline row describing the changes',
  );
  const body = (text) => text.split('\n## Changelog\n')[0].replace(/^_Last updated:.*$/m, '');
  assert.notEqual(body(before), body(after), 'Survey: date-only updates are not substantive');
  const oldLinks = new Set(links(before));
  const previousReferences = new Set(surveyReferences(before).map((r) => r.citation));
  for (const reference of surveyReferences(after)) {
    if (!previousReferences.has(reference.citation)) {
      const url = links(reference.citation)[0];
      assert.ok(
        report.sources.includes(url) && checked.has(url),
        `Survey: new reference needs checked primary evidence: ${url}`,
      );
    }
  }
  for (const url of links(after))
    if (!oldLinks.has(url))
      assert.ok(
        report.sources.includes(url) && checked.has(url),
        `Survey: new citation needs checked primary evidence: ${url}`,
      );
  preserveSequence(
    surveyReferences(before).map((r) => r.citation),
    surveyReferences(after).map((r) => r.citation),
    'Survey: preserve historical references; report corrections requiring removal separately',
  );
}
