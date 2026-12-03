/**
 * The app's language: which one is shown, its words, and changing it.
 *
 * Words come from `languages/<code>.json`: the files built into the app and
 * the ones a person puts in the data folder (languages.rs), whose texts win
 * one by one. What neither has is shown in English.
 *
 * `t()` is called while drawing or on an action, never when a module loads:
 * the language is read after that, and can change while the app runs. The
 * parse worker has its own copy of this module with nothing loaded, so it
 * says nothing to anyone.
 */
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type en from '../../languages/en.json';
import { getSetting, setSetting } from '../metadata/api';
import {
  parseLanguageFile,
  pickLanguage,
  translate,
  type Layer,
  type LanguageFile,
  type Params,
} from './core';

export const APP_LANGUAGE_KEY = 'ui_language';

/** Every text there is, by its key; a key English lacks does not compile. */
export type MessageKey = Exclude<keyof typeof en, '_name'>;

/** How long a launch waits for the setting and the user's files. */
const LOAD_WAIT_MS = 2000;

const ENGLISH = 'en';

function read(files: { code: string; text: string }[]): Map<string, LanguageFile> {
  const languages = new Map<string, LanguageFile>();
  for (const { code, text } of files) {
    const language = parseLanguageFile(code, text);
    if (language) languages.set(code, language);
    else console.warn(`language: ${code}.json is not a language file; left out`);
  }
  return languages;
}

const builtIn = read(
  Object.entries(
    import.meta.glob('../../languages/*.json', {
      eager: true,
      query: '?raw',
      import: 'default',
    }) as Record<string, string>
  ).map(([path, text]) => ({
    code: path.slice(path.lastIndexOf('/') + 1, -'.json'.length),
    text,
  }))
);

let user = new Map<string, LanguageFile>();
let choice = 'auto';
let current = ENGLISH;
let layers = layersFor(ENGLISH);
const listeners = new Set<() => void>();

function layersFor(code: string): Layer[] {
  const codes = code === ENGLISH ? [ENGLISH] : [code, ENGLISH];
  return codes.flatMap((locale) =>
    [user.get(locale), builtIn.get(locale)]
      .filter((file): file is LanguageFile => file !== undefined)
      .map((file) => ({ locale, texts: file.texts }))
  );
}

const systemTag = () => (typeof navigator === 'undefined' ? null : navigator.language || null);

/** The page's and the window's title: the name in the language shown. */
function nameTheWindow(): void {
  const name = appName();
  if (typeof document !== 'undefined') document.title = name;
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) => getCurrentWindow().setTitle(name))
    .catch((e) => console.debug('language: the window keeps its title', e));
}

function show(code: string): void {
  current = code;
  layers = layersFor(code);
  if (typeof document !== 'undefined') document.documentElement.lang = code;
  nameTheWindow();
  for (const listener of listeners) listener();
}

export function availableLanguages(): { code: string; name: string }[] {
  const codes = [...new Set([...builtIn.keys(), ...user.keys()])];
  return codes
    .map((code) => {
      // A user's file that only corrects some words need not name the language.
      const named = [user.get(code), builtIn.get(code)].find((f) => f && f.name !== code);
      return { code, name: named?.name ?? code };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const pick = () =>
  pickLanguage(
    choice,
    systemTag(),
    availableLanguages().map((l) => l.code)
  );

/**
 * The app's name in the language shown: the user's file for it, then the
 * built-in one, then English. A file without the name never shows its key.
 */
export function appName(): string {
  return translate(layers, 'app.name', {});
}

export function t(key: MessageKey, params?: Params): string {
  return translate(layers, key, { app: appName(), ...params });
}

/**
 * A text with elements in it — a link or a word set apart in the middle of a
 * sentence: the pieces in order, with each element where its `{name}` stands,
 * so a language can put it where its grammar wants it.
 */
export function tParts(key: MessageKey, params: Record<string, ReactNode>): ReactNode[] {
  const plain: Params = { app: appName() };
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === 'string' || typeof value === 'number') plain[name] = value;
  }
  return translate(layers, key, plain)
    .split(/(\{\w+\})/)
    .filter((piece) => piece !== '')
    .map((piece, i) => {
      const name = /^\{(\w+)\}$/.exec(piece)?.[1];
      return name && Object.prototype.hasOwnProperty.call(params, name)
        ? createElement(Fragment, { key: i }, params[name])
        : piece;
    });
}

/** `run` with `t()` answering in English: for logs and facts copied for others. */
export function inEnglish<T>(run: () => T): T {
  const before = { layers, current };
  layers = layersFor(ENGLISH);
  current = ENGLISH;
  try {
    return run();
  } finally {
    ({ layers, current } = before);
  }
}

export function appLanguage(): string {
  return current;
}

/** For dates and numbers: the system's own variant of the language, if it is that. */
export function appLocale(): string {
  const system = systemTag();
  return system && system.split('-')[0].toLowerCase() === current.split('-')[0].toLowerCase()
    ? system
    : current;
}

/** What is chosen: `auto`, or a language's code. */
export function languageChoice(): string {
  return choice;
}

/** `asked`, or `otherwise` when it fails or takes too long. */
async function within<T>(asked: () => Promise<T>, otherwise: T, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`language: no answer for ${what}`);
      resolve(otherwise);
    }, LOAD_WAIT_MS);
  });
  try {
    return await Promise.race([asked(), late]);
  } catch (e) {
    console.warn(`language: could not read ${what}`, e);
    return otherwise;
  } finally {
    clearTimeout(timer);
  }
}

/** Read the choice and the user's files, before the first draw. Never fails. */
export async function loadLanguage(): Promise<void> {
  const [stored, files] = await Promise.all([
    within(() => getSetting(APP_LANGUAGE_KEY), null, 'the setting'), // i18n-ignore: for the log
    within(
      () => invoke<{ code: string; text: string }[]>('user_languages'),
      [],
      'the user’s language files' // i18n-ignore: for the log
    ),
  ]);
  user = read(files ?? []);
  choice = stored || 'auto';
  show(pick());
}

/** Shown at once; a save that fails is the caller's to report. */
export async function setAppLanguage(next: string): Promise<void> {
  choice = next;
  show(pick());
  await setSetting(APP_LANGUAGE_KEY, next);
}

export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Redraws the component that calls it when the language changes. */
export function useAppLanguage(): string {
  return useSyncExternalStore(onLanguageChange, appLanguage);
}

export function showLanguageForTest(code: string): void {
  choice = code;
  show(code);
}
