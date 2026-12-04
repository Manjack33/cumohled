/** A dialog's list of universes to tick, one or more (Export, Remove). */
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';

interface Props {
  universes: { id: string; name: string }[];
  ticked: ReadonlySet<string>;
  rowKey: (id: string) => string;
  onToggle: (id: string) => void;
}

export default function TickList({ universes, ticked, rowKey, onToggle }: Props) {
  return (
    <FocusGroup kind="panel" className="shortcuts-list edit-list">
      {universes.map((u) => (
        <FocusButton
          key={u.id}
          focusKey={rowKey(u.id)}
          className={`edit-row ${ticked.has(u.id) ? 'chosen' : ''}`}
          label={`${u.name}${ticked.has(u.id) ? ' ✓' : ''}`}
          onSelect={() => onToggle(u.id)}
        >
          <span className="edit-check" aria-hidden="true">
            {ticked.has(u.id) ? '✓' : ''}
          </span>
          <span>{u.name}</span>
        </FocusButton>
      ))}
    </FocusGroup>
  );
}
