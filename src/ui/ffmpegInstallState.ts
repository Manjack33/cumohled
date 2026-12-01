/**
 * Installing ffmpeg with one press (Windows, `installs_ffmpeg`): the state of
 * the one install, shared by the three places that offer it — the extras
 * setup page, Home's ffmpeg notice and Settings — so a press in one is seen
 * in the others, and a second press anywhere cannot start a second install.
 *
 * Skrin downloads nothing itself: the press asks Windows' own package
 * manager, winget, to install Gyan's ffmpeg build (ffmpeg_install.rs). The
 * words beside the button say exactly that before anyone presses it, because
 * pressing it is the person agreeing ("Skrin never lies").
 *
 * After a successful install the three stages that need ffmpeg run at once
 * in the background (pipeline.ts `runFfmpegPasses`), rather than at the next
 * start.
 */
import { useSyncExternalStore } from 'react';
import { listen } from '@tauri-apps/api/event';
import {
  FFMPEG_PATH_KEY,
  installFfmpeg,
  type FfmpegInstallProgress,
  type FfmpegInstallReport,
} from '../library/api';
import { runFfmpegPasses } from '../library/pipeline';
import { getSetting } from '../metadata/api';
import { userError } from './errors';
import { t } from '../i18n';

/** What will happen, said before the press. The size is Gyan's Essentials zip (9.0.1: 111 MB). */
export const ffmpegInstallWords = () => t('home.ffmpeg.installWords');

export const FFMPEG_DOWNLOAD_URL = 'https://ffmpeg.org/download.html';

export interface FfmpegInstallState {
  running: boolean;
  /** The install's latest step, in plain words, while it runs. */
  line: string | null;
  /** How the last install ended; null before one. */
  report: FfmpegInstallReport | null;
  /** Skrin refused or could not ask (a film playing, one already running). */
  error: string | null;
}

let state: FfmpegInstallState = { running: false, line: null, report: null, error: null };
const listeners = new Set<() => void>();

function set(next: FfmpegInstallState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function useFfmpegInstall(): FfmpegInstallState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

/** Whether the install ended with an ffmpeg Skrin can run. */
export function ffmpegInstalled(report: FfmpegInstallReport | null): boolean {
  return (
    report !== null &&
    (report.outcome === 'installed' || report.outcome === 'already_installed') &&
    report.ffmpeg.available
  );
}

/** Start the install, unless one is running. Resolves when it has ended. */
export async function startFfmpegInstall(): Promise<void> {
  if (state.running) return;
  set({ running: true, line: null, report: null, error: null });
  const off = listen<FfmpegInstallProgress>('ffmpeg-install-progress', (event) => {
    if (state.running) set({ ...state, line: event.payload.line });
  });
  try {
    const configured = ((await getSetting(FFMPEG_PATH_KEY)) ?? '').trim();
    const report = await installFfmpeg(configured);
    set({ running: false, line: null, report, error: null });
    if (ffmpegInstalled(report)) void runFfmpegPasses();
  } catch (e) {
    set({ running: false, line: null, report: null, error: userError(e) });
  } finally {
    void off.then((stop) => stop());
  }
}

/**
 * "Found ffmpeg at ffmpeg." was said when it was found by name on the PATH:
 * a bare name is where the system looked, not a place.
 */
export function ffmpegFoundWords(resolved: string): string {
  return /[\\/]/.test(resolved)
    ? t('home.ffmpeg.foundAt', { path: resolved })
    : t('home.ffmpeg.foundOnPath');
}
