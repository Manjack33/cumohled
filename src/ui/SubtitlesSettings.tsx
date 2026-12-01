/**
 * Settings for subtitles found online, and for forced subtitles.
 *
 * - `ForcedSubtitleRows`, in Language & subtitles: whether forced subtitles show with
 *   subtitles off (on by default), and whether Skrin fetches them from
 *   OpenSubtitles for a file with none (off by default) — decided 2026-09-30.
 * - `SubtitleStyleRows`, in Language & subtitles: how big subtitles are drawn
 *   and a dark box behind them, for the screen Skrin is on (subtitleStyle.ts);
 *   the player's subtitle panel has the same two.
 * - `OpenSubtitlesSection`, under them: an optional OpenSubtitles account,
 *   for 20 downloads a day instead of 5. OpenSubtitles has no phone approval,
 *   so this is the one place Skrin asks for a password; it is kept encrypted
 *   to the Windows user (opensubtitles.rs), so Skrin can sign in again when
 *   the day's sign-in runs out.
 */
import { useCallback, useEffect, useState } from 'react';
import ChoiceRow from './ChoiceRow';
import ConfirmButton from './ConfirmButton';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import FocusInput from './FocusInput';
import { userError } from './errors';
import { t, tParts } from '../i18n';
import { useClaim } from './focusStore';
import { getSetting, setSetting } from '../metadata/api';
import { useCapabilities } from '../capabilities';
import { DESCRIPTION_KEY, FORCED_KEY, SDH_KEY } from '../player/trackChoice';
import { screenHere } from '../player/displaySwitch';
import {
  readSubStyle,
  saveSubStyle,
  SUB_SIZES,
  type SubSize,
  type SubStyle,
} from '../player/subtitleStyle';
import {
  AUTO_FORCED_KEY,
  signInOpenSubtitles,
  signOutOpenSubtitles,
  subtitleStatus,
  type SubtitleStatus,
} from '../player/onlineSubtitles';

/**
 * Subtitle size and the box behind them, for the screen this window is on.
 * Readability — the distance to the screen and the eyes watching — never a
 * look to pick (HISTORY, round 5). Media3 draws Android's captions itself:
 * there the box only, for the device's one screen.
 */
export function SubtitleStyleRows({ onError }: { onError: (message: string) => void }) {
  const caps = useCapabilities();
  const [screen, setScreen] = useState<{ id: string | null; name: string | null } | null>(null);
  const [style, setStyle] = useState<SubStyle | null>(null);
  const desktop = caps?.engine !== 'media3';

  useEffect(() => {
    if (!caps) return;
    void (async () => {
      const here = desktop ? await screenHere() : { id: null, name: null };
      setScreen(here);
      setStyle(await readSubStyle(here.id));
    })();
  }, [caps, desktop]);

  if (!style || !screen) return null;
  const change = (next: SubStyle) => {
    setStyle(next);
    void saveSubStyle(screen.id, next).catch((e) => onError(userError(e)));
  };
  const box = (
    <ChoiceRow
      label={t('settings.language.box')}
      choices={[
        { value: 'off', label: t('settings.value.off') },
        { value: 'on', label: t('settings.value.on') },
      ]}
      value={style.box ? 'on' : 'off'}
      onChange={(v) => change({ ...style, box: v === 'on' })}
      note={t('settings.language.boxNote')}
      hint={t(desktop ? 'settings.language.boxHintDesktop' : 'settings.language.boxHint')}
    />
  );
  if (!desktop) {
    return (
      <>
        {box}
        <p className="settings-hint">{t('settings.language.sizeComputers')}</p>
      </>
    );
  }
  return (
    <>
      <ChoiceRow
        label={t('settings.language.size')}
        choices={SUB_SIZES.map((s) => ({ value: s.id, label: t(s.label) }))}
        value={style.size}
        onChange={(v) => change({ ...style, size: v as SubSize })}
        note={
          screen.name
            ? t('settings.language.sizeNoteNamed', { screen: screen.name })
            : t('settings.language.sizeNoteHere')
        }
        hint={t('settings.language.sizeHint')}
      />
      {box}
    </>
  );
}

/**
 * Audio description and subtitles for the deaf and hard of hearing: needs of
 * the person watching, applied to every title as the languages are
 * (trackChoice.ts). Off by default — the plain track, as before.
 */
export function AccessibleTrackRows({ onError }: { onError: (message: string) => void }) {
  const [description, setDescription] = useState<boolean | null>(null);
  const [sdh, setSdh] = useState(false);

  useEffect(() => {
    void (async () => {
      setSdh((await getSetting(SDH_KEY).catch(() => null)) === 'on');
      setDescription((await getSetting(DESCRIPTION_KEY).catch(() => null)) === 'on');
    })();
  }, []);

  if (description === null) return null;
  const save = (key: string, on: boolean) =>
    void setSetting(key, on ? 'on' : 'off').catch((e) => onError(userError(e)));
  return (
    <>
      <ChoiceRow
        label={t('settings.language.description')}
        choices={[
          { value: 'off', label: t('settings.value.off') },
          { value: 'on', label: t('settings.value.whenFileHas') },
        ]}
        value={description ? 'on' : 'off'}
        onChange={(v) => {
          setDescription(v === 'on');
          save(DESCRIPTION_KEY, v === 'on');
        }}
        note={t('settings.language.descriptionNote')}
        hint={t('settings.language.descriptionHint')}
      />
      <ChoiceRow
        label={t('settings.language.hearingImpaired')}
        choices={[
          { value: 'off', label: t('settings.value.plainFirst') },
          { value: 'on', label: t('settings.value.theseFirst') },
        ]}
        value={sdh ? 'on' : 'off'}
        onChange={(v) => {
          setSdh(v === 'on');
          save(SDH_KEY, v === 'on');
        }}
        note={t('settings.language.sdhNote')}
        hint={t('settings.language.sdhHint')}
      />
    </>
  );
}

