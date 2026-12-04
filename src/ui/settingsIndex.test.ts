import { afterEach, describe, expect, it } from 'vitest';
import type { Capabilities } from '../capabilities';
import { showLanguageForTest, t, type MessageKey } from '../i18n';
import { searchSettings, SETTINGS_INDEX } from './settingsIndex';
import { SECTIONS } from './settingsSections';

afterEach(() => showLanguageForTest('en'));

/** The names of what a search finds, as the results say them. */
const found = (query: string, can: Capabilities) =>
  searchSettings(query, can).map((m) => t(m.entry.label));

/** Whether the Settings code still writes this text, by its key. */
const written = (key: MessageKey) => code.includes(`'${key}'`);

/** The Settings code: the screen and the sections it draws from other files. */
const code = Object.values(
  import.meta.glob(['./*.tsx'], { query: '?raw', import: 'default', eager: true })
).join('\n');

const desktop = {
  engine: 'mpv',
  windowed: true,
  network_shares: false,
  offers_player: true,
  mini_player: true,
  display_switching: true,
  equipment_detection: true,
  audio_direct: true,
  system_output: false,
  runs_programs: true,
  opens_folders: true,
  folder_picker: true,
} as Capabilities;

describe('Settings search', () => {
  it('finds every entry on the screen it names', () => {
    // An entry whose words left the code can only land on its section's top.
    const missing = SETTINGS_INDEX.filter((e) => !written(e.find ?? e.label)).map(
      (e) => e.find ?? e.label
    );
    expect(missing, 'renamed in Settings? update settingsIndex.ts').toEqual([]);
    const sections = new Set(SECTIONS);
    for (const e of SETTINGS_INDEX) expect(sections.has(e.section), e.label).toBe(true);
  });

  it('finds a setting by the words its section shows for it', () => {
    // Typed as read off the screen: every entry, by its visible text.
    const all = { ...desktop, network_shares: true, system_output: true } as Capabilities;
    const lost = SETTINGS_INDEX.filter(
      (e) => !searchSettings(t(e.find ?? e.label), all).some((m) => m.entry === e)
    ).map((e) => e.find ?? e.label);
    expect(lost).toEqual([]);
  });

  it('puts a name before a description', () => {
    const names = found('subtitles', desktop);
    expect(names[0]).toBe('Subtitles');
    expect(names).toContain('Forced subtitles');
  });

  it('finds both release lists, in the library section', () => {
    for (const [query, label] of [['newly released', 'Newly released'], ['missing something', 'Missing something?']]) {
      const [first] = searchSettings(query, desktop);
      expect(t(first.entry.label)).toBe(label);
      expect(first.entry.section).toBe('library');
    }
  });

  it('needs every word, in any order, ignoring case and accents', () => {
    expect(found('REPORT send', desktop)).toEqual(['Send a report']);
    expect(found('séND rePORT', desktop)).toEqual(['Send a report']);
    expect(searchSettings('nothing like this', desktop)).toEqual([]);
    expect(searchSettings('   ', desktop)).toEqual([]);
  });

  it('says which choice matched', () => {
    const [first] = searchSettings('skip them', desktop);
    expect(t(first.entry.label)).toBe('Intros and credits');
    expect(first.value).toBe('Skip them');
    expect(first.sectionName).toBe('Skipping intros');
  });

  it('finds the version by "version" and "about" (GitHub #27)', () => {
    expect(found('version', desktop)[0]).toBe('Version');
    expect(found('about', desktop)).toContain('Version');
  });

  it('leaves out what this system does not have', () => {
    const android = { ...desktop, runs_programs: false, display_switching: false } as Capabilities;
    expect(found('ffmpeg', desktop)).toContain('Where ffmpeg is');
    expect(searchSettings('ffmpeg', android)).toEqual([]);
    expect(found('refresh rate', android)).not.toContain('Match the refresh rate');
  });

  it('finds the mini-player by name and by "picture in picture", only where the system has it', () => {
    expect(found('mini-player', desktop)).toContain('Mini-player');
    expect(found('picture in picture', desktop)).toContain('Mini-player');
    expect(found('minimise', desktop)).toContain('Mini-player');
    const linux = { ...desktop, mini_player: false } as Capabilities;
    expect(found('mini-player', linux)).not.toContain('Mini-player');
  });

  it('finds the app’s language by the languages’ own names', () => {
    expect(found('čeština', desktop)).toContain('App language');
    showLanguageForTest('cs');
    expect(found('english', desktop)).toContain('Jazyk aplikace');
  });

  it('searches in the app’s language, without its accents', () => {
    showLanguageForTest('cs');
    expect(found('slozky', desktop)[0]).toBe('Složky');
    const [first] = searchSettings('preskakovat', desktop);
    expect(first.sectionName).toBe('Přeskakování úvodů');
    expect(first.value).toBe('Přeskakovat');
  });
});
