/**
 * The browsing shell: home, search and detail, plus handoff to the player.
 *
 * Search filters the already-loaded titles rather than querying — a personal
 * library is small enough that instant local filtering beats a round trip, and
 * it keeps typing responsive on a TV remote.
 */
import { describeError, userError } from './errors';
import { scanBarWords } from '../library/scanWords';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Home, { HERO_PLAY_FOCUS_KEY } from './Home';
import { SCAN_IGNORE_KEY, SCAN_OK_KEY, SCAN_REMOVE_KEY } from './HomeNotices';
import TitleDetailView from './TitleDetail';
import CardGrid from './CardGrid';
import FocusButton from './FocusButton';
import Settings, { type SettingsTarget } from './Settings';
import { SETUP_PAGES_KEY } from './SetupPages';
import { currentFocusKey, returnFocusTo } from './focus';
import { back, backKeeping, current, forward, navigate, open, replace, type Entry } from './history';
import { guardLeave } from './leaveGuard';
import { TAB_EVENT } from './gamepad';
import { useFocusGroup, useNavGroup } from './focusGroups';
import { FocusScreen } from './focusEngine';
import { navFocus, navFocused, navKeepRing, useFocusWithin, useLanding } from './focusStore';
import TopSearch from './TopSearch';
import { lettersOpen, startsSearch, TOP_SEARCH_KEY } from './searchBar';
import FocusGroup, { FocusProvider } from './FocusGroup';
import FocusInput from './FocusInput';
import AddFolder, { useAddFolder } from './AddFolder';
import TileGrid from './TileGrid';
import { setShortcutsOpen } from './shortcutsState';
import Player from '../player/Player';
import {
  continueWatching,
  episodeLabel,
  firstUnwatchedEpisode,
  dismissContinue,
  type ContinueItem,
  type PlaybackTarget,
} from '../player/api';
import { cacheArtwork, getSetting, setSetting } from '../metadata/api';
import { refreshReviewCount, useReviewCount } from '../metadata/reviewCount';
import { applyUpgrades, dismissUpgrades, readUpgrades, type Upgrade } from './qualityNotice';
import { dismissFfmpegNotice, readFfmpegNotice } from './ffmpegNotice';
import { needsOwnTmdbKey } from '../metadata/builtinKey';
import { availableUpdate } from './updates';
import {
  EMPTIED_IGNORED_KEY,
  emptiedErrors,
  emptiedFolder,
  lookupsUnreachable,
  parseIgnored,
  scanTrouble as describeScanTrouble,
  withoutIgnored,
  type ScanTrouble,
} from './scanTrouble';
import { removeEmptiedFolder } from '../library/missingFile';
import { getScanStatus, runScanPipeline, useScanStatus } from '../library/pipeline';
import {
  releaseLists,
  useReleaseVersion,
  useSeveralSeries,
  watchForNewDay,
  type ReleaseEntry,
  type Releases,
} from '../metadata/releases';
import { releaseKey } from './releaseWords';
import { releasesReopened } from '../library/reopenReview';
import { setPlaybackActive } from '../library/playback';
import { getTitleDetail, listTitles, powerAction, type Title, type OtherFilm } from './api';
import { listLibraryRoots, type LibraryRoot } from '../library/api';
import {
  dismissContinueVideo,
  listAllVideos,
  searchVideos,
  videoName,
  videoTarget,
  type VideoItem,
} from '../library/videos';
import { LibraryPage, VideosPage, VideoTile } from './VideosPages';
import { PlaylistPage, PlaylistsPage } from './PlaylistsPages';
import FoldersPage, { type FolderSpot } from './FoldersPage';
import { launchRequest, listenForVideos, targetFor, type OpenRequest } from '../library/opened';
import { keepSame } from './keepSame';
import { searchTitles, type SearchHit } from './search';
import {
  arrangeGrid,
  formatGridSetting,
  GRID_SORTS,
  gridSettingKey,
  parseGridSetting,
  type GridArrangement,
} from './gridSort';
import OnScreenKeyboard from './OnScreenKeyboard';
import { useFocusAfter } from './useFocusAfter';
import { isTvMode, useTvMode } from './tv';
import LeaveDialog from './LeaveDialog';
import WatchedNote from './WatchedNote';
import { useWatchedChanged } from './watchedActions';
import CollectionPage from './CollectionPage';
import FilmSeriesPage from './FilmSeriesPage';
import { useSeriesNames } from '../metadata/seriesNames';
import { SHOW_OWN_COLLECTIONS } from './features';
import FilmFilterControls from './FilmFilterControls';
import { filtering, genreOptions, gridKey, shelf } from './filmShelf';
import { useShelfFilters } from './filmFilters';
import UniversesPage from './UniversesPage';
import UniverseView from './UniverseView';
import { useShownUniverse } from '../universes/draft';
import type { DetailOpts, UniverseItem } from '../universes/types';
import { loadProviderKeys, prepareTitle } from '../metadata/match';
import PersonPage from './PersonPage';
import PlaySomething from './PlaySomething';
import { isPlaySomethingKey, type Pool } from './somethingPick';
import { registerSelfTestPlay, runSelfTest, selfTestPlan } from '../selftest';
import { fileState, startEngine } from '../player/engine';
import MissingFile, { type MissingTarget } from './MissingFile';
import { activeTab, needsTitles, recall, remember, reopen, revive, type TabMemory } from './tabMemory';
import { universeEntries } from '../universes/store';
import './ui.css';
import { appName, type MessageKey, t } from '../i18n';

/** The nav entries, in order. Detail and player are reached, not navigated to. */
type NavTarget = 'home' | 'movies' | 'tv' | 'universes' | 'search' | 'settings';

/** The top bar, in order. Movies and TV shows open the whole shelf as a grid. */
/** The two nav grids are headed in the language of the moment; others keep their name. */
function gridHeading(view: { heading: string; kind?: 'movie' | 'series' }): string {
  if (view.kind === 'movie') return t('common.movies');
  if (view.kind === 'series') return t('common.kind.shows');
  return view.heading;
}

const NAV_ITEMS: [NavTarget, MessageKey][] = [
  ['home', 'common.nav.home'],
  ['movies', 'common.movies'],
  ['tv', 'common.kind.shows'],
  // Universes took the place of Library. The Library page and its Videos,
  // Folders and Playlists views are kept in the code but no tab leads to them.
  ['universes', 'common.nav.universes'],
  ['settings', 'common.nav.settings'],
  // At the bar's far end; at a desk a field rather than a button (TopSearch.tsx).
  ['search', 'common.nav.searchButton'],
];

/** The three nav views carry no payload, which is exactly what makes them nav. */
type View =
  // `section` opens Settings on the review queue, or on the TMDB key field,
  // from the notices on Home.
  | { name: 'home' | 'library' | 'universes' | 'search' | 'settings'; section?: SettingsTarget }
  // One universe, and which of its groups (sub-tab) is open (UniverseView.tsx).
  | { name: 'universe'; id: string; group?: string }
  // One Videos folder, from a tile on the Library page.
  | { name: 'videos'; root: LibraryRoot }
  // Library → Playlists, and one playlist (PlaylistsPages.tsx).
  | { name: 'playlists' }
  | { name: 'playlist'; id: number }
  // Library → Folders, and where in it (FoldersPage.tsx).
  | { name: 'folders'; at: FolderSpot | null }
  // `openSeason`: the season it was showing when its tab was left (tabMemory.ts).
  | { name: 'detail'; title: Title; opts?: DetailOpts; openSeason?: number }
  // Ids rather than the titles themselves, so the grid keeps showing current
  // rows after a reload rather than a snapshot taken when it was opened.
  // `kind` is a whole shelf from the top bar, read live from the library.
  | { name: 'grid'; heading: string; titleIds?: number[]; kind?: 'movie' | 'series' }
  // A smart collection (CollectionPage.tsx): a kept one by id, or a new one.
  | { name: 'collection'; id: string | null; kind?: 'movie' | 'series' }
  // A film series (TMDB's collection), from its tile on the Films shelf.
  | { name: 'filmSeries'; id: string }
  // An actor's page (PersonPage.tsx), from a title's cast: TMDB's id.
  | { name: 'person'; id: string; personName: string }
  | { name: 'player'; target: PlaybackTarget };


const NAV_FOCUS_KEY = 'top-nav';
const GRID_FOCUS_KEY = 'grid-view';

/** The ring is on one of the scan notice's buttons: it goes to Play when the notice does. */
const onScanNotice = () => [SCAN_OK_KEY, SCAN_IGNORE_KEY, SCAN_REMOVE_KEY].includes(navFocused() ?? '');

const NO_RELEASES: Releases = { fresh: [], missing: [] };

