/**
 * The tiles of the Universes page, and their order. A press opens a universe; OK
 * held picks its tile up, as a work in the editor: the arrows move it, a press
 * puts it down, Back puts it back. The pointer drags it (the right button does
 * nothing). The order is saved as a tile is put down.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup, useFocusLeaf } from './focusGroups';
import { navFocus, navFocused, navWatch } from './focusStore';
import { useHoldPress } from './useHoldPress';
import { useTileDrag } from './useTileDrag';
import { universeTileKey } from './universeKeys';
import { userError } from './errors';
import { heldKey } from '../universes/holding';
import { posterFor, reportBrokenLogo, useUniverseLogos } from '../universes/logos';
import { moveByStep, moveTo } from '../universes/order';
import { saveOrder, universeEntries, useUniverseEntries } from '../universes/store';
import type { UniverseDef } from '../universes/types';
import { t } from '../i18n';

type Count = { owned: number; total: number };

/** A tile picked up (by keys) or dragged, and the order as it now stands. */
type Moving = { id: string; order: string[]; by: 'keys' | 'drag' };

type PointerSpot = { button: number; clientX: number; clientY: number };

const storedOrder = () => universeEntries().map((e) => e.def.id);

interface Props {
  /** The universes as shown: translated, in their stored order. */
  universes: UniverseDef[];
  /** Works found in the library; none until it is read. */
  counts: ReadonlyMap<string, Count> | null;
  onOpen: (id: string) => void;
}

