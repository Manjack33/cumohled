/**
 * Search in the top bar at a desk, where there is a keyboard: a field in the
 * place of the TV layout's button. Typing in it opens the Search page
 * (Browse.tsx); the bar stays drawn through that, so the field keeps the
 * text, the cursor and whatever an input method is composing.
 */
import { useRef } from 'react';
import FocusInput from './FocusInput';
import { TOP_SEARCH_KEY } from './searchBar';
import { t } from '../i18n';

interface Props {
  query: string;
  /** The Search page is up: a click into the field edits what is there. */
  searching: boolean;
  onType: (value: string) => void;
  /** Enter: back to the results of what the field still holds. */
  onSubmit: () => void;
}

export default function TopSearch({ query, searching, onType, onSubmit }: Props) {
  /** The click that gave the field typing focus has selected the old text. */
  const selected = useRef(false);

  return (
    <FocusInput
      focusKey={TOP_SEARCH_KEY}
      className="nav-search nav-search-input"
      value={query}
      onChange={onType}
      onEnter={onSubmit}
      placeholder={t('common.nav.searchButton')}
      label={t('common.nav.searchButton')}
      // Elsewhere the field still holds the last search: arriving selects it,
      // so typing starts a new one, and Enter returns to the old.
      onFocus={(input) => {
        if (searching || !input.value) return;
        input.select();
        selected.current = true;
      }}
      // The release of that same click would put a cursor in its place.
      onMouseUp={(e) => {
        if (selected.current) e.preventDefault();
        selected.current = false;
      }}
    />
  );
}
