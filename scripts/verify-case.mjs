/* Fail when file names or import paths would behave differently on a
   case-insensitive filesystem (Windows, macOS). Two hazards are checked:

   1. Duplicate names in one folder: two files whose names are equal
      ignoring case, so git checkout or the bundler sees one of them.
   2. Diverging imports: a relative import that resolves to one file on
      a case-sensitive filesystem and to a different file (or none) on a
      case-insensitive one — Vite tries .ts before .tsx, so an import of
      "./Title" can pick up "title.ts" on Windows while Linux picks
      "Title.tsx".

   Uses only Node builtins, so it runs before `npm ci` as well. */
import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));

// The order Vite tries extensions for an extensionless specifier.
const EXTENSIONS = ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json', '.css'];

const problems = [];

async function walk(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, out);
    else out.push(path);
  }
  return out;
}

const stripExt = (name) => name.replace(/\.[^.]+$/, '');

/* ---- 1) duplicate names inside a folder, ignoring case ---- */

const scanned = [
  ...(await walk(join(root, 'src'))),
  ...(await walk(join(root, 'desktop'))),
  ...(await walk(join(root, 'scripts'))),
];

const folders = new Map();
for (const file of scanned) {
  const dir = dirname(file);
  const name = basename(file);
  if (!folders.has(dir)) folders.set(dir, new Map());
  const byLower = folders.get(dir);
  const key = name.toLowerCase();
  const previous = byLower.get(key);
  if (previous && previous !== name) {
    problems.push(
      `${relative(root, dir)}: "${previous}" and "${name}" are equal ignoring case — ` +
        'they collide on Windows and macOS',
    );
  } else {
    byLower.set(key, name);
  }
}

/* ---- 2) relative imports resolving differently by case ---- */

const dirCache = new Map();
async function listDir(dir) {
  if (!dirCache.has(dir)) {
    let entries = [];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      /* missing directory: reported through a failed resolution */
    }
    dirCache.set(dir, {
      exact: new Map(entries.map((e) => [e.name, e])),
      lower: new Map(entries.map((e) => [e.name.toLowerCase(), e])),
    });
  }
  return dirCache.get(dir);
}

/* Resolve `spec` (relative to `fromFile`) picking entries either with
   exact case or the first case-insensitive match. Returns the absolute
   path of the resolved file, or null. */
async function resolve(fromFile, spec, exactCase) {
  const parts = spec.split('/');
  let dir = dirname(fromFile);
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (part === '.' || part === '') continue;
    if (part === '..') {
      dir = dirname(dir);
      continue;
    }
    const listing = await listDir(dir);
    const hit = exactCase ? listing.exact.get(part) : listing.lower.get(part.toLowerCase());
    if (!hit || !hit.isDirectory()) return null;
    dir = join(dir, hit.name);
  }

  const last = parts[parts.length - 1];
  if (last === '.' || last === '..') return null;
  const listing = await listDir(dir);
  const pick = (name) => {
    const hit = exactCase ? listing.exact.get(name) : listing.lower.get(name.toLowerCase());
    return hit && hit.isFile() ? join(dir, hit.name) : null;
  };

  if (last.includes('.')) return pick(last);
  for (const ext of EXTENSIONS) {
    const hit = pick(last + ext);
    if (hit) return hit;
  }
  // Directory imports (index files) are not used in this project.
  return null;
}

const importPatterns = [
  // import x from '...'; export ... from '...'; import('...')
  /\b(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g,
  /\bimport\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  /\brequire\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g,
  // url(...) in CSS
  /\burl\(\s*['"]?(\.[^'")]+)['"]?\s*\)/g,
];

const codeFiles = scanned.filter((file) => /\.(?:ts|tsx|css|mjs|cjs)$/.test(file));

for (const file of codeFiles) {
  const source = await readFile(file, 'utf8');
  const specs = new Set();
  for (const pattern of importPatterns) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) specs.add(match[1]);
  }
  for (const spec of specs) {
    if (isAbsolute(spec) || spec.startsWith('data:') || spec.startsWith('http')) continue;
    const sensitive = await resolve(file, spec, true);
    const insensitive = await resolve(file, spec, false);
    const rel = relative(root, file);
    if (sensitive && insensitive && sensitive !== insensitive) {
      problems.push(
        `${rel}: import "${spec}" resolves to ${relative(root, insensitive)} on ` +
          `case-insensitive systems but ${relative(root, sensitive)} elsewhere — ` +
          'align the import case with the file name on disk',
      );
    } else if (!sensitive && insensitive) {
      problems.push(
        `${rel}: import "${spec}" only matches ${relative(root, insensitive)} ignoring ` +
          'case — it fails on Linux and in CI',
      );
    }
  }
}

if (problems.length) {
  console.error('case-safety verification failed:');
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`case-safety verification ok (${scanned.length} files, imports align with disk case)`);