export default function UniverseList({ universes, counts, onOpen }: Props) {
  const { ref, focusKey } = useFocusGroup('row');
  const entries = useUniverseEntries();
  const logos = useUniverseLogos();
  const startDrag = useTileDrag();
  const [moving, setMoving] = useState<Moving | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The same, for the handlers of one gesture, which outlive a drawing. */
  const now = useRef<Moving | null>(null);
  const set = (next: Moving | null) => {
    now.current = next;
    setMoving(next);
  };

  /** Puts the tile down where it is and saves the order. */
  const drop = () => {
    const held = now.current;
    if (!held) return;
    set(null);
    if (held.order.join() === storedOrder().join()) return;
    setError(null);
    saveOrder(held.order).catch((e: unknown) => setError(t('universes.order.error', { error: userError(e) })));
  };

  const pickUp = (id: string) => {
    drop();
    // The ring on it: only the tile in hand listens to OK.
    navFocus(universeTileKey(id));
    set({ id, order: storedOrder(), by: 'keys' });
  };

  const press = (id: string) => {
    const held = now.current?.id === id;
    drop();
    if (!held) onOpen(id);
  };

  /** How many tiles are in the first row: what Up and Down move a held one by. */
  const columns = () => {
    const tiles = [...(ref.current?.querySelectorAll<HTMLElement>('[data-universe]') ?? [])];
    return tiles.filter((tile) => tile.offsetTop === tiles[0].offsetTop).length;
  };

  const drag = (e: PointerSpot, id: string) => {
    startDrag(e, {
      onStart: () => {
        const order = now.current?.id === id ? now.current.order : null;
        if (!order) drop();
        set({ id, order: order ?? storedOrder(), by: 'drag' });
      },
      onOver: (under) => {
        const over = under.closest<HTMLElement>('[data-universe]')?.dataset.universe;
        const held = now.current;
        if (!held || !over) return;
        const order = moveTo(held.order, held.id, over);
        if (order !== held.order) set({ ...held, order });
      },
      onDrop: drop,
      onCancel: () => set(null),
    });
  };

  const byKeys = moving?.by === 'keys' ? moving.id : null;

  // While a tile is held the arrows move it: taken ahead of the focus engine
  // and the shell's Back (capture phase).
  useEffect(() => {
    if (byKeys === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const action = heldKey(e.key);
      const held = now.current;
      if (!action || !held) return;
      e.preventDefault();
      e.stopPropagation();
      if (action === 'back') set(null);
      else if (action !== 'ignore') set({ ...held, order: moveByStep(held.order, held.id, action, columns()) });
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  // The ring gone elsewhere (a click) puts the tile down where it is.
  useEffect(() => {
    if (byKeys === null) return;
    const key = universeTileKey(byKeys);
    return navWatch(key, () => {
      if (navFocused() !== key) drop();
    });
  });

  const byId = new Map(universes.map((u) => [u.id, u]));
  const shown = moving ? moving.order.flatMap((id) => byId.get(id) ?? []) : universes;

  return (
    <>
      {byKeys !== null && <div className="detail-note edit-hint">{t('universes.order.hint')}</div>}
      {error && <div className="detail-error">{error}</div>}
      <FocusProvider value={focusKey}>
        <div className={`universes-list ${moving ? 'holding' : ''}`} ref={ref}>
          {shown.map((def, index) => {
            const entry = entries.find((e) => e.def.id === def.id);
            return (
              <UniverseTile
                key={def.id}
                def={def}
                index={index}
                logo={entry && posterFor(entry, logos)}
                count={counts?.get(def.id)}
                held={moving?.id === def.id}
                onPress={() => press(def.id)}
                onPickUp={() => pickUp(def.id)}
                onDragStart={(e) => drag(e, def.id)}
              />
            );
          })}
        </div>
      </FocusProvider>
    </>
  );
}

function UniverseTile({
  def,
  index,
  logo,
  count,
  held,
  onPress,
  onPickUp,
  onDragStart,
}: {
  def: UniverseDef;
  index: number;
  logo: string | undefined;
  count: Count | undefined;
  held: boolean;
  onPress: () => void;
  onPickUp: () => void;
  onDragStart: (e: PointerSpot) => void;
}) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLButtonElement>({ focusKey: universeTileKey(def.id), onSelect: onPress });
  // Held, a long OK only puts the tile down.
  const hold = useHoldPress({ focused, onPress, onHold: held ? onPress : onPickUp, rightButton: false });
  const ringPointerDown = navProps.onPointerDown as (e: { button: number }) => void;
  // The background belongs to the shipped logo, not to a picture of the user's.
  const background = def.poster === undefined ? def.logoBackground : undefined;
  const name = logo && count ? `${def.name}, ${t('universes.summary', count)}` : def.name;

  // A held tile takes the DOM focus with it: moved, its element is moved too.
  useLayoutEffect(() => {
    if (!held || !focused) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, [held, focused, index, ref]);

  return (
    <button
      ref={ref}
      className={`universe-tile ${logo ? 'has-logo' : ''} ${held ? 'held' : ''} ${focused ? 'focused' : ''}`}
      data-universe={def.id}
      style={logo && background ? { background } : undefined}
      aria-label={held ? t('universes.order.held', { name: def.name }) : logo ? name : undefined}
      aria-pressed={held || undefined}
      onClick={onPress}
      onContextMenu={hold.onContextMenu}
      onDragStart={(e) => e.preventDefault()}
      {...navProps}
      // After the spread, which has a pointer handler of its own (the ring).
      onPointerDown={(e) => {
        ringPointerDown(e);
        onDragStart(e);
      }}
    >
      {logo ? (
        <>
          <img className="universe-tile-logo" src={logo} alt="" draggable={false} onError={() => reportBrokenLogo(logo)} />
          {count && (
            <span className="universe-tile-count" aria-hidden="true">
              {t('universes.tile.count', count)}
            </span>
          )}
        </>
      ) : (
        <>
          <span className="universe-tile-name">{def.name}</span>
          {count && <span className="universe-tile-summary muted">{t('universes.summary', count)}</span>}
        </>
      )}
      {held && (
        <span className="edit-moving" aria-hidden="true">
          <svg className="edit-moving-arrows" viewBox="0 0 24 24">
            <path d="M12 2l4 4h-3v5h5V8l4 4-4 4v-3h-5v5h3l-4 4-4-4h3v-5H6v3l-4-4 4-4v3h5V6H8z" />
          </svg>
          <span>{t('universes.edit.moving')}</span>
        </span>
      )}
    </button>
  );
}
