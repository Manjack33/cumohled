/** The short line when marking from a tile failed (watchedActions.ts). */
import { useEffect } from 'react';
import { clearWatchedNote, useWatchedNote } from './watchedActions';

const SHOWN_MS = 6000;

export default function WatchedNote() {
  const note = useWatchedNote();
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(clearWatchedNote, SHOWN_MS);
    return () => window.clearTimeout(id);
  }, [note]);
  return note ? (
    <p className="watched-note" role="status">
      {note}
    </p>
  ) : null;
}
