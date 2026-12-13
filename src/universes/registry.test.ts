import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findUniverse, shippedFrom, UNIVERSES } from './registry';

const text = (id: string, name: string, order?: number) =>
  JSON.stringify({ id, name, version: 1, ...(order === undefined ? {} : { order }), sections: [{ id: 's', items: [] }] });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('shippedFrom', () => {
  it('orders by `order`, those without it after, by name', () => {
    const found = shippedFrom({
      '../../universes/z.json': text('z', 'Zeta'),
      '../../universes/b.json': text('b', 'Beta', 2),
      '../../universes/e.json': text('e', 'Eta'),
      '../../universes/a.json': text('a', 'Alpha', 1),
    });
    expect(found.map((u) => u.id)).toEqual(['a', 'b', 'e', 'z']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves out a broken file, an unusable id and a second one of an id, with a warning each', () => {
    const found = shippedFrom({
      '../../universes/a.json': text('a', 'Alpha'),
      '../../universes/b.json': '{',
      '../../universes/c.json': '{"id":"c"}',
      '../../universes/d.json': text('a/b', 'Slash'),
      '../../universes/e.json': text('a', 'Again'),
    });
    expect(found.map((u) => u.name)).toEqual(['Alpha']);
    expect(warn).toHaveBeenCalledTimes(4);
  });
});

describe('the shipped universes', () => {
  it('are read from the universes folder, in their order', () => {
    expect(UNIVERSES.map((u) => u.id)).toEqual(['marvel', 'starwars', 'startrek', 'u-mxa8dxfv-1']);
    expect(findUniverse('startrek')?.name).toBe('Star Trek');
    expect(findUniverse('u-1')).toBeUndefined();
  });
});
