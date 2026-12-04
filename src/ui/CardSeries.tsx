/** A film series' name at the foot of a poster, where a split show's seasons stand. */
import ScrollingText from './ScrollingText';

export default function CardSeries({ name }: { name: string }) {
  // The pill holds the line: measured inside its padding, a long name scrolls whole.
  return (
    <span className="card-season">
      <ScrollingText as="span" className="card-series">
        {name}
      </ScrollingText>
    </span>
  );
}
