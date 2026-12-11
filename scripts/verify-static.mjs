import { readdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const failures = [];
const checked = [];

function checkFile(file) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) {
    failures.push(`Syntax error: ${file}\n${result.stderr || result.stdout}`);
  } else checked.push(file);
}

for (const folder of ['src', 'tests', 'scripts']) {
  for (const name of readdirSync(resolve(root, folder)).filter((value) => value.endsWith('.js') || value.endsWith('.mjs')).sort()) {
    checkFile(join(root, folder, name));
  }
}

const htmlPath = resolve(root, 'public/index.html');
const html = readFileSync(htmlPath, 'utf8');
const scriptBlocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1])
  .filter((body) => body.trim().length > 0);
if (scriptBlocks.length === 0) failures.push('No inline browser application script found.');

const tempDir = mkdtempSync(join(tmpdir(), 'orvanta-static-'));
try {
  scriptBlocks.forEach((body, index) => {
    const file = join(tempDir, `browser-${index}.js`);
    writeFileSync(file, body);
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) failures.push(`Browser script syntax error (${index}):\n${result.stderr || result.stdout}`);
    else checked.push(`public/index.html:inline-script-${index}`);
  });
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map((match) => match[1]);
const idSet = new Set(ids);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicates.length) failures.push(`Duplicate HTML IDs: ${[...new Set(duplicates)].join(', ')}`);

const lookups = [...html.matchAll(/\$\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1]);
const unresolved = [...new Set(lookups.filter((id) => !idSet.has(id)))];
if (unresolved.length) failures.push(`Unresolved literal DOM lookups: ${unresolved.join(', ')}`);

console.log(`ORVANTA static verification`);
console.log(`- JS files checked: ${checked.length}`);
console.log(`- HTML IDs: ${idSet.size} unique / ${ids.length} declarations`);
console.log(`- Literal DOM lookups: ${lookups.length}; unresolved: ${unresolved.length}`);
if (failures.length) {
  console.error(`\n${failures.join('\n\n')}`);
  process.exitCode = 1;
} else {
  console.log('PASS: all static verification checks succeeded.');
}
