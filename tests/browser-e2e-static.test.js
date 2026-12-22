import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('browser E2E covers building, exploration, trade and attack on desktop and mobile', () => {
  const e2e = readFileSync(new URL('../scripts/browser-e2e.mjs', import.meta.url), 'utf8');
  for (const marker of ['[data-build="deep_bore"]', '#sendExpeditionBtn', '#createTradeBtn', '#launchAttackBtn', 'E2E_DATABASE_URL', "const auditTabs = ['overview','buildings','research','fleet','combat','explore','npc-contracts','pirates','trade','diplomacy','science','defense','wreckage','galaxy','sectors','community','store']", "capturePanelScreenshot('desktop', tab)", "capturePanelScreenshot('mobile', tab)", 'panelScreenshots,', "Input.dispatchKeyEvent", 'focusVisible', "Emulation.setTouchEmulationEnabled", 'pointer: coarse', 'assertTouchTargets']) {
    assert.ok(e2e.includes(marker), `${marker} missing`);
  }
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.ok(ci.includes('E2E_DATABASE_URL:'));
  assert.ok(ci.includes('PANEL_SCREENSHOT_DIR: artifacts/panels'), 'CI must upload desktop/mobile panel screenshots');
});

test('browser E2E merges precise Chromium coverage across the authenticated page reload',()=>{
  const e2e=readFileSync(new URL('../scripts/browser-e2e.mjs',import.meta.url),'utf8');
  assert.ok(e2e.includes("Profiler.startPreciseCoverage',{callCount:true,detailed:true}"));
  assert.ok(e2e.includes("Profiler.takePreciseCoverage"));
  assert.ok(e2e.includes("browserCoverageSnapshots.push"));
  assert.ok(e2e.includes("BROWSER_COVERAGE_PATH"));
});

test('plan item F2: the journey covers the guide, the six paths, a colony and the return report', () => {
  const e2e = readFileSync(new URL('../scripts/browser-e2e.mjs', import.meta.url), 'utf8');
  for (const marker of [
    '#guideClaimBtn', "claimGuideStep(2)", "claimGuideStep(3)", 'NEW PATH', 'data-science-tech="ballast_holds"', 'data-diplo-goodwill',
    '#tradeLaunchBtn', '#launchColonyBtn', '#returnReportSeenBtn', 'Mobile: the guide card fits 390px', 'Mobile: the return report fits 390px'
  ]) {
    assert.ok(e2e.includes(marker), `${marker} missing`);
  }
  assert.equal((e2e.match(/import\('pg'\)/g) || []).length, 1, 'database writes share one helper');
});
