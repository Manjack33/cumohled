/**
 * The key list, on screen.
 *
 * Until this existed the control scheme was written down in exactly two places:
 * the README, which nobody reads from a sofa, and two passing sentences buried
 * in Settings help text. That was survivable for the person who wrote the keys
 * and nobody else.
 *
 * The player's keys follow the streaming-app convention — OK pauses, Left and
 * Right seek, Up or Down bring the controls up — so this list confirms rather
 * than teaches. It used to carry the one key nobody would guess (Up, then the
 * only way to reach subtitles); that mode is gone.
 *
 * The list is kept in one place rather than beside each handler on purpose. Two
 * lists drift, and the one that drifts is always the documentation.
 *
 * It is longer than a screen: Up and Down (a controller's D-pad and stick
 * arrive as them) scroll it, and Close stays under it, holding the ring.
 *
 * Where Skrin is never in a window (Android: always on a TV, `windowed`),
 * the list is the remote's — what is in the hand there — with the keyboard's
 * keys as one line under it, since a keyboard plugged into a box works too.
 * Same keys, same handlers; only the names differ (OK, not Enter).
 */
import { useEffect, useRef } from 'react';
import { FocusProvider } from './FocusGroup';
import { ALL_ARROWS, useNavGroup } from './focusGroups';
import FocusButton from './FocusButton';
import { useCapabilities } from '../capabilities';
import { t, type MessageKey } from '../i18n';

const SHORTCUTS_FOCUS_KEY = 'shortcuts-close';

interface Group {
  heading: MessageKey;
  /** `[keys, what it does]`. Keys are split on `+` for rendering; a key whose
   * name is a word is written as its text's key. A third value limits where a
   * key is listed: `'windowed'` about the window, left out where there is
   * none; `'resizable'` about a film that can leave full screen, and `'fixed'`
   * about one that cannot (mpv's own window, useScreen.ts). */
  keys: [string[], MessageKey, ('windowed' | 'resizable' | 'fixed')?][];
  note?: MessageKey;
}

