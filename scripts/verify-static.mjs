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
const tempDir = mkdtempSync(join(tmpdir(), 'orvanta-static-'));
const clientScripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']\/js\/([^"']+\.js)["'][^>]*><\/script>/gi)].map((match) => match[1]);
if (scriptBlocks.length === 0 && clientScripts.length === 0) failures.push('No browser application script found.');
const jsDir = resolve(root, 'public/js');
const jsFiles = readdirSync(jsDir).filter((name) => name.endsWith('.js')).sort();
for (const name of clientScripts) if (!jsFiles.includes(name)) failures.push(`index.html loads a missing script: /js/${name}`);
for (const name of jsFiles) {
  if (!clientScripts.includes(name)) failures.push(`public/js/${name} is not loaded by index.html`);
  // Client files are classic browser scripts, so check them as scripts, not as ES modules.
  const copy = join(tempDir, name.replace(/\.js$/, '.cjs'));
  writeFileSync(copy, readFileSync(join(jsDir, name), 'utf8'));
  const result = spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
  if (result.status !== 0) failures.push(`Browser script syntax error (public/js/${name}):\n${result.stderr || result.stdout}`);
  else checked.push(`public/js/${name}`);
}
const clientText = [html, ...jsFiles.map((name) => readFileSync(join(jsDir, name), 'utf8'))].join('\n');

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

const controls = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)];
const labels = [...html.matchAll(/<label\b([^>]*)>[\s\S]*?<\/label>/gi)];
const labeledIds = new Set(labels.flatMap(([, attributes]) => {
  const match = attributes.match(/\bfor\s*=\s*["']([^"']+)["']/i);
  return match ? [match[1]] : [];
}));
const unlabeledControls = controls.filter((control) => {
  const [, tag, attributes] = control;
  const id = attributes.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1];
  const hasAriaLabel = /\baria-label(?:ledby)?\s*=\s*["'][^"']+["']/i.test(attributes);
  const insideLabel = labels.some((label) => label.index <= control.index && label.index + label[0].length >= control.index + control[0].length);
  return !hasAriaLabel && !insideLabel && (!id || !labeledIds.has(id));
});
if (unlabeledControls.length) {
  failures.push(`HTML controls without accessible labels: ${unlabeledControls.map(([, tag, attributes]) => {
    const id = attributes.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1];
    return id ? `${tag}#${id}` : tag;
  }).join(', ')}`);
}

const lookups = [...clientText.matchAll(/\$\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1]);
const clientIds = new Set([...clientText.matchAll(/\bid\s*=\s*["']([^"'$]+)["']/g)].map((match) => match[1]));
const unresolved = [...new Set(lookups.filter((id) => !idSet.has(id) && !clientIds.has(id)))];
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
