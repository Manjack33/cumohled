/**
 * The setup page about intros and credits (SetupPages.tsx).
 *
 * Skrin finds them by itself, so there is little to ask: whether to skip
 * them or be offered a button, and whether the two services that know them
 * from other viewers may be asked. That second one is here because a person
 * should be able to say yes on day one, knowing that playing an episode then
 * tells TheIntroDB and IntroDB which episode it is — they are off unless
 * switched on. One answer covers both; Settings → Skipping intros has them
 * apart.
 *
 * Skiptro, a separate program, is brought up only when its database is on
 * this PC: to anyone else it is a name they have never heard, and Settings
 * says where it goes. Where Skrin cannot run programs (Android), never: it
 * cannot listen to episodes itself there either, and says so.
 */
import { useEffect, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  INTRODB_APP_ENABLED_KEY,
  INTRODB_ENABLED_KEY,
  FFMPEG_PATH_KEY,
  ffmpegStatus,
  lookupOn,
  SKIPTRO_DB_PATH_KEY,
  SKIPTRO_PATH_KEY,
  skiptroFound,
} from '../library/api';
import { getSetting, setSetting } from '../metadata/api';
import { useCapabilities } from '../capabilities';
import ChoiceRow from './ChoiceRow';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { userError } from './errors';
import { t, tParts } from '../i18n';

/** Read by the player: 'auto' skips, anything else shows a button. */
const SKIP_MODE_KEY = 'skip_mode';

type SkipMode = 'button' | 'auto';
type Lookups = 'on' | 'off' | '';

export default function IntrosSetup() {
  const can = useCapabilities();
  const programs = Boolean(can?.runs_programs);
  const [mode, setMode] = useState<SkipMode>('button');
  const [lookups, setLookups] = useState<Lookups>('off');
  /** Whether Skiptro's database is here; null until asked. */
  const [skiptro, setSkiptro] = useState<boolean | null>(null);
  const [skiptroPath, setSkiptroPath] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** Whether ffmpeg is here; null until asked. Without it Skrin finds nothing itself. */
  const [ffmpegHere, setFfmpegHere] = useState<boolean | null>(null);

  useEffect(() => {
    if (!programs) return;
    let live = true;
    void getSetting(FFMPEG_PATH_KEY)
      .then((path) => ffmpegStatus((path ?? '').trim()))
      .then((s) => live && setFfmpegHere(s.available))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [programs]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [skip, theIntroDb, introDbApp, dbPath, path] = await Promise.all([
          getSetting(SKIP_MODE_KEY),
          getSetting(INTRODB_ENABLED_KEY),
          getSetting(INTRODB_APP_ENABLED_KEY),
          getSetting(SKIPTRO_DB_PATH_KEY),
          getSetting(SKIPTRO_PATH_KEY),
        ]);
        const found = await skiptroFound(dbPath ?? '');
        if (!live) return;
        setMode(skip === 'auto' ? 'auto' : 'button');
        // Both off unless switched on; set apart in Settings, neither is shown.
        const a = lookupOn(theIntroDb);
        const b = lookupOn(introDbApp);
        setLookups(a && b ? 'on' : !a && !b ? 'off' : '');
        setSkiptroPath(path ?? '');
        setSkiptro(found);
      } catch (e) {
        if (live) setError(userError(e));
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const save = (pairs: [string, string][]) => {
    setError(null);
    void Promise.all(pairs.map(([k, v]) => setSetting(k, v))).catch((e) => setError(userError(e)));
  };

  const chooseSkiptro = async () => {
    try {
      const chosen = await open({
        multiple: false,
        filters: [{ name: 'Skiptro', extensions: ['exe'] }], // i18n-ignore
      });
      if (typeof chosen !== 'string') return;
      await setSetting(SKIPTRO_PATH_KEY, chosen);
      setSkiptroPath(chosen);
    } catch (e) {
      setError(userError(e));
    }
  };

  return (
    <>
      <p className="muted">
        {programs && ffmpegHere === false
          ? t('setup.intros.noFfmpeg')
          : programs
            ? t('setup.intros.itself')
            : t('setup.intros.services', { system: can?.system ?? t('settings.thisSystem') })}
      </p>
      {error && <div className="settings-error">{error}</div>}

      <ChoiceRow<SkipMode>
        label={t('settings.intros.introsCredits')}
        choices={[
          { value: 'button', label: t('settings.value.skipButton') },
          { value: 'auto', label: t('settings.value.skipThem') },
        ]}
        value={mode}
        onChange={(v) => {
          setMode(v);
          save([[SKIP_MODE_KEY, v]]);
        }}
        note={t('settings.skip.note')}
      />

      <ChoiceRow<Lookups>
        label={t('settings.shared.heading')}
        choices={[
          { value: 'on', label: t('setup.intros.lookUp') },
          { value: 'off', label: t('settings.value.off') },
        ]}
        value={lookups}
        onChange={(v) => {
          if (!v) return;
          setLookups(v);
          save([
            [INTRODB_ENABLED_KEY, v],
            [INTRODB_APP_ENABLED_KEY, v],
          ]);
        }}
        note={t('setup.intros.note')}
        hint={t('setup.intros.sends', {
          off: t(
            !programs
              ? 'setup.intros.offNothing'
              : ffmpegHere === false
                ? 'setup.intros.offNothingFfmpeg'
                : 'setup.intros.offItself'
          ),
        })}
      />

      {programs && skiptro === true && (
        <div className="choice-row">
          <div className="choice-label">{t('settings.intros.skiptro')}</div>
          <p className="choice-note">
            {t('setup.skiptro.here')}{' '}
            {t(skiptroPath ? 'setup.skiptro.runs' : 'setup.skiptro.chooseCli')}
          </p>
          {skiptroPath ? (
            <p className="settings-hint">
              {tParts('setup.skiptro.using', { path: <code>{skiptroPath}</code> })}
            </p>
          ) : (
            <FocusGroup kind="row" className="settings-row">
              <FocusButton
                className="btn-secondary"
               
                onSelect={() => void chooseSkiptro()}
              >
                {t('settings.skiptro.choose')}
              </FocusButton>
            </FocusGroup>
          )}
        </div>
      )}
      {programs && skiptro === false && (
        <p className="muted">
          {t('setup.skiptro.already')}
        </p>
      )}
    </>
  );
}
