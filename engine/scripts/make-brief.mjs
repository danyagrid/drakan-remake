import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const engineDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(engineDir, '..');
const outDir = path.join(engineDir, 'dist');
const outFile = path.join(outDir, 'BRIEF.txt');

function assertInsideRepo(targetPath) {
  const rel = path.relative(repoRoot, targetPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Refusing to access path outside repository root.');
  }
}

function readGit(args) {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch {
    return '(unavailable)';
  }
}

function readDoc(relPath) {
  const fullPath = path.join(repoRoot, relPath);
  assertInsideRepo(fullPath);
  if (!fs.existsSync(fullPath)) {
    return `=== ${relPath} ===\n(missing)\n`;
  }
  const content = fs.readFileSync(fullPath, 'utf8').trimEnd();
  return `=== ${relPath} ===\n${content}\n`;
}

function checkManifest(relPath) {
  const fullPath = path.join(repoRoot, relPath);
  assertInsideRepo(fullPath);
  if (!fs.existsSync(fullPath)) {
    return { present: false, summary: `${relPath}: present=false` };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const exportVer = typeof raw.exportVersion === 'number' ? `r${raw.exportVersion}` : 'unknown';
    const contractVer = typeof raw.contractVersion === 'string' ? raw.contractVersion : 'unknown';
    const defaultLevel = typeof raw.defaultLevel === 'string' ? raw.defaultLevel : 'unknown';
    const levelsCount = Array.isArray(raw.levels) ? raw.levels.length : 0;
    const fallbacks = raw.fallbacks ? JSON.stringify(raw.fallbacks) : '{}';
    return {
      present: true,
      summary: [
        `${relPath}: present=true`,
        `  exportVersion   : ${exportVer} (bundle ${exportVer})`,
        `  contractVersion : ${contractVer}`,
        `  defaultLevel    : ${defaultLevel}`,
        `  levels          : ${levelsCount}`,
        `  fallbacks       : ${fallbacks}`,
      ].join('\n'),
    };
  } catch {
    return { present: true, summary: `${relPath}: present=true (failed to parse JSON)` };
  }
}

function main() {
  assertInsideRepo(outFile);
  if (fs.existsSync(outFile) && fs.statSync(outFile).isDirectory()) {
    throw new Error('Refusing to overwrite directory at engine/dist/BRIEF.txt.');
  }
  fs.mkdirSync(outDir, { recursive: true });

  const pkgPath = path.join(engineDir, 'package.json');
  assertInsideRepo(pkgPath);
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = typeof pkg.version === 'string' ? `v${pkg.version}` : 'unknown';
  const branch = readGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  const gitLog = readGit(['log', '-n', '15', '--oneline']);
  const gitStatus = readGit(['status', '--short']) || '(clean)';

  const realExport = checkManifest('engine/public/export/manifest.json');
  const mockExport = checkManifest('engine/public/export-mock/manifest.json');

  const sections = [
    [
      '=== DRAKAN REMAKE — ARCHITECT BRIEF ===',
      `Generated : ${new Date().toISOString()}`,
      `Version   : ${version}`,
      `Branch    : ${branch}`,
    ].join('\n'),
    `=== git log -n 15 --oneline ===\n${gitLog}`,
    `=== git status --short ===\n${gitStatus}`,
    [
      '=== Local Export Check ===',
      realExport.present
        ? realExport.summary
        : `${realExport.summary} (fallback to export-mock)`,
      mockExport.summary,
    ].join('\n'),
    readDoc('contracts/STATUS_ENGINE.md').trimEnd(),
    readDoc('contracts/STATUS_PIPELINE.md').trimEnd(),
    readDoc('docs/ROADMAP.md').trimEnd(),
    readDoc('pipeline/PLANS_AND_FIXES.md').trimEnd(),
  ];

  const output = `${sections.join('\n\n')}\n`;
  fs.writeFileSync(outFile, output, 'utf8');
  const bytes = Buffer.byteLength(output, 'utf8');
  console.log(`Wrote engine/dist/BRIEF.txt (${bytes} bytes)`);
}

main();
