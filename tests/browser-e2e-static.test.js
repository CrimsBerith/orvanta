import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('browser E2E covers building, exploration, trade and attack on desktop and mobile', () => {
  const e2e = readFileSync(new URL('../scripts/browser-e2e.mjs', import.meta.url), 'utf8');
  for (const marker of ['[data-build="metal_extractor"]', '#sendExpeditionBtn', '#createTradeBtn', '#launchAttackBtn', 'E2E_DATABASE_URL', "['explore', 'community', 'combat']"]) {
    assert.ok(e2e.includes(marker), `${marker} missing`);
  }
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.ok(ci.includes('E2E_DATABASE_URL:'));
});
