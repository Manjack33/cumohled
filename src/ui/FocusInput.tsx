/**
 * A text input reachable by D-pad.
 *
 * Spatial focus and DOM focus are separate concerns: the first decides where
 * the remote is, the second decides where typed characters land. An input that
 * only ever gets the second is unreachable from the couch, and one that only
 * gets the first shows a ring and swallows every keystroke.
 */
import { useRef, type MouseEvent } from 'react';
import { useNavKey } from './focusGroups';
import { useNavLeaf } from './focusStore';
import { useTypingFocus } from './typing';

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  type?: 'text' | 'password';
  /**
   * Enter while typing. Handled on the DOM input rather than through the
   * focus engine's OK, which it delivers only when the input holds the
   * ring — reaching the field with a mouse would otherwise leave Enter doing
   * nothing.
   */
  onEnter?: () => void;
  /** A stable key, for landing on this field from elsewhere. */
  focusKey?: string;
  /** What a screen reader calls it. */
  label?: string;
  /** The field has taken typing focus. */
  onFocus?: (input: HTMLInputElement) => void;
  onMouseUp?: (event: MouseEvent<HTMLInputElement>) => void;
}

export default function FocusInput({
  value,
  onChange,
  placeholder,
  className = '',
  type = 'text',
  onEnter,
  focusKey,
  label,
  onFocus,
  onMouseUp,
}: Props) {
  const ref = useRef<HTMLInputElement>(null);
  /** Clicked into or typed in: Left and Right are the text cursor's until the field is left. */
  const editing = useRef(false);
  const key = useNavKey(focusKey);
  const leaf = useNavLeaf(key, ref, { on: true });
  const focused = leaf.focused;
  const ringPointerDown = leaf.props.onPointerDown as ((e: { button: number }) => void) | undefined;
  // Typing focus, and the system's keyboard on OK where it has one.
  // It focuses with `preventScroll`, because a plain focus() jumps the page
  // to the input at once and the smooth scroll below then has nothing left
  // to do — the inputs lurched while every button around them glided.
  const enterKey = useTypingFocus(ref, focused);

  return (
    <input
      ref={ref}
      type={type}
      // User names, addresses, keys and paths: typed exactly, never
      // capitalised or "corrected" by the system's keyboard.
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      className={`${className} ${focused ? 'focused' : ''}`.trim()}
      placeholder={placeholder}
      aria-label={label}
      value={value}
      onFocus={onFocus && ((e) => onFocus(e.currentTarget))}
      onMouseUp={onMouseUp}
      onBlur={() => {
        editing.current = false;
      }}
      onChange={(e) => {
        editing.current = true;
        onChange(e.target.value);
      }}
      onKeyDown={(e) => {
        // While an input method composes a character, its keys are its own:
        // not a move of the ring, not Back, not Enter.
        if (e.nativeEvent?.isComposing) {
          e.stopPropagation();
          return;
        }
        // Editing (clicked into, typed in, or with the system's keyboard
        // opened), Left and Right move the cursor through the text; at the
        // text's end they move on as ever — to a Show button beside it. A
        // field the remote merely passes over lets them move the ring.
        const input = ref.current;
        if (
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          input &&
          (input.inputMode === 'text' || (editing.current && input.inputMode !== 'none'))
        ) {
          const atEdge =
            e.key === 'ArrowLeft'
              ? input.selectionStart === 0 && input.selectionEnd === 0
              : input.selectionEnd === input.value.length;
          if (!atEdge) {
            e.stopPropagation();
            return;
          }
        }
        if (e.key !== 'Enter' || enterKey(e) || !onEnter) return;
        // The field's own: not also a press on whatever has the ring once
        // `onEnter` has moved it (a sign-in that answers at once and puts
        // the ring on the first share, which this Enter then opened). Its
        // default too: the browser's keypress follows the keydown, and a
        // dialog that closed on this Enter had by then given the ring and
        // the DOM focus back to its button — which the keypress clicked,
        // opening it again (Rename, + Playlist; round 7, F2).
        e.preventDefault();
        e.stopPropagation();
        onEnter();
      }}
      {...leaf.props}
      // After the spread, which has a pointer handler of its own (the ring
      // goes where the click was) and would silently replace this one.
      onPointerDown={(e) => {
        editing.current = true;
        ringPointerDown?.(e);
      }}
    />
  );
}
