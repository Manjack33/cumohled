/**
 * The dropdowns above the Films and TV shows grids (filmShelf.ts has what
 * they do): genres, several at once, and on Films what to show of film series.
 */
import FilterMenu from './FilterMenu';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { genreName } from './genreNames';
import { COLLECTION_VIEWS, type CollectionView, type FilmFilters, type GenreMatch } from './filmShelf';
import { compareText } from '../i18n/format';
import { t, type MessageKey } from '../i18n';

const MATCHES: { value: GenreMatch; label: MessageKey }[] = [
  { value: 'all', label: 'home.films.and' },
  { value: 'any', label: 'home.films.or' },
];

const VIEW_LABELS: Record<CollectionView, MessageKey> = {
  all: 'home.films.view.all',
  hideCollections: 'home.films.view.hideCollections',
  hideWithFilms: 'home.films.view.hideWithFilms',
  hideMembers: 'home.films.view.hideMembers',
  onlyCollections: 'home.films.view.onlyCollections',
};

const GENRES = 'grid-genres';
const COLLECTIONS = 'grid-collections';
const matchKey = (match: GenreMatch) => `${GENRES}-match:${match}`;
const viewKey = (view: CollectionView) => `${COLLECTIONS}:${view}`;

interface Props {
  filters: FilmFilters;
  /** The genres to choose from, as stored. */
  genres: string[];
  onChange: (next: FilmFilters) => void;
  /** The Films page: the film series dropdown too. */
  collections: boolean;
}

export default function FilmFilterControls({ filters, genres, onChange, collections }: Props) {
  const chosen = filters.genres.length;
  const sorted = genres
    .map((genre) => ({ genre, name: genreName(genre) }))
    .sort((a, b) => compareText(a.name, b.name));
  const toggle = (genre: string) =>
    onChange({
      ...filters,
      genres: filters.genres.includes(genre)
        ? filters.genres.filter((g) => g !== genre)
        : [...filters.genres, genre],
    });

  return (
    <>
      {sorted.length > 0 && (
        <FilterMenu
          name={GENRES}
          text={chosen > 0 ? t('home.films.genresChosen', { n: chosen }) : t('home.films.genres')}
          title={t('home.films.genres')}
          chosen={chosen > 0}
          current={matchKey(filters.match)}
        >
          {() => (
            <>
              <FocusGroup kind="row" current={matchKey(filters.match)} className="filter-match">
                {MATCHES.map((m) => (
                  <FocusButton
                    key={m.value}
                    focusKey={matchKey(m.value)}
                    className={`choice ${filters.match === m.value ? 'chosen' : ''}`}
                    title={t(m.value === 'all' ? 'home.films.andMeans' : 'home.films.orMeans')}
                    onSelect={() => onChange({ ...filters, match: m.value })}
                  >
                    {t(m.label)}
                  </FocusButton>
                ))}
              </FocusGroup>
              {/* Never disabled: a button turned off under the ring strands it. */}
              <FocusButton
                focusKey={`${GENRES}-clear`}
                className="choice filter-clear"
                onSelect={() => onChange({ ...filters, genres: [] })}
              >
                {t('home.films.clear')}
              </FocusButton>
              <div className="filter-list">
                {sorted.map(({ genre, name }) => {
                  const on = filters.genres.includes(genre);
                  return (
                    <FocusButton
                      key={genre}
                      focusKey={`${GENRES}:${genre}`}
                      className={`choice ${on ? 'chosen' : ''}`}
                      onSelect={() => toggle(genre)}
                    >
                      {on ? '✓ ' : ''}
                      {name}
                    </FocusButton>
                  );
                })}
              </div>
            </>
          )}
        </FilterMenu>
      )}
      {collections && (
        <FilterMenu
          name={COLLECTIONS}
          text={
            filters.collections === 'all'
              ? t('home.films.collections')
              : t(VIEW_LABELS[filters.collections])
          }
          title={t('home.films.collections')}
          chosen={filters.collections !== 'all'}
          current={viewKey(filters.collections)}
        >
          {(close) => (
            <div className="filter-list">
              {COLLECTION_VIEWS.map((view) => {
                const on = filters.collections === view;
                return (
                  <FocusButton
                    key={view}
                    focusKey={viewKey(view)}
                    className={`choice ${on ? 'chosen' : ''}`}
                    onSelect={() => {
                      close();
                      if (!on) onChange({ ...filters, collections: view });
                    }}
                  >
                    {on ? '✓ ' : ''}
                    {t(VIEW_LABELS[view])}
                  </FocusButton>
                );
              })}
            </div>
          )}
        </FilterMenu>
      )}
    </>
  );
}
