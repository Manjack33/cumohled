/**
 * A library file shown in the system's file manager (reveal.rs), and what to
 * say where that was not possible.
 */
import { invoke } from '@tauri-apps/api/core';
import { t, type MessageKey } from '../i18n';
import { translateCore } from '../i18n/coreText';

type Shown = 'file' | 'folder' | 'gone' | 'unknown';

const SAID: Record<Exclude<Shown, 'file'>, MessageKey> = {
  folder: 'library.reveal.folder',
  gone: 'library.reveal.gone',
  unknown: 'library.reveal.unknown',
};

/** Opens the file's folder with the file selected. Null when that went as asked. */
export async function showInFolder(path: string): Promise<string | null> {
  try {
    const shown = await invoke<Shown>('show_in_folder', { path });
    return shown === 'file' ? null : t(SAID[shown]);
  } catch (e) {
    console.warn('show in folder:', e);
    return t('library.reveal.failed', { error: translateCore(String(e)) });
  }
}

/** Whether the system's file manager can be asked for this path: not a share the app opens itself. */
export const canShow = (path: string) => !/^smb:\/\//i.test(path);
