/**
 * Language codes, as files and Windows spell them, reduced to one form.
 *
 * A release tags its tracks `eng`, `nor`, `nob`, `ger` or `deu`; Windows says
 * `nb-NO`. Matching those as strings is how a Norwegian preference missed a
 * track tagged `nor`. `Intl.Locale` already knows every alias — ISO 639-2 in
 * both its forms, three letters to two — so it does the reducing, and
 * `Intl.DisplayNames` the naming.
 */
import { appLanguage } from '../i18n';

/** Tags that say "no particular language" rather than naming one. */
const NOT_A_LANGUAGE = new Set(['und', 'zxx', 'mis', 'mul']);

/**
 * Norwegian is one language to a viewer however it is tagged: `nor`, `no`,
 * Bokmål `nob`/`nb` or Nynorsk `nno`/`nn`. Without this a Windows set to
 * Bokmål would never match the far more common `nor`.
 */
const SAME_LANGUAGE: Record<string, string> = { nb: 'no', nn: 'no' };

/** `eng` → `en`, `ger` → `de`, `nb-NO` → `no`; null for anything unusable. */
export function canonicalLang(code: string | null | undefined): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  let language: string;
  try {
    language = new Intl.Locale(trimmed).language.toLowerCase();
  } catch {
    return null;
  }
  // ISO 639-2 reserves qaa–qtz for local use.
  if (NOT_A_LANGUAGE.has(language) || /^q[a-t][a-z]$/.test(language)) return null;
  return SAME_LANGUAGE[language] ?? language;
}

const names = new Map<string, Intl.DisplayNames>();

/** "English", "Norwegian" — in the app's language, as a name starts a line. */
export function languageName(code: string | null | undefined): string | null {
  const lang = canonicalLang(code);
  if (!lang) return null;
  try {
    const own = appLanguage();
    let known = names.get(own);
    if (!known) names.set(own, (known = new Intl.DisplayNames([own, 'en'], { type: 'language' })));
    const name = known.of(lang);
    // Many languages write these small; here they stand as labels.
    return name && name !== lang
      ? name.charAt(0).toLocaleUpperCase(own) + name.slice(1)
      : lang.toUpperCase();
  } catch {
    return lang.toUpperCase();
  }
}

/**
 * The short code on a track's row (owner, 2026-10-18): `EN`, `NO`, and the
 * region only where the file states one (`PT-BR`). A region that only repeats
 * the language (`de-DE`) adds nothing and is left off. No flags: a flag is a
 * country, not a language.
 */
export function languageBadge(code: string | null | undefined): string | null {
  const lang = canonicalLang(code);
  if (!lang) return null;
  let region: string | undefined;
  try {
    region = new Intl.Locale(String(code).trim()).region;
  } catch {
    region = undefined;
  }
  const badge = lang.toUpperCase();
  return region && region.toLowerCase() !== lang ? `${badge}-${region.toUpperCase()}` : badge;
}

export function sameLanguage(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = canonicalLang(a);
  return x !== null && x === canonicalLang(b);
}

/** The language Windows is set to, reduced the same way. */
export function systemLanguage(): string {
  const lang = typeof navigator === 'undefined' ? null : canonicalLang(navigator.language);
  return lang ?? 'en';
}
