/**
 * The setup page for the extra nobody would otherwise know to add
 * (SetupPages.tsx): ffmpeg, which Skrin uses but does not include. Only where
 * Skrin can run programs (`runs_programs`): nobody could install it on
 * Android.
 *
 * What it says about adding ffmpeg later is what the code does: without it,
 * intro analysis (detect.rs), the badges' ffprobe (probe.rs) and the picture
 * measurement (aspect.rs) each stop before storing anything, and each picks
 * its work by what is not stored yet — so the next scan, which runs at every
 * start, does what was skipped.
 *
 * On Windows (`installs_ffmpeg`) the page offers to install it with one press,
 * through winget (FfmpegInstall.tsx); elsewhere it links to ffmpeg's page.
 *
 * The field saves as it changes, one write each: a setup page is left with a
 * press, and a debounce still waiting then would lose what was typed.
 */
import { useEffect, useState } from 'react';
import { FfmpegInstallButton, FfmpegInstallStatus, FfmpegLacks } from './FfmpegInstall';
import { ffmpegInstallWords, ffmpegFoundWords, useFfmpegInstall } from './ffmpegInstallState';
import { FFMPEG_PATH_KEY, ffmpegStatus, type FfmpegStatus } from '../library/api';
import { getSetting, setSetting } from '../metadata/api';
import { useCapabilities } from '../capabilities';
import FocusGroup from './FocusGroup';
import FocusInput from './FocusInput';
import { userError } from './errors';

/** How long the ffmpeg field rests before it is checked again. */
const CHECK_AFTER_MS = 600;

export default function ExtrasSetup() {
  const can = useCapabilities();
  const installReport = useFfmpegInstall().report;
  const [loaded, setLoaded] = useState(false);
  const [ffmpegPath, setFfmpegPath] = useState('');
  const [ffmpeg, setFfmpeg] = useState<FfmpegStatus | null>(null);
  /**
   * Whether to show where ffmpeg is: once it was not found, or a path is set.
   * Kept once shown, so a path typed until it is found does not take the
   * field away from under the cursor.
   */
  const [askPath, setAskPath] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void getSetting(FFMPEG_PATH_KEY)
      .then((path) => {
        if (!live) return;
        setFfmpegPath(path ?? '');
        setLoaded(true);
      })
      .catch((e) => live && setError(userError(e)));
    return () => {
      live = false;
    };
  }, []);

  // Asked at once, then again whenever the field settles: one
  // `ffmpeg -version`. At once, because the page waits for the answer.
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    const id = window.setTimeout(() => {
      void ffmpegStatus(ffmpegPath.trim())
        .then((status) => {
          if (!live) return;
          setFfmpeg(status);
          if (!status.available || ffmpegPath.trim()) setAskPath(true);
        })
        .catch(() => live && setFfmpeg(null))
        .finally(() => live && setChecked(true));
    }, checked ? CHECK_AFTER_MS : 0);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
    // `checked` only chooses the first delay; it is not a reason to ask again.
    // An install that ended is: ffmpeg may be there now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, ffmpegPath, installReport]);

  const save = (key: string, value: string) => {
    setError(null);
    return setSetting(key, value.trim()).catch((e) => {
      setError(userError(e));
      throw e;
    });
  };

  // Nothing until ffmpeg has been asked about: the page lands on its first
  // control, and that depends on the answer.
  if (!checked && !error) return null;

  return (
    <>
      <p className="muted">
        One thing Skrin can use but cannot bring along itself. It is free, it can wait, and it is
        in Settings at any time.
      </p>
      {error && <div className="settings-error">{error}</div>}

      <div className="choice-row">
        <div className="choice-label">Intros, credits and picture details (ffmpeg)</div>
        <p className="choice-note">
          A free program for reading video and audio. Skrin uses it to find intros and end credits
          by listening to the episodes, and to read each file&rsquo;s picture and sound for a
          title&rsquo;s page. Without it those are skipped, and everything else works.
        </p>
        {ffmpeg && (
          <p className={ffmpeg.available ? 'settings-ok' : 'settings-warn'}>
            {ffmpeg.available
              ? ffmpegFoundWords(ffmpeg.resolved)
              : 'ffmpeg is not installed, or not where Skrin looks.'}
          </p>
        )}
        {ffmpeg && !ffmpeg.available && (
          <>
            <p className="settings-hint">
              {can?.installs_ffmpeg
                ? `${ffmpegInstallWords()} Or install it yourself, now or later: the next scan, which runs every time Skrin starts, then does everything that was skipped.`
                : 'Skrin does not include it: install it yourself, now or later. The next scan, which runs every time Skrin starts, then does everything that was skipped.'}
            </p>
            <FocusGroup kind="row" className="settings-row">
              <FfmpegInstallButton
                focusKey="setup-ffmpeg-install"
                className={can?.installs_ffmpeg ? 'btn-primary' : 'btn-secondary'}
              />
            </FocusGroup>
            <FfmpegInstallStatus />
          </>
        )}
        {/* Said once it is found, too: the install's own line goes with the
            block above, and "reading your files" is worth knowing. */}
        {ffmpeg?.available && installReport && <FfmpegInstallStatus />}
        <FfmpegLacks resolved={ffmpeg?.available ? ffmpeg.resolved : null} />
        {askPath && (
          <label className="settings-field">
            <span>
              Where ffmpeg is{' '}
              <span className="muted">(leave empty unless Skrin cannot find it)</span>
            </span>
            <FocusInput
              className="settings-input"
              value={ffmpegPath}
              onChange={(v) => {
                setFfmpegPath(v);
                void save(FFMPEG_PATH_KEY, v).catch(() => undefined);
              }}
              placeholder="ffmpeg"
            />
          </label>
        )}
      </div>
    </>
  );
}
