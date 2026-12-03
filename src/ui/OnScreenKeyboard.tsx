/**
 * Letters a remote can type with.
 *
 * Search took a physical keyboard: with only a D-pad there was no way to
 * enter a letter, so the search screen was a box that could not be filled.
 * This is the keyboard every TV app has — arrows to a key, OK to type it —
 * shown in the TV layout. A keyboard still types into the box as before.
 *
 * QWERTY, or the Czech QWERTZ with its accented letters; the key in the
 * corner switches and the choice is remembered. OK hands over to the results
 * (`onDone`). Which keys sit where is keyboardLayout.ts.
 */
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { useKeyboardKind } from './keyboardKind';
import { keyboardPlaces, keyboardRows, oskKey, type KeySpec, type KeyType } from './keyboardLayout';
import { t, type MessageKey } from '../i18n';

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** OK: done typing. With nothing to go on to, the keyboard stays. */
  onDone: () => void;
}

const WORDS: Record<Exclude<KeyType, 'char' | 'layout'>, MessageKey> = {
  delete: 'common.keyboard.delete',
  ok: 'common.keyboard.ok',
  space: 'common.keyboard.space',
  clear: 'common.keyboard.clear',
};

export default function OnScreenKeyboard({ value, onChange, onDone }: Props) {
  const [kind, setKind] = useKeyboardKind();
  // One area for all the keys. Up from the results comes back to the last key
  // used (NAV-MAP, agreed 2026-10-11).
  const { ref, focusKey } = useNavGroup({ kind: 'board', places: keyboardPlaces(kind), remember: true });
  const other = kind === 'qwerty' ? 'qwertz' : 'qwerty';

  const press: Record<KeyType, (key: KeySpec) => void> = {
    char: (key) => onChange(value + key.id),
    delete: () => onChange(value.slice(0, -1)),
    space: () => onChange(`${value} `),
    clear: () => onChange(''),
    ok: onDone,
    layout: () => setKind(other),
  };
  const words = (key: KeySpec) => {
    if (key.type === 'char') return key.id;
    // The other layout's name, which is the same in every language.
    if (key.type === 'layout') return other.toUpperCase();
    return t(WORDS[key.type]);
  };
  const readOut = (key: KeySpec) => {
    if (key.type === 'delete') return t('common.keyboard.deleteLabel');
    if (key.type !== 'layout') return undefined;
    return t(other === 'qwertz' ? 'common.keyboard.toQwertz' : 'common.keyboard.toQwerty');
  };

  return (
    <FocusProvider value={focusKey}>
      <div className="osk" ref={ref} role="group" aria-label={t('common.keyboard.label')}>
        {keyboardRows(kind).flatMap((keys, row) =>
          keys.map((key) => (
            <FocusButton
              key={key.id}
              focusKey={oskKey(key.id)}
              className={`osk-key ${key.type === 'char' ? '' : `osk-word osk-${key.type}`}`}
              // The grid's columns are half keys.
              style={{ gridColumn: `${key.x * 2 + 1} / span ${key.width * 2}`, gridRow: row + 1 }}
              label={readOut(key)}
              onSelect={() => press[key.type](key)}
            >
              {words(key)}
            </FocusButton>
          ))
        )}
      </div>
    </FocusProvider>
  );
}
