import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSetting, setSetting } from '../metadata/api';
import { invoke } from '@tauri-apps/api/core';

vi.mock('../metadata/api', () => ({ getSetting: vi.fn(), setSetting: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const KEY = 'settings.language.appLanguage';

/** A fresh store, as at a launch. */
async function store() {
  vi.resetModules();
  return import('./index');
}

const setting = vi.mocked(getSetting);
const saved = vi.mocked(setSetting);
const command = vi.mocked(invoke);

beforeEach(() => {
  setting.mockReset().mockResolvedValue(null);
  saved.mockReset().mockResolvedValue(undefined);
  command.mockReset().mockResolvedValue([]);
  vi.stubGlobal('navigator', { language: 'en-US' });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the app’s name', () => {
  it('is Čumahleď in every language', async () => {
    const i18n = await store();
    expect(i18n.appName()).toBe('Čumahleď');
    i18n.showLanguageForTest('cs');
    expect(i18n.appName()).toBe('Čumahleď');
  });

  it('comes from a user’s file when it has one, and from the built-in one when it has not', async () => {
    setting.mockResolvedValue('cs');
    command.mockResolvedValue([{ code: 'cs', text: '{"app.name":"Test"}' }]);
    const named = await store();
    await named.loadLanguage();
    expect(named.appName()).toBe('Test');
    expect(named.t('settings.language.subsHint')).toContain('Test');

    command.mockResolvedValue([{ code: 'cs', text: `{"${KEY}":"Jazyk"}` }]);
    const unnamed = await store();
    await unnamed.loadLanguage();
    expect(unnamed.appName()).toBe('Čumahleď');
  });

  it('fills {app} into texts', async () => {
    const i18n = await store();
    expect(i18n.t('settings.language.subsHint')).toContain('Čumahleď remembers');
  });

  it('is put on the page and the window as the language changes', async () => {
    const page = { documentElement: { lang: '' }, title: '' };
    vi.stubGlobal('document', page);
    const i18n = await store();
    await i18n.setAppLanguage('cs');
    expect(page.title).toBe('Čumahleď');
  });
});

describe('the app’s language', () => {
  it('is English before anything is loaded', async () => {
    const i18n = await store();
    expect(i18n.appLanguage()).toBe('en');
    expect(i18n.t(KEY)).toBe('App language');
  });

  it('is the chosen one, and the page is marked with it', async () => {
    const root = { lang: '' };
    vi.stubGlobal('document', { documentElement: root });
    setting.mockResolvedValue('cs');
    const i18n = await store();
    await i18n.loadLanguage();
    expect(setting).toHaveBeenCalledWith('ui_language');
    expect(i18n.appLanguage()).toBe('cs');
    expect(i18n.languageChoice()).toBe('cs');
    expect(i18n.t(KEY)).toBe('Jazyk aplikace');
    expect(root.lang).toBe('cs');
  });

  it('follows the system when nothing is chosen', async () => {
    vi.stubGlobal('navigator', { language: 'cs-CZ' });
    const i18n = await store();
    await i18n.loadLanguage();
    expect(i18n.appLanguage()).toBe('cs');
    expect(i18n.languageChoice()).toBe('auto');
  });

  it('lets a user’s file replace single texts, with the app’s name filled in', async () => {
    setting.mockResolvedValue('cs');
    command.mockResolvedValue([{ code: 'cs', text: `{"${KEY}":"Řeč aplikace {app}"}` }]);
    const i18n = await store();
    await i18n.loadLanguage();
    expect(command).toHaveBeenCalledWith('user_languages');
    expect(i18n.t(KEY)).toBe('Řeč aplikace Čumahleď');
    expect(i18n.availableLanguages()).toContainEqual({ code: 'cs', name: 'Čeština' });
  });

  it('offers a user’s language and leaves a broken file out, saying so', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    command.mockResolvedValue([
      { code: 'de', text: '{"_name":"Deutsch"}' },
      { code: 'fr', text: '{' },
    ]);
    const i18n = await store();
    await i18n.loadLanguage();
    const codes = i18n.availableLanguages().map((l) => l.code);
    expect(codes).toEqual(expect.arrayContaining(['cs', 'de', 'en']));
    expect(codes).not.toContain('fr');
    expect(warned).toHaveBeenCalledWith(expect.stringContaining('fr.json'));
  });

  it('starts in English when nothing can be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setting.mockRejectedValue(new Error('locked'));
    command.mockRejectedValue(new Error('no command'));
    const i18n = await store();
    await i18n.loadLanguage();
    expect(i18n.appLanguage()).toBe('en');
  });

  it('does not wait forever for an answer', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setting.mockReturnValue(new Promise(() => {}));
    const i18n = await store();
    let done = false;
    void i18n.loadLanguage().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toBe(true);
    expect(i18n.appLanguage()).toBe('en');
  });

  it('changes at once and is saved', async () => {
    const i18n = await store();
    await i18n.loadLanguage();
    const heard = vi.fn();
    i18n.onLanguageChange(heard);
    await i18n.setAppLanguage('cs');
    expect(saved).toHaveBeenCalledWith('ui_language', 'cs');
    expect(heard).toHaveBeenCalled();
    expect(i18n.t(KEY)).toBe('Jazyk aplikace');
  });

  it('speaks English inside inEnglish, and its own language after, an error or not', async () => {
    const i18n = await store();
    i18n.showLanguageForTest('cs');
    expect(i18n.inEnglish(() => i18n.t(KEY))).toBe('App language');
    expect(i18n.t(KEY)).toBe('Jazyk aplikace');
    expect(() =>
      i18n.inEnglish(() => {
        throw new Error('x');
      })
    ).toThrow('x');
    expect(i18n.t(KEY)).toBe('Jazyk aplikace');
  });

  it('counts as English inside inEnglish for names and numbers too', async () => {
    const i18n = await store();
    i18n.showLanguageForTest('cs');
    expect(i18n.inEnglish(() => [i18n.appLanguage(), i18n.appLocale()])).toEqual(['en', 'en-US']);
    expect(i18n.appLanguage()).toBe('cs');
  });

  it('puts elements where the placeholders are', async () => {
    command.mockResolvedValue([{ code: 'en', text: `{"${KEY}":"Use {thing} in {app}"}` }]);
    const i18n = await store();
    await i18n.loadLanguage();
    const element = { type: 'b' } as unknown as import('react').ReactNode;
    const parts = i18n.tParts(KEY, { thing: element });
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe('Use ');
    expect((parts[1] as { props: { children: unknown } }).props.children).toBe(element);
    expect(parts[2]).toBe(' in Čumahleď');
  });

  it('keeps the system’s own variant of the language for formats', async () => {
    vi.stubGlobal('navigator', { language: 'en-GB' });
    const i18n = await store();
    await i18n.loadLanguage();
    expect(i18n.appLocale()).toBe('en-GB');
    await i18n.setAppLanguage('cs');
    expect(i18n.appLocale()).toBe('cs');
  });
});
