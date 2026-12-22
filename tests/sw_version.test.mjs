// The service worker serves the shell from cache, so a missed VERSION bump would leave users on old files.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {computeVersion, shellFiles, stampedVersion} from '../tools/stamp_sw.mjs';

const root = new URL('../', import.meta.url);

test('sw.js VERSION matches the shell (else run: node tools/stamp_sw.mjs)', () => {
  assert.equal(stampedVersion(), computeVersion());
});

test('every module and font the page uses is in the shell list', () => {
  const shell = shellFiles();
  const modules = readdirSync(new URL('src/', root), {recursive: true}).map(f => 'src/' + f.replaceAll('\\', '/')).filter(f => f.endsWith('.js'));
  const fonts = [...readFileSync(new URL('index.html', root), 'utf8').matchAll(/url\((fonts\/[^)]+)\)/g)].map(m => m[1]);
  for (const f of [...modules, ...fonts]) assert.ok(shell.includes(f), f + ' is missing from SHELL in sw.js');
});
