import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialHifzRecord, scheduleNextHifzReview} from './srs';

test('SM-2 scheduler advances interval on good reviews and matures at >= 21 days', () => {
  const now = 1_700_000_000_000;
  let card = createInitialHifzRecord('112:1', 112, 1, now);
  assert.equal(card.status, 'new');

  card = scheduleNextHifzReview(card, 4, now);
  assert.equal(card.intervalDays, 1);
  assert.equal(card.repetitions, 1);
  assert.equal(card.status, 'review');

  card = scheduleNextHifzReview(card, 4, now);
  assert.equal(card.intervalDays, 6);
  assert.equal(card.repetitions, 2);

  card = scheduleNextHifzReview(card, 5, now);
  assert.ok(card.intervalDays >= 15);

  card = scheduleNextHifzReview(card, 5, now);
  assert.ok(card.intervalDays >= 21);
  assert.equal(card.status, 'mature');
});

test('SM-2 scheduler resets repetitions and floors ease factor on lapse', () => {
  const now = 1_700_000_000_000;
  let card = createInitialHifzRecord('2:255', 2, 255, now);
  card = scheduleNextHifzReview(card, 4, now);
  card = scheduleNextHifzReview(card, 0, now);
  assert.equal(card.repetitions, 0);
  assert.equal(card.lapses, 1);
  assert.equal(card.intervalDays, 1);
  assert.equal(card.status, 'learning');

  for (let i = 0; i < 10; i += 1) {
    card = scheduleNextHifzReview(card, 0, now);
  }
  assert.ok(card.easeFactor >= 1.3);
});
