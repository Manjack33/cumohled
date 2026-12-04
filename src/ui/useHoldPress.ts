/**
 * OK pressed or held on a tile, and the pointer's right button: a press opens,
 * a hold does the tile's other thing (marks it watched; in Continue watching,
 * plays it). Mouse, keyboard, remote and controller are equal, except where a
 * tile leaves the right button out.
 *
 * OK chooses on its release, so that OK held can mean something else. The keys
 * are taken ahead of the focus engine (capture phase), which would open the
 * page on the key going down, and every Enter is taken, repeats included: one
 * let through would reach whatever the hold brought up (docs/GOTCHAS.md).
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { gamepadChooseHeld } from './gamepad';

/** OK held this long is a hold, not a press. */
export const HOLD_MS = 500;
/**
 * A remote that sends no key release and no repeats while held cannot hold:
 * its press is a press, decided this long after it went down. A controller
 * sends neither while A is down but can be asked, and then it is a hold.
 */
export const NO_RELEASE_MS = 1500;

interface Decider {
  onPress: () => void;
  onHold: () => void;
  /** The hold was decided with the key still down: its rest is nobody's. */
  onHoldWhileDown: () => void;
  /** Whether the key is known to be down still. */
  stillHeld: () => boolean;
  now: () => number;
}

/** One OK: down, maybe repeating, up — and which of the two it was. */
export function createHoldPress(d: Decider) {
  let downAt: number | null = null;
  let fallback: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(fallback);
    downAt = null;
  };
  const settle = (held: boolean, stillDown: boolean) => {
    cancel();
    if (!held) {
      d.onPress();
      return;
    }
    if (stillDown) d.onHoldWhileDown();
    d.onHold();
  };
  return {
    keyDown(repeat: boolean) {
      if (downAt === null) {
        if (repeat) return; // the tail of a hold already decided
        downAt = d.now();
        fallback = setTimeout(() => {
          if (downAt === null) return;
          const held = d.stillHeld();
          settle(held, held);
        }, NO_RELEASE_MS);
      } else if (d.now() - downAt >= HOLD_MS) {
        settle(true, true);
      }
    },
    /** True when this release ended a press begun here. */
    keyUp(): boolean {
      if (downAt === null) return false;
      settle(d.now() - downAt >= HOLD_MS, false);
      return true;
    },
    cancel,
  };
}

/**
 * Take every Enter until the key comes up, whatever is on screen by then: the
 * hold's action may have taken the tile away and put the ring, or the player,
 * under the key still down. A fresh press ends it too, for a lost release.
 */
function swallowRestOfHold(): void {
  const take = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const stop = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    if (e.repeat) take(e);
    else stop();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    take(e);
    stop();
  };
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
}

/** The keyboard's menu keys, which would otherwise arrive as a right-click. */
const isMenuKey = (e: KeyboardEvent) => e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');

interface Options {
  /** Whether the tile holds the ring: only that one listens. */
  focused: boolean;
  onPress: () => void;
  onHold: () => void;
  /** False: the right button does nothing on this tile (it still brings up no menu). */
  rightButton?: boolean;
}

/** Put the returned `onContextMenu` on the tile's element. */
export function useHoldPress({ focused, onPress, onHold, rightButton = true }: Options) {
  const actions = useRef({ onPress, onHold });
  // A redraw during a hold must not start it over.
  useLayoutEffect(() => {
    actions.current = { onPress, onHold };
  });

  useEffect(() => {
    if (!focused) return;
    const press = createHoldPress({
      onPress: () => actions.current.onPress(),
      onHold: () => actions.current.onHold(),
      onHoldWhileDown: swallowRestOfHold,
      stillHeld: gamepadChooseHeld,
      now: () => performance.now(),
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (isMenuKey(e)) {
        e.preventDefault();
        return;
      }
      if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      press.keyDown(e.repeat);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && press.keyUp()) e.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      press.cancel();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [focused]);

  return {
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      if (rightButton) actions.current.onHold();
    },
  };
}
