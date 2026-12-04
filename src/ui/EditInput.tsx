/**
 * A text field of the universe editor. At a desk it is the plain field. In the
 * TV layout OK on it brings up the on-screen keyboard, in a dialog of its own
 * over the page (or over the dialog the field is in); the keyboard's OK, or
 * Back, puts it away and the ring returns to the field.
 */
import { useState, type ComponentProps } from 'react';
import EditDialog from './EditDialog';
import FocusInput from './FocusInput';
import OnScreenKeyboard from './OnScreenKeyboard';
import { oskKey } from './keyboardLayout';
import { useTvMode } from './tv';
import { typedKey } from './typedKey';

type Props = ComponentProps<typeof FocusInput> & {
  label: string;
  /** The on-screen keyboard was put away. */
  onLettersClosed?: () => void;
};

export default function EditInput({ onLettersClosed, onEnter, ...field }: Props) {
  const tv = useTvMode();
  const [letters, setLetters] = useState(false);
  const close = () => {
    setLetters(false);
    onLettersClosed?.();
  };
  return (
    <>
      <FocusInput {...field} onEnter={tv ? () => setLetters(true) : onEnter} />
      {tv && letters && (
        <EditDialog
          title={field.label}
          className="edit-letters"
          current={oskKey('q')}
          onClose={close}
          onKey={(e) => typedKey(e, field.value, field.onChange)}
        >
          <div className="search-input edit-typed" aria-live="polite">
            {field.value}
          </div>
          <OnScreenKeyboard value={field.value} onChange={field.onChange} onDone={close} />
        </EditDialog>
      )}
    </>
  );
}
