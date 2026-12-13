// Plan item C3: the first ten minutes bring five success moments and a taste of each path, and can be skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE_MINUTES, GUIDE_STEPS, GUIDE_TOTAL, applyGuideCap, guideCapSeconds, guideTimeline } from '../src/guide.js';

test('the guide reaches five success moments inside ten minutes with the real catalog timers', () => {
  const timeline = guideTimeline();
  assert.equal(timeline.moments.length, 5);
  assert.ok(timeline.minutes <= GUIDE_MINUTES, `the guide takes ${timeline.minutes.toFixed(1)} minutes`);
  // Even a slow reader, a minute per card, still finishes in about ten minutes.
  assert.ok(guideTimeline({ clickSeconds: 60 }).minutes <= GUIDE_MINUTES + 2);
});

test('every step is affordable from the starting resources and the rewards before it', () => {
  for (const [index, resources] of guideTimeline().lowest.entries()) {
    for (const [key, value] of Object.entries(resources)) assert.ok(value >= 0, `step ${index + 1} leaves ${key} at ${value}`);
  }
});

test('each step caps only the timer it asks for, and a cap never lengthens a timer', () => {
  assert.equal(GUIDE_TOTAL, 4);
  assert.equal(guideCapSeconds(0, 'building', 'deep_bore'), 60);
  assert.equal(guideCapSeconds(0, 'building', 'codex'), null);
  assert.equal(guideCapSeconds(0, 'expedition'), null);
  assert.equal(guideCapSeconds(1, 'expedition'), 60);
  assert.equal(guideCapSeconds(2, 'research'), 110);
  assert.equal(guideCapSeconds(2, 'contract', 'escort'), 110);
  assert.equal(guideCapSeconds(2, 'contract', 'combat'), null);
  for (const category of ['combat', 'recovery', 'survey']) assert.equal(guideCapSeconds(3, 'contract', category), 120);
  assert.equal(guideCapSeconds(4, 'research'), null, 'a finished guide caps nothing');
  assert.equal(applyGuideCap(300, 60), 60);
  assert.equal(applyGuideCap(30, 60), 30);
  assert.equal(applyGuideCap(300, null), 300);
});

test('the last step offers all three paths, and every step pays a fixed reward', () => {
  const last = GUIDE_STEPS.at(-1);
  assert.match(last.hint, /pirates/);
  assert.match(last.hint, /trades/);
  assert.match(last.hint, /signals/);
  assert.match(last.hint, /nothing is locked in/);
  for (const step of GUIDE_STEPS) {
    assert.ok(step.reward.metal > 0 && step.reward.nanite > 0 && step.reward.plasma > 0, step.key);
    assert.ok(step.target >= 1);
  }
});
