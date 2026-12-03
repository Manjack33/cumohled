/**
 * Settings → Picture & sound → Screen: whether Skrin may change the screen's mode to suit a
 * video. Each switch describes the equipment (can this TV show 24 Hz, does it
 * or a video processor upscale better than Skrin, does it want HDR switched),
 * not a taste. The rules are `player/displayMode.ts`; the timing, including
 * "only in fullscreen", is `player/displaySwitch.ts`.
 *
 * The words must match those rules exactly, because they are what someone
 * reads to decide whether to switch this on: any frame rate, not only film's;
 * only modes the screen itself offers; never a lower resolution for a better
 * rate.
 *
 * Refresh matching and HDR each apply to every screen, only the screens
 * listed, or none (`devicePolicy.ts`) — for a PC that is not always at the
 * same screen.
 */
import { useCallback, useEffect, useState } from 'react';
import { setSetting } from '../metadata/api';
import { savePolicy, type DevicePolicy } from '../player/devicePolicy';
import { userError } from './errors';
import ChoiceRow from './ChoiceRow';
import DeviceChoice from './DeviceChoice';
import { hdrOptions, refreshOptions } from './deviceOptions';
import { getEquipment, type Equipment } from '../player/equipment';
import type { ResolutionMode } from '../player/displayMode';
import {
  readSwitchPolicies,
  SWITCH_HDR_KEY,
  SWITCH_REFRESH_KEY,
  SWITCH_RESOLUTION_KEY,
  type SwitchPolicies,
} from '../player/displaySwitch';
import { t, type MessageKey } from '../i18n';

const RESOLUTION_CHOICES: { value: ResolutionMode; label: MessageKey }[] = [
  { value: 'off', label: 'settings.screen.never' },
  { value: 'auto', label: 'settings.value.auto' },
  { value: 'match', label: 'settings.screen.match' },
];

/** `system` is for the wording only: "switched off in Windows". */
export default function ScreenSection({
  onError,
  system,
}: {
  onError: (message: string) => void;
  system: string;
}) {
  const [settings, setSettings] = useState<SwitchPolicies | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);

  useEffect(() => {
    let live = true;
    void readSwitchPolicies().then((s) => live && setSettings(s));
    void getEquipment()
      .then((e) => live && setEquipment(e))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const save = useCallback(
    (key: string, value: string, next: SwitchPolicies) => {
      setSettings(next);
      void setSetting(key, value).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  const savePolicyOf = useCallback(
    (key: string, p: DevicePolicy, next: SwitchPolicies) => {
      setSettings(next);
      void savePolicy(key, p).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  if (!settings) return null;

  return (
    <section className="settings-section">
      <h2>{t('settings.screen.heading')}</h2>
      <p className="settings-intro">
        {t('settings.screen.intro')}
      </p>

      <DeviceChoice
        label={t('settings.picture.refreshRate')}
        allLabel={t('settings.screen.every')}
        policy={settings.refresh}
        devices={refreshOptions(equipment)}
        onChange={(refresh) => savePolicyOf(SWITCH_REFRESH_KEY, refresh, { ...settings, refresh })}
        note={t('settings.screen.refreshNote')}
        hint={t('settings.screen.refreshHint')}
      />

      <ChoiceRow
        label={t('settings.picture.resolution')}
        choices={RESOLUTION_CHOICES.map((c) => ({ value: c.value, label: t(c.label) }))}
        value={settings.resolution}
        onChange={(v) => save(SWITCH_RESOLUTION_KEY, v, { ...settings, resolution: v })}
        note={t('settings.screen.resolutionNote')}
        hint={t('settings.screen.resolutionHint')}
      />

      <DeviceChoice
        label={t('settings.picture.hdr')}
        allLabel={t('settings.screen.every')}
        policy={settings.hdr}
        devices={hdrOptions(equipment)}
        onChange={(hdr) => savePolicyOf(SWITCH_HDR_KEY, hdr, { ...settings, hdr })}
        note={t('settings.screen.hdrNote', { system })}
        hint={t('settings.screen.hdrHint')}
      />
    </section>
  );
}
