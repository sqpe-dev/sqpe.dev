import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function productionPath(file) {
  if (file === '404.html') return '/__sqpe_missing_page_verification__/';
  return '/' + file.replace(/(^|\/)index\.html$/, '$1');
}

export async function verifyDeployment(directory, base = 'https://sqpe.dev', request = fetch) {
  const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.startsWith('_'))
    .map((entry) => resolve(entry.parentPath, entry.name).slice(resolve(directory).length + 1));
  const pdfs = files.filter((p) => /^survey\/editions\/\d{4}-\d{2}-\d{2}\.pdf$/.test(p));
  assert.ok(pdfs.length, 'Incomplete build: missing survey PDF');
  for (const required of [
    'survey/index.html',
    'survey.css',
    'survey/survey.bib',
    ...pdfs.map((p) => p.slice(0, -3) + 'bib'),
    'index.html',
    '404.html',
    'people/index.html',
    'people/data.json',
    'newsletter/feed.xml',
    'sitemap.xml',
  ])
    assert.ok(files.includes(required), `Incomplete build: missing ${required}`);
  // Bounded parallelism keeps verification practical without overwhelming the origin.
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (cursor < files.length) {
        const file = files[cursor++];
        const path = productionPath(file);
        const response = await request(new URL(path, base), {
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(30_000),
        });
        assert.equal(
          response.status,
          file === '404.html' ? 404 : 200,
          `${path}: HTTP ${response.status}`,
        );
        assert.ok(
          Buffer.from(await response.arrayBuffer()).equals(
            await readFile(resolve(directory, file)),
          ),
          `${path}: production differs from checked build`,
        );
      }
    }),
  );
  console.log(`Verified ${files.length} production assets against the checked build.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await verifyDeployment(resolve('dist'));
