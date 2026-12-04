/**
 * Works of an open universe dragged to another place with the mouse, outside
 * the editor (workDrag.ts). A click still opens; the release ending a drag is
 * no click (useTileDrag.ts). A finger scrolls the page, as before.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTileDrag } from './useTileDrag';
import { userError } from './errors';
import { findUniverse } from '../universes/registry';
import { saveUniverse, type Entry } from '../universes/store';
import { appText, localizeUniverse } from '../universes/text';
import type { UniverseDef } from '../universes/types';
import { createWorkOrder, dropSpot } from '../universes/workDrag';
import { t, useAppLanguage } from '../i18n';

export function useWorkDrag(universeId: string, entry: Entry | undefined) {
  const language = useAppLanguage();
  const startDrag = useTileDrag();
  const [moved, setMoved] = useState<UniverseDef | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The stored definition, for a gesture that outlives a drawing. */
  const stored = useRef(entry?.def);
  useEffect(() => {
    stored.current = entry?.def;
  }, [entry]);
  /** One for as long as the page is up, made at the first drag: it remembers what is being written. */
  const order = useRef<ReturnType<typeof createWorkOrder> | null>(null);

  const start = (e: ReactPointerEvent, groupId: string, itemId: string) => {
    // The tick on a poster is a button of its own.
    if (e.pointerType !== 'mouse' || !stored.current || (e.target as Element).closest('.card-tick')) return;
    const works = (order.current ??= createWorkOrder({
      stored: () => stored.current!,
      save: saveUniverse,
      show: setMoved,
      fail: (error) => setError(error === null ? null : t('universes.order.error', { error: userError(error) })),
    }));
    let drag: ReturnType<typeof works.start> = null;
    const end = (how: 'drop' | 'cancel') => {
      drag?.[how]();
      setHeldId(null);
    };
    startDrag(e, {
      onStart: () => {
        drag = works.start(groupId, itemId);
        if (drag) setHeldId(itemId);
      },
      onOver: (under, x, y) => {
        const spot = drag && dropSpot(under, x, y, itemId);
        if (spot) drag?.over(spot);
      },
      onDrop: () => end('drop'),
      onCancel: () => end('cancel'),
    });
  };

  const shown = useMemo(
    () => moved && localizeUniverse(moved, appText, findUniverse(universeId) ?? null),
    [moved, universeId, language] // eslint-disable-line react-hooks/exhaustive-deps
  );

  return { moved: shown, heldId, error, start };
}
