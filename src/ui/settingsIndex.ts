/**
 * What Settings' search box looks through (PLAN.md phase 1, "Search box in
 * Settings"): every setting by its name, the words that say what it does, and
 * the choices it offers, with the section it is in.
 *
 * Written out rather than read from the screen, because only the open
 * section is drawn: the others are not there to read. The cost is drift, so
 * `settingsIndex.test.ts` checks that every `find` text is still written in
 * the Settings code, and the e2e flows jump to a few of them for real.
 *
 * `find` is the text the jump looks for on the open section — a row's label,
 * a heading, a field's name, or a logo's name — when it is not `label`
 * itself. `when` leaves out what this system does not have (capabilities.ts),
 * so a search never offers a setting the section will not show.
 */
import type { Capabilities } from '../capabilities';
import { fold } from './search';
import { sectionName as nameOfSection, type SectionId } from './settingsSections';
import { t, type MessageKey } from '../i18n';

export interface SettingEntry {
  section: SectionId;
  /** As the result says it. Words are kept by key and read in the app's language. */
  label: MessageKey;
  /** The text on the section to land on, when not `label`. */
  find?: MessageKey;
  /** Other words someone might search for it by. */
  about?: MessageKey;
  /** Its choices, as their buttons say them. */
  values?: MessageKey[];
  when?: (can: Capabilities) => boolean;
}

const programs = (can: Capabilities) => can.runs_programs;

