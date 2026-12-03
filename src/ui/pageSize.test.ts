import { describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { keepPageSize, knownPageSize, readPageSize } from './pageSize';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

describe('items per page', () => {
  it('is read from the settings, per list', async () => {
    vi.mocked(invoke).mockResolvedValueOnce('50');
    expect(knownPageSize('a')).toBeNull();
    expect(await readPageSize('a')).toBe(50);
    expect(invoke).toHaveBeenLastCalledWith('get_setting', { key: 'list_page_size:a' });
    expect(knownPageSize('a')).toBe(50);
    expect(knownPageSize('b')).toBeNull();
  });

  it('is thirty where nothing can be read', async () => {
    vi.mocked(invoke).mockRejectedValueOnce('locked');
    expect(await readPageSize('c')).toBe(30);
  });

  it('is remembered when chosen', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(undefined);
    keepPageSize('d', 100);
    expect(knownPageSize('d')).toBe(100);
    expect(invoke).toHaveBeenLastCalledWith('set_setting', {
      key: 'list_page_size:d',
      value: '100',
    });
  });

  it('keeps a choice made while the old one was being read', async () => {
    let answer: (v: string) => void = () => {};
    vi.mocked(invoke).mockReturnValueOnce(new Promise<string>((r) => (answer = r)));
    const reading = readPageSize('e');
    vi.mocked(invoke).mockResolvedValueOnce(undefined);
    keepPageSize('e', 15);
    answer('100');
    expect(await reading).toBe(15);
  });
});
