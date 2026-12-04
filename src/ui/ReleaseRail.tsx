/**
 * Home's rows of what is newly out and what is missing (metadata/releases.ts).
 * A tile is a poster as a film's card draws it, with a show's episodes at the
 * foot of the picture and no watched tick: pressing it opens the title's page.
 * The heading always opens the full list in Settings → Library.
 */
import { FitRail } from './Rail';
import Art from './Art';
import CardMeta from './CardMeta';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import { useFocusLeaf } from './focusGroups';
import { sizedPoster } from './poster';
import { releaseKey, releaseRange } from './releaseWords';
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
  return (
    <div
      ref={ref}
      className={`card ${focused ? 'focused' : ''}`}
      onClick={() => onOpen(entry)}
      onContextMenu={(e) => e.preventDefault()}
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
        {range && (
          <span className="card-foot">
            <span className="card-season">{range}</span>
          </span>
        )}
      </div>
      <ScrollingText className="card-title">{entry.title}</ScrollingText>
      <CardMeta facts={entry.year ?? ''} kind={entry.kind} />
    </div>
  );
}
