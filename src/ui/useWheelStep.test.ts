import { describe, expect, it } from 'vitest';
import { stepTarget } from './useWheelStep';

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
