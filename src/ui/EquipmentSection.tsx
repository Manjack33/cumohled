/**
 * Settings → Your equipment: what Skrin can see of the screens and audio
 * outputs this PC is connected to, and what it remembers of ones it has seen
 * before.
 *
 * It describes hardware. The one thing to set is "Correct a fact" under a
 * device (CorrectFacts.tsx, Expert drawer): for when a device reports
 * something wrong — Auto, what it says, first; both values said wherever a
 * correction is used. What it is for, above all, is the one question nobody
 * can answer by looking at a picture: *did Windows actually tell the app the
 * receiver takes TrueHD?*
 *
 * Opening it asks the hardware nothing: every launch already checked, and this
 * shows that. "Check again" is the only thing that re-asks — for when a
 * receiver was switched on or a Windows setting changed since launch.
 */
import { userError } from './errors';
import { useCallback, useEffect, useRef, useState } from 'react';
import FocusButton from './FocusButton';
import CopyFactsButton from './CopyFactsButton';
import { ScreenCorrections, SoundCorrections } from './CorrectFacts';
import {
  agreements,
  CORRECTIONS_EVENT,
  correctionLines,
  markTold,
  NO_CORRECTIONS,
  saveCorrections,
  setFact,
  type Corrections,
} from '../player/corrections';
import { migrateAudioCorrections, readAudioSettings, targetDevice } from '../player/audioOutput';
import {
  checkEquipment,
  formatRate,
  getEquipment,
  hdrLabel,
  probeWords,
  refreshRate,
  type AudioDevice,
  type Display,
  type Equipment,
} from '../player/equipment';
import { formatDate, formatFullClock } from '../i18n/format';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

type Told = { id: string; fact: string; words: string };

