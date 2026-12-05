/**
 * How far to go, asked before "Identify again" or "Unlink" on an episode: that
 * one, its season, the whole show, or nothing after all (scope.ts says which
 * of these differ). A menu: the ring starts on the narrowest choice and never
 * leaves it, and Back is Cancel.
 */
import { useEffect } from 'react';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';
import type { ScopeOption } from '../library/scope';
import { t, type MessageKey } from '../i18n';

const choiceKey = (kind: ScopeOption['kind']) => `scope-${kind}`;

const WORDS: Record<ScopeOption['kind'], MessageKey> = {
  episode: 'settings.scope.episode',
  selection: 'settings.scope.selection',
  season: 'settings.scope.season',
  series: 'settings.scope.series',
};

interface Props {
  action: 'again' | 'unlink';
  /** What was pressed: the file or the show, as the list names it. */
  name: string;
  options: ScopeOption[];
  onChoose: (option: ScopeOption) => void;
  onCancel: () => void;
}

export default function ScopeDialog({ action, name, options, onChoose, onCancel }: Props) {
  const { ref, focusKey } = useFocusGroup('menu', { current: choiceKey(options[0].kind) });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  const heading = t(action === 'again' ? 'settings.scope.againHeading' : 'settings.scope.unlinkHeading');
  return (
    <FocusProvider value={focusKey}>
      <div className="leave-backdrop" onClick={onCancel}>
        <div
          className="leave scope-dialog"
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={heading}
        >
          <h2>{heading}</h2>
          <p className="muted scope-name">{name}</p>
          <div className="leave-choices">
            {options.map((option) => (
              <FocusButton
                key={option.kind}
                focusKey={choiceKey(option.kind)}
                className="leave-choice"
                onSelect={() => onChoose(option)}
              >
                {t(WORDS[option.kind], { files: t('library.scan.files', { n: option.ids.length }) })}
              </FocusButton>
            ))}
            <FocusButton className="leave-choice leave-cancel" onSelect={onCancel}>
              {t('common.cancel')}
            </FocusButton>
          </div>
        </div>
      </div>
    </FocusProvider>
  );
}
