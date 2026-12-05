/**
 * Settings — the user-facing half of what used to be the Library dev tab.
 *
 * The split is by audience, not by subject. Anything someone who just wants to
 * watch something might need is here: where the files are, whether the library
 * is current, the provider keys, the two playback switches, and the review
 * queue for matches that were refused. The stage-by-stage controls and the raw
 * file table are still available, one click away under Developer tools, because
 * re-parsing without re-scanning genuinely matters when iterating on rules
 * against a NAS — but they are no longer the front door.
 *
 * Every control here is a `FocusButton` or `FocusInput`. This screen has to be
 * operable from the sofa: it is where TV mode itself is turned on, and a
 * settings screen you can only reach with a mouse is the one screen guaranteed
 * to be needed when no mouse is present.
 */
import { userError } from './errors';
import { scanTrouble, unreachableFolders } from './scanTrouble';
import { scanStageWords, scanWords } from '../library/scanWords';
import LanguageSection from './LanguageSection';
import AppLanguageRow from './AppLanguageRow';
import { appName, t, tParts } from '../i18n';
import DetailsLanguageRow from './DetailsLanguageRow';
import ChoiceRow, { LandLeftmost } from './ChoiceRow';
import { getVersion } from '@tauri-apps/api/app';
import { availableUpdate, UPDATE_CHECK_KEY, type Release } from './updates';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import {
  chooseFolder,
  forgetShareLogin,
  shareLogins,
  type ShareLogin,
} from '../library/folders';
import { openLink } from './links';
import DuplicatesSection from './DuplicatesSection';
import FolderTree from './FolderTree';
import { newTreeView, toggled, treeKey, treeToggleKey, type TreeView } from './folderTreeView';
import FocusButton from './FocusButton';
import UpdateNotice from './UpdateNotice';
import FfmpegLacks from './FfmpegLacks';
import { FFMPEG_DOWNLOAD_URL, ffmpegFoundWords } from './ffmpegNotice';
import { formatBytes } from './format';
import FocusInput from './FocusInput';
import ProxySection from './ProxySection';
import BackupSection from './BackupSection';
import MoveSection from './MoveSection';
import SeekPreviewSection from './SeekPreviewSection';
import StepDownSection from './StepDownSection';
import VideoPlayerSection from './VideoPlayerSection';
import {
  AccessibleTrackRows,
  ForcedSubtitleRows,
  SubtitleStyleRows,
} from './SubtitlesSettings';
import ConfirmButton from './ConfirmButton';
import MergeOffer, { type MergeOfferState } from './MergeOffer';
import MovedOffer, { type MovedOfferState } from './MovedOffer';
import EquipmentSection from './EquipmentSection';
import WhatLeavesSection from './WhatLeavesSection';
import KeepOnDeviceSection from './KeepOnDeviceSection';
import { useOffline } from '../net/offline';
import { makeReport as packReport, openReportForm, reportWords, reportSaved, showReport } from './report';
import SoundSection from './SoundSection';
import ScreenSection from './ScreenSection';
import { capabilitiesNow, useCapabilities, type Capabilities } from '../capabilities';
import { focusTo } from './focus';
import { lastPart } from '../library/videos';
import { useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { pageToTop } from './focusScroll';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { setTvMode, useTvMode } from './tv';
import { setLook, useLook, type LookSetting } from './lightLook';
import { highContrast, setContrast } from './contrast';
import {
  addLibraryRoot,
  mergeLibraryRoots,
  rootsToMerge,
  analysisBacklog,
  AUTO_ANALYSE_KEY,
  detectIntros,
  stopDetection,
  ffmpegStatus,
  checkLibraryRootMove,
  listLibraryRoots,
  moveLibraryRoot,
  removeLibraryRoot,
  setLibraryRootKind,
  DEFAULT_SKIPTRO_EXPORT_ARGS,
  DEFAULT_SKIPTRO_SCAN_ARGS,
  FFMPEG_PATH_KEY,
  INTRODB_APP_ENABLED_KEY,
  INTRODB_ENABLED_KEY,
  lookupOn,
  SKIPTRO_DB_PATH_KEY,
  SKIPTRO_EXPORT_ARGS_KEY,
  SKIPTRO_PATH_KEY,
  SKIPTRO_SCAN_ARGS_KEY,
  type DetectProgress,
  type FfmpegStatus,
  type LibraryKind,
  type LibraryRoot,
  resetReviewParse,
} from '../library/api';
import {
  getLastScanSummary,
  runScanPipeline,
  useScanStatus,
  type ScanSummary,
} from '../library/pipeline';
import {
  artworkStats,
  cacheArtwork,
  clearArtworkCache,
  openLogFolder,
  shareLog,
  getSetting,
  setSetting,
  type ArtworkStats,
} from '../metadata/api';
import { BUILTIN_TMDB_KEY, builtinKeyRejected } from '../metadata/builtinKey';
import { refreshReviewCount, useReviewCount } from '../metadata/reviewCount';
import { countNeedsReview } from '../metadata/api';
import {
  CREDITS_TAIL_CHOICES,
  CREDITS_TAIL_KEY,
  DEFAULT_CREDITS_TAIL_SECS,
} from '../player/skip';
import { VIDEO_SYNC_KEY } from '../player/mpvOptions';
import { STILL_WATCHING_KEY } from '../player/stillWatching';
import { MINI_PLAYER_KEY } from '../player/useMiniPlayer';
import { THEME_MUSIC_KEY } from './themeMusic';
import { buildNfoExports, writeNfo } from '../metadata/nfo';
import { detectLines } from '../library/detectReport';
import FixMatch, { REVIEW_LIST_KEY } from '../library/FixMatch';
import type { IdentifyRequest } from '../library/FixMatch';
import {
  duplicatesToReopen,
  keepTreeOpen,
  releasesToReopen,
  reviewToReopen,
  treeReopened,
  treeToReopen,
} from '../library/reopenReview';
import ReleasesSection from './ReleasesSection';
import { releaseListKey } from './releaseWords';
import type { ReleaseEntry } from '../metadata/releases';
import type { MediaFile } from '../library/api';
import SystemOutputSection from './SystemOutputSection';
import { SECTIONS, sectionName, type SectionId } from './settingsSections';
import type { SettingEntry } from './settingsIndex';
import { SearchBox, SearchResults } from './SettingsSearch';
import { useLandOn } from './settingsLanding';
import { translateCore } from '../i18n/coreText';

// The developer tools are mouse-only and opened by choice; their code is
// fetched when they are.
const LibraryView = lazy(() => import('../library/LibraryView'));

const SETTINGS_FOCUS_KEY = 'settings-root';

/** Where TMDB hands out a free key. Linked rather than described. */
const TMDB_KEY_URL = 'https://www.themoviedb.org/settings/api';

/**
 * Skiptro's releases. The UI named this program in three places and never once
 * said what it was or where to get it, which is a fair description of how the
 * whole settings screen used to read.
 */
const SKIPTRO_URL = 'https://github.com/MikeSiLVO/skiptro-releases';

/**
 * How long the Skiptro command fields wait after the last keystroke before
 * saving themselves. Long enough not to write on every character, short enough
 * that reaching for Detect immediately afterwards is still safe — and Detect
 * flushes them first anyway, so this bound is a courtesy rather than a race.
 */
const SKIPTRO_SAVE_DEBOUNCE_MS = 600;

/** "12 films got pictures from TMDB", for titles a fallback had matched. */
function movedLine(moved: { films: number; shows: number } | undefined): string | null {
  if (!moved || moved.films + moved.shows === 0) return null;
  const parts = [
    moved.films ? t('settings.moved.films', { n: moved.films }) : null,
    moved.shows ? t('settings.moved.shows', { n: moved.shows }) : null,
  ].filter((p): p is string => p !== null);
  const what = parts.reduce((first, second) => t('common.and', { first, second }));
  return t('settings.moved.line', { what });
}

/** A library folder's Remove, asked twice. */
function RemoveRoot({
  root,
  onRemoved,
  onError,
}: {
  root: LibraryRoot;
  onRemoved: () => Promise<void> | void;
  onError: (message: string) => void;
}) {
  return (
    <ConfirmButton
      className="settings-remove"
      confirmLabel={t('settings.folders.removeIt')}
      onConfirm={() =>
        void removeLibraryRoot(root.id)
          .then(onRemoved)
          .catch((e) => onError(userError(e)))
      }
    >
      {t('common.remove')}
    </ConfirmButton>
  );
}

/**
 * A Movies folder becomes TV, or TV Movies (GitHub #26). No confirmation:
 * pressing it again changes it back, and nothing a person decided is lost.
 */
function ChangeKind({ root, onChange }: { root: LibraryRoot; onChange: (kind: 'movies' | 'tv') => void }) {
  const to = root.kind === 'tv' ? 'movies' : 'tv';
  return (
    <FocusButton className="settings-root-kind" onSelect={() => onChange(to)}>
      {to === 'tv' ? t('settings.folders.makeTv') : t('settings.folders.makeMovies')}
    </FocusButton>
  );
}

function summaryLine(s: ScanSummary): string {
  const parts = [
    t('settings.summary.newFiles', { n: s.filesAdded }),
    t('settings.summary.matched', { n: s.matched }),
    t('settings.summary.unmatched', { n: s.unmatched }),
  ];
  if (s.filesFollowed) parts.push(t('settings.summary.followed', { n: s.filesFollowed }));
  if (s.artworkStored) parts.push(t('settings.summary.artwork', { n: s.artworkStored }));
  if (s.detailsFilled) parts.push(t('settings.summary.enriched', { n: s.detailsFilled }));
  const moved = movedLine(s.movedToTmdb);
  if (moved) parts.push(moved);
  // The scan collected these all along and nothing ever rendered them, so an
  // unreachable share reported a perfectly cheerful "0 new files".
  if (s.errors.length) parts.push(t('settings.summary.problems', { n: s.errors.length }));
  return parts.join(' · ');
}

/**
 * The non-fatal problems from a scan, as one line.
 *
 * Capped, because one unreachable root fails once per file it should have had
 * and a thousand identical lines say nothing the first three did not.
 */
/** Picture & sound, on a system that cannot do all of it yet: what is missing. */
function notYet(can: Capabilities): string {
  const { system } = can;
  if (!can.equipment_detection) {
    return t(can.display_switching ? 'settings.notYet.nothing' : 'settings.notYet.nothingScreen', {
      system,
    });
  }
  if (!can.audio_direct && !can.display_switching) return t('settings.notYet.both', { system });
  return t(can.audio_direct ? 'settings.notYet.screen' : 'settings.notYet.sound', { system });
}

/** The scan's problems in the words Home uses (scanTrouble.ts); raw ones are in app.log. */
function problemLine(errors: string[]): string {
  const trouble = scanTrouble(errors);
  if (!trouble) return '';
  return trouble.note ? `${trouble.text}. ${trouble.note}` : trouble.text;
}

const TMDB_KEY_INPUT_KEY = 'settings-tmdb-key';
const FFMPEG_INPUT_KEY = 'settings-ffmpeg';

/** Where Home can open Settings: from its notices, and from the headings of its release rows. */
export type SettingsTarget =
  | 'review'
  | 'tmdb-key'
  | 'ffmpeg'
  | 'picture'
  | 'folders'
  | 'releases-fresh'
  | 'releases-missing';

/** Add movies folder, where Home's "Add another folder" lands. */
const ADD_MOVIES_KEY = 'settings:add-movies';

/** The name row that follows picking a Videos folder. */
const VIDEOS_NAME_KEY = 'settings:videos-name';

/** Coming back to Settings opens the section you were last in. */
let lastSection: SectionId = 'library';

export default function Settings({
  openSection,
  onRunSetup,
  onPlayFile,
  onOpenRelease,
}: {
  openSection?: SettingsTarget;
  /** A row of the release lists: the title's page. */
  onOpenRelease: (entry: ReleaseEntry) => void;
  /** Needs attention and "Here more than once" play a file, to see what it is. */
  onPlayFile: (file: Pick<MediaFile, 'path' | 'file_name'>) => void;
  /** Back to Home, with the setup pages up (SetupPages.tsx). */
  onRunSetup: () => void;
}) {
  const { ref, focusKey } = useNavGroup(
    { kind: 'column', remember: true },
    { focusKey: SETTINGS_FOCUS_KEY }
  );

  // Back from a Play in one of the Library section's file lists, or from a
  // title's page opened from one of its release lists.
  const [returning] = useState(
    () =>
      reviewToReopen() !== null ||
      duplicatesToReopen() !== null ||
      releasesToReopen() !== null ||
      treeToReopen() !== null
  );
  /** The folders' trees: what is open in them, and what they had read. */
  const [keptTree] = useState(treeToReopen);
  useEffect(treeReopened, []);
  const [tree, setTree] = useState<TreeView>(() => keptTree?.view ?? newTreeView());
  const [section, setSection] = useState<SectionId>(
    returning
      ? 'library'
      : openSection === 'ffmpeg'
      ? 'intros'
      : openSection === 'picture'
        ? 'picture'
        : openSection === 'tmdb-key'
          ? 'ratings'
          : openSection
            ? 'library'
            : lastSection
  );
  // Another section opened starts at its top. Only then: Left to the list
  // and back leaves the open section where it was read to (owner,
  // 2026-11-01), and leaving Settings and coming back starts afresh anyway.
  const opened = useRef(section);
  useLayoutEffect(() => {
    if (opened.current === section) return;
    opened.current = section;
    const content = ref.current?.querySelector<HTMLElement>('.settings-content');
    if (content) pageToTop(content);
  }, [section, ref]);
  /** What is typed in the search box; while there is, its matches show instead of a section. */
  const [query, setQuery] = useState('');
  /** OK on the empty box in the TV layout: the letters, before anything is typed. */
  const [searchOpen, setSearchOpen] = useState(false);
  const chooseSection = useCallback((id: SectionId) => {
    lastSection = id;
    setSection(id);
    setQuery('');
    setSearchOpen(false);
  }, []);
  /** A match chosen: its section, then the ring on it once it is drawn. */
  const [landing, setLanding] = useState<{ entry: SettingEntry } | null>(null);
  const landed = useCallback(() => setLanding(null), []);
  useLandOn(landing, landed);
  const pick = useCallback(
    (entry: SettingEntry) => {
      chooseSection(entry.section);
      setLanding({ entry });
    },
    [chooseSection]
  );
  /** From the Privacy page to the setting that stops a service: into its section. */
  // A new object each time, so going to the same section twice moves focus twice.
  const [goneTo, setGoneTo] = useState<{ id: SectionId } | null>(null);
  const goToSection = useCallback(
    (id: SectionId) => {
      chooseSection(id);
      setGoneTo({ id });
    },
    [chooseSection]
  );
  useLayoutEffect(() => {
    if (!goneTo) return;
    // A section whose controls are still loading (Accounts asks each service
    // first) has nothing to land on yet: its entry in the list, then.
    const ready = document.querySelector('.settings-content button, .settings-content input');
    focusTo(ready ? 'settings-content' : `settings-nav:${goneTo.id}`);
  }, [goneTo]);

  // In a window too low for the whole list the list scrolls itself (the page
  // cannot move a sticky list); keep the chosen entry in view whichever way it
  // was chosen (a no-op wherever it already is). A10-07.
  useEffect(() => {
    // Scrolls the list itself and then the page (until the list sticks).
    const frame = requestAnimationFrame(() =>
      document.querySelector('.settings-nav button.active')?.scrollIntoView({ block: 'nearest' })
    );
    return () => cancelAnimationFrame(frame);
  }, [section]);

  // Land on the open section in the list — or, from Home's notice, straight
  // on the review queue.
  // Back to a list left: the ring returns to the button pressed by itself.
  useLanding(
    // Not while a search match is being landed on: the list would take the
    // ring first, and a press in between would act on the list.
    // Opened from the top bar the ring stays on its tab, and Down goes in; a
    // page opened to a named place takes it there.
    landing !== null || returning || !openSection
      ? null
      : openSection === 'review'
      ? REVIEW_LIST_KEY
      : openSection === 'tmdb-key'
        ? TMDB_KEY_INPUT_KEY
        : openSection === 'ffmpeg'
          ? FFMPEG_INPUT_KEY
          : openSection === 'folders'
            ? ADD_MOVIES_KEY
            : openSection === 'releases-fresh'
              ? releaseListKey('fresh')
              : openSection === 'releases-missing'
                ? releaseListKey('missing')
            : `settings-nav:${section}`
  );

  const [roots, setRoots] = useState<LibraryRoot[]>(() => keptTree?.roots ?? []);
  // Sign-ins kept for network shares Skrin opens itself (Android).
  const [logins, setLogins] = useState<ShareLogin[]>([]);
  const needsReview = useReviewCount();
  const [art, setArt] = useState<ArtworkStats | null>(null);
  const [tmdbKey, setTmdbKey] = useState('');
  /** TMDB has refused Skrin's own key, so one of the user's own is needed. */
  const [builtinRejected, setBuiltinRejected] = useState(false);
  const [autoSkip, setAutoSkip] = useState(false);
  const [creditsTail, setCreditsTail] = useState(DEFAULT_CREDITS_TAIL_SECS);
  const [displaySync, setDisplaySync] = useState(false);
  const [stillWatching, setStillWatching] = useState(true);
  const [miniPlayer, setMiniPlayer] = useState(true);
  const [themeMusic, setThemeMusic] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [developerOpen, setDeveloperOpen] = useState(false);
  /** Needs attention's list: shown when Settings opens on it, or on the way back from a Play. */
  const [reviewOpen, setReviewOpen] = useState(
    () => openSection === 'review' || reviewToReopen() !== null
  );
  const [writingNfo, setWritingNfo] = useState(false);
  /** How the last Send a report went, said under its button. */
  const [report, setReport] = useState<{ text: string; failed: boolean; path?: string } | null>(
    null
  );
  const makeReport = useCallback(async () => {
    try {
      const made = await packReport();
      setReport({ text: reportSaved(made), failed: false, path: made.path });
    } catch (e) {
      setReport({
        text: t('settings.report.failed', { error: userError(e) }),
        failed: true,
      });
    }
  }, []);

  // Intro detection. `detecting` holds the root currently being worked on, so
  // one root's button can show progress while the others simply disable.
  const [skiptroPath, setSkiptroPath] = useState('');
  const [skiptroDbPath, setSkiptroDbPath] = useState('');
  const [ffmpegPath, setFfmpegPath] = useState('');
  const [scanArgs, setScanArgs] = useState(DEFAULT_SKIPTRO_SCAN_ARGS);
  const [exportArgs, setExportArgs] = useState(DEFAULT_SKIPTRO_EXPORT_ARGS);
  const [detecting, setDetecting] = useState<string | null>(null);
  /**
   * Episodes per TV root with no analysis yet, keyed by root id.
   *
   * Shown beside Detect because the failure it prevents is invisible: a season
   * added later falls back to the last-resort credits guess, and the only clue
   * is an Up next card arriving late.
   */
  const [backlog, setBacklog] = useState<Record<number, number>>({});
  const [detectLine, setDetectLine] = useState('');
  /**
   * How the last Detect ended for each folder, shown in that folder's own
   * line. It used to go to the banner under the page title, a screen and a
   * half above the button: the trap GOTCHAS describes, where a working button
   * reads as a dead one.
   */
  const [detectOutcomes, setDetectOutcomes] = useState<
    Record<string, { text: string; failed: boolean }>
  >({});
  /** Set by Stop, so the folders after the current one are not started. */
  const detectStopped = useRef(false);
  /**
   * Whether the Skiptro fields have finished loading from the database.
   *
   * They save themselves as they are edited (see below), and without this the
   * first render would write the hard-coded defaults back over the stored
   * values before the read that loads them had returned.
   */
  const [skiptroLoaded, setSkiptroLoaded] = useState(false);
  /** Whether the configured ffmpeg runs. Null until the first check answers. */
  const [ffmpeg, setFfmpeg] = useState<FfmpegStatus | null>(null);
  /** The same guard for the provider keys, which now save themselves too. */
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [keysSaved, setKeysSaved] = useState(false);
  // Unset means on. Only an explicit 'off' stops the lookups.
  const [introDb, setIntroDb] = useState(false);
  const [introDbApp, setIntroDbApp] = useState(false);
  // Likewise: the built-in analysis runs after a scan unless it is switched off.
  const [autoAnalyse, setAutoAnalyse] = useState(true);

  const tvMode = useTvMode();
  // The letters are the TV layout's: leaving it with the box empty leaves the search.
  const shown: SectionId | 'search' =
    query.trim() || (searchOpen && tvMode) ? 'search' : section;
  const openSearch = useCallback(() => {
    if (!tvMode) return;
    setSearchOpen(true);
  }, [tvMode]);
  // Onto the letters as they are drawn.
  useLayoutEffect(() => {
    if (searchOpen && tvMode) focusTo('osk:a');
  }, [searchOpen, tvMode]);
  const look = useLook();
  const [contrast, setContrastState] = useState(highContrast);
  const can = useCapabilities();
  const scan = useScanStatus();

  /** A newer release, if one is out; and whether looking for one is on. */
  const [update, setUpdate] = useState<Release | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [checkUpdates, setCheckUpdates] = useState(true);
  const offline = useOffline() === true;
  useEffect(() => {
    let live = true;
    void availableUpdate().then((r) => live && setUpdate(r));
    void getVersion().then((v) => live && setVersion(v)).catch(() => {});
    void getSetting(UPDATE_CHECK_KEY).then((v) => live && setCheckUpdates(v !== 'off'));
    return () => {
      live = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      // A count, not the file table. This used to pull 2,000 rows of eighteen
      // columns across the IPC boundary so it could call `.length` on a filter
      // of them — and silently under-reported on any library larger than that.
      const [r, , a, pending] = await Promise.all([
        listLibraryRoots(),
        refreshReviewCount(),
        artworkStats(),
        analysisBacklog(),
      ]);
      setRoots(r);
      if (capabilitiesNow()?.network_shares) setLogins(await shareLogins());
      setArt(a);
      setBacklog(Object.fromEntries(pending));
    } catch (e) {
      setError(userError(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  // Keys live in the database in app data, never in the repo.
  useEffect(() => {
    void (async () => {
      setTmdbKey((await getSetting('tmdb_api_key')) ?? '');
      setKeysLoaded(true);
      setBuiltinRejected(await builtinKeyRejected());
      setAutoSkip((await getSetting('skip_mode')) === 'auto');

      // Unset keeps the default; 0 is a real value meaning "never guess", so it
      // must not be mistaken for absent.
      const raw = await getSetting(CREDITS_TAIL_KEY);
      const secs = raw === null ? NaN : Number(raw);
      if (Number.isFinite(secs) && secs >= 0) setCreditsTail(secs);

      setDisplaySync((await getSetting(VIDEO_SYNC_KEY)) === 'display');
      setStillWatching((await getSetting(STILL_WATCHING_KEY)) !== 'off');
      setMiniPlayer((await getSetting(MINI_PLAYER_KEY)) !== 'off');
      setThemeMusic((await getSetting(THEME_MUSIC_KEY)) === 'on');

      setSkiptroPath((await getSetting(SKIPTRO_PATH_KEY)) ?? '');
      setSkiptroDbPath((await getSetting(SKIPTRO_DB_PATH_KEY)) ?? '');
      setFfmpegPath((await getSetting(FFMPEG_PATH_KEY)) ?? '');
      setScanArgs((await getSetting(SKIPTRO_SCAN_ARGS_KEY)) || DEFAULT_SKIPTRO_SCAN_ARGS);
      // `??` not `||`: an empty export command is the default and means "do not
      // export". `||` would silently put the old sidecar-writing command back.
      setExportArgs((await getSetting(SKIPTRO_EXPORT_ARGS_KEY)) ?? DEFAULT_SKIPTRO_EXPORT_ARGS);
      setSkiptroLoaded(true);

      setIntroDb(lookupOn(await getSetting(INTRODB_ENABLED_KEY)));
      setIntroDbApp(lookupOn(await getSetting(INTRODB_APP_ENABLED_KEY)));
      setAutoAnalyse((await getSetting(AUTO_ANALYSE_KEY)) !== 'off');
    })();
  }, []);

  /**
   * Write the detection text fields as they are edited.
   *
   * Every other control on this page applies the moment it changes; these were
   * the exception, behind a **Save commands** button. That button was a trap in
   * both directions — typing a command and pressing Detect without saving ran
   * the *old* one, silently — and its confirmation rendered in the banner at
   * the top of a page far longer than a screen, so it read as doing nothing.
   *
   * Debounced rather than written per keystroke: these are four database
   * writes, and the values are only ever read when something else starts.
   */
  const saveSkiptroFields = useCallback(async () => {
    await setSetting(SKIPTRO_SCAN_ARGS_KEY, scanArgs.trim());
    await setSetting(SKIPTRO_EXPORT_ARGS_KEY, exportArgs.trim());
    await setSetting(SKIPTRO_DB_PATH_KEY, skiptroDbPath.trim());
    await setSetting(FFMPEG_PATH_KEY, ffmpegPath.trim());
  }, [scanArgs, exportArgs, skiptroDbPath, ffmpegPath]);

  /**
   * Saves still waiting out their debounce, run when Settings closes instead
   * of being dropped with their timer. Paste a key, press Back at once, and
   * the key used to be gone — which looks exactly like the key being wrong.
   */
  const pendingSaves = useRef(new Map<string, () => Promise<void>>());
  useEffect(() => {
    const pending = pendingSaves.current;
    return () => {
      for (const save of pending.values()) {
        void save().catch((e) => console.warn('settings: saving on the way out failed', e));
      }
      pending.clear();
    };
  }, []);

  useEffect(() => {
    if (!skiptroLoaded) return;
    const pending = pendingSaves.current;
    pending.set('skiptro', saveSkiptroFields);
    const id = window.setTimeout(() => {
      pending.delete('skiptro');
      void saveSkiptroFields().catch((e) => setError(userError(e)));
    }, SKIPTRO_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [skiptroLoaded, saveSkiptroFields]);

  // Re-check ffmpeg whenever the field settles. One `-version` call, so the
  // debounce is about not running it per keystroke rather than about cost.
  useEffect(() => {
    if (!skiptroLoaded) return;
    const id = window.setTimeout(() => {
      void ffmpegStatus(ffmpegPath.trim())
        .then(setFfmpeg)
        .catch(() => setFfmpeg(null));
    }, SKIPTRO_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [skiptroLoaded, ffmpegPath]);

  /**
   * The provider keys, on the same terms as the fields above.
   *
   * These used to be the one place on this page with a **Save keys** button,
   * which meant typing a key and walking away lost it — and losing an API key
   * silently looks exactly like the key being wrong. Now they behave like every
   * other control here: change it and it is stored.
   */
  useEffect(() => {
    if (!keysLoaded) return;
    const save = async () => {
      await setSetting('tmdb_api_key', tmdbKey.trim());
    };
    const pending = pendingSaves.current;
    pending.set('keys', save);
    const id = window.setTimeout(() => {
      pending.delete('keys');
      void save()
        .then(() => setKeysSaved(true))
        .catch((e) => setError(userError(e)));
    }, SKIPTRO_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [keysLoaded, tmdbKey]);

  /**
   * Skiptro's output, streamed a line at a time.
   *
   * A scan of a season runs for minutes, so a progress display that only
   * appeared at the end would be the same as no progress display.
   */
  useEffect(() => {
    const unlisten = listen<DetectProgress>('skiptro-progress', (event) => {
      setDetectLine(event.payload.line);
    });
    return () => {
      void unlisten.then((off) => off());
    };
  }, []);

  /**
   * Detect in every TV folder, one after another. It used to be one Detect
   * button per folder, which on a library of three folders was three buttons
   * with the same name and no way to tell why there were three.
   */
  const runDetect = useCallback(
    async (folders: LibraryRoot[]) => {
      setError(null);
      setNote(null);
      setDetectOutcomes({});
      detectStopped.current = false;
      try {
        // Flush the command fields before reading them in Rust. The debounce
        // above would almost always have fired by now, and "almost always" is
        // how you get a detect run that silently used the previous command.
        await saveSkiptroFields();
      } catch (e) {
        setError(userError(e));
        return;
      }
      for (const root of folders) {
        if (detectStopped.current) break;
        setDetectLine('');
        setDetecting(root.path);
        const outcome = (text: string, failed = false) =>
          setDetectOutcomes((o) => ({ ...o, [root.path]: { text, failed } }));
        try {
          const report = await detectIntros(root.path);
          if (report.stopped) {
            outcome(t('settings.detect.stopped'));
            break;
          } else if (report.ok) {
            // No longer "sidecars written": the detections go into Skiptro's own
            // database and are read from there. Nothing is written beside the
            // videos unless an export command has been typed back in.
            outcome(t('settings.detect.finished'));
          } else {
            // Name the step that actually failed, and name it *correctly*. This
            // used to take the last step and call it Skiptro, but this app's own
            // analysis is always pushed last, under the name `analyse`, so a
            // missing ffmpeg was reported as a Skiptro failure to users who had
            // never installed Skiptro.
            const failed =
              report.steps.find((s) => s.exit_code !== 0) ?? report.steps[report.steps.length - 1];
            const own = failed?.step === 'analyse';
            const unfinished = failed?.exit_code === null;
            const params = {
              step: failed?.step ?? '?',
              code: failed?.exit_code ?? '?',
              detail: translateCore(failed?.tail.slice(-3).join(' · ') ?? '') || t('settings.detect.noOutput'),
            };
            const key = own
              ? unfinished
                ? 'settings.detect.unfinished'
                : 'settings.detect.code'
              : unfinished
                ? 'settings.detect.skiptroUnfinished'
                : 'settings.detect.skiptroCode';
            outcome(t(key, params), true);
          }
        } catch (e) {
          outcome(userError(e), true);
        }
      }
      setDetecting(null);
      setDetectLine('');
      // The backlog is why the button was pressed; it has to be re-read, or
      // it would still claim the work is outstanding.
      void refresh();
    },
    [saveSkiptroFields, refresh]
  );

  const stopDetecting = useCallback(() => {
    detectStopped.current = true;
    void stopDetection();
  }, []);

  /** The whole library, or only one folder. */
  const scanNow = useCallback(async (only?: LibraryRoot) => {
    setError(null);
    setNote(null);
    const outcome = await runScanPipeline(only);
    if (outcome.status === 'failed') setError(translateCore(outcome.error));
    else if (outcome.status === 'skipped')
      setNote(
        outcome.reason === 'no-roots'
          ? t('settings.scan.noRoots')
          : t('settings.scan.running')
      );
    else {
      setNote(summaryLine(outcome.summary));
      if (outcome.summary.parseError) setError(t('settings.scan.parseFailed', { error: outcome.summary.parseError }));
      else if (outcome.summary.errors.length) {
        console.warn('scan problems:', outcome.summary.errors);
        setError(problemLine(outcome.summary.errors));
      }
    }
    await refresh();
  }, [refresh]);

  /** The folder whose own Rescan was pressed, while that scan runs. */
  const [scanningRoot, setScanningRoot] = useState<number | null>(null);
  const scanFolder = useCallback(
    async (root: LibraryRoot) => {
      setScanningRoot(root.id);
      try {
        await scanNow(root);
      } finally {
        setScanningRoot(null);
      }
    },
    [scanNow]
  );

  /**
   * "Rescan items": only the files waiting in Needs attention are read again,
   * each from its own name and path, and matched under today's rules. Hand
   * decisions, ignored files and kept titles stay as they are.
   */
  const [rescanning, setRescanning] = useState(false);
  /** Bumped when files change outside FixMatch, so its open list re-reads the queue. */
  const [reviewReloads, setReviewReloads] = useState(0);
  /** Files changed from a folder's tree: "Here more than once" reads again. */
  const [treeChanges, setTreeChanges] = useState(0);
  /** Files sent from a folder's tree or "Here more than once" to Needs attention. */
  const [identify, setIdentify] = useState<IdentifyRequest | null>(null);
  const identified = useCallback(() => setIdentify(null), []);
  /** A second press while one runs waits here: a disabled button would lose the ring. */
  const rescanBusy = useRef(false);
  const rescanReview = useCallback(async () => {
    if (rescanBusy.current) return;
    rescanBusy.current = true;
    setError(null);
    setNote(null);
    setRescanning(true);
    try {
      const before = await countNeedsReview();
      const reset = await resetReviewParse();
      if (reset === 0) {
        setNote(t('library.rescan.nothing'));
        return;
      }
      const outcome = await runScanPipeline();
      if (outcome.status === 'failed') setError(translateCore(outcome.error));
      else if (outcome.status === 'skipped') setNote(t('settings.scan.running'));
      else {
        await refreshReviewCount();
        const remaining = await countNeedsReview();
        setNote(
          t('library.rescan.done', {
            identified: t('library.scan.files', { n: Math.max(0, before - remaining) }),
            remaining: t('library.scan.files', { n: remaining }),
          })
        );
        if (outcome.summary.parseError) setError(t('settings.scan.parseFailed', { error: outcome.summary.parseError }));
      }
    } catch (e) {
      setError(userError(e));
    } finally {
      rescanBusy.current = false;
      setRescanning(false);
      setReviewReloads((n) => n + 1);
    }
    await refresh();
  }, [refresh]);

  /** Files left their titles from a list on this page: the others read again. */
  const filesMoved = useCallback(
    async (message: string | null) => {
      // An unlinked file joins Needs attention: its open list reads again.
      setReviewReloads((n) => n + 1);
      setTreeChanges((n) => n + 1);
      await refresh();
      if (message !== null) setNote(message);
    },
    [refresh]
  );

  /** Files were unlinked to be identified again: on to them in Needs attention. */
  const identifyInReview = useCallback(
    async (sent: IdentifyRequest, message: string) => {
      setReviewOpen(true);
      setIdentify(sent);
      await refresh();
      setNote(message);
    },
    [refresh]
  );

  /** Play from one of the Library section's lists: the trees are as they were on the way back. */
  const playFromLists = (file: Pick<MediaFile, 'path' | 'file_name'>) => {
    keepTreeOpen({ view: tree, roots });
    onPlayFile(file);
  };

  /** A picked folder that holds folders already added: merge them, or not. */
  const [mergeOffer, setMergeOffer] = useState<MergeOfferState | null>(null);
  /** A Videos folder picked and waiting for its name (videos.rs). */
  const [videosFolder, setVideosFolder] = useState<{ path: string; name: string } | null>(null);
  /** A folder not found, told where it went, or a picked one that looks like it. */
  const [movedOffer, setMovedOffer] = useState<MovedOfferState | null>(null);
  const addPicked = useCallback(
    async (kind: LibraryKind, selected: string) => {
      setError(null);
      try {
        if (kind === 'videos') {
          // Named before it is added: a folder called "Camera" says little on
          // a tile. Its own name to start with.
          setVideosFolder({ path: selected, name: lastPart(selected) });
          return;
        }
        const inside = await rootsToMerge(selected, kind);
        if (inside.length > 0) {
          setMergeOffer({ path: selected, kind, inside });
          return;
        }
        await addLibraryRoot(selected, kind);
        await refresh();
        setNote(t('settings.folders.added', { path: selected }));
      } catch (e) {
        setError(userError(e));
      }
    },
    [refresh]
  );

  const pickFolder = useCallback(
    async (kind: LibraryKind) => {
      setError(null);
      try {
        const selected = await chooseFolder(
          kind === 'tv' ? 'TV' : kind === 'videos' ? 'videos' : 'movies'
        );
        if (!selected) return;
        // Where a folder that is not found has its files, ask before adding
        // a second copy of each (following.rs, "It moved").
        const away = unreachableFolders(getLastScanSummary()?.errors ?? []);
        for (const root of roots.filter((r) => r.kind === kind && away.includes(r.path))) {
          const check = await checkLibraryRootMove(root.id, selected);
          if (check.found > 0) {
            setMovedOffer({ root, path: selected, ...check, adding: true });
            return;
          }
        }
        await addPicked(kind, selected);
      } catch (e) {
        setError(userError(e));
      }
    },
    [roots, addPicked]
  );

  /** "It moved…" on a folder not found: where is it now? */
  const itMoved = useCallback(async (root: LibraryRoot) => {
    setError(null);
    try {
      const selected = await chooseFolder(
        root.kind === 'tv' ? 'TV' : root.kind === 'videos' ? 'videos' : 'movies'
      );
      if (!selected) return;
      const check = await checkLibraryRootMove(root.id, selected);
      setMovedOffer({ root, path: selected, ...check });
    } catch (e) {
      setError(userError(e));
    }
  }, []);

  const addVideosFolder = useCallback(
    async (folder: { path: string; name: string }) => {
      setVideosFolder(null);
      setError(null);
      try {
        const inside = await rootsToMerge(folder.path, 'videos');
        if (inside.length > 0) {
          setMergeOffer({ path: folder.path, kind: 'videos', inside, name: folder.name });
          return;
        }
        await addLibraryRoot(folder.path, 'videos', folder.name);
        await refresh();
        setNote(t('settings.folders.addedVideos', { name: folder.name }));
      } catch (e) {
        setError(userError(e));
      }
    },
    [refresh]
  );

  const merge = useCallback(
    async (offer: MergeOfferState) => {
      setMergeOffer(null);
      setError(null);
      try {
        await mergeLibraryRoots(offer.path, offer.kind, offer.name);
        await refresh();
        setNote(t('settings.folders.merged', { path: offer.path }));
      } catch (e) {
        setError(userError(e));
      }
    },
    [refresh]
  );

  const moveRoot = useCallback(
    async (offer: MovedOfferState) => {
      setMovedOffer(null);
      setError(null);
      try {
        const moved = await moveLibraryRoot(offer.root.id, offer.path);
        await refresh();
        // A scan straight away: it sees what is really there now, and the
        // folder stops being "not found".
        await scanNow();
        setNote(t('settings.folders.moved', { path: offer.path, n: moved.files }));
      } catch (e) {
        setError(userError(e));
      }
    },
    [refresh, scanNow]
  );

  /**
   * Movies ↔ TV: the folder's files are read again under the new kind, with
   * everything watched and decided kept (library.rs, `set_library_root_kind`),
   * and the scan straight away does the reading.
   */
  const changeKind = useCallback(
    async (root: LibraryRoot, kind: 'movies' | 'tv') => {
      setError(null);
      try {
        const again = await setLibraryRootKind(root.id, kind);
        await refresh();
        await scanNow();
        const words = t(kind === 'tv' ? 'settings.folders.nowTv' : 'settings.folders.nowMovies', {
          n: again,
        });
        setNote((n) => [words, n].filter(Boolean).join(' '));
      } catch (e) {
        setError(userError(e));
      }
    },
    [refresh, scanNow]
  );

  const exportNfo = useCallback(async (overwrite: boolean) => {
    setError(null);
    setNote(null);
    setWritingNfo(true);
    try {
      const report = await writeNfo(await buildNfoExports(), overwrite);
      const parts = [t('settings.nfo.wrote', { n: report.written })];
      if (report.skipped) parts.push(t('settings.nfo.skipped', { n: report.skipped }));
      if (report.errors.length) parts.push(t('settings.nfo.failed', { n: report.errors.length }));
      setNote(`${parts.join(' · ')}.`);
      // Only the first few: a read-only share fails once per file, and a
      // thousand identical lines say nothing the first three did not.
      if (report.errors.length) setError(report.errors.slice(0, 3).map(translateCore).join(' · '));
    } catch (e) {
      setError(userError(e));
    } finally {
      setWritingNfo(false);
    }
  }, []);

  const last = getLastScanSummary();
  const away = unreachableFolders(last?.errors ?? []);
  const tvRoots = roots.filter((r) => r.kind === 'tv');

  return (
    <FocusProvider value={focusKey}>
      <div className="settings" ref={ref}>
        <h1 className="settings-title">{t('common.nav.settings')}</h1>

        {error && (
          <div className="settings-error" onClick={() => setError(null)}>
            {error}
          </div>
        )}
        {note && (
          <div className="settings-note" onClick={() => setNote(null)}>
            {note}
          </div>
        )}

        <FocusGroup kind="list" axis="x" panes current="settings-nav" className="settings-layout">
          {/* The sections, as a list down the side. OK opens one; Right goes
              into it and Left comes back. One section at a time, where there
              used to be one page of eight sections and two thousand words. */}
          <SectionList
            section={section}
            reviewCount={needsReview}
            hasUpdate={update !== null}
            version={version}
            onChoose={chooseSection}
            searching={shown === 'search'}
            // With the letters, the way back from the matches is to the box
            // that brings them out again.
            backToBox={shown === 'search' && tvMode}
            search={<SearchBox query={query} onChange={setQuery} onOpen={openSearch} />}
          />

          <SectionContent landing={shown === 'library' ? ADD_MOVIES_KEY : undefined}>
            {shown === 'search' && (
              <SearchResults query={query} onChange={setQuery} letters={tvMode} onPick={pick} />
            )}
            {shown === 'library' && (
              <>
                <section className="settings-section">
                  <h2>{t('settings.library.folders')}</h2>
                  <p className="settings-intro">
                    {t('settings.folders.intro')}
                  </p>
                  {roots.length === 0 ? (
                    <p className="muted">{t('settings.folders.none')}</p>
                  ) : (
                    <ul className="settings-roots">
                      {roots.map((root) => {
                        const key = treeKey(root.id, root.path);
                        const opened = tree.open.has(key);
                        const toggleKey = treeToggleKey(root.id, root.path);
                        return (
                          <li key={root.id} className="settings-root">
                            {/* The folder's name opens its tree; beside it
                                its buttons. */}
                            <FocusGroup kind="row" className="settings-root-line" current={toggleKey}>
                              <FocusButton
                                focusKey={toggleKey}
                                className="settings-root-open"
                                expanded={opened}
                                onSelect={() => setTree((v) => ({ ...v, open: toggled(v.open, key) }))}
                              >
                                <span aria-hidden="true">{opened ? '▾' : '▸'}</span>
                                <span className={`root-kind ${root.kind}`}>
                                  {root.kind === 'tv'
                                    ? t('settings.folders.kindTv')
                                    : t(root.kind === 'videos' ? 'common.kind.videos' : 'common.kind.movies')}
                                </span>
                                <span className="root-path">
                                  {root.kind === 'videos' && root.name ? `${root.name} · ` : ''}
                                  {root.path}
                                </span>
                                <span className="muted">{t('library.scan.files', { n: root.file_count })}</span>
                                {away.includes(root.path) && (
                                  <span className="root-missing">{t('settings.folders.notFound')}</span>
                                )}
                              </FocusButton>
                              {/* The buttons in one row: a group, so a remote
                                  moves between them (GOTCHAS, "Two focusables"). */}
                              <FocusGroup kind="row" className="settings-row root-actions">
                                {/* While its own scan runs it stays enabled and a
                                    press does nothing: disabled, it would drop the
                                    ring. */}
                                <FocusButton
                                  className="settings-root-kind"
                                  disabled={(scan !== null || rescanning) && scanningRoot !== root.id}
                                  onSelect={() => {
                                    if (scan === null && !rescanning) void scanFolder(root);
                                  }}
                                >
                                  {scanningRoot === root.id && scan
                                    ? scanStageWords(scan.stage)
                                    : t('settings.folders.rescan')}
                                </FocusButton>
                                {away.includes(root.path) ? (
                                  <FocusButton className="btn-secondary" onSelect={() => void itMoved(root)}>
                                    {t('settings.folders.itMoved')}
                                  </FocusButton>
                                ) : (
                                  root.kind !== 'videos' && (
                                    <ChangeKind root={root} onChange={(kind) => void changeKind(root, kind)} />
                                  )
                                )}
                                <RemoveRoot root={root} onRemoved={refresh} onError={setError} />
                              </FocusGroup>
                            </FocusGroup>
                            {opened && (
                              <FolderTree
                                root={root}
                                view={tree}
                                onView={setTree}
                                scanning={scan !== null}
                                onPlay={playFromLists}
                                onChanged={filesMoved}
                                onIdentify={async (sent, message) => {
                                  setTreeChanges((n) => n + 1);
                                  await identifyInReview(sent, message);
                                }}
                              />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {videosFolder && (
                    <VideosName
                      folder={videosFolder}
                      onChange={(name) => setVideosFolder({ ...videosFolder, name })}
                      onAdd={() => void addVideosFolder(videosFolder)}
                      onCancel={() => setVideosFolder(null)}
                    />
                  )}

                  {movedOffer && (
                    <MovedOffer
                      offer={movedOffer}
                      onMove={() => void moveRoot(movedOffer)}
                      onAddAsNew={() => {
                        setMovedOffer(null);
                        void addPicked(movedOffer.root.kind, movedOffer.path);
                      }}
                      onCancel={() => setMovedOffer(null)}
                    />
                  )}

                  {mergeOffer && (
                    <MergeOffer
                      offer={mergeOffer}
                      onMerge={() => void merge(mergeOffer)}
                      onCancel={() => setMergeOffer(null)}
                    />
                  )}

                  <FocusGroup kind="row" className="settings-row">
                    <FocusButton
                      focusKey={ADD_MOVIES_KEY}
                     
                      className="btn-secondary"
                      onSelect={() => void pickFolder('movies')}
                    >
                      {t('settings.folders.addMovies')}
                    </FocusButton>
                    <FocusButton
                     
                      className="btn-secondary"
                      onSelect={() => void pickFolder('tv')}
                    >
                      {t('settings.folders.addTv')}
                    </FocusButton>
                    {/* During the scan's detection pass — minutes of work nobody
                        asked for by name — this same button stops it. The same
                        button, not a second one: a Stop that vanishes when
                        detection ends takes the remote's focus with it. */}
                    <FocusButton
                     
                      className="btn-primary"
                      onSelect={() =>
                        void (scan?.stage === 'detecting' ? stopDetection() : scanNow())
                      }
                    >
                      {scan?.stage === 'detecting'
                        ? t('settings.folders.stopDetection')
                        : scan
                          ? scanStageWords(scan.stage)
                          : t('settings.folders.scanNow')}
                    </FocusButton>
                  </FocusGroup>

                  {scan && (
                    <p className="settings-progress">
                      {scanWords(scan)}
                    </p>
                  )}

                  {!scan && last && (
                    <p className="muted">{t('settings.folders.lastScan', { summary: summaryLine(last) })}</p>
                  )}
                  {/* The report from the intro/credits pass at the end of the
                      scan, here rather than under Skipping intros because this
                      is where people look after a scan. Problems are always
                      shown: a Skiptro that is no longer where it was set up is
                      exactly the failure this exists to stop being silent. */}
                  {!scan &&
                    last &&
                    detectLines(last.detectNotes).map((line) => (
                      <p className="muted" key={line}>
                        {line}
                      </p>
                    ))}
                  <p className="settings-hint">
                    {t('settings.folders.scanHint')}
                  </p>
                </section>

                {can?.network_shares && logins.length > 0 && (
                  <section className="settings-section">
                    <h2>{t('settings.library.logins')}</h2>
                    <p className="settings-intro">
                      {t('settings.logins.intro')}
                    </p>
                    <ul className="settings-roots settings-logins">
                      {logins.map((login) => (
                        <li key={login.server}>
                          <span className="root-path">{login.server}</span>
                          <span className="muted">{login.user}</span>
                          <ConfirmButton
                           
                            className="settings-remove"
                            confirmLabel={t('settings.logins.forgetIt')}
                            onConfirm={() =>
                              void forgetShareLogin(login.server)
                                .then(refresh)
                                .catch((e) => setError(userError(e)))
                            }
                          >
                            {t('settings.logins.forget')}
                          </ConfirmButton>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Under the folders, because these two are the whole of what a
                    new library needs. */}
                <section className="settings-section">
                  <FixMatch
                    heading={t('settings.library.attention')}
                    reloadToken={reviewReloads}
                    identify={identify}
                    onIdentified={identified}
                    open={reviewOpen}
                    onOpen={setReviewOpen}
                    rescan={{
                      running: rescanning,
                      disabled: scan !== null && !rescanning,
                      start: () => void rescanReview(),
                    }}
                    onPlay={playFromLists}
                    onChanged={async (message) => {
                      try {
                        await cacheArtwork();
                      } catch (e) {
                        console.warn('artwork cache after manual match:', e);
                      }
                      await refresh();
                      setNote(message);
                    }}
                  />
                </section>

                <DuplicatesSection
                  reloadToken={treeChanges}
                  onPlay={playFromLists}
                  onIdentify={identifyInReview}
                  onChanged={async (message) => {
                    // An unlinked file joins Needs attention: its open list reads again.
                    setReviewReloads((n) => n + 1);
                    await refresh();
                    if (message !== null) setNote(message);
                  }}
                />

                {(['fresh', 'missing'] as const).map((list) => (
                  <ReleasesSection
                    key={list}
                    list={list}
                    initiallyOpen={openSection === `releases-${list}`}
                    onOpen={onOpenRelease}
                  />
                ))}

                <section className="settings-section">
                  <h2>{t('settings.library.setup')}</h2>
                  <p className="settings-intro">
                    {t('settings.setup.intro')}
                  </p>
                  <FocusButton className="btn-secondary" onSelect={onRunSetup}>
                    {t('settings.library.setupAgain')}
                  </FocusButton>
                </section>
              </>
            )}

            {shown === 'playback' && (
              <>
              <section className="settings-section">
                <h2>{t('settings.section.playback')}</h2>
                {/* Without a window there is no desk to choose (tv.ts). */}
                {can?.windowed !== false && (
                  <ChoiceRow
                    label={t('settings.playback.where')}
                    choices={[
                      { value: 'desk', label: t('settings.value.atDesk') },
                      { value: 'tv', label: t('settings.value.onTv') },
                    ]}
                    value={tvMode ? 'tv' : 'desk'}
                    onChange={(v) => setTvMode(v === 'tv')}
                    note={t('settings.where.note')}
                    hint={
                      <>
                        {tParts('settings.where.hint', {
                          key: <kbd>F11</kbd>, // i18n-ignore
                          // i18n-ignore-start: names of keys
                          keys: (
                            <>
                              <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd>
                            </>
                          ),
                          // i18n-ignore-end
                        })}
                      </>
                    }
                  />
                )}
                {/* A written exception to "no quality presets" (owner,
                    2026-10-10; lightLook.ts): whether this device keeps up
                    with the effects is hardware, and Auto says what it saw. */}
                <ChoiceRow<LookSetting>
                  label={t('settings.playback.look')}
                  choices={[
                    { value: 'auto', label: t('settings.value.auto') },
                    { value: 'full', label: t('settings.value.full') },
                    { value: 'light', label: t('settings.value.light') },
                  ]}
                  value={look.setting}
                  onChange={setLook}
                  note={t('settings.look.note')}
                  hint={
                    look.setting !== 'auto'
                      ? undefined
                      : look.measuring
                        ? t('settings.look.measuring')
                        : t('settings.look.chose', { reason: look.reason })
                  }
                />
                <ChoiceRow
                  label={t('settings.playback.contrast')}
                  choices={[
                    { value: 'off', label: t('settings.value.off') },
                    { value: 'on', label: t('settings.value.on') },
                  ]}
                  value={contrast ? 'on' : 'off'}
                  onChange={(v) => {
                    setContrastState(v === 'on');
                    setContrast(v === 'on');
                  }}
                  note={t('settings.contrast.note')}
                />
                <ChoiceRow
                  label={t('settings.playback.themeMusic')}
                  choices={[
                    { value: 'off', label: t('settings.value.off') },
                    { value: 'on', label: t('settings.value.on') },
                  ]}
                  value={themeMusic ? 'on' : 'off'}
                  onChange={(v) => {
                    setThemeMusic(v === 'on');
                    void setSetting(THEME_MUSIC_KEY, v).catch((e) => setError(userError(e)));
                  }}
                  note={t('settings.theme.note')}
                />
                <ChoiceRow
                  label={t('settings.playback.stillWatching')}
                  choices={[
                    { value: 'off', label: t('settings.value.off') },
                    { value: 'on', label: t('settings.value.on') },
                  ]}
                  value={stillWatching ? 'on' : 'off'}
                  onChange={(v) => {
                    setStillWatching(v === 'on');
                    void setSetting(STILL_WATCHING_KEY, v).catch((e) => setError(userError(e)));
                  }}
                  note={t('settings.stillWatching.note')}
                />
                {/* Only where the window can become one (capabilities
                    `mini_player`: Windows). TV mode is always full screen,
                    so there minimising stays a plain minimise. */}
                {can?.mini_player && (
                  <ChoiceRow
                    label={t('settings.playback.miniPlayer')}
                    choices={[
                      { value: 'off', label: t('settings.value.off') },
                      { value: 'on', label: t('settings.value.on') },
                    ]}
                    value={miniPlayer ? 'on' : 'off'}
                    onChange={(v) => {
                      setMiniPlayer(v === 'on');
                      void setSetting(MINI_PLAYER_KEY, v).catch((e) => setError(userError(e)));
                    }}
                    note={t('settings.miniPlayer.note')}
                  />
                )}
                {/* The one rendering switch in the app, and it exists only
                    because the right answer depends on hardware this code
                    cannot see. Everything else the app decides for itself. */}
                {/* Not on Android: Media3 times its own frames, and the choice
                    is applied only where mpv is (usePlaybackEngine.ts). */}
                {can?.engine !== 'media3' && (
                <ChoiceRow
                  label={t('settings.playback.frameTiming')}
                  choices={[
                    { value: 'audio', label: t('settings.value.matchSound') },
                    { value: 'display', label: t('settings.value.matchScreen') },
                  ]}
                  value={displaySync ? 'display' : 'audio'}
                  onChange={(v) => {
                    setDisplaySync(v === 'display');
                    void setSetting(VIDEO_SYNC_KEY, v).catch((e) => setError(userError(e)));
                  }}
                  note={t('settings.timing.note')}
                  hint={
                    <>
                      {tParts('settings.timing.hint', {
                        key: <kbd>I</kbd>, // i18n-ignore
                      })}
                    </>
                  }
                />
                )}
              </section>
              {can?.offers_player && <VideoPlayerSection linux={can.system === 'Linux'} />}
              </>
            )}

            {shown === 'picture' && (
              <>
                {/* Each part only where Skrin can do it (capabilities.ts):
                    a control that does nothing is worse than none. */}
                {can?.display_switching && (
                  <ScreenSection onError={setError} system={can.system} />
                )}
                {can?.equipment_detection && can.audio_direct && (
                  <SoundSection onError={setError} system={can.system} />
                )}
                {/* Where the system does picture and sound itself (Android):
                    one switch, and what the system does, said. */}
                {can?.system_output && <SystemOutputSection onError={setError} system={can.system} />}
                {can &&
                  !can.system_output &&
                  !(can.display_switching && can.equipment_detection && can.audio_direct) && (
                  <section className="settings-section">
                    <h2>{t('settings.section.picture')}</h2>
                    <p className="settings-intro">{notYet(can)}</p>
                  </section>
                )}
                {can?.equipment_detection && <EquipmentSection system={can.system} />}
              </>
            )}

            {shown === 'intros' && (
              <>
                <section className="settings-section">
                  <h2>{t('settings.section.intros')}</h2>
                  <ChoiceRow
                    label={t('settings.intros.introsCredits')}
                    choices={[
                      { value: 'button', label: t('settings.value.skipButton') },
                      { value: 'auto', label: t('settings.value.skipThem') },
                    ]}
                    value={autoSkip ? 'auto' : 'button'}
                    onChange={(v) => {
                      setAutoSkip(v === 'auto');
                      void setSetting('skip_mode', v).catch((e) => setError(userError(e)));
                    }}
                    note={t('settings.skip.note')}
                    hint={t('settings.skip.hint')}
                  />
                  <ChoiceRow
                    label={t('settings.intros.offerNext')}
                    choices={CREDITS_TAIL_CHOICES.map((n) => ({
                      value: String(n),
                      label: n === 0 ? t('settings.value.atEnd') : t('settings.credits.before', { n }),
                    }))}
                    value={String(creditsTail)}
                    onChange={(v) => {
                      const next = Number(v);
                      setCreditsTail(next);
                      void setSetting(CREDITS_TAIL_KEY, v).catch((e) => setError(userError(e)));
                    }}
                    note={t('settings.credits.note')}
                    hint={t('settings.credits.hint')}
                  />
                </section>
                {/* Four sources, in the order they are trusted: Skiptro and
                    this app's own analysis both measure the exact file on this
                    disk, but only the analysis finds credits; TheIntroDB and
                    IntroDB.app were timed by people against some copy of the
                    episode, answer without reading the file at all, and are
                    the only ones that know recaps and a film's scene after
                    the credits. */}
                <section className="settings-section">
                  <h2>{t('settings.sources.heading')}</h2>
                  <p className="settings-intro">
                    {t('settings.sources.intro')}{' '}
                    {can?.runs_programs
                      ? t('settings.sources.auto')
                      : t('settings.sources.services', { system: can?.system ?? t('settings.thisSystem') })}
                  </p>

                  {/* ffmpeg's listening: only where Skrin can run a program it did not bring (not Android). */}
                  {can?.runs_programs && (
                    <>
                    <h3>{t('settings.listen.heading')}</h3>
                    <ChoiceRow
                      label={t('settings.intros.detect')}
                      choices={[
                        { value: 'on', label: t('settings.value.afterScan') },
                        { value: 'off', label: t('settings.value.onlyDetect') },
                      ]}
                      value={autoAnalyse ? 'on' : 'off'}
                      onChange={(v) => {
                        setAutoAnalyse(v === 'on');
                        void setSetting(AUTO_ANALYSE_KEY, v).catch((e) => setError(userError(e)));
                      }}
                      note={t('settings.listen.note')}
                      hint={t('settings.listen.hint')}
                    />
                    <label className="settings-field">
                      <span>
                        {t('settings.intros.ffmpeg')}{' '}
                        <span className="muted">{t('settings.ffmpeg.leaveEmpty')}</span>
                      </span>
                      <FocusInput
                        focusKey={FFMPEG_INPUT_KEY}
                        className="settings-input"
                        value={ffmpegPath}
                        onChange={setFfmpegPath}
                        placeholder="ffmpeg" // i18n-ignore
                      />
                    </label>
                    {/* Answered here rather than discovered during a detection
                        run. A wrong path used to stay silent for minutes and then
                        surface as somebody else's failure. */}
                    {ffmpeg && (
                      <p className={ffmpeg.available ? 'settings-ok' : 'settings-warn'}>
                        {ffmpeg.available
                          ? ffmpegFoundWords(ffmpeg.resolved)
                          : t('settings.ffmpeg.notFound', { path: ffmpeg.resolved })}
                      </p>
                    )}
                    <FfmpegLacks resolved={ffmpeg?.available ? ffmpeg.resolved : null} />
                    <p className="settings-hint">
                      {t('settings.ffmpeg.about')}
                    </p>
                    <FocusGroup kind="row" className="settings-row">
                      <FocusButton
                        className="btn-secondary"
                        onSelect={() => void openLink(FFMPEG_DOWNLOAD_URL)}
                      >
                        {t('home.ffmpeg.downloadPage')}
                      </FocusButton>
                    </FocusGroup>
                    </>
                  )}

                  <h3>{t('settings.shared.heading')}</h3>
                  <ChoiceRow
                    label={t('settings.intros.theIntroDb')}
                    choices={[
                      { value: 'on', label: t('settings.value.on') },
                      { value: 'off', label: t('settings.value.off') },
                    ]}
                    value={introDb ? 'on' : 'off'}
                    onChange={(v) => {
                      setIntroDb(v === 'on');
                      void setSetting(INTRODB_ENABLED_KEY, v).catch((e) => setError(userError(e)));
                    }}
                    note={t('settings.theIntroDb.note')}
                    hint={t('settings.theIntroDb.hint')}
                  />
                  {/* Attribution they request; it costs one line. */}
                  <p className="settings-hint">
                    {tParts('settings.theIntroDb.attribution', {
                      name: <strong>TheIntroDB</strong>, // i18n-ignore
                      link: <code>https://theintrodb.org</code>, // i18n-ignore
                    })}
                  </p>

                  <ChoiceRow
                    label={t('settings.intros.introDb')}
                    choices={[
                      { value: 'on', label: t('settings.value.on') },
                      { value: 'off', label: t('settings.value.off') },
                    ]}
                    value={introDbApp ? 'on' : 'off'}
                    onChange={(v) => {
                      setIntroDbApp(v === 'on');
                      void setSetting(INTRODB_APP_ENABLED_KEY, v).catch((e) =>
                        setError(userError(e))
                      );
                    }}
                    note={t('settings.introDb.note')}
                    hint={t('settings.introDb.hint')}
                  />
                  {/* The attribution they ask for, in their words. */}
                  <p className="settings-hint">
                    {/* i18n-ignore-start: their wording */}
                    Intro data provided by <strong>IntroDB</strong> (<code>introdb.app</code>).
                    {/* i18n-ignore-end */}
                  </p>

                  {/* Skiptro is a program, and detecting now runs ffmpeg and Skiptro: neither where programs cannot run. */}
                  {can?.runs_programs && (
                    <>
                    <h3>{t('settings.intros.optionalProgram')}</h3>
                    <p className="choice-note">
                      {t('settings.skiptro.about')}
                    </p>
                    <FocusGroup kind="row" className="settings-row">
                      <FocusButton
                       
                        className="btn-secondary"
                        onSelect={() => void openLink(SKIPTRO_URL)}
                      >
                        {t('settings.skiptro.openPage')}
                      </FocusButton>
                      <FocusButton
                       
                        className="btn-secondary"
                        onSelect={() =>
                          void (async () => {
                            try {
                              const chosen = await open({
                                multiple: false,
                                filters: [{ name: 'Skiptro', extensions: ['exe'] }], // i18n-ignore
                              });
                              if (typeof chosen !== 'string') return;
                              setSkiptroPath(chosen);
                              await setSetting(SKIPTRO_PATH_KEY, chosen);
                              setNote(t('settings.skiptro.saved'));
                            } catch (e) {
                              setError(userError(e));
                            }
                          })()
                        }
                      >
                        {skiptroPath ? t('settings.skiptro.change') : t('settings.skiptro.choose')}
                      </FocusButton>
                    </FocusGroup>
                    <p className="settings-hint">
                      {skiptroPath ? (
                        <>{tParts('settings.skiptro.using', { path: <code>{skiptroPath}</code> })}</>
                      ) : (
                        <>
                          {tParts('settings.skiptro.notSet', {
                            cli: <code>skiptro.exe</code>, // i18n-ignore
                            desktop: <code>Skiptro-Desktop.exe</code>, // i18n-ignore
                          })}
                        </>
                      )}
                    </p>
                    {/* Only once Skiptro is set up: until then none of these do
                        anything, and three fields about a program someone has
                        never heard of are the clutter this page was cut down to
                        get rid of. Text fields rather than hard-coded, so a
                        change to Skiptro's command line is an edit here and not a
                        new build. They save themselves. */}
                    {skiptroPath && (
                      <div className="settings-subgroup">
                        <label className="settings-field">
                          <span>
                            {t('settings.skiptro.howRun')}{' '}
                            <span className="muted">{t('settings.skiptro.howRunNote')}</span>
                          </span>
                          <FocusInput
                            className="settings-input"
                            value={scanArgs}
                            onChange={setScanArgs}
                            placeholder={DEFAULT_SKIPTRO_SCAN_ARGS}
                          />
                        </label>
                        <label className="settings-field">
                          <span>
                            {t('settings.skiptro.howExport')} <span className="muted">{t('settings.skiptro.leaveEmpty')}</span>
                          </span>
                          <FocusInput
                            className="settings-input"
                            value={exportArgs}
                            onChange={setExportArgs}
                            placeholder={t('settings.skiptro.notRun')}
                          />
                        </label>
                        <p className="settings-hint">
                          {tParts('settings.skiptro.exportHint', {
                            command: <code>export {'{dir}'}</code>, // i18n-ignore
                          })}
                        </p>
                        <label className="settings-field">
                          <span>
                            {t('settings.skiptro.database')}{' '}
                            <span className="muted">{t('settings.skiptro.onlyMoved')}</span>
                          </span>
                          <FocusInput
                            className="settings-input"
                            value={skiptroDbPath}
                            onChange={setSkiptroDbPath}
                            placeholder="%APPDATA%\Skiptro\skiptro.db" // i18n-ignore
                          />
                        </label>
                      </div>
                    )}

                    {/* One button for every TV folder, running every source that
                        is set up. TV folders only: the method is "what do these
                        episodes have in common", which a movies folder cannot
                        answer. */}
                    <h3>{t('settings.intros.detectNow')}</h3>
                    {tvRoots.length === 0 ? (
                      <p className="choice-note">
                        {t('settings.detect.noTv')}
                      </p>
                    ) : (
                      <>
                        <p className="choice-note">
                          {t('settings.detect.about')}
                        </p>
                        {/* While detection runs, this same button stops it: a Stop
                            that appeared in its place would take the remote's
                            focus with it when detection ended. */}
                        <FocusGroup kind="row" className="settings-row">
                          <FocusButton
                           
                            className="btn-secondary"
                            disabled={detecting === null && scan?.stage === 'detecting'}
                            onSelect={() =>
                              detecting !== null ? stopDetecting() : void runDetect(tvRoots)
                            }
                          >
                            {detecting !== null ? t('settings.detect.stop') : t('settings.intros.detectNow')}
                          </FocusButton>
                        </FocusGroup>
                        <ul className="detect-folders">
                          {tvRoots.map((root) => {
                            const waiting = backlog[root.id] ?? 0;
                            const outcome = detectOutcomes[root.path];
                            return (
                              <li key={root.id}>
                                <code>{root.path}</code>
                                <span className="muted">
                                  {detecting === root.path
                                    ? t('settings.detect.detecting')
                                    : waiting > 0
                                      ? t('settings.detect.waiting', { n: waiting })
                                      : backlog[root.id] === 0
                                        ? t('settings.detect.allDone')
                                        : ''}
                                </span>
                                {detecting === root.path && detectLine && (
                                  <span className="settings-progress">{translateCore(detectLine)}</span>
                                )}
                                {detecting !== root.path && outcome && (
                                  <span
                                    className={outcome.failed ? 'detect-failed' : 'settings-progress'}
                                  >
                                    {outcome.text}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                    </>
                  )}

                </section>
              </>
            )}

            {shown === 'subtitles' && (
              <>
                <section className="settings-section">
                  <h2>{t('settings.language.heading')}</h2>
                  <AppLanguageRow onError={setError} />
                  <LanguageSection onError={setError} />
                  <DetailsLanguageRow onError={setError} />
                  <SubtitleStyleRows onError={setError} />
                  <ForcedSubtitleRows onError={setError} />
                  <AccessibleTrackRows onError={setError} />
                </section>
              </>
            )}

            {shown === 'ratings' && (
              <>
                <section className="settings-section">
                  <h2>{t('settings.ratings.heading')}</h2>
                  <p className="settings-intro">
                    {!BUILTIN_TMDB_KEY
                      ? t('settings.ratings.noKey')
                      : builtinRejected
                        ? t('settings.ratings.rejected')
                        : t('settings.ratings.builtin')}
                  </p>
                  <FocusGroup kind="row" className="settings-row">
                    <FocusButton
                     
                      className="btn-secondary"
                      onSelect={() => void openLink(TMDB_KEY_URL)}
                    >
                      {t('settings.ratings.getKey')}
                    </FocusButton>
                    {keysSaved && <span className="muted">{t('settings.ratings.saved')}</span>}
                  </FocusGroup>
                  <label className="settings-field">
                    <span>
                      {t(BUILTIN_TMDB_KEY ? 'settings.ratings.ownKey' : 'settings.ratings.tmdbKey')}{' '}
                      <span className="muted">
                        {BUILTIN_TMDB_KEY && !builtinRejected
                          ? t('settings.ratings.optional')
                          : t('settings.ratings.what')}
                      </span>
                    </span>
                    {/* Masked. This screen is routinely on a television, and a
                        key on a 60-inch panel in a living room is not private. */}
                    <FocusInput
                      focusKey={TMDB_KEY_INPUT_KEY}
                      className="settings-input"
                      value={tmdbKey}
                      onChange={(v) => {
                        setTmdbKey(v);
                        setKeysSaved(false);
                      }}
                      type="password"
                      placeholder={
                        BUILTIN_TMDB_KEY && !builtinRejected
                          ? t('settings.ratings.notNeeded')
                          : t('settings.ratings.paste')
                      }
                    />
                  </label>
                  <p className="settings-hint">
                    {t('settings.ratings.keysHint')}
                  </p>
                  {/* Attribution TMDB require wherever their data is shown. The
                      logo is TMDB's own unmodified SVG, served from the app rather
                      than hotlinked. */}
                  {/* i18n-ignore-start: notices required in these words */}
                  <div className="settings-attribution">
                    <img src="/tmdb.svg" alt="TMDB" className="tmdb-logo" />
                    <p className="muted">
                      This product uses TMDB and the TMDB APIs but is not endorsed, certified,
                      or otherwise approved by TMDB.
                    </p>
                    {/* The exact statement IMDb's terms for its ratings file
                        require. */}
                    <p className="muted">
                      IMDb ratings: Information courtesy of IMDb (https://www.imdb.com). Used with
                      permission.
                    </p>
                  </div>
                  {/* i18n-ignore-end */}
                </section>

              </>
            )}

            {shown === 'privacy' && (
              <>
                <KeepOnDeviceSection />
                <ProxySection />
                <WhatLeavesSection
                  onGo={(id) => goToSection(id as SectionId)}
                />
              </>
            )}

            {shown === 'advanced' && (
              <>
                <section className="settings-section">
                  <h2>{t('settings.updates.heading')}</h2>
                  {version && <p className="settings-intro">{t('settings.updates.version', { version })}</p>}
                  {update && !offline && <UpdateNotice update={update} />}
                  {offline ? (
                    <p className="settings-intro">
                      {t('settings.updates.offline')}
                    </p>
                  ) : (
                  <ChoiceRow
                    label={t('settings.advanced.updates')}
                    choices={[
                      { value: 'on', label: t('settings.value.on') },
                      { value: 'off', label: t('settings.value.off') },
                    ]}
                    value={checkUpdates ? 'on' : 'off'}
                    onChange={(v) => {
                      setCheckUpdates(v === 'on');
                      void setSetting(UPDATE_CHECK_KEY, v).catch((e) => setError(userError(e)));
                    }}
                    note={t('settings.updates.note')}
                  />
                  )}
                </section>

                <section className="settings-section">
                  <h2>{t('settings.advanced.storage')}</h2>
                  <p className="settings-intro">
                    {art
                      ? t('settings.storage.introCount', { n: art.files, size: formatBytes(art.bytes) })
                      : t('settings.storage.intro')}
                  </p>
                  <FocusButton
                   
                    className="btn-secondary"
                    onSelect={() =>
                      void (async () => {
                        try {
                          const removed = await clearArtworkCache();
                          await refresh();
                          setNote(t('settings.storage.removed', { n: removed }));
                        } catch (e) {
                          setError(userError(e));
                        }
                      })()
                    }
                  >
                    {t('settings.advanced.clearArtwork')}
                  </FocusButton>
                </section>

                <SeekPreviewSection />

                <section className="settings-section">
                  <h2>{t('settings.advanced.sharing')}</h2>
                  <p className="settings-intro">
                    {t('settings.nfo.intro')}
                  </p>
                  <FocusGroup kind="row" className="settings-row">
                    <FocusButton
                     
                      className="btn-secondary"
                      disabled={writingNfo}
                      onSelect={() => void exportNfo(false)}
                    >
                      {writingNfo ? t('settings.nfo.writing') : t('settings.nfo.writeMissing')}
                    </FocusButton>
                    <ConfirmButton
                     
                      className="btn-secondary"
                      disabled={writingNfo}
                      confirmLabel={t('settings.nfo.confirm')}
                      onConfirm={() => void exportNfo(true)}
                    >
                      {t('settings.nfo.replace')}
                    </ConfirmButton>
                  </FocusGroup>
                  <p className="settings-hint">
                    {t('settings.nfo.hint')}
                  </p>
                </section>

                <StepDownSection />
                <MoveSection />
                <BackupSection />

                <section className="settings-section">
                  <h2>{t('settings.advanced.developer')}</h2>
                  <p className="settings-intro">
                    {t(can?.opens_folders ? 'settings.developer.intro' : 'settings.developer.introShare')}
                  </p>
                  <FocusGroup kind="row" className="settings-row">
                    <FocusButton
                     
                      className="btn-secondary"
                      onSelect={() => setDeveloperOpen((v) => !v)}
                    >
                      {developerOpen ? t('settings.developer.hide') : t('settings.developer.show')}
                    </FocusButton>
                    {can?.opens_folders && (
                      <FocusButton
                       
                        className="btn-secondary"
                        onSelect={() => void makeReport()}
                      >
                        {t('settings.advanced.report')}
                      </FocusButton>
                    )}
                    {can?.opens_folders && (
                      <FocusButton
                       
                        className="btn-secondary"
                        onSelect={() => void openLogFolder().catch((e) => setError(userError(e)))}
                      >
                        {t('common.crash.logs')}
                      </FocusButton>
                    )}
                    {/* A TV box has no folder to open; the log goes where its
                        share sheet sends it (capability `shares_files`). */}
                    {!can?.opens_folders && can?.shares_files && (
                      <FocusButton
                       
                        className="btn-secondary"
                        onSelect={() => void shareLog().catch((e) => setError(userError(e)))}
                      >
                        {t('settings.developer.shareLog')}
                      </FocusButton>
                    )}
                  </FocusGroup>
                  {can?.opens_folders && report && (
                    <FocusGroup kind="row" className="settings-row">
                      <FocusButton
                       
                        className="btn-secondary"
                        onSelect={() => void openReportForm().catch((e) => setError(userError(e)))}
                      >
                        {t('common.crash.form')}
                      </FocusButton>
                      {report.path && (
                        <FocusButton
                         
                          className="btn-secondary"
                          onSelect={() =>
                            void showReport(report.path as string).catch((e) => setError(userError(e)))
                          }
                        >
                          {t('common.crash.showFile')}
                        </FocusButton>
                      )}
                    </FocusGroup>
                  )}
                  {can?.opens_folders && (
                    <p className={report?.failed ? 'settings-warn' : report ? 'settings-ok' : 'settings-hint'}>
                      {report?.text ?? reportWords()}
                    </p>
                  )}
                </section>

                {developerOpen && (
                  <div className="settings-developer">
                    <Suspense fallback={null}>
                      <LibraryView />
                    </Suspense>
                  </div>
                )}
              </>
            )}
          </SectionContent>
        </FocusGroup>
      </div>
    </FocusProvider>
  );
}

/**
 * The open section, as a focus container of its own, so Up and Down move
 * within it and only Left reaches the list.
 *
 * With the section's controls loose beside the list, Up compared the item
 * above with the list as a whole, and the list — sticky, so always level
 * with the top of the screen — won whenever the item above was further away
 * (a TV's height, Library's last item). Inside a container the item above is
 * found first; past the first item Up goes on to the bar at the top, as it
 * did. Right from the list comes back to where one was in the section.
 */
function SectionContent({ landing, children }: { landing?: string; children: ReactNode }) {
  // A column of the section's controls and rows (round 7): Up and Down go
  // from one to the next in the order they are drawn, Right only along a row
  // (the owner's "neighbours only", NAV-MAP 2026-10-11). Left from the left
  // edge reaches the list, and Up from the top row the bar. Coming back from
  // the list lands on the control it left.
  const { ref, focusKey } = useNavGroup(
    { kind: 'column', remember: true, current: landing },
    { focusKey: 'settings-content' }
  );
  return (
    <FocusProvider value={focusKey}>
      <div className="settings-content" ref={ref}>
        <LandLeftmost>{children}</LandLeftmost>
      </div>
    </FocusProvider>
  );
}

/**
 * The section list, as a focus container of its own.
 *
 * Left from a setting used to go to whichever list entry happened to be
 * level with it — often not the open section. As one container, the list is
 * a single thing to arrive at, and arriving always lands on the open section.
 */
function SectionList({
  section,
  reviewCount,
  hasUpdate,
  version,
  onChoose,
  searching,
  backToBox,
  search,
}: {
  section: SectionId;
  reviewCount: number;
  hasUpdate: boolean;
  /** Under the list, on every page of Settings (GitHub #27): it used to be
   * only under Advanced → Updates, where nobody looked for it. */
  version: string | null;
  onChoose: (id: SectionId) => void;
  /** Matches are shown, not a section: none is marked open. */
  searching: boolean;
  /** Coming into the list lands on the search box, not on a section. */
  backToBox: boolean;
  /** The search box, at the top of the list: Up from the first section. */
  search: ReactNode;
}) {
  const { ref, focusKey } = useNavGroup(
    { kind: 'column', current: backToBox ? 'settings-search' : `settings-nav:${section}` },
    { focusKey: 'settings-nav' }
  );

  return (
    <FocusProvider value={focusKey}>
      {/* Sticky beside the section, so on screen as it is: going to it moves
          the page only if the ring would be out of sight. It used to take the
          page to its top, and Right then scrolled all the way back down. */}
      <nav className="settings-nav" aria-label={t('settings.sections.label')} ref={ref} data-scroll="nearest">
        {search}
        {SECTIONS.map((id) => (
          <FocusButton
            key={id}
            focusKey={`settings-nav:${id}`}
            className={section === id && !searching ? 'active' : ''}
           
            onSelect={() => onChoose(id)}
          >
            {sectionName(id)}
            {id === 'library' && reviewCount > 0 && <span className="nav-badge">{reviewCount}</span>}
            {id === 'advanced' && hasUpdate && <span className="nav-dot" />}
          </FocusButton>
        ))}
        {version && <p className="settings-version">{appName()} {version}</p>}
      </nav>
    </FocusProvider>
  );
}

/**
 * The name a Videos folder gets on its tile, asked right after it is picked.
 * Its own row of controls, claimed when it appears, so a remote lands in the
 * box rather than back on the button that opened the folder browser.
 */
function VideosName({
  folder,
  onChange,
  onAdd,
  onCancel,
}: {
  folder: { path: string; name: string };
  onChange: (name: string) => void;
  onAdd: () => void;
  onCancel: () => void;
}) {
  // Into the box as it appears.
  useLayoutEffect(() => {
    focusTo(VIDEOS_NAME_KEY);
  }, []);
  return (
    <div className="settings-videos-name">
      <p className="settings-intro">
        {tParts('settings.videos.nameFor', {
          path: <span className="root-path">{folder.path}</span>,
        })}
      </p>
      <FocusGroup kind="row" className="settings-row">
        <FocusInput
          focusKey={VIDEOS_NAME_KEY}
          className="settings-input"
          value={folder.name}
          onChange={onChange}
          onEnter={onAdd}
          placeholder={t('settings.videos.placeholder')}
        />
        <FocusButton className="btn-primary" onSelect={onAdd}>
          {t('settings.videos.add')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onCancel}>
          {t('common.cancel')}
        </FocusButton>
      </FocusGroup>
    </div>
  );
}
