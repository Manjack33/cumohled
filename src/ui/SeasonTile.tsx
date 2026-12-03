/**
 * One season of a series as a tile in the look of a film's card: the season's
 * poster (drawn when TMDB has none), its name bottom left, and the cards'
 * watched tick top right (CardTick.tsx). OK held and the right button mark the
 * whole season, as on any tile (useHoldPress.ts).
 */
import type { CSSProperties } from 'react';
import Art from './Art';
import CardTick from './CardTick';
import DrawnPoster from './DrawnPoster';
import { useFocusLeaf } from './focusGroups';
import { useHoldPress } from './useHoldPress';
import { inkOn } from '../universes/colors';

interface Props {
  focusKey: string;
  /** "Season 1", "Specials": the same words the season buttons carried. */
  label: string;
  /** The season on screen. */
  active: boolean;
  /** The colour of the universe group the season belongs to, if any. */
  color?: string;
  posterLocal: string | null;
  posterRemote: string | null;
  onSelect: () => void;
  /** Absent when the library holds no file of the season: nothing to mark. */
  mark?: { watched: boolean; onToggle: () => void };
}

export default function SeasonTile({
  focusKey,
  label,
  active,
  color,
  posterLocal,
  posterRemote,
  onSelect,
  mark,
}: Props) {
  const { ref, focused, navProps } = useFocusLeaf({ focusKey, onSelect });
  const style = color
    ? ({ '--group-color': color, '--group-ink': inkOn(color) } as CSSProperties)
    : undefined;
  const { onContextMenu } = useHoldPress({
    focused,
    onPress: onSelect,
    onHold: () => mark?.onToggle(),
  });
  return (
    <div
      className={`card season-tile ${active ? 'active' : ''} ${color ? 'in-group' : ''} ${focused ? 'focused' : ''}`}
      style={style}
      onContextMenu={onContextMenu}
    >
      <div
        ref={ref}
        className="season-tile-pick"
        role="button"
        tabIndex={0}
        aria-pressed={active}
        aria-label={label}
        onClick={onSelect}
        {...navProps}
      >
        <div className="card-art season-tile-art">
          <Art
            local={posterLocal}
            remote={posterRemote}
            lazy
            thumbRem={9.5}
            fallback={<DrawnPoster title={label} />}
          />
          <span className="season-tile-label">{label}</span>
        </div>
      </div>
      {mark && <CardTick watched={mark.watched} onToggle={mark.onToggle} />}
    </div>
  );
}
