/**
 * What an error means to the person looking at the screen.
 *
 * Errors reach the UI as whatever the layer below produced — a Rust
 * `to_string()`, a Windows `(os error 3)`, an HTTP status — and printing that
 * verbatim put "error sending request for url (…)" in front of someone who
 * wanted to know whether the NAS is asleep. The raw text is not lost: `userError`
 * writes it to `app.log`, which is where a bug report gets it from anyway.
 *
 * The rules match on the text because that is all there is to match on. Anything
 * no rule recognises is shown as it is, minus a leading `Error:` — an honest
 * technical sentence beats a vague friendly one that hides what happened.
 */

/**
 * Windows' error numbers are matched as numbers because its messages come in
 * the user's language ("Ingen tilgang. (os error 5)"). Linux's messages are
 * English and its numbers mean other things — its 5 is a failed read, not
 * "access denied" — so Linux is matched by text, and before the Windows
 * numbers it would otherwise fall into.
 */
import { capabilitiesNow } from '../capabilities';
import { appName, t, type MessageKey } from '../i18n';
import { coreInEnglish, translateCore } from '../i18n/coreText';
import { failureWords } from '../metadata/failureWords';

/**
 * Access refused, said in the words of the system that refused it. Android is
 * a Linux underneath, but there it is the app's permissions that decide, not
 * an account's, and there is no file manager to try the folder in.
 */
function refusedAccess(): string {
  switch (capabilitiesNow()?.system) {
    case 'Linux':
      return t('common.error.refusedLinux');
    case 'Android':
      return t('common.error.refusedAndroid');
    default:
      return t('common.error.refusedWindows');
  }
}

/**
 * A request that got no answer, said with the host it was sent to. It used to
 * say "the internet" for every one of them, which is false whenever the
 * internet works and one service does not get through.
 */
function noAnswer(raw: string): string {
  const host = /for url \(https?:\/\/([^/:)\s]+)/i.exec(raw)?.[1];
  return host ? t('common.error.noAnswerFrom', { host }) : t('common.error.noAnswer');
}

/**
 * A network drive's refusal, which arrives as the SMB library's status line —
 * "Server returned an error message with status: Bad Network Name
 * (0xc00000cc)" — in front of a person who typed a folder's path on a laptop
 * (a tester, 2026-10-24). The codes are Windows' NTSTATUS values, the same on
 * every NAS. The server and the shared folder come from the address in front.
 */
export function smbWords(raw: string): string {
  const code = /status: [^(]*\(0x([0-9a-f]{8})\)/i.exec(raw)?.[1].toLowerCase() ?? '';
  const where = /smb:\/\/([^/\\\s:]+)(?:\/([^/\\:]+))?/i.exec(raw);
  const server =
    where?.[1] ?? /(?:could not ask|could not reach) (\S+?)[: ]/i.exec(raw)?.[1] ?? /^(\S+) needs a sign-in/.exec(raw)?.[1] ?? t('common.error.smb.theDrive');
  const share = where?.[2];
  switch (code) {
    case 'c00000cc': // BAD_NETWORK_NAME
      return share
        ? t('common.error.smb.noShareNamed', { server, share })
        : t('common.error.smb.noShare', { server });
    case 'c000006d': // LOGON_FAILURE
      return t('common.error.smb.badLogin', { server });
    case 'c0000022': // ACCESS_DENIED
      return t('common.error.smb.mayNotRead', { server });
    case 'c000006e': // ACCOUNT_RESTRICTION: most often a user with no password
      return t('common.error.smb.noNetworkSignIn', { server });
    case 'c0000072': // ACCOUNT_DISABLED
      return t('common.error.smb.disabled', { server });
    case 'c0000234': // ACCOUNT_LOCKED_OUT
      return t('common.error.smb.locked', { server });
    case 'c0000071': // PASSWORD_EXPIRED
    case 'c0000224': // PASSWORD_MUST_CHANGE
      return t('common.error.smb.passwordExpired', { server });
    case 'c000015b': // LOGON_TYPE_NOT_GRANTED
      return t('common.error.smb.logonType', { server });
    case 'c000000f': // NO_SUCH_FILE
    case 'c0000034': // OBJECT_NAME_NOT_FOUND
    case 'c000003a': // OBJECT_PATH_NOT_FOUND
      return t('common.error.smb.notThere', { server });
    case 'c0000043': // SHARING_VIOLATION
      return t('common.error.smb.inUse', { server });
    case 'c00000c9': // NETWORK_NAME_DELETED
    case 'c0000203': // USER_SESSION_DELETED
    case 'c000035c': // NETWORK_SESSION_EXPIRED
      return t('common.error.smb.closed', { server });
    default:
      return t('common.error.smb.unknown', { server, code: code ? `0x${code}` : t('common.error.smb.noCode') });
  }
}

const RULES: [RegExp, MessageKey | ((raw: string) => string)][] = [
  [/(?:message status|with status): [^(]*\(0x[0-9a-f]{8}\)/i, smbWords],
  [
    /input\/output error|stale file handle/i,
    'common.error.diskSilent',
  ],
  [
    /os error 53\b|os error 67\b|network (path|name) (was not found|cannot be found)|no route to host|host is down/i,
    'common.error.driveUnreached',
  ],
  [
    /os error [23]\b|cannot find the (file|path)|no such file/i,
    () => t('common.error.notThere', { app: appName() }),
  ],
  [
    /os error 5\b|access is denied|permission denied/i,
    refusedAccess,
  ],
  [/database is locked|database table is locked/i, () => t('common.error.busy', { app: appName() })],
  [
    /HTTP 401\b|invalid api key/i,
    'common.error.tmdbKey',
  ],
  [/HTTP 429\b/, () => t('common.error.slowDown', { app: appName() })],
  [/HTTP 5\d\d\b/, 'common.error.serviceProblem'],
  [
    /error sending request|dns error|timed out|connection (refused|reset|closed)|failed to fetch/i,
    noAnswer,
  ],
];

/**
 * `text` with every web address cut at its `?`. A failed request's error
 * names its whole URL, keys included (TMDB's built-in one was on a tester's
 * screen); the host and path are what tell anyone anything.
 */
export function withoutQueries(text: string): string {
  return text.replace(/(https?:\/\/[^\s?)"']+)\?[^\s)"']*/g, '$1');
}

/** The raw text of anything thrown. */
export function rawError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === 'string' ? e : String(e);
}

/**
 * A sentence for the screen. Pure, so it can be tested. The rules read the
 * English, which the core's markers are turned into for them (coreText.ts).
 */
export function describeError(e: unknown): string {
  const raw = rawError(e).trim();
  const english = coreInEnglish(raw);
  // The page's own sentences about a lookup, before a rule takes the "refused"
  // inside one for the whole story.
  const lookup = failureWords(english);
  if (lookup !== english) return withoutQueries(lookup.replace(/^error:\s*/i, ''));
  for (const [pattern, message] of RULES) {
    if (pattern.test(english)) return typeof message === 'string' ? t(message) : message(english);
  }
  const said = failureWords(translateCore(raw)).replace(/^error:\s*/i, '');
  return withoutQueries(said) || t('common.error.unknown');
}

/**
 * `describeError`, with the original written to the log first — the one place
 * a person who needs the technical detail will look for it.
 */
export function userError(e: unknown): string {
  console.warn('shown to the user:', withoutQueries(rawError(e)));
  return describeError(e);
}
