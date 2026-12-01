import { afterEach, describe, expect, it } from 'vitest';
import { showLanguageForTest } from '../i18n';
import { badgeHeading, badgeLabel } from './badgeWords';

afterEach(() => showLanguageForTest('en'));

describe('badge words', () => {
  it('are the same words in English', () => {
    expect([badgeHeading('Picture'), badgeLabel('Frame rate'), badgeLabel('Source · 3 of 8')]).toEqual([
      'Picture',
      'Frame rate',
      'Source · 3 of 8',
    ]);
  });

  it('are translated where drawn, names left as they are', () => {
    showLanguageForTest('cs');
    expect(badgeHeading('Sound')).toBe('Zvuk');
    expect(badgeLabel('Source · 3 of 8')).toBe('Zdroj · 3 z 8');
    expect(badgeLabel('Dolby TrueHD · 2 of 8')).toBe('Dolby TrueHD · 2 z 8');
    expect(badgeLabel('constructor')).toBe('constructor');
  });
});
