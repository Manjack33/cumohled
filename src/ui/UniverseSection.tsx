/**
 * The universe parts of a title's detail page, drawn from the presets (so no TMDB
 * key and no connection). Two parts, placed apart by the page: `links` is one
 * button per universe group that lists the work (the group's own sub-tab opens);
 * `hints` is what to watch before it (of a series a universe splits into works,
 * before the one the season shown is in), each recommended work in a frame of its
 * group's colour with the group's name beside it (two groups share a red, so
 * colour is never the only cue).
 */
import { memo, useCallback, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import Art from './Art';
import CardSeries from './CardSeries';
import CardTick from './CardTick';
import DrawnPoster from './DrawnPoster';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusLeaf } from './focusGroups';
import { posterState, sizedPoster } from './poster';
import { useHoldPress } from './useHoldPress';
import { toggleWorkWatched, useWatchedChanged } from './watchedActions';
import { useScrolledMark, useWheelStep } from './useWheelStep';
import type { Title } from './api';
import { useFilmSeriesName } from '../metadata/seriesNames';
import { useUniverses, workTitle } from '../universes/text';
import { seasonRangeOf, seasonRangeText } from '../universes/seasons';
import {
  hintsForTmdb,
  hintYear,
  RELATION_KEY,
  sortHints,
  tmdbRefOf,
  universeLinksFor,
  type HintFrame,
} from '../universes/links';
import { computeStates } from '../universes/state';
import { useAllTitlesReload } from '../universes/useTitles';
import { useWorkWatched } from '../universes/useWorkWatched';
import type { DetailOpts, UniverseItem } from '../universes/types';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const LINKS_KEY = 'detail-universe-links';
const hintKey = (itemId: string) => `detail-universe-hint:${itemId}`;
const NO_ITEMS: UniverseItem[] = [];

interface Props {
  /** Which part to draw: the group buttons, or the "what to watch before" rail. */
  part: 'links' | 'hints';
  title: Pick<Title, 'provider' | 'provider_id' | 'kind'>;
  /** A series' season shown, for the hints; null while not known yet, absent where there is none. */
  season?: number | null;
  /** Open a universe with one of its groups chosen. */
  onOpenUniverse: (universeId: string, groupId: string) => void;
  /** A recommended work the library holds: its ordinary detail. */
  onOpenTitle: (title: Title, opts?: DetailOpts) => void;
  /** A recommended work the library does not hold: the shell fetches it and opens its detail. */
  onOpenMissing: (item: UniverseItem, opts?: DetailOpts) => void;
}

