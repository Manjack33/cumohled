/**
 * The watched tick at a tile's top right, a switch for the pointer: shown
 * always on a watched tile, on hover on the others. Not a focus stop — a
 * control on a card is unreachable by arrows (docs/GOTCHAS.md); holding OK on
 * the tile is the keys' way (useHoldPress.ts).
 */
import { t } from '../i18n';

interface Props {
  watched: boolean;
  onToggle: () => void;
}

export default function CardTick({ watched, onToggle }: Props) {
  const label = t(watched ? 'home.menu.unwatch' : 'home.menu.watch');
  return (
    <span
      className={`card-tick ${watched ? 'on' : ''}`}
      role="button"
      aria-pressed={watched}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      ✓
    </span>
  );
}
