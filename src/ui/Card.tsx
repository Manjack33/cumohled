/**
 * A poster card. A control of the focus engine so the same component serves
 * mouse and D-pad without a separate TV variant — building two card
 * components would guarantee they drift apart.
 */
import { memo, useEffect } from 'react';
import { FocusProvider } from './FocusGroup';
import { useFocusLeaf } from './focusGroups';
import Art from './Art';
import CardMeta from './CardMeta';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import type { Title } from './api';
import { posterState, seasonCount, sizedPoster } from './poster';
import { seasonRangeText } from '../universes/seasons';
import type { SeasonRange } from '../universes/types';
import { isMyListKey, toggleMyList, useOnMyList } from '../library/myList';
import CardTick from './CardTick';
import CardSeries from './CardSeries';
import { useFilmSeriesName } from '../metadata/seriesNames';
import { useHoldPress } from './useHoldPress';
import { toggleTitleWatched } from './watchedActions';
import { t, useAppLanguage } from '../i18n';

interface Props {
  title: Title;
  onSelect: (title: Title) => void;
  /**
   * Stable across remounts, so Back can put focus back on this card. Unique per
   * place the card appears: the same title sits in several rails at once.
   */
  focusKey?: string;
  /** A line under the title saying why it is here — "with …" in search. */
  note?: string | null;
  /** A universe's season item: the seasons it stands for. Said inside the poster; the count is theirs only. */
  seasons?: SeasonRange;
  /** Ticked whatever the files held say: in a universe, where unowned episodes count too. */
  watched?: boolean;
  /** What the tick, OK held and the right button do instead of marking the files held; told what shows. */
  onToggleWatched?: (shown: boolean) => void;
}

/**
 * Memoised: a rail redraws itself every time focus enters or leaves it, and
 * its thirty cards have no reason to follow. Their props are stable — the
 * title rows are the ones already on screen when a reload brought back the
 * same data (keepSame.ts) and `onSelect` is one function for the whole shell.
 */
export default memo(function Card({
  title,
  onSelect,
  focusKey: key,
  note,
  seasons,
  watched,
  onToggleWatched,
}: Props) {
  // Memoised, so told of a change of language by itself.
  useAppLanguage();
  const { ref, focused, focusKey, navProps } = useFocusLeaf({
    focusKey: key,
    onSelect: () => onSelect(title),
  });

  const own = posterState(title, seasons);
  const state = watched ? { watched: true, progress: null, badge: null } : own;
  const badge = state.badge && <span className="card-badge">{state.badge}</span>;
  const listed = useOnMyList(title.id);
  const series = useFilmSeriesName(title.kind === 'movie' ? title.collection_id : null, title.collection_name);

  // L puts the focused card on My list or takes it off. Only the focused
  // card listens, so one press is one card. A remote has no letters: the
  // title's page has the button.
  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isMyListKey(e)) return;
      e.preventDefault();
      // Taken off My list's own rail, the card goes: the ring goes to the
      // card sliding into its place by itself (focusModel.ts, `recover`).
      void toggleMyList(title.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focused, title.id]);

  const toggle = () =>
    onToggleWatched ? onToggleWatched(state.watched) : void toggleTitleWatched(title, state.watched);
  // OK opens the title's page; held, or the right button, marks it watched.
  const hold = useHoldPress({ focused, onPress: () => onSelect(title), onHold: toggle });

  return (
    <FocusProvider value={focusKey}>
      <div
        ref={ref}
        className={`card ${focused ? 'focused' : ''}`}
        onClick={() => onSelect(title)}
        onContextMenu={hold.onContextMenu}
        role="button"
        tabIndex={0}
        {...navProps}
      >
        <div className="card-art">
          <Art
            local={title.poster_path}
            remote={sizedPoster(title.poster_url, 'w500')}
            lazy
            thumbRem={9.5}
            fallback={<DrawnPoster title={title.title} year={title.year} />}
          />
          {seasons || series ? (
            <span className="card-foot">
              {seasons && <span className="card-season">{seasonRangeText(seasons)}</span>}
              {series && <CardSeries name={series} />}
              {badge}
            </span>
          ) : (
            badge
          )}
          {listed && <span className="card-listed" aria-label={t('home.card.onMyList')} title={t('home.card.onMyList')} />}
          <CardTick watched={state.watched} onToggle={toggle} />
          {state.progress !== null && (
            <span className="card-progress" aria-hidden="true">
              <span style={{ width: `${state.progress * 100}%` }} />
            </span>
          )}
        </div>
        <ScrollingText className="card-title">{title.title}</ScrollingText>
        <CardMeta
          facts={`${title.year ?? ''}${title.rating ? ` · ★ ${title.rating.toFixed(1)}` : ''}`}
          kind={title.kind}
          seasons={seasonCount(title)}
        />
        {note && <ScrollingText className="card-note">{note}</ScrollingText>}
      </div>
    </FocusProvider>
  );
});
