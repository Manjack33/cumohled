import { describe, expect, it } from 'vitest';
import { openingSeason, seasonRangeOf, seasonRangeText } from './seasons';
import { UNIVERSES } from './registry';
import { groupsOf, resolveHint } from './groups';
import { allItems } from './ids';

const ep = (season: number, held = true, watched = false) => ({
  season,
  file_path: held ? 'x.mkv' : null,
  watched,
});

describe('season items', () => {
  it('stand for one season or a range; films and whole series for none', () => {
    expect(seasonRangeOf({ kind: 'season', season: 2 })).toEqual({ from: 2, to: 2 });
    expect(seasonRangeOf({ kind: 'season', season: 3, seasonTo: 5 })).toEqual({ from: 3, to: 5 });
    expect(seasonRangeOf({ kind: 'show' })).toBeUndefined();
  });

  it('are put in words', () => {
    expect(seasonRangeText({ from: 2, to: 2 })).toBe('Season\u00a02');
    expect(seasonRangeText({ from: 3, to: 5 })).toBe('Season\u00a03\u00a0– Season\u00a05');
  });

  it('open on the first season of the range still to be watched', () => {
    const episodes = [ep(1), ep(3, true, true), ep(4), ep(5), ep(6)];
    expect(openingSeason(episodes, 3, 5)).toBe(4);
    // Nothing waiting in the range: its first season.
    expect(openingSeason([ep(3, true, true), ep(4, false)], 3, 5)).toBe(3);
    expect(openingSeason([ep(1, false), ep(2, false)], 2)).toBe(2);
    expect(openingSeason(episodes, 8, 9)).toBeUndefined();
  });
});

describe('the shipped presets', () => {
  const sections = UNIVERSES.flatMap((u) => groupsOf(u).flatMap((g) => g.sections));

  it('keep season numbers out of the names', () => {
    for (const item of UNIVERSES.flatMap(allItems)) {
      expect(item.title).not.toMatch(/season\s*\d|řada\s*\d|série\s*\d|sezóna\s*\d/i);
    }
  });

  it('list seasons that follow immediately as one item', () => {
    for (const section of sections) {
      section.items.slice(1).forEach((item, i) => {
        const prev = section.items[i];
        const follows =
          prev.kind === 'season' &&
          item.kind === 'season' &&
          prev.tmdb.id === item.tmdb.id &&
          // The Mandalorian's first two seasons are listed one by one on purpose.
          item.tmdb.id !== 82856 &&
          item.season === (prev.seasonTo ?? prev.season!) + 1;
        expect(follows, `${prev.id} + ${item.id}`).toBe(false);
      });
    }
  });

  it('never recommend an item as its own prerequisite', () => {
    for (const def of UNIVERSES) {
      for (const item of allItems(def)) {
        for (const id of Object.values(item.hints ?? {}).flat()) {
          expect(resolveHint(id!, [def])?.id, `${item.id} -> ${id}`).not.toBe(item.id);
        }
      }
    }
  });
});
