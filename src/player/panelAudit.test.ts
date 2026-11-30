import { describe, expect, it } from 'vitest';
import { isMissing, median } from './panelAudit';

describe('the panel audit', () => {
  it('counts a dash, a wait or nothing as a missing value', () => {
    expect(isMissing('—')).toBe(true);
    expect(isMissing(' reading… ')).toBe(true);
    expect(isMissing('')).toBe(true);
    expect(isMissing('23.976 Hz')).toBe(false);
  });
  it('takes the middle text height', () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(median([])).toBe(0);
  });
});
