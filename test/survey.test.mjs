import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  surveyReferences,
  validateSurvey,
  validateSurveyProposal,
  syncSurveyReferences,
  referenceOnlyChange,
} from '../scripts/survey.mjs';
const before = `# State of the Art in Semantic Query Processing Engines (SQPEs)

_Last updated: October 23, 2026. See the [Changelog](#changelog)._

## Scope

A source-backed discussion.

| Source | Relevance |
|---|---|
| Existing | Context |


## References

- [Existing paper](https://example.test/old). Author. 2026.

## Changelog

### Timeline

| Date | Version / phase | Main changes |
|---|---|---|
| October 23, 2026 | Baseline | Original discussion. |

### Historical notes

Retain these notes.
`;
const after = before
  .replace('October 23, 2026. See', 'November 29, 2026. See')
  .replace(
    'A source-backed discussion.',
    'A source-backed discussion. [New paper](https://example.test/new) studies semantic filters.',
  )
  .replace(
    '## Changelog',
    '- [New paper](https://example.test/new). Another Author. 2026.\n\n## Changelog',
  )
  .replace(
    '| October 23, 2026 | Baseline | Original discussion. |',
    '| October 23, 2026 | Baseline | Original discussion. |\n| November 29, 2026 | Filtering | Added a checked publication. |',
  );
const rows = [
  {
    id: 'old',
    url: 'https://example.test/old',
    aliases: [],
    provenance: [{ line: 10, citation: surveyReferences(before)[0].citation }],
  },
  {
    id: 'new',
    url: 'https://example.test/new',
    aliases: [],
    provenance: [],
    verifiedDate: '2026-10-01',
  },
];
const inventory = [{ line: 10, recordId: 'old', citation: surveyReferences(before)[0].citation }];
const updated = syncSurveyReferences(after, rows, inventory);
const proposal = () => ({
  before,
  after,
  inventory: updated.inventory,
  date: '2026-11-29',
  operation: 'site',
  checked: new Set(['https://example.test/new']),
  report: {
    status: 'updated',
    summary: 'Added filtering research.',
    sources: ['https://example.test/new'],
  },
});

test('survey synchronization preserves historical provenance and resolves new references', () => {
  assert.deepEqual(updated.inventory[0], inventory[0]);
  assert.equal(updated.inventory[1].recordId, 'new');
  assert.equal(updated.records[1].verifiedDate, '2026-10-01');
  assert.ok(referenceOnlyChange(rows[1], updated.records[1], updated.inventory));
  assert.ok(
    !referenceOnlyChange(
      rows[1],
      { ...updated.records[1], title: 'Changed claim' },
      updated.inventory,
    ),
  );
  assert.deepEqual(syncSurveyReferences(after, updated.records, updated.inventory), updated);
  assert.equal(rows[1].provenance.length, 0);
  const duplicateText = before.replace(
    '## Changelog',
    '- ' + inventory[0].citation + '\n\n## Changelog',
  );
  const duplicateInventory = [inventory[0], { ...inventory[0], line: 30 }];
  assert.deepEqual(
    syncSurveyReferences(duplicateText, rows, duplicateInventory).inventory,
    duplicateInventory,
  );
  assert.throws(
    () => syncSurveyReferences(after, rows.slice(0, 1), inventory),
    /verified catalog record/,
  );
});

test('survey updates preserve format and history and require evidence and a dated changelog', () => {
  validateSurveyProposal(proposal());
  for (const change of [
    (p) => {
      p.after = p.after.replace('## Scope', '## Replacement');
    },
    (p) => {
      p.after = p.after.replace('| Source | Relevance |', '| Source | Advertising |');
    },
    (p) => {
      p.after = p.after.replace('Retain these notes.', 'Deleted history.');
    },
    (p) => {
      p.after = p.after.replace(
        '| November 29, 2026 | Filtering | Added a checked publication. |\n',
        '',
      );
    },
    (p) => {
      p.after += '\n## Appendix\n';
    },
    (p) => {
      p.report.status = 'unchanged';
    },
    (p) => {
      p.report.sources = [];
    },
    (p) => {
      p.checked.clear();
    },
    (p) => {
      p.operation = 'newsletter';
    },
  ]) {
    const p = proposal();
    change(p);
    assert.throws(() => validateSurveyProposal(p));
  }
  validateSurveyProposal({
    ...proposal(),
    before,
    after: before,
    inventory,
    report: { status: 'unchanged', summary: 'No material developments.', sources: [] },
  });
  const dateOnly = proposal();
  dateOnly.after = after
    .replace(
      'A source-backed discussion. [New paper](https://example.test/new) studies semantic filters.',
      'A source-backed discussion.',
    )
    .replace('- [New paper](https://example.test/new). Another Author. 2026.\n\n', '');
  dateOnly.inventory = inventory;
  assert.throws(() => validateSurveyProposal(dateOnly), /date-only/);
});

test('the committed survey retains its final changelog and matches the pinned inventory', async () => {
  validateSurvey(
    await readFile('references/state-of-the-art.md', 'utf8'),
    JSON.parse(await readFile('data/reference-inventory.json')),
  );
});
