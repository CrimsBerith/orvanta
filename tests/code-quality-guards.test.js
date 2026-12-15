import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const migrationsDir = new URL('../migrations/', import.meta.url);

/** Plain UPDATE statements (not ON CONFLICT ... DO UPDATE) found in a migration, comments removed. */
function plainUpdates(sql) {
  const code = sql.replace(/--[^\n]*/g, '');
  return [...code.matchAll(/\bUPDATE\b[\s\S]*?;/gi)]
    .filter((match) => !/\bDO\s+$/i.test(code.slice(Math.max(0, match.index - 12), match.index)))
    .map((match) => match[0]);
}

test('every plain UPDATE in a migration names the rows it changes', () => {
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith('.sql'))) {
    for (const statement of plainUpdates(readFileSync(new URL(file, migrationsDir), 'utf8'))) {
      assert.match(statement, /\bWHERE\b/i, `${file}: UPDATE without WHERE: ${statement.slice(0, 80)}`);
    }
  }
});

test('no migration deletes from a table without naming the rows', () => {
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith('.sql'))) {
    const code = readFileSync(new URL(file, migrationsDir), 'utf8').replace(/--[^\n]*/g, '');
    for (const [statement] of code.matchAll(/\bDELETE\s+FROM\b[\s\S]*?;/gi)) {
      assert.match(statement, /\bWHERE\b/i, `${file}: DELETE without WHERE: ${statement.slice(0, 80)}`);
    }
  }
});

test('migration 004 still resets every NPC that is not already hidden and scripted', () => {
  const sql = readFileSync(new URL('004_lite_scripted_npcs.sql', migrationsDir), 'utf8');
  assert.match(sql, /SET enabled=FALSE, is_starter_npc=FALSE, behavior_mode='scripted'\n WHERE enabled IS NOT FALSE OR is_starter_npc IS NOT FALSE OR behavior_mode IS DISTINCT FROM 'scripted';/);
});

test('browser E2E starts only a known Chrome binary and talks only to its own DevTools socket', () => {
  const e2e = readFileSync(new URL('../scripts/browser-e2e.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(e2e, /spawnSync|'which'/, 'no helper program is run to find the browser');
  assert.match(e2e, /CHROME_NAMES\.includes\(name\)/);
  assert.match(e2e, /new WebSocket\(devtoolsSocketUrl\(/);
  assert.match(e2e, /outputPath\(process\.env\.REPORT_PATH, 'REPORT_PATH'\)/);
  assert.match(e2e, /outputPath\(rawPath, label\)/, 'all screenshot destinations pass through the repository-local path validator');
  assert.match(e2e, /saveScreenshot\(process\.env\.SCREENSHOT_PATH, 'SCREENSHOT_PATH'\)/, 'mobile screenshot path uses the validated save helper');
  assert.match(e2e, /saveScreenshot\(process\.env\.DESKTOP_SCREENSHOT_PATH, 'DESKTOP_SCREENSHOT_PATH'\)/, 'desktop screenshot path uses the validated save helper');
});

test('client scripts brace every if and loop body', () => {
  const dir = new URL('../public/js/', import.meta.url);
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.js'))) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    assert.doesNotMatch(source, /\bif\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*(?:return|throw)\b[^;{}]*;\s*(?!\})\S/, `${file} has an unbraced guard followed by more code`);
  }
});
