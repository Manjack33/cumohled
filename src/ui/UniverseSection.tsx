/**
 * The universe parts of a title's detail page, drawn from the presets (so no TMDB
 * key and no connection). Two parts, placed apart by the page: `links` is one
 * button per universe group that lists the work (the group's own sub-tab opens);
 * `hints` is what to watch before it, each recommended work in a frame of its
 * group's colour with the group's name beside it (two groups share a red, so
 * colour is never the only cue).
 */
import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import Art from './Art';
import DrawnPoster from './DrawnPoster';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusLeaf } from './focusGroups';
import { sizedPoster } from './poster';
import { useWheelStep } from './useWheelStep';
import type { Title } from './api';
import { useUniverses, workTitle } from '../universes/text';
import { seasonRangeOf, seasonRangeText } from '../universes/seasons';
import { hintsForTmdb, tmdbRefOf, universeLinksFor, type HintFrame } from '../universes/links';
import { computeStates } from '../universes/state';
import { useAllTitles } from '../universes/useTitles';
import type { DetailOpts, UniverseItem } from '../universes/types';
import { t, useAppLanguage } from '../i18n';

const LINKS_KEY = 'detail-universe-links';
const HINTS_KEY = 'detail-universe-hints';
const hintKey = (itemId: string) => `detail-universe-hint:${itemId}`;

interface Props {
  /** Which part to draw: the group buttons, or the "what to watch before" rail. */
  part: 'links' | 'hints';
  title: Pick<Title, 'provider' | 'provider_id' | 'kind'>;
  /** Open a universe with one of its groups chosen. */
  onOpenUniverse: (universeId: string, groupId: string) => void;
  /** A recommended work the library holds: its ordinary detail. */
  onOpenTitle: (title: Title, opts?: DetailOpts) => void;
  /** A recommended work the library does not hold: the shell fetches it and opens its detail. */
  onOpenMissing: (item: UniverseItem, opts?: DetailOpts) => void;
}

export default function UniverseSection({ part, title, onOpenUniverse, onOpenTitle, onOpenMissing }: Props) {
  useAppLanguage();
  const universes = useUniverses();
  const tmdb = tmdbRefOf(title);
  const links = useMemo(() => (tmdb ? universeLinksFor(tmdb, universes) : []), [tmdb?.type, tmdb?.id, universes]); // eslint-disable-line react-hooks/exhaustive-deps
  const hints = useMemo(() => (tmdb ? hintsForTmdb(tmdb, universes) : []), [tmdb?.type, tmdb?.id, universes]); // eslint-disable-line react-hooks/exhaustive-deps
  const titles = useAllTitles();
  const states = useMemo(
    () => computeStates(hints.map((h) => h.item), titles ?? []),
    [hints, titles]
  );
  const hintsSection = useRef<HTMLElement>(null);
  // Over "what to watch before" the wheel turns its cards, not the page.
  useWheelStep(hintsSection, '.detail-universe-hints', part === 'hints' && links.length > 0 && hints.length > 0);
  // Mark the track while scrolled: its left clip edge is then the section's (universes.css).
  const hintsShown = part === 'hints' && hints.length > 0;
  useEffect(() => {
    const track = hintsSection.current?.querySelector<HTMLElement>('.detail-universe-hints');
    if (!track) return;
    const mark = () => track.classList.toggle('is-scrolled', track.scrollLeft > 1);
    mark();
    track.addEventListener('scroll', mark, { passive: true });
    return () => track.removeEventListener('scroll', mark);
  }, [hintsShown]);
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
      <FocusGroup kind="row" focusKey={HINTS_KEY} className="rail-track detail-universe-hints">
        {hints.map((frame) => {
          const state = states.get(frame.item.id);
          const row = state?.kind === 'owned' ? byId.get(state.titleId) : undefined;
          const known = byTmdb.get(`${frame.item.tmdb.type}:${frame.item.tmdb.id}`) ?? null;
          return (
            <HintCard
              key={frame.item.id}
              frame={frame}
              poster={row ?? known}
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

const RELATION_KEY = {
  required: 'universes.hints.required',
  optional: 'universes.hints.optional',
  references: 'universes.hints.references',
} as const;

/** One recommended work: a poster (drawn when none is cached) in its group's frame, the group named in words. */
const HintCard = memo(function HintCard({
  frame,
  poster,
  onOpen,
}: {
  frame: HintFrame;
  poster: Title | null;
  onOpen: () => void;
}) {
  const { item } = frame;
  const focusKey = hintKey(item.id);
  const { ref, focused, navProps } = useFocusLeaf({ focusKey, onSelect: onOpen });
  const relation = t(RELATION_KEY[frame.relation]);
  const name = workTitle(item, poster);
  const range = seasonRangeOf(item);
  const seasons = range ? seasonRangeText(range) : null;
  return (
    <FocusProvider value={focusKey}>
      <div
        ref={ref}
        className={`card universe-hint ${focused ? 'focused' : ''}`}
        style={{ '--group-color': frame.color } as CSSProperties}
        onClick={onOpen}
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
            <span className="universe-hint-group">{frame.groupName}</span>
          </span>
        </div>
        <div className="card-title">{name}</div>
        <div className="card-meta">
          {item.year ? `${item.year} · ` : ''}
          {relation}
        </div>
      </div>
    </FocusProvider>
  );
});