export const SETTINGS_INDEX: SettingEntry[] = [
  // Library
  {
    section: 'library',
    label: 'settings.library.folders',
    about: 'settings.search.library.folders',
  },
  {
    section: 'library',
    label: 'settings.library.logins',
    about: 'settings.search.library.logins',
    when: (can) => can.network_shares,
  },
  {
    section: 'library',
    label: 'settings.library.attention',
    about: 'settings.search.library.attention',
  },
  { section: 'library', label: 'settings.library.setupAgain', find: 'settings.library.setup', about: 'settings.search.library.setupAgain' },

  // Playback
  {
    section: 'playback',
    label: 'settings.playback.where',
    about: 'settings.search.playback.where',
    values: ['settings.value.atDesk', 'settings.value.onTv'],
    when: (can) => can.windowed,
  },
  {
    section: 'playback',
    label: 'settings.playback.look',
    about: 'settings.search.playback.look',
    values: ['settings.value.auto', 'settings.value.full', 'settings.value.light'],
  },
  {
    section: 'playback',
    label: 'settings.playback.contrast',
    about: 'settings.search.playback.contrast',
    values: ['settings.value.off', 'settings.value.on'],
  },
  {
    section: 'playback',
    label: 'settings.playback.themeMusic',
    about: 'settings.search.playback.themeMusic',
    values: ['settings.value.off', 'settings.value.on'],
  },
  {
    section: 'playback',
    label: 'settings.playback.stillWatching',
    about: 'settings.search.playback.stillWatching',
    values: ['settings.value.off', 'settings.value.on'],
  },
  {
    section: 'playback',
    label: 'settings.playback.miniPlayer',
    about: 'settings.search.playback.miniPlayer',
    values: ['settings.value.off', 'settings.value.on'],
    when: (can) => can.mini_player,
  },
  {
    section: 'playback',
    label: 'settings.playback.frameTiming',
    about: 'settings.search.playback.frameTiming',
    values: ['settings.value.matchSound', 'settings.value.matchScreen'],
    when: (can) => can.engine !== 'media3',
  },
  {
    section: 'playback',
    label: 'settings.playback.openingVideos',
    about: 'settings.search.playback.openingVideos',
    when: (can) => can.offers_player,
  },

  // Picture & sound
  {
    section: 'picture',
    label: 'settings.picture.refreshRate',
    about: 'settings.search.picture.refreshRate',
    when: (can) => can.display_switching,
  },
  {
    section: 'picture',
    label: 'settings.picture.resolution',
    about: 'settings.search.picture.resolution',
    when: (can) => can.display_switching,
  },
  {
    section: 'picture',
    label: 'settings.picture.hdr',
    about: 'settings.search.picture.hdr',
    when: (can) => can.display_switching,
  },
  {
    section: 'picture',
    label: 'settings.picture.passthrough',
    about: 'settings.search.picture.passthrough',
    when: (can) => can.equipment_detection && can.audio_direct,
  },
  {
    section: 'picture',
    label: 'settings.picture.soundDevice',
    about: 'settings.search.picture.soundDevice',
    when: (can) => can.equipment_detection && can.audio_direct,
  },
  {
    section: 'picture',
    label: 'settings.picture.soundDelay',
    about: 'settings.search.picture.soundDelay',
    when: (can) => can.equipment_detection && can.audio_direct,
  },
  {
    section: 'picture',
    label: 'settings.picture.levelling',
    about: 'settings.search.picture.levelling',
    when: (can) => can.equipment_detection && can.audio_direct,
  },
  {
    section: 'picture',
    label: 'settings.picture.dialogue',
    about: 'settings.search.picture.dialogue',
    when: (can) => can.equipment_detection && can.audio_direct,
  },
  {
    section: 'picture',
    label: 'settings.picture.matchScreen',
    about: 'settings.search.picture.matchScreen',
    when: (can) => can.system_output,
  },
  {
    section: 'picture',
    label: 'settings.picture.equipment',
    about:
      'settings.search.picture.equipment',
    when: (can) => can.equipment_detection,
  },

  // Language & subtitles
  {
    section: 'subtitles',
    label: 'settings.language.appLanguage',
    about: 'settings.search.language.appLanguage',
    values: ['settings.language.automatic'],
  },
  {
    section: 'subtitles',
    label: 'settings.language.audio',
    about: 'settings.search.language.audio',
  },
  { section: 'subtitles', label: 'settings.language.subtitles', about: 'settings.search.language.subtitles' },
  {
    section: 'subtitles',
    label: 'settings.language.details',
    about: 'settings.search.language.details',
  },
  {
    section: 'subtitles',
    label: 'settings.language.forced',
    about: 'settings.search.language.forced',
    values: ['settings.value.showThem', 'settings.value.off'],
  },
  {
    section: 'subtitles',
    label: 'settings.language.description',
    about: 'settings.search.language.description',
    values: ['settings.value.off', 'settings.value.whenFileHas'],
  },
  {
    section: 'subtitles',
    label: 'settings.language.hearingImpaired',
    about: 'settings.search.language.hearingImpaired',
    values: ['settings.value.plainFirst', 'settings.value.theseFirst'],
  },
  {
    section: 'subtitles',
    label: 'settings.language.size',
    about: 'settings.search.language.size',
    values: ['settings.value.small', 'settings.value.normal', 'settings.value.large', 'settings.value.larger'],
    when: (can) => can.engine !== 'media3',
  },
  {
    section: 'subtitles',
    label: 'settings.language.box',
    about: 'settings.search.language.box',
    values: ['settings.value.off', 'settings.value.on'],
  },
  {
    section: 'subtitles',
    label: 'settings.language.findForced',
    find: 'settings.language.findForcedRow',
    about: 'settings.search.language.findForced',
  },
  {
    section: 'subtitles',
    label: 'settings.language.openSubtitles',
    about: 'settings.search.language.openSubtitles',
  },

  // Skipping intros
  {
    section: 'intros',
    label: 'settings.intros.introsCredits',
    about: 'settings.search.intros.introsCredits',
    values: ['settings.value.skipButton', 'settings.value.skipThem'],
  },
  {
    section: 'intros',
    label: 'settings.intros.offerNext',
    about: 'settings.search.intros.offerNext',
    values: ['settings.value.atEnd'],
  },
  {
    section: 'intros',
    label: 'settings.intros.detect',
    about: 'settings.search.intros.detect',
    values: ['settings.value.afterScan', 'settings.value.onlyDetect'],
    when: programs,
  },
  {
    section: 'intros',
    label: 'settings.intros.ffmpeg',
    about: 'settings.search.intros.ffmpeg',
    when: programs,
  },
  {
    section: 'intros',
    label: 'settings.intros.theIntroDb',
    about: 'settings.search.intros.theIntroDb',
    values: ['settings.value.on', 'settings.value.off'],
  },
  {
    section: 'intros',
    label: 'settings.intros.introDb',
    about: 'settings.search.intros.introDb',
    values: ['settings.value.on', 'settings.value.off'],
  },
  {
    section: 'intros',
    label: 'settings.intros.skiptro',
    find: 'settings.intros.optionalProgram',
    about: 'settings.search.intros.skiptro',
    when: programs,
  },
  {
    section: 'intros',
    label: 'settings.intros.detectNow',
    about: 'settings.search.intros.detectNow',
    when: programs,
  },

  // Keep track of what I watch
  {
    section: 'tracking',
    label: 'settings.tracking.simkl',
    about: 'settings.search.tracking.simkl',
  },
  {
    section: 'tracking',
    label: 'settings.tracking.trakt',
    about: 'settings.search.tracking.trakt',
  },
  {
    section: 'tracking',
    label: 'settings.tracking.resume',
    about: 'settings.search.tracking.resume',
  },
  {
    section: 'tracking',
    label: 'settings.tracking.import',
    about: 'settings.search.tracking.import',
  },

  // Posters & ratings
  {
    section: 'ratings',
    label: 'settings.ratings.tmdbKey',
    find: 'settings.ratings.heading',
    about: 'settings.search.ratings.tmdbKey',
  },
  {
    section: 'ratings',
    label: 'settings.ratings.omdbKey',
    about: 'settings.search.ratings.omdbKey',
  },
  { section: 'ratings', label: 'settings.ratings.imdb', find: 'settings.ratings.heading', about: 'settings.search.ratings.imdb' },

  // Privacy
  {
    section: 'privacy',
    label: 'settings.privacy.keep',
    about:
      'settings.search.privacy.keep',
    values: ['settings.value.on', 'settings.value.off'],
  },
  {
    section: 'privacy',
    label: 'settings.privacy.remove',
    find: 'settings.privacy.keep',
    about: 'settings.search.privacy.remove',
  },
  {
    section: 'privacy',
    label: 'settings.privacy.proxyRow',
    find: 'settings.privacy.proxy',
    about: 'settings.search.privacy.proxyRow',
    values: ['settings.value.on', 'settings.value.off'],
  },
  {
    section: 'privacy',
    label: 'settings.privacy.whatLeaves',
    about: 'settings.search.privacy.whatLeaves',
  },

  // Advanced
  {
    section: 'advanced',
    label: 'settings.advanced.version',
    find: 'settings.advanced.updates',
    about: 'settings.search.advanced.version',
  },
  {
    section: 'advanced',
    label: 'settings.advanced.updates',
    about: 'settings.search.advanced.updates',
    values: ['settings.value.on', 'settings.value.off'],
  },
  {
    section: 'advanced',
    label: 'settings.advanced.clearArtwork',
    find: 'settings.advanced.storage',
    about: 'settings.search.advanced.clearArtwork',
  },
  {
    section: 'advanced',
    label: 'settings.advanced.sharing',
    about: 'settings.search.advanced.sharing',
  },
  {
    section: 'advanced',
    label: 'settings.advanced.stepsDown',
    about: 'settings.search.advanced.stepsDown',
    when: (can) => can.engine === 'mpv',
  },
  {
    section: 'advanced',
    label: 'settings.advanced.move',
    about: 'settings.search.advanced.move',
    when: (can) => can.folder_picker,
  },
  {
    section: 'advanced',
    label: 'settings.advanced.backups',
    about: 'settings.search.advanced.backups',
  },
  {
    section: 'advanced',
    label: 'settings.advanced.report',
    find: 'settings.advanced.developer',
    about: 'settings.search.advanced.report',
    when: (can) => can.opens_folders,
  },
  {
    section: 'advanced',
    label: 'settings.advanced.developer',
    about: 'settings.search.advanced.developer',
  },
];

