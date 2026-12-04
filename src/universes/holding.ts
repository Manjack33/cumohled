/**
 * A work picked up in the editor, to be moved by the arrows: the definition
 * before it was picked up is kept, so Back puts everything where it was.
 */
import type { Arrow } from '../ui/focusModel';
import { changeDraft, currentDraft } from './draft';
import { moveByArrow } from './editOps';
import type { UniverseDef } from './types';

export type Held = { groupId: string; itemId: string; before: UniverseDef };

export function pickUp(groupId: string, itemId: string): Held | null {
  const draft = currentDraft();
  return draft ? { groupId, itemId, before: draft.def } : null;
}

export function moveHeld(held: Held, arrow: Arrow, columns: number): void {
  changeDraft((def) => moveByArrow(def, held.groupId, held.itemId, arrow, columns));
}

export function putBack(held: Held): void {
  changeDraft(() => held.before);
}

/** What a key does while a work is held; null for the keys that are not its. */
export function heldKey(key: string): Arrow | 'back' | 'ignore' | null {
  switch (key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'Escape':
    case 'Backspace':
    case 'BrowserBack':
      return 'back';
    case 'Tab':
    case 'BrowserForward':
      return 'ignore';
    default:
      return null;
  }
}
