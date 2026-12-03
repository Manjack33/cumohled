/** The caption line under a poster: year and rating at the left, what it is at the far right. */
import ScrollingText from './ScrollingText';
import { t } from '../i18n';

interface Props {
  facts: string | number;
  /** `movie` says `Film`; `series` says its seasons, when any is counted; `collection` says so. */
  kind: string;
  seasons?: number;
}

export default function CardMeta({ facts, kind, seasons = 0 }: Props) {
  const what =
    kind === 'movie'
      ? t('home.card.film')
      : kind === 'series' && seasons > 0
        ? t('home.card.seasons', { n: seasons })
        : kind === 'collection'
          ? t('home.card.collection')
          : null;
  return (
    <div className="card-meta">
      <ScrollingText as="span" className="card-meta-facts">
        {facts}
      </ScrollingText>
      {what && <span className="card-meta-kind">{what}</span>}
    </div>
  );
}
