import { describe, expect, it } from 'vitest';
import { allWatched, isMarkable, wholeShow } from './episodeMarks';

const episode = (over: Partial<Parameters<typeof isMarkable>[0]> = {}) => ({
  season: 1,
  file_path: null as string | null,
  air_date: '2020-01-01' as string | null,
  watched: false,
  ...over,
});
const TODAY = '2026-12-03';

describe('which episodes a mark reaches', () => {
  it('takes aired episodes with no file, and any with one', () => {
    expect(isMarkable(episode(), TODAY)).toBe(true);
    expect(isMarkable(episode({ air_date: TODAY }), TODAY)).toBe(true);
    expect(isMarkable(episode({ air_date: null }), TODAY)).toBe(true);
    expect(isMarkable(episode({ air_date: '' }), TODAY)).toBe(true);
    expect(isMarkable(episode({ air_date: '2099-01-01' }), TODAY)).toBe(false);
    expect(isMarkable(episode({ air_date: '2099-01-01', file_path: '/a.mkv' }), TODAY)).toBe(true);
  });

  it('leaves unheld specials out of the whole show', () => {
    const held = episode({ season: 0, file_path: '/s.mkv' });
    const list = [episode({ season: 0 }), held, episode()];
    expect(wholeShow(list, TODAY)).toEqual([list[2]]);
    expect(wholeShow([list[0], held], TODAY)).toEqual([list[0], held].slice(1));
  });

  it('calls nothing at all not watched', () => {
    expect(allWatched([])).toBe(false);
    expect(allWatched([episode({ watched: true })])).toBe(true);
    expect(allWatched([episode({ watched: true }), episode()])).toBe(false);
  });
});
