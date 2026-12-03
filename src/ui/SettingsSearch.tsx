/**
 * Settings' search box (PLAN.md phase 1): a box at the top of the section
 * list, and the matches where the open section would be. OK on a match opens
 * its section and puts the ring on that setting — on the chosen choice of a
 * row, in a field, or on a heading's first control.
 *
 * Mouse, keyboard and remote alike (owner: all three equal): typing into the
 * box shows the matches at once; in the TV layout, OK on the box brings
 * Skrin's own letters up above them, as Search does (OK on those puts them
 * away until the box is landed on again), and on a system with its own
 * keyboard (Android) OK opens that instead.
 */
import { focusTo } from './focus';
import { useMemo, useState } from 'react';
import { useCapabilities } from '../capabilities';
import FocusButton from './FocusButton';
import FocusInput from './FocusInput';
import OnScreenKeyboard from './OnScreenKeyboard';
import { useFocusAfter } from './useFocusAfter';
import { useFocusWithin } from './focusStore';
import { searchSettings, type SettingEntry, type SettingMatch } from './settingsIndex';
import { t, useAppLanguage } from '../i18n';

const SEARCH_BOX_KEY = 'settings-search';
const FIRST_RESULT_KEY = 'settings-search:0';

export function SearchBox({
  query,
  onChange,
  onOpen,
}: {
  query: string;
  onChange: (query: string) => void;
  /** OK on the box: the TV layout's letters come up. */
  onOpen: () => void;
}) {
  return (
    <div className="settings-search-box">
      <FocusInput
        focusKey={SEARCH_BOX_KEY}
        className="settings-input"
        value={query}
        onChange={onChange}
        // With matches, Enter goes to the first; without, it opens the letters.
        onEnter={() => {
          if (!query.trim()) return onOpen();
          // Typing left too: a box clicked into holds the caret without the
          // ring, and would take the next Enter back to itself.
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          focusTo(FIRST_RESULT_KEY);
        }}
        placeholder={t('settings.find.placeholder')}
      />
    </div>
  );
}

export function SearchResults({
  query,
  onChange,
  letters,
  onPick,
}: {
  query: string;
  onChange: (query: string) => void;
  /** The TV layout: Skrin's own letters above the matches. */
  letters: boolean;
  onPick: (entry: SettingEntry) => void;
}) {
  const can = useCapabilities();
  const language = useAppLanguage();
  // The language is not read here, but the words searched are in it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const matches = useMemo(() => searchSettings(query, can), [query, can, language]);
  // OK on the letters puts them away; landing on the box brings them back.
  const onBox = useFocusWithin(SEARCH_BOX_KEY, true);
  const [done, setDone] = useState(false);
  if (done && onBox) setDone(false);
  const focusAfter = useFocusAfter();
  const showMatches = () => {
    if (matches.length === 0) return;
    setDone(true);
    focusAfter(FIRST_RESULT_KEY);
  };

  return (
    <section className="settings-section settings-search">
      <h2>{t('common.nav.search')}</h2>
      {letters && !done && (
        <OnScreenKeyboard value={query} onChange={onChange} onDone={showMatches} />
      )}
      {!query.trim() ? (
        <p className="settings-intro">
          {t('settings.find.hint')}
        </p>
      ) : matches.length === 0 ? (
        <p className="settings-intro">{t('settings.find.nothing', { query: query.trim() })}</p>
      ) : (
        <ul className="settings-search-results">
          {matches.map((m, i) => (
            // By place as well as entry: the spatial library keeps a button's
            // first focus key, so a match that moved up as more was typed
            // would still answer to its old place, and Enter in the box
            // found no first match.
            <li key={`${i}:${m.entry.section}:${m.entry.label}`}>
              <FocusButton
                focusKey={`settings-search:${i}`}
               
                className="settings-search-result"
                onSelect={() => onPick(m.entry)}
              >
                <span>{t(m.entry.label)}</span>
                <span className="muted">{where(m)}</span>
              </FocusButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function where(m: SettingMatch): string {
  return m.value ? `${m.sectionName} · ${m.value}` : m.sectionName;
}
