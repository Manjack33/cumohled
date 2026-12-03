/**
 * Settings → Picture & sound → Sound: how the film's sound leaves the PC.
 *
 * Every control here describes the equipment, not a taste (CONTRIBUTING.md → "Settings
 * describe the hardware, never taste"): whether the receiver should get the
 * sound directly, which device is the receiver, and — only as an override of
 * what the equipment check found — which formats it takes. Each format
 * defaults to Auto, the detected answer, so the common case is one switch.
 *
 * Straight to the receiver applies to every device that takes a film's
 * formats untouched, only the devices listed, or none (`devicePolicy.ts`).
 *
 * The rules themselves are in `player/audioOutput.ts`; this only reads and
 * writes the settings it reads, and says in words what they will do with the
 * device that is actually connected. Which formats and how many channels a
 * receiver takes, where it reports them wrong, is corrected per device in
 * Your equipment (CorrectFacts.tsx); the summary here reads them again when
 * one changes.
 */
import { userError } from './errors';
import { useCallback, useEffect, useState } from 'react';
import ChoiceRow from './ChoiceRow';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import DeviceChoice from './DeviceChoice';
import { soundOptions } from './deviceOptions';
import { savePolicy, type DevicePolicy } from '../player/devicePolicy';
import { setSetting } from '../metadata/api';
import {
  DIALOGUE_KEY,
  LEVELLING_KEY,
  LEVELLINGS,
  readDefaultLevel,
  type Levelling,
  type SoundLevel,
} from '../player/soundLevel';
import { getEquipment, type AudioDevice, type Equipment } from '../player/equipment';
import {
  AUDIO_DEVICE_KEY,
  AUDIO_DIRECT_KEY,
  goesDirect,
  migrateAudioCorrections,
  planAudio,
  readAudioSettings,
  soundDeviceNow,
  targetDevice,
  type SoundDevice,
  type AudioSettings,
} from '../player/audioOutput';
import { CORRECTIONS_EVENT } from '../player/corrections';
import {
  DELAY_STEP_MS,
  delayLabel,
  describeDelay,
  readDelay,
  saveDelay,
} from '../player/audioDelay';
import { t } from '../i18n';


function formatLabel(device: AudioDevice | null, codec: string): string {
  return device?.bitstream.find((b) => b.codec === codec)?.label ?? codec;
}

/** `system` is for the wording only: "through Windows", "through Linux". */
/**
 * Levelling and the dialogue lift, as every title starts (soundLevel.ts);
 * the player's Audio & subtitles panel changes them per title. For the room
 * and the ears listening — night, speech lost under the music — and never on
 * sound that goes to the receiver untouched.
 */
function LevelRows({ onError }: { onError: (message: string) => void }) {
  const [level, setLevel] = useState<SoundLevel | null>(null);
  useEffect(() => {
    void readDefaultLevel().then(setLevel);
  }, []);
  if (!level) return null;
  return (
    <>
      <ChoiceRow
        label={t('settings.picture.levelling')}
        choices={LEVELLINGS.map((l) => ({ value: l.id, label: t(l.label) }))}
        value={level.levelling}
        onChange={(v) => {
          setLevel({ ...level, levelling: v as Levelling });
          void setSetting(LEVELLING_KEY, v).catch((e) => onError(userError(e)));
        }}
        note={t('settings.sound.levelNote')}
        hint={t('settings.sound.levelHint')}
      />
      <ChoiceRow
        label={t('settings.picture.dialogue')}
        choices={[
          { value: 'off', label: t('settings.value.off') },
          { value: 'on', label: t('settings.value.on') },
        ]}
        value={level.dialogue ? 'on' : 'off'}
        onChange={(v) => {
          setLevel({ ...level, dialogue: v === 'on' });
          void setSetting(DIALOGUE_KEY, v).catch((e) => onError(userError(e)));
        }}
        note={t('settings.sound.dialogueNote')}
        hint={t('settings.sound.dialogueHint')}
      />
    </>
  );
}

/**
 * The sound delay kept for the device the sound will go to (audioDelay.ts),
 * read again whenever the chosen device changes.
 */
