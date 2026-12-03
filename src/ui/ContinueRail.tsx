/**
 * Continue Watching.
 *
 * Uses wide cards rather than posters: these represent a *moment in a file*,
 * not a title, so the episode still and a progress bar carry the useful
 * information. Poster cards would make a half-watched episode look like a
 * fresh show.
 */
import { videoName } from '../library/videos';
import { FocusProvider } from './FocusGroup';
import { useFocusLeaf, useNavGroup } from './focusGroups';
import Art from './Art';
import DrawnPoster from './DrawnPoster';
import ScrollingText from './ScrollingText';
import FocusButton from './FocusButton';
import RailTrack from './RailTrack';
import { useHoldPress } from './useHoldPress';
import type { ContinueItem } from '../player/api';
import { t } from '../i18n';

interface Props {
  items: ContinueItem[];
  /** OK or a click: the title's page (a video has none, and plays). */
  onOpen: (item: ContinueItem) => void;
  /** OK held or the right button: straight to playing. */
  onResume: (item: ContinueItem) => void;
  onRemove: (item: ContinueItem) => void;
}

function remainingLabel(item: ContinueItem): string {
  // A next-up episode has never been played, so there is no "remaining" to
  // report — its duration is unknown and its position is zero. Saying "45 min
  // left" about something not started would be a guess dressed as a measurement.
  if (item.is_next_up || !item.duration_secs) return '';
  const left = Math.max(0, item.duration_secs - item.position_secs);
  const mins = Math.round(left / 60);
  return mins > 0 ? t('home.continue.minutesLeft', { n: mins }) : t('home.continue.nearlyDone');
}

export default function ContinueRail({ items, onOpen, onResume, onRemove }: Props) {
  // Empty, this renders nothing but would still be registered: a target
  // with no element, which the spatial library places at the screen's top
  // left. With the scan's notice pushing Home down, Up from Play chose it over
  // the top bar, and the ring vanished until the focus watchdog put it back
  // (2026-10-09).
  const { ref, focusKey } = useNavGroup(
    { kind: 'row', remember: true, disabled: items.length === 0 },
    { focusable: items.length > 0 }
  );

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

  return (
    <FocusProvider value={focusKey}>
      <section className="rail" ref={ref}>
        <h2 className="rail-heading">{t('home.continue.heading')}</h2>
        <RailTrack>
          {items.map((item) => (
            <ContinueCard
              key={item.file_id}
              item={item}
              onOpen={onOpen}
              onResume={onResume}
              onRemove={onRemove}
            />
          ))}
        </RailTrack>
      </section>
    </FocusProvider>
  );
}

/**
 * One card: the artwork and text, plus a Remove control beneath it.
 *
 * The card is a focus container with two children rather than one focusable,
 * for the reason in docs/GOTCHAS.md — a focusable drawn *inside* another focusable
 * cannot be reached by D-pad at all.
 *
 * Remove sits **below** the card rather than overlaid on the corner, and that
 * is a navigation decision, not a visual one. Spatial movement is geometric: an
 * overlaid button lies inside the card's own rectangle, so no direction can ever
 * reach it. Below the card, Down reaches it and Left/Right still steps one card
 * at a time — putting it beside the card would have doubled the presses needed
 * to travel the rail.
 */
function ContinueCard({
  item,
  onOpen,
  onResume,
  onRemove,
}: {
  item: ContinueItem;
  onOpen: (i: ContinueItem) => void;
  onResume: (i: ContinueItem) => void;
  onRemove: (i: ContinueItem) => void;
}) {
  // Not remembered: arriving at a card should always land on the
  // card, never on the Remove button beneath it because that was the last
  // thing touched there. Remembering it made Down from the hero go straight
  // to Remove — one press from taking the show off Home by accident.
  const body = item.kind === 'video' ? `continue:v${item.file_id}` : `continue:${item.title_id}`;
  const { ref, focusKey, hasFocusedChild } = useNavGroup(
    { kind: 'column', current: body }
  );

  return (
    <FocusProvider value={focusKey}>
      <div className={`continue-card ${hasFocusedChild ? 'card-active' : ''}`} ref={ref}>
        <ContinueCardBody item={item} onOpen={onOpen} onResume={onResume} />
        <FocusButton className="continue-remove" onSelect={() => onRemove(item)}>
          {t('home.continue.remove')}
        </FocusButton>
      </div>
    </FocusProvider>
  );
}

function ContinueCardBody({
  item,
  onOpen,
  onResume,
}: {
  item: ContinueItem;
  onOpen: (i: ContinueItem) => void;
  onResume: (i: ContinueItem) => void;
}) {
  // Keyed by title, not file: after watching, the card for this show comes
  // back holding the next episode, and Back should land on it.
  const { ref, focused, navProps } = useFocusLeaf<HTMLDivElement>({
    // A video's card (videos.rs) has no title; its file is its key.
    focusKey: item.kind === 'video' ? `continue:v${item.file_id}` : `continue:${item.title_id}`,
    onSelect: () => onOpen(item),
  });
  const hold = useHoldPress({ focused, onPress: () => onOpen(item), onHold: () => onResume(item) });

  const percent = item.duration_secs
    ? Math.min(100, (item.position_secs / item.duration_secs) * 100)
    : item.fraction
      ? Math.min(100, item.fraction * 100)
      : 0;

  const subtitle =
    item.kind === 'video'
      ? videoName(item.episode_name ?? '')
      : item.season !== null && item.episode !== null
      ? `S${String(item.season).padStart(2, '0')}E${String(item.episode).padStart(2, '0')}${
          item.episode_name ? ` · ${item.episode_name}` : ''
        }`
      : // A film has no episode line; its time left is the line below, once.
        '';

  return (
    <div
      ref={ref}
      className={`continue-body ${focused ? 'focused' : ''}`}
      onClick={() => onOpen(item)}
      onContextMenu={hold.onContextMenu}
      role="button"
      tabIndex={0}
      {...navProps}
    >
      <div className="continue-art">
        <Art
          local={item.image_path}
          remote={item.image_url}
          lazy
          thumbRem={16.75}
          fallback={<DrawnPoster title={item.title} wide />}
        />
        {/* Only where a press plays: elsewhere it opens the page. */}
        {item.kind === 'video' && <div className="continue-play">▶</div>}
        {/* Drawn only where there is progress to draw. An empty bar under a
            next-up card looks like a card that failed to load its position. */}
        {!item.is_next_up && (
          <div className="continue-progress">
            <div className="continue-progress-fill" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>
      <ScrollingText className="continue-title">{item.title}</ScrollingText>
      <ScrollingText className="continue-meta">{subtitle}</ScrollingText>
      <div className="continue-remaining">
        {item.is_next_up ? t('home.continue.nextEpisode') : remainingLabel(item)}
      </div>
    </div>
  );
}
