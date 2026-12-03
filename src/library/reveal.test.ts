import { afterEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { t } from '../i18n';
import { canShow, showInFolder } from './reveal';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

describe('showInFolder', () => {
  it('says nothing when the file manager has the file', async () => {
    vi.mocked(invoke).mockResolvedValueOnce('file');
    expect(await showInFolder('/films/A.mkv')).toBeNull();
    expect(invoke).toHaveBeenLastCalledWith('show_in_folder', { path: '/films/A.mkv' });
  });

  it.each([
    ['folder', 'library.reveal.folder'],
    ['gone', 'library.reveal.gone'],
    ['unknown', 'library.reveal.unknown'],
  ] as const)('says what happened for %s', async (shown, key) => {
    vi.mocked(invoke).mockResolvedValueOnce(shown);
    expect(await showInFolder('/films/A.mkv')).toBe(t(key));
  });

  it('says so when the file manager could not be opened', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(invoke).mockRejectedValueOnce('no file manager');
    expect(await showInFolder('/films/A.mkv')).toContain('no file manager');
  });
});

describe('canShow', () => {
  it('leaves out a share the app opens itself', () => {
    expect(canShow('smb://nas/films/A.mkv')).toBe(false);
    expect(canShow('\\\\nas\\films\\A.mkv')).toBe(true);
    expect(canShow('/mnt/films/A.mkv')).toBe(true);
  });
});
