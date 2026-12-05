/**
 * The mouse on mpv's own window, handed on to Skrin.
 *
 * Where mpv has a window of its own (Linux: capabilities `own_window`), the
 * mouse lands on that window, not on Skrin's page behind it. A small script
 * Skrin loads into mpv (`src-tauri/src/pointer/mouse.lua`) reports every
 * press, release, move and wheel turn there; the player maps each onto the
 * page (`overlay.ts` → `pageFromVideo`) and Rust does it again on the page as
 * real mouse input (`pointer.rs`), so every handler is the Windows one.
 *
 * A script, not key bindings like the keys (mpvKeys.ts): mpv runs a binding
 * on a mouse button when the button is *released*, so a binding never hears
 * one go down, and the seek bar could not be dragged. Only a script's
 * bindings are told both.
 *
 * The script writes its last few events to one property, which Skrin
 * observes — mpv reports a property's latest value, not every value it had,
 * so a quick click's press and release must both still be in the latest.
 * Each event carries a number, and `newEvents` keeps those not yet seen.
 */

/** The property the script writes (mouse.lua). */
export const MOUSE_PROPERTY = 'user-data/kinema/mouse';

export type MouseKind = 'move' | 'down' | 'up' | 'wheel-up' | 'wheel-down' | 'leave';

const KINDS: ReadonlySet<string> = new Set<MouseKind>([
  'move',
  'down',
  'up',
  'wheel-up',
  'wheel-down',
  'leave',
]);

/** One thing the mouse did on mpv's window, at `x`, `y` in mpv's pixels. */
export interface MouseEvent {
  seq: number;
  kind: MouseKind;
  x: number;
  y: number;
  /** mpv's clock, in milliseconds. */
  time: number;
}

/**
 * The events in a value the script wrote. A `user-data` value comes back as
 * JSON — the text in quotes (mpvKeys.ts) — so both spellings are taken.
 * Anything that is not an event is skipped.
 */
export function parseMouse(value: unknown): MouseEvent[] {
  if (typeof value !== 'string') return [];
  let text = value;
  if (text.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'string') return [];
      text = parsed;
    } catch {
      return [];
    }
  }
  const events: MouseEvent[] = [];
  for (const line of text.split(';')) {
    const [seq, kind, x, y, time] = line.trim().split(' ');
    const numbers = [seq, x, y, time].map(Number);
    if (!KINDS.has(kind) || numbers.some((n) => !Number.isFinite(n))) continue;
    events.push({ seq: numbers[0], kind: kind as MouseKind, x: numbers[1], y: numbers[2], time: numbers[3] });
  }
  return events;
}

/**
 * The events after `lastSeq`, in order. A report older than one already heard
 * has none: the libmpv plugin sends each change from a task of its own, so
 * reports can arrive out of order. Taking one for a script started again did
 * old clicks once more: the film jumped back, or Back closed it (2026-12-05).
 */
export function newEvents(events: MouseEvent[], lastSeq: number): MouseEvent[] {
  return events.filter((e) => e.seq > lastSeq);
}

/**
 * The last event taken. Kept in one place, and not by each listener: two
 * listeners once shared it in the engine, and whichever heard a change first
 * marked its events seen — in about half the film openings on a slow Linux
 * computer that was not the player's own, and the page heard no mouse at all.
 */
let lastTaken = 0;

/** The events of a report nobody has taken yet; they are taken now. */
export function takeNewEvents(events: MouseEvent[]): MouseEvent[] {
  const fresh = newEvents(events, lastTaken);
  if (fresh.length) lastTaken = fresh[fresh.length - 1].seq;
  return fresh;
}

/** A new mpv, whose script numbers its events from 1 again (engine.ts). */
export function forgetMouseNumbers(): void {
  lastTaken = 0;
}
