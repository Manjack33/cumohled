/**
 * Bringing in what was watched elsewhere — the typed side of
 * `src-tauri/src/import_watched.rs`. Matched by IMDb or TMDB number only;
 * what is not is listed, never guessed.
 */
import { invoke } from '@tauri-apps/api/core';
import { t } from '../i18n';

export type ServerKind = 'jellyfin' | 'emby' | 'plex';

export interface ImportReport {
  read: number;
  watched: number;
  resume: number;
  kept: number;
  not_in_library: string[];
  unclear: string[];
  queued: number;
}

/** Kodi's video database on this computer, when Kodi is installed. */
export const kodiDatabase = () => invoke<string | null>('kodi_database');

/** Kodi's database (`MyVideos…db`) or a Trakt export file (`.json`). */
export const importWatchedFile = (path: string) =>
  invoke<ImportReport>('import_watched_file', { path });

/** A Jellyfin, Emby or Plex server, read once; the key is not kept. */
export const importWatchedServer = (kind: ServerKind, url: string, key: string, user: string) =>
  invoke<ImportReport>('import_watched_server', { kind, url, key, user });

/** The result in a sentence or two. */
export function reportWords(r: ImportReport): string {
  if (r.read === 0) return t('library.report.nothing');
  const parts = [
    t('library.report.watched', { n: r.watched }),
    t('library.report.resume', { n: r.resume }),
  ];
  if (r.kept > 0) parts.push(t('library.report.already', { n: r.kept }));
  const missing = r.not_in_library.length + r.unclear.length;
  let words = t('library.report.read', { n: r.read, parts: parts.join(', ') });
  if (missing > 0) words += ` ${t('library.report.missing', { n: missing })}`;
  if (r.watched > 0 && r.queued > 0) words += ` ${t('library.report.simkl')}`;
  return words;
}
