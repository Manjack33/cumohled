/**
 * The frame of the universe editor's dialogs: drawn as the key list ("?") is, a
 * heading, what scrolls, and the buttons under it. A menu of the focus engine:
 * the ring stays inside, Back closes it, and the ring goes back to the control
 * that opened it (focusStore.ts). A dialog may open over another (the letters
 * for a name): only the newest one takes the keys.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';

interface Props {
  title: string;
  /** Where the ring lands. */
  current: string;
  /** Back, and a click beside the dialog. */
  onClose: () => void;
  /** Back, where it is something other than closing. */
  onBack?: () => void;
  /** First go at a key; true when it was taken. */
  onKey?: (e: KeyboardEvent) => boolean;
  className?: string;
  children: ReactNode;
}

/** The dialogs open now, oldest first. */
const stack: object[] = [];

export default function EditDialog({ title, current, onClose, onBack, onKey, className = '', children }: Props) {
  const { ref, focusKey } = useFocusGroup('menu', { current });
  const close = useRef(onClose);
  const keys = useRef({ onBack, onKey });
  useLayoutEffect(() => {
    close.current = onClose;
    keys.current = { onBack, onKey };
  });
  // Capture phase: the shell's own Back must never see the press that closes this.
  useEffect(() => {
    const me = {};
    stack.push(me);
    const onKeyDown = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (keys.current.onKey?.(e)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === 'Escape' || e.key === 'BrowserBack' || (e.key === 'Backspace' && !typing)) {
        e.preventDefault();
        e.stopPropagation();
        (keys.current.onBack ?? close.current)();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      stack.splice(stack.indexOf(me), 1);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return (
    <FocusProvider value={focusKey}>
      <div className="shortcuts-backdrop" onClick={() => close.current()}>
        <div
          className={`shortcuts edit-dialog ${className}`.trim()}
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={title}
        >
          <h2>{title}</h2>
          {children}
        </div>
      </div>
    </FocusProvider>
  );
}
