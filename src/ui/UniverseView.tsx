/**
 * Level 2 of the Universes tab: one universe, a row of sub-tabs (one per
 * group, tinted in the group's colour, the label always carries the name too)
 * and below it the group's sections, each a grid of cards.
 *
 * The mouse drags a work to another place (useWorkDrag.ts); keys and a remote
 * move works only in the editor.
 *
 * Works from the unfiltered title list: an item the library holds is drawn by
 * the ordinary `Card`; one it does not hold gets a card of its own, with the
 * poster of a details-only row when one is cached, a drawn poster otherwise.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import Card from './Card';
import CardTick from './CardTick';
import CardMeta from './CardMeta';
import CardSeries from './CardSeries';
import Art from './Art';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import UniverseLogo from './UniverseLogo';
import { posterFor, useUniverseLogos } from '../universes/logos';
import { useUniverseEntries } from '../universes/store';
import { startDraft, useDraft } from '../universes/draft';
import { useLibraryRows } from '../universes/useLibraryRows';
import UniverseEditor from './UniverseEditor';
import { useUniverseTransfer } from './ImportFlow';
import { useDraftGuard } from './useDraftGuard';
import { useWorkDrag } from './useWorkDrag';
import { useUniverseRemoval } from './useUniverseRemoval';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusLeaf, useNavGroup } from './focusGroups';
import { useClaim, useLanding } from './focusStore';
import { sizedPoster } from './poster';
import { useHoldPress } from './useHoldPress';
import { toggleWorkWatched, useWatchedChanged } from './watchedActions';
import type { Title } from './api';
import { allItems } from '../universes/ids';
import { groupColor, groupsOf } from '../universes/groups';
import type { ItemState } from '../universes/state';
import { useWorkWatched } from '../universes/useWorkWatched';
import { fingerprint, markSeen, planFetch, tmdbKey, wasOpened } from '../universes/fetchPlan';
import { workTitle } from '../universes/text';
import { seasonRangeOf, seasonRangeText } from '../universes/seasons';
import { cacheArtwork } from '../metadata/api';
import { loadProviderKeys, prepareTitle } from '../metadata/match';
import { useFilmSeriesName } from '../metadata/seriesNames';
import { useScanStatus } from '../library/pipeline';
import { scanWords } from '../library/scanWords';
import AddFolder, { useAddFolder } from './AddFolder';
import type { DetailOpts, UniverseDef, UniverseGroup, UniverseItem, UniverseSection } from '../universes/types';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

const PAGE_KEY = 'universe-page';
const ADD_FOLDER_KEY = 'universe-add-folder';
const EDIT_KEY = 'universe-edit';
const EXPORT_KEY = 'universe-export';
const REIMPORT_KEY = 'universe-reimport';
const REMOVE_KEY = 'universe-remove';
const tabKey = (groupId: string) => `universe-tab:${groupId}`;
const cardKey = (groupId: string, itemId: string) => `universe:${groupId}:${itemId}`;

interface Props {
  def: UniverseDef;
  /** The open sub-tab; the first group when absent or unknown. */
  groupId?: string;
  onGroup: (groupId: string) => void;
  onBack: () => void;
  /** The universe was removed from here: to the list. */
  onRemoved: () => void;
  /** An item the library holds: opens its ordinary detail. */
  onOpenTitle: (title: Title, opts?: DetailOpts) => void;
  /** An item the library does not hold: the shell fetches it and opens its detail. */
  onOpenMissing: (item: UniverseItem, opts?: DetailOpts) => void;
  /** A scan changed the library: the shell reads its own list again. */
  onLibraryChanged?: () => void;
}

/** Works fetched at once while a universe is opened for the first time. */
const FETCH_CONCURRENCY = 4;