// i18n-ignore-start: keys' own names; every word is a text's key
const GROUPS: Group[] = [
  {
    heading: 'common.shortcuts.around',
    keys: [
      [['↑', '↓', '←', '→'], 'common.shortcuts.move'],
      [['Enter'], 'common.shortcuts.choose'],
      [['common.shortcuts.keyHoldEnter'], 'common.shortcuts.holdTile'],
      [['common.shortcuts.keyRightClick'], 'common.shortcuts.holdMouse'],
      [['common.shortcuts.keyHoldEnter'], 'common.shortcuts.universeOrder'],
      [['common.shortcuts.keyDrag'], 'common.shortcuts.universeOrderMouse', 'windowed'],
      [['common.shortcuts.keyDrag'], 'common.shortcuts.universeWorkDrag', 'windowed'],
      [['Enter'], 'common.shortcuts.tabPlace'],
      [['Enter'], 'common.shortcuts.homeRows'],
      [['Enter'], 'common.shortcuts.homeHero'],
      [['Enter'], 'common.shortcuts.releaseTiles'],
      [['Enter'], 'common.shortcuts.seriesFilms'],
      [['Enter'], 'common.shortcuts.universeZip'],
      [['Enter'], 'common.shortcuts.folderTree'],
      [['common.shortcuts.keyWheel'], 'common.shortcuts.wheelWindow', 'windowed'],
      [['Esc'], 'common.shortcuts.goBack'],
      [['Alt', '←', '→'], 'common.shortcuts.backForward'],
      [['?'], 'common.shortcuts.showList'],
      [['L'], 'common.shortcuts.myList'],
      [['S'], 'common.shortcuts.something'],
      [['F11'], 'common.shortcuts.tvLayout', 'windowed'],
      [['Ctrl', 'Shift', 'T'], 'common.shortcuts.sameWay', 'windowed'],
    ],
    note: 'common.shortcuts.noteBack',
  },
  {
    heading: 'common.shortcuts.editor',
    keys: [
      [['Enter'], 'common.shortcuts.editorPick'],
      [['↑', '↓', '←', '→'], 'common.shortcuts.editorMove'],
      [['Esc'], 'common.shortcuts.editorBack'],
      [['common.shortcuts.keyHoldEnter'], 'common.shortcuts.editorHold'],
      [['common.shortcuts.keyRightClick'], 'common.shortcuts.editorMouse'],
      [['common.shortcuts.keyDrag'], 'common.shortcuts.editorDrag'],
      [['Enter'], 'common.shortcuts.editorLinks'],
      [['Enter'], 'common.shortcuts.editorLetters'],
    ],
  },
  {
    heading: 'common.shortcuts.playing',
    keys: [
      [['Enter'], 'common.shortcuts.pauseRemote'],
      [['common.shortcuts.keySpace'], 'common.shortcuts.pause'],
      [['←', '→'], 'common.shortcuts.seek10'],
      [['↑', '↓'], 'common.shortcuts.controls'],
      [['Esc'], 'common.shortcuts.closeStep', 'resizable'],
      [['Esc'], 'common.shortcuts.closeStop', 'fixed'],
      [['common.shortcuts.keyDoubleClick'], 'common.shortcuts.doubleClickStop', 'fixed'],
      [['F'], 'common.shortcuts.fullscreen', 'resizable'],
      [['M'], 'common.shortcuts.mute'],
      [['−', '+'], 'common.shortcuts.volume'],
      [['N'], 'common.shortcuts.next'],
      [['P'], 'common.shortcuts.previous'],
      [['I'], 'common.shortcuts.detailsLong'],
      [['⏯'], 'common.shortcuts.playPause'],
      [['⏪', '⏩'], 'common.shortcuts.jump30Remote'],
      [['⏹'], 'common.shortcuts.stopRemote'],
    ],
    note: 'common.shortcuts.noteControls',
  },
  {
    heading: 'common.shortcuts.controller',
    keys: [
      [['D-pad', 'common.shortcuts.keyStick'], 'common.shortcuts.padMove'],
      [['A'], 'common.shortcuts.padChoose'],
      [['common.shortcuts.keyHoldA'], 'common.shortcuts.holdTile'],
      [['common.shortcuts.keyHoldA'], 'common.shortcuts.universeOrder'],
      [['B'], 'common.shortcuts.padBack'],
      [['Y'], 'common.shortcuts.pause'],
      [['LB', 'RB'], 'common.shortcuts.padTabs'],
      [['common.shortcuts.keyHoldA'], 'common.shortcuts.editorHold'],
    ],
  },
];

/** The same keys, named as a remote names them. */
const REMOTE_GROUPS: Group[] = [
  {
    heading: 'common.shortcuts.around',
    keys: [
      [['↑', '↓', '←', '→'], 'common.shortcuts.move'],
      [['OK'], 'common.shortcuts.choose'],
      [['common.shortcuts.keyHoldOk'], 'common.shortcuts.holdTile'],
      [['common.shortcuts.keyHoldOk'], 'common.shortcuts.universeOrder'],
      [['OK'], 'common.shortcuts.tabPlace'],
      [['OK'], 'common.shortcuts.homeRows'],
      [['OK'], 'common.shortcuts.homeHero'],
      [['OK'], 'common.shortcuts.releaseTiles'],
      [['OK'], 'common.shortcuts.seriesFilms'],
      [['OK'], 'common.shortcuts.universeZip'],
      [['OK'], 'common.shortcuts.folderTree'],
      [['common.shortcuts.keyBack'], 'common.shortcuts.goBack'],
    ],
    note: 'common.shortcuts.noteHelp',
  },
  {
    heading: 'common.shortcuts.editor',
    keys: [
      [['OK'], 'common.shortcuts.editorPick'],
      [['↑', '↓', '←', '→'], 'common.shortcuts.editorMove'],
      [['common.shortcuts.keyBack'], 'common.shortcuts.editorBack'],
      [['common.shortcuts.keyHoldOk'], 'common.shortcuts.editorHold'],
      [['OK'], 'common.shortcuts.editorLinks'],
      [['OK'], 'common.shortcuts.editorLetters'],
    ],
  },
  {
    heading: 'common.shortcuts.playing',
    keys: [
      [['OK'], 'common.shortcuts.pause'],
      [['⏯'], 'common.shortcuts.pause'],
      [['←', '→'], 'common.shortcuts.seek10'],
      [['↑', '↓'], 'common.shortcuts.controls'],
      [['⏪', '⏩'], 'common.shortcuts.jump30'],
      [['common.shortcuts.keyBack'], 'common.shortcuts.closeStop'],
      [['⏹'], 'common.shortcuts.stop'],
      [['Info'], 'common.shortcuts.info'],
    ],
    note: 'common.shortcuts.noteControls',
  },
  {
    heading: 'common.shortcuts.keyboard',
    keys: [
      [['Enter'], 'common.shortcuts.ok'],
      [['Esc'], 'common.shortcuts.back'],
      [['common.shortcuts.keySpace'], 'common.shortcuts.pause'],
      [['M'], 'common.shortcuts.mute'],
      [['−', '+'], 'common.shortcuts.volume'],
      [['N', 'P'], 'common.shortcuts.nextPrevious'],
      [['I'], 'common.shortcuts.details'],
      [['?'], 'common.shortcuts.showList'],
    ],
  },
];

