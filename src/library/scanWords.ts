import type { ScanStage, ScanStatus } from './pipeline';
import { t, type MessageKey } from '../i18n';
import { translateCore } from '../i18n/coreText';

/**
 * What a scan is doing, in plain words. The stage names in `pipeline.ts` are
 * the code's own ("parsing", "matching"); these are what the screen says.
 */
const STAGE_WORDS: Record<ScanStage, MessageKey> = {
  scanning: 'common.scan.scanning',
  parsing: 'common.scan.parsing',
  matching: 'common.scan.matching',
  details: 'common.scan.details',
  artwork: 'common.scan.artwork',
  examining: 'common.scan.examining',
  detecting: 'common.scan.detecting',
  measuring: 'common.scan.measuring',
  rereading: 'common.scan.rereading',
};

/** Said for a moment on coming back to a scan that waited (`ScanStatus.waited`). */
const PICKED_UP: MessageKey = 'common.scan.pickedUp';

/** For the top bar: the stage, and that it waited if it has just done so. */
export function scanBarWords(scan: ScanStatus): string {
  return scan.waited ? `${t(PICKED_UP)} · ${scanStageWords(scan.stage)}` : scanStageWords(scan.stage);
}

/** The stage alone, for a button: "Finding the titles…". */
export function scanStageWords(stage: ScanStage): string {
  return `${t(STAGE_WORDS[stage])}…`;
}

/** The stage with its progress: "Finding the titles · 348 of 397 · <title>". */
export function scanWords(scan: ScanStatus): string {
  const detail = translateCore(scan.detail).replace(/^(\d+)\/(\d+)/, (_, done: string, total: string) =>
    t('common.progress', { done, total })
  );
  const words = detail ? `${t(STAGE_WORDS[scan.stage])} · ${detail}` : scanStageWords(scan.stage);
  return scan.waited ? `${t(PICKED_UP)} · ${words}` : words;
}
