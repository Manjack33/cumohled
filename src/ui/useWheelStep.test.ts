import { describe, expect, it } from 'vitest';
import { showTarget, stepTarget } from './useWheelStep';

describe('stepTarget', () => {
  const lefts = [0, 164, 328, 492];

  it('goes one card at a time, either way', () => {
    expect(stepTarget(lefts, 0, 1, 400)).toBe(164);
    expect(stepTarget(lefts, 164, 1, 400)).toBe(328);
    expect(stepTarget(lefts, 328, -1, 400)).toBe(164);
  });

  it('stops at the ends of the track', () => {
    expect(stepTarget(lefts, 328, 1, 400)).toBe(400);
    expect(stepTarget(lefts, 400, 1, 400)).toBe(400);
    expect(stepTarget(lefts, 100, -1, 400)).toBe(0);
    expect(stepTarget(lefts, 0, -1, 400)).toBe(0);
  });

  it('finishes a card cut off part way', () => {
    expect(stepTarget(lefts, 200, 1, 400)).toBe(328);
    expect(stepTarget(lefts, 200, -1, 400)).toBe(164);
  });
});

describe('showTarget', () => {
  it('leaves the track at its beginning where the card is in sight there', () => {
    expect(showTarget(0, 150, 800, 2000)).toBe(0);
    expect(showTarget(492, 150, 800, 2000)).toBe(0);
  });

  it('brings a card further on into sight, half of the one before it showing', () => {
    expect(showTarget(1640, 150, 800, 3000)).toBe(1565);
  });

  it('never goes past the end', () => {
    expect(showTarget(1640, 150, 800, 990)).toBe(990);
    expect(showTarget(700, 150, 800, 0)).toBe(0);
  });
});
