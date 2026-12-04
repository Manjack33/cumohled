/**
 * Dragging a work to another place outside the editor: within the group shown,
 * across its phases, and saved as it is dropped. The moves are the editor's
 * (editOps.ts), made on the definition as stored, not as translated, so a
 * shipped universe's names go on following the language.
 */
import { currentDraft } from './draft';
import { moveItem, toEditable, type Spot } from './editOps';
import type { UniverseDef } from './types';

interface Options {
  /** The universe as stored. */
  stored: () => UniverseDef;
  save: (def: UniverseDef) => Promise<void>;
  /** What to draw instead of the stored one; null for the stored one. */
  show: (def: UniverseDef | null) => void;
  /** A save failed, or (null) a new one begins. */
  fail: (error: unknown) => void;
}

export interface WorkDragging {
  over: (spot: Spot) => void;
  drop: () => void;
  cancel: () => void;
}

export function createWorkOrder(options: Options) {
  /** Dropped and being written: what shows, and what the next drag starts from. */
  let writing: UniverseDef | null = null;
  let dragging: object | null = null;
  return {
    /** Null when there is a working copy of this universe: that is where it changes then. */
    start(groupId: string, itemId: string): WorkDragging | null {
      const stored = options.stored();
      if (currentDraft()?.def.id === stored.id) return null;
      const began = writing ?? toEditable(stored);
      let moved = began;
      const own = (dragging = {});
      const end = () => {
        if (dragging === own) dragging = null;
      };
      return {
        over(spot) {
          const next = moveItem(moved, groupId, itemId, spot);
          if (next === moved) return;
          moved = next;
          options.show(moved);
        },
        drop() {
          end();
          // Back where it began: nothing to write, and a shipped one is not copied for nothing.
          if (JSON.stringify(moved) === JSON.stringify(began)) {
            options.show(writing);
            return;
          }
          const dropped = moved;
          writing = dropped;
          options.show(dropped);
          options.fail(null);
          const written = () => {
            if (writing !== dropped) return;
            writing = null;
            if (!dragging) options.show(null);
          };
          options.save(dropped).then(written, (e: unknown) => {
            written();
            options.fail(e);
          });
        },
        cancel() {
          end();
          options.show(writing);
        },
      };
    },
  };
}

/**
 * The place a dragged work would take with the pointer over `under`: that of
 * the work there, or the end of a phase when it is behind the phase's last work
 * (or the phase has none). Null where it would move nothing.
 */
export function dropSpot(under: Element, x: number, y: number, itemId: string): Spot | null {
  const at = under.closest<HTMLElement>('[data-drop-section]');
  const sectionId = at?.dataset.dropSection;
  if (!at || !sectionId) return null;
  const { dropItem, dropIndex } = at.dataset;
  if (dropItem !== undefined) return dropItem === itemId ? null : { sectionId, index: Number(dropIndex) };
  const cards = at.querySelectorAll('.card');
  const last = cards[cards.length - 1]?.getBoundingClientRect();
  // A gap between works is nowhere: only behind the last of them.
  if (last && !(y > last.bottom || (y >= last.top && x > last.right))) return null;
  return { sectionId, index: Number.MAX_SAFE_INTEGER };
}
