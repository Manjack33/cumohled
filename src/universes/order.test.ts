import { describe, expect, it } from 'vitest';
import { applyOrder, moveByStep, moveTo, parseIds, reorderShown } from './order';

describe('parseIds', () => {
  it('reads a stored list, and nothing from anything else', () => {
    expect(parseIds('["a","b"]')).toEqual(['a', 'b']);
    expect(parseIds('["a",1,"a"]')).toEqual(['a']);
    for (const bad of [null, undefined, '', '{', '{"a":1}', '"a"']) expect(parseIds(bad)).toEqual([]);
  });
});

describe('applyOrder', () => {
  it('puts the known ones as saved and the unknown ones at the end as they came', () => {
    expect(applyOrder(['a', 'b', 'c', 'd'], ['c', 'gone', 'a'])).toEqual(['c', 'a', 'b', 'd']);
    expect(applyOrder(['a', 'b'], [])).toEqual(['a', 'b']);
  });
});

describe('reorderShown', () => {
  it('leaves the ones not shown in their places', () => {
    expect(reorderShown(['a', 'hidden', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'hidden', 'a', 'b']);
  });
});

describe('moving a picked up universe', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('goes one place left or right, and stays at the ends', () => {
    expect(moveByStep(ids, 'b', 'right', 3)).toEqual(['a', 'c', 'b', 'd', 'e']);
    expect(moveByStep(ids, 'b', 'left', 3)).toEqual(['b', 'a', 'c', 'd', 'e']);
    expect(moveByStep(ids, 'a', 'left', 3)).toBe(ids);
    expect(moveByStep(ids, 'e', 'right', 3)).toBe(ids);
  });

  it('goes a row up or down; down into a shorter row ends at its end', () => {
    expect(moveByStep(ids, 'a', 'down', 3)).toEqual(['b', 'c', 'd', 'a', 'e']);
    expect(moveByStep(ids, 'c', 'down', 3)).toEqual(['a', 'b', 'd', 'e', 'c']);
    expect(moveByStep(ids, 'e', 'up', 3)).toEqual(['a', 'e', 'b', 'c', 'd']);
    expect(moveByStep(ids, 'b', 'up', 3)).toBe(ids);
    expect(moveByStep(ids, 'd', 'down', 3)).toBe(ids);
  });

  it('takes the place of the one it is dragged over', () => {
    expect(moveTo(ids, 'a', 'c')).toEqual(['b', 'c', 'a', 'd', 'e']);
    expect(moveTo(ids, 'd', 'b')).toEqual(['a', 'd', 'b', 'c', 'e']);
    expect(moveTo(ids, 'a', 'a')).toBe(ids);
    expect(moveTo(ids, 'a', 'zz')).toBe(ids);
  });
});
