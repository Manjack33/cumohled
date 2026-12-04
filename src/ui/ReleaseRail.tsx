/**
 * Home's rows of what is newly out and what is missing (metadata/releases.ts).
 * A tile is a poster as a film's card draws it, with a show's episodes or a
 * film's series at the foot of the picture. Pressing it opens the title's page;
 * its tick (and OK held, and the right button) marks what it stands for
 * watched, which takes it off the list. The heading always opens the full list
 * in Settings → Library.
 */
import { FitRail } from './Rail';
import Art from './Art';
import CardMeta from './CardMeta';
import CardSeries from './CardSeries';
import CardTick from './CardTick';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import { useFocusLeaf } from './focusGroups';
import { sizedPoster } from './poster';
import { releaseKey, releaseRange } from './releaseWords';
import { useHoldPress } from './useHoldPress';
import { markReleaseWatched } from './watchedActions';
import { useFilmSeriesName } from '../metadata/seriesNames';
import type { ReleaseEntry } from '../metadata/releases';
import { t } from '../i18n';

interface Props {
  id: 'fresh' | 'missing';
  heading: string;
  entries: ReleaseEntry[];
  onOpen: (entry: ReleaseEntry) => void;
  onHeading: () => void;
}

export default function ReleaseRail({ id, heading, entries, onOpen, onHeading }: Props) {
  return (
    <FitRail
      id={`release:${id}`}
      heading={heading}
      items={entries}
      onOpen={onHeading}
      always
      openHint={t('home.release.openList')}
    >
      {(entry) => (
        <ReleaseCard
          key={releaseKey(entry)}
          entry={entry}
          focusKey={`release:${id}:${releaseKey(entry)}`}
          onOpen={onOpen}
        />
      )}
    </FitRail>
  );
}

function ReleaseCard({
  entry,
  focusKey,
  onOpen,
}: {
  entry: ReleaseEntry;
  focusKey: string;
  onOpen: (entry: ReleaseEntry) => void;
}) {
  const { ref, focused, navProps } = useFocusLeaf({ focusKey, onSelect: () => onOpen(entry) });
  const range = releaseRange(entry);
  const series = useFilmSeriesName(entry.collection_id, entry.collection_name);
  const toggle = () => void markReleaseWatched(entry);
  // Marked, the tile goes: the ring goes to the one sliding into its place, or
  // to the next row, by itself (focusModel.ts, `recover`).
  const hold = useHoldPress({ focused, onPress: () => onOpen(entry), onHold: toggle });
  return (
    <div
      ref={ref}
      className={`card ${focused ? 'focused' : ''}`}
      onClick={() => onOpen(entry)}
      onContextMenu={hold.onContextMenu}
      role="button"
      tabIndex={0}
      {...navProps}
    >
      <div className="card-art">
        <Art
          local={entry.poster_path}
          remote={sizedPoster(entry.poster_url, 'w500')}
          lazy
          thumbRem={9.5}
          fallback={<DrawnPoster title={entry.title} year={entry.year} />}
        />
        {(range || series) && (
          <span className="card-foot">
            {range && <span className="card-season">{range}</span>}
            {series && <CardSeries name={series} />}
          </span>
        )}
        <CardTick watched={false} onToggle={toggle} />
      </div>
      <ScrollingText className="card-title">{entry.title}</ScrollingText>
      <CardMeta facts={entry.year ?? ''} kind={entry.kind} />
    </div>
  );
}
