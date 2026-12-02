/**
 * One season of a series as a tile in the look of a film's card: the season's
 * poster (drawn when TMDB has none), its name bottom left, and a "Mark
 * watched" symbol top right that marks the whole season.
 *
 * Two focus targets side by side in the season row, the tile and then its
 * symbol, so Left and Right walk the row in the order it is drawn. The symbol
 * is a sibling of the tile's pick area, not inside it: a button in a button
 * is not a control a remote can tell apart.
 */
import type { CSSProperties } from 'react';
import Art from './Art';
import DrawnPoster from './DrawnPoster';
import FocusButton from './FocusButton';
import { useFocusLeaf } from './focusGroups';
import { inkOn } from '../universes/colors';
import { t } from '../i18n';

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
  const markLabel = t(mark?.watched ? 'detail.seasonUnwatch' : 'detail.seasonWatch');
  return (
    <div
      className={`card season-tile ${active ? 'active' : ''} ${color ? 'in-group' : ''} ${focused ? 'focused' : ''}`}
      style={style}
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
      {mark && (
        <FocusButton
          className={`watched-toggle season-mark ${mark.watched ? 'on' : ''}`}
          label={markLabel}
          title={markLabel}
          onSelect={mark.onToggle}
        >
          <span className="watched-tick" aria-hidden="true">
            ✓
          </span>
          <span className="watched-text">{t(mark.watched ? 'common.watched' : 'home.menu.watch')}</span>
        </FocusButton>
      )}
    </div>
  );
}