export function ForcedSubtitleRows({ onError }: { onError: (message: string) => void }) {
  const [show, setShow] = useState<boolean | null>(null);
  const [fetch, setFetch] = useState(false);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    void (async () => {
      setShow((await getSetting(FORCED_KEY).catch(() => null)) !== 'off');
      setFetch((await getSetting(AUTO_FORCED_KEY).catch(() => null)) === 'on');
      setAvailable((await subtitleStatus().catch(() => null))?.available ?? false);
    })();
  }, []);

  if (show === null) return null;
  return (
    <>
      <ChoiceRow
        label={t('settings.language.forced')}
        choices={[
          { value: 'on', label: t('settings.value.showThem') },
          { value: 'off', label: t('settings.value.off') },
        ]}
        value={show ? 'on' : 'off'}
        onChange={(v) => {
          setShow(v === 'on');
          void setSetting(FORCED_KEY, v).catch((e) => onError(userError(e)));
        }}
        note={t('settings.language.forcedNote')}
        hint={t('settings.language.forcedHint')}
      />
      {available && (
        <ChoiceRow
          label={t('settings.language.findForcedRow')}
          choices={[
            { value: 'off', label: t('settings.value.off') },
            { value: 'on', label: t('settings.value.on') },
          ]}
          value={fetch ? 'on' : 'off'}
          onChange={(v) => {
            setFetch(v === 'on');
            void setSetting(AUTO_FORCED_KEY, v).catch((e) => onError(userError(e)));
          }}
          note={t('settings.language.findForcedNote')}
          hint={t('settings.language.findForcedHint')}
        />
      )}
    </>
  );
}

const SIGN_OUT_KEY = 'opensubtitles-sign-out';
const SIGN_IN_KEY = 'opensubtitles-sign-in';

export function OpenSubtitlesSection() {
  const can = useCapabilities();
  const [status, setStatus] = useState<SubtitleStatus | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    subtitleStatus()
      .then(setStatus)
      .catch((e: unknown) => setError(userError(e)));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInOpenSubtitles(username, password);
      setPassword('');
      refresh();
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await signOutOpenSubtitles();
      refresh();
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };

  // The form and the Sign out button replace each other under the focus
  // ring; focus follows to whichever is there now.
  const signedIn = Boolean(status?.available && status.user);
  useClaim(SIGN_OUT_KEY, signedIn);
  useClaim(SIGN_IN_KEY, Boolean(status?.available) && !signedIn);

  if (!status) return null;
  const allowance =
    status.remaining !== null ? t('settings.openSubtitles.left', { n: status.remaining }) : null;

  return (
    <section className="settings-section">
      <h2>{t('settings.language.openSubtitles')}</h2>
      <p className="settings-intro">{t('settings.openSubtitles.intro')}</p>
      {error && <p className="settings-warn">{error}</p>}

      {!status.available && (
        <p className="settings-hint">{t('settings.openSubtitles.noKey')}</p>
      )}

      {status.available && status.user && (
        <>
          <p className="settings-hint">
            {tParts('settings.openSubtitles.signedInAs', { user: <strong>{status.user}</strong> })}{' '}
            {allowance}
          </p>
          <FocusGroup kind="row" className="settings-row">
            <ConfirmButton
             
              className="btn-secondary"
              confirmLabel={t('settings.openSubtitles.signOutConfirm')}
              onConfirm={() => void signOut()}
              disabled={busy}
              focusKey={SIGN_OUT_KEY}
            >
              {t('settings.openSubtitles.signOut')}
            </ConfirmButton>
          </FocusGroup>
        </>
      )}

      {status.available && !status.user && (
        <>
          {allowance && (
            <p className="settings-hint">{t('settings.openSubtitles.without', { allowance })}</p>
          )}
          <label className="settings-field">
            <span>{t('settings.openSubtitles.username')}</span>
            <FocusInput
              className="settings-input"
              value={username}
              onChange={setUsername}
              placeholder={t('settings.openSubtitles.usernamePlaceholder')}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.openSubtitles.password')}</span>
            {/* Masked: this screen is often on a TV in a room with people. */}
            <FocusInput
              className="settings-input"
              value={password}
              onChange={setPassword}
              type="password"
              placeholder={t('settings.openSubtitles.passwordPlaceholder')}
            />
          </label>
          <FocusGroup kind="row" className="settings-row">
            <FocusButton
             
              className="btn-primary"
              focusKey={SIGN_IN_KEY}
              onSelect={() => void signIn()}
              disabled={busy || !username.trim() || !password}
            >
              {t('settings.openSubtitles.signIn')}
            </FocusButton>
          </FocusGroup>
          {/* Windows encrypts it to the user (DPAPI); elsewhere it sits in Skrin's
              data folder, which only the user's account can open (util.rs →
              keep_private). Said as it is (CLAUDE.md → OpenSubtitles). */}
          <p className="settings-hint">
            {t(
              can?.system === 'Windows' || !can
                ? 'settings.openSubtitles.passwordWindows'
                : 'settings.openSubtitles.passwordOther'
            )}
          </p>
        </>
      )}
      {/* Attribution they ask for. */}
      <p className="settings-hint">{t('settings.openSubtitles.credit')}</p>
    </section>
  );
}