export default function UniverseSection({
  part,
  title,
  season,
  onOpenUniverse,
  onOpenTitle,
  onOpenMissing,
}: Props) {
  useAppLanguage();
  const universes = useUniverses();
  const tmdb = tmdbRefOf(title);
  const links = useMemo(() => (tmdb ? universeLinksFor(tmdb, universes) : []), [tmdb?.type, tmdb?.id, universes]); // eslint-disable-line react-hooks/exhaustive-deps
  const hints = useMemo(
    () => (tmdb ? hintsForTmdb(tmdb, universes, season) : []),
    [tmdb?.type, tmdb?.id, universes, season] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [titles, reloadTitles] = useAllTitlesReload();
  useWatchedChanged(reloadTitles);
  const states = useMemo(
    () => computeStates(hints.map((h) => h.item), titles ?? []),
    [hints, titles]
  );
  const hintsSection = useRef<HTMLElement>(null);
  // Another season's works are read from the first.
  useLayoutEffect(() => {
    const track = hintsSection.current?.querySelector<HTMLElement>('.detail-universe-hints');
    if (track) track.scrollLeft = 0;
  }, [season]);
  // Over "what to watch before" the wheel turns its cards, not the page.
  useWheelStep(hintsSection, '.detail-universe-hints', part === 'hints' && links.length > 0 && hints.length > 0);
  useScrolledMark(hintsSection, '.detail-universe-hints', part === 'hints' && links.length > 0 && hints.length > 0);
  const byId = useMemo(() => new Map((titles ?? []).map((row) => [row.id, row])), [titles]);
  /** Rows by TMDB id, with or without files: the poster of a work not owned yet. */
  const byTmdb = useMemo(() => {
    const map = new Map<string, Title>();
    for (const row of titles ?? []) {
      const ref = tmdbRefOf(row);
      if (ref) map.set(`${ref.type}:${ref.id}`, row);
    }
    return map;
  }, [titles]);

  const items = useMemo(() => hints.map((h) => h.item), [hints]);
  const rowOf = useCallback(
    (item: UniverseItem) => {
      const state = states.get(item.id);
      return state?.kind === 'owned'
        ? byId.get(state.titleId)
        : byTmdb.get(`${item.tmdb.type}:${item.tmdb.id}`);
    },
    [states, byId, byTmdb]
  );
  const watched = useWorkWatched(part === 'hints' ? items : NO_ITEMS, rowOf);
  /** As shown: by kind, the oldest first. */
  const ordered = useMemo(() => sortHints(hints, (item) => hintYear(item, rowOf(item)?.year)), [hints, rowOf]);

  if (links.length === 0) return null;
  if (part === 'links') {
    return (
      <section className="detail-universe">
        <h2 className="cast-heading">{t('universes.detail.heading')}</h2>
        <FocusGroup kind="row" focusKey={LINKS_KEY} className="detail-universe-links">
          {links.map((link) => (
            <FocusButton
              key={`${link.universeId}:${link.groupId}`}
              focusKey={`detail-universe-link:${link.universeId}:${link.groupId}`}
              className="btn-secondary universe-link"
              style={{ '--group-color': link.color } as CSSProperties}
              onSelect={() => onOpenUniverse(link.universeId, link.groupId)}
            >
              {link.universeName} · {link.groupName}
            </FocusButton>
          ))}
        </FocusGroup>
      </section>
    );
  }
  if (hints.length === 0) return null;
  return (
    <section ref={hintsSection} className="detail-universe detail-universe-before">
      <h2 className="cast-heading">{t('universes.hints.heading')}</h2>
      {/* A rail that is come back to where it was left: from below, or from the buttons beside it.
          No fixed key, so that another title's page starts on its first card. */}
      <FocusGroup kind="list" axis="x" className="rail-track detail-universe-hints">
        {ordered.map((frame) => {
          const state = states.get(frame.item.id);
          const row = state?.kind === 'owned' ? byId.get(state.titleId) : undefined;
          const known = byTmdb.get(`${frame.item.tmdb.type}:${frame.item.tmdb.id}`) ?? null;
          const own = row ? posterState(row, seasonRangeOf(frame.item)).watched : false;
          return (
            <HintCard
              key={frame.item.id}
              frame={frame}
              poster={row ?? known}
              watched={own || watched.has(frame.item.id)}
              onOpen={() =>
                row
                  ? onOpenTitle(row, { season: frame.item.season, seasonTo: frame.item.seasonTo })
                  : onOpenMissing(frame.item)
              }
            />
          );
        })}
      </FocusGroup>
    </section>
  );
}

/** One recommended work: a poster (drawn when none is cached) in its group's frame, the group named in words. */
const HintCard = memo(function HintCard({
  frame,
  poster,
  watched,
  onOpen,
}: {
  frame: HintFrame;
  poster: Title | null;
  watched: boolean;
  onOpen: () => void;
}) {
  const { item } = frame;
  const focusKey = hintKey(item.id);
  const { ref, focused, navProps } = useFocusLeaf({ focusKey, onSelect: onOpen });
  const relation = t(RELATION_KEY[frame.relation]);
  const name = workTitle(item, poster);
  const range = seasonRangeOf(item);
  const seasons = range ? seasonRangeText(range) : null;
  const series = useFilmSeriesName(
    poster?.kind === 'movie' ? poster.collection_id : null,
    poster?.collection_name
  );
  const toggle = () => void toggleWorkWatched(item, poster, name, watched);
  const hold = useHoldPress({ focused, onPress: onOpen, onHold: toggle });
  return (
    <FocusProvider value={focusKey}>
      <div
        ref={ref}
        className={`card universe-hint ${focused ? 'focused' : ''}`}
        style={{ '--group-color': frame.color } as CSSProperties}
        onClick={onOpen}
        onContextMenu={hold.onContextMenu}
        role="button"
        tabIndex={0}
        aria-label={t('universes.hints.open', {
          title: seasons ? `${name}, ${seasons}` : name,
          group: frame.groupName,
          relation,
        })}
        {...navProps}
      >
        <div className="card-art universe-hint-frame">
          <Art
            local={poster?.poster_path ?? null}
            remote={sizedPoster(poster?.poster_url ?? null, 'w500')}
            lazy
            thumbRem={9.5}
            fallback={<DrawnPoster title={name} year={item.year} />}
          />
          <span className="universe-hint-foot">
            {seasons && <span className="card-season">{seasons}</span>}
            {series && <CardSeries name={series} />}
            <span className="universe-hint-group">{frame.groupName}</span>
          </span>
          <CardTick watched={watched} onToggle={toggle} />
        </div>
        <div className="card-title">{name}</div>
        <div className="card-meta">
          {item.year ? <span className="universe-hint-year">{`${item.year} · `}</span> : null}
          <span className={`rel-${frame.relation}`}>{relation}</span>
        </div>
      </div>
    </FocusProvider>
  );
});
