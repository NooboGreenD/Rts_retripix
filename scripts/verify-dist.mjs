/* Fail loudly if the web build is not really a self-contained file. */
import { readFile, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const file = join(root, 'dist', 'index.html');
const { size } = await stat(file);
const html = await readFile(file, 'utf8');
const problems = [];

if (size < 100_000) problems.push(`dist/index.html is suspiciously small (${size} bytes)`);
if (!html.includes('<div id="root">')) problems.push('missing #root mount point');
if (html.includes('/src/main.tsx') || html.includes('src="src/')) problems.push('still references unbundled source files');
if (!html.includes('data:font/woff2')) problems.push('fonts were not inlined');
for (const match of html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)) {
  if (!match[1].startsWith('http://www.w3.org')) problems.push(`external resource: ${match[1]}`);
}
if (problems.length) {
  console.error('dist verification failed:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log(`dist verification ok (${(size / 1024).toFixed(0)} KB, fonts inlined, no external resources)`);
