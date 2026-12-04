/**
 * A film of a film series that the library holds no file of, on the series'
 * page and in its row on a film's page: drawn as a universe's work not in the
 * library, dimmed and saying so, or that it is still to come. A press opens its
 * page; its tick (and OK held, and the right button) marks it watched. One
 * still to come has no tick, and holding OK or the right button does nothing.
 */
import { memo } from 'react';
import Art from './Art';
import CardMeta from './CardMeta';
import CardSeries from './CardSeries';
import CardTick from './CardTick';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import { FocusProvider } from './FocusGroup';
import { useFocusLeaf } from './focusGroups';
import { sizedPoster } from './poster';
import { useHoldPress } from './useHoldPress';
import { toggleFilmWatched } from './watchedActions';
import { useFilmSeriesName } from '../metadata/seriesNames';
import type { OtherFilm } from './api';
import { t, useAppLanguage } from '../i18n';
import './universes.css';

interface Props {
  film: OtherFilm;
  onSelect?: (film: OtherFilm) => void;
  focusKey: string;
  /** A line under the title, as a card's. */
  note?: string | null;
}

export default memo(function OtherFilmCard({ film, onSelect, focusKey: key, note }: Props) {
  // Memoised, so told of a change of language by itself.
  useAppLanguage();
  const { ref, focused, focusKey, navProps } = useFocusLeaf({ focusKey: key, onSelect: () => onSelect?.(film) });
  const series = useFilmSeriesName(film.collection_id, film.collection_name);
  const markable = !film.upcoming;
  const toggle = () => void toggleFilmWatched(film, film.watched);
  const hold = useHoldPress({
    focused,
    onPress: () => onSelect?.(film),
    onHold: () => (markable ? toggle() : undefined),
    rightButton: markable,
  });

  return (
    <FocusProvider value={focusKey}>
      <div
        ref={ref}
        className={`card universe-missing ${focused ? 'focused' : ''}`}
        onClick={() => onSelect?.(film)}
        onContextMenu={hold.onContextMenu}
        role="button"
        tabIndex={0}
        aria-label={t(film.upcoming ? 'home.card.upcomingOpen' : 'universes.item.open', { title: film.title })}
        {...navProps}
      >
        <div className="card-art">
          <Art
            local={film.poster_path}
            remote={sizedPoster(film.poster_url, 'w500')}
            lazy
            thumbRem={9.5}
            fallback={<DrawnPoster title={film.title} year={film.year} />}
          />
          <span className="card-foot universe-foot-stack">
            <span className="card-badge">{t(film.upcoming ? 'home.card.upcoming' : 'universes.item.missing')}</span>
            {series && <CardSeries name={series} />}
          </span>
          {markable && <CardTick watched={film.watched} onToggle={toggle} />}
        </div>
        <ScrollingText className="card-title">{film.title}</ScrollingText>
        <CardMeta facts={film.year ?? ''} kind="movie" />
        {note && <ScrollingText className="card-note">{note}</ScrollingText>}
      </div>
    </FocusProvider>
  );
});
