// Plan item C4: one card says what happened while the player was away.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RETURN_REPORT_MIN_AWAY_MINUTES, battleLine, buildReturnReport, resourceChange, resourceTotals, returnVisitState
} from '../src/return-report.js';

const at = (minutes) => new Date(Date.UTC(2026, 0, 1) + minutes * 60_000);

test('a visit within fifteen minutes is the same session; a longer gap opens a report until it is read', () => {
  assert.equal(RETURN_REPORT_MIN_AWAY_MINUTES, 15);
  assert.equal(returnVisitState({ pending: false, lastVisitAt: at(0), now: at(14) }), 'active');
  assert.equal(returnVisitState({ pending: false, lastVisitAt: at(0), now: at(15) }), 'returned');
  assert.equal(returnVisitState({ pending: true, lastVisitAt: at(0), now: at(1) }), 'pending', 'an open report stays open');
});

test('resources are summed over every planet and only changed resources are reported', () => {
  const totals = resourceTotals([{ metal: '100', nanite: 5, plasma: 0, data: 1 }, { metal: 50, nanite: 5, plasma: 2, data: 0 }]);
  assert.deepEqual(totals, { metal: 150, nanite: 10, plasma: 2, data: 1 });
  assert.deepEqual(resourceChange({ metal: 100, nanite: 10, plasma: 5, data: 1 }, totals), { metal: 50, plasma: -3 });
});

test('every kind of offline event lands on the one card', () => {
  const report = buildReturnReport({
    seenAt: at(0), now: at(180),
    resourcesThen: { metal: 1000, nanite: 500, plasma: 300, data: 50 },
    resourcesNow: { metal: 4000, nanite: 1700, plasma: 100, data: 90 },
    events: {
      buildings: [{ name: 'Deep Bore', level: 3 }, { name: 'Nanite Hive', level: 2 }],
      research: [{ name: 'Alloy Science', level: 1 }],
      ships: { Spark: 4 },
      expeditions: [{ narrative: 'The Spark found a debris field.' }],
      contracts: [{ success: true }, { success: false }],
      colonies: [{ name: 'Ember' }],
      battles: [{ role: 'defender', outcome: 'attacker_won', opponent: 'Kestrel', plunder: { metal: 300 } }]
    },
    ready: { rewards: 2, tasks: 1, guideStep: true }
  });
  assert.equal(report.show, true);
  assert.equal(report.awayMinutes, 180);
  assert.deepEqual(report.resources, { metal: 3000, nanite: 1200, plasma: -200, data: 40 });
  const text = report.lines.map((line) => line.text).join('\n');
  for (const expected of ['2 buildings finished: Deep Bore 3, Nanite Hive 2.', 'Research finished: Alloy Science 1.', 'Shipyard delivered 4 Spark.',
    '1 expedition came back. Latest: The Spark found a debris field.', '2 contracts ended, 1 with a full or partial reward.',
    'Ember was founded as a new colony.', 'Kestrel attacked you and you lost; they took 300 metal.',
    'Ready to claim: 2 rewards, 1 finished task, a finished guide step.']) {
    assert.ok(text.includes(expected), `missing: ${expected}`);
  }
  assert.deepEqual([...new Set(report.lines.map((line) => line.kind))].sort((a, b) => a.localeCompare(b)), ['battle', 'build', 'explore', 'ready', 'work']);
});

test('no card for a short absence, for a quiet one, or when the report is not open', () => {
  const quiet = { resourcesThen: { metal: 10 }, resourcesNow: { metal: 10 } };
  assert.equal(buildReturnReport({ seenAt: at(0), now: at(5), resourcesThen: {}, resourcesNow: { metal: 5 } }).show, false);
  assert.equal(buildReturnReport({ seenAt: at(0), now: at(300), ...quiet }).show, false);
  assert.equal(buildReturnReport({ seenAt: at(0), now: at(300), resourcesThen: {}, resourcesNow: { metal: 5 }, open: false }).show, false);
  assert.equal(buildReturnReport({ seenAt: null, now: at(300), ...quiet }).show, false);
});

test('battle lines read from the player\'s side, and long lists are cut', () => {
  assert.equal(battleLine({ role: 'attacker', outcome: 'attacker_won', opponent: 'Vela', plunder: { metal: 120, nanite: 0 } }), 'You attacked Vela and won; you took 120 metal.');
  assert.equal(battleLine({ role: 'defender', outcome: 'defender_won', opponent: 'Vela' }), 'Vela attacked you and you won.');
  assert.equal(battleLine({ role: 'defender', outcome: 'draw' }), 'Another empire attacked you and you drew.');
  const battles = Array.from({ length: 5 }, () => ({ role: 'defender', outcome: 'defender_won', opponent: 'Vela' }));
  const report = buildReturnReport({ seenAt: at(0), now: at(60), resourcesThen: {}, resourcesNow: {}, events: { battles } });
  assert.equal(report.lines.filter((line) => line.kind === 'battle').length, 4);
  assert.ok(report.lines.at(-1).text.startsWith('2 more battles'));
});
