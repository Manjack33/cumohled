/**
 * "Per page" in a long list's bar (PagedList.tsx): a button that drops its
 * choices down under itself. A menu on the focus engine: the ring starts on
 * the size in use and stays among the choices until one is picked or Back
 * closes them, and then goes back to the button (focusStore.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';
import { PAGE_SIZES } from './pagination';
import { t } from '../i18n';

interface Props {
  /** Starts the focus keys. */
  name: string;
  size: number;
  onSize: (size: number) => void;
}

const optionKey = (name: string, size: number) => `${name}-size-${size}`;

export default function PageSizeSelect({ name, size, onSize }: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className="pager-size">
      <FocusButton focusKey={`${name}-size`} expanded={open} onSelect={() => setOpen(!open)}>
        {t('common.list.perPage', { n: size })} <span aria-hidden="true">▾</span>
      </FocusButton>
      {open && (
        <Choices
          name={name}
          size={size}
          onClose={close}
          onSize={(next) => {
            close();
            if (next !== size) onSize(next);
          }}
        />
      )}
    </span>
  );
}

function Choices({ name, size, onSize, onClose }: Props & { onClose: () => void }) {
  const { ref, focusKey } = useFocusGroup('menu', { current: optionKey(name, size) });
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
  return (
    <FocusProvider value={focusKey}>
      {/* A click anywhere else closes it. */}
      <div className="pager-size-away" onClick={onClose} />
      <div
        className="pager-size-menu"
        ref={ref}
        role="group"
        aria-label={t('common.list.perPageName')}
        // The page is moved only for a choice out of sight (focusScroll.ts).
        data-scroll="nearest"
      >
        {PAGE_SIZES.map((n) => (
          <FocusButton
            key={n}
            focusKey={optionKey(name, n)}
            className={n === size ? 'chosen' : ''}
            label={n === size ? t('common.list.perPageChosen', { n }) : String(n)}
            onSelect={() => onSize(n)}
          >
            {n === size ? `✓ ${n}` : n}
          </FocusButton>
        ))}
      </div>
    </FocusProvider>
  );
}
