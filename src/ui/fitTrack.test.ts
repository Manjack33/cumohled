import { describe, expect, it } from 'vitest';
import { fitCount } from './fitCount';

describe('fitCount', () => {
  it('counts the whole tiles that fit, gaps between them only', () => {
    expect(fitCount(1000, 152, 12)).toBe(6);
    // Six tiles and five gaps, exactly.
    expect(fitCount(972, 152, 12)).toBe(6);
    expect(fitCount(971, 152, 12)).toBe(5);
  });

  it('shows one where not even one fits, or nothing is measured', () => {
    expect(fitCount(100, 152, 12)).toBe(1);
    expect(fitCount(0, 0, 12)).toBe(1);
    expect(fitCount(0, 0, 0)).toBe(1);
  });
});
