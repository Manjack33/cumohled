import { describe, expect, it } from 'vitest';
import type { Title } from './api';
import { back, current, navigate, open, replace, type Entry } from './history';
import { activeTab, needsTitles, recall, remember, reopen, revive, type TabMemory } from './tabMemory';

interface View {
  name: string;
  kind?: string;
  id?: string | number | null;
  group?: string;
  title?: Title;
  openSeason?: number;
}

const title = (id: number, over: Partial<Title> = {}) =>
  ({ id, kind: 'movie', provider: 'tmdb', title: `T${id}`, file_count: 1, ...over }) as Title;

const home: View = { name: 'home' };
const movies: View = { name: 'grid', kind: 'movie' };
const shows: View = { name: 'grid', kind: 'series' };
const universes: View = { name: 'universes' };
const universe: View = { name: 'universe', id: 'marvel', group: 'fox' };
const page = (id: number, over: Partial<Title> = {}): View => ({ name: 'detail', title: title(id, over) });

const tab = (view: View) => navigate(home, view, false);
/** Walk on from `stack`, opening each view from a control of the one before. */
const walk = (stack: Entry<View>[], ...views: View[]) =>
  views.reduce((s, v, i) => open(s, v, `from-${i}`, 100 * (i + 1)), stack);
const views = (stack: Entry<View>[]) => stack.map((e) => e.view);

const now = (titles: Title[], ids: string[] = ['marvel'], seasons = new Map<View, number>()) => ({
  titles,
  universes: ids,
  seasonOf: (v: View) => seasons.get(v),
});

/** The memory after the stacks, in turn, have been on screen. */
function after(...stacks: Entry<View>[][]): TabMemory<View> {
  const memory: TabMemory<View> = new Map();
  stacks.forEach((s) => remember(memory, s));
  return memory;
}

describe('the tab a page belongs to', () => {
  it('is the one it was walked to from', () => {
    expect(activeTab(tab(movies))).toBe('movies');
    expect(activeTab(walk(tab(movies), page(1)))).toBe('movies');
    expect(activeTab(walk(tab(shows), page(1), universe))).toBe('tv');
    expect(activeTab(walk(tab(universes), universe, page(1)))).toBe('universes');
  });

  it('is what the page is by itself where it was opened from Home or Search', () => {
    expect(activeTab([{ view: home, returnFocus: null }])).toBe('home');
    expect(activeTab(walk(tab(home), page(1)))).toBe('detail');
    expect(activeTab(walk(tab({ name: 'search' }), page(1), universe))).toBe('universes');
    expect(activeTab(walk(tab({ name: 'grid' }), page(1)))).toBe('detail');
  });

  it('is no tab for Settings, even reached from inside one', () => {
    expect(activeTab(replace(walk(tab(movies), page(1)), { name: 'settings' }))).toBe('settings');
  });
});

