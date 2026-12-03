/**
 * The first run's picture-and-sound step (agreed 2026-10-02).
 *
 * Skrin can send a film's sound to a receiver untouched, match the screen
 * to the film's frame rate and turn HDR on for an HDR film — each only where
 * the equipment can. The Home notice used to be the only place that said so,
 * and only once the equipment was there; this says it up front, whatever is
 * connected now, so a PC set up at a desk already knows what to do at the
 * home cinema.
 *
 * Each item says what it gives and what it costs in a line each, and asks one
 * of three answers (`devicePolicy.ts`): every device that can, only this
 * setup (named), or off. Nothing is chosen for the person, and nothing is
 * saved until they choose: skipping leaves Skrin as it was, with screen
 * switching off. Only what this system can do is asked (capabilities.ts).
 *
 * An answer is stored as the setting itself, so Settings → Picture & sound
 * shows it, and the Home notice knows the question has been answered
 * (`qualityNotice.ts`).
 *
 * One of the setup pages shown while the first scan runs (`SetupPages.tsx`),
 * which gives it its heading and its Next.
 */
import { useEffect, useState } from 'react';
import { getSetting } from '../metadata/api';
import { useCapabilities } from '../capabilities';
import { AUDIO_DIRECT_KEY } from '../player/audioOutput';
import { savePolicy, type Policy } from '../player/devicePolicy';
import { SWITCH_HDR_KEY, SWITCH_REFRESH_KEY } from '../player/displaySwitch';
import { getEquipment, type Equipment } from '../player/equipment';
import ChoiceRow from './ChoiceRow';
import { hdrOptions, refreshOptions, soundOptions } from './deviceOptions';
import type { DeviceOption } from './DeviceChoice';
import { userError } from './errors';
import { t, type MessageKey } from '../i18n';

interface Item {
  key: string;
  title: MessageKey;
  gives: MessageKey;
  costs: MessageKey;
  allLabel: MessageKey;
  options: (e: Equipment | null) => DeviceOption[];
}

function items(sound: boolean, screen: boolean): Item[] {
  const all: (Item | false)[] = [
    sound && {
      key: AUDIO_DIRECT_KEY,
      title: 'setup.sound.title',
      gives: 'setup.sound.gives',
      costs: 'setup.sound.costs',
      allLabel: 'setup.sound.all',
      options: soundOptions,
    },
    screen && {
      key: SWITCH_REFRESH_KEY,
      title: 'settings.picture.matchScreen',
      gives: 'setup.refresh.gives',
      costs: 'setup.refresh.costs',
      allLabel: 'setup.screens.all',
      options: refreshOptions,
    },
    screen && {
      key: SWITCH_HDR_KEY,
      title: 'setup.hdr.title',
      gives: 'setup.hdr.gives',
      costs: 'setup.hdr.costs',
      allLabel: 'setup.screens.all',
      options: hdrOptions,
    },
  ];
  return all.filter((i): i is Item => Boolean(i));
}

type Answer = Policy | '';

export default function PictureSoundSetup() {
  const can = useCapabilities();
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [error, setError] = useState<string | null>(null);

  const asked = can ? items(can.audio_direct, can.display_switching) : [];
  const keys = asked.map((i) => i.key).join(',');

  useEffect(() => {
    let live = true;
    void getEquipment()
      .then((e) => live && setEquipment(e))
      .catch(() => undefined);
    // An answer given before — in Settings, or here on a second first run
    // after every folder was removed — is shown as given.
    void Promise.all(keys.split(',').filter(Boolean).map(async (k) => [k, await getSetting(k)] as const))
      .then((stored) => {
        if (!live) return;
        const given: Record<string, Answer> = {};
        for (const [k, v] of stored) {
          given[k] = v === 'on' ? 'all' : v === 'these' ? 'these' : v === 'off' ? 'off' : '';
        }
        setAnswers(given);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [keys]);

  if (asked.length === 0) return null;

  const choose = (item: Item, policy: Policy) => {
    const here = item.options(equipment).filter((d) => d.connected && d.able).map((d) => d.id);
    setAnswers((a) => ({ ...a, [item.key]: policy }));
    setError(null);
    void savePolicy(item.key, { policy, devices: policy === 'these' ? here : [] }).catch((e) =>
      setError(userError(e))
    );
  };

  return (
    <>
      <p className="muted">
        {t('setup.picture.intro')}
      </p>
      {error && <div className="settings-error">{error}</div>}

      {asked.map((item) => {
        const here = item.options(equipment).filter((d) => d.connected && d.able);
        const choices: { value: Answer; label: string }[] = [
          { value: 'all', label: t(item.allLabel) },
          ...(here.length > 0
            ? [{ value: 'these' as const, label: t('setup.only', { names: here.map((d) => d.name).reduce((first, second) => t('common.and', { first, second })) }) }]
            : []),
          { value: 'off', label: t('settings.value.off') },
        ];
        return (
          <ChoiceRow<Answer>
            key={item.key}
            label={t(item.title)}
            choices={choices}
            value={answers[item.key] ?? ''}
            onChange={(v) => v && choose(item, v)}
            note={t(item.gives, { system: can?.system ?? '' })}
            hint={
              here.length > 0
                ? `${
                    item.key === AUDIO_DIRECT_KEY
                      ? `${here.map((d) => `${d.name} ${d.detail}`).join('; ')}. `
                      : ''
                  }${t(item.costs)}`
                : t('setup.noneNow', { costs: t(item.costs) })
            }
          />
        );
      })}
    </>
  );
}
