/**
 * A button above a grid that drops a menu down under itself, as "per page"
 * does (PageSizeSelect.tsx): the ring stays in the menu until Back, a click
 * elsewhere or the menu's own choice closes it, then goes back to the button.
 */
import { useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';

interface Props {
  /** The button's focus key; starts the menu's. */
  name: string;
  /** On the button. */
  text: string;
  /** The menu's name, read out. */
  title: string;
  /** Something is chosen: the button is marked as the others above a grid are. */
  chosen: boolean;
  /** Where the ring starts in the menu. */
  current: string;
  children: (close: () => void) => ReactNode;
}

export default function FilterMenu(props: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className="filter-drop">
      <FocusButton
        focusKey={props.name}
        className={`choice ${props.chosen ? 'chosen' : ''}`}
        expanded={open}
        onSelect={() => setOpen(!open)}
      >
        {props.text} <span aria-hidden="true">▾</span>
      </FocusButton>
      {open && <Menu {...props} onClose={close} />}
    </span>
  );
}

/** The window's edge the menu keeps clear of, and the least height it takes, in px. */
const EDGE = 16;
const LEAST_HEIGHT = 224;

function Menu({ title, current, children, onClose }: Props & { onClose: () => void }) {
  const { ref, focusKey } = useFocusGroup('menu', { current });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
  // Kept inside the window: no taller than the room under the button, and
  // opened towards the left when the right edge is too near.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const box = menu.getBoundingClientRect();
    menu.style.maxHeight = `${Math.max(LEAST_HEIGHT, window.innerHeight - box.top - EDGE)}px`;
    if (box.right > window.innerWidth - EDGE) menu.classList.add('from-right');
  }, [ref]);
  return (
    <FocusProvider value={focusKey}>
      {/* A click anywhere else closes it. */}
      <div className="filter-away" onClick={onClose} />
      {/* The page, or the menu's own list, moves only for a choice out of sight (focusScroll.ts). */}
      <div className="filter-menu" ref={ref} role="group" aria-label={title} data-scroll="nearest">
        {children(onClose)}
      </div>
    </FocusProvider>
  );
}
