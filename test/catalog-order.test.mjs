import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { newestCatalog } from '../scripts/catalog-order.mjs';
test('newest order uses publication dates, source precision and stable ties', () => {
  const rows = [
    { id: 'year-only', year: 2026 },
    { id: 'older', year: 2026, publicationDate: '2025-12-10', verifiedDate: '2026-12-01' },
    { id: 'november', year: 2026, publicationDate: '2026-11' },
    { id: 'november-day', year: 2026, publicationDate: '2026-11-18' },
    { id: 'tie', year: 2026, publicationDate: '2026-11-18' },
    { id: 'undated', year: null },
  ];
  assert.deepEqual(
    newestCatalog(rows).map((r) => r.id),
    ['november-day', 'tie', 'november', 'year-only', 'older', 'undated'],
  );
  assert.equal(rows[0].id, 'year-only');
});
test('catalog HTML is already newest first without JavaScript and retains editorial positions', async () => {
  const rows = JSON.parse(await readFile('data/catalog.json'));
  const html = await readFile('dist/catalog/index.html', 'utf8');
  assert.match(html, /data-default-sort="newest"/);
  assert.match(html, /value="newest" selected/);
  assert.deepEqual(
    [...html.matchAll(/data-record="([^"]+)"/g)].map((m) => m[1]),
    newestCatalog(rows).map((r) => r.id),
  );
  assert.deepEqual(
    [...html.matchAll(/data-editorial-order="(\d+)"/g)].map((m) => Number(m[1])),
    newestCatalog(rows).map((r) => rows.indexOf(r)),
  );
});
