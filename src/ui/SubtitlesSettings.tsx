/**
 * Settings for subtitles.
 *
 * - `ForcedSubtitleRows`, in Language & subtitles: whether forced subtitles show
 *   with subtitles off (on by default).
 * - `SubtitleStyleRows`, in Language & subtitles: how big subtitles are drawn
 *   and a dark box behind them, for the screen Skrin is on (subtitleStyle.ts);
 *   the player's subtitle panel has the same two.
 */
import { useEffect, useState } from 'react';
import ChoiceRow from './ChoiceRow';
import { userError } from './errors';
import { t } from '../i18n';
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

  useEffect(() => {
    void (async () => {
      setShow((await getSetting(FORCED_KEY).catch(() => null)) !== 'off');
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
    </>
  );
}
