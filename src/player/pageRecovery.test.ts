/** The page ended before the language was read: the words are put together when asked for. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showLanguageForTest } from '../i18n';
import { pageEndedNotice, recoverFromPageEnd } from './pageRecovery';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string) => (command === 'page_recovery' ? 'memory' : null)),
}));
vi.mock('./engine', () => ({
  filmPlayingNow: async () => null,
  fitWindowForPlayer: async () => undefined,
  stopPlayback: async () => undefined,
}));
vi.mock('./audioOutput', () => ({ releaseAudioDevice: async () => undefined }));
vi.mock('./displaySwitch', () => ({ restoreScreen: async () => undefined }));

afterEach(() => showLanguageForTest('en'));

describe('pageEndedNotice', () => {
  it('speaks the language chosen by the time it is asked', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await recoverFromPageEnd(async () => {
      throw new Error('no film');
    });
    expect(pageEndedNotice()).toMatch(/used too much memory, so it was started again\./);
    showLanguageForTest('cs');
    expect(pageEndedNotice()).toBe(
      'Část aplikace Čumohleď, která kreslí toto okno, spotřebovala příliš mnoho paměti, a proto byla spuštěna znovu. Knihovny se to netýká. Pokud se to opakuje, počítači možná chybí paměť.'
    );
  });
});
