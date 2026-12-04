import { describe, expect, it } from 'vitest';
import { headingAt, headingPassed, headingScroll, headingStep, landsOnHeading } from './headingJump';

describe('stepping between headings', () => {
  it('goes one either way from a heading', () => {
    expect(headingStep(3, 0, 1)).toBe(1);
    expect(headingStep(3, 2, -1)).toBe(1);
    expect(headingStep(0, 0, 1)).toBeNull();
    expect(headingStep(0, 0, -1)).toBeNull();
  });

  it('goes up to the heading of the group it is in the middle of, first', () => {
    expect(headingStep(3, 2, -1, true)).toBe(2);
    expect(headingStep(3, 0, -1, true)).toBe(0);
  });

  it('goes down to the next group from the middle of one, and nowhere from the last', () => {
    expect(headingStep(3, 1, 1, true)).toBe(2);
    expect(headingStep(3, 2, 1)).toBeNull();
    expect(headingStep(3, 2, 1, true)).toBeNull();
  });

  it('stays with the first heading going up, and puts the ring on it', () => {
    expect(headingStep(3, 0, -1)).toBe(0);
    expect(landsOnHeading(0, -1)).toBe(true);
    expect(landsOnHeading(1, -1)).toBe(false);
    expect(landsOnHeading(1, 1)).toBe(false);
  });

  it('knows a heading scrolled past from one at the top or below it', () => {
    expect(headingPassed([6, 56, 906], 0, 0)).toBe(false);
    expect(headingPassed([6, 56, 906], 0, 30)).toBe(true);
    expect(headingPassed([6, 56, 906], 1, 50)).toBe(false);
    expect(headingPassed([6, 56, 906], 1, 300)).toBe(true);
    expect(headingPassed([6, 56, 906], 2, 700)).toBe(false);
  });

  it('scrolls a heading to where the first one starts', () => {
    expect(headingScroll([6, 56, 906], 2)).toBe(900);
  });
});

describe('the heading a hand scroll is at', () => {
  // A long second group, then three closed ones: 1250 of content in a window of 400.
  const tops = [0, 50, 1000, 1050, 1100];
  const at = (scrollTop: number) => headingAt(tops, scrollTop, 400, 850);

  it('is the last one that has reached the top', () => {
    expect(at(0)).toBe(0);
    expect(at(49)).toBe(1);
    expect(at(400)).toBe(1);
  });

  it('is the last of all with the list at its end, though it never gets to the top', () => {
    expect(at(850)).toBe(4);
  });

  it('passes through each of the headings that cannot reach the top', () => {
    const seen = new Set<number>();
    for (let y = 0; y <= 850; y += 5) seen.add(at(y));
    expect([...seen]).toEqual([0, 1, 2, 3, 4]);
  });

  it('is the first while a list barely longer than its window is at its start', () => {
    expect(headingAt([0, 50, 100], 0, 400, 20)).toBe(0);
    expect(headingAt([0, 50, 100], 20, 400, 20)).toBe(2);
  });

  it('is the first in a list that does not scroll', () => {
    expect(headingAt([0, 50, 100], 0, 400, 0)).toBe(0);
  });
});
