/**
 * A film series' tile among the films (filmShelf.ts): drawn as a card, opens
 * the series' page. Its tick (and OK held) marks every film of it.
 */
import { memo } from 'react';
import Art from './Art';
import CardMeta from './CardMeta';
import CardTick from './CardTick';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import { useFocusLeaf } from './focusGroups';
import { countState, sizedPoster } from './poster';
import type { FilmCollection } from './filmShelf';
import { useHoldPress } from './useHoldPress';
import { toggleFilmsWatched } from './watchedActions';
import { useAppLanguage } from '../i18n';

interface Props {
  collection: FilmCollection;
  onSelect?: (id: string) => void;
  focusKey: string;
}

/** "2001–2011", one year when they share it, nothing when none is known. */
function years({ firstYear, year }: FilmCollection): string {
  if (firstYear === null || year === null) return '';
  return firstYear === year ? String(year) : `${firstYear}–${year}`;
}

export default memo(function CollectionCard({ collection, onSelect, focusKey }: Props) {
  // Memoised, so told of a change of language by itself.
  useAppLanguage();
  const { ref, focused, navProps } = useFocusLeaf({
    focusKey,
    onSelect: () => onSelect?.(collection.id),
  });
  const { cover, rating } = collection;
  const state = countState(collection.films.length, collection.seen, collection.watched);
  const toggle = () => void toggleFilmsWatched(collection, state.watched);
  const hold = useHoldPress({ focused, onPress: () => onSelect?.(collection.id), onHold: toggle });

  return (
    <div
      ref={ref}
      className={`card ${focused ? 'focused' : ''}`}
      onClick={() => onSelect?.(collection.id)}
      onContextMenu={hold.onContextMenu}
      role="button"
      tabIndex={0}
      {...navProps}
    >
      <div className="card-art">
        <Art
          local={cover.poster_path}
          remote={sizedPoster(cover.poster_url, 'w500')}
          lazy
          thumbRem={9.5}
          fallback={<DrawnPoster title={collection.title} year={collection.firstYear} />}
        />
        {state.badge && <span className="card-badge">{state.badge}</span>}
        <CardTick watched={state.watched} onToggle={toggle} />
      </div>
      <ScrollingText className="card-title">{collection.title}</ScrollingText>
      <CardMeta
        facts={[years(collection), rating ? `★ ${rating.toFixed(1)}` : ''].filter(Boolean).join(' · ')}
        kind="collection"
      />
    </div>
  );
});
