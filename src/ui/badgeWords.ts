/**
 * The badges' words in the app's language. A badge's label and its row's
 * heading are also what the code finds it by (badges.ts, seasonBadges.ts), so
 * they stay English there and are translated here, where they are drawn.
 * Labels that are names — Dolby TrueHD, 3D — are drawn as they are.
 */
import { t, type MessageKey } from '../i18n';
import type { BadgeRow } from './badges';

const HEADINGS: Record<BadgeRow['heading'], MessageKey> = {
  Picture: 'detail.badge.picture',
  Sound: 'detail.badge.sound',
  File: 'detail.badge.file',
};

const LABELS: Record<string, MessageKey> = {
  Resolution: 'detail.badge.resolution',
  HDR: 'detail.badge.hdr',
  Video: 'detail.badge.video',
  'Frame rate': 'detail.badge.frameRate',
  Aspect: 'detail.badge.aspect',
  'Variable aspect': 'detail.badge.variableAspect',
  Immersive: 'detail.badge.immersive',
  Source: 'detail.badge.source',
  Edition: 'detail.badge.edition',
  Subtitles: 'detail.badge.subtitles',
  Bitrate: 'detail.badge.bitrate',
  Network: 'detail.badge.network',
  Studio: 'detail.badge.studio',
};

export const badgeHeading = (heading: BadgeRow['heading']): string => t(HEADINGS[heading]);

const named = (label: string): string =>
  Object.prototype.hasOwnProperty.call(LABELS, label) ? t(LABELS[label]) : label;

/** A label as drawn; a season's `Source · 3 of 8` keeps its count. */
export function badgeLabel(label: string): string {
  const some = /^(.*) · (\d+) of (\d+)$/.exec(label);
  return some
    ? t('detail.badge.some', { label: named(some[1]), n: some[2], total: some[3] })
    : named(label);
}
