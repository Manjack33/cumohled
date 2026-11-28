/**
 * The floating mini-player (PLAN.md "From the fork review"): minimising the
 * window while a film plays makes it a small player in the corner of the
 * screen, on top of the other windows, instead of sending it to the taskbar.
 * Restore (the button, Back or Escape) puts the window back as it was: full
 * screen, maximised, or its own size and place (mini_player.rs keeps that).
 *
 * Only where the system can (capabilities `mini_player`: Windows, where mpv
 * draws inside Skrin's window), never in TV mode (always full screen, and
 * someone who minimises a TV app means it), and not with Settings →
 * Playback → Mini-player off, where minimising is the plain minimise it
 * always was. The screen's mode is left alone both ways: a film that switched
 * the screen keeps it switched in the small window and back.
 */
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useCallback, useEffect, useRef, useState } from 'react';
import { capabilitiesNow } from '../capabilities';
import { getSetting } from '../metadata/api';
import { isTvMode } from '../ui/tv';
import { pictureAspect } from './engine';

export const MINI_PLAYER_KEY = 'mini_player';

/** On unless Settings turned it off. */
export async function miniPlayerOn(): Promise<boolean> {
  return (await getSetting(MINI_PLAYER_KEY).catch(() => null)) !== 'off';
}

export function useMiniPlayer({ onEnter }: { onEnter: () => void }) {
  const [mini, setMini] = useState(false);
  const miniRef = useRef(false);
  /** One change at a time: a second minimise while the first is still
   * shrinking the window, or Restore pressed twice, is one change. */
  const busy = useRef(false);
  const onEnterRef = useRef(onEnter);
  useEffect(() => {
    onEnterRef.current = onEnter;
  }, [onEnter]);

  useEffect(() => {
    if (!capabilitiesNow()?.mini_player) return;
    const win = getCurrentWindow();
    let gone = false;
    let unlisten: (() => void) | null = null;
    const onResized = async () => {
      if (miniRef.current || busy.current || isTvMode()) return;
      if (!(await win.isMinimized().catch(() => false))) return;
      if (!(await miniPlayerOn())) return;
      if (gone || miniRef.current) return;
      busy.current = true;
      try {
        const aspect = (await pictureAspect()) ?? 16 / 9;
        await invoke('mini_player_enter', { aspect });
        miniRef.current = true;
        setMini(true);
        onEnterRef.current();
      } catch (e) {
        // A window that will not shrink stays minimised, as it always did.
        console.warn('mini-player: could not start', e);
      } finally {
        busy.current = false;
      }
    };
    void win
      .onResized(() => void onResized())
      .then((off) => {
        if (gone) off();
        else unlisten = off;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      unlisten?.();
      // Leaving the player from the small window (the film ended, Stop):
      // the window goes back to its size, but not to full screen, as
      // leaving the player always does.
      if (miniRef.current) {
        miniRef.current = false;
        void invoke('mini_player_leave', { fullscreen: false }).catch((e) =>
          console.warn('mini-player: could not put the window back', e)
        );
      }
    };
  }, []);

  /** The window back as it was before the mini-player. */
  const restore = useCallback(async () => {
    if (!miniRef.current || busy.current) return;
    busy.current = true;
    try {
      await invoke('mini_player_leave', { fullscreen: true });
    } catch (e) {
      console.warn('mini-player: could not put the window back', e);
    } finally {
      miniRef.current = false;
      setMini(false);
      busy.current = false;
    }
  }, []);

  return { mini, restore };
}
