/**
 * The matcher's reason for a refusal, in plain words for Needs attention.
 *
 * The stored reason is assembled from fragments in `metadata/score.ts` and
 * `metadata/match.ts` ("title 52%, year exact; ambiguous vs "Beast""), and
 * `adviceFor` in FixMatch.tsx matches on that wording, so the stored text
 * stays as it is. This only changes how it reads: the same facts, said the
 * way a person would. A fragment it does not know passes through unchanged.
 */
import { t, type MessageKey } from '../i18n';

export function plainReason(reason: string): string {
  const whole = Object.prototype.hasOwnProperty.call(WHOLE, reason) ? WHOLE[reason] : undefined;
  if (whole) return t(whole);
  const from = /^unlinked by hand from “(.*)”$/.exec(reason);
  if (from) return t('library.reason.unlinkedFrom', { name: from[1] });
  // " · searched as “X” from Y" is already plain; keep it apart and put it back.
  const at = reason.indexOf(' · ');
  const note = at >= 0 ? plainNote(reason.slice(at)) : '';
  const core = at >= 0 ? reason.slice(0, at) : reason;

  if (core === 'no TMDB key') return `${t('library.reason.noKey')}${note}`;
  if (core === 'no candidates returned') return `${t('library.reason.nothing')}${note}`;
  if (core === 'no candidates scored') return `${t('library.reason.notClose')}${note}`;
  if (!/^title \d+%/.test(core)) return reason;

  const [scores, ...rest] = core.split('; ');
  const facts = scores.split(', ').map(plainScore);
  const others = rest.map(plainRunnerUp);
  const sentence = [facts.join(', '), ...others].join('; ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + note;
}

/** Reasons stored as one fixed phrase (placing.rs, match.ts, FixMatch.tsx). */
// i18n-ignore-start: the stored phrases, each with the key that says it
const WHOLE: Record<string, MessageKey | undefined> = {
  'no title in the file name or its folders': 'library.reason.untitled',
  'not matched yet': 'library.reason.notYet',
  'beside files placed by hand': 'library.reason.beside',
  'unlinked by hand': 'library.reason.unlinked',
  'no confident match': 'library.reason.noConfident',
};
// i18n-ignore-end

/** The matcher's note of what it searched by, as stored, said in the app's language. */
function plainNote(note: string): string {
  const searched = /^ · searched as “(.*)” from (.*)$/.exec(note);
  return searched
    ? t('library.reason.searched', { title: searched[1], source: searched[2] })
    : note;
}

function plainScore(part: string): string {
  const title = /^title (\d+)%$/.exec(part);
  if (title) return t('library.reason.alike', { n: title[1] });
  if (part === 'year exact') return t('library.reason.sameYear');
  if (part === 'year ±1') return t('library.reason.yearOne');
  const off = /^year off by (\d+)$/.exec(part);
  if (off) return t('library.reason.yearOff', { n: off[1] });
  if (part === 'no candidate year') return t('library.reason.noYear');
  if (part === 'candidate has no episodes') return t('library.reason.noEpisodes');
  const ending = /^ends in (\d+) not (\d+)$/.exec(part);
  if (ending) return t('library.reason.ending', { a: ending[1], b: ending[2] });
  return part;
}

function plainRunnerUp(part: string): string {
  const ambiguous = /^ambiguous vs "(.*)"$/.exec(part);
  if (ambiguous) return t('library.reason.ambiguous', { title: ambiguous[1] });
  const tie = /^tie vs "(.*)" broken by popularity$/.exec(part);
  if (tie) return t('library.reason.tie', { title: tie[1] });
  return part;
}
