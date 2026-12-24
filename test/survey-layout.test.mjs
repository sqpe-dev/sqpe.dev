import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

// Exercise the actual built page in the browser available on the hosted Linux runner.
// Give each frame an exact CSS width, including widths below Chrome's minimum window size.
const chrome = process.env.CHROME_BIN || '/usr/bin/google-chrome';
const widths = [360, 768, 881, 1024, 1440];
const documentUnderTest = `<!doctype html>
${widths.map((width) => `<iframe width="${width}" height="900" src="/survey/"></iframe>`).join('')}
<script>
window.onload = () => {
  const results = Array.from(document.querySelectorAll('iframe'), frame => {
    const doc = frame.contentDocument;
    const find = selector => doc.querySelector(selector);
    const open = find('.survey-contents details').open;
    const menu = find('.menu-toggle');
    if (menu.offsetWidth) menu.click();
    const nav = find('#main-nav [aria-current]');
    const figures = Array.from(doc.querySelectorAll('figure svg'));
    return {
      viewport:frame.contentWindow.innerWidth, available:doc.documentElement.clientWidth, page: doc.documentElement.scrollWidth,
      column:find('.survey-text').offsetWidth, contents:open,
      surveyVisible:nav.offsetWidth > 0 && nav.getBoundingClientRect().right<=frame.contentWindow.innerWidth,
      copy: !find('[data-copy-bibtex]').hidden,
      graphics: figures.length > 0 && figures.every(svg=>svg.clientWidth>0 && svg.clientHeight>0 && svg.getBBox().width<=svg.viewBox.baseVal.width+2)
    };
  });
  document.body.textContent = JSON.stringify(results);
};
</script>`;

test(
  'survey navigation, figures and citation fit phone, tablet and desktop viewports',
  { skip: !existsSync(chrome) && 'Chrome is unavailable' },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'sqpe-layout-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const files = new Map([['/', ['text/html', documentUnderTest]]]);
    for (const [path, file, type] of [
      ['/survey/', 'survey/index.html', 'text/html'],
      ['/app.js', 'app.js', 'text/javascript'],
      ['/styles.css', 'styles.css', 'text/css'],
      ['/survey.css', 'survey.css', 'text/css'],
      ['/favicon.svg', 'favicon.svg', 'image/svg+xml'],
    ])
      files.set(path, [type, await readFile('dist/' + file)]);
    const server = createServer((req, res) => {
      const entry = files.get(req.url);
      if (!entry) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': entry[0] + '; charset=utf-8' }).end(entry[1]);
    });
    t.after(() => server.close());
    await new Promise((resolve, reject) =>
      server.once('error', reject).listen(0, '127.0.0.1', resolve),
    );
    const { stdout } = await promisify(execFile)(
      chrome,
      [
        '--headless',
        '--disable-gpu',
        '--no-first-run',
        '--user-data-dir=' + dir,
        '--dump-dom',
        '--virtual-time-budget=5000',
        'http://127.0.0.1:' + server.address().port + '/',
      ],
      { timeout: 30000 },
    );
    const results = JSON.parse(stdout.match(/<body>(\[.*\])<\/body>/)?.[1] || '[]');
    assert.deepEqual(
      results.map((r) => r.viewport),
      widths,
    );
    t.diagnostic(JSON.stringify(results));
    for (const r of results) {
      t.diagnostic(
        `Survey width ${r.viewport}px, page ${r.page}px, text ${r.column}px, contents ${r.contents ? 'expanded' : 'collapsed'}`,
      );
      assert.equal(r.page, r.available, JSON.stringify(r));
      assert.equal(r.contents, r.viewport > 880);
      assert.ok(r.column > 300 && r.column <= 740);
      assert.ok(r.surveyVisible && r.copy && r.graphics, JSON.stringify(r));
    }
  },
);
