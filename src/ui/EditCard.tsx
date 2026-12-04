/**
 * A work's tile in the universe editor: no tick, no detail page. OK or a click
 * picks it up and puts it down; OK held or the right button opens its menu; the
 * pointer drags it. A work with links to watch first carries their mark.
 */
import { useLayoutEffect, type ReactNode } from 'react';
import Art from './Art';
import CardMeta from './CardMeta';
import DrawnPoster from './DrawnPoster';
import CardSeries from './CardSeries';
import { useFilmSeriesName } from '../metadata/seriesNames';
import ScrollingText from './ScrollingText';
import { FocusProvider } from './FocusGroup';
import LinkIcon from './LinkIcon';
import { useFocusLeaf } from './focusGroups';
import { sizedPoster } from './poster';
import { useHoldPress } from './useHoldPress';
import { editCardKey } from './editKeys';
import type { Title } from './api';
import { RELATION_KEY, type Relation } from '../universes/links';
import { seasonRangeOf, seasonRangeText } from '../universes/seasons';
import { workTitle } from '../universes/text';
import type { UniverseItem } from '../universes/types';
import { t } from '../i18n';

interface Props {
  groupId: string;
  sectionId: string;
  index: number;
  item: UniverseItem;
  /** The library's row for it, with files or without; none when there is none. */
  row: Title | undefined;
  owned: boolean;
  /** Picked up (by keys) or being dragged. */
  held: boolean;
  /** The strongest kind of link it has to watch first; null when it has none. */
  link: Relation | null;
  /** Its menu, while open. */
  menu: ReactNode;
  onPress: () => void;
  onMenu: () => void;
  onDragStart: (e: { button: number; clientX: number; clientY: number }) => void;
}

export default function EditCard({
  groupId,
  sectionId,
  index,
  item,
  row,
  owned,
  held,
  link,
  menu,
  onPress,
  onMenu,
  onDragStart,
}: Props) {
  const key = editCardKey(groupId, item.id);
  const { ref, focused, focusKey, navProps } = useFocusLeaf({ focusKey: key, onSelect: onPress });
  // Held, a long OK is no menu: it only puts the work down.
  const hold = useHoldPress({ focused, onPress, onHold: held ? onPress : onMenu });
  const ringPointerDown = navProps.onPointerDown as (e: { button: number }) => void;
  const name = workTitle(item, row);
  const seasons = seasonRangeOf(item);
  const series = useFilmSeriesName(
    row?.kind === 'movie' ? row.collection_id : null,
    row?.collection_name ?? null
  );
  const year = item.kind === 'season' ? (item.year ?? row?.year) : (row?.year ?? item.year);

  // A held work takes the page and the DOM focus with it: moved to another
  // place (or phase) its element is moved or drawn anew.
  useLayoutEffect(() => {
    if (!held || !focused) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, [held, focused, sectionId, index, ref]);

  return (
    <div
      className={`edit-tile ${menu ? 'menu-open' : ''} ${held ? 'holding' : ''}`}
      data-drop-section={sectionId}
      data-drop-index={index}
      data-drop-item={item.id}
    >
      <FocusProvider value={focusKey}>
        <div
          ref={ref}
          className={`card edit-card ${focused ? 'focused' : ''} ${held ? 'held' : ''} ${owned ? '' : 'universe-missing'}`}
          onClick={onPress}
          onContextMenu={hold.onContextMenu}
          onDragStart={(e) => e.preventDefault()}
          role="button"
          aria-pressed={held}
          aria-label={t(held ? 'universes.edit.held' : 'universes.edit.card', { title: name })}
          {...navProps}
          // After the spread, which has a pointer handler of its own (the ring).
          onPointerDown={(e) => {
            ringPointerDown(e);
            onDragStart(e);
          }}
        >
          <div className="card-art">
            <Art
              local={row?.poster_path ?? null}
              remote={sizedPoster(row?.poster_url ?? null, 'w500')}
              lazy
              thumbRem={9.5}
              fallback={<DrawnPoster title={name} year={year} />}
            />
            {link && (
              <span className="edit-link-mark">
                <LinkIcon relation={link} label={t(RELATION_KEY[link])} />
              </span>
            )}
            {held && (
              <span className="edit-moving" aria-hidden="true">
                <svg className="edit-moving-arrows" viewBox="0 0 24 24">
                  <path d="M12 2l4 4h-3v5h5V8l4 4-4 4v-3h-5v5h3l-4 4-4-4h3v-5H6v3l-4-4 4-4v3h5V6H8z" />
                </svg>
                <span>{t('universes.edit.moving')}</span>
              </span>
            )}
            {(!owned || seasons || series) && (
              <span className="card-foot universe-foot-stack">
                {!owned && <span className="card-badge">{t('universes.item.missing')}</span>}
                {seasons && <span className="card-season">{seasonRangeText(seasons)}</span>}
                {series && <CardSeries name={series} />}
              </span>
            )}
          </div>
          <ScrollingText className="card-title">{name}</ScrollingText>
          <CardMeta facts={year ?? ''} kind={item.tmdb.type === 'movie' ? 'movie' : 'series'} />
        </div>
        {menu}
      </FocusProvider>
    </div>
  );
}
