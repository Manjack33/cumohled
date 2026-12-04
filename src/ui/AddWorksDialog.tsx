/**
 * Adding works to a phase: a search of the library and TMDB for films and
 * series, the library's first; several can be picked, across searches. A series
 * is added whole. In the TV layout the on-screen keyboard is under the field,
 * as in Search: OK on it goes to the results, the field brings it back.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import FocusInput from './FocusInput';
import Art from './Art';
import OnScreenKeyboard from './OnScreenKeyboard';
import type { Title } from './api';
import { navFocused, useFocusWithin } from './focusStore';
import { oskKey } from './keyboardLayout';
import { useTvMode } from './tv';
import { typedKey } from './typedKey';
import { useFocusAfter } from './useFocusAfter';
import { describeFailure } from '../metadata/reach';
import { offerKey, offers, searchWorks, toItem, type Found, type Offer } from '../universes/addWorks';
import type { UniverseDef, UniverseItem } from '../universes/types';
import { t } from '../i18n';

const SEARCH_KEY = 'edit-add-search';
const CLOSE_KEY = 'edit-add-close';
const LETTERS_KEY = 'edit-add-letters';
const rowKey = (offer: Offer) => `edit-add-row:${offerKey(offer)}`;
/** The search waits this long after the last letter. */
const TYPING_MS = 500;

interface Props {
  def: UniverseDef;
  groupId: string;
  titles: Title[];
  onAdd: (items: UniverseItem[]) => void;
  onClose: () => void;
}

export default function AddWorksDialog({ def, groupId, titles, onAdd, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<ReadonlyMap<string, Offer>>(new Map());
  /** The newest search: an older answer is out of date. */
  const asked = useRef<{ text: string; answer: Promise<Found | null> } | null>(null);

  /** TMDB's answer; null when it failed or another search has taken over. */
  const search = (query: string): Promise<Found | null> => {
    const text = query.trim();
    if (asked.current?.text === text) return asked.current.answer;
    const mine = { text, answer: Promise.resolve<Found | null>(null) };
    asked.current = mine;
    setError(null);
    if (!text) {
      setFound(null);
      setSearching(false);
      return mine.answer;
    }
    setSearching(true);
    mine.answer = searchWorks(text).then(
      (answer) => {
        if (asked.current !== mine) return null;
        setFound(answer);
        setSearching(false);
        return answer;
      },
      async (e) => {
        const words = await describeFailure(e);
        if (asked.current !== mine) return null;
        // The same words may be asked again.
        asked.current = null;
        setFound(null);
        setError(words);
        setSearching(false);
        return null;
      }
    );
    return mine.answer;
  };

  useEffect(() => {
    const id = window.setTimeout(() => void search(query), TYPING_MS);
    return () => window.clearTimeout(id);
  }, [query]);

  const list = useMemo(() => offers(found, query, def, groupId, titles), [found, query, def, groupId, titles]);
  const open = list.find((o) => !o.inGroup);

  const tv = useTvMode();
  const onBox = useFocusWithin(SEARCH_KEY, true);
  const onLetters = useFocusWithin(LETTERS_KEY, true);
  // The keyboard's OK puts it away; the field brings it back.
  const [done, setDone] = useState(false);
  if (done && onBox) setDone(false);
  const focusAfter = useFocusAfter();
  const leaveLetters = (to: string) => {
    setDone(true);
    focusAfter(to);
  };
  /** OK on the keyboard: to the first result that can be picked, waited for if need be. */
  const showResults = async () => {
    // The library's matches are there at once; TMDB's may still be on the way.
    const answered = !searching && asked.current?.text === query.trim();
    if (open && (open.owned || answered)) return leaveLetters(rowKey(open));
    const answer = await search(query);
    const first = offers(answer, query, def, groupId, titles).find((o) => !o.inGroup);
    // Not if the ring has moved on while waiting.
    if (first && navFocused()?.startsWith(oskKey(''))) leaveLetters(rowKey(first));
  };

  const toggle = (offer: Offer) =>
    setPicks((map) => {
      const next = new Map(map);
      if (!next.delete(offerKey(offer))) next.set(offerKey(offer), offer);
      return next;
    });

  return (
    <EditDialog
      title={t('universes.edit.add.title')}
      className={tv ? 'edit-letters' : ''}
      current={SEARCH_KEY}
      onClose={onClose}
      // Back on the keyboard only puts it away.
      onBack={tv && onLetters ? () => leaveLetters(open ? rowKey(open) : CLOSE_KEY) : undefined}
      onKey={tv && onLetters ? (e) => typedKey(e, query, setQuery) : undefined}
    >
      <FocusInput
        focusKey={SEARCH_KEY}
        className="search-input edit-name-input"
        label={t('universes.edit.add.search')}
        placeholder={t('universes.edit.add.search')}
        value={query}
        onChange={setQuery}
        onEnter={() => void search(query)}
      />
      {tv && !done && (
        <FocusGroup kind="panel" focusKey={LETTERS_KEY} className="edit-letters-panel">
          <OnScreenKeyboard value={query} onChange={setQuery} onDone={() => void showResults()} />
        </FocusGroup>
      )}
      {error && <p className="detail-error">{error}</p>}
      <p className="muted">
        {searching ? t('universes.edit.add.searching') : found && list.length === 0 ? t('universes.edit.add.none') : ''}
      </p>
      <FocusGroup kind="panel" className="shortcuts-list edit-list" focusable={open !== undefined}>
        {list.map((offer) => {
          const key = offerKey(offer);
          const picked = picks.has(key);
          return (
            <FocusButton
              key={key}
              focusKey={rowKey(offer)}
              className={`edit-row ${picked ? 'chosen' : ''}`}
              disabled={offer.inGroup}
              onSelect={() => toggle(offer)}
            >
              <span className="edit-check" aria-hidden="true">
                {picked ? '✓' : ''}
              </span>
              <span className="edit-thumb">
                <Art local={offer.poster} remote={offer.candidate.posterUrl ?? null} lazy thumbRem={2.5} />
              </span>
              <span className="edit-row-words">
                <span>
                  {offer.candidate.title}
                  {offer.candidate.year ? ` (${offer.candidate.year})` : ''}
                </span>
                <span className="muted">
                  {[
                    offer.isSeries ? t('universes.edit.add.series') : t('home.card.film'),
                    offer.owned ? t('universes.edit.add.owned') : null,
                    offer.inGroup ? t('universes.edit.add.inGroup') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </FocusButton>
          );
        })}
      </FocusGroup>
      <FocusGroup kind="row" className="edit-dialog-foot">
        <FocusButton
          className="btn-primary"
          disabled={picks.size === 0}
          onSelect={() => onAdd([...picks.values()].map(toItem))}
        >
          {picks.size === 0 ? t('universes.link.pick') : t('universes.edit.add.go', { n: picks.size })}
        </FocusButton>
        <FocusButton focusKey={CLOSE_KEY} className="btn-secondary" onSelect={onClose}>
          {t('common.close')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}
