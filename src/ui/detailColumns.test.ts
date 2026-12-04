/**
 * A title page's two universe columns ("what to watch before" and the universe
 * buttons) under the arrows: side by side, and one under the other.
 */
import { describe, expect, it } from 'vitest';
import { columnsStacked } from './columnsStacked';
import { move, remembered, type AreaSpec, type Arrow, type NavNode } from './focusModel';

describe('whether the columns are stacked', () => {
  const box = (offsetTop: number, offsetHeight: number) => ({ offsetTop, offsetHeight });

  it('is when the second begins under the first', () => {
    expect(columnsStacked(box(0, 200), box(200, 80))).toBe(true);
    expect(columnsStacked(box(0, 200), box(0, 80))).toBe(false);
  });

  it('is not with only one column to show', () => {
    expect(columnsStacked(box(0, 0), box(0, 80))).toBe(false);
    expect(columnsStacked(box(0, 200), box(0, 0))).toBe(false);
  });
});

/** The page as TitleDetail.tsx declares it, around the two columns. */
function page(stacked: boolean, parts: ('hints' | 'links')[] = ['hints', 'links']) {
  const nodes = new Map<string, NavNode>();
  const add = (key: string, parent: string | null, children: string[] = [], area?: AreaSpec) =>
    nodes.set(key, { key, parent, children, area });
  add('page', null, ['actions', 'columns', 'below'], { kind: 'column' });
  add('actions', 'page', ['play'], { kind: 'row', current: 'play' });
  add('play', 'actions');
  add('columns', 'page', parts, stacked ? { kind: 'column' } : { kind: 'row', remember: true });
  if (parts.includes('hints')) {
    add('hints', 'columns', ['card1', 'card2'], { kind: 'row', remember: true });
    add('card1', 'hints');
    add('card2', 'hints');
  }
  if (parts.includes('links')) {
    add('links', 'columns', ['link1', 'link2'], { kind: 'row' });
    add('link1', 'links');
    add('link2', 'links');
  }
  add('below', 'page');
  const memory = new Map<string, string>();
  /** Presses arrows from `from`, remembering as the ring does; gives where it is after each. */
  return (from: string, ...arrows: Arrow[]) => {
    let at = from;
    return arrows.map((arrow) => {
      for (const [area, child] of remembered(nodes, at)) memory.set(area, child);
      at = move(nodes, at, arrow, memory) ?? at;
      return at;
    });
  };
}

describe('the columns side by side', () => {
  it('are crossed by Left and Right, at the end of one into the other', () => {
    expect(page(false)('card1', 'right', 'right', 'right', 'left', 'left')).toEqual([
      'card2',
      'link1',
      'link2',
      'link1',
      'card2',
    ]);
  });

  it('are both left upwards and downwards at once', () => {
    for (const from of ['card1', 'card2', 'link1', 'link2']) {
      expect(page(false)(from, 'up')).toEqual(['play']);
      expect(page(false)(from, 'down')).toEqual(['below']);
    }
  });

  it('are entered on the left at first, and again where the ring last was', () => {
    expect(page(false)('play', 'down')).toEqual(['card1']);
    expect(page(false)('below', 'up')).toEqual(['card1']);
    expect(page(false)('card2', 'down', 'up')).toEqual(['below', 'card2']);
    expect(page(false)('link2', 'down', 'up')).toEqual(['below', 'link1']);
  });
});

describe('the columns one under the other', () => {
  it('are passed through by Up and Down', () => {
    expect(page(true)('play', 'down', 'down', 'down')).toEqual(['card1', 'link1', 'below']);
    expect(page(true)('below', 'up', 'up', 'up')).toEqual(['link1', 'card1', 'play']);
  });

  it('are not crossed sideways', () => {
    expect(page(true)('card2', 'right')).toEqual(['card2']);
    expect(page(true)('link1', 'left')).toEqual(['link1']);
  });
});

describe('one column alone', () => {
  it('lies between what is above and below, either way it is drawn', () => {
    for (const stacked of [false, true]) {
      expect(page(stacked, ['hints'])('play', 'down', 'down')).toEqual(['card1', 'below']);
      expect(page(stacked, ['links'])('below', 'up', 'up')).toEqual(['link1', 'play']);
      expect(page(stacked, ['links'])('link1', 'left')).toEqual(['link1']);
    }
  });

  it('is passed over when there is neither', () => {
    expect(page(false, [])('play', 'down')).toEqual(['below']);
  });
});
