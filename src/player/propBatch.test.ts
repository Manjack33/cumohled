import { describe, expect, it, vi } from 'vitest';
import type { ScalarFormat } from './engine';
import { PropBatch } from './propBatch';

function setup(fail = false) {
  const mpv: Record<string, unknown> = { 'video-codec': 'hevc', 'display-fps': 60, missing: null };
  const fetchMany = vi.fn(async (props: [string, ScalarFormat][]) => {
    if (fail) throw new Error('no such command');
    return props.map(([n]) => mpv[n] ?? null);
  });
  const readOne = vi.fn(async (name: string) => (mpv[name] ?? null) as never);
  return { mpv, fetchMany, readOne, b: new PropBatch(fetchMany, readOne) };
}

describe('PropBatch', () => {
  it('reads one by one the first time, then all in one call', async () => {
    const { b, fetchMany, readOne, mpv } = setup();
    await b.begin();
    expect(await b.read('video-codec', 'string')).toBe('hevc');
    expect(await b.read('missing', 'string')).toBeNull();
    b.end();
    expect(fetchMany).not.toHaveBeenCalled();
    expect(readOne).toHaveBeenCalledTimes(2);

    mpv['video-codec'] = 'av1';
    await b.begin();
    expect(fetchMany).toHaveBeenCalledTimes(1);
    expect(await b.read('video-codec', 'string')).toBe('av1');
    expect(await b.read('missing', 'string')).toBeNull();
    // Something new this time: read on its own, batched next time.
    expect(await b.read('display-fps', 'double')).toBe(60);
    b.end();
    expect(readOne).toHaveBeenCalledTimes(3);

    await b.begin();
    expect(fetchMany.mock.calls[1][0]).toHaveLength(3);
    expect(b.batched).toBe(3);
  });

  it('keeps a name read in two formats apart', async () => {
    const { b, fetchMany } = setup();
    await b.begin();
    await b.read('display-fps', 'double');
    await b.read('display-fps', 'string');
    b.end();
    await b.begin();
    expect(fetchMany.mock.calls[0][0]).toEqual([
      ['display-fps', 'double'],
      ['display-fps', 'string'],
    ]);
  });

  it('falls back to single reads for good where the batch fails', async () => {
    const { b, fetchMany, readOne } = setup(true);
    await b.begin();
    await b.read('video-codec', 'string');
    b.end();
    await b.begin();
    expect(await b.read('video-codec', 'string')).toBe('hevc');
    b.end();
    await b.begin();
    expect(fetchMany).toHaveBeenCalledTimes(1);
    expect(readOne).toHaveBeenCalledTimes(2);
  });
});
