// Plan items C2 and Y4: the task board keeps 3 to 6 mixed tasks, adds one every six hours, and has no streak or expiry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_MAX, BOARD_MIN, MAX_OPEN_TASTERS, TASK_CATALOG, TASK_INTERVAL_HOURS, TASK_KINDS, TASTER_TASKS, inTasterWindow, isTasterTask,
  pickTasks, taskReward, tasksToAdd
} from '../src/task-board.js';

const hours = (n) => new Date(Date.UTC(2026, 0, 1) + n * 3_600_000);

test('a new board starts with three tasks and a board never drops under three or passes six', () => {
  assert.equal(BOARD_MIN, 3);
  assert.equal(BOARD_MAX, 6);
  assert.equal(tasksToAdd(0, null, hours(0)), 3);
  assert.equal(tasksToAdd(2, hours(0), hours(1)), 1, 'claiming refills to three at once');
  assert.equal(tasksToAdd(0, hours(0), hours(1)), 3);
  for (let open = 0; open <= BOARD_MAX; open += 1) {
    for (const waited of [0, 1, 6, 12, 30, 500]) {
      const added = tasksToAdd(open, hours(0), hours(waited));
      assert.ok(open + added >= BOARD_MIN && open + added <= Math.max(BOARD_MAX, open), `open ${open}, waited ${waited} h`);
    }
  }
});

test('tasks arrive one per six hours while there is room, and waiting a week costs nothing', () => {
  assert.equal(TASK_INTERVAL_HOURS, 6);
  assert.equal(tasksToAdd(3, hours(0), hours(5.9)), 0);
  assert.equal(tasksToAdd(3, hours(0), hours(6)), 1);
  assert.equal(tasksToAdd(3, hours(0), hours(12)), 2);
  assert.equal(tasksToAdd(3, hours(0), hours(24 * 7)), 3, 'a week away fills the board, it does not empty it');
  assert.equal(tasksToAdd(6, hours(0), hours(24 * 7)), 0);
});

test('picks never repeat a task on the board and cover the kinds the board lacks first', () => {
  const first = pickTasks('empire-a', 0, [], 3);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map((pick) => pick.key)).size, 3);
  assert.equal(new Set(first.map((pick) => TASK_CATALOG[pick.key].kind)).size, 3, 'the first three tasks are three kinds');
  assert.deepEqual(first.map((pick) => pick.seq), [0, 1, 2]);
  const full = pickTasks('empire-a', 0, [], BOARD_MAX);
  assert.equal(new Set(full.map((pick) => TASK_CATALOG[pick.key].kind)).size, TASK_KINDS.length, 'a full board has every kind');
  const next = pickTasks('empire-a', 3, first.map((pick) => pick.key), 2);
  for (const pick of next) assert.ok(!first.some((old) => old.key === pick.key));
  assert.deepEqual(pickTasks('empire-a', 0, [], 3), first, 'the same empire and count give the same tasks');
  assert.equal(pickTasks('x', 0, Object.keys(TASK_CATALOG), 2).length, 0, 'nothing is picked when every task is on the board');
});

test('rewards are hours of the planet’s own output with a floor, within the plan’s 1.5–3 hours', () => {
  for (const definition of Object.values(TASK_CATALOG)) {
    assert.ok(definition.hours >= 1.5 && definition.hours <= 3);
    assert.ok(TASK_KINDS.includes(definition.kind));
    assert.ok(definition.target >= 1);
  }
  assert.deepEqual(taskReward('finish_buildings', { metal: 1000, nanite: 800, plasma: 300 }), { metal: 2000, nanite: 1600, plasma: 600 });
  assert.deepEqual(taskReward('make_trade', {}), { metal: 300, nanite: 225, plasma: 90 });
  assert.throws(() => taskReward('nope'));
});

test('the board offers all six paths', () => {
  assert.deepEqual(TASK_KINDS, ['build', 'fleet', 'explore', 'trade', 'diplomacy', 'science']);
  for (const kind of TASK_KINDS) assert.ok(Object.values(TASK_CATALOG).some((definition) => definition.kind === kind), `a ${kind} task exists`);
  const full = pickTasks('empire-b', 0, [], BOARD_MAX);
  assert.equal(new Set(full.map((pick) => TASK_CATALOG[pick.key].kind)).size, 6);
});

test('in the first two days each newer path gets one taster task, two at most at once', () => {
  assert.deepEqual(Object.keys(TASTER_TASKS), ['trade', 'diplomacy', 'science']);
  for (const [kind, key] of Object.entries(TASTER_TASKS)) assert.equal(TASK_CATALOG[key].kind, kind);
  assert.equal(inTasterWindow(hours(0), hours(47.9)), true);
  assert.equal(inTasterWindow(hours(0), hours(48)), false);
  assert.equal(inTasterWindow(null, hours(1)), false);
  const first = pickTasks('empire-c', 0, [], 3, { taster: true });
  assert.deepEqual(first.slice(0, 2).map((pick) => pick.key), ['make_trade', 'envoy_home']);
  assert.equal(first.filter((pick) => isTasterTask(pick.key)).length, MAX_OPEN_TASTERS);
  const busy = pickTasks('empire-c', 0, [], BOARD_MAX, { taster: true });
  assert.equal(busy.filter((pick) => isTasterTask(pick.key)).length, MAX_OPEN_TASTERS, 'never three tasters at once, even on a full board');
  assert.equal(new Set(first.map((pick) => TASK_CATALOG[pick.key].kind)).size, 3, 'the first board stays mixed');
  // After the trade taster is claimed, the science taster comes next; a taster is never offered twice.
  const open = first.map((pick) => pick.key).filter((key) => key !== 'make_trade');
  const next = pickTasks('empire-c', 3, open, 1, { taster: true, offeredKeys: ['make_trade'] });
  assert.equal(next[0].key, 'finish_experiment');
  assert.deepEqual(
    pickTasks('empire-c', 4, ['envoy_home'], 2, { taster: true, offeredKeys: Object.values(TASTER_TASKS) }),
    pickTasks('empire-c', 4, ['envoy_home'], 2), 'once every taster was offered the board picks as usual'
  );
  assert.deepEqual(pickTasks('empire-c', 0, [], 3), pickTasks('empire-c', 0, [], 3, { taster: false }), 'outside the window nothing changes');
});
