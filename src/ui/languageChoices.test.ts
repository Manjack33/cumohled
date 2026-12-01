import { describe, expect, it } from 'vitest';
import {
  detailsLanguagesShown,
  offeredLanguages,
  SUBTITLE_VALUES,
  subtitleChoices,
} from './languageChoices';

describe('offeredLanguages', () => {
  it('always offers Czech and English, without repeats', () => {
    expect(offeredLanguages('en', 'en')).toEqual(['cs', 'en']);
    expect(offeredLanguages('cs', 'en')).toEqual(['cs', 'en']);
  });

  it('puts the app and system languages first', () => {
    expect(offeredLanguages('de', 'fr')).toEqual(['de', 'fr', 'cs', 'en']);
  });
});

describe('subtitleChoices', () => {
  it('offers the five choices in order', () => {
    expect(subtitleChoices('off').map((c) => c.value)).toEqual([...SUBTITLE_VALUES]);
  });

  it('keeps a stored choice that is not among them', () => {
    const choices = subtitleChoices('foreign:cs');
    expect(choices).toHaveLength(6);
    expect(choices[5].value).toBe('foreign:cs');
  });

  it('labels them in words', () => {
    expect(subtitleChoices('off').map((c) => c.label)).toEqual([
      'None',
      'English',
      'English forced',
      'Czech',
      'Czech forced',
    ]);
  });
});

describe('detailsLanguagesShown', () => {
  it('shows English and Czech, once each', () => {
    const codes = detailsLanguagesShown(null, 'en').map((l) => l.code);
    expect(codes).toContain('en');
    expect(codes).toContain('cs-CZ');
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('adds the system language and the chosen one', () => {
    const codes = detailsLanguagesShown({ code: 'de', label: 'German' }, 'pl-PL').map((l) => l.code);
    expect(codes).toEqual(['en', 'de', 'cs-CZ', 'pl-PL']);
  });
});