function SoundDelayRow({
  deviceId,
  onError,
}: {
  deviceId: string | null;
  onError: (message: string) => void;
}) {
  const [here, setHere] = useState<{ device: SoundDevice | null; ms: number } | null>(null);

  useEffect(() => {
    let live = true;
    void soundDeviceNow()
      .then(async (device) => ({ device, ms: await readDelay(device?.id ?? null) }))
      .then((next) => {
        if (live) setHere(next);
      })
      .catch((e) => console.warn('settings: sound delay not read', e));
    return () => {
      live = false;
    };
  }, [deviceId]);

  if (!here) return null;
  const change = (ms: number) => {
    void saveDelay(here.device?.id ?? null, ms)
      .then((kept) => setHere({ device: here.device, ms: kept }))
      .catch((e) => onError(userError(e)));
  };

  return (
    <div className="choice-row">
      <div className="choice-label">
        {here.device
          ? t('settings.sound.delayFor', { name: here.device.name })
          : t('settings.picture.soundDelay')}
      </div>
      <FocusGroup kind="row" className="choice-options">
        <FocusButton
          className="choice"
          label={t('settings.sound.earlier', { ms: DELAY_STEP_MS })}
          onSelect={() => change(here.ms - DELAY_STEP_MS)}
        >
          {delayLabel(-DELAY_STEP_MS)}
        </FocusButton>
        <span className="choice-value">{delayLabel(here.ms)}</span>
        <FocusButton
          className="choice"
          label={t('settings.sound.later', { ms: DELAY_STEP_MS })}
          onSelect={() => change(here.ms + DELAY_STEP_MS)}
        >
          {delayLabel(DELAY_STEP_MS)}
        </FocusButton>
        <FocusButton className="choice" onSelect={() => change(0)}>
          {t('settings.sound.noDelay')}
        </FocusButton>
      </FocusGroup>
      <p className="choice-note">
        {t('settings.sound.delayNote', { delay: describeDelay(here.ms) })}
      </p>
    </div>
  );
}

export default function SoundSection({
  onError,
  system,
}: {
  onError: (message: string) => void;
  system: string;
}) {
  const [settings, setSettings] = useState<AudioSettings | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);

  useEffect(() => {
    let live = true;
    const read = () =>
      void Promise.all([readAudioSettings(), getEquipment().catch(() => null)])
        .then(async ([s, e]) => [await migrateAudioCorrections(s, targetDevice(e, s.deviceId)), e] as const)
        .then(([s, e]) => {
          if (!live) return;
          setSettings(s);
          setEquipment(e);
        });
    read();
    // A correction in Your equipment changes what this section says.
    window.addEventListener(CORRECTIONS_EVENT, read);
    return () => {
      live = false;
      window.removeEventListener(CORRECTIONS_EVENT, read);
    };
  }, []);

  const save = useCallback(
    (key: string, value: string, next: AudioSettings) => {
      setSettings(next);
      void setSetting(key, value).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  const saveDirect = useCallback(
    (direct: DevicePolicy, next: AudioSettings) => {
      setSettings(next);
      void savePolicy(AUDIO_DIRECT_KEY, direct).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  if (!settings) return null;

  const connected = equipment?.audio.filter((a) => a.connected) ?? [];
  const device = targetDevice(equipment, settings.deviceId);
  const plan = planAudio(settings, device);
  const direct = goesDirect(settings, device);
  const takesLossless = device?.bitstream.some(
    (b) => (b.codec === 'truehd' || b.codec === 'dts-hd') && b.result === 'yes'
  );

  // The system's default, then each connected device by name. The empty
  // string is how "default" is stored.
  const deviceChoices = [
    { value: '', label: t('settings.systemDefault', { system }) },
    ...connected.map((a) => ({ value: a.id, label: a.name })),
  ];
  // Windows has a mixer setting and spatial sound that stop mattering; on
  // Linux what stops mattering is the desktop's volume.
  const onWindows = system === 'Windows';

  return (
    <section className="settings-section">
      <h2>{t('settings.equipment.sound')}</h2>

      <DeviceChoice
        label={t('settings.picture.passthrough')}
        allLabel={t('settings.sound.everyDevice')}
        policy={settings.direct}
        devices={soundOptions(equipment)}
        onChange={(direct) => saveDirect(direct, { ...settings, direct })}
        note={t('settings.sound.directNote', { system })}
        hint={`${
          onWindows
            ? t('settings.sound.directWindows')
            : t('settings.sound.directOther', { system })
        } ${t('settings.sound.directWho')}`}
      />

      {device && (
        <p className="muted">
          {direct
            ? t(plan.spdif.length > 0 ? 'settings.sound.untouched' : 'settings.sound.allDecoded', {
                device: device.name,
                formats: plan.spdif.map((c) => formatLabel(device, c)).join(', '),
                layout: plan.channels.split(',')[0],
              })
            : takesLossless
              ? t('settings.sound.lossless', { device: device.name })
              : t(device.mix_layout ? 'settings.sound.throughMixed' : 'settings.sound.through', {
                  system,
                  device: device.name,
                  layout: device.mix_layout,
                })}
          {!direct && device.spatial_objects ? ` ${t('settings.sound.spatial')}` : ''}
        </p>
      )}

      <ChoiceRow
        label={t('settings.picture.soundDevice')}
        choices={deviceChoices}
        value={settings.deviceId ?? ''}
        onChange={(v) => save(AUDIO_DEVICE_KEY, v, { ...settings, deviceId: v || null })}
        note={
          onWindows
            ? t('settings.sound.deviceWindows')
            : t('settings.sound.deviceOther', { system })
        }
      />

      <SoundDelayRow deviceId={settings.deviceId} onError={onError} />
      <LevelRows onError={onError} />

      {settings.direct.policy !== 'off' && (
        <p className="choice-hint">
          {t('settings.sound.autoHint', { system })}
        </p>
      )}
    </section>
  );
}
