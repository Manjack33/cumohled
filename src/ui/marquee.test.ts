import { describe, expect, it } from 'vitest';
import { MIN_CYCLE_S, scrollFor, TRAVEL_SHARE } from './marquee';

describe('scrollFor', () => {
  it('leaves text that fits alone, a pixel of rounding included', () => {
    expect(scrollFor(100, 152, 16)).toBeNull();
    expect(scrollFor(152, 152, 16)).toBeNull();
    expect(scrollFor(153, 152, 16)).toBeNull();
  });

  it('leaves a box that is not drawn alone', () => {
    expect(scrollFor(200, 0, 16)).toBeNull();
  });

  it('moves by exactly what is hidden, and no cycle is too short', () => {
    expect(scrollFor(162, 152, 16)).toEqual({ distance: 10, seconds: MIN_CYCLE_S });
  });

  it('keeps one speed for long text, whatever the size of the type', () => {
    const small = scrollFor(452, 152, 16);
    expect(small?.distance).toBe(300);
    // 300 px at 28 px a second, one way.
    expect(small?.seconds).toBeCloseTo(300 / 28 / TRAVEL_SHARE, 1);
    expect(scrollFor(904, 304, 32)?.seconds).toBe(small?.seconds);
  });
});