describe('the remembering tabs', () => {
  const film = walk(tab(movies), page(1));

  it('open a title page again, from the other tab', () => {
    const memory = after(tab(movies), film, tab(shows));
    const found = recall(memory, tab(shows), 'movies')!;
    const stack = reopen(home, revive(found, now([title(1)]))!);
    expect(views(stack)).toEqual([home, movies, page(1)]);
  });

  it('open the list when chosen again while in them', () => {
    expect(recall(after(film), film, 'movies')).toBeNull();
    // …and that is then the place remembered.
    const memory = after(film, tab(movies), tab(shows));
    expect(recall(memory, tab(shows), 'movies')).toBeNull();
  });

  it('walk Back as it was walked, with the list in its place', () => {
    const memory = after(walk(tab(universes), universe, page(7)));
    let stack = reopen(home, recall(memory, tab(movies), 'universes')!);
    expect(current(stack)).toEqual(page(7));
    stack = back(stack);
    expect(stack[stack.length - 1]).toEqual({ view: universe, returnFocus: 'from-1', scrollTop: 200 });
    stack = back(stack);
    expect(stack[stack.length - 1]).toEqual({ view: universes, returnFocus: 'from-0', scrollTop: 100 });
    expect(views(back(stack))).toEqual([home]);
  });

  it('keep each its own place', () => {
    const memory = after(film, walk(tab(shows), page(2)), walk(tab(universes), universe));
    expect(current(recall(memory, tab(home), 'movies')!)).toEqual(page(1));
    expect(current(recall(memory, tab(home), 'tv')!)).toEqual(page(2));
    expect(current(recall(memory, tab(home), 'universes')!)).toEqual(universe);
  });

  it('remember the group of a universe last chosen', () => {
    const chosen = replace(walk(tab(universes), universe), { ...universe, group: 'mcu' });
    expect(current(recall(after(chosen), tab(movies), 'universes')!).group).toBe('mcu');
  });

  it('follow Back to the list', () => {
    expect(recall(after(film, back(film)), tab(shows), 'movies')).toBeNull();
  });

  it('are not changed by pages opened from Home or Search', () => {
    const memory = after(film, walk(tab(home), page(5)), walk(tab({ name: 'search' }), page(6), universe));
    expect(current(recall(memory, tab(home), 'movies')!)).toEqual(page(1));
    expect(memory.has('universes')).toBe(false);
  });

  it('never remember the player, nor Settings', () => {
    const playing = walk(film, { name: 'player' });
    expect(views(recall(after(playing), tab(shows), 'movies')!)).toEqual([movies, page(1)]);
    const review = replace(film, { name: 'settings' });
    expect(recall(after(film, review), review, 'movies')).toBeNull();
  });

  it('leave Home, Search and Settings as ordinary places', () => {
    for (const target of ['home', 'search', 'settings']) expect(recall(after(film), tab(shows), target)).toBeNull();
  });
});

describe('a remembered place brought back', () => {
  const found = (...pages: View[]) => walk(tab(movies), ...pages).slice(1);

  it('needs the titles read for a title page only, and a film series', () => {
    expect(needsTitles(found(page(1)))).toBe(true);
    expect(needsTitles(found({ name: 'filmSeries', id: '10' }))).toBe(true);
    expect(needsTitles(walk(tab(universes), universe).slice(1))).toBe(false);
  });

  it('shows the title as it is now', () => {
    const back = revive(found(page(1)), now([title(1, { title: 'Renamed' })]))!;
    expect(back[1].view.title!.title).toBe('Renamed');
  });

  it('gives way to the list when the title is gone, another one, or without its files', () => {
    expect(revive(found(page(1)), now([]))).toBeNull();
    expect(revive(found(page(1)), now([title(1, { kind: 'series' })]))).toBeNull();
    expect(revive(found(page(1)), now([title(1, { file_count: 0 })]))).toBeNull();
  });

  it('keeps a work of a universe that never had files', () => {
    expect(revive(found(page(1, { file_count: 0 })), now([title(1, { file_count: 0 })]))).not.toBeNull();
  });

  it('gives way to the list when the universe is gone', () => {
    const was = walk(tab(universes), universe, page(1)).slice(1);
    expect(revive(was, now([title(1)], []))).toBeNull();
  });

  it('gives way to the list when the film series has no films left', () => {
    expect(revive(found({ name: 'filmSeries', id: '10' }), now([title(1)]))).toBeNull();
  });

  it('opens a series on the season it showed, also the next time round', () => {
    const series = page(3, { kind: 'series' });
    const rows = [title(3, { kind: 'series' })];
    const was = walk(tab(shows), series).slice(1);
    const back = revive(was, now(rows, [], new Map([[series, 4]])))!;
    expect(back[1].view.openSeason).toBe(4);
    // Not drawn since: the season it was brought back on still stands.
    expect(revive(back, now(rows))![1].view.openSeason).toBe(4);
  });
});
