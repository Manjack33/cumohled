/**
 * Settings → the languages a new title opens with.
 *
 * A preference about the viewer, not taste in picture — the settings rule is
 * about the second. Offered in Windows' own language and English, which covers
 * the choice for nearly everyone without a list of two hundred languages.
 */
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../metadata/api';
import { languageName, systemLanguage } from '../player/language';
import {
  AUDIO_DEFAULT_KEY,
  defaultSubs,
  SUBS_DEFAULT_KEY,
} from '../player/trackChoice';
import ChoiceRow, { type Choice } from './ChoiceRow';
import { userError } from './errors';
import { t } from '../i18n';

function dedupe<V extends string>(choices: Choice<V>[]): Choice<V>[] {
  return choices.filter((c, i) => choices.findIndex((d) => d.value === c.value) === i);
}

export default function LanguageSection({ onError }: { onError: (message: string) => void }) {
  const own = systemLanguage();
  const languages = own === 'en' ? ['en'] : [own, 'en'];
  const name = (code: string) => languageName(code) ?? code;

  const [audio, setAudio] = useState('original');
  const [subs, setSubs] = useState(defaultSubs());

  useEffect(() => {
    let live = true;
    void Promise.all([getSetting(AUDIO_DEFAULT_KEY), getSetting(SUBS_DEFAULT_KEY)])
      .then(([a, s]) => {
        if (!live) return;
        if (a) setAudio(a);
        if (s) setSubs(s);
      })
      .catch((e) => onError(userError(e)));
    return () => {
      live = false;
    };
  }, [onError]);

  const save = (key: string, value: string, set: (v: string) => void) => {
    set(value);
    void setSetting(key, value).catch((e) => onError(userError(e)));
  };

  const audioChoices = dedupe([
    { value: 'original', label: t('settings.language.asFile') },
    ...languages.map((code) => ({ value: code, label: name(code) })),
  ]);

  const subChoices = dedupe([
    { value: 'off', label: t('settings.value.off') },
    ...languages.flatMap((code) => [
      { value: `foreign:${code}`, label: t('settings.language.whenNeeded', { name: name(code) }) },
      { value: `always:${code}`, label: t('settings.language.always', { name: name(code) }) },
    ]),
  ]);

  return (
    <>
      <ChoiceRow
        label={t('settings.language.audio')}
        choices={audioChoices}
        value={audio}
        onChange={(v) => save(AUDIO_DEFAULT_KEY, v, setAudio)}
        note={t('settings.language.audioNote')}
      />
      <ChoiceRow
        label={t('settings.language.subtitles')}
        choices={subChoices}
        value={subs}
        onChange={(v) => save(SUBS_DEFAULT_KEY, v, setSubs)}
        note={t('settings.language.subsNote')}
        hint={t('settings.language.subsHint')}
      />
    </>
  );
}
