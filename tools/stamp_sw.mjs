// Writes the hash of the app shell into sw.js as VERSION, so any change gives users an update.
// Run after editing index.html, src/, fonts, icons or sw.js:  node tools/stamp_sw.mjs
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const ROOT = new URL('../', import.meta.url);
const VERSION_RE = /const VERSION='([^']*)'/;
const isText = p => /\.(html|js|webmanifest)$/.test(p);
// Ignore line endings: a Windows checkout must give the same hash.
const read = p => isText(p) ? readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n') : readFileSync(new URL(p, ROOT));

export const shellFiles = () => {
  const list = read('sw.js').match(/const SHELL=\[([\s\S]*?)\]/)[1];
  return [...list.matchAll(/'([^']+)'/g)].map(m => m[1]).filter(p => p !== './');
};
export const stampedVersion = () => read('sw.js').match(VERSION_RE)[1];
export function computeVersion() {
  const h = createHash('sha256');
  h.update(read('sw.js').replace(VERSION_RE, "const VERSION=''"));
  for (const p of shellFiles()) h.update('\0' + p + '\0').update(read(p));
  return h.digest('hex').slice(0, 10);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const v = computeVersion();
  writeFileSync(new URL('sw.js', ROOT), read('sw.js').replace(VERSION_RE, `const VERSION='${v}'`));
  console.log('sw.js VERSION =', v);
}
