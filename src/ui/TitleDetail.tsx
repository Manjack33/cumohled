/**
 * Detail page: backdrop hero, metadata, and for series the full episode list.
 *
 * Episodes the provider knows about but the library does not hold are shown
 * greyed out rather than hidden — a season with gaps should look like a season
 * with gaps, not like a shorter season.
 */
import { userError } from './errors';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { playTrailer } from './trailer';
import { useOffline } from '../net/offline';
import Art from './Art';
import DrawnPoster from './DrawnPoster';
import { drawnStyle } from './drawnColour';
import { sizedPoster } from './poster';
import FocusButton from './FocusButton';
import FocusInput from './FocusInput';
import { findMatchForLocal, renameLocalTitle } from '../metadata/api';
import { readLocalName } from '../library/localTitle';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusLeaf, useNavGroup } from './focusGroups';
import { navFocus, navFocused, useLanding } from './focusStore';
import { pageOf } from './focusScroll';
import HeavyFileNotice from './HeavyFileNotice';
import VersionDialog from './VersionDialog';
import FilesAndTitle from '../library/FilesAndTitle';
import { useChosenVersion, useTitleVersions } from './useVersions';
import { chooseVersion, pickVersion, readVersions, type Version } from '../library/versions';
import { SHOW_PLAYLISTS } from './features';
import { PlaylistDialog } from './PlaylistPicker';
import type { NewItem } from '../library/playlists';
import { useSeasonBadges } from './seasonBadges';
import {
  episodeLabel,
  firstUnwatchedEpisode,
  getProgress,
  setEpisodeWatched,
  setTitleWatched,
  setWatched,
  type EpisodeRef,
} from '../player/api';
import { resumePoint, resumeShare } from '../player/resume';
import { endsAtLabel, formatTime } from './format';
import { creditLines, secondsLeft, showStatusLine, todayString } from './aboutTitle';
import { localRating, useSystemCountry } from './ageRating';
import { useThemeMusic } from './themeMusic';
import FileInfo, { FileInfoList, useFileInfoRows } from './FileInfo';
import Card from './Card';
import { filmUnreleased } from './filmShelf';
import OtherFilmCard from './OtherFilmCard';
import { useSeriesFetch } from '../metadata/releases';
import { showCard, useScrolledMark, useWheelStep } from './useWheelStep';
import DetailColumns from './DetailColumns';
import UniverseSection from './UniverseSection';
import LinkFiles from './LinkFiles';
import type { DetailOpts, UniverseItem } from '../universes/types';
import { openingSeason } from '../universes/seasons';
import { detailEpisodeKey } from './releaseWords';
import { useUniverses } from '../universes/text';
import { seasonGroupsFor, tmdbRefOf } from '../universes/links';
import SeasonTile from './SeasonTile';
import RailTrack from './RailTrack';
import { useWatchedChanged } from './watchedActions';
import { useHoldPress } from './useHoldPress';
import { allWatched, isMarkable, today, wholeShow } from './episodeMarks';
import { isMyListKey, toggleMyList, useOnMyList } from '../library/myList';
import {
  findLocalTrailer,
  getTitleDetail,
  listExtras,
  type Extra,
  parseGenres,
  type Episode,
  type OtherFilm,
  type SeriesFilm,
  type Studio,
  type Title,
  type TitleDetail,
} from './api';
import { t } from '../i18n';
import { extraKind } from './badgeWords';

/** What a Play press on this page asks for. */
export interface PlayRequest {
  path: string;
  label: string;
  fileId: number | null;
  /** Omitted means this title; null means on behalf of no title (a trailer). */
  titleId?: number | null;
  episodeName?: string | null;
  fromStart?: boolean;
}

/** "Identify / Edit metadata" played a file: the player took the page's place, and the dialog opens again on the way back. */
let reopenIdentify: { titleId: number; row: string } | null = null;

interface Props {
  title: Title;
  onPlayFile: (request: PlayRequest) => void;
  onBack: () => void;
  /**
   * A title kept without a match was sent back to Needs attention; the page
   * it was on no longer exists. Opens the review queue in its place.
   */
  onFindMatch?: () => void;
  /** "Identify / Edit metadata" linked the files to another title (its id) or unlinked them all (null). */
  onRelinked?: (titleId: number | null) => void;
  /**
   * Changes when a file was relinked or taken out (MissingFile.tsx): the page
   * reads itself again, so Play names what is there now (GitHub #33).
   */
  filesChanged?: number;
  /** Another title's page: a film of the same collection. */
  onOpenTitle?: (title: Title, opts?: DetailOpts) => void;
  /** A work of a universe the library does not hold: the shell fetches it and opens this same page for it. */
  onOpenMissing?: (item: UniverseItem, opts?: DetailOpts) => void;
  /** A film of the same collection not in the library: opened the same way. */
  onOpenFilm?: (film: OtherFilm) => void;
  /** Reached from a universe: the season to open on, and the group whose colours the season tabs take. */
  opts?: DetailOpts;
  /** The season the page was showing when its tab was left: opened on again. */
  openSeason?: number;
  /** The season shown, as it changes. */
  onSeason?: (season: number) => void;
  /** A universe, with one of its groups chosen. */
  onOpenUniverse?: (universeId: string, groupId: string) => void;
  /** A cast member's page, by TMDB's id. */
  onOpenPerson?: (personId: string, name: string) => void;
  /** A poster was chosen: the library's cards show it too. */
  onPosterChosen?: () => void;
  /** Files were linked to this title (its id): the shell reads the library again and shows the page anew. */
  onLinked?: (titleId: number) => void;
}

/**
 * Stable keys, so the ring can be aimed at this page and land somewhere useful.
 *
 * `DETAIL_FIRST_EPISODE_KEY` names the episode **row**, an area of
 * controls: arriving lands on its play area. It must stay on a row the library
 * holds — a missing episode has nothing to land on — which is why
 * `firstOwnedId` below picks a playable one.
 */
const DETAIL_FOCUS_KEY = 'detail-root';
const DETAIL_PLAY_KEY = 'detail-play';
const DETAIL_LIST_KEY = 'detail-my-list';
const DETAIL_VERSION_KEY = 'detail-version';
const DETAIL_LINK_KEY = 'detail-link-files';
const DETAIL_FIRST_EPISODE_KEY = 'detail-first-episode';

/**
 * The page is a column of areas, top to bottom, on Skrin's own engine
 * (focusModel.ts, round 7): Back, the buttons under the title (a row landing
 * on Play), Media info, what to watch before beside the universe buttons (one
 * area: Left and Right cross between them, DetailColumns.tsx; on a narrow
 * window, one above the other), the collection, the extras,
 * the season tiles of a series (a row landing on the season shown; each tile
 * is followed by its own "Mark watched" symbol), the episode list (each
 * episode a row of play, watched and file details) and last the cast (owner,
 * 2026-12-02). Up and Down go from area to area in that order, never to
 * whatever is nearest (NAV-MAP, agreed 2026-10-11): Down from Back is Play.
 * Left and Right leave no area of the page.
 */
const DETAIL_BACK_KEY = 'detail-back';
const DETAIL_ACTIONS_KEY = 'detail-actions';
const RENAME_INPUT_KEY = 'detail-rename-input';
const RENAME_BUTTON_KEY = 'detail-rename-button';
const DETAIL_SEASONS_KEY = 'detail-seasons';
const DETAIL_EPISODES_KEY = 'detail-episodes';
/** A file called only by what it is (`-featurette`) is named after its group. */
const extraName = (extra: Extra) => (extra.name === extra.kind ? extraKind(extra.kind) : extra.name);

