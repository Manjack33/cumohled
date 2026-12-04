/** A link of a chain in the colour of a kind of "what to watch first" link (universes.css). */
import type { Relation } from '../universes/links';

export default function LinkIcon({ relation, label }: { relation: Relation; label: string }) {
  return (
    <svg className={`link-icon rel-${relation}`} viewBox="0 0 24 24" role="img" aria-label={label}>
      <path d="M10 13.5a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1.4 1.4M14 10.5a4 4 0 0 0-5.7 0L5 13.8a4 4 0 0 0 5.7 5.7l1.4-1.4" />
    </svg>
  );
}
