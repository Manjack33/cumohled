/** Display formatting shared between screens. */

import type { LibraryKind } from '../library/api';
import { t, type MessageKey } from '../i18n';
import { formatClock, formatNumber } from '../i18n/format';

/** A byte count as a person reads it: `0 B`, `812 KB`, `1.4 GB`. */
export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const digits = i === 0 ? 0 : 1;
  const value = formatNumber(bytes / Math.pow(1024, i), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  });
  return `${value} ${units[i]}`;
}

/**
 * A count with its noun: `1 file`, `3 files`, `0 files`.
 *
 * Replaces the `file(s)` pattern, which reads as a form rather than a sentence.
 * The plural is passed in when it is not simply the noun plus `s`.
 */
export function count(n: number, noun: string, plural = `${noun}s`): string {
  return `${n} ${n === 1 ? noun : plural}`;
}

/**
 * "22:40" — the wall-clock time this will finish at normal speed, in the
 * clock format of the app's language. Null until there is a position and a length.
 */
export function endsAtLabel(position: number | null, length: number | null, now: number): string | null {
  if (position === null || !length || length <= 0) return null;
  const end = new Date(now + Math.max(0, length - position) * 1000);
  return formatClock(end);
}

/** A position or length as a player shows it: `4:07`, `1:02:14`. */
export function formatTime(seconds: number | null): string {
  if (seconds === null || Number.isNaN(seconds)) return '--:--';
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

const KIND_KEYS: Record<LibraryKind, MessageKey> = {
  movies: 'common.kind.movies',
  tv: 'common.kind.shows',
  videos: 'common.kind.videos',
};

/** A library folder's kind, as the pages that add one name it. */
export function kindWord(kind: LibraryKind): string {
  return t(KIND_KEYS[kind]);
}