/** A device's corrections: what is set, said; and the drawer to change it. */
function Correct({
  device,
  corrections,
  onChange,
  told,
}: {
  device: Display | AudioDevice;
  corrections: Corrections;
  onChange: (next: Corrections) => void;
  told: Told[];
}) {
  const [open, setOpen] = useState(false);
  const lines = correctionLines(corrections, device);
  const mine = told.filter(
    (n) => n.id === device.id && corrections.devices[device.id] !== undefined
  );
  return (
    <>
      {lines.length > 0 && (
        <ul className="equipment-notes equipment-corrected">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {mine.map((n) => (
        <div className="settings-toggle-row" key={n.fact}>
          <span className="muted">{t('settings.equipment.canGo', { words: n.words })}</span>
          <FocusButton
            className="btn-secondary"
            onSelect={() =>
              onChange(setFact(corrections, device.id, n.fact as 'pcm_channels', null))
            }
          >
            {t('settings.equipment.useSaid')}
          </FocusButton>
        </div>
      ))}
      <div className="settings-toggle-row">
        <FocusButton className="btn-secondary" onSelect={() => setOpen(!open)}>
          {open ? t('settings.equipment.done') : t('settings.equipment.correct')}
        </FocusButton>
        {!open && lines.length === 0 && (
          <span className="muted">{t('settings.equipment.onlyWrong')}</span>
        )}
      </div>
      {open &&
        ('peak_nits' in device ? (
          <ScreenCorrections display={device} corrections={corrections} onChange={onChange} />
        ) : (
          <SoundCorrections device={device} corrections={corrections} onChange={onChange} />
        ))}
    </>
  );
}

const day = (secs: number) =>
  formatDate(new Date(secs * 1000), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

interface Remembered {
  name: string;
  connected: boolean;
  last_seen: number;
}

/**
 * Devices remembered but not connected, newest first. One whose name is
 * connected now is left out: a re-created endpoint (new driver, monitor
 * plugged in again) gets a new id under the same name, and listing the old
 * one beside the live one says it is both there and away.
 */
export function awayDevices<A extends Remembered, B extends Remembered>(
  displays: A[],
  audio: B[]
): (A | B)[] {
  const gone = <D extends Remembered>(list: D[]): D[] => {
    const live = new Set(list.filter((d) => d.connected).map((d) => d.name));
    return list.filter((d) => !d.connected && !live.has(d.name));
  };
  return [...gone(displays), ...gone(audio)].sort((a, b) => b.last_seen - a.last_seen);
}

/** `system` is for the wording only: "What Windows reports", "What Linux reports". */
export default function EquipmentSection({ system }: { system: string }) {
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  // Starts true: the saved answer is fetched as soon as the section mounts.
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [corrections, setCorrections] = useState<Corrections>(NO_CORRECTIONS);
  /** "Now says the same" notes, found when the section opened: said this visit, not again. */
  const [told, setTold] = useState<Told[]>([]);
  const readOnce = useRef(false);

  const changeCorrections = useCallback((next: Corrections) => {
    setCorrections(next);
    // A note whose correction is gone (Use what it says, or Auto) goes with it.
    setTold((was) =>
      was.filter((n) => {
        const d = next.devices[n.id];
        if (!d) return false;
        if (n.fact.startsWith('formats.')) return !!d.formats?.[n.fact.slice('formats.'.length)];
        return n.fact === 'pcm_channels' ? !!d.pcm_channels : !!d.peak_nits;
      })
    );
    void saveCorrections(next)
      .then(() => window.dispatchEvent(new Event(CORRECTIONS_EVENT)))
      .catch((e: unknown) => setError(userError(e)));
  }, []);

  // The corrections, after moving the global format values of before 0.22
  // to the device the sound goes to; then the "now says the same" notes,
  // marked as said.
  useEffect(() => {
    if (!equipment || readOnce.current) return;
    readOnce.current = true;
    void (async () => {
      const read = await readAudioSettings();
      const settings = await migrateAudioCorrections(read, targetDevice(equipment, read.deviceId));
      let c = settings.corrections ?? NO_CORRECTIONS;
      const now = agreements(
        c,
        equipment.displays.filter((d) => d.connected),
        equipment.audio.filter((a) => a.connected)
      );
      setTold(now);
      for (const n of now) c = markTold(c, n.id, n.fact);
      setCorrections(c);
      if (now.length > 0) await saveCorrections(c);
    })().catch((e: unknown) => console.warn('settings: corrections not read', e));
  }, [equipment]);

  const check = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      setEquipment(await checkEquipment());
    } catch (e) {
      setError(userError(e));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let live = true;
    getEquipment()
      .then((e) => live && setEquipment(e))
      .catch((e: unknown) => live && setError(userError(e)))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, []);

  const displays = equipment?.displays.filter((d) => d.connected) ?? [];
  const audio = equipment?.audio.filter((a) => a.connected) ?? [];
  const away = awayDevices(equipment?.displays ?? [], equipment?.audio ?? []);

  return (
    <section className="settings-section">
      <h2>{t('settings.picture.equipment')}</h2>
      <p className="settings-intro">
        {t('settings.equipment.intro', { system })}
      </p>
      <div className="settings-toggle-row">
        <FocusButton className="btn-secondary" onSelect={() => void check()}>
          {checking ? t('settings.equipment.checking') : t('settings.equipment.again')}
        </FocusButton>
        <CopyFactsButton className="btn-secondary" equipment={equipment} />
        <span className="muted">
          {equipment
            ? `${t('settings.equipment.lastChecked', {
                time: formatFullClock(new Date(equipment.checked_at * 1000)),
              })} `
            : ''}
          {t('settings.equipment.copyHint', { system })}
        </span>
      </div>
      {error && <p className="equipment-problem">{t('settings.equipment.checkFailed', { error })}</p>}

      {equipment && (
        <>
          <h3>{t('settings.equipment.screens')}</h3>
          {displays.length === 0 && <p className="muted">{t('settings.equipment.noneFound')}</p>}
          {displays.map((d) => (
            <div className="equipment-item" key={d.id || d.gdi_name}>
              <div className="equipment-head">
                <strong>{d.name}</strong>
                {d.new && <span className="equipment-new">{t('settings.equipment.new')}</span>}
                <span className="muted">
                  {d.connection} ·{' '}
                  {/* A mode of 0×0 is one the desktop did not report (a Linux desktop Skrin cannot ask). */}
                  {d.width > 0
                    ? `${t('settings.equipment.mode', { size: `${d.width}×${d.height}`, rate: formatRate(refreshRate(d)) })} · `
                    : ''}
                  {hdrLabel(d, system)}
                </span>
              </div>
              <ul className="equipment-notes">
                {d.notes.map((n) => (
                  <li key={n}>{translateCore(n)}</li>
                ))}
              </ul>
              <Correct
                device={d}
                corrections={corrections}
                onChange={changeCorrections}
                told={told}
              />
            </div>
          ))}

          <h3>{t('settings.equipment.sound')}</h3>
          {audio.length === 0 && <p className="muted">{t('settings.equipment.noneFound')}</p>}
          {audio.map((a) => (
            <div className="equipment-item" key={a.id}>
              <div className="equipment-head">
                <strong>{a.name}</strong>
                {a.new && <span className="equipment-new">{t('settings.equipment.new')}</span>}
                <span className="muted">
                  {a.connection}
                  {a.is_default ? ` · ${t('settings.systemDefault', { system })}` : ''}
                  {/* The Windows mixer and spatial sound: Windows only (an empty layout elsewhere). */}
                  {a.mix_layout ? ` · ${t('settings.equipment.mixes', { layout: a.mix_layout })}` : ''}
                  {a.spatial_objects ? ` · ${t('settings.equipment.spatial')}` : ''}
                  {a.max_pcm_channels
                    ? ` · ${t('settings.equipment.direct', { n: a.max_pcm_channels })}`
                    : ''}
                </span>
              </div>
              <ul className="equipment-formats">
                {a.bitstream.map((b) => (
                  <li key={b.codec} className={`equipment-format equipment-format-${b.result}`}>
                    {b.label}: {probeWords(b.result)}
                    {b.remembered ? ` ${t('settings.equipment.remembered')}` : ''}
                  </li>
                ))}
              </ul>
              <ul className="equipment-notes">
                {a.notes.map((n) => (
                  <li key={n}>{translateCore(n)}</li>
                ))}
              </ul>
              <Correct
                device={a}
                corrections={corrections}
                onChange={changeCorrections}
                told={told}
              />
            </div>
          ))}

          {away.length > 0 && (
            <>
              <h3>{t('settings.equipment.away')}</h3>
              <ul className="equipment-notes">
                {away.map((d) => (
                  <li key={d.id}>
                    {d.name}{' '}
                    <span className="muted">· {t('settings.equipment.lastSeen', { date: day(d.last_seen) })}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {equipment.problems.length > 0 && (
            <p className="equipment-problem">
              {t('settings.equipment.problems', { problems: equipment.problems.map(translateCore).join('; ') })}
            </p>
          )}
        </>
      )}
    </section>
  );
}
