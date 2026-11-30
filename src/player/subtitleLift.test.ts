import { describe, expect, it } from 'vitest';
import { coveredShare, LIFT_GAP_PX, liftedSubPos } from './subtitleLift';

describe('subtitles above the controls (GitHub #32)', () => {
  it('covers from the seek row down, with a little air', () => {
    expect(coveredShare(900, 1080, 1080)).toBeCloseTo((180 + LIFT_GAP_PX) / 1080);
  });
  it('covers nothing without a bar or a height', () => {
    expect(coveredShare(1080, 1080, 1080)).toBe(0);
    expect(coveredShare(500, 1080, 0)).toBe(0);
  });
  it('never more than half the screen', () => {
    expect(coveredShare(0, 1080, 1080)).toBe(0.5);
  });
  it('moves up from where mpv had them, the person’s own place included', () => {
    expect(liftedSubPos(100, 0)).toBe(100);
    expect(liftedSubPos(100, 0.17)).toBe(83);
    expect(liftedSubPos(90, 0.17)).toBe(73);
    expect(liftedSubPos(10, 0.5)).toBe(0);
  });
});
