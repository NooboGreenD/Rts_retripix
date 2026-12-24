/* Copy the freshly built single-file game to the repository root.
   The root malaya-voda.html is the portable offline copy; the desktop
   package uses the same file from dist/. */
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const source = join(root, 'dist', 'index.html');
const target = join(root, 'malaya-voda.html');
const renderer = join(root, 'desktop', 'renderer', 'index.html');

try {
  await stat(source);
} catch {
  console.error('dist/index.html is missing. Run `npm run build:web` first.');
  process.exit(1);
}

const html = await readFile(source, 'utf8');
if (!html.includes('<div id="root">') || html.includes('/src/main.tsx')) {
  console.error('dist/index.html does not look like a finished single-file build.');
  process.exit(1);
}

await copyFile(source, target);
await mkdir(dirname(renderer), { recursive: true });
await copyFile(source, renderer);
console.log(`standalone: ${target} (${(html.length / 1024).toFixed(0)} KB)`);
