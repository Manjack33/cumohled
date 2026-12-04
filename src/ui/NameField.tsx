/**
 * A name being edited in place. Each keystroke goes to the draft; while the
 * field is empty (about to be retyped) it shows so, and the draft keeps the
 * name from before.
 */
import { useRef, useState } from 'react';
import EditInput from './EditInput';

interface Props {
  value: string;
  onCommit: (value: string) => void;
  focusKey: string;
  label: string;
  /** An empty name is a name too (a group's only phase needs none). */
  allowBlank?: boolean;
}

export default function NameField({ value, onCommit, focusKey, label, allowBlank = false }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const before = useRef(value);
  return (
    // Only the field's own blur: the on-screen keyboard's keys are inside too.
    <span className="edit-name" onBlur={(e) => e.target instanceof HTMLInputElement && setTyped(null)}>
      <EditInput
        focusKey={focusKey}
        className="search-input edit-name-input"
        label={label}
        placeholder={label}
        value={typed ?? value}
        onFocus={() => {
          if (typed === null) before.current = value;
        }}
        onChange={(next) => {
          setTyped(next);
          onCommit(next.trim() || allowBlank ? next : before.current);
        }}
        onLettersClosed={() => setTyped(null)}
      />
    </span>
  );
}
