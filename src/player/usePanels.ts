/**
 * The player's panels: Audio & subtitles (the track panel), the stats panel
 * (on `i`, a remote's Info key, or from Audio & subtitles) and the chapter
 * list. Each is a dialog on the focus engine (focusStore.ts): the ring goes
 * in as it opens and back to the button that opened it as it closes, in the
 * same press — no setFocus to wait on, no restore 300 ms later to race. The
 * stats panel on `i` is the exception: it is for watching numbers move beside
 * the film, so it takes no ring; opened from Audio & subtitles, it does.
 */
import { useCallback, useEffect, useState } from 'react';
import { hasMpv } from './engine';
import { readPlaybackStats, type StatGroup } from './stats';
import { readMedia3Stats } from './statsMedia3';
import { pushSample, type GraphSample } from './statsGraph';
import { fileFacts, type VideoDetails } from '../ui/badges';

/** Stats refresh. Fast enough to watch a drop counter, slow enough to be free. */
const STATS_REFRESH_MS = 1000;

/** `fileId`: the library file playing, whose probed facts the stats panel adds. */
export function usePanels(fileId: number | null = null) {
  const [showTracks, setShowTracks] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [stats, setStats] = useState<StatGroup[]>([]);
  /** The graphs' samples, taken by the panel's own read while it is open (statsGraph.ts). */
  const [graph, setGraph] = useState<GraphSample[]>([]);
  /** Opened from Audio & subtitles: a dialog, with the ring in it until it closes. */
  const [statsFromTracks, setStatsFromTracks] = useState(false);

  const openTracks = useCallback(() => {
    setShowChapters(false);
    setShowTracks(true);
  }, []);
  const closeTracks = useCallback(() => setShowTracks(false), []);
  /** The chapter list (ChapterPanel), one panel at a time with the tracks. */
  const openChapters = useCallback(() => {
    setShowTracks(false);
    setShowChapters(true);
  }, []);
  const closeChapters = useCallback(() => setShowChapters(false), []);
  const openStats = useCallback(() => {
    setGraph([]);
    setStatsFromTracks(false);
    setShowStats(true);
  }, []);
  const closeStats = useCallback(() => setShowStats(false), []);
  // The way in without a keyboard's `i`: the ring goes into the panel, and
  // back to Audio & subtitles after (the closed panel's own button).
  const openStatsFromTracks = useCallback(() => {
    setShowTracks(false);
    setGraph([]);
    setStatsFromTracks(true);
    setShowStats(true);
  }, []);

  /**
   * Poll the pipeline while the stats panel is open, and only then.
   *
   * Polling rather than observing, for the reason in GOTCHAS: observed
   * properties are registered when mpv initialises, which happens once per
   * window — a panel that added its own would show nothing until the whole app
   * restarted, and would look exactly like a panel that was simply wrong.
   */
  useEffect(() => {
    if (!showStats) return;

    let cancelled = false;
    // What the probe read from the file (dynamic_hdr.rs): asked once per
    // opening, since it does not change while the film plays.
    let file: Promise<VideoDetails | null> = Promise.resolve(null);
    if (fileId !== null && hasMpv()) {
      file = fileFacts(fileId)
        .then((f) => f?.details?.video ?? null)
        .catch(() => null);
    }
    // The graphs' samples, from this same read: no observer and no timer of
    // their own, so nothing is sampled while the panel is closed. Desktop only.
    let samples: GraphSample[] = [];
    const t0 = performance.now();
    const sample = (s: Omit<GraphSample, 't'>) => {
      samples = pushSample(samples, { ...s, t: (performance.now() - t0) / 1000 });
    };
    // Each engine's own facts: mpv's properties, or what Media3 says.
    const readStats = hasMpv()
      ? () => file.then((video) => readPlaybackStats(video, sample))
      : readMedia3Stats;
    const read = () => {
      void readStats()
        .then((groups) => {
          if (cancelled) return;
          setStats(groups);
          if (samples.length > 0) setGraph(samples);
        })
        .catch((e) => console.warn('stats read failed', e));
    };

    read();
    const id = window.setInterval(read, STATS_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [showStats, fileId]);

  return {
    showTracks,
    openTracks,
    closeTracks,
    showStats,
    statsFromTracks,
    openStats,
    openStatsFromTracks,
    closeStats,
    stats,
    graph,
    showChapters,
    openChapters,
    closeChapters,
  };
}
