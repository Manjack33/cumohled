import { describe, expect, it } from 'vitest';
import { plainReason } from './plainReason';
import { showLanguageForTest } from '../i18n';

describe('plainReason', () => {
  it('says a score and a runner-up in plain words', () => {
    expect(plainReason('title 52%, year exact; ambiguous vs "Beast"')).toBe(
      'The name is 52 % alike, the year is the same; “Beast” looked just as likely'
    );
  });

  it('leaves the equal runner-up out when the name is fully alike', () => {
    expect(plainReason('title 100%, year exact; ambiguous vs "Dune"')).toBe(
      'The name is 100 % alike, the year is the same'
    );
  });

  it('says each year case', () => {
    expect(plainReason('title 80%, year ±1')).toBe('The name is 80 % alike, the year is one off');
    expect(plainReason('title 90%, year off by 3')).toBe(
      'The name is 90 % alike, the year is 3 years off'
    );
    expect(plainReason('title 90%, no candidate year, candidate has no episodes')).toBe(
      'The name is 90 % alike, it has no year to compare, it lists no episodes'
    );
  });

  it('says a different number at the end', () => {
    expect(plainReason('title 91%, ends in 3 not 2')).toBe(
      "The name is 91 % alike, its number is 3, this file's 2"
    );
  });

  it('keeps the searched-as note', () => {
    expect(plainReason('no candidates returned · searched as “X” from a .nfo')).toBe(
      'Nothing came back for this name · searched as “X” from a .nfo'
    );
    expect(plainReason('no candidates scored')).toBe('Nothing that came back was close');
  });

  it('says that there is no key to look things up with', () => {
    expect(plainReason('no TMDB key')).toBe('No TMDB key: add one in Settings, Posters & ratings');
    expect(plainReason('no TMDB key · searched as “X” from a .nfo')).toBe(
      'No TMDB key: add one in Settings, Posters & ratings · searched as “X” from a .nfo'
    );
  });

  it('passes other reasons through', () => {
    expect(plainReason('unlinked by hand')).toBe('unlinked by hand');
  });
});

it('says the reason in the app’s language, the stored words as they are', () => {
  showLanguageForTest('cs');
  expect(plainReason('no candidates returned')).toBe('Pro tento název se nic nenašlo');
  expect(plainReason('title 80%, year ±1 · searched as “X” from a .nfo')).toBe(
    'Název se shoduje z 80 %, rok se liší o jeden · hledáno jako „X“ podle a .nfo'
  );
  showLanguageForTest('en');
});
