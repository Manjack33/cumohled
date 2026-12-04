/** What an item of Continue watching says of itself, on its card and in Home's hero. */
import { videoName } from '../library/videos';
import type { ContinueItem } from '../player/api';
import { t } from '../i18n';

/** `S02E05 · name` for an episode, the file's name for a video, nothing for a film. */
export function continueLine(item: ContinueItem): string {
  if (item.kind === 'video') return videoName(item.episode_name ?? '');
  if (item.season === null || item.episode === null) return '';
  const code = `S${String(item.season).padStart(2, '0')}E${String(item.episode).padStart(2, '0')}`;
  return item.episode_name ? `${code} · ${item.episode_name}` : code;
}

/** How far into the file the item was left, as a percentage. */
export function continuePercent(item: ContinueItem): number {
  if (item.duration_secs) return Math.min(100, (item.position_secs / item.duration_secs) * 100);
  return item.fraction ? Math.min(100, item.fraction * 100) : 0;
}

/** The line under that: the time left, or that this is the next episode. */
export function continueStanding(item: ContinueItem): string {
  return item.is_next_up ? t('home.continue.nextEpisode') : remainingLabel(item);
}

function remainingLabel(item: ContinueItem): string {
  // A next-up episode has never been played, so there is no "remaining" to
  // report — its duration is unknown and its position is zero. Saying "45 min
  // left" about something not started would be a guess dressed as a measurement.
  if (item.is_next_up || !item.duration_secs) return '';
  const left = Math.max(0, item.duration_secs - item.position_secs);
  const mins = Math.round(left / 60);
  return mins > 0 ? t('home.continue.minutesLeft', { n: mins }) : t('home.continue.nearlyDone');
}
