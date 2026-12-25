import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { makeServer } from '../tools/server.mjs';

const browser = await chromium.launch({channel: process.env.CHANNEL || 'chrome'});
const server = makeServer(async () => ({ contributors: 3, usedBy: 8200 }), async () => 72);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const local = new URL('../dist/', import.meta.url);
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Avoid touching the system clipboard or the network.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: text => window.copied = text } });
  });
  let stars = 1, count = 0, status = 200;
  await page.route('https://api.github.com/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const reply = (json, code = 200) => route.fulfill({
      json, status:code, headers: { 'Access-Control-Allow-Origin': '*' }
    });
    if (path.endsWith('/contributors')) return reply([{}]);
    if (path.endsWith('/languages')) return reply({ TypeScript: 8, JavaScript: 2 });
    if (path.endsWith('/pulls')) return reply({}, 502);
    if (path.startsWith('/search/')) return reply({total_count: 8});
    count++;
    const slug = path.slice('/repos/'.length);
    return reply({
      id: slug, full_name: slug, description: '<b>HTML</b> 中文介绍',
      owner: {}, stargazers_count: stars, forks_count: 2, open_issues_count: 13,
      has_issues: true, has_discussions: true
    }, status);
  });
  const card = page.locator('github-repo-card').first();
  const ready = async () => page.locator('github-repo-card[data-status=ready]').first().waitFor();
  await page.clock.install();
  await page.goto(new URL('card.html', local).href);
  await ready();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(count, 1);
  assert.equal(await card.locator('.heading').evaluate(h => h.offsetHeight), 192);
  assert.equal(await card.locator('.description').textContent(), '<b>HTML</b> 中文介绍');
  assert.equal(await card.locator('.description b').count(), 0);
  assert.equal(await card.locator('.languages span').first().evaluate(s => s.offsetWidth), 960);
  assert.deepEqual(await card.locator('.stat').allTextContents(), ['1Contributor', '8Issues', '1Star', '2Forks']);
  assert.equal(await card.locator('.frame a').getAttribute('href'), 'https://github.com/uettypi/Aero-Studio');

  stars = 2550;
  await page.clock.fastForward(121000);
  await page.waitForFunction(() => document.querySelector('github-repo-card')
    .shadowRoot.querySelector('.stats').textContent.includes('3kStars'));
  assert.equal(count, 2);
  // Hide and restore the card to verify that an invisible frame does not keep polling.
  await card.evaluate(el => { el.style.display = 'none'; });
  await page.waitForFunction(() => !document.querySelector('github-repo-card').inView);
  await page.clock.fastForward(240000);
  assert.equal(count, 2);
  await card.evaluate(el => { el.style.display = ''; });
  await page.waitForFunction(() => document.querySelector('github-repo-card').inView);
  await ready();
  assert.equal(count, 3);
  status = 500;
  await card.evaluate(el => el.refresh());
  assert.equal(await card.getAttribute('data-status'), 'offline');
  assert.match(await card.locator('.stats').textContent(), /3kStars/);
  status = 404;
  await card.evaluate(el => el.refresh());
  assert.equal(await card.getAttribute('data-status'), 'missing');
  assert.doesNotMatch(await card.locator('.stats').textContent(), /3kStars/);
  status = 200;
  console.log('OK: local card, safe description, timed updates, visibility, cached errors');

  await page.goto(origin + '/?repo=demo/repo');
  await ready();
  assert.equal(await card.getAttribute('repo'), 'demo/repo');
  assert.deepEqual(await card.locator('.stat').allTextContents(),
    ['3Contributors', '8kUsed by', '72Discussions', '3kStars', '2Forks']);
  await page.fill('#repo', 'not-a-repo');
  await page.click('#generate');
  assert.ok(await page.isVisible('#error'));
  await page.fill('#repo', 'https://github.com/org/project.git');
  await page.click('#generate');
  await ready();
  await page.click('#help');
  assert.ok(await page.isVisible('dialog'));
  await page.click('#close');
  assert.ok(!await page.isVisible('dialog'));
  const snippets = {};
  for (const mode of ['iframe', 'inline', 'js']) {
    await page.click('[data-mode=' + mode + ']');
    await page.click('#copy');
    snippets[mode] = await page.evaluate(() => window.copied);
    assert.ok(snippets[mode].includes('org/project'));
  }
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
  const html = await readFile(await download.path(), 'utf8');
  assert.match(html, /repo="org\/project"/);
  assert.ok(!html.includes('data-sidebar='));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: 900});
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    const {width:w, height:h} = await card.boundingBox();
    assert.ok(Math.abs(w - h*2) < 1);
  }
  console.log('OK: generator, help, three copy modes, HTML download and responsive layout');
  for (const [mode, snippet] of Object.entries({...snippets, download:html})) {
    const source = mode === 'download' ? snippet :
      '<!doctype html><style>body{margin:0}section{display:flex;width:655px}</style><section>' + snippet + '</section>';
    const testUrl = origin + '/test-' + mode;
    await page.route(testUrl, route => route.fulfill({ contentType: 'text/html', body:source }));
    await page.goto(testUrl);
    const frame = mode === 'iframe' ? page.frameLocator('iframe') : page;
    const embedded = frame.locator('github-repo-card[data-status=ready]');
    await embedded.waitFor();
    assert.equal(await embedded.getAttribute('repo'), 'org/project');
    const box = await embedded.boundingBox();
    assert.equal(box.width, mode === 'download' ? 1280 : 655);
    assert.ok(Math.abs(box.height * 2 - box.width) < 1);
    if (mode === 'js') {
      await page.evaluate(() => {
        document.querySelector('section').style.display = 'block';
        document.querySelector('github-repo-card').setAttribute('repo','a/'.padEnd(102,'w'));
      });
      await ready();
      assert.ok(await embedded.locator('.description').evaluate(d => d.offsetTop + d.offsetHeight <= 450));
    }
    console.log('OK: ' + mode + ' renders in a separate document');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