/** Lower case, accents, width and kana off (search.ts `fold`), so "æ" still matches and "Tomatoes" finds "tomatoes". */
const plain = fold;

export interface SettingMatch {
  entry: SettingEntry;
  /** The section's name, as the list says it. */
  sectionName: string;
  /** The choice the query named, when it was a choice rather than the setting. */
  value?: string;
}

/**
 * The settings `query` names, best first: every word of it has to be found
 * somewhere in the entry; a name that holds them all comes before a
 * description or a choice that does.
 */
export function searchSettings(query: string, can: Capabilities | null): SettingMatch[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const has = (text: string) => words.every((w) => plain(text).includes(w));

  const scored: { match: SettingMatch; score: number; order: number }[] = [];
  SETTINGS_INDEX.forEach((entry, order) => {
    if (can && entry.when && !entry.when(can)) return;
    const sectionName = nameOfSection(entry.section);
    const values = (entry.values ?? []).map((key) => t(key));
    const value = values.find(has);
    // What the section says on screen counts as the name too (S3: "find
    // them online", read off the screen, found nothing).
    const names = (entry.find ? [entry.label, entry.find] : [entry.label]).map((key) => t(key));
    const about = entry.about ? t(entry.about) : '';
    const everything = [...names, about, sectionName, ...values].join(' ');
    let score: number;
    if (names.some((n) => plain(n).startsWith(plain(query).trim()))) score = 4;
    else if (names.some(has)) score = 3;
    else if (value) score = 2;
    else if (has(everything)) score = 1;
    else return;
    scored.push({ match: { entry, sectionName, value: score === 2 ? value : undefined }, score, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.match);
}