/** Between the buttons and the episodes: the film's series and the extras; the cast is last. */
const DETAIL_COLLECTION_KEY = 'detail-collection';
const COLLECTION_TRACK = '.rail-track';
const DETAIL_CAST_KEY = 'detail-cast';
const DETAIL_EXTRAS_KEY = 'detail-extras';
const DETAIL_FILE_KEY = 'detail-file';
const seasonKey = (s: number) => `detail-season:${s}`;

/** Stable while the detail loads, so the badges do not rebuild for nothing. */
const NO_STUDIOS: Studio[] = [];

function runtimeLabel(mins: number | null): string {
  if (!mins) return '';
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

/**
 * How far into an episode the resume point sits, as a percentage — or null when
 * there is nothing worth drawing.
 *
 * A watched episode never shows a bar: the tick already says so, and a finished
 * file can hold any position at all (marking one watched by hand leaves whatever
 * position it had). Under 1% is a stray press rather than progress.
 */
function progressPercent(episode: Episode): number | null {
  if (episode.watched) return null;
  const { position_secs: position, duration_secs: total } = episode;
  if (!position || !total || total <= 0) return null;
  const pct = (position / total) * 100;
  return pct >= 1 ? Math.min(pct, 100) : null;
}

/** The films of one series, held or not, in a sideways row: the wheel turns it a
 *  card at a time, as it does "what to watch before"; the ring scrolls it by itself. */
function FilmSeries({
  films,
  currentId,
  onOpenTitle,
  onOpenFilm,
}: {
  films: SeriesFilm[];
  currentId: number;
  onOpenTitle?: (title: Title) => void;
  onOpenFilm?: (film: OtherFilm) => void;
}) {
  const section = useRef<HTMLElement>(null);
  const keys = films.map((film) =>
    'held' in film ? `detail-collection:${film.held.id}` : `detail-collection:m${film.other.tmdb_id}`
  );
  const here = films.findIndex((film) => ('held' in film ? film.held.id : film.other.title_id) === currentId);
  // The row opens turned to this film, and again when films join it; not under
  // a ring already in it. A ring Back returns to a card is shown after this.
  const listed = keys.join();
  useLayoutEffect(() => {
    const track = section.current?.querySelector<HTMLElement>(COLLECTION_TRACK);
    if (!track || here < 0 || navFocused()?.startsWith(`${DETAIL_COLLECTION_KEY}:`)) return;
    showCard(track, here);
  }, [listed]); // eslint-disable-line react-hooks/exhaustive-deps
  useWheelStep(section, COLLECTION_TRACK, true);
  useScrolledMark(section, COLLECTION_TRACK, true);
  return (
    <section ref={section} className="detail-collection">
      <h2 className="cast-heading">{t('detail.moreInSeries')}</h2>
      <FocusGroup
        kind="row"
        focusKey={DETAIL_COLLECTION_KEY}
        // Arriving from above or below lands on this film, where the row stands.
        current={keys[here]}
        className="rail-track"
      >
        {films.map((film, i) => {
          if ('held' in film) {
            return (
              <Card
                key={film.held.id}
                title={film.held}
                focusKey={keys[i]}
                note={film.held.id === currentId ? t('detail.thisFilm') : null}
                onSelect={(other) => (other.id === currentId ? undefined : onOpenTitle?.(other))}
              />
            );
          }
          const { other } = film;
          const current = other.title_id === currentId;
          return (
            <OtherFilmCard
              key={`m${other.tmdb_id}`}
              film={other}
              focusKey={keys[i]}
              note={current ? t('detail.thisFilm') : null}
              onSelect={current ? undefined : onOpenFilm}
            />
          );
        })}
      </FocusGroup>
    </section>
  );
}

export default function TitleDetailView({
  title,
  onPlayFile,
  onBack,
  onFindMatch,
  onRelinked,
  filesChanged = 0,
  onOpenTitle,
  onOpenMissing,
  onOpenFilm,
  onOpenUniverse,
  opts,
  openSeason,
  onSeason,
  onOpenPerson,
  onPosterChosen,
  onLinked,
}: Props) {
  /**
   * A title kept without a match (`provider = 'local'`, local_title.rs): its
   * name and year are the person's, so they can change them here, and send it
   * back to Needs attention to be matched after all.
   */
  const isLocal = title.provider === 'local';
  /** The name and year as renamed on this page, until the list is read again. */
  const [named, setNamed] = useState<{ title: string; year: number | null } | null>(null);
  const name = named?.title ?? title.title;
  const year = named ? named.year : title.year;
  const [renaming, setRenaming] = useState<{ name: string; year: string } | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  /** "Link files" is open (a work without files, matched by hand). */
  const [linkOpen, setLinkOpen] = useState(false);
  const canLink = Boolean(onLinked) && title.file_count === 0 && title.provider === 'tmdb';
  const [detail, setDetail] = useState<TitleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const universes = useUniverses();
  const [season, setSeason] = useState<number | null>(null);
  const seasonPicked = useRef(false);
  /** The group each season belongs to in the universes: its colour tints the season tab. */
  const seasonGroups = useMemo(() => {
    const ref = tmdbRefOf(title);
    return ref?.type === 'tv'
      ? seasonGroupsFor(ref.id, universes, opts)
      : new Map<number, { color: string; groupName: string }>();
  }, [title.provider, title.provider_id, title.kind, opts?.universeId, opts?.groupId, universes]); // eslint-disable-line react-hooks/exhaustive-deps
  const [trailerPath, setTrailerPath] = useState<string | null>(null);
  /** Extras kept beside the files (extras.rs), read from disk. */
  const [extras, setExtras] = useState<Extra[]>([]);
  /** A YouTube trailer plays in Skrin (or the YouTube app), not the browser. */
  /** For a series: the episode the Play button will actually start. */
  const [nextUp, setNextUp] = useState<EpisodeRef | null>(null);
  /** For a series: whether that has been asked yet — see the landing below. */
  const [nextUpAsked, setNextUpAsked] = useState(false);

  // Land on the primary action. That is Play for a film, and Play for a series
  // too now that it names the episode it will start; only a series with nothing
  // to continue falls back to the episode list. Landing on Back instead — the
  // first control in the markup — would be technically navigable and useless.
  //
  // The old test was `detail?.movie_path`, which is set for a *series* as well
  // (it is the largest file), so the series branch was unreachable.
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: DETAIL_FOCUS_KEY });
  // Keep everything on this computer: nothing here reaches YouTube. (TMDB's
  // "More like this" is no longer shown at all, 2026-12-02; the data is still read.)
  const offline = useOffline() !== false;

  // Back until the page is read, then Play — again for as long as the person
  // has not pressed anything (focusStore.ts `useLanding`). For a series it
  // waits for the next episode too: Play only exists once that is known, and
  // on a slow box it came after the episode list, so the page had already
  // landed on the first episode (owner, 2026-10-09). A series with nothing to
  // continue lands on its episodes.
  const ready = Boolean(detail) && (title.kind !== 'series' || nextUpAsked);
  // Opened on one episode (a release list): its row, while its season shows.
  const asked =
    opts?.episode === undefined
      ? undefined
      : detail?.episodes.find(
          (e) => e.season === opts.season && e.episode === opts.episode && isMarkable(e, today())
        );
  const askedKey = asked ? detailEpisodeKey(asked.season, asked.episode) : null;
  useLanding(
    !ready
      ? DETAIL_BACK_KEY
      : askedKey && season === asked?.season
        ? askedKey
        : title.kind === 'series' && !nextUp
        ? DETAIL_EPISODES_KEY
        : DETAIL_ACTIONS_KEY
  );

  /** Raised when Identify / Edit metadata moved some files: the page reads itself again. */
  const [reread, setReread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getTitleDetail(title.id)
      .then((result) => {
        if (cancelled) return;
        setDetail(result);
        // Default to the first season that actually has files.
        const owned = result.episodes.filter((e) => e.file_path);
        const wanted = result.episodes.some((e) => e.season === openSeason)
          ? openSeason
          : opts?.season === undefined
            ? undefined
            : openingSeason(result.episodes, opts.season, opts.seasonTo);
        if (wanted !== undefined) {
          // Opened on a season left, or a universe's: stay there, whatever Play continues in.
          seasonPicked.current = true;
          setSeason(wanted);
        } else {
          setSeason((owned[0] ?? result.episodes[0])?.season ?? null);
        }
      })
      .catch((e) => !cancelled && setError(userError(e)));
    return () => {
      cancelled = true;
    };
  }, [title.id, title.file_count, reread, filesChanged]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Which episode Play means, for a series.
   *
   * Asked of the database rather than derived from `detail.episodes`, because
   * that list comes from the metadata provider: a title matched with no episode
   * data would leave it empty while the files sit on disk perfectly playable.
   * Re-read after a watched toggle, since marking an episode seen changes the
   * answer.
   */
  useEffect(() => {
    if (title.kind !== 'series') return;
    let cancelled = false;
    firstUnwatchedEpisode(title.id)
      .then((found) => !cancelled && setNextUp(found))
      .catch((e) => console.warn('next episode lookup failed', e))
      // Failed or not, the page lands: on the episode list if there is no Play.
      .finally(() => !cancelled && setNextUpAsked(true));
    return () => {
      cancelled = true;
    };
  }, [title.id, title.kind, detail]);

  /**
   * What Play starts: the next episode for a series, the file for a film. The
   * label names the episode so a press is never a surprise.
   */
  const versionsHere = useTitleVersions(title.id, detail);
  const { versions, chosen } = useChosenVersion(
    title.kind === 'series'
      ? nextUp
        ? versionsHere.groups.get(`${nextUp.season}:${nextUp.episode}`)
        : undefined
      : versionsHere.groups.get('film'),
    versionsHere.choice,
    versionsHere.screen
  );
  const [versionsOpen, setVersionsOpen] = useState(false);
  /** "Identify / Edit metadata" is up (FilesAndTitle.tsx), the poster choice in it. */
  const [wrongOpen, setWrongOpen] = useState(() => reopenIdentify?.titleId === title.id);
  /** The dialog's row a Play was pressed on, to land there on the way back. */
  const [identifyRow] = useState(() =>
    reopenIdentify?.titleId === title.id ? reopenIdentify.row : null
  );
  useEffect(() => {
    reopenIdentify = null;
  }, []);
  // A tile on this page marked watched (the series of films, this one among
  // them): the page is read again, on the season shown.
  useWatchedChanged(async () => {
    try {
      setDetail(await getTitleDetail(title.id));
    } catch (e) {
      setError(userError(e));
    }
  });
  // The film's series may not be listed yet: none of it held, or added since the last check.
  useSeriesFetch(detail?.title.kind === 'movie' ? detail.title.collection_id : null, () => {
    getTitleDetail(title.id)
      .then(setDetail)
      .catch((e: unknown) => console.warn('film series: page not read again', e));
  });
  const posterChosen = useCallback(async () => {
    try {
      setDetail(await getTitleDetail(title.id));
    } catch (e) {
      setError(userError(e));
    }
    onPosterChosen?.();
  }, [title.id, onPosterChosen]);
  const { setChoice } = versionsHere;
  const pickedVersion = useCallback(
    (v: Version) => {
      setChoice({ path: v.path, key: v.key });
      void chooseVersion(title.id, v.path, v.key).catch((e) =>
        console.warn('version choice not kept', e)
      );
    },
    [title.id, setChoice]
  );

  const primary = useMemo((): (PlayRequest & { what: string }) | null => {
    // A film or episode here more than once: the version picked (versions.ts).
    const file = chosen ? { path: chosen.path, fileId: chosen.file_id } : null;
    if (title.kind === 'series') {
      if (!nextUp) return null;
      const code = `S${String(nextUp.season).padStart(2, '0')}E${String(nextUp.episode).padStart(2, '0')}`;
      return {
        path: file?.path ?? nextUp.path,
        label: episodeLabel(name, nextUp.season, nextUp.episode),
        fileId: file?.fileId ?? nextUp.file_id,
        episodeName: nextUp.name,
        what: ` ${code}`,
      };
    }
    if (!detail?.movie_path) return null;
    return {
      path: file?.path ?? detail.movie_path,
      label: name,
      fileId: file?.fileId ?? detail.movie_file_id,
      what: '',
    };
  }, [title.kind, name, nextUp, detail, chosen]);
  /** The file a film's Media info describes: the version Play would start. */
  const filmFileId = primary?.fileId ?? detail?.movie_file_id ?? null;

  /**
   * An episode row's Play: where that episode is here more than once, the
   * version with the words picked last time, else the one that fits the screen.
   */
  const playEpisode = useCallback(
    async (request: PlayRequest, season: number, episode: number) => {
      const files = versionsHere.groups.get(`${season}:${episode}`);
      if (files) {
        const v = pickVersion(await readVersions(files), versionsHere.choice, versionsHere.screen);
        if (v) {
          onPlayFile({ ...request, path: v.path, fileId: v.file_id });
          return;
        }
      }
      onPlayFile(request);
    },
    [versionsHere, onPlayFile]
  );

  /**
   * Where that would resume, by the player's own rule — so "Resume 1:02:14"
   * is what the player then does, and "Play from start" is only offered when
   * there is something to start over from.
   */
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  /** Or the share of the file, when only that is known here. */
  const [resumeAtShare, setResumeAtShare] = useState<number | null>(null);
  const primaryFileId = primary?.fileId ?? null;
  useEffect(() => {
    if (primaryFileId === null) return;
    let cancelled = false;
    const read = () =>
      getProgress(primaryFileId)
        .then((progress) => {
          if (cancelled) return;
          setResumeAt(resumePoint(progress));
          setResumeAtShare(resumeShare(progress));
        })
        .catch((e) => console.warn('resume lookup failed', e));
    void read();
    return () => {
      cancelled = true;
    };
  }, [primaryFileId]);

  /**
   * "Ends at 22:47": when what Play starts would finish if started now, from
   * where it would resume. Moved on each minute while the page is open.
   */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const playMins =
    (title.kind === 'series'
      ? detail?.episodes.find((e) => nextUp && e.season === nextUp.season && e.episode === nextUp.episode)
          ?.runtime_mins
      : null) ?? title.runtime_mins;
  const left = primary ? secondsLeft(playMins, resumeAt, resumeAtShare) : null;
  const endsAt = left !== null ? endsAtLabel(0, left, now) : null;

  // Another season can have more or less above the tiles (what to watch
  // before): the tiles, with the ring or the pointer on one, stay where they
  // are on screen.
  const tilesAt = useRef<number | null>(null);
  const seasonTiles = () => ref.current?.querySelector<HTMLElement>('.season-tiles') ?? null;
  const pickSeason = (s: number) => {
    seasonPicked.current = true;
    tilesAt.current = s === season ? null : (seasonTiles()?.getBoundingClientRect().top ?? null);
    setSeason(s);
  };
  useLayoutEffect(() => {
    const was = tilesAt.current;
    tilesAt.current = null;
    const tiles = seasonTiles();
    const page = tiles && pageOf(tiles);
    if (was === null || !tiles || !page) return;
    const box = tiles.getBoundingClientRect();
    // A page at its top stays there while the tiles are still whole in it.
    if (page.scrollTop > 0 || box.bottom > page.getBoundingClientRect().bottom) {
      page.scrollTop += box.top - was;
    }
  }, [season]); // eslint-disable-line react-hooks/exhaustive-deps

  // For the tab to come back to this season (tabMemory.ts).
  useEffect(() => {
    if (season !== null) onSeason?.(season);
  }, [season, onSeason]);

  const seasons = useMemo(() => {
    if (!detail) return [];
    // Specials (season 0) last: they are extras, and first in the row they
    // were the first thing a remote landed on.
    return [...new Set(detail.episodes.map((e) => e.season))].sort(
      (a, b) => Number(a === 0) - Number(b === 0) || a - b
    );
  }, [detail]);

  /**
   * Open on the season Play would continue in. The list used to open on the
   * first season whatever you were watching, so Play said S04E05 above a list
   * of season one. Only on arrival: marking a season watched moves the next
   * episode on, and the list must not jump to another season under the
   * remote because of it — nor after a season tab has been pressed.
   */
  const nextUpSeason = nextUp?.season ?? null;
  useEffect(() => {
    if (nextUpSeason === null || seasonPicked.current) return;
    seasonPicked.current = true;
    setSeason(nextUpSeason);
  }, [nextUpSeason]);

  const visibleEpisodes = useMemo(
    () => detail?.episodes.filter((e) => e.season === season) ?? [],
    [detail, season]
  );

  /**
   * What + Playlist adds (LOCAL-MEDIA.md phase 5): the film, or the episodes
   * of the season shown that are here, in order. A single episode is added
   * by the "+" on its row, or from the player.
   */
  const playlistItems = useMemo((): NewItem[] => {
    if (title.kind === 'series') {
      return visibleEpisodes.flatMap((e) =>
        e.file_id !== null && e.file_path ? [{ path: e.file_path, file_id: e.file_id }] : []
      );
    }
    return detail?.movie_path ? [{ path: detail.movie_path, file_id: detail.movie_file_id }] : [];
  }, [title.kind, visibleEpisodes, detail]);
  /** The playlist dialog, open for these items: the page's, or one episode's. */
  const [playlistFor, setPlaylistFor] = useState<{ items: NewItem[]; what: string } | null>(null);
  const seasonWords =
    season === 0 ? t('detail.specialsWord') : t('detail.seasonWord', { n: season ?? '' });
  const [playlistNote, setPlaylistNote] = useState<string | null>(null);

  /**
   * Look for a trailer file on disk, anchored on any video we hold for this
   * title — trailers live beside the media, so without a file there is nowhere
   * to look.
   */
  const anchorPath = detail?.movie_path ?? detail?.episodes.find((e) => e.file_path)?.file_path ?? null;
  useEffect(() => {
    if (!anchorPath) return;

    let cancelled = false;
    findLocalTrailer(anchorPath)
      .then((found) => !cancelled && setTrailerPath(found))
      .catch((e) => console.warn('local trailer lookup failed', e));
    listExtras(anchorPath)
      .then((found) => !cancelled && setExtras(found))
      .catch((e) => console.warn('extras lookup failed', e));

    return () => {
      cancelled = true;
    };
  }, [anchorPath]);

  // The show's or film's tune, when Settings → Playback → Theme music is on.
  useThemeMusic(anchorPath);

  /**
   * Flip the watched flag, then re-read the whole detail rather than patching
   * the row in place. One file can back both an episode row and the movie
   * entry, so a local patch would update one of them and leave the other
   * disagreeing with the database.
   */
  const toggleWatched = useCallback(
    async (fileId: number, watched: boolean) => {
      try {
        await setWatched(fileId, watched);
        const fresh = await getTitleDetail(title.id);
        setDetail(fresh);
        // Home re-reads Continue Watching whenever it is shown, so there is
        // nothing to notify here — see the effect in Browse.tsx.
      } catch (e) {
        setError(userError(e));
      }
    },
    [title.id]
  );

  /**
   * The episodes of each season a mark reaches, files or none (episodeMarks.ts),
   * for the season tiles' tick: marking a season caught up on elsewhere used to
   * take a press per episode.
   */
  const day = today();
  const markableBySeason = useMemo(() => {
    const map = new Map<number, Episode[]>();
    for (const e of detail?.episodes ?? []) {
      if (!isMarkable(e, day)) continue;
      const list = map.get(e.season);
      if (list) list.push(e);
      else map.set(e.season, [e]);
    }
    return map;
  }, [detail, day]);
  /** Mark through the library (work_watched.rs), then read the page again. */
  const mark = useCallback(
    async (change: () => Promise<unknown>) => {
      try {
        await change();
        setDetail(await getTitleDetail(title.id));
      } catch (e) {
        setError(userError(e));
      }
    },
    [title.id]
  );
  const markSeason = (s: number) => {
    const watched = !allWatched(markableBySeason.get(s) ?? []);
    return mark(() => setTitleWatched(title.id, { from: s, to: s, includeUnowned: true }, watched));
  };

  // A film's badges describe its file; a series' describe the season on
  // screen, which opens on the one Play continues in (see seasonBadges.ts).
  const studios = detail?.studios ?? NO_STUDIOS;
  const seasonBadges = useSeasonBadges(title.id, title.kind === 'series' ? season : null, studios);

  const ownedCount = detail?.episodes.filter((e) => e.file_path).length ?? 0;
  const watchedCount = detail?.episodes.filter((e) => e.file_path && e.watched).length ?? 0;

  /** Every episode of the show, one way or the other, files or none. */
  const showList = wholeShow(detail?.episodes ?? [], day);
  const showWatched = allWatched(showList);
  const markShow = () =>
    mark(() => setTitleWatched(title.id, { includeUnowned: true }, !showWatched));

  // The landing spot for a series: the first episode in the visible season that
  // is actually playable. A row with no file can be marked but not played, and
  // one not aired yet takes no ring at all.
  const firstOwnedId = visibleEpisodes.find((e) => e.file_path)?.id ?? null;
  const anyRow = visibleEpisodes.some((e) => isMarkable(e, day));

  // Artwork comes from the freshly fetched row once it arrives: the title in
  // props is a snapshot from the rail, and may predate the artwork cache
  // filling in.
  const shown = detail?.title ?? title;
  /** The system's own country's age rating, or nothing (ageRating.ts). */
  const country = useSystemCountry();
  const rating = localRating(detail?.about.certifications, country);
  const startRename = useCallback(() => {
    setRenameError(null);
    setRenaming({ name, year: year ? String(year) : '' });
  }, [name, year]);
  // Into the name field once it is drawn, the way a remote would expect.
  // Only when the form opens, not at every keystroke in it.
  // Back on Rename when it closes. Both as the change is drawn: the field
  // and the button are registered by then (focusStore.ts).
  const renamingOpen = renaming !== null;
  const wasRenaming = useRef(false);
  useLayoutEffect(() => {
    if (renamingOpen) navFocus(RENAME_INPUT_KEY);
    else if (wasRenaming.current) navFocus(RENAME_BUTTON_KEY);
    wasRenaming.current = renamingOpen;
  }, [renamingOpen]);
  const endRename = useCallback(() => {
    setRenaming(null);
    setRenameError(null);
  }, []);
  const saveRename = useCallback(async () => {
    if (!renaming) return;
    const read = readLocalName(renaming.name, renaming.year);
    if (typeof read === 'string') {
      setRenameError(read);
      return;
    }
    try {
      await renameLocalTitle(title.id, read.name, read.year);
      setNamed({ title: read.name, year: read.year });
      endRename();
    } catch (e) {
      setRenameError(userError(e));
    }
  }, [renaming, title.id, endRename]);
  const sendToFindMatch = useCallback(async () => {
    try {
      await findMatchForLocal(title.id);
      onFindMatch?.();
    } catch (e) {
      setError(userError(e));
    }
  }, [title.id, onFindMatch]);

  // The row under the title always has My list, so it always has somewhere
  // to land; Play is the current item once it exists.
  const listed = useOnMyList(title.id);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isMyListKey(e)) return;
      e.preventDefault();
      void toggleMyList(title.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [title.id]);

  return (
    <FocusProvider value={focusKey}>
      <div className="detail" ref={ref}>
        <Art
          className="detail-backdrop"
          screenRem="window"
          local={shown.backdrop_path}
          remote={shown.backdrop_url}
          fallback={<div className="detail-backdrop drawn-backdrop" style={drawnStyle(shown.title, shown.year)} />}
        />
        <div className="detail-scrim" />

        {/* Sticky under the top bar while the page scrolls by (T25):
            `stickyTop` marks it for the one scroll rule to keep the ring
            clear of (focusScroll.ts), measured, never a constant. */}
        <FocusButton focusKey={DETAIL_BACK_KEY} className="back-button" stickyTop onSelect={onBack}>
          {t('common.back')}
        </FocusButton>

        <div className="detail-body">
          <div className="detail-head">
            <Art
              className="detail-poster"
              screenRem={11.875}
              local={shown.poster_path}
              remote={sizedPoster(shown.poster_url, 'w780')}
              fallback={<DrawnPoster className="detail-poster" title={shown.title} year={shown.year} />}
            />
            <div className="detail-info">
              <h1>{name}</h1>
              <div className="detail-meta">
                {/* The age rating boxed, as a disc case or a TV guide shows
                    it, so it reads as a rating rather than one more word. */}
                {rating && (
                  <span className="detail-cert" aria-label={t('detail.rated', { rating })}>
                    {rating}
                  </span>
                )}
                {[
                  year,
                  runtimeLabel(title.runtime_mins),
                  endsAt ? t('detail.endsAt', { time: endsAt }) : null,
                  title.kind === 'series' ? t('detail.inLibrary', { n: ownedCount }) : null,
                  title.kind === 'series' && watchedCount > 0
                    ? t('detail.watchedCount', { n: watchedCount })
                    : null,
                  parseGenres(title.genres).join(', ') || null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {/* Scores, each named by where it comes from: IMDb's from
                    its own ratings file, TMDB's from its users. */}
                {shown.imdb_rating ? (
                  <span className="detail-score">
                    <span className="detail-score-source imdb">IMDb</span> {/* i18n-ignore */}
                    {shown.imdb_rating.toFixed(1)}
                  </span>
                ) : null}
                {title.rating ? (
                  <span className="detail-score">
                    <span className="detail-score-source tmdb">TMDB</span> {/* i18n-ignore */}
                    {title.rating.toFixed(1)}
                  </span>
                ) : null}
              </div>
              {title.overview && <p className="detail-overview">{title.overview}</p>}
              {/* Descriptions kept from Wikipedia are CC BY-SA, which asks for
                  a credit where they are shown. */}
              {title.overview && title.provider === 'wikidata' && (
                <p className="detail-credit muted">{t('detail.wikipedia')}</p>
              )}
              {detail &&
                [
                  ...creditLines(detail.about, title.kind),
                  ...(title.kind === 'series' ? [showStatusLine(detail.about, todayString())] : []),
                ]
                  .filter(Boolean)
                  .map((line) => (
                    <p className="detail-crew" key={line}>
                      {line}
                    </p>
                  ))}

              <FocusGroup
                kind="row"
                focusKey={DETAIL_ACTIONS_KEY}
                current={primary ? DETAIL_PLAY_KEY : canLink ? DETAIL_LINK_KEY : DETAIL_LIST_KEY}
                // The page as near its top as keeps the row in sight: the
                // title, its picture and its overview with it.
                pageTop
                className="detail-actions"
              >
                {renaming ? (
                  <>
                    <FocusInput
                      focusKey={RENAME_INPUT_KEY}
                      className="detail-rename-input"
                      value={renaming.name}
                      onChange={(v) => setRenaming({ ...renaming, name: v })}
                      onEnter={() => void saveRename()}
                      placeholder={t('detail.name')}
                    />
                    <FocusInput
                      className="detail-rename-input detail-rename-year"
                      value={renaming.year}
                      onChange={(v) => setRenaming({ ...renaming, year: v })}
                      onEnter={() => void saveRename()}
                      placeholder={t('detail.year')}
                    />
                    <FocusButton
                      className="btn-primary"
                      onSelect={() => void saveRename()}
                    >
                      {t('common.save')}
                    </FocusButton>
                    <FocusButton className="btn-secondary" onSelect={endRename}>
                      {t('common.cancel')}
                    </FocusButton>
                  </>
                ) : (
                  <>
                {/* A series and a film need different questions asked.
                    `detail.movie_path` is the largest file by size, which for a
                    series is whichever episode happens to be biggest — often a
                    feature-length finale. Play has to mean "carry on with this
                    show", and it says which episode so a press is never a
                    surprise. */}
                {primary && (
                  <FocusButton
                    focusKey={DETAIL_PLAY_KEY}
                    className="btn-primary"
                    onSelect={() => onPlayFile(primary)}
                  >
                    {resumeAt !== null
                      ? t('detail.resumeFrom', { what: primary.what, time: formatTime(resumeAt) })
                      : resumeAtShare !== null
                        ? t('detail.resumeAt', { what: primary.what, percent: Math.round(resumeAtShare * 100) })
                        : t('detail.play', { what: primary.what })}
                  </FocusButton>
                )}
                {primary && (resumeAt !== null || resumeAtShare !== null) && (
                  <FocusButton
                    className="btn-secondary"
                    onSelect={() => onPlayFile({ ...primary, fromStart: true })}
                  >
                    {t('detail.fromStart')}
                  </FocusButton>
                )}
                {/* A work from a universe that holds no files: match some of
                    the library's files to it by hand (LinkFiles.tsx). */}
                {canLink && (
                  <FocusButton
                    focusKey={DETAIL_LINK_KEY}
                    className="btn-primary"
                    onSelect={() => setLinkOpen(true)}
                  >
                    {t('universes.link.button')}
                  </FocusButton>
                )}
                {/* The same film or episode in more than one file: which one
                    Play uses, by its words, and the list to pick another. */}
                {primary && chosen && versions.length > 1 && (
                  <FocusButton
                    focusKey={DETAIL_VERSION_KEY}
                    className="btn-secondary"
                    label={t('detail.versionLabel', { words: chosen.words })}
                    onSelect={() => setVersionsOpen(true)}
                  >
                    {t('detail.version', { key: chosen.key })}
                  </FocusButton>
                )}

                {/* Beside Play: keeping it for later is decided on the same
                    look as playing it now. L does the same from anywhere on
                    the page. */}
                <FocusButton
                  focusKey={DETAIL_LIST_KEY}
                  className={`btn-secondary ${listed ? 'on-list' : ''}`}
                  onSelect={() => void toggleMyList(title.id)}
                >
                  {t(listed ? 'detail.onList' : 'detail.addList')}
                </FocusButton>

                {/* Series get their watched toggle per episode, on the rows.
                    A film is a single file, so this is the only place it can
                    go — and it is what makes "watched" correctable when a
                    stopped playback never reached the completion threshold. */}
                {title.kind !== 'series' && detail && (primary?.fileId != null || !detail.movie_path) &&
                  // Not out and without a file, there is nothing to have
                  // watched; a mark already there can still be taken off.
                  (detail.movie_path || detail.movie_watched ||
                    !filmUnreleased(detail.about.collection, title.id, year, new Date().getFullYear())) && (
                  <FocusButton
                    className={`btn-secondary ${detail.movie_watched ? 'watched-on' : ''}`}
                    onSelect={() =>
                      void (primary?.fileId != null
                        ? toggleWatched(primary.fileId, !detail.movie_watched)
                        : mark(() =>
                            setTitleWatched(title.id, { includeUnowned: true }, !detail.movie_watched)
                          ))
                    }
                  >
                    {t(detail?.movie_watched ? 'detail.watched' : 'home.menu.watch')}
                  </FocusButton>
                )}

                {title.kind === 'series' && showList.length > 0 && (
                  <FocusButton
                    className={`btn-secondary ${showWatched ? 'watched-on' : ''}`}
                    onSelect={() => void markShow()}
                  >
                    {t(showWatched ? 'detail.showWatched' : 'home.menu.watchShow')}
                  </FocusButton>
                )}

                {/* A local file always wins: no ads, no network, and it plays
                    through the same mpv pipeline as everything else. */}
                {trailerPath && (
                  <FocusButton
                    className="btn-secondary"
                    onSelect={() =>
                      // fileId and titleId are both null on purpose. A trailer
                      // is ephemeral: no resume point, no Continue Watching
                      // row, and no writing this file's audio/subtitle choice
                      // into the show's remembered languages.
                      onPlayFile({ path: trailerPath, label: t('detail.trailerLabel', { title: title.title }), fileId: null, titleId: null })
                    }
                  >
                    {t('detail.trailer')}
                  </FocusButton>
                )}

                {/* YouTube's own player: the YouTube app on Android, the
                    embed in Skrin's overlay on Windows, the browser elsewhere
                    and whenever YouTube refuses (trailer.ts). */}
                {!trailerPath && shown.trailer_key && !offline && (
                  <FocusButton
                    className="btn-secondary"
                    onSelect={() => void playTrailer(shown.trailer_key as string, title.title)}
                  >
                    {t('detail.trailer')}
                  </FocusButton>
                )}

                {/* Kept without a match: the name is the person's to change,
                    and the match can still be found (LOCAL-MEDIA.md phase 3). */}
                    {isLocal && (
                      <FocusButton
                        focusKey={RENAME_BUTTON_KEY}
                        className="btn-secondary"
                        onSelect={startRename}
                      >
                        {t('detail.rename')}
                      </FocusButton>
                    )}
                    {isLocal && (
                      <FocusButton
                        className="btn-secondary"
                        onSelect={() => void sendToFindMatch()}
                      >
                        {t('detail.findMatch')}
                      </FocusButton>
                    )}

                    {SHOW_PLAYLISTS && playlistItems.length > 0 && (
                      <FocusButton
                        className="btn-secondary"
                        onSelect={() =>
                          setPlaylistFor({
                            items: playlistItems,
                            what:
                              title.kind !== 'series'
                                ? t('lists.what.film')
                                : season === 0
                                  ? t('lists.what.specials')
                                  : t('lists.what.season', { n: season ?? '' }),
                          })
                        }
                      >
                        {title.kind !== 'series'
                          ? t('detail.playlist')
                          : t('detail.playlistOf', { what: seasonWords })}
                      </FocusButton>
                    )}

                    {/* The files this title holds, folder by folder (GitHub #14):
                    one moved to another season, made its own title or
                    unlinked alone; the poster it shows (T20, a Poster button
                    of its own until round 12b); and the same search as Needs
                    attention for a title that is wrong altogether (T19).
                    Titles kept under their own name have it too. Last in the
                    row: the rarest thing anyone comes to a title's page for. */}
                {onRelinked && (
                  <FocusButton
                    className="btn-secondary"
                    onSelect={() => setWrongOpen(true)}
                  >
                    {t('detail.identify')}
                  </FocusButton>
                )}
                  </>
                )}
              </FocusGroup>
              {renameError && <div className="detail-error">{renameError}</div>}
              {playlistNote && <div className="detail-note">{playlistNote}</div>}
              {wrongOpen && onRelinked && (
                <FilesAndTitle
                  titleId={title.id}
                  name={name}
                  year={year ?? null}
                  isSeries={title.kind === 'series'}
                  isLocal={isLocal}
                  onClose={() => setWrongOpen(false)}
                  onDone={onRelinked}
                  onChanged={() => setReread((n) => n + 1)}
                  onPosterChosen={() => void posterChosen()}
                  startRow={identifyRow}
                  onPlay={(file, row) => {
                    reopenIdentify = { titleId: title.id, row };
                    // A look at the file, not watching it: on behalf of no
                    // title, so nothing is kept as progress or watched.
                    onPlayFile({
                      path: file.path,
                      label: file.file_name,
                      fileId: null,
                      titleId: null,
                      fromStart: true,
                    });
                  }}
                />
              )}
              {linkOpen && canLink && (
                <LinkFiles
                  titleId={title.id}
                  name={name}
                  year={year ?? null}
                  isSeries={title.kind === 'series'}
                  onClose={() => setLinkOpen(false)}
                  onLinked={() => {
                    setLinkOpen(false);
                    onLinked?.(title.id);
                  }}
                />
              )}
              {versionsOpen && chosen && (
                <VersionDialog
                  what={primary?.what ? `${name}${primary.what}` : name}
                  versions={versions}
                  current={chosen.file_id}
                  onChoose={pickedVersion}
                  // The ring goes back to the Version button by itself: a
                  // dialog gives it back to what opened it (focusStore.ts).
                  onClose={() => setVersionsOpen(false)}
                />
              )}
              {playlistFor && (
                <PlaylistDialog
                  items={playlistFor.items}
                  what={playlistFor.what}
                  onClose={(message) => {
                    setPlaylistFor(null);
                    setPlaylistNote(message);
                  }}
                />
              )}
              {/* Under Play, about the file it would play; only on Android, and
                  only when that file is far above what Android says the
                  device's video chip is made for (heavyFile.ts). */}
              <HeavyFileNotice
                fileId={primary?.fileId ?? detail?.movie_file_id ?? null}
                runtimeMins={
                  (title.kind === 'series'
                    ? detail?.episodes.find((e) => e.file_id === primary?.fileId)?.runtime_mins
                    : null) ?? title.runtime_mins
                }
                what={title.kind === 'series' ? 'episode' : 'film'}
              />
              {/* A film's file details, folded away under the buttons: with
                  Media info gone (owner, 2026-12-02) this is the only place a
                  film's file can be read. A show's are the (i) on each episode. */}
              {title.kind !== 'series' && filmFileId !== null && (
                <FileInfo focusKey={DETAIL_FILE_KEY} fileId={filmFileId} what="film" />
              )}
              {/* Two columns beside the poster, under the buttons: what to
                  watch before on the left, the universe buttons on the right
                  (owner, 2026-12-02). DOM order is focus order: left column
                  first, then right. On a narrow window the right column wraps
                  under the left; a column with nothing in it is hidden and the
                  other takes the width. Below the buttons, not above them:
                  rows above Play pushed it off a TV screen under a long
                  description, and Play is where a remote lands. */}
              <DetailColumns
                main={
                  onOpenUniverse &&
                  onOpenMissing &&
                  onOpenTitle && (
                    <UniverseSection
                      part="hints"
                      title={title}
                      // A series split into works has each season's own; not
                      // known until the page has read which one it shows.
                      season={title.kind !== 'series' ? undefined : detail ? (season ?? undefined) : null}
                      onOpenUniverse={onOpenUniverse}
                      onOpenTitle={onOpenTitle}
                      onOpenMissing={onOpenMissing}
                    />
                  )
                }
                side={
                  onOpenUniverse &&
                  onOpenMissing &&
                  onOpenTitle && (
                    <UniverseSection
                      part="links"
                      title={title}
                      onOpenUniverse={onOpenUniverse}
                      onOpenTitle={onOpenTitle}
                      onOpenMissing={onOpenMissing}
                    />
                  )
                }
              />
            </div>
          </div>

          {error && <div className="detail-error">{error}</div>}

          {/* The films of the film's series, held or not, in release order
              (TMDB `belongs_to_collection`). */}
          {detail && detail.about.collection.length > 1 && (
            <FilmSeries
              films={detail.about.collection}
              currentId={title.id}
              onOpenTitle={onOpenTitle}
              onOpenFilm={onOpenFilm}
            />
          )}

          {/* Extras kept beside the files (Extras, Featurettes, -featurette
              …), played as the trailer is: for no title's progress. */}
          {extras.length > 0 && (
            <section className="detail-extras">
              <h2 className="cast-heading">{t('detail.extras')}</h2>
              <FocusGroup kind="row" focusKey={DETAIL_EXTRAS_KEY} className="rail-track extras-track">
                {extras.map((extra) => (
                  <FocusButton
                    key={extra.path}
                    focusKey={`detail-extra:${extra.path}`}
                    className="btn-secondary extras-item"
                    label={`${extraName(extra)}, ${extraKind(extra.kind)}`}
                    onSelect={() =>
                      onPlayFile({
                        path: extra.path,
                        label: `${title.title} · ${extraName(extra)}`,
                        fileId: null,
                        titleId: null,
                      })
                    }
                  >
                    <span className="extras-name">▶ {extraName(extra)}</span>
                    <span className="extras-kind">{extraKind(extra.kind)}</span>
                  </FocusButton>
                ))}
              </FocusGroup>
            </section>
          )}

          {/* One tile per season, each with a "Mark watched" symbol, over the
              episodes of the season shown (owner, 2026-12-02). */}
          {seasons.length > 0 && (
            <>
              <FocusGroup
                kind="row"
                focusKey={DETAIL_SEASONS_KEY}
                current={season !== null ? seasonKey(season) : undefined}
                className="season-row"
              >
                <RailTrack
                  className="season-tiles"
                  show={season !== null ? seasonKey(season) : undefined}
                >
                  {seasons.map((s) => {
                    const markable = markableBySeason.get(s) ?? [];
                    const watched = allWatched(markable);
                    const poster = detail?.about.season_posters.find((p) => p.season === s);
                    return (
                      <SeasonTile
                        key={s}
                        focusKey={seasonKey(s)}
                        label={s === 0 ? t('common.specials') : t('common.seasonN', { n: s })}
                        active={season === s}
                        color={seasonGroups.get(s)?.color}
                        posterLocal={poster?.poster_path ?? null}
                        posterRemote={poster?.poster_url ?? null}
                        onSelect={() => pickSeason(s)}
                        mark={
                          markable.length > 0
                            ? { watched, onToggle: () => void markSeason(s) }
                            : undefined
                        }
                      />
                    );
                  })}
                </RailTrack>
              </FocusGroup>
              <FocusGroup
                kind="list"
                focusKey={DETAIL_EPISODES_KEY}
                current={
                  firstOwnedId === null
                    ? undefined
                    : asked && asked.id === firstOwnedId
                      ? (askedKey ?? undefined)
                      : DETAIL_FIRST_EPISODE_KEY
                }
                focusable={anyRow}
                className="episode-list"
              >
                {visibleEpisodes.map((episode) => (
                  <EpisodeRow
                    key={episode.id}
                    episode={episode}
                    differences={
                      episode.file_id !== null
                        ? seasonBadges?.exceptions.get(episode.file_id)
                        : undefined
                    }
                    focusKey={
                      askedKey && asked?.id === episode.id
                        ? askedKey
                        : episode.id === firstOwnedId
                          ? DETAIL_FIRST_EPISODE_KEY
                          : undefined
                    }
                    markable={isMarkable(episode, day)}
                    onToggleWatched={() =>
                      void (episode.file_id !== null
                        ? toggleWatched(episode.file_id, !episode.watched)
                        : mark(() =>
                            setEpisodeWatched(title.id, episode.season, episode.episode, !episode.watched)
                          ))
                    }
                    onAddToPlaylist={() =>
                      episode.file_path &&
                      setPlaylistFor({
                        items: [{ path: episode.file_path, file_id: episode.file_id }],
                        what:
                          season === 0
                            ? t('lists.what.special', { n: episode.episode })
                            : t('lists.what.episode', {
                                season: season ?? '',
                                episode: episode.episode,
                              }),
                      })
                    }
                    onPlay={() =>
                      episode.file_path &&
                      void playEpisode(
                        {
                          path: episode.file_path,
                          label: episodeLabel(name, episode.season, episode.episode),
                          fileId: episode.file_id,
                          episodeName: episode.name,
                        },
                        episode.season,
                        episode.episode
                      )
                    }
                  />
                ))}
              </FocusGroup>
            </>
          )}

          {/* Each one with TMDB's id opens their page (PersonPage.tsx): what
              of the library they are in. Under the episodes and the
              collection, so the cast is never in the way of Play. */}
          {detail && detail.cast.length > 0 && (
            <section className="cast">
              <h2 className="cast-heading">{t('detail.cast')}</h2>
              <FocusGroup
                kind="row"
                focusKey={DETAIL_CAST_KEY}
                className="cast-track"
              >
                {detail.cast.map((person) => {
                  const face = (
                    <>
                      <div className="cast-photo">
                        <Art
                          local={person.profile_path}
                          remote={person.profile_url}
                          lazy
                          fallback={
                            <div className="cast-photo-empty">
                              {person.name.slice(0, 1).toUpperCase()}
                            </div>
                          }
                        />
                      </div>
                      <div className="cast-name">{person.name}</div>
                      {person.character && <div className="cast-role">{person.character}</div>}
                    </>
                  );
                  // Every face can hold the ring, or a remote could never scroll
                  // a long cast into view: a cast known only by name (a title
                  // matched by a service no longer used) was skipped on the box
                  // (owner, 2026-11-01). Only one with TMDB's id has a page to open.
                  const page = person.person_id && onOpenPerson ? person.person_id : null;
                  const who = person.character ? `${person.name}, ${person.character}` : person.name;
                  return (
                    <FocusButton
                      key={`${person.name}-${person.character ?? ''}`}
                      focusKey={`detail-cast:${person.person_id ?? person.name}`}
                      className="cast-member"
                      label={page ? who : t('detail.noPage', { who })}
                      onSelect={() => page && onOpenPerson?.(page, person.name)}
                    >
                      {face}
                    </FocusButton>
                  );
                })}
              </FocusGroup>
            </section>
          )}
        </div>
      </div>
    </FocusProvider>
  );
}

interface EpisodeRowProps {
  episode: Episode;
  /** What this episode has that its season mostly does not: `720p`, `SDR`. */
  differences?: string[];
  /** Held, or aired: it can be marked watched. */
  markable: boolean;
  onPlay: () => void;
  onToggleWatched: () => void;
  onAddToPlaylist: () => void;
  focusKey?: string;
}

function EpisodeRow(props: EpisodeRowProps) {
  // An episode not out yet and not held has nothing to play and nothing to
  // mark, so it is not a focus container at all — only a rendered gap. Giving
  // it one would put a landing spot in the focus tree with no reachable child
  // inside it: focus arrives and every further press does nothing, which is the
  // same silent dead end as focus parked on an unmounted component.
  return props.markable ? (
    <MarkableEpisodeRow {...props} />
  ) : (
    <MissingEpisodeRow episode={props.episode} />
  );
}

/**
 * A row the library holds, or one with no file that can still be marked.
 *
 * The row is an area of controls, not one control: Left and Right move
 * between playing the episode, marking it watched and its file details (whose
 * fold-out holds "Add to a playlist"); Up and Down move between rows. Its
 * children are declared in components of their own, under the row's provider, so they register in the
 * row and not in the episode list.
 */
function MarkableEpisodeRow({
  episode,
  differences,
  onPlay,
  onToggleWatched,
  onAddToPlaylist,
  focusKey,
}: EpisodeRowProps) {
  // A row of controls, coming back to the one last held, as the list does.
  const {
    ref,
    focusKey: rowKey,
    hasFocusedChild,
  } = useNavGroup({ kind: 'row', remember: true }, { focusKey });

  // The file's details fold out under the row; the playlist button is in them.
  const [infoOpen, setInfoOpen] = useState(false);
  const infoRows = useFileInfoRows(infoOpen, episode.file_id);

  return (
    <FocusProvider value={rowKey}>
      <div className="episode-entry">
        <div
          ref={ref}
          className={`episode-row ${hasFocusedChild ? 'row-active' : ''} ${
            episode.watched ? 'watched' : ''
          } ${episode.file_path ? '' : 'unowned'}`}
        >
          <EpisodePlayArea
            episode={episode}
            differences={differences}
            onPlay={onPlay}
            onToggleWatched={onToggleWatched}
          />
          {/* A tick that stays out of the way until its row has the ring or
              the pointer — ten identical bright buttons down a season competed
              with the episodes themselves. The word appears with the ring. */}
          <FocusButton
            className={`watched-toggle ${episode.watched ? 'on' : ''}`}
            label={t(episode.watched ? 'detail.watchedPress' : 'home.menu.watch')}
            title={t(episode.watched ? 'detail.watchedPress' : 'home.menu.watch')}
            onSelect={onToggleWatched}
          >
            <span className="watched-tick" aria-hidden="true">
              ✓
            </span>
            <span className="watched-text">
              {t(episode.watched ? 'common.watched' : 'home.menu.watch')}
            </span>
          </FocusButton>
          {/* This episode's file details, far right (owner, 2026-12-02), as
              quiet as the tick. Only a row with a file gets one. Adding the
              episode to a playlist (it was a "+" here) lives in the details. */}
          {episode.file_id !== null && (
            <FocusButton
              className={`episode-add episode-info ${infoOpen ? 'on' : ''}`}
              label={t(infoOpen ? 'detail.hideEpisode' : 'detail.showEpisode')}
              title={t(infoOpen ? 'detail.hideEpisode' : 'detail.showEpisode')}
              onSelect={() => setInfoOpen(!infoOpen)}
            >
              ⓘ
            </FocusButton>
          )}
        </div>
        {infoOpen && episode.file_id !== null && (
          <div className="episode-details">
            {infoRows && <FileInfoList rows={infoRows} />}
            {SHOW_PLAYLISTS && (
              <FocusButton className="btn-secondary episode-details-add" onSelect={onAddToPlaylist}>
                + {t('detail.addToPlaylist')}
              </FocusButton>
            )}
          </div>
        )}
      </div>
    </FocusProvider>
  );
}

/**
 * The part of the row that plays the episode (with no file, a press does nothing): still, title, overview, runtime.
 * OK held on it, or the right button, marks the episode (useHoldPress.ts).
 */
function EpisodePlayArea({
  episode,
  differences,
  onPlay,
  onToggleWatched,
}: {
  episode: Episode;
  differences?: string[];
  onPlay: () => void;
  onToggleWatched: () => void;
}) {
  // A season runs off the bottom of the screen: the one scroll rule keeps
  // the row holding the ring in sight (focusScroll.ts).
  const { ref, focused, navProps } = useFocusLeaf<HTMLDivElement>({
    focusKey: `episode:${episode.id}`,
    onSelect: onPlay,
  });
  const { onContextMenu } = useHoldPress({ focused, onPress: onPlay, onHold: onToggleWatched });

  const percent = progressPercent(episode);

  return (
    <div
      ref={ref}
      className={`episode-main ${focused ? 'focused' : ''}`}
      onClick={onPlay}
      onContextMenu={onContextMenu}
      {...navProps}
    >
      <div className="episode-still">
        <Art
          local={episode.still_path}
          remote={episode.still_url}
          lazy
          fallback={<div className="episode-still-empty" />}
        />
        <span className="episode-number">{episode.episode}</span>
        {episode.watched && (
          <span className="episode-watched-badge" aria-label={t('detail.watchedBadge')}>
            ✓
          </span>
        )}
        {percent !== null && (
          <span className="episode-progress">
            <span className="episode-progress-fill" style={{ width: `${percent}%` }} />
          </span>
        )}
      </div>
      <div className="episode-text">
        <div className="episode-name">
          {episode.name ?? t('common.episodeN', { n: episode.episode })}
          {!episode.file_path && (
            <span className="episode-missing-tag">{t('detail.notInLibrary')}</span>
          )}
          {/* Only where this episode is not like its season; a season all
              alike shows none. */}
          {differences?.map((difference) => (
            <span className="episode-difference" key={difference}>
              {difference}
            </span>
          ))}
        </div>
        {episode.overview && <p className="episode-overview">{episode.overview}</p>}
      </div>
      <div className="episode-runtime">{runtimeLabel(episode.runtime_mins)}</div>
    </div>
  );
}

/** A gap in the season: shown, greyed, and out of the focus tree entirely. */
function MissingEpisodeRow({ episode }: { episode: Episode }) {
  return (
    <div className="episode-row missing">
      <div className="episode-main">
        <div className="episode-still">
          <Art
            local={episode.still_path}
            remote={episode.still_url}
            lazy
            fallback={<div className="episode-still-empty" />}
          />
          <span className="episode-number">{episode.episode}</span>
        </div>
        <div className="episode-text">
          <div className="episode-name">
            {episode.name ?? t('common.episodeN', { n: episode.episode })}
            <span className="episode-missing-tag">{t('detail.notInLibrary')}</span>
          </div>
          {episode.overview && <p className="episode-overview">{episode.overview}</p>}
        </div>
        <div className="episode-runtime">{runtimeLabel(episode.runtime_mins)}</div>
      </div>
    </div>
  );
}
