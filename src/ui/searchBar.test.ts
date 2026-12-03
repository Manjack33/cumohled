import { describe, expect, it } from 'vitest';
import { lettersOpen, startsSearch } from './searchBar';

describe('typing in the top bar', () => {
  it('opens Search from any other page', () => {
    for (const view of ['home', 'grid', 'universes', 'detail', 'settings']) {
      expect(startsSearch(view, 'a')).toBe(true);
    }
  });

  it('opens it for a letter with an accent, as typed', () => {
    expect(startsSearch('home', 'č')).toBe(true);
  });

  it('stays on Search, however the text changes', () => {
    expect(startsSearch('search', 'alien')).toBe(false);
    expect(startsSearch('search', '')).toBe(false);
  });

  it('goes nowhere for an emptied field or spaces alone', () => {
    expect(startsSearch('home', '')).toBe(false);
    expect(startsSearch('home', '   ')).toBe(false);
  });
});

describe("a list's on-screen keyboard", () => {
  const away = { onField: false, above: false, query: '' };

  it('is not out before the ring reaches the field', () => {
    expect(lettersOpen(false, away)).toBe(false);
    expect(lettersOpen(false, { ...away, above: true })).toBe(false);
  });

  it('comes out on landing on the field', () => {
    expect(lettersOpen(false, { ...away, onField: true })).toBe(true);
  });

  it('stays while the ring is on its keys or below it', () => {
    expect(lettersOpen(true, away)).toBe(true);
  });

  it('goes when the ring is above it with nothing typed', () => {
    expect(lettersOpen(true, { ...away, above: true })).toBe(false);
  });

  it('stays above it while something is typed', () => {
    expect(lettersOpen(true, { ...away, above: true, query: 'al' })).toBe(true);
  });
});
