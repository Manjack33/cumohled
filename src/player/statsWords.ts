/**
 * The details panel's headings, check names and drop causes. The rows are
 * built and found by their English names (stats.ts, statsView.ts), so those
 * stay identifiers and are said here, where they are drawn. A name not listed
 * is shown as it is.
 */
import { t, type MessageKey } from '../i18n';
import type { StatRow } from './stats';

// i18n-ignore-start: the identifiers the rows are built with
const HEADINGS: Record<string, MessageKey> = {
  'Output check': 'stats.heading.outputCheck',
  'Source': 'stats.heading.source',
  'Display': 'stats.heading.display',
  'Rendering': 'stats.heading.rendering',
  'Colour': 'stats.heading.colour',
  'Audio': 'stats.heading.audio',
  'Health': 'stats.heading.health',
  'System': 'stats.heading.system',
  'Render passes (last frame)': 'stats.heading.passes',
  'Reading the file': 'stats.heading.reading',
  'This frame': 'stats.heading.frame',
  'Trims (L2)': 'stats.heading.trimsL2',
  'Trims (L8)': 'stats.heading.trimsL8',
  'Picture': 'stats.heading.picture',
  'Sound': 'stats.heading.sound',
  'Screen & timing': 'stats.heading.timing',
  'HDR': 'stats.heading.hdr',
  'Decoding': 'stats.heading.decoding',
};

const CHECKS: Record<string, MessageKey> = {
  'Picture size': 'stats.check.picture',
  'HDR': 'stats.check.hdr',
  'Motion': 'stats.check.motion',
  'Colour depth': 'stats.check.depth',
  'Sound': 'stats.check.sound',
};

const CAUSES: Record<string, MessageKey> = {
  'seek': 'stats.cause.seek',
  'display mode change': 'stats.cause.mode',
  'sound output change': 'stats.cause.soundOutput',
  'stepping down': 'stats.cause.stepDown',
  'waiting for the file': 'stats.cause.waiting',
  'file not read ahead': 'stats.cause.readAhead',
  'GPU near a whole refresh': 'stats.cause.gpu',
};
// i18n-ignore-end

const say = (keys: Record<string, MessageKey>, id: string) => (keys[id] ? t(keys[id]) : id);

export const headingWords = (heading: string) => say(HEADINGS, heading);

/** An output check's name is said; every other row keeps its technical label. */
export const labelWords = (row: StatRow) => (row.state ? say(CHECKS, row.label) : row.label);

/** A drop's likeliest cause (statsGraph.ts `causeOf`). */
export const causeWords = (cause: string) => say(CAUSES, cause);
