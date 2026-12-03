import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from './engine';
import { hasMpv } from './engine';
import { appliedSubDelay, changeSubDelay, describeSubDelay, setSubTiming } from './subDelay';
import {
  builtInReference,
  checkSubTiming,
  describeFinding,
  findingMs,
  hasCentre,
  timableFile,
  type TimingFinding,
} from './subTiming';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

/** What the subtitle panel shows of "Fix timing automatically". */
export interface AutoTiming {
  /** The chosen subtitle can be checked (a text file of its own). */
  canCheck: boolean;
  checking: boolean;
  /** What the last check said, in full. */
  line: string | null;
  canUndo: boolean;
  onFix: () => void;
  onUndo: () => void;
}

/**
 * The player's side of subtitle timing (subDelay.ts): the amount the panel
 * shows, and a step from the keys or the panel, said in a notice. Read from
 * what was last applied at every render, so a new file shows its own.
 *
 * And "Fix timing automatically" (subTiming.ts): a check on a press, applied
 * when sure and said with Undo.
 */
export function useSubDelay(
  say: (text: string) => void,
  playing?: {
    video: string;
    tracks: Track[];
    sid: number | null;
    subVisible: boolean;
    aid: number | null;
    duration: number | null;
  }
) {
  const [, setChanged] = useState(0);
  const [auto, setAuto] = useState<{
    checking: boolean;
    line: string | null;
    undo: { ms: number; speed: number } | null;
  }>({ checking: false, line: null, undo: null });
  /** Which file a check belongs to: one that ends after the film changed is dropped. */
  const fileRef = useRef<string | null>(null);
  const video = playing?.video ?? null;

  useEffect(() => {
    fileRef.current = video;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAuto({ checking: false, line: null, undo: null });
  }, [video]);

  const changeTiming = useCallback(
    (delta: number, reset = false) => {
      if (!hasMpv()) return;
      void changeSubDelay(delta, reset)
        .then((ms) => {
          setChanged((n) => n + 1);
          // A step by hand: what was found and its Undo are no longer what shows.
          setAuto((a) => ({ ...a, undo: null, line: null }));
          say(t('player.timing.forFile', { delay: describeSubDelay(ms) }));
        })
        .catch((e) => console.warn('subtitles: timing not kept', e));
    },
    [say]
  );

  const tracks = playing?.tracks;
  const sid = playing?.sid ?? null;
  const shown = playing?.subVisible ? tracks?.find((t) => t.type === 'sub' && t.id === sid) : undefined;
  const subtitle = timableFile(shown);
  const aid = playing?.aid ?? null;
  const duration = playing?.duration ?? null;

  /** Put a found timing on, keeping what was there for Undo. */
  const apply = useCallback((f: TimingFinding, line: string) => {
    const before = appliedSubDelay();
    const undo = { ms: before.ms, speed: before.speed };
    void setSubTiming(findingMs(f), f.speed).then(() => {
      setChanged((n) => n + 1);
      setAuto({ checking: false, line, undo });
    });
  }, []);

  const run = useCallback(
    (file: string) => {
      if (!hasMpv() || video === null || !duration || !tracks) return;
      const forFile = video;
      setAuto((a) => ({ ...a, checking: true, line: null, undo: null }));
      checkSubTiming({
        video,
        subtitle: file,
        aid,
        centre: hasCentre(tracks.find((t) => t.type === 'audio' && t.id === aid)),
        reference: builtInReference(tracks, sid),
        duration,
      })
        .then((f) => {
          if (fileRef.current !== forFile) return;
          if (f.outcome === 'fixed') apply(f, describeFinding(f));
          else setAuto((a) => ({ ...a, checking: false, line: describeFinding(f) }));
        })
        .catch((e) => {
          console.warn('subtitles: timing check failed', e);
          if (fileRef.current === forFile) {
            setAuto((a) => ({
              ...a,
              checking: false,
              line: t('player.timing.failed', { error: translateCore(String(e)) }),
            }));
          }
        });
    },
    [video, duration, tracks, aid, sid, apply]
  );

  const autoTiming: AutoTiming | null =
    playing && hasMpv()
      ? {
          canCheck: subtitle !== null,
          checking: auto.checking,
          line: auto.line,
          canUndo: auto.undo !== null,
          onFix: () => {
            if (subtitle && !auto.checking) run(subtitle);
          },
          onUndo: () => {
            const undo = auto.undo;
            if (!undo) return;
            void setSubTiming(undo.ms, undo.speed).then(() => {
              setChanged((n) => n + 1);
              setAuto((a) => ({ ...a, undo: null, line: t('player.timing.undone') }));
              say(t('player.timing.forFile', { delay: describeSubDelay(undo.ms) }));
            });
          },
        }
      : null;

  return { subDelayMs: appliedSubDelay().ms, changeTiming, autoTiming };
}
