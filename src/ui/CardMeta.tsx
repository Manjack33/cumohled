/** The caption line under a poster: year and rating at the left, what it is at the far right. */
import { t } from '../i18n';

interface Props {
  facts: string | number;
  /** `movie` says `Film`; `series` says its seasons, when any is counted. */
  kind: string;
  seasons?: number;
}

export default function CardMeta({ facts, kind, seasons = 0 }: Props) {
  const what =
    kind === 'movie'
      ? t('home.card.film')
      : kind === 'series' && seasons > 0
        ? t('home.card.seasons', { n: seasons })
        : null;
  return (
    <div className="card-meta">
      <span className="card-meta-facts">{facts}</span>
      {what && <span className="card-meta-kind">{what}</span>}
    </div>
  );
}
