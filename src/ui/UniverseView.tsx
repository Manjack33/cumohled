/**
 * Level 2 of the Universes tab: one universe, a row of sub-tabs (one per
 * group, tinted in the group's colour, the label always carries the name too)
 * and below it the group's sections, each a grid of cards.
 *
 * Works from the unfiltered title list: an item the library holds is drawn by
 * the ordinary `Card`; one it does not hold gets a card of its own, with the
 * poster of a details-only row when one is cached, a drawn poster otherwise.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Card from './Card';
import Art from './Art';
import DrawnPoster from './DrawnPoster';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusLeaf, useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { sizedPoster } from './poster';
import type { Title } from './api';
import { allItems } from '../universes/ids';
import { groupColor, groupsOf } from '../universes/groups';
import { computeStates, type ItemState } from '../universes/state';
import { useAllTitlesReload } from '../universes/useTitles';
import { markSeen, planFetch, tmdbKey, wasOpened } from '../universes/fetchPlan';
import { cacheArtwork } from '../metadata/api';
import { loadProviderKeys, prepareTitle } from '../metadata/match';
import { runScanPipeline, useScanStatus } from '../library/pipeline';
import { scanWords } from '../library/scanWords';
import { userError } from './errors';
import type { UniverseDef, UniverseGroup, UniverseItem, UniverseSection } from '../universes/types';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const PAGE_KEY = 'universe-page';
const FIND_KEY = 'universe-find';
const tabKey = (groupId: string) => `universe-tab:${groupId}`;
const cardKey = (groupId: string, itemId: string) => `universe:${groupId}:${itemId}`;

interface Props {
  def: UniverseDef;
  /** The open sub-tab; the first group when absent or unknown. */
  groupId?: string;
  onGroup: (groupId: string) => void;
  onBack: () => void;
  /** An item the library holds: opens its ordinary detail. */
  onOpenTitle: (title: Title) => void;
  /** An item the library does not hold: the shell fetches it and opens its detail. */
  onOpenMissing: (item: UniverseItem) => void;
  /** A scan changed the library: the shell reads its own list again. */
  onLibraryChanged?: () => void;
}

/** Works fetched at once while a universe is opened for the first time. */
const FETCH_CONCURRENCY = 4;

