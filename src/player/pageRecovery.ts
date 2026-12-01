/**
 * Starting again after the page's own process ended (`page_life.rs`).
 *
 * The page is gone and everything it knew with it, but on a computer mpv is
 * another matter: it never stopped, and the film is still playing behind a
 * new, empty page that knows nothing of it. So the new page asks mpv what it is
 * playing and goes back to that, where it was — and when there is nothing to go
 * back to, puts away what the old page left set: the sound, the screen's mode,
 * the background work held back for a film.
 */
import { invoke } from '@tauri-apps/api/core';
import type { PlaybackTarget } from './api';
import { releaseAudioDevice } from './audioOutput';
import { restoreScreen } from './displaySwitch';
import { filmPlayingNow, fitWindowForPlayer, stopPlayback } from './engine';
import { t } from '../i18n';

/**
 * What happened, set once at the start; null on an ordinary start. Kept as
 * facts: this runs before the language has been read.
 */
let ended: { why: string; filmBack: boolean } | null = null;

/** The words for what happened, after `recoverFromPageEnd`. */
export function pageEndedNotice(): string | null {
  return ended && noticeFor(ended.why, ended.filmBack);
}

/** What the person is told. */
export function noticeFor(why: string, filmBack: boolean): string {
  const film = filmBack ? t('player.pageEnded.filmBack') : '';
  return t(why === 'memory' ? 'player.pageEnded.memory' : 'player.pageEnded.stopped', { film });
}

/**
 * If the last page ended by itself: decide what this one opens on, and what it
 * says. Never fails: an answer that cannot be had is an ordinary start.
 */
export async function recoverFromPageEnd(
  targetFor: (path: string) => Promise<PlaybackTarget>
): Promise<PlaybackTarget | null> {
  const why = await invoke<string | null>('page_recovery').catch(() => null);
  if (!why) return null;
  const film = await filmPlayingNow().catch(() => null);
  console.warn(`page: the last page ended (${why}); ${film ? 'going back to the film' : 'no film to go back to'}`);
  ended = { why, filmBack: film !== null };
  if (film) {
    const target = await targetFor(film.path);
    return { ...target, resumeAt: film.position, startPaused: film.paused };
  }
  await stopPlayback().catch(() => undefined);
  await releaseAudioDevice();
  await restoreScreen();
  await fitWindowForPlayer('close').catch(() => undefined);
  // Directly: this page has not told it anything, so it thinks it is already off.
  await invoke('set_playing', { on: false }).catch(() => undefined);
  return null;
}
