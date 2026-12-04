/** A film series' page, from its tile on the Films shelf: the films held, in release order. */
import { useMemo } from 'react';
import CardGrid from './CardGrid';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { useLanding } from './focusStore';
import { filmCollection, gridKey } from './filmShelf';
import type { Title } from './api';
import { useSeriesNames } from '../metadata/seriesNames';
import { t } from '../i18n';

interface Props {
  /** TMDB's id of the series. */
  id: string;
  titles: Title[];
  onSelect: (title: Title) => void;
  onBack: () => void;
}

const PAGE_KEY = 'film-series-page';
const BACK_KEY = 'film-series-back';

export default function FilmSeriesPage({ id, titles, onSelect, onBack }: Props) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: PAGE_KEY });
  const names = useSeriesNames();
  const series = useMemo(() => filmCollection(titles, id, names), [titles, id, names]);
  const entries = useMemo(() => (series?.films ?? []).map((title) => ({ title })), [series]);
  useLanding(entries[0] ? gridKey('grid', entries[0]) : BACK_KEY);

  return (
    <FocusProvider value={focusKey}>
      <div className="search" ref={ref}>
        <FocusGroup kind="row" className="grid-head">
          <FocusButton focusKey={BACK_KEY} className="back-button" onSelect={onBack}>
            {t('common.back')}
          </FocusButton>
          {series && (
            <h2 className="grid-heading">
              {series.title} <span className="muted">{series.films.length}</span>
            </h2>
          )}
        </FocusGroup>
        {!series && <p className="muted">{t('lists.collection.gone')}</p>}
        <CardGrid name="grid" entries={entries} onSelect={onSelect} fromAboveFirst />
      </div>
    </FocusProvider>
  );
}
