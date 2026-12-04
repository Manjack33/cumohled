/**
 * The menu of a work in the editor, over the middle of its tile. A menu of the
 * focus engine: Back closes it and the ring goes back to the tile.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';
import { t } from '../i18n';

const FIRST_KEY = 'edit-menu-remove';

export interface ItemActions {
  onRemove: () => void;
  /** What to watch before it. */
  onEdit: () => void;
  onGroups: () => void;
  /** Series only. */
  onSplit?: () => void;
  /** Only where the series has other tiles to merge with. */
  onMerge?: () => void;
}

export default function ItemMenu({
  name,
  onClose,
  onRemove,
  onEdit,
  onGroups,
  onSplit,
  onMerge,
}: ItemActions & { name: string; onClose: () => void }) {
  const { ref, focusKey } = useFocusGroup('menu', { current: FIRST_KEY });
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
  return (
    <FocusProvider value={focusKey}>
      <div className="edit-menu-away" onClick={onClose} />
      {/* A dialog: the ring in it does not scroll the page by the grid's rule. */}
      <div className="edit-menu" ref={ref} role="dialog" aria-label={name}>
        <FocusButton focusKey={FIRST_KEY} className="btn-secondary" onSelect={onRemove}>
          {t('common.remove')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onEdit}>
          {t('universes.edit.item')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onGroups}>
          {t('universes.groups')}
        </FocusButton>
        {onSplit && (
          <FocusButton className="btn-secondary" onSelect={onSplit}>
            {t('universes.edit.split.go')}
          </FocusButton>
        )}
        {onMerge && (
          <FocusButton className="btn-secondary" onSelect={onMerge}>
            {t('universes.edit.merge.item')}
          </FocusButton>
        )}
      </div>
    </FocusProvider>
  );
}
