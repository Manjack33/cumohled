/**
 * A film series' page, from its tile on the Films shelf: every film of it in
 * release order, those not in the library among them (OtherFilmCard.tsx).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CardGrid from './CardGrid';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { filmCollection, gridKey, seriesEntry } from './filmShelf';
import { filmSeries, type FilmSeriesList, type OtherFilm, type Title } from './api';
import { useWatchedChanged } from './watchedActions';
import { useSeriesFetch } from '../metadata/releases';
import { useSeriesNames } from '../metadata/seriesNames';
import { t } from '../i18n';

interface Props {
  /** TMDB's id of the series. */
  id: string;
  titles: Title[];
  onSelect: (title: Title) => void;
  /** A film of the series not in the library pressed. */
  onSelectFilm: (film: OtherFilm) => void;
  onBack: () => void;
}

const PAGE_KEY = 'film-series-page';
const BACK_KEY = 'film-series-back';

export default function FilmSeriesPage({ id, titles, onSelect, onSelectFilm, onBack }: Props) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: PAGE_KEY });
  const names = useSeriesNames();
  const series = useMemo(() => filmCollection(titles, id, names), [titles, id, names]);

  /** The whole series as last read; null until it has been. */
  const [list, setList] = useState<FilmSeriesList | null>(null);
  /** The films held, for when the whole cannot be read. */
  const held = useRef(series);
  useEffect(() => {
    held.current = series;
  });
  const reads = useRef(0);
  const read = useCallback(() => {
    const asked = ++reads.current;
    return filmSeries(id)
      .catch((e: unknown): FilmSeriesList => {
        console.warn('film series:', e);
        return { films: (held.current?.films ?? []).map((title) => ({ held: title })), complete: false };
      })
      .then((next) => {
        if (asked === reads.current) setList(next);
      });
  }, [id]);
  // Again whenever the library has changed, or a film not held was marked.
  useEffect(() => void read(), [read, titles]);
  useWatchedChanged(read);
  useSeriesFetch(series ? id : null, () => void read());

  // With nothing of it held any more there is no series here to show.
  const entries = useMemo(() => (series ? (list?.films ?? []).map(seriesEntry) : []), [series, list]);
  const owned = list?.films.filter((film) => 'held' in film).length ?? 0;
  useLanding(!series ? BACK_KEY : entries[0] ? gridKey('grid', entries[0]) : null);

  return (
    <FocusProvider value={focusKey}>
      <div className="search" ref={ref}>
        <FocusGroup kind="row" className="grid-head">
          <FocusButton focusKey={BACK_KEY} className="back-button" onSelect={onBack}>
            {t('common.back')}
          </FocusButton>
          {series && (
            <h2 className="grid-heading">
              {series.title}{' '}
              <span className="muted">{list?.complete ? `${owned}/${list.films.length}` : series.films.length}</span>
            </h2>
          )}
        </FocusGroup>
        {!series && <p className="muted">{t('lists.collection.gone')}</p>}
        <CardGrid name="grid" entries={entries} onSelect={onSelect} onSelectFilm={onSelectFilm} fromAboveFirst />
      </div>
    </FocusProvider>
  );
}
