// Service worker update test: serves a copy of the app, publishes a new version, and checks that the
// notice appears, the reload shows the new version, old caches go away and downloaded audio stays.
// Run: node tests/e2e/update.mjs (needs playwright; starts its own server)
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';

const ROOT = new URL('../../', import.meta.url);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2'};
const OLD_SW = `const CACHE='lr-shell-v2';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./','index.html'])));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>e.respondWith(fetch(e.request).catch(()=>caches.match(e.request))));`;

// Not 'v2': that is the old worker's real cache name.
let release = 'r1', broken = false;
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html';
  try {
    if (broken && path === 'src/parser.js') throw new Error('broken deploy');
    let body = await readFile(new URL(path, ROOT));
    if (path === 'sw.js') body = release === 'old' ? OLD_SW : String(body).replace(/const VERSION='[^']*'/, `const VERSION='${release}'`);
    if (path === 'index.html') body = String(body).replace('<html', `<html data-release="${release}"`);
    // Same HTTP caching as GitHub Pages: the update must not pick up files from the browser's HTTP cache.
    res.writeHead(200, {'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'max-age=600'});
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, r));
const URL_ = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch();
const shown = p => p.evaluate(() => document.documentElement.dataset.release);
const shells = p => p.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('lr-shell-')));
const checkNow = p => p.evaluate(async () => { await (await navigator.serviceWorker.ready).update().catch(() => {}); });
const controlled = p => p.waitForFunction(() => navigator.serviceWorker.controller);
const started = p => p.waitForFunction(() => document.querySelectorAll('.s').length > 0);
let failed = 0;
async function scenario(name, first, fn) {
  release = first; broken = false;
  const ctx = await browser.newContext();
  ctx.setDefaultTimeout(10000);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(URL_); await controlled(page); await started(page);
    await fn(page, ctx);
    assert.deepEqual(errors, []);
    console.log('ok  ', name);
  } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message, errors); }
  await ctx.close();
}

await scenario('new version: notice, reload, old cache removed, audio kept', 'r1', async page => {
  await page.waitForTimeout(800);
  assert.equal(await page.isVisible('#update'), false, 'no notice on the first visit');
  await page.evaluate(async () => (await caches.open('lr-audio-v1')).put('/audio/x/y.mp3', new Response('a')));
  release = 'r2';
  await page.reload(); // the old version keeps working as a whole until accepted
  assert.equal(await shown(page), 'r1');
  await page.waitForSelector('#update', {state: 'visible'});
  if (process.env.SHOT) await page.screenshot({path: process.env.SHOT});
  await Promise.all([page.waitForEvent('load'), page.click('#update-now')]);
  await started(page);
  assert.equal(await shown(page), 'r2');
  assert.deepEqual(await shells(page), ['lr-shell-r2']);
  assert.ok(await page.evaluate(async () => !!await (await caches.open('lr-audio-v1')).match('/audio/x/y.mp3')), 'audio kept');
  await page.waitForTimeout(800);
  assert.equal(await page.isVisible('#update'), false, 'no notice after updating');
});

await scenario('two tabs, "later" and hidden during a test', 'r1', async (page, ctx) => {
  const other = await ctx.newPage();
  await other.goto(URL_); await controlled(other); await started(other);
  release = 'r3'; await checkNow(page);
  await page.waitForSelector('#update', {state: 'visible'});
  await other.waitForSelector('#update', {state: 'visible'});
  await page.evaluate(() => document.body.classList.add('v-test'));
  assert.equal(await page.isVisible('#update'), false, 'hidden during a test');
  await page.evaluate(() => document.body.classList.remove('v-test'));
  await page.click('#update-later');
  assert.equal(await page.isVisible('#update'), false);
  await Promise.all([other.waitForEvent('load'), other.click('#update-now')]);
  assert.equal(await shown(other), 'r3');
  assert.equal(await shown(page), 'r1', 'the other tab is not reloaded by surprise');
});

await scenario('broken deploy keeps the old version; offline start works', 'r1', async (page, ctx) => {
  release = 'r4'; broken = true; await checkNow(page);
  await page.waitForTimeout(1000);
  assert.equal(await page.isVisible('#update'), false);
  await ctx.setOffline(true);
  await page.reload(); await started(page);
  assert.equal(await shown(page), 'r1');
});

await scenario('moves on from the old network-first worker without a notice', 'old', async page => {
  release = 'r5';
  await page.reload(); await started(page);
  await page.waitForFunction(async () => (await caches.keys()).includes('lr-shell-r5') && !(await caches.keys()).includes('lr-shell-v2'));
  await page.waitForTimeout(800);
  assert.equal(await shown(page), 'r5');
  assert.equal(await page.isVisible('#update'), false);
});

await browser.close(); server.close();
process.exit(failed ? 1 : 0);
