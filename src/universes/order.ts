/**
 * The order of the universes on their page, and the lists of ids kept in the
 * settings (store.ts). Pure; a function that changes nothing returns its input.
 */
import type { Arrow } from '../ui/focusModel';

/** A stored list of ids; empty for anything that is not one. */
export function parseIds(stored: string | null | undefined): string[] {
  try {
    const value: unknown = JSON.parse(stored ?? '');
    if (Array.isArray(value)) return [...new Set(value.filter((v): v is string => typeof v === 'string'))];
  } catch {
    // Nothing stored, or not a list.
  }
  return [];
}

/** `ids` as `saved` orders them; those it does not know keep their order, at the end. */
export function applyOrder(ids: string[], saved: string[]): string[] {
  const rank = new Map(saved.map((id, n) => [id, n]));
  const of = (id: string) => rank.get(id) ?? saved.length;
  return [...ids].sort((a, b) => of(a) - of(b));
}

/** All ids, with the shown ones in their new order and the others where they were. */
export function reorderShown(all: string[], shown: string[]): string[] {
  const moving = new Set(shown);
  let n = 0;
  return all.map((id) => (moving.has(id) ? shown[n++] : id));
}

function placeAt(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** A picked up universe moved by an arrow over tiles `columns` to a row. */
export function moveByStep(ids: string[], id: string, arrow: Arrow, columns: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const row = Math.max(1, columns);
  const last = ids.length - 1;
  let to = from + (arrow === 'left' ? -1 : arrow === 'right' ? 1 : arrow === 'up' ? -row : row);
  // Down into a shorter last row: to its end.
  if (arrow === 'down' && to > last && Math.floor(from / row) < Math.floor(last / row)) to = last;
  return to < 0 || to > last || to === from ? ids : placeAt(ids, from, to);
}

/** A dragged universe put where the one it is over stands. */
export function moveTo(ids: string[], id: string, over: string): string[] {
  const from = ids.indexOf(id);
  const to = ids.indexOf(over);
  return from < 0 || to < 0 || from === to ? ids : placeAt(ids, from, to);
}
