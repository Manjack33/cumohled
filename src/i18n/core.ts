/**
 * The translation itself, apart from where the words come from and who is
 * asking: reading a language file, putting a text together and choosing a
 * language. Pure, so it is tested without the app (index.ts holds the state).
 */

/** One text in the forms a language's grammar tells counts apart by. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export type Dictionary = Record<string, string | PluralForms>;

export interface LanguageFile {
  code: string;
  /** The language's name in itself, as the choice shows it (`_name`). */
  name: string;
  texts: Dictionary;
}

/** Texts and the language whose plural rules read them. */
export interface Layer {
  locale: string;
  texts: Dictionary;
}

export type Params = Record<string, string | number>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string | PluralForms =>
  typeof value === 'string' ||
  (isObject(value) &&
    typeof value.other === 'string' &&
    Object.values(value).every((form) => typeof form === 'string'));

/**
 * A `languages/<code>.json`, or null when it is not one at all. A single bad
 * entry is left out, so the rest of the file still serves and that text shows
 * in English: a file edited by hand should cost no more than its mistake.
 */
export function parseLanguageFile(code: string, text: string): LanguageFile | null {
  let raw: unknown;
  try {
    // Windows' Notepad has saved UTF-8 with a byte order mark.
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!isObject(raw)) return null;
  const { _name, ...entries } = raw;
  return {
    code,
    name: typeof _name === 'string' && _name.trim() ? _name.trim() : code,
    texts: Object.fromEntries(
      Object.entries(entries).filter((e): e is [string, string | PluralForms] => isText(e[1]))
    ),
  };
}

function formFor(value: PluralForms, locale: string, n: Params[string] | undefined): string {
  if (typeof n !== 'number') return value.other;
  return value[new Intl.PluralRules(locale).select(n)] ?? value.other;
}

// Not `Object.hasOwn`: older Android web engines lack it.
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * The text for `key` from the first layer that has it, with `{name}` replaced
 * by `params.name`. A key no layer has is shown as itself, and a parameter
 * not given stays in braces: both are visible rather than silently empty.
 */
export function translate(layers: Layer[], key: string, params: Params = {}): string {
  const layer = layers.find((l) => has(l.texts, key));
  if (!layer) return key;
  const value = layer.texts[key];
  const text = typeof value === 'string' ? value : formFor(value, layer.locale, params.n);
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    has(params, name) ? String(params[name]) : whole
  );
}

const base = (tag: string) => tag.split('-')[0].toLowerCase();

/** The available language closest to `tag`: itself, its base, then a sibling. */
function closest(tag: string, available: string[]): string | null {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return (
    available.find((code) => same(code, tag)) ??
    available.find((code) => same(code, base(tag))) ??
    available.find((code) => base(code) === base(tag)) ??
    null
  );
}

/**
 * The language to show: the chosen one where there is a file for it, else the
 * system's, else English. A choice whose file has since gone counts as
 * Automatic.
 */
export function pickLanguage(
  choice: string | null,
  system: string | null,
  available: string[]
): string {
  if (choice && choice !== 'auto' && available.includes(choice)) return choice;
  return (system && closest(system, available)) || 'en';
}
