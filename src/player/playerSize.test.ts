import { describe, expect, it } from 'vitest';
import { screenUnit } from './playerSize';

describe('the player sized from the screen', () => {
  it('is 1 on a 1080p screen at 100 %, and follows the screen, not the scaling', () => {
    expect(screenUnit(1080)).toBe(1);
    // 1080p at 200 %: 540 CSS pixels high, so a CSS pixel counts half.
    expect(screenUnit(540)).toBe(0.5);
    // 1080p at 125 % (WebKitGTK reports 864).
    expect(screenUnit(864)).toBe(0.8);
    // 4K at 150 %, as Windows often sets it after a switch for a film.
    expect(screenUnit(1440)).toBe(1.333);
  });

  it('counts as 1080p when the system says nothing', () => {
    expect(screenUnit(undefined)).toBe(1);
    expect(screenUnit(0)).toBe(1);
  });
});