export default function UniverseView({
  def,
  groupId,
  onGroup,
  onBack,
  onOpenTitle,
  onOpenMissing,
  onLibraryChanged,
}: Props) {
  useAppLanguage();
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column' }, { focusKey: PAGE_KEY });
  const [titles, reloadTitles] = useAllTitlesReload();
  const scan = useScanStatus();
  /** The scan this button started is running (it may also be one the app started: then the label still tells). */
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = useMemo(() => groupsOf(def), [def]);
  const group = groups.find((g) => g.id === groupId) ?? groups[0];

  // One pass over the library per read, however many sub-tabs are opened.
  const states = useMemo(() => computeStates(allItems(def), titles ?? []), [def, titles]);
  const byId = useMemo(() => new Map((titles ?? []).map((row) => [row.id, row])), [titles]);
  /** Rows by TMDB id, with or without files: the poster of a work not owned yet. */
  const byTmdb = useMemo(() => {
    const map = new Map<string, Title>();
    for (const row of titles ?? []) {
      if (row.provider !== 'tmdb') continue;
      const type = row.kind === 'movie' ? 'movie' : row.kind === 'series' ? 'tv' : null;
      if (type) map.set(tmdbKey(type, row.provider_id), row);
    }
    return map;
  }, [titles]);

  // First open of a universe: title rows (no files) for every work, so posters
  // and details are there. Background, never blocks drawing; stops when the page
  // is left. Not marked as done when there was no key, or nothing could be reached.
  const byTmdbRef = useRef(byTmdb);
  const groupRef = useRef(group);
  // Kept current for the fetch below, which must not restart when they change.
  useEffect(() => {
    byTmdbRef.current = byTmdb;
    groupRef.current = group;
  }, [byTmdb, group]);
  const libraryRead = titles !== null;
  useEffect(() => {
    if (!libraryRead) return;
    let cancelled = false;
    void (async () => {
      try {
        if (await wasOpened(def.id)) return;
        const keys = await loadProviderKeys();
        if (cancelled || !keys.tmdb) return;
        const first = groupRef.current?.sections.flatMap((s) => s.items) ?? [];
        const plan = planFetch([...first, ...allItems(def)], new Set(byTmdbRef.current.keys()), FETCH_CONCURRENCY);
        let tried = 0;
        let failed = 0;
        for (const batch of plan) {
          if (cancelled) return;
          await Promise.all(
            batch.map(async (item) => {
              tried += 1;
              try {
                await prepareTitle('tmdb', String(item.tmdb.id), item.tmdb.type === 'tv', keys);
              } catch (e) {
                failed += 1;
                console.warn('universes: could not fetch', item.id, e);
              }
            })
          );
        }
        if (cancelled) return;
        if (tried > 0) {
          await cacheArtwork().catch(() => undefined);
          if (cancelled) return;
          await reloadTitles();
        }
        // Offline or every request refused: try again next time.
        if (tried === 0 || failed < tried) await markSeen(def.id);
      } catch (e) {
        console.warn('universes: background fetch stopped', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [def, libraryRead, reloadTitles]);

  /** "Find movies & shows": the library scan, then the states are worked out again from the new list. */
  const find = useCallback(async () => {
    if (finding) return;
    setFinding(true);
    setNote(null);
    setError(null);
    try {
      const outcome = await runScanPipeline();
      if (outcome.status === 'failed') setError(outcome.error);
      else if (outcome.status === 'skipped')
        setNote(t(outcome.reason === 'no-roots' ? 'universes.find.noRoots' : 'universes.find.busy'));
      else
        setNote(
          t('universes.find.done', {
            files: t('library.scan.files', { n: outcome.summary.filesAdded }),
            matched: outcome.summary.matched,
          })
        );
    } catch (e) {
      setError(userError(e));
    } finally {
      setFinding(false);
      // Whatever the outcome, the library may have changed.
      await reloadTitles();
      onLibraryChanged?.();
    }
  }, [finding, reloadTitles, onLibraryChanged]);

  // Land on the open sub-tab: the sections need the library read first.
  useLanding(group ? tabKey(group.id) : null);

  if (!group) return null;
  return (
    <FocusProvider value={focusKey}>
      <div className="search universe-page" ref={ref}>
        <FocusGroup kind="row" className="grid-head">
          <FocusButton className="back-button" onSelect={onBack}>
            {t('common.back')}
          </FocusButton>
          <h2 className="grid-heading">{def.name}</h2>
          <FocusButton focusKey={FIND_KEY} className="btn-secondary" onSelect={() => void find()}>
            {scan || finding ? t('universes.find.running') : t('universes.find.button')}
          </FocusButton>
        </FocusGroup>
        {scan && <div className="detail-note">{scanWords(scan)}</div>}
        {note && !scan && <div className="detail-note">{note}</div>}
        {error && <div className="detail-error">{error}</div>}
        <FocusGroup
          kind="row"
          current={tabKey(group.id)}
          className="universe-tabs"
          role="group"
          aria-label={t('universes.groups')}
        >
          {groups.map((g) => (
            <FocusButton
              key={g.id}
              focusKey={tabKey(g.id)}
              className={`universe-tab ${g.id === group.id ? 'chosen' : ''}`}
              style={{ '--group-color': groupColor(def, g.id) } as CSSProperties}
              onSelect={() => onGroup(g.id)}
            >
              {g.shortName}
            </FocusButton>
          ))}
        </FocusGroup>
        {titles &&
          group.sections.map((section) => (
            <SectionGrid
              key={`${group.id}:${section.id}`}
              group={group}
              section={section}
              states={states}
              byId={byId}
              byTmdb={byTmdb}
              onOpenTitle={onOpenTitle}
              onOpenMissing={onOpenMissing}
            />
          ))}
      </div>
    </FocusProvider>
  );
}

function SectionGrid({
  group,
  section,
  states,
  byId,
  byTmdb,
  onOpenTitle,
  onOpenMissing,
}: {
  group: UniverseGroup;
  section: UniverseSection;
  states: Map<string, ItemState>;
  byId: Map<number, Title>;
  byTmdb: Map<string, Title>;
  onOpenTitle: (title: Title) => void;
  onOpenMissing: (item: UniverseItem) => void;
}) {
  const keys = useMemo(() => section.items.map((i) => cardKey(group.id, i.id)), [group.id, section.items]);
  /** How many cards fit across, read when the grid is resized (as CardGrid does). */
  const [across, setAcross] = useState(1);
  const { ref, focusKey } = useNavGroup<HTMLDivElement>(
    { kind: 'grid', columns: across, current: keys[0], disabled: keys.length === 0 },
    { focusKey: `universe-section:${group.id}:${section.id}` }
  );
  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const read = () =>
      setAcross(Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(grid);
    return () => watch.disconnect();
  }, [ref]);

  return (
    <section className="universe-section">
      <h3 className="universe-section-name">{section.name}</h3>
      <FocusProvider value={focusKey}>
        <div className="search-grid universe-grid" ref={ref}>
          {section.items.map((item) => {
            const state = states.get(item.id);
            const row = state?.kind === 'owned' ? byId.get(state.titleId) : undefined;
            return row ? (
              <OwnedCard key={item.id} item={item} row={row} focusKey={cardKey(group.id, item.id)} onOpen={onOpenTitle} />
            ) : (
              <MissingCard
                key={item.id}
                item={item}
                poster={byTmdb.get(tmdbKey(item.tmdb.type, item.tmdb.id)) ?? null}
                focusKey={cardKey(group.id, item.id)}
                onOpen={onOpenMissing}
              />
            );
          })}
        </div>
      </FocusProvider>
    </section>
  );
}

/**
 * The library's own card. A season item shows its own name and year over the
 * series' row; opening it opens the series (the real row, not the relabelled one).
 */
const OwnedCard = memo(function OwnedCard({
  item,
  row,
  focusKey,
  onOpen,
}: {
  item: UniverseItem;
  row: Title;
  focusKey: string;
  onOpen: (title: Title) => void;
}) {
  const shown = useMemo(
    () => (item.kind === 'season' ? { ...row, title: item.title, year: item.year ?? row.year } : row),
    [item, row]
  );
  return <Card title={shown} focusKey={focusKey} onSelect={() => onOpen(row)} />;
});

/** A work the library does not hold: poster (if one is cached), name, year, and the words saying so. */
const MissingCard = memo(function MissingCard({
  item,
  poster,
  focusKey,
  onOpen,
}: {
  item: UniverseItem;
  poster: Title | null;
  focusKey: string;
  onOpen: (item: UniverseItem) => void;
}) {
  const { ref, focused, navProps } = useFocusLeaf({ focusKey, onSelect: () => onOpen(item) });
  return (
    <FocusProvider value={focusKey}>
      <div
        ref={ref}
        className={`card universe-missing ${focused ? 'focused' : ''}`}
        onClick={() => onOpen(item)}
        role="button"
        tabIndex={0}
        aria-label={t('universes.item.open', { title: item.title })}
        {...navProps}
      >
        <div className="card-art">
          <Art
            local={poster?.poster_path ?? null}
            remote={sizedPoster(poster?.poster_url ?? null, 'w500')}
            lazy
            thumbRem={9.5}
            fallback={<DrawnPoster title={item.title} year={item.year} />}
          />
          <span className="card-badge">{t('universes.item.missing')}</span>
        </div>
        <div className="card-title">{item.title}</div>
        <div className="card-meta">{item.year ?? ''}</div>
      </div>
    </FocusProvider>
  );
});
