/**
 * The wheel over pop-up windows. No DOM: elements are stood in for by objects
 * with what the listener reads of them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODAL_SELECTOR, onModalWheel } from './modalWheel';

class Box {
  parentElement: Box | null = null;
  children: Box[] = [];
  scrollTop = 0;
  scrollLeft = 0;
  clientHeight = 100;
  clientWidth = 100;
  scrollHeight = 100;
  scrollWidth = 100;
  overflowX = 'visible';
  overflowY = 'visible';
  modal = false;
  constructor(init: Partial<Box> = {}, ...children: Box[]) {
    Object.assign(this, init);
    this.children = children;
    for (const child of children) child.parentElement = this;
  }
  contains(other: Box | null): boolean {
    return other === this || (other !== null && this.contains(other.parentElement));
  }
  closest(): Box | null {
    return this.modal ? this : (this.parentElement?.closest() ?? null);
  }
  querySelectorAll(): Box[] {
    return this.children.flatMap((c) => [c, ...c.querySelectorAll()]);
  }
}

const list = (init: Partial<Box> = {}, ...children: Box[]) =>
  new Box({ overflowY: 'auto', scrollHeight: 500, ...init }, ...children);
const modal = (...children: Box[]) => new Box({ modal: true, clientWidth: 1000, clientHeight: 800, scrollHeight: 800 }, ...children);

let open: Box[] = [];
beforeEach(() => {
  vi.stubGlobal('document', { querySelectorAll: (s: string) => (s === MODAL_SELECTOR ? open : []) });
  vi.stubGlobal('getComputedStyle', (el: Box) => el);
});
afterEach(() => {
  vi.unstubAllGlobals();
  open = [];
});

const wheel = (target: Box, init: Partial<WheelEvent> = {}) => {
  const e = {
    target,
    deltaX: 0,
    deltaY: 100,
    deltaMode: 0,
    ctrlKey: false,
    shiftKey: false,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...init,
  };
  onModalWheel(e as unknown as WheelEvent);
  return e;
};

describe('the wheel with no window open', () => {
  it('is left alone', () => {
    const e = wheel(list());
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(e.stopPropagation).not.toHaveBeenCalled();
  });
});

describe('the wheel with a window open', () => {
  it('scrolls the list under the pointer and nothing else gets it', () => {
    const row = new Box();
    const main = list({ clientWidth: 600 });
    const side = list({}, row);
    open = [modal(main, side)];
    const e = wheel(row);
    expect([side.scrollTop, main.scrollTop]).toEqual([100, 0]);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.stopPropagation).toHaveBeenCalled();
  });

  it('scrolls the largest list from the backdrop or a part that does not scroll', () => {
    const title = new Box();
    const small = list();
    const main = list({ clientWidth: 600 });
    const window = modal(title, small, main);
    open = [window];
    wheel(window);
    wheel(title);
    expect([main.scrollTop, small.scrollTop]).toEqual([200, 0]);
  });

  it('goes nowhere from a list at its end, and still not to the page', () => {
    const ended = list({ scrollTop: 400 });
    const other = list({ clientWidth: 600 });
    open = [modal(ended, other)];
    const e = wheel(ended);
    expect([ended.scrollTop, other.scrollTop]).toEqual([400, 0]);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('goes on from an inner list at its end to the one around it, inside the window', () => {
    const inner = list({ scrollTop: 400 });
    const outer = list({}, inner);
    open = [modal(outer)];
    wheel(inner);
    expect(outer.scrollTop).toBe(100);
  });

  it('keeps the page still where the window has nothing to scroll', () => {
    const window = modal(new Box());
    open = [window];
    expect(wheel(window).preventDefault).toHaveBeenCalled();
  });

  it('moves only the topmost of nested windows', () => {
    const below = list();
    const above = list();
    const top = modal(above);
    open = [modal(below, top), top];
    wheel(above);
    wheel(top);
    expect([above.scrollTop, below.scrollTop]).toEqual([200, 0]);
  });

  it('takes the last drawn window for a pointer on none', () => {
    const first = list();
    const last = list();
    open = [modal(first), modal(last)];
    wheel(new Box());
    expect([first.scrollTop, last.scrollTop]).toEqual([0, 100]);
  });

  it('moves a sideways row by a sideways wheel, and by Shift and the wheel', () => {
    const rail = new Box({ overflowX: 'auto', overflowY: 'auto', scrollWidth: 900 });
    const main = list({ clientWidth: 600 }, rail);
    open = [modal(main)];
    wheel(rail, { deltaX: 50, deltaY: 0 });
    wheel(rail, { shiftKey: true });
    expect(rail.scrollLeft).toBe(150);
    // An upright wheel over the row is the list's.
    wheel(rail);
    expect(main.scrollTop).toBe(100);
  });

  it('counts a wheel in lines or pages in pixels', () => {
    const main = list({ scrollHeight: 1000 });
    open = [modal(main)];
    wheel(main, { deltaY: 3, deltaMode: 1 });
    expect(main.scrollTop).toBe(120);
    wheel(main, { deltaY: 1, deltaMode: 2 });
    expect(main.scrollTop).toBe(220);
  });

  it('leaves a zoom alone', () => {
    const main = list();
    open = [modal(main)];
    expect(wheel(main, { ctrlKey: true }).preventDefault).not.toHaveBeenCalled();
  });
});

/** The pop-up windows are found by their backdrop: one drawn otherwise would let the wheel through. */
describe('every window in the app', () => {
  const sources = import.meta.glob(['../**/*.tsx', '!../**/*.test.tsx', '!../dev/**'], {
    eager: true,
    query: '?raw',
    import: 'default',
  }) as Record<string, string>;
  /** Drawn as a dialog, but a small menu over a tile. */
  const MENUS = ['./ItemMenu.tsx'];

  it('is drawn on a backdrop the wheel knows', () => {
    const without = Object.entries(sources)
      .filter(([, source]) => source.includes('role="dialog"'))
      .filter(([, source]) => !/(shortcuts|leave)-backdrop/.test(source))
      .map(([path]) => path);
    expect(without).toEqual(MENUS);
  });
});
