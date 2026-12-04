/**
 * How file and folder names are read, said in the app: an information button
 * at the right end of the bar over Needs attention and the dialog it opens.
 * The two are apart: the bar is a layer of its own (it sticks), so the dialog
 * is drawn outside it. What it says is what
 * parse.ts, the scanner (scanner.rs) and the matcher do; keep it so.
 *
 * A menu like "Identify / Edit metadata": the ring never leaves it, Back closes
 * it and the ring goes back to the button (focusStore.ts). Its parts can hold
 * the ring, so that a remote scrolls through the text.
 */
import { useEffect } from 'react';
import { useFocusGroup, useFocusLeaf } from '../ui/focusGroups';
import FocusButton from '../ui/FocusButton';
import FocusGroup, { FocusProvider } from '../ui/FocusGroup';
import { t, type MessageKey } from '../i18n';
import './fixmatch.css';

export interface Part {
  heading: MessageKey;
  text: MessageKey[];
  /** Names as they would be written, a line each. */
  examples?: MessageKey;
}

const PARTS: Part[] = [
  {
    heading: 'library.names.films',
    text: ['library.names.filmsText', 'library.names.filmsMore'],
    examples: 'library.names.filmsExamples',
  },
  {
    heading: 'library.names.series',
    text: ['library.names.seriesText', 'library.names.seriesMore'],
    examples: 'library.names.seriesExamples',
  },
  {
    heading: 'library.names.ignored',
    text: ['library.names.ignoredText', 'library.names.ignoredFiles', 'library.names.ignoredFolders'],
  },
  {
    heading: 'library.names.waiting',
    text: ['library.names.waitingText', 'library.names.waitingDo', 'library.names.waitingId'],
  },
];

const partKey = (index: number) => `names-help-part-${index}`;

export function NamesHelpButton({ onOpen }: { onOpen: () => void }) {
  return <InfoButton label={t('library.names.open')} onOpen={onOpen} />;
}

/** The information button of a list's bar: what it opens is its label. */
export function InfoButton({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <FocusButton className="names-help-open" label={label} tip={label} onSelect={onOpen}>
      <svg viewBox="0 0 24 24" width="1.25em" height="1.25em" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="7.5" r="1.4" fill="currentColor" />
        <path d="M12 11v6.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </FocusButton>
  );
}

export function NamesDialog({ onClose }: { onClose: () => void }) {
  return (
    <InfoDialog
      titleKey="library.names.heading"
      introKey="library.names.intro"
      parts={PARTS}
      onClose={onClose}
    />
  );
}

/** A text to read, in parts under a heading of its own. */
export function InfoDialog({
  titleKey,
  introKey,
  parts,
  onClose,
}: {
  titleKey: MessageKey;
  introKey: MessageKey;
  parts: Part[];
  onClose: () => void;
}) {
  const { ref, focusKey } = useFocusGroup('menu', { current: partKey(0) });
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
      <div className="leave-backdrop" onClick={onClose}>
        <div
          className="leave wrong-title names-help"
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={t(titleKey)}
        >
          {parts.map((part, index) => (
            <PartBlock
              key={part.heading}
              part={part}
              index={index}
              top={index === 0 ? { heading: titleKey, intro: introKey } : undefined}
            />
          ))}
          <FocusGroup kind="row" className="settings-row wrong-title-foot">
            <FocusButton className="btn-primary files-close" onSelect={onClose}>
              {t('common.close')}
            </FocusButton>
          </FocusGroup>
        </div>
      </div>
    </FocusProvider>
  );
}

/**
 * One part of the text. It holds the ring but does nothing: Up and Down walk
 * the parts and the dialog scrolls with them. A component of its own, so it
 * registers inside the dialog. The first carries the dialog's heading, which
 * is then in sight whenever the top is.
 */
function PartBlock({
  part,
  index,
  top,
}: {
  part: Part;
  index: number;
  top?: { heading: MessageKey; intro: MessageKey };
}) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLDivElement>({ focusKey: partKey(index) });
  return (
    <div ref={ref} className={`names-help-part ${focused ? 'focused' : ''}`} {...navProps}>
      {top && (
        <>
          <h2>{t(top.heading)}</h2>
          <p>{t(top.intro)}</p>
        </>
      )}
      <h3>{t(part.heading)}</h3>
      {part.text.map((key) => (
        <p key={key}>{t(key)}</p>
      ))}
      {part.examples && <pre>{t(part.examples)}</pre>}
    </div>
  );
}
