/**
 * What the language rows offer: the languages for sound, the five subtitle
 * choices and the languages for film and show details. Pure, so Settings and
 * the first-run page offer the same things and the lists are tested.
 */
import { canonicalLang, languageName } from '../player/language';
import { ENGLISH, knownLanguage, type DetailsLanguage } from '../metadata/detailsLanguage';
import { t } from '../i18n';
import type { Choice } from './ChoiceRow';

/**
 * The app's language and the system's where they are neither Czech nor
 * English, then Czech and English: each language once, the two the family
 * uses always last and in this order.
 */
export function offeredLanguages(app: string, system: string): string[] {
  const shown: string[] = [];
  for (const code of [app, system, 'cs', 'en']) {
    const lang = canonicalLang(code);
    if (lang === 'cs' || lang === 'en') continue;
    if (!shown.some((s) => canonicalLang(s) === lang)) shown.push(code);
  }
  return [...shown, 'cs', 'en'];
}

/** Stored values of the subtitle choices: `off`, or `always:` / `forced:` and a language. */
export const SUBTITLE_VALUES = ['off', 'always:en', 'forced:en', 'always:cs', 'forced:cs'] as const;

const SUBTITLE_LABELS: Record<(typeof SUBTITLE_VALUES)[number], () => string> = {
  off: () => t('settings.subs.none'),
  'always:en': () => t('settings.subs.en'),
  'forced:en': () => t('settings.subs.enForced'),
  'always:cs': () => t('settings.subs.cs'),
  'forced:cs': () => t('settings.subs.csForced'),
};

/**
 * The five choices, and the stored one as a sixth where it is none of them
 * (a language chosen before these five existed), so it stays visible.
 */
export function subtitleChoices(stored: string): Choice<string>[] {
  const choices: Choice<string>[] = SUBTITLE_VALUES.map((value) => ({
    value,
    label: SUBTITLE_LABELS[value](),
  }));
  if ((SUBTITLE_VALUES as readonly string[]).includes(stored)) return choices;
  const [mode, code] = stored.split(':');
  const name = languageName(code) ?? code ?? stored;
  choices.push({
    value: stored,
    label: t(mode === 'foreign' ? 'settings.language.whenNeeded' : 'settings.language.always', { name }),
  });
  return choices;
}

/** English, the system's language, Czech and the one chosen, once each. */
export function detailsLanguagesShown(system: DetailsLanguage | null, chosen: string): DetailsLanguage[] {
  const shown: DetailsLanguage[] = [];
  for (const l of [knownLanguage(ENGLISH), system, knownLanguage('cs-CZ'), knownLanguage(chosen)]) {
    if (l && !shown.some((s) => s.code === l.code)) shown.push(l);
  }
  return shown;
}