/** A universe as it is browsed, or its editor while a draft of it is open (draft.ts). */
export default function UniverseView(props: Props) {
  const draft = useDraft();
  const editing = draft?.def.id === props.def.id;
  /** The editor was up on this screen: the ring goes back to the button that opened it. */
  const edited = useRef(false);
  useEffect(() => {
    if (editing) edited.current = true;
  }, [editing]);
  return editing && draft ? (
    <UniverseEditor def={props.def} draft={draft} groupId={props.groupId} onGroup={props.onGroup} onBack={props.onBack} />
  ) : (
    <UniverseBrowser {...props} edited={edited} />
  );
}

function UniverseBrowser({
  def,
  groupId,
  onGroup,
  onBack,
  onRemoved,
  onOpenTitle,
  onOpenMissing,
  onLibraryChanged,
  edited,
}: Props & { edited: RefObject<boolean> }) {
  useAppLanguage();
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'column' }, { focusKey: PAGE_KEY });
  const { titles, reloadTitles, states, byId, byTmdb, byTmdbRef, rowOf } = useLibraryRows(def);
  useWatchedChanged(reloadTitles);
  const logos = useUniverseLogos();
  const entry = useUniverseEntries().find((e) => e.def.id === def.id);
  const logo = entry && posterFor(entry, logos);
  const transfer = useUniverseTransfer();
  const editing = useDraftGuard();
  const removal = useUniverseRemoval();
  // Read once, as the page comes up: leaving the editor, not arriving.
  const [fromEditor] = useState(() => edited.current);
  useClaim(EDIT_KEY, fromEditor);
  const scan = useScanStatus();
  const dragging = useWorkDrag(def.id, entry);
  // With a work being dragged, or just dropped, in its new place.
  const shownDef = dragging.moved ?? def;
  const groups = useMemo(() => groupsOf(shownDef), [shownDef]);
  const group = groups.find((g) => g.id === groupId) ?? groups[0];

  // As stored: a drag must not have them read again at every move.
  const items = useMemo(() => {
    const all = groupsOf(def);
    return (all.find((g) => g.id === groupId) ?? all[0])?.sections.flatMap((s) => s.items) ?? [];
  }, [def, groupId]);
  const watched = useWorkWatched(items, rowOf);

  // First open of a universe (or with works it did not have before): title rows (no files) for every work, so posters
  // and details are there. Background, never blocks drawing; stops when the page
  // is left. Not marked as done when there was no key, or nothing could be reached.
  const groupRef = useRef(group);
  // Kept current for the fetch below, which must not restart when it changes.
  useEffect(() => {
    groupRef.current = group;
  }, [group]);
  const libraryRead = titles !== null;
  useEffect(() => {
    if (!libraryRead) return;
    let cancelled = false;
    void (async () => {
      try {
        const print = fingerprint(allItems(def));
        if (await wasOpened(def.id, print)) return;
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
        if (tried === 0 || failed < tried) await markSeen(def.id, print);
      } catch (e) {
        console.warn('universes: background fetch stopped', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [def, libraryRead, reloadTitles, byTmdbRef]);

  /** "Add folder": the same flow as on the Movies / TV shows pages; the scan follows, then the states are worked out again. */
  const addFolder = useAddFolder(
    useCallback(() => {
      void reloadTitles();
      onLibraryChanged?.();
    }, [reloadTitles, onLibraryChanged])
  );

  // Land on the open sub-tab: the sections need the library read first.
  useLanding(group ? tabKey(group.id) : null);

  if (!group) return null;
  return (
    <FocusProvider value={focusKey}>
      <div className={`search universe-page ${dragging.heldId ? 'dragging' : ''}`} ref={ref}>
        <FocusGroup kind="row" className="grid-head universe-head">
          <FocusButton className="back-button" onSelect={onBack}>
            {t('common.back')}
          </FocusButton>
          <FocusButton
            focusKey={EDIT_KEY}
            className="btn-secondary"
            onSelect={() => entry && editing.guard(def.id, () => startDraft(entry))}
          >
            {t('universes.edit.start')}
          </FocusButton>
          <FocusButton
            focusKey={ADD_FOLDER_KEY}
            className="btn-secondary"
            title={t('home.browse.addFolderTitle')}
            onSelect={addFolder.pick}
          >
            {t('home.browse.addFolder')}
          </FocusButton>
          <FocusButton focusKey={EXPORT_KEY} className="btn-secondary" onSelect={() => transfer.exportOne(def.id)}>
            {t('universes.transfer.export')}
          </FocusButton>
          <FocusButton focusKey={REIMPORT_KEY} className="btn-secondary" onSelect={() => transfer.reimport(def.id)}>
            {t('universes.transfer.reimport')}
          </FocusButton>
          <FocusButton focusKey={REMOVE_KEY} className="btn-secondary" onSelect={() => removal.removeOne(def.id, onRemoved)}>
            {t('universes.remove.button')}
          </FocusButton>
          {!logo && <h2 className="grid-heading">{def.name}</h2>}
        </FocusGroup>
        {logo && (
          <div className="universe-logo-block">
            {/* The background belongs to the shipped logo, not to a picture of the user's. */}
            <UniverseLogo logo={logo} background={def.poster === undefined ? def.logoBackground : undefined} name={def.name} />
          </div>
        )}
        {addFolder.asked && (
          <AddFolder
            key={addFolder.asked.path}
            {...addFolder.asked}
            onAdded={addFolder.added}
            onCancel={addFolder.cancel}
          />
        )}
        {scan && <div className="detail-note">{scanWords(scan)}</div>}
        {addFolder.note && !scan && <div className="detail-note">{addFolder.note}</div>}
        {addFolder.error && <div className="detail-error">{addFolder.error}</div>}
        {editing.error && <div className="detail-error">{editing.error}</div>}
        {dragging.error && <div className="detail-error">{dragging.error}</div>}
        {transfer.messages}
        {removal.errors}
        {editing.dialog}
        {transfer.dialogs}
        {removal.dialog}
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
              watched={watched}
              onOpenTitle={onOpenTitle}
              onOpenMissing={onOpenMissing}
              universeId={def.id}
              hideName={group.sections.length === 1 && !section.name}
              heldId={dragging.heldId}
              onDragStart={dragging.start}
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
  watched,
  onOpenTitle,
  onOpenMissing,
  universeId,
  hideName,
  heldId,
  onDragStart,
}: {
  hideName: boolean;
  /** The work being dragged. */
  heldId: string | null;
  onDragStart: (e: ReactPointerEvent, groupId: string, itemId: string) => void;
  group: UniverseGroup;
  section: UniverseSection;
  states: Map<string, ItemState>;
  byId: Map<number, Title>;
  byTmdb: Map<string, Title>;
  /** Ids of the items watched, counting episodes with no file. */
  watched: ReadonlySet<string>;
  onOpenTitle: (title: Title, opts?: DetailOpts) => void;
  onOpenMissing: (item: UniverseItem, opts?: DetailOpts) => void;
  universeId: string;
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
      {!hideName && <h3 className="universe-section-name">{section.name}</h3>}
      <FocusProvider value={focusKey}>
        <div className="search-grid universe-grid" ref={ref} data-drop-section={section.id} data-drop-index="end">
          {section.items.map((item, index) => {
            const state = states.get(item.id);
            const row = state?.kind === 'owned' ? byId.get(state.titleId) : undefined;
            const card = row ? (
              <OwnedCard key={item.id} item={item} row={row} watched={watched.has(item.id)} focusKey={cardKey(group.id, item.id)} opts={{ season: item.season, seasonTo: item.seasonTo, universeId, groupId: group.id }} onOpen={onOpenTitle} />
            ) : (
              <MissingCard
                key={item.id}
                item={item}
                poster={byTmdb.get(tmdbKey(item.tmdb.type, item.tmdb.id)) ?? null}
                watched={watched.has(item.id)}
                focusKey={cardKey(group.id, item.id)}
                opts={{ season: item.season, seasonTo: item.seasonTo, universeId, groupId: group.id }}
                onOpen={onOpenMissing}
              />
            );
            // A box that is not drawn (universes.css): it only says what is dragged, and onto what.
            return (
              <div
                key={item.id}
                className={`universe-slot ${heldId === item.id ? 'holding' : ''}`}
                data-drop-section={section.id}
                data-drop-index={index}
                data-drop-item={item.id}
                onPointerDown={(e) => onDragStart(e, group.id, item.id)}
                onDragStart={(e) => e.preventDefault()}
              >
                {card}
              </div>
            );
          })}
        </div>
      </FocusProvider>
    </section>
  );
}

/**
 * The library's own card. A season item shows its own year over the series'
 * row and says its seasons; opening it opens the series (the real row, not the
 * relabelled one).
 */
const OwnedCard = memo(function OwnedCard({
  item,
  row,
  watched,
  focusKey,
  opts,
  onOpen,
}: {
  item: UniverseItem;
  row: Title;
  watched: boolean;
  focusKey: string;
  opts: DetailOpts;
  onOpen: (title: Title, opts?: DetailOpts) => void;
}) {
  const shown = useMemo(
    () => (item.kind === 'season' ? { ...row, year: item.year ?? row.year } : row),
    [item, row]
  );
  const seasons = useMemo(() => seasonRangeOf(item), [item]);
  return (
    <Card
      title={shown}
      seasons={seasons}
      watched={watched}
      onToggleWatched={(now) => void toggleWorkWatched(item, row, row.title, now)}
      focusKey={focusKey}
      onSelect={() => onOpen(row, opts)}
    />
  );
});

/** A work the library does not hold: poster (if one is cached), name, year, and the words saying so. */
const MissingCard = memo(function MissingCard({
  item,
  poster,
  watched,
  focusKey,
  opts,
  onOpen,
}: {
  item: UniverseItem;
  poster: Title | null;
  watched: boolean;
  focusKey: string;
  opts: DetailOpts;
  onOpen: (item: UniverseItem, opts?: DetailOpts) => void;
}) {
  const { ref, focused, navProps } = useFocusLeaf({ focusKey, onSelect: () => onOpen(item, opts) });
  const name = workTitle(item, poster);
  const seasons = seasonRangeOf(item);
  const series = useFilmSeriesName(
    poster?.kind === 'movie' ? poster.collection_id : null,
    poster?.collection_name ?? null
  );
  const toggle = () => void toggleWorkWatched(item, poster, name, watched);
  const hold = useHoldPress({ focused, onPress: () => onOpen(item, opts), onHold: toggle });
  return (
    <FocusProvider value={focusKey}>
      <div
        ref={ref}
        className={`card universe-missing ${focused ? 'focused' : ''}`}
        onClick={() => onOpen(item, opts)}
        onContextMenu={hold.onContextMenu}
        role="button"
        tabIndex={0}
        aria-label={t('universes.item.open', {
          title: seasons ? `${name}, ${seasonRangeText(seasons)}` : name,
        })}
        {...navProps}
      >
        <div className="card-art">
          <Art
            local={poster?.poster_path ?? null}
            remote={sizedPoster(poster?.poster_url ?? null, 'w500')}
            lazy
            thumbRem={9.5}
            fallback={<DrawnPoster title={name} year={item.year} />}
          />
          <span className="card-foot universe-foot-stack">
            <span className="card-badge">{t('universes.item.missing')}</span>
            {seasons && <span className="card-season">{seasonRangeText(seasons)}</span>}
            {series && <CardSeries name={series} />}
          </span>
          <CardTick watched={watched} onToggle={toggle} />
        </div>
        <ScrollingText className="card-title">{name}</ScrollingText>
        <CardMeta facts={item.year ?? ''} kind={item.tmdb.type === 'movie' ? 'movie' : 'series'} />
      </div>
    </FocusProvider>
  );
});
