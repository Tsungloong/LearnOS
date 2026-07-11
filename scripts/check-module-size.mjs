import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const BASELINE_PATH = path.join(SCRIPT_DIR, 'module-size-baseline.json');
const SOURCE_ROOTS = ['core', 'server', 'desktop', 'hub', 'lib', 'packages', 'plugins'];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.cjs', '.mjs']);
const EXCLUDED_DIRECTORIES = new Set([
  '.git',
  'node_modules',
  'coverage',
  'dist',
  'dist-server',
  'dist-computer-use',
  'dist-sandbox',
  'dist-renderer',
  'vendor',
  '__tests__',
  'tests',
  'test',
  'fixtures',
]);

function toRepoPath(filePath) {
  return path.relative(REPO_ROOT, filePath).split(path.sep).join('/');
}

function isGeneratedOrTestFile(filePath) {
  const name = path.basename(filePath);
  return /\.(?:test|spec)\.[^.]+$/u.test(name)
    || /\.bundle\.(?:js|cjs|mjs)$/u.test(name)
    || name.endsWith('.min.js');
}

function collectSourceFiles(directory, output) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && EXCLUDED_DIRECTORIES.has(entry.name)) continue;
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(entryPath, output);
      continue;
    }
    if (!SOURCE_EXTENSIONS.has(path.extname(entry.name))) continue;
    if (isGeneratedOrTestFile(entryPath)) continue;
    output.push(entryPath);
  }
}

function physicalLineCount(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  if (source.length === 0) return 0;
  return source.split(/\r\n|\n|\r/u).length;
}

function loadBaseline() {
  if (!fs.existsSync(BASELINE_PATH)) {
    return { limit: 700, legacy: {} };
  }
  return JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
}

function printRows(rows) {
  if (rows.length === 0) {
    console.log('No production modules exceed the configured line budget.');
    return;
  }
  const width = Math.max(...rows.map(row => String(row.lines).length), 5);
  for (const row of rows) {
    console.log(`${String(row.lines).padStart(width)}  ${row.file}`);
  }
}

const baseline = loadBaseline();
const limit = Number.isInteger(baseline.limit) ? baseline.limit : 700;
const sourceFiles = [];
for (const root of SOURCE_ROOTS) {
  collectSourceFiles(path.join(REPO_ROOT, root), sourceFiles);
}

const oversized = sourceFiles
  .map(filePath => ({ file: toRepoPath(filePath), lines: physicalLineCount(filePath) }))
  .filter(row => row.lines > limit)
  .sort((left, right) => right.lines - left.lines || left.file.localeCompare(right.file));

if (process.argv.includes('--report')) {
  console.log(`Module line budget: ${limit}`);
  console.log(`Oversized production modules: ${oversized.length}`);
  printRows(oversized);
  process.exit(0);
}

const currentByFile = new Map(oversized.map(row => [row.file, row]));
const violations = [];
for (const row of oversized) {
  const exception = baseline.legacy?.[row.file];
  if (!exception) {
    violations.push(`${row.file}: ${row.lines} lines (new oversized module; limit ${limit})`);
    continue;
  }
  if (!Number.isInteger(exception.maxLines) || row.lines > exception.maxLines) {
    violations.push(`${row.file}: ${row.lines} lines (legacy ceiling ${exception.maxLines ?? 'missing'})`);
  }
}

for (const file of Object.keys(baseline.legacy || {})) {
  if (!currentByFile.has(file)) {
    violations.push(`${file}: legacy exception is stale; remove it from module-size-baseline.json`);
  }
}

if (violations.length > 0) {
  console.error(`Module size check failed (${violations.length} violation${violations.length === 1 ? '' : 's'}):`);
  for (const violation of violations) console.error(`- ${violation}`);
  console.error(`Run "node scripts/check-module-size.mjs --report" for the current inventory.`);
  process.exit(1);
}

console.log(`Module size check passed: ${sourceFiles.length} production modules checked; ${oversized.length} legacy exceptions did not grow.`);