export default function Browse() {
  const [titles, setTitles] = useState<Title[]>([]);
  /**
   * Whether the library has been read at least once. Until it has, "no
   * titles" means "not asked yet", not "empty" — and Home must not show the
   * first-run panel for it. It did, for about a second at every launch, and
   * that panel's focus claim was what left the remote dead afterwards.
   */
  const [loaded, setLoaded] = useState(false);
  const [resumable, setResumable] = useState<ContinueItem[]>([]);
  /** The library folders; the Library page's tiles are the Videos ones. */
  const [roots, setRoots] = useState<LibraryRoot[]>([]);
  // Started for a video (opened.ts): the player first, Home only beneath it.
  const [stack, setStack] = useState<Entry<View>[]>(() => {
    const home: Entry<View> = { view: { name: 'home' }, returnFocus: null };
    const opened = launchRequest();
    return opened ? [home, { view: { name: 'player', target: opened.target }, returnFocus: null }] : [home];
  });
  const view = current(stack);
  /** The universe on screen, or the draft of it being edited. */
  const universe = useShownUniverse(view.name === 'universe' ? view.id : undefined);
  // A universe that is no more (a new one dropped, one deleted, then Forward): the page before.
  const universeGone = view.name === 'universe' && !universe;
  // Adjusted while drawing, so no frame of an empty page. A plain value: drawn
  // twice, it still steps back once.
  if (universeGone) setStack(back(stack));
  /**
   * Skrin was started to play a file: when it is done — it ends, or Back —
   * Skrin closes rather than showing Home (LOCAL-MEDIA.md, decision 2).
   * Already running when a file came, it goes back to where it was.
   */
  const closeWhenDone = useRef(launchRequest()?.launched ?? false);
  const [closing, setClosing] = useState(false);

  /** The season each title page of the history last showed. */
  const shownSeasons = useRef(new WeakMap<View, number>());

  /** Open a view on top of this one; Back returns here, to `from`. */
  const openView = useCallback((next: View, from: string | null = currentFocusKey()) => {
    const scrollTop = document.querySelector('.browse')?.scrollTop;
    setStack((s) => {
      // A title's page left for another page comes back on the season it
      // showed: what it offers to watch before, and the ring on it, is that
      // season's. The player does not: Back from it shows where Play went on.
      const top = s[s.length - 1];
      const season = top.view.name === 'detail' ? shownSeasons.current.get(top.view) : undefined;
      const left =
        next.name !== 'player' && top.view.name === 'detail' && season !== undefined
          ? [...s.slice(0, -1), { ...top, view: { ...top.view, openSeason: season } }]
          : s;
      return open(left, next, from, scrollTop);
    });
  }, []);

  /**
   * Stable, so the memoised rails and cards (Rail.tsx, Card.tsx) are not drawn
   * again by every render of the shell for a callback that only looks new.
   */
  const openDetail = useCallback((title: Title) => openView({ name: 'detail', title }), [openView]);
  /** A work's detail reached from a universe: may open on a season and in a group's colours. */
  const openTitleIn = useCallback(
    (title: Title, opts?: DetailOpts) => openView({ name: 'detail', title, opts }),
    [openView]
  );
  const openGrid = useCallback(
    (heading: string, list: Title[]) =>
      openView({ name: 'grid', heading, titleIds: list.map((t) => t.id) }),
    [openView]
  );

  /**
   * The steps Back left, for Forward (history.ts). Any other move — opening
   * something, a top-bar place — makes them stale, as a browser's are.
   */
  const ahead = useRef<Entry<View>[]>([]);
  /** The stack Back or Forward last set; a different one came another way. */
  const steppedTo = useRef<Entry<View>[] | null>(null);
  useEffect(() => {
    if (stack !== steppedTo.current) ahead.current = [];
  }, [stack]);

  /** Where the Movies, TV shows and Universes tabs were left (tabMemory.ts). */
  const tabMemory = useRef<TabMemory<View>>(new Map());
  const noteSeason = useCallback((season: number) => void shownSeasons.current.set(view, season), [view]);
  /** The stack as last drawn, for what answers later than it was asked. */
  const stackNow = useRef(stack);
  useEffect(() => {
    stackNow.current = stack;
    remember(tabMemory.current, stack);
  }, [stack]);
  /** Counts the top-bar presses: only the last one's answer is acted on. */
  const tabPresses = useRef(0);

  const goBack = useCallback(
    () =>
      guardLeave(() => {
        const moved = backKeeping(stack, ahead.current, (v) => v.name !== 'player');
        const next = moved.stack;
        if (next === stack) return;
        ahead.current = moved.ahead;
        steppedTo.current = next;
        setStack(next);
        // Home entered from the top bar has nothing remembered; the ring would
        // otherwise stay up on the nav button that was pressed to leave it.
        returnFocusTo(next[next.length - 1].returnFocus ?? HERO_PLAY_FOCUS_KEY, next[next.length - 1].scrollTop);
      }),
    [stack]
  );

  const goForward = useCallback(() => {
    // Nothing ahead is nothing to leave for: no question to ask.
    if (ahead.current.length === 0) return;
    guardLeave(() => {
      const scrollTop = document.querySelector('.browse')?.scrollTop;
      const moved = forward(stack, ahead.current, currentFocusKey(), scrollTop);
      if (moved.stack === stack) return;
      ahead.current = moved.ahead;
      steppedTo.current = moved.stack;
      setStack(moved.stack);
    });
  }, [stack]);
  /** The Close / Sleep / Shut down dialog, TV mode only (LeaveDialog.tsx). */
  const [leaving, setLeaving] = useState(false);
  /** Play something's answer is up, picking from this. */
  const [something, setSomething] = useState<Pool | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  /**
   * A work the library does not hold, by TMDB's number: its details are
   * fetched and stored (a title row without files, as the spike found it
   * works), then the ordinary detail opens. `titleId` is a row already there,
   * opened as it is. Without a key or a connection nothing is stored and the
   * error is shown instead.
   */
  const openingMissing = useRef(false);
  const openTmdb = useCallback(
    async (
      type: 'movie' | 'tv',
      id: number | string,
      name: string,
      opts?: DetailOpts,
      titleId: number | null = null
    ) => {
      if (openingMissing.current) return;
      openingMissing.current = true;
      const from = currentFocusKey();
      try {
        const isSeries = type === 'tv';
        let row = titleId === null ? undefined : (await listTitles()).find((r) => r.id === titleId);
        if (!row) {
          const keys = await loadProviderKeys();
          if (!keys.tmdb) throw new Error(t('library.fix.advice.noKey'));
          await prepareTitle('tmdb', String(id), isSeries, keys);
          row = (await listTitles()).find(
            (r) =>
              r.provider === 'tmdb' &&
              r.provider_id === String(id) &&
              r.kind === (isSeries ? 'series' : 'movie')
          );
        }
        if (!row) throw new Error(name);
        openView({ name: 'detail', title: row, opts }, from);
      } catch (e) {
        // Nothing was left, so there is no list to come back to.
        releasesReopened();
        setError(t('universes.error.open', { error: userError(e) }));
      } finally {
        openingMissing.current = false;
      }
    },
    [openView]
  );
  /** A work of a universe the library does not hold, on the seasons it stands for. */
  const openMissing = useCallback(
    (item: UniverseItem, opts?: DetailOpts) =>
      void openTmdb(item.tmdb.type, item.tmdb.id, item.title, {
        ...opts,
        season: opts?.season ?? item.season,
        seasonTo: opts?.seasonTo ?? item.seasonTo,
      }),
    [openTmdb]
  );
  /** A film of a film series the library does not hold. */
  const openFilm = useCallback(
    (film: OtherFilm) => void openTmdb('movie', film.tmdb_id, film.title, undefined, film.title_id),
    [openTmdb]
  );
  /** A tile or row of the release lists: a film's page, or a show's on the first episode it stands for. */
  const openRelease = useCallback(
    (entry: ReleaseEntry) =>
      void openTmdb(
        entry.kind === 'series' ? 'tv' : 'movie',
        entry.tmdb_id,
        entry.title,
        entry.from ? { season: entry.from.season, episode: entry.from.episode } : undefined,
        entry.title_id
      ),
    [openTmdb]
  );
  /** Home's rows of what is newly out and what is missing, kept for the way back to it. */
  const [releases, setReleases] = useState(NO_RELEASES);
  const readReleases = useCallback(
    () =>
      releaseLists()
        .then((next) =>
          setReleases((shown) => {
            const fresh = keepSame(shown.fresh, next.fresh, releaseKey);
            const missing = keepSame(shown.missing, next.missing, releaseKey);
            return fresh === shown.fresh && missing === shown.missing ? shown : { fresh, missing };
          })
        )
        // As the notices: Home is complete without them.
        .catch((e: unknown) => console.warn('release lists:', e)),
    []
  );
  // After a check of TMDB the lists are worth reading again.
  const releaseVersion = useReleaseVersion();
  useEffect(() => void readReleases(), [releaseVersion, readReleases]);
  // The posters of films say their series' name: kept loaded for all of them.
  useSeriesNames();
  // And which series have more than one film, so Films shows its tiles at once.
  useSeveralSeries();
  /** The startup scan could not run at all. Not an error — see below. */
  const [scanFailed, setScanFailed] = useState<ScanTrouble | null>(null);
  /** The startup scan's problems, put into words as they stand (scanTrouble.ts). */
  const [scanErrors, setScanErrors] = useState<string[]>([]);
  /** Videos Skrin would not guess at, for the notice on Home and the badge. */
  const reviewCount = useReviewCount();
  const scanTrouble = scanFailed ?? describeScanTrouble(scanErrors);
  const dismissScanTrouble = useCallback(() => {
    // OK by remote takes its own notice away, with the ring to Play rather
    // than the next notice's button. A click with the ring elsewhere leaves
    // it there.
    if (onScanNotice()) navFocus(HERO_PLAY_FOCUS_KEY);
    setScanFailed(null);
    setScanErrors([]);
  }, []);
  /** What the equipment could do that is switched off — see qualityNotice.ts. */
  const [upgrades, setUpgrades] = useState<Upgrade[]>([]);
  const [keyRejected, setKeyRejected] = useState(false);
  /** ffmpeg cannot be found and the notice has not been waved away. */
  const [ffmpegMissing, setFfmpegMissing] = useState(false);
  /** A newer Skrin, for the dot on Settings. */
  const [hasUpdate, setHasUpdate] = useState(false);
  /** The setup pages are up on Home (SetupPages.tsx). */
  const [setupOpen, setSetupOpen] = useState(false);
  /** Whether a launch has looked for setup pages left unfinished. */
  const setupLooked = useRef(false);

  // Once per launch, and never under a self-test, which must not touch the
  // network for anything it was not asked to.
  useEffect(() => {
    let live = true;
    void selfTestPlan()
      .then((plan) => (plan || closeWhenDone.current ? null : availableUpdate()))
      .then((release) => live && setHasUpdate(release !== null));
    return () => {
      live = false;
    };
  }, []);

  /**
   * Every Play from the browsing views comes through here. It used to hold
   * the first film back for a one-time question about the sound; that is a
   * notice on Home now, and nothing stands between Play and the film.
   */
  /**
   * …except a library file that is not there: Skrin looks for it first
   * (MissingFile.tsx) — moved, offline, or gone. One look at the file on each
   * Play; an address, a share or a video from outside goes straight on.
   */
  const [missing, setMissing] = useState<MissingTarget | null>(null);
  /** Where the ring was when Play was pressed on a missing file: Back returns there. */
  const missingFrom = useRef<string | null>(null);
  const startPlayback = useCallback(
    (target: PlaybackTarget) => {
      const from = currentFocusKey();
      const fileId = target.fileId;
      if (fileId === null || target.resumeByPath) {
        openView({ name: 'player', target }, from);
        return;
      }
      void fileState(target.path).then((state) => {
        if (state !== 'missing') {
          openView({ name: 'player', target }, from);
          return;
        }
        missingFrom.current = from;
        setMissing({ ...target, fileId });
      });
    },
    [openView]
  );
  /** Play a Continue watching card from where it was. */
  const resumeItem = useCallback(
    (item: ContinueItem) =>
      void startPlayback(
        item.kind === 'video'
          ? {
              path: item.path,
              label: videoName(item.episode_name ?? item.path),
              fileId: item.file_id,
              titleId: null,
              video: true,
            }
          : {
              path: item.path,
              label: episodeLabel(item.title, item.season, item.episode),
              fileId: item.file_id,
              episodeName: item.episode_name,
              titleId: item.title_id,
            }
      ),
    [startPlayback]
  );
  /** Put into words when a missing file is taken out of the library. */
  const [removedNote, setRemovedNote] = useState<string | null>(null);
  // A line, not a notice to answer: it goes by itself (and on a click).
  useEffect(() => {
    if (!removedNote) return;
    const id = window.setTimeout(() => setRemovedNote(null), 10_000);
    return () => window.clearTimeout(id);
  }, [removedNote]);

  /**
   * A video opened while Skrin runs — passed on by a second Skrin started
   * for it, or dropped on the window. It plays on top of whatever is open, and
   * Back returns there; over a film already playing, it takes its place.
   */
  useEffect(
    () =>
      listenForVideos(({ target }: OpenRequest) => {
        const from = currentFocusKey();
        setStack((s) =>
          current(s).name === 'player'
            ? replace(s, { name: 'player', target })
            : open(s, { name: 'player', target }, from)
        );
      }),
    []
  );

  /**
   * The player moving on — Up next, Next, Previous — in place, without a step.
   * Once it has moved on to another episode of a show, Back goes to that
   * show's page rather than to wherever the first episode was started (Home's
   * Continue rail, say): the show is what is being watched now. A playlist or
   * a Videos folder keeps going back to where it was started.
   */
  const playOn = useCallback(
    (target: PlaybackTarget) =>
      setStack((s) => {
        const next = replace<View>(s, { name: 'player', target });
        const show =
          target.titleId !== null && !target.playlist && !target.video
            ? titles.find((t) => t.id === target.titleId && t.kind === 'series')
            : undefined;
        const below = next.length > 1 ? next[next.length - 2].view : null;
        if (!show || (below?.name === 'detail' && below.title.id === show.id)) return next;
        return [
          ...next.slice(0, -1),
          { view: { name: 'detail', title: show }, returnFocus: null },
          next[next.length - 1],
        ];
      }),
    [titles]
  );

  /** Leaving the player: Back, or Skrin closes if it was started for the file. */
  const exitPlayer = useCallback(() => {
    if (closeWhenDone.current) setClosing(true);
    else goBack();
  }, [goBack]);

  // The player has gone by now, and with it the save of where the video was
  // left (useProgressSave's cleanup). A moment for that to be written, then
  // Skrin closes.
  useEffect(() => {
    if (!closing) return;
    const id = window.setTimeout(() => {
      void powerAction('close').catch((e) => console.warn('could not close the app', e));
    }, 300);
    return () => window.clearTimeout(id);
  }, [closing]);

  const shellRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      // Pages left half-way when the app was closed open again, read with the
      // first list so Home never shows the library for a moment before them.
      const setup = setupLooked.current ? null : getSetting(SETUP_PAGES_KEY).catch(() => null);
      setupLooked.current = true;
      const [list, resume, setupState, folders] = await Promise.all([
        listTitles(),
        continueWatching(20),
        setup,
        listLibraryRoots(),
      ]);
      setRoots((shown) => keepSame(shown, folders, (r) => r.id));
      if (setupState === 'open') setSetupOpen(true);
      // A title with no files left is not watchable — unlinking a wrong match
      // leaves the cached title row behind, and it should not show up as a
      // card that plays nothing.
      // Each keeps the list already shown when the library has not changed
      // (keepSame.ts): Home is read every time it is shown, and drawing a
      // thousand identical cards again is the slowest thing a weak box does.
      const watchable = list.filter((t) => t.file_count > 0);
      setTitles((shown) => keepSame(shown, watchable, (t) => t.id));
      // A video's card has no title (title_id 0): its file tells it apart.
      setResumable((shown) =>
        keepSame(shown, resume, (item) => (item.kind === 'video' ? -item.file_id : item.title_id))
      );
      // Neither is worth an error on screen if it cannot be read: the notices
      // are extras, and Home is complete without them.
      const releasesRead = readReleases();
      void refreshReviewCount().catch((e) => console.warn('review count:', e));
      void readUpgrades()
        .then((found) => setUpgrades((shown) => keepSame(shown, found)))
        .catch((e) => console.warn('equipment notice:', e));
      void needsOwnTmdbKey()
        .then(setKeyRejected)
        .catch((e) => console.warn('TMDB key notice:', e));
      void readFfmpegNotice()
        .then(setFfmpegMissing)
        .catch((e) => console.warn('ffmpeg notice:', e));
      // Waited for: a tile marked watched takes no second press while it is
      // still listed (watchedActions.ts).
      await releasesRead;
    } catch (e) {
      setError(userError(e));
    } finally {
      setLoaded(true);
    }
  }, [readReleases]);

  // Marked from a tile: the shelves and Continue watching are read again.
  useWatchedChanged(load);

  /**
   * Bumped when a missing file is relinked or removed: a Videos folder page
   * lists its own files, so it reads them again rather than show the old tile.
   */
  const [filesChanged, setFilesChanged] = useState(0);
  /** A missing file found or picked: it plays, and the library is read again. */
  const playFound = useCallback(
    (target: PlaybackTarget) => {
      setMissing(null);
      setFilesChanged((n) => n + 1);
      openView({ name: 'player', target }, missingFrom.current);
      void load();
    },
    [openView, load]
  );
  const closeMissing = useCallback(() => setMissing(null), []);
  const removedMissing = useCallback(
    (message: string) => {
      const titleId = missing?.titleId ?? null;
      setMissing(null);
      setFilesChanged((n) => n + 1);
      setRemovedNote(message);
      void load();
      // The page of a title with nothing left to play has nothing to offer:
      // back to where it was opened from (GitHub #33).
      if (titleId !== null && view.name === 'detail' && view.title.id === titleId) {
        void listTitles()
          .then((list) => {
            if (!list.some((t) => t.id === titleId && t.file_count > 0)) goBack();
          })
          .catch((e: unknown) => console.warn('after removing a missing file:', e));
      }
    },
    [load, missing, view, goBack]
  );

  /**
   * Home's line about a folder emptied where it held videos (GitHub #33):
   * "Don't show again" keeps the scan's own words for it, so the line comes
   * back only if the folder changes; "Remove these from the library" takes
   * out what the library held there, while the folder stays empty.
   */
  const ignoreEmptied = useCallback(() => {
    const lines = emptiedErrors(scanErrors);
    if (onScanNotice()) navFocus(HERO_PLAY_FOCUS_KEY);
    setScanErrors((errors) => errors.filter((e) => !lines.includes(e)));
    void getSetting(EMPTIED_IGNORED_KEY)
      .catch(() => null)
      .then((value) =>
        setSetting(EMPTIED_IGNORED_KEY, JSON.stringify([...new Set([...parseIgnored(value), ...lines])]))
      )
      .catch((e: unknown) => console.warn('emptied folders:', e));
  }, [scanErrors]);
  const removeEmptied = useCallback(() => {
    const lines = emptiedErrors(scanErrors);
    void Promise.all(lines.map((line) => removeEmptiedFolder(emptiedFolder(line) ?? '')))
      .then((counts) => {
        const n = counts.reduce((a, b) => a + b, 0);
        if (onScanNotice()) navFocus(HERO_PLAY_FOCUS_KEY);
        setScanErrors((errors) => errors.filter((e) => !lines.includes(e)));
        setFilesChanged((c) => c + 1);
        setRemovedNote(
          t('home.browse.removed', { n })
        );
        void load();
      })
      .catch((e: unknown) => setError(userError(e)));
  }, [scanErrors, load]);

  const openSetup = useCallback(() => {
    setSetupOpen(true);
    void setSetting(SETUP_PAGES_KEY, 'open').catch((e) => console.warn('setup pages:', e));
  }, []);

  const closeSetup = useCallback(() => {
    setSetupOpen(false);
    void setSetting(SETUP_PAGES_KEY, 'done').catch((e) => console.warn('setup pages:', e));
  }, []);

  /**
   * The first-run panel's Scan: Home opens at once and the scan runs behind
   * it (owner, 2026-12-01: no setup pages after the first run's own). A
   * failure is said the way a startup scan's is, since the panel that asked
   * has gone by the time it ends.
   */
  const firstScan = useCallback(() => {
    void setSetting(SETUP_PAGES_KEY, 'done').catch((e) => console.warn('setup pages:', e));
    void runScanPipeline()
      .then((outcome) => {
        if (outcome.status === 'failed') {
          setScanFailed({
            text: t('home.browse.readFailed', { error: describeError(outcome.error) }),
            note: null,
          });
        } else if (outcome.status === 'done' && lookupsUnreachable(outcome.summary.errors)) {
          setScanFailed({
            text: t('home.browse.noServices'),
            note: t('home.browse.asksAgain'),
            offline: true,
          });
        }
      })
      .catch((e) => console.warn('first scan:', e))
      .finally(() => void load());
  }, [load]);

  /**
   * Re-read whenever Home is shown, not only when the shell mounts.
   *
   * Everything that changes what Home displays happens on some *other* view:
   * finishing an episode in the player, marking one watched on a detail page,
   * fixing a match in Settings. A load that ran once at startup left the rails
   * showing whatever was true when the app opened, and the failure is quiet —
   * Continue Watching goes on offering an episode you have just declared seen.
   *
   * Stating it as "Home reflects the database while Home is visible" is what
   * makes it hold for the next screen that writes something, too. A callback
   * per writer would have to be remembered each time.
   *
   * The same holds for the other screens built from the title list, now that
   * posters show what has been watched: a grid or search results reached back
   * from a film would otherwise still show it as unwatched.
   */
  useEffect(() => {
    if (
      view.name !== 'home' &&
      view.name !== 'grid' &&
      view.name !== 'search' &&
      view.name !== 'library' &&
      view.name !== 'filmSeries'
    )
      return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [view.name, load]);

  // Fill in any artwork that is not cached yet, then reload so the local copies
  // are actually used. Titles matched before this existed have no local copy,
  // and a fresh match adds more — so this runs on every mount rather than once.
  useEffect(() => {
    let cancelled = false;
    // A self-test works on a copy of the library and must not download
    // anything into it or spend time on it — see src/selftest.ts.
    // Nor when started for a video: Skrin closes once it is done.
    selfTestPlan()
      .then((plan) =>
        plan || closeWhenDone.current ? { stored: 0, failed: 0 } : cacheArtwork()
      )
      .then((result) => {
        if (result.failed > 0) console.warn(`artwork: ${result.failed} download(s) failed`);
        if (!cancelled && result.stored > 0) void load();
      })
      .catch((e) => console.warn('artwork cache:', e));
    return () => {
      cancelled = true;
    };
  }, [load]);

  /**
   * Bring the library up to date once per launch, in the background.
   *
   * Deliberately not awaited and deliberately not blocking: the shelves render
   * from the database immediately, and anything the scan turns up appears when
   * it appears. A first run on an empty library is the one case where the wait
   * is visible, and an empty screen that fills itself is a better answer than a
   * spinner in front of nothing.
   *
   * Problems are reported quietly rather than not at all. They used to be
   * logged and nothing else, on the reasoning that an unreachable share is
   * normal and the scanner skips that root anyway — which is true, and misses
   * what it looks like from the sofa. The skipped folder's films stay on the
   * shelves and simply refuse to play, with no way to tell that from a broken
   * app. A quiet line naming the folder is the difference between "this app
   * is broken" and "the NAS is asleep". Other problems (a rejected TMDB key,
   * failed artwork) get the same line, without the word about a folder —
   * scanTrouble.ts.
   *
   * Deliberately not the red error banner: nothing is broken, the shelves are
   * browsing perfectly well from cache, and this must not look like a failure.
   */
  useEffect(() => {
    let cancelled = false;
    // Never under a self-test: the scan would end by running Skiptro and
    // ffmpeg over the real media, which is the opposite of a harmless test.
    // Nor when started for a video: it would read every library folder for
    // a Skrin that closes as soon as the video is done.
    selfTestPlan()
      .then((plan) => (plan || closeWhenDone.current ? null : runScanPipeline()))
      .then((outcome) => {
        if (cancelled || outcome === null) return;
        if (outcome.status === 'failed') {
          console.warn('startup scan failed:', outcome.error);
          setScanFailed({
            text: t('home.browse.checkFailed', { error: describeError(outcome.error) }),
            note: null,
          });
          return;
        }
        if (outcome.status !== 'done') return;
        const { filesAdded, matched, artworkStored, movedToTmdb, errors } = outcome.summary;
        if (errors.length > 0) console.warn('startup scan problems:', errors);
        // Less the emptied folders a person said not to show again; one that
        // this scan no longer reports is forgotten, so it is said again the
        // next time it empties (GitHub #33).
        void getSetting(EMPTIED_IGNORED_KEY)
          .catch(() => null)
          .then((value) => {
            const ignored = parseIgnored(value);
            const { shown, keep } = withoutIgnored(errors, ignored);
            if (keep.length !== ignored.length) {
              void setSetting(EMPTIED_IGNORED_KEY, JSON.stringify(keep)).catch(() => undefined);
            }
            if (!cancelled && shown.length > 0) setScanErrors(shown);
          });
        // Newly cached artwork counts too: without a reload, the shelves go on
        // showing the remote copies they loaded before the cache had them.
        const moved = movedToTmdb.films + movedToTmdb.shows;
        if (filesAdded > 0 || matched > 0 || artworkStored > 0 || moved > 0) void load();
      })
      .catch((e) => console.warn('startup scan:', e));
    return () => {
      cancelled = true;
    };
  }, [load]);

  /**
   * While a scan runs, Home fills as titles are found: the
   * library is read again each time the scan moves to another stage and, while
   * Home still has no title, every few seconds. Later scans keep the stage
   * reads only, so a big library is not drawn again and again.
   */
  const scanning = useScanStatus();
  const scanStage = scanning?.stage ?? null;
  const noTitles = titles.length === 0;
  useEffect(() => {
    if (scanStage === null || view.name !== 'home') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [scanStage, view.name, load]);
  useEffect(() => {
    if (scanStage === null || !noTitles || view.name !== 'home') return;
    const id = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(id);
  }, [scanStage !== null, noTitles, view.name, load]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new day while Skrin stays open: what is newly out is asked about again
  // and the lists, which are counted from today, are read again.
  useEffect(
    () =>
      watchForNewDay(
        () => getScanStatus() !== null,
        () => void load()
      ),
    [load]
  );

  /**
   * Start mpv now, while Home is on screen, rather than when Play is pressed.
   *
   * Starting it takes most of a second — loading the library, creating the
   * d3d11 device, making its window — and for all of that time the player
   * showed nothing, and a transparent window shows whatever is behind it.
   * Done here, its surface already exists behind this opaque view by the time
   * anything is played. Deferred a tick so it never delays the first paint.
   */
  useEffect(() => {
    const id = window.setTimeout(() => {
      void startEngine().catch((e) => console.warn('mpv: early start failed', e));
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  /**
   * Under a self-test, go straight to the player on the plan's file and let
   * the recorder take it from there. Outside one, this does nothing at all.
   */
  useEffect(() => {
    let cancelled = false;
    void selfTestPlan().then((plan) => {
      if (!plan || cancelled) return;
      // An interactive run (the Skrin MCP) names its own file on each `play`.
      const play = (target?: Partial<PlaybackTarget>) =>
        openView(
          {
            name: 'player',
            target: {
              path: target?.path ?? plan.path,
              label: target?.label ?? plan.label ?? 'Self-test',
              fileId: target?.fileId ?? plan.fileId,
              titleId: target?.titleId ?? plan.titleId,
              playlist: target?.playlist ?? plan.playlist,
            },
          },
          null
        );
      if (plan.interactive) {
        // Nothing opens by itself: the tester drives it.
      } else if (plan.openAfter) window.setTimeout(play, plan.openAfter * 1000);
      else play();
      // The same opening again for a plan's `play` action (leak runs).
      registerSelfTestPlay(play);
      void runSelfTest(plan).catch((e) => console.error('selftest failed', e));
    });
    return () => {
      cancelled = true;
      registerSelfTestPlay(null);
    };
  }, [openView]);

  /**
   * Play the most sensible file for a title without making the user choose:
   * where you left off, else the earliest episode you have not seen, else the
   * film itself.
   *
   * A series is asked about directly rather than being routed through
   * `getTitleDetail`, whose `movie_path` is the *largest file by size* for a
   * series — so Play used to start whichever episode happened to be biggest,
   * which on a season with a feature-length finale is the ending.
   */
  const playTitle = useCallback(
    async (title: Title) => {
      try {
        // Resume takes priority: pressing Play on a half-watched show should
        // continue it, not restart from episode one.
        const inProgress = resumable.find((item) => item.title_id === title.id);
        if (inProgress) {
          await startPlayback({
            path: inProgress.path,
            label: episodeLabel(title.title, inProgress.season, inProgress.episode),
            fileId: inProgress.file_id,
            episodeName: inProgress.episode_name,
            titleId: title.id,
          });
          return;
        }

        if (title.kind === 'series') {
          const next = await firstUnwatchedEpisode(title.id);
          if (next) {
            await startPlayback({
              path: next.path,
              label: episodeLabel(title.title, next.season, next.episode),
              fileId: next.file_id,
              episodeName: next.name,
              titleId: title.id,
            });
            return;
          }
          setError(t('home.browse.noEpisode', { title: title.title }));
          return;
        }

        const detail = await getTitleDetail(title.id);
        if (detail.movie_path) {
          await startPlayback({
            path: detail.movie_path,
            label: title.title,
            fileId: detail.movie_file_id,
            titleId: title.id,
          });
          return;
        }

        setError(t('home.browse.noFile', { title: title.title }));
      } catch (e) {
        setError(userError(e));
      }
    },
    [resumable, startPlayback]
  );

  /**
   * Take an item out of Continue Watching.
   *
   * The rail is updated locally *and* reloaded: dropping the card immediately is
   * what makes the press feel like it did something, and the reload is what
   * keeps the list honest if anything else changed underneath.
   */
  const removeResumable = useCallback(
    async (item: ContinueItem) => {
      setResumable((current) =>
        current.filter((i) =>
          item.kind === 'video' ? i.file_id !== item.file_id : i.title_id !== item.title_id
        )
      );
      try {
        // A video's card is put away by its folder (videos.rs).
        if (item.kind === 'video') await dismissContinueVideo(item.file_id);
        else await dismissContinue(item.title_id);
      } catch (e) {
        setError(userError(e));
      }
      // The Remove button that was pressed goes with its card: the ring goes
      // to the card sliding into its place (focusModel.ts, `recover`).
      await load();
    },
    [load]
  );

  /**
   * A top-bar destination: a click, OK, or a controller's LB / RB. One of the
   * three remembering tabs, pressed from outside it, opens where it was left.
   */
  const goTo = (target: NavTarget) => {
    // Gone elsewhere from a title's page: no release list waits to be reopened.
    releasesReopened();
    const next: View =
      target === 'movies'
        ? { name: 'grid', heading: t('common.movies'), kind: 'movie' }
        : target === 'tv'
          ? { name: 'grid', heading: t('common.kind.shows'), kind: 'series' }
          : { name: target };
    const press = ++tabPresses.current;
    const from = stackNow.current;
    const walk = recall(tabMemory.current, from, target);
    const go = (rows: Title[] | null) =>
      guardLeave(() => {
        const back =
          walk && rows
            ? revive(walk, {
                titles: rows,
                universes: universeEntries().map((e) => e.def.id),
                seasonOf: (v) => shownSeasons.current.get(v),
              })
            : null;
        if (!back) {
          setStack(navigate<View>({ name: 'home' }, next, target === 'home'));
          return;
        }
        setStack(reopen<View>({ name: 'home' }, back));
        if (shellRef.current) shellRef.current.scrollTop = 0;
      });
    if (!walk || !needsTitles(walk)) {
      go([]);
      return;
    }
    // Read before leaving: whatever leaving a page sets off finds the way made.
    const stillWanted = () => press === tabPresses.current && stackNow.current === from;
    void listTitles().then(
      (rows) => {
        if (stillWanted()) go(rows);
      },
      (e: unknown) => {
        console.warn('remembered tab:', e);
        if (stillWanted()) go(null);
      }
    );
  };

  /** Open Search from the top bar's field, which keeps the ring and the cursor. */
  const searchFromBar = () =>
    guardLeave(() => {
      navFocus(TOP_SEARCH_KEY, 'pointer');
      navKeepRing();
      releasesReopened();
      setStack(navigate<View>({ name: 'home' }, { name: 'search' }, false));
      if (shellRef.current) shellRef.current.scrollTop = 0;
    });
  const typeInBar = (value: string) => {
    setQuery(value);
    if (startsSearch(view.name, value)) searchFromBar();
    // New results are read from their start.
    else if (view.name === 'search' && shellRef.current) shellRef.current.scrollTop = 0;
  };

  const results = useMemo(() => searchTitles(titles, query), [titles, query]);
  // Videos are not titles: Search reads them when it opens (videos.ts).
  const [allVideos, setAllVideos] = useState<VideoItem[]>([]);
  useEffect(() => {
    if (view.name !== 'search') return;
    let live = true;
    void listAllVideos()
      .then((list) => live && setAllVideos(list))
      .catch((e) => console.warn('search: videos unavailable', e));
    return () => {
      live = false;
    };
  }, [view.name]);
  const videoResults = useMemo(() => searchVideos(allVideos, query), [allVideos, query]);

  /** Resolve a grid's stored ids, keeping the order the rail had them in. */
  const gridTitles = useMemo(() => {
    if (view.name !== 'grid') return [];
    if (view.kind) return titles.filter((t) => t.kind === view.kind);
    if (!view.titleIds) return [];
    const byId = new Map(titles.map((t) => [t.id, t]));
    return view.titleIds.map((id) => byId.get(id)).filter((t): t is Title => t !== undefined);
  }, [view, titles]);

  // Play something: on Home from the whole library, on a grid from what it
  // shows. S does the same as the button.
  const somethingPool = useMemo<Pool | null>(() => {
    if (view.name === 'home') return titles.length > 0 ? { titles, from: null } : null;
    if (view.name === 'grid') return { titles: gridTitles, from: gridHeading(view) };
    return null;
  }, [view, titles, gridTitles]);
  useEffect(() => {
    if (!somethingPool || something || leaving || setupOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPlaySomethingKey(e)) return;
      e.preventDefault();
      setSomething(somethingPool);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [somethingPool, something, leaving, setupOpen]);

  // Back navigation, the way a remote expects it.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (view.name === 'player') return; // the player owns its own keys
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack') {
        // In a text box Backspace deletes, as it should — but Escape and a
        // remote's Back leave, or the search box was a place Back could not
        // get out of.
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT') {
          if (e.key === 'Backspace') return;
          target.blur();
        }
        e.preventDefault();
        // Home with nowhere further back: in TV mode, the way out of the app.
        // At a desk the window's own close button is there, and Back here
        // does nothing, as before.
        if (view.name === 'home' && stack.length === 1 && isTvMode()) setLeaving(true);
        else goBack();
      } else if (e.key === 'BrowserForward') {
        // A mouse's forward button or Alt+Right (focusStore.ts): the page Back left.
        e.preventDefault();
        goForward();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view.name, goBack, goForward, stack.length]);

  // The library's background work gives way while a film is open (playback.ts).
  const inPlayer = view.name === 'player';
  useEffect(() => {
    setPlaybackActive(inPlayer);
    return () => setPlaybackActive(false);
  }, [inPlayer]);

  // Black, as the player's own cover is, for the moment before Skrin closes.
  if (closing) return <div className="player-cover" />;

  if (view.name === 'player') {
    return (
      <Player
        target={view.target}
        onPlayTarget={playOn}
        // Back to the page Play was pressed on. Home re-reads the library
        // whenever it is shown, so what just played is reflected there too.
        // Started for the file, Skrin closes instead.
        onExit={exitPlayer}
      />
    );
  }

  // Where Home shows its notices: titles there, and no setup pages over them.
  const scanTroubleOnHome = view.name === 'home' && titles.length > 0 && !setupOpen;

  return (
    <div className="browse" ref={shellRef}>
        <TopNav
          active={activeTab(stack)}
          reviewCount={reviewCount}
          hasUpdate={hasUpdate}
          query={query}
          onType={typeInBar}
          onSubmitSearch={() => {
            if (startsSearch(view.name, query)) searchFromBar();
          }}
          onNavigate={goTo}
        />

        {error && (
          <div className="browse-error" onClick={() => setError(null)}>
            {error}
          </div>
        )}

        {removedNote && (
          <div className="browse-notice missing-file-removed" onClick={() => setRemovedNote(null)}>
            {removedNote}
          </div>
        )}

        {/* On Home with titles it is one of Home's notices, with an OK a
            remote can reach; elsewhere a line a click puts away. */}
        {scanTrouble && !scanTroubleOnHome && !scanTrouble.homeOnly && (
          <div
            className="browse-notice"
            onClick={dismissScanTrouble}
          >
            {scanTrouble.text}
            {scanTrouble.note && <span className="muted">. {scanTrouble.note}</span>}
          </div>
        )}

        {view.name === 'home' && (
          <Home
            titles={titles}
            loaded={loaded}
            resumable={resumable}
            onSelect={openDetail}
            onPlay={(title) => void playTitle(title)}
            onRemoveResumable={(item) => void removeResumable(item)}
            onFirstScan={firstScan}
            hasVideos={roots.some((r) => r.kind === 'videos' && r.file_count > 0)}
            folders={{
              count: roots.length,
              files: roots.reduce((sum, r) => sum + r.file_count, 0),
            }}
            onAddFolder={() => openView({ name: 'settings', section: 'folders' })}
            onOpenPlaylist={(id) => openView({ name: 'playlist', id })}
            onOpenCollection={(id) => openView({ name: 'collection', id })}
            setupOpen={setupOpen}
            onSetupClosed={closeSetup}
            reviewCount={reviewCount}
            onReview={() => openView({ name: 'settings', section: 'review' })}
            keyRejected={keyRejected}
            onAddKey={() => openView({ name: 'settings', section: 'tmdb-key' })}
            upgrades={upgrades}
            onApplyUpgrades={() =>
              void applyUpgrades(upgrades)
                .then(() => setUpgrades([]))
                .catch((e) => setError(userError(e)))
            }
            onChooseUpgrades={() => openView({ name: 'settings', section: 'picture' })}
            onDismissUpgrades={() =>
              void dismissUpgrades(upgrades)
                .then(() => setUpgrades([]))
                .catch((e) => setError(userError(e)))
            }
            ffmpegMissing={ffmpegMissing}
            scanTrouble={scanTrouble}
            onDismissScanTrouble={dismissScanTrouble}
            onIgnoreEmptied={ignoreEmptied}
            onRemoveEmptied={removeEmptied}
            onFfmpeg={() => openView({ name: 'settings', section: 'ffmpeg' })}
            onDismissFfmpeg={() =>
              void dismissFfmpegNotice()
                .then(() => setFfmpegMissing(false))
                .catch((e) => setError(userError(e)))
            }
            onSeeAll={openGrid}
            releases={releases}
            onOpenRelease={openRelease}
            onReleaseList={(list) => openView({ name: 'settings', section: `releases-${list}` })}
            onPlaySomething={() => somethingPool && setSomething(somethingPool)}
            onResume={resumeItem}
            onOpenResumable={(item) => {
              // A video has no page: a press plays it too.
              const title = item.kind === 'video' ? undefined : titles.find((t) => t.id === item.title_id);
              if (!title) resumeItem(item);
              else openTitleIn(title, item.season === null ? undefined : { season: item.season });
            }}
          />
        )}

        {view.name === 'universes' && (
          <FocusScreen>
            <UniversesPage onOpen={(id) => openView({ name: 'universe', id })} />
          </FocusScreen>
        )}

        {view.name === 'universe' && universe && (
          // One screen per universe: changing the sub-tab replaces the view
          // (so Back leaves the universe, not the last tab) and keeps the ring.
          <FocusScreen key={`universe:${view.id}`}>
            <UniverseView
              def={universe}
              groupId={view.group}
              onGroup={(group) => setStack((s) => replace(s, { name: 'universe', id: view.id, group }))}
              onBack={goBack}
              onRemoved={() => setStack(navigate<View>({ name: 'home' }, { name: 'universes' }, false))}
              onOpenTitle={openTitleIn}
              onOpenMissing={openMissing}
              onLibraryChanged={() => void load()}
            />
          </FocusScreen>
        )}

        {/* Hidden: no tab leads here now, the code is kept. */}
        {view.name === 'library' && (
          <FocusScreen>
          <LibraryPage
            roots={roots}
            onOpen={(root) => openView({ name: 'videos', root })}
            onFolders={() => openView({ name: 'folders', at: null })}
            onPlaylists={() => openView({ name: 'playlists' })}
            onSettings={() => openView({ name: 'settings', section: 'folders' })}
            onLibraryChanged={() => void load()}
          />
          </FocusScreen>
        )}

        {view.name === 'folders' && (
          <FocusScreen>
          <FoldersPage
            at={view.at}
            roots={roots}
            onMove={(at) => setStack((s) => replace(s, { name: 'folders', at }))}
            onPlay={(path) => {
              const from = currentFocusKey();
              // Only if still on Folders when the library has answered.
              void targetFor(path).then((target) =>
                setStack((s) =>
                  current(s).name === 'folders' ? open(s, { name: 'player', target }, from) : s
                )
              );
            }}
            onBack={goBack}
            onLibraryChanged={() => void load()}
          />
          </FocusScreen>
        )}

        {view.name === 'playlists' && (
          <FocusScreen>
            <PlaylistsPage onOpen={(id) => openView({ name: 'playlist', id })} onBack={goBack} />
          </FocusScreen>
        )}

        {view.name === 'playlist' && (
          <FocusScreen key={`playlist:${view.id}`}>
            <PlaylistPage id={view.id} onPlay={(target) => void startPlayback(target)} onBack={goBack} />
          </FocusScreen>
        )}

        {view.name === 'videos' && (
          <FocusScreen key={`videos:${view.root.id}`}>
            <VideosPage root={view.root} filesChanged={filesChanged} onPlay={(target) => void startPlayback(target)} onBack={goBack} />
          </FocusScreen>
        )}

        {view.name === 'search' && (
          <FocusScreen>
          <SearchView
            query={query}
            onQueryChange={setQuery}
            results={results}
            videos={videoResults}
            onSelect={openDetail}
            onPlayVideo={(video) => void startPlayback(videoTarget(video))}
          />
          </FocusScreen>
        )}

        {view.name === 'grid' && (
          // On Skrin's own engine (focusEngine.tsx, round 7). Each shelf a
          // screen of its own: from Movies to TV shows lands again.
          <FocusScreen key={view.heading}>
          <GridView
            heading={gridHeading(view)}
            titles={gridTitles}
            // A whole shelf from the top bar has the bar for getting away;
            // a rail's full grid was reached from Home and goes back to it.
            showBack={!view.kind}
            onSelect={openDetail}
            onBack={goBack}
            onPlaySomething={() => somethingPool && setSomething(somethingPool)}
            onNewCollection={
              SHOW_OWN_COLLECTIONS && view.kind
                ? () => openView({ name: 'collection', id: null, kind: view.kind })
                : undefined
            }
            // Movies and TV shows pages only: search them, add their folders.
            searchable={!!view.kind}
            // Those two again: genre filters; on Movies, film series as tiles.
            shelfKind={view.kind}
            onOpenFilmSeries={(id) => openView({ name: 'filmSeries', id })}
            onLibraryChanged={() => void load()}
          />
          </FocusScreen>
        )}

        {/* On Skrin's own engine (focusEngine.tsx, round 7, F2), each a
            screen of its own: a page opened from another lands again. */}
        {view.name === 'collection' && (
          <FocusScreen key={`collection:${view.id ?? 'new'}`}>
          <CollectionPage
            key={view.id ?? 'new'}
            titles={titles}
            id={view.id}
            kind={view.kind}
            onSelect={openDetail}
            onBack={goBack}
            onSaved={(id) => setStack((s) => replace(s, { name: 'collection', id }))}
          />
          </FocusScreen>
        )}

        {view.name === 'filmSeries' && (
          <FocusScreen key={`filmSeries:${view.id}`}>
          <FilmSeriesPage
            key={view.id}
            id={view.id}
            titles={titles}
            onSelect={openDetail}
            onSelectFilm={openFilm}
            onBack={goBack}
          />
          </FocusScreen>
        )}

        {view.name === 'settings' && (
          <FocusScreen>
          <Settings
            openSection={view.section}
            onOpenRelease={openRelease}
            onPlayFile={(file) =>
              // A look at the file, not watching it: on behalf of no title.
              void startPlayback({
                path: file.path,
                label: file.file_name,
                fileId: null,
                titleId: null,
                fromStart: true,
              })
            }
            onRunSetup={() => {
              openSetup();
              setStack(navigate<View>({ name: 'home' }, { name: 'home' }, true));
            }}
          />
          </FocusScreen>
        )}

        {view.name === 'person' && (
          <FocusScreen key={`person:${view.id}`}>
          <PersonPage
            key={view.id}
            personId={view.id}
            name={view.personName}
            titles={titles}
            onSelect={openDetail}
            onBack={goBack}
          />
          </FocusScreen>
        )}

        {view.name === 'detail' && (
          // By its place in the history too: a series' page can open itself on
          // another season (what to watch before).
          <FocusScreen key={`detail:${stack.length}:${view.title.id}:${view.opts?.season ?? ''}`}>
          <TitleDetailView
            key={`${stack.length}:${view.title.id}:${view.opts?.season ?? ''}`}
            title={view.title}
            opts={view.opts}
            openSeason={view.openSeason}
            onSeason={noteSeason}
            filesChanged={filesChanged}
            onBack={goBack}
            onOpenTitle={openTitleIn}
            onOpenMissing={openMissing}
            onOpenFilm={openFilm}
            onOpenUniverse={(id, group) => openView({ name: 'universe', id, group })}
            onOpenPerson={(id, personName) => openView({ name: 'person', id, personName })}
            onPosterChosen={() => void load()}
            onLinked={(id) =>
              // The title in the stack still says "no files": read the library
              // again and show the page anew, so Play and the files appear.
              void Promise.all([listTitles(), load()])
                .then(([list]) => {
                  const fresh = list.find((row) => row.id === id);
                  if (fresh) setStack((s) => replace(s, { name: 'detail', title: fresh }));
                })
                .catch((e: unknown) => setError(userError(e)))
            }
            onFindMatch={() =>
              setStack((s) => replace(s, { name: 'settings', section: 'review' }))
            }
            onRelinked={(id) =>
              // The page it was on is the wrong title's: the right one's in its
              // place, or, unlinked, the queue where the files now wait.
              void listTitles()
                .then((list) => {
                  const right = id === null ? undefined : list.find((t) => t.id === id);
                  setStack((s) =>
                    replace(
                      s,
                      right ? { name: 'detail', title: right } : { name: 'settings', section: 'review' }
                    )
                  );
                })
                .catch((e: unknown) => setError(userError(e)))
                .finally(() => void load())
            }
            onPlayFile={(request) =>
              void startPlayback({
                ...request,
                // Explicit null means "not on behalf of this title" — a trailer
                // must not adopt or overwrite the show's track preferences.
                titleId:
                  request.titleId === undefined
                    ? (view as { title: Title }).title.id
                    : request.titleId,
              })
            }
          />
          </FocusScreen>
        )}

        {leaving && <LeaveDialog onClose={() => setLeaving(false)} />}
        {missing && (
          <MissingFile
            key={missing.fileId}
            target={missing}
            onPlay={playFound}
            onRemoved={removedMissing}
            onClose={closeMissing}
          />
        )}
        <WatchedNote />

        {something && (
          <PlaySomething
            pool={something}
            resumable={resumable}
            onPlay={(title) => void playTitle(title)}
            onClose={() => setSomething(null)}
          />
        )}
    </div>
  );
}

const navKey = (name: string) => `nav:${name}`;

/**
 * The nav bar, as its own component: a row of its own at the top of the
 * focus engine's tree, above whichever screen is up.
 */
function TopNav({
  active,
  reviewCount,
  hasUpdate,
  query,
  onType,
  onSubmitSearch,
  onNavigate,
}: {
  active: string;
  reviewCount: number;
  hasUpdate: boolean;
  query: string;
  onType: (value: string) => void;
  onSubmitSearch: () => void;
  onNavigate: (target: NavTarget) => void;
}) {
  const tv = useTvMode();
  // A game controller's LB / RB (gamepad.ts): the tab before or after the
  // open one, stopping at the ends. From a page that belongs to no tab (a
  // title's page opened from Home), counted from Home.
  useEffect(() => {
    const onTab = (e: Event) => {
      // Under the player, LB / RB are the stats panel's tabs (StatsPanel.tsx).
      if (document.querySelector('.player')) return;
      const step = (e as CustomEvent<number>).detail;
      const at = Math.max(0, NAV_ITEMS.findIndex(([name]) => name === active));
      const next = NAV_ITEMS[Math.min(NAV_ITEMS.length - 1, Math.max(0, at + step))][0];
      if (next !== active) onNavigate(next);
    };
    window.addEventListener(TAB_EVENT, onTab);
    return () => window.removeEventListener(TAB_EVENT, onTab);
  }, [active, onNavigate]);

  // A row landing on the open section (NAV-MAP, agreed 2026-10-11): Up from
  // Home's Play, from Settings' list or a section's first row is the section
  // you are in, not the button last used or the one nearest.
  const { ref, focusKey } = useFocusGroup<HTMLElement>('row', {
    focusKey: NAV_FOCUS_KEY,
    current: navKey(active),
    // The top of the page: the ring here brings the page back to it.
    pageTop: true,
  });

  // A scan is the only long-running thing the app does on its own, so it says
  // so at the end of the bar rather than interrupting anything. Otherwise that
  // spot is empty: a running title count told nobody anything they acted on.
  const scan = useScanStatus();

  return (
    <FocusProvider value={focusKey}>
      {/* `data-sticky-top`: what the one scroll rule keeps clear (focusScroll.ts). */}
      <nav className="top-nav" ref={ref} data-sticky-top="">
        <span className="brand">
          <img className="brand-icon" src="/icon.png" alt="" />
          {appName()}
        </span>
        {NAV_ITEMS.map(([name, label]) => name === 'search' && !tv ? (
          <TopSearch
            key={name}
            query={query}
            searching={active === 'search'}
            onType={onType}
            onSubmit={onSubmitSearch}
          />
        ) : (
          <FocusButton
            key={name}
            focusKey={navKey(name)}
            className={`${name === 'search' ? 'nav-search ' : ''}${active === name ? 'active' : ''}`}
            onSelect={() => onNavigate(name)}
          >
            {t(label)}
            {name === 'settings' && reviewCount > 0 && (
              <span className="nav-badge" aria-label={t('home.browse.toReview', { n: reviewCount })}>
                {reviewCount}
              </span>
            )}
            {/* Beside a count too: a library with titles to review hid it for
                good, which read as "Android has no update notice" (owner,
                2026-10-24). */}
            {name === 'settings' && hasUpdate && (
              <span className="nav-dot" aria-label={t('home.browse.newVersion')} />
            )}
          </FocusButton>
        ))}
        {/* The key list needs a control, not just the `?` key that opens it.
            A remote has no `?` to press, and a remote is the input this app is
            shaped around — so the one screen explaining how to drive it would
            otherwise be reachable only from the keyboard it is not about. */}
        <FocusButton
          className="nav-help"
          title={t('home.browse.keys')}
          onSelect={() => setShortcutsOpen(true)}
        >
          ?
        </FocusButton>
        {scan && <span className="nav-count">{scanBarWords(scan)}</span>}
      </nav>
    </FocusProvider>
  );
}

/**
 * One rail's full contents.
 *
 * A container of its own for the same reason `SearchView` is one — the shell's
 * nav resolver treats its non-nav child as "the content", and cards parented
 * directly to the shell would make it fire on every vertical move inside the
 * grid.
 *
 * It claims focus rather than relying on the shell, because arriving here
 * from a row's heading follows a press on a control now unmounted, which is
 * the silent dead end in docs/GOTCHAS.md.
 */
function GridView({
  heading,
  titles,
  showBack,
  onSelect,
  onBack,
  onPlaySomething,
  onNewCollection,
  searchable = false,
  shelfKind,
  onOpenFilmSeries,
  onLibraryChanged,
}: {
  heading: string;
  titles: Title[];
  showBack: boolean;
  onSelect: (title: Title) => void;
  onBack: () => void;
  onPlaySomething: () => void;
  /** A whole shelf's: a smart collection made from it (CollectionPage.tsx). */
  onNewCollection?: () => void;
  /** Movies / TV shows pages: a search box and "Add folder" (AddFolder.tsx). */
  searchable?: boolean;
  /** The Films or TV shows page: genre filters; on Films also the collection
   *  choice and film series as tiles (filmShelf.ts). */
  shelfKind?: 'movie' | 'series';
  onOpenFilmSeries?: (id: string) => void;
  onLibraryChanged?: () => void;
}) {
  const [query, setQuery] = useState('');
  // The Films and TV shows pages know what kind of folder is added to them.
  const { asked, note: folderNote, error: folderError, pick: pickFolder, added: folderAdded, cancel: cancelFolder } =
    useAddFolder(onLibraryChanged, shelfKind && (shelfKind === 'movie' ? 'movies' : 'tv'));
  const tv = useTvMode();
  // The TV layout's letters for the search field in the heading row.
  const onSearch = useFocusWithin('grid-search', true);
  const inHead = useFocusWithin('grid-head', true);
  const inBar = useFocusWithin(NAV_FOCUS_KEY, true);
  const [lettersWere, setLetters] = useState(false);
  const focusAfter = useFocusAfter();
  const letters = lettersOpen(lettersWere, {
    onField: onSearch,
    above: inHead || inBar,
    query,
  });
  if (letters !== lettersWere) setLetters(letters);
  // The page: its heading row, the order row and the cards, one above the other.
  const { ref, focusKey } = useNavGroup(
    { kind: 'column' },
    { focusKey: GRID_FOCUS_KEY }
  );

  const [arrangement, setArrangement] = useState<GridArrangement>({
    sort: 'added',
    unwatched: false,
    reversed: false,
  });
  useEffect(() => {
    let live = true;
    void getSetting(gridSettingKey(heading))
      .then((raw) => live && setArrangement(parseGridSetting(raw)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [heading]);
  const arrange = (next: GridArrangement) => {
    setArrangement(next);
    void setSetting(gridSettingKey(heading), formatGridSetting(next)).catch((e) => console.warn('grid: could not remember the order', e));
  };
  // Null until the shelf's own choices have been read: nothing is drawn
  // before, so a hidden tile is never shown for a moment or landed on.
  const [filters, setFilters] = useShelfFilters(shelfKind);
  const seriesNames = useSeriesNames();
  const severalFilms = useSeveralSeries();
  const listed = useMemo(() => {
    if (shelfKind) {
      return filters
        ? shelf(titles, { arrangement, filters, query, names: seriesNames, several: severalFilms })
        : { entries: [], films: 0, collections: 0 };
    }
    const found = query.trim() ? searchTitles(titles, query).map((hit) => hit.title) : titles;
    const shown = arrangeGrid(found, arrangement.sort, arrangement.unwatched, arrangement.reversed);
    return { entries: shown.map((title) => ({ title })), films: shown.length, collections: 0 };
  }, [shelfKind, filters, titles, arrangement, query, seriesNames, severalFilms]);
  const { entries } = listed;
  const ready = !shelfKind || filters !== null;
  const genres = useMemo(
    () => (shelfKind ? genreOptions(titles, filters?.genres ?? []) : []),
    [shelfKind, titles, filters]
  );

  // Land on the first tile, not on Back or the sort buttons above it.
  const first = entries[0] ? gridKey('grid', entries[0]) : GRID_FOCUS_KEY;
  useLanding(ready && (titles.length > 0 || entries.length === 0) ? first : null);

  const count =
    listed.collections === 0
      ? String(listed.films)
      : [
          ...(listed.films > 0 ? [t('home.films.countFilms', { n: listed.films })] : []),
          t('home.films.countCollections', { n: listed.collections }),
        ].join(' · ');
  const nothing = filters && filtering(filters)
    ? t(shelfKind === 'series' ? 'home.series.noneFiltered' : 'home.films.noneFiltered')
    : query.trim()
      ? t('home.browse.noMatches')
      : t('home.browse.allWatched');

  return (
    <FocusProvider value={focusKey}>
      <div className="search" ref={ref}>
        <FocusGroup
          kind="row"
          focusKey="grid-head"
          // Up from the letters, or from what they found, is back to the
          // field they type into.
          current={searchable && tv && (letters || query !== '') ? 'grid-search' : undefined}
          className="grid-head"
        >
          {showBack && (
            <FocusButton className="back-button" onSelect={onBack}>
              {t('common.back')}
            </FocusButton>
          )}
          <h2 className="grid-heading">
            {heading} <span className="muted">{ready ? count : ''}</span>
          </h2>
          {/* Within what this page shows: a genre, a collection, a shelf. */}
          {titles.length > 0 && (
            <FocusButton
              focusKey="grid-play-something"
              className="btn-secondary grid-something"
              onSelect={onPlaySomething}
            >
              {t('home.hero.something')}
            </FocusButton>
          )}
          {onNewCollection && titles.length > 0 && (
            <FocusButton
              focusKey="grid-new-collection"
              className="btn-secondary"
              onSelect={onNewCollection}
            >
              {t('home.browse.newCollection')}
            </FocusButton>
          )}
          {searchable && (
            <FocusButton
              focusKey="grid-add-folder"
              className="btn-secondary"
              title={t(
                shelfKind === 'series'
                  ? 'home.browse.addFolderTitleTv'
                  : 'home.browse.addFolderTitleMovies'
              )}
              onSelect={pickFolder}
            >
              {t('home.browse.addFolder')}
            </FocusButton>
          )}
          {searchable && (
            <FocusInput
              focusKey="grid-search"
              className="search-input grid-search"
              value={query}
              onChange={setQuery}
              placeholder={t('home.browse.searchHere')}
            />
          )}
        </FocusGroup>
        {searchable && tv && letters && (
          <FocusGroup kind="panel" focusKey="grid-letters" className="grid-letters">
            <OnScreenKeyboard
              value={query}
              onChange={setQuery}
              onDone={() => {
                if (!entries[0]) return;
                setLetters(false);
                focusAfter(gridKey('grid', entries[0]));
              }}
            />
          </FocusGroup>
        )}
        {asked && (
          <AddFolder key={asked.path} {...asked} onAdded={folderAdded} onCancel={cancelFolder} />
        )}
        {folderNote && <p className="settings-note">{folderNote}</p>}
        {folderError && <p className="leave-error">{folderError}</p>}
        {/* A row landing on the order in use (NAV-MAP, agreed 2026-10-11):
            Up from the first row of films is the order you chose. */}
        <FocusGroup
          kind="row"
          current={`grid-sort:${arrangement.sort}`}
          className="grid-controls choice-options"
          role="group"
          aria-label={t('home.browse.order')}
        >
          {GRID_SORTS.map((s) => (
            <FocusButton
              key={s.value}
              focusKey={`grid-sort:${s.value}`}
              className={`choice ${arrangement.sort === s.value ? 'chosen' : ''}`}
              title={arrangement.sort === s.value ? t('home.browse.flip') : undefined}
              onSelect={() =>
                arrange({
                  ...arrangement,
                  sort: s.value,
                  reversed: arrangement.sort === s.value ? !arrangement.reversed : false,
                })
              }
            >
              {t(s.label)}
              {arrangement.sort === s.value && (arrangement.reversed ? ' ↑' : ' ↓')}
            </FocusButton>
          ))}
          <FocusButton
            focusKey="grid-unwatched"
            className={`choice ${arrangement.unwatched ? 'chosen' : ''}`}
            onSelect={() => arrange({ ...arrangement, unwatched: !arrangement.unwatched })}
          >
            {arrangement.unwatched ? '✓ ' : ''}
            {t('home.browse.unwatched')}
          </FocusButton>
          {filters && (
            <FilmFilterControls
              filters={filters}
              genres={genres}
              onChange={setFilters}
              collections={shelfKind === 'movie'}
            />
          )}
        </FocusGroup>
        {titles.length === 0 && <p className="muted">{t('home.browse.nothing')}</p>}
        {titles.length > 0 && ready && entries.length === 0 && <p className="muted">{nothing}</p>}
        <CardGrid
          name="grid"
          entries={entries}
          onSelect={onSelect}
          onSelectCollection={onOpenFilmSeries}
          fromAboveFirst
        />
      </div>
    </FocusProvider>
  );
}

/** Search's on-screen keyboard was put away with OK: still so after Back from a result. */
let searchLettersAway = false;

/**
 * The search view needs a container of its own so the shell has exactly two
 * children. Without it the grid cards become the shell's children directly, and
 * `resolveNavHop` — which cannot tell a card from a view — would fire on every
 * vertical move inside the grid.
 */
function SearchView({
  query,
  onQueryChange,
  results,
  videos,
  onSelect,
  onPlayVideo,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  results: SearchHit[];
  videos: VideoItem[];
  onSelect: (title: Title) => void;
  onPlayVideo: (video: VideoItem) => void;
}) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: 'search-view' });
  const tv = useTvMode();
  // Arriving from the top bar puts you in the box (at a desk, the bar's own);
  // coming Back from a result puts you on that result instead (a pending
  // return wins).
  useLanding(tv ? 'search-input' : TOP_SEARCH_KEY);
  // OK on the letters puts them away; landing on the box brings them back.
  const onBox = useFocusWithin('search-input', true);
  const [done, setDone] = useState(() => searchLettersAway);
  if (done && onBox) setDone(false);
  useEffect(() => {
    searchLettersAway = done;
  }, [done]);
  const focusAfter = useFocusAfter();
  const showResults = () => {
    const first = results[0]
      ? gridKey('search', results[0])
      : videos[0]
        ? `video:${videos[0].id}`
        : null;
    if (!first) return;
    setDone(true);
    focusAfter(first);
  };

  return (
    <FocusProvider value={focusKey}>
      <div className="search" ref={ref}>
        {/* At a desk the field is in the top bar (TopSearch.tsx). The TV
            layout has the box here, with letters a remote can reach. */}
        {tv && (
          <>
            {/* Stays under the top bar while the results scroll by;
                `data-sticky-top` so the one scroll rule keeps the ring on a
                result clear of it. */}
            <div className="search-bar" data-sticky-top="">
              <FocusInput
                focusKey="search-input"
                className="search-input"
                value={query}
                onChange={onQueryChange}
                placeholder={t('home.browse.searchPlaceholder')}
              />
            </div>
            {!done && (
              <>
                <OnScreenKeyboard value={query} onChange={onQueryChange} onDone={showResults} />
                <p className="muted search-hint">{t('home.browse.searchHint')}</p>
              </>
            )}
          </>
        )}
        <CardGrid name="search" entries={results} onSelect={onSelect} />
        {videos.length > 0 && (
          <>
            <h3 className="search-videos-heading">{t('common.kind.videos')}</h3>
            <TileGrid className="videos-tiles" count={videos.length}>
              {videos.map((video) => (
                <VideoTile key={video.id} video={video} onPlay={() => onPlayVideo(video)} />
              ))}
            </TileGrid>
          </>
        )}
        {results.length === 0 && videos.length === 0 && (
          <p className="muted center">{t('home.browse.noMatches')}</p>
        )}
      </div>
    </FocusProvider>
  );
}
