import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldClock } from './worldClock';

test('WorldClock advances deterministically, clamps step deltas, and scales by timeScale', () => {
  const clock = new WorldClock({ maxStepSeconds: 0.05, timeScale: 1 });
  assert.equal(clock.isPaused(), false);
  assert.equal(clock.getElapsedSeconds(), 0);

  const ticks: Array<{ dt: number; elapsed: number }> = [];
  const unsubscribe = clock.subscribe((dt, elapsed) => {
    ticks.push({ dt, elapsed });
  });

  // Large frame delta is clamped to 0.05s
  const d1 = clock.advance(0.4);
  assert.equal(d1, 0.05);
  assert.equal(clock.getElapsedSeconds(), 0.05);

  clock.setTimeScale(2);
  const d2 = clock.advance(0.03);
  assert.ok(Math.abs(d2 - 0.06) < 1e-9);
  assert.ok(Math.abs(clock.getElapsedSeconds() - 0.11) < 1e-9);

  assert.equal(ticks.length, 2);
  unsubscribe();

  // After unsubscribe listener is no longer called
  clock.advance(0.02);
  assert.equal(ticks.length, 2);
});

test('WorldClock freezes time and suppresses listeners when paused, then resumes cleanly', () => {
  const clock = new WorldClock({ initialElapsedSeconds: 5, initialPaused: false });
  let listenerCalls = 0;
  clock.subscribe(() => {
    listenerCalls += 1;
  });

  clock.setPaused(true);
  assert.equal(clock.isPaused(), true);
  assert.equal(clock.advance(0.05), 0);
  assert.equal(clock.advance(0.05), 0);
  assert.equal(clock.getElapsedSeconds(), 5);
  assert.equal(listenerCalls, 0);

  clock.setPaused(false);
  assert.equal(clock.isPaused(), false);
  const dt = clock.advance(0.025);
  assert.equal(dt, 0.025);
  assert.equal(clock.getElapsedSeconds(), 5.025);
  assert.equal(listenerCalls, 1);
});

test('WorldClock ignores invalid deltas, negative timestamps, and invalid time scales', () => {
  const clock = new WorldClock({
    initialElapsedSeconds: -10,
    maxStepSeconds: -1,
    timeScale: -3,
  });
  assert.equal(clock.getElapsedSeconds(), 0);
  assert.equal(clock.getTimeScale(), 1);

  assert.equal(clock.advance(0), 0);
  assert.equal(clock.advance(-0.5), 0);
  assert.equal(clock.advance(Number.NaN), 0);
  assert.equal(clock.advance(Number.POSITIVE_INFINITY), 0);

  clock.setElapsedSeconds(-2);
  assert.equal(clock.getElapsedSeconds(), 0);
  clock.setElapsedSeconds(12.5);
  assert.equal(clock.getElapsedSeconds(), 12.5);

  clock.setTimeScale(Number.NaN);
  assert.equal(clock.getTimeScale(), 1);
});