// i18n-ignore-end

/** A key as the list writes it: its own name, or the word for it. */
const keyName = (key: string) =>
  key.startsWith('common.shortcuts.') ? t(key as MessageKey) : key;

interface Props {
  onClose: () => void;
}

export default function Shortcuts({ onClose }: Props) {
  // A dialog: the overlay covers whatever was focused underneath, so the ring
  // goes to Close (else it stays on a control the user can no longer see, and
  // the only way out is a key they came here because they did not know), and
  // back where it was on the way out (focusStore.ts).
  const { ref, focusKey } = useNavGroup({
    kind: 'column',
    current: SHORTCUTS_FOCUS_KEY,
    hold: ALL_ARROWS,
    modal: true,
  });
  const capabilities = useCapabilities();
  const windowed = capabilities?.windowed !== false;
  const fixed = capabilities?.mpv_video?.own_window === true;

  // Taken ahead of every other handler (capture phase): over the player the
  // arrows would otherwise seek or bring up the controls.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      const box = list.current;
      box?.scrollBy({ top: (e.key === 'ArrowUp' ? -1 : 1) * Math.max(60, box.clientHeight / 4) });
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return (
    <FocusProvider value={focusKey}>
      <div className="shortcuts-backdrop" onClick={onClose}>
        <div
          className="shortcuts"
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={t('common.shortcuts.label')}
        >
          <h2>{t('common.shortcuts.title')}</h2>
          <div className="shortcuts-list" ref={list}>
            {(windowed ? GROUPS : REMOTE_GROUPS).map((group) => (
              <section key={group.heading} className="shortcuts-group">
                <h3>{t(group.heading)}</h3>
                <dl>
                  {group.keys
                    .filter(
                      ([, , needs]) =>
                        !needs ||
                        (windowed && (needs === 'windowed' || (needs === 'fixed') === fixed))
                    )
                    .map(([keys, what]) => (
                      <div key={what} className="shortcuts-row">
                        <dt>
                          {keys.map((key, i) => (
                            <span key={key}>
                              {i > 0 && windowed && <span className="shortcuts-plus">+</span>}
                              <kbd>{keyName(key)}</kbd>
                            </span>
                          ))}
                        </dt>
                        <dd>{t(what)}</dd>
                      </div>
                    ))}
                </dl>
                {group.note && <p className="muted">{t(group.note)}</p>}
              </section>
            ))}
          </div>
          <FocusButton focusKey={SHORTCUTS_FOCUS_KEY} className="btn-primary" onSelect={onClose}>
            {t('common.close')}
          </FocusButton>
        </div>
      </div>
    </FocusProvider>
  );
}
