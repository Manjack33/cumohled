/**
 * The page's own sentences about a lookup that failed (providers.ts,
 * reach.ts, net/offline.ts), said in the app's language.
 *
 * They are made and stored in English: Needs attention reads the stored
 * reason to say what to do (fixAdvice.ts), and the scan matches on them
 * (scanTrouble.ts). So they are recognised by their wording where they are
 * shown, wherever in a line they stand; the rest of the line stays.
 */
import { t, type MessageKey } from '../i18n';

// i18n-ignore-start: the English wording that is looked for
const CAUSES: Record<string, MessageKey> = {
  'its name could not be looked up': 'common.reach.dns',
  'the secure connection to it failed': 'common.reach.tls',
  'the connection was refused': 'common.reach.refused',
  'the connection was cut off': 'common.reach.cut',
  'it did not answer in time': 'common.reach.timeout',
  'the request failed': 'common.reach.other',
};
// i18n-ignore-end

/** `TMDB (api.themoviedb.org or api.tmdb.org)`, its "or" in the app's language. */
const hostsSaid = (hosts: string) =>
  hosts.split(' or ').reduce((first, second) => t('common.reach.eitherHost', { first, second }));

type Sentence = [RegExp, (found: string[]) => string];

const SENTENCES: Sentence[] = [
  [
    /([\w.-]+) \(([^()]+)\) did not answer, but answers now\. Try again\./g,
    ([service, hosts]) => t('common.reach.answersNow', { service, hosts: hostsSaid(hosts) }),
  ],
  [
    new RegExp(
      `([\\w.-]+) \\(([^()]+)\\) could not be reached: (${Object.keys(CAUSES).join('|')})\\. Check the internet connection; some networks block it\\.`, // i18n-ignore
      'g'
    ),
    ([service, hosts, why]) =>
      t('common.reach.unreached', { service, hosts: hostsSaid(hosts), why: t(CAUSES[why]) }),
  ],
  [
    /([\w.-]+) could not be reached at ([\w.-]+(?: or [\w.-]+)*)/g,
    ([service, hosts]) => t('common.reach.unreachedAt', { service, hosts: hostsSaid(hosts) }),
  ],
  [
    /(TMDB [^\s:]+|[\w.-]+): no answer within (\d+) s/g,
    ([what, secs]) => t('common.reach.noAnswerWithin', { what, secs }),
  ],
  [
    /(TMDB [^\s:]+|[\w.-]+): the service asked for a wait of (\d+) s; try again later/g,
    ([what, secs]) => t('common.reach.wait', { what, secs }),
  ],
  [
    /([\w.-]+) sent an answer (?:(?!sent an answer).)+? could not read/g,
    ([service]) => t('common.reach.badAnswer', { service }),
  ],
  [
    /Keep everything on this computer is on, so .+? does not ask the internet for this\./g, // i18n-ignore
    () => t('core.net.keptHere'),
  ],
  [/IMDb's list of titles is not downloaded yet/g, () => t('core.imdb.notYet')], // i18n-ignore
];

export function failureWords(text: string): string {
  return SENTENCES.reduce(
    (said, [pattern, words]) =>
      said.replace(pattern, (...found: unknown[]) => words(found.slice(1, -2) as string[])),
    text
  );
}
