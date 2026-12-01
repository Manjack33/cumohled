import { afterEach, describe, expect, it } from 'vitest';
import { compareText, formatClock, formatDate, formatNumber } from './format';
import { showLanguageForTest } from './index';

afterEach(() => showLanguageForTest('en'));

describe('formats follow the app’s language', () => {
  it('writes numbers its way', () => {
    showLanguageForTest('cs');
    expect(formatNumber(1.4)).toBe('1,4');
  });

  it('writes dates and times its way', () => {
    showLanguageForTest('cs');
    const date = new Date(2026, 11, 1, 22, 40);
    expect(formatDate(date, { month: 'long' })).toBe('prosinec');
    expect(formatClock(date)).toBe('22:40');
  });

  it('sorts its way: ch stands between h and i', () => {
    showLanguageForTest('cs');
    expect(compareText('ch', 'hz')).toBeGreaterThan(0);
    expect(compareText('ch', 'i')).toBeLessThan(0);
    showLanguageForTest('en');
    expect(compareText('ch', 'hz')).toBeLessThan(0);
  });
});
