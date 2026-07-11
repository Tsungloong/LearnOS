import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const BASELINE_PATH = path.join(SCRIPT_DIR, 'architecture-boundary-baseline.json');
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

function scriptKind(filePath) {
  switch (path.extname(filePath)) {
    case '.tsx': return ts.ScriptKind.TSX;
    case '.js':
    case '.cjs':
    case '.mjs': return ts.ScriptKind.JS;
    default: return ts.ScriptKind.TS;
  }
}

function hasOwningObject(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isClassLike(current)) return true;
    if (ts.isMethodDeclaration(current) && ts.isObjectLiteralExpression(current.parent)) return true;
  }
  return false;
}

function analyzeFile(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const forwarders = source.match(/\.(?:apply|call)\(\s*this\b/gu)?.length || 0;
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(filePath),
  );
  let borrowedThis = 0;
  function visit(node) {
    if (node.kind === ts.SyntaxKind.ThisKeyword && !hasOwningObject(node)) {
      borrowedThis += 1;
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return { forwarders, borrowedThis };
}

function loadBaseline() {
  if (!fs.existsSync(BASELINE_PATH)) return { legacy: {} };
  return JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
}

const sourceFiles = [];
for (const root of SOURCE_ROOTS) {
  collectSourceFiles(path.join(REPO_ROOT, root), sourceFiles);
}

const rows = sourceFiles
  .map(filePath => ({ file: toRepoPath(filePath), ...analyzeFile(filePath) }))
  .filter(row => row.forwarders > 0 || row.borrowedThis > 0)
  .sort((left, right) => (
    right.forwarders + right.borrowedThis - left.forwarders - left.borrowedThis
    || left.file.localeCompare(right.file)
  ));

if (process.argv.includes('--report')) {
  console.log(`Context-coupled production modules: ${rows.length}`);
  for (const row of rows) {
    console.log(`${row.forwarders}\t${row.borrowedThis}\t${row.file}`);
  }
  process.exit(0);
}

const baseline = loadBaseline();
const currentByFile = new Map(rows.map(row => [row.file, row]));
const violations = [];
for (const row of rows) {
  const legacy = baseline.legacy?.[row.file];
  if (!legacy) {
    violations.push(`${row.file}: new context coupling (forwarders=${row.forwarders}, borrowedThis=${row.borrowedThis})`);
    continue;
  }
  if (row.forwarders > legacy.forwarders || row.borrowedThis > legacy.borrowedThis) {
    violations.push(
      `${row.file}: context coupling grew `
      + `(forwarders ${row.forwarders}/${legacy.forwarders}, borrowedThis ${row.borrowedThis}/${legacy.borrowedThis})`,
    );
    continue;
  }
  if (row.forwarders < legacy.forwarders || row.borrowedThis < legacy.borrowedThis) {
    violations.push(
      `${row.file}: architecture ceiling is stale; lower the baseline `
      + `(forwarders ${row.forwarders}/${legacy.forwarders}, borrowedThis ${row.borrowedThis}/${legacy.borrowedThis})`,
    );
  }
}

for (const file of Object.keys(baseline.legacy || {})) {
  if (!currentByFile.has(file)) {
    violations.push(`${file}: stale architecture exception; remove it from architecture-boundary-baseline.json`);
  }
}

if (violations.length > 0) {
  console.error(`Architecture boundary check failed (${violations.length} violation${violations.length === 1 ? '' : 's'}):`);
  for (const violation of violations) console.error(`- ${violation}`);
  console.error('Run "node scripts/check-architecture-boundaries.mjs --report" for the current inventory.');
  process.exit(1);
}

console.log(
  `Architecture boundary check passed: ${sourceFiles.length} production modules checked; `
  + `${rows.length} legacy context-coupling exceptions did not grow.`,
);
