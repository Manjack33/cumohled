/**
 * A row of tiles on Home: as many as fit (FitTrack.tsx), left and right moving
 * along it and up and down between rows.
 *
 * A row that hides some of its titles has a heading that can be pressed, by
 * mouse, keyboard or remote, to open them all, with their number beside it.
 * The row is then a column of heading and tiles whose `current` is the tiles:
 * arriving from above or below lands on them, and Up from them is the heading.
 */
import { memo, useState, type ReactNode } from 'react';
import Card from './Card';
import FitTrack from './FitTrack';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import type { Title } from './api';
import { t, useAppLanguage } from '../i18n';

interface FitRailProps<T> {
  /** Starts the row's focus keys. */
  id: string;
  heading: string;
  items: T[];
  /** One tile, with its own key. */
  children: (item: T) => ReactNode;
  /** What pressing the heading does; omitted where there is nothing to open. */
  onOpen?: () => void;
  /** The heading can be pressed though every item fits. */
  always?: boolean;
  /** What pressing it does, for a pointer resting on it. */
  openHint?: string;
}

export function FitRail<T>({ id, heading, items, children, onOpen, always, openHint }: FitRailProps<T>) {
  const rowKey = `${id}:row`;
  // Not a place to move to while empty — see ContinueRail.tsx.
  const { ref, focusKey } = useNavGroup(
    { kind: 'column', current: rowKey, disabled: items.length === 0 },
    { focusable: items.length > 0 }
  );
  /** How many tiles the row draws, as the row itself says once measured. */
  const [shown, setShown] = useState(items.length);

  // Empty, still its element, unseen: the focus area measures it once, at
  // mount ("Component added without a node reference" otherwise). Same shape
  // as below, so React keeps the one element when there is something to show.
  if (items.length === 0) {
    return (
      <FocusProvider value={focusKey}>
        <section className="rail" ref={ref} style={{ display: 'none' }} />
      </FocusProvider>
    );
  }

  const hidden = items.length > shown;
  const opens = Boolean(onOpen) && (hidden || Boolean(always));

  return (
    <FocusProvider value={focusKey}>
      <section className="rail" ref={ref} aria-label={heading}>
        <h2 className="rail-heading">
          {opens ? (
            <FocusButton
              focusKey={`${id}:heading`}
              className="rail-heading-link"
              title={openHint}
              onSelect={() => onOpen?.()}
            >
              {heading}
              {hidden && <span className="rail-count">{items.length}</span>}
            </FocusButton>
          ) : (
            heading
          )}
        </h2>
        {/* A row that comes back to the tile last on (NAV-MAP, agreed 2026-10-11). */}
        <FocusGroup kind="list" axis="x" focusKey={rowKey}>
          <FitTrack items={items} onCount={setShown}>
            {children}
          </FitTrack>
        </FocusGroup>
      </section>
    </FocusProvider>
  );
}

interface Props {
  heading: string;
  /** The full list; the row shows what fits of it. */
  titles: Title[];
  onSelect: (title: Title) => void;
  /** Omitted for rails that cannot meaningfully be expanded. */
  onSeeAll?: (heading: string, titles: Title[]) => void;
  /** A kept collection's: its page is always one press away, short or not. */
  openLabel?: string;
}

export default memo(function Rail({ heading, titles, onSelect, onSeeAll, openLabel }: Props) {
  // Memoised, so told of a change of language by itself.
  useAppLanguage();
  return (
    <FitRail
      id={`rail:${heading}`}
      heading={heading}
      items={titles}
      onOpen={onSeeAll && (() => onSeeAll(heading, titles))}
      always={Boolean(openLabel)}
      openHint={openLabel ?? t('home.rail.seeAll', { n: titles.length })}
    >
      {(title) => (
        <Card key={title.id} title={title} onSelect={onSelect} focusKey={`rail:${heading}:${title.id}`} />
      )}
    </FitRail>
  );
});
