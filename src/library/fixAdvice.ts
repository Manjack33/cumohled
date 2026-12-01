/** What to do about a file the matcher refused, as FixMatch says it. */
import { NO_KEY_REASON } from '../metadata/match';
import { BESIDE_REASON } from './placing';
import { t } from '../i18n';

/**
 * One sentence saying what to do about a refusal.
 *
 * Matched on the scorer's own phrasing rather than on a status code, because
 * the reason is assembled from fragments in `score.ts` and `match.ts` and there
 * is no code to match on. That makes this a little fragile — a reworded
 * fragment falls through to the general case — but the general case is still
 * useful, and the alternative is a second vocabulary to keep in step with the
 * first.
 */
export function adviceFor(reason: string): string {
  if (/^added without a match, then sent back/.test(reason)) { // i18n-ignore: the stored reason
    return t('library.fix.advice.sentBack');
  }
  if (reason === BESIDE_REASON) {
    return t('library.fix.advice.beside');
  }
  if (/^unlinked by hand/.test(reason)) { // i18n-ignore: the stored reason
    return t('library.fix.advice.unlinked');
  }
  // A search from here could not run either: the key comes first.
  if (reason.startsWith(NO_KEY_REASON)) {
    return t('library.fix.advice.noKey');
  }
  // Refused by a version of Skrin that had nothing to look movies up with.
  if (/no provider available/.test(reason)) { // i18n-ignore: the stored reason
    return t('library.fix.advice.noProvider');
  }
  // A lookup that got no answer decided nothing: it is not "could not identify".
  if (/could not be reached|did not answer, but answers now|error sending request/.test(reason)) { // i18n-ignore: the stored reason
    return t('library.fix.advice.unreachable');
  }
  if (/no candidates (returned|scored)/.test(reason)) {
    return t('library.fix.advice.nothing');
  }
  if (/ambiguous vs/.test(reason)) {
    return t('library.fix.advice.ambiguous');
  }
  if (/tie vs/.test(reason)) {
    return t('library.fix.advice.tie');
  }
  if (/year off by/.test(reason)) {
    return t('library.fix.advice.year');
  }
  if (/no candidate year/.test(reason)) {
    return t('library.fix.advice.noYear');
  }
  if (/candidate has no episodes/.test(reason)) {
    return t('library.fix.advice.noEpisodes');
  }
  if (/^title \d+%/.test(reason)) {
    return t('library.fix.advice.different');
  }
  return t('library.fix.advice.unknown');
}
