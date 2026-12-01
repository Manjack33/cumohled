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
import { offeredLanguages, subtitleChoices } from './languageChoices';
import { appLanguage, t, useAppLanguage } from '../i18n';

type Props = { onError: (message: string) => void };

/** The saved value of a setting, once read; `fallback` until then. */
function useSavedSetting(key: string, fallback: string, onError: Props['onError']) {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    let live = true;
    void getSetting(key)
      .then((v) => {
        if (live && v) setValue(v);
      })
      .catch((e) => onError(userError(e)));
    return () => {
      live = false;
    };
  }, [key, onError]);
  const save = (next: string) => {
    setValue(next);
    void setSetting(key, next).catch((e) => onError(userError(e)));
  };
  return [value, save] as const;
}

export function AudioLanguageRow({ onError }: Props) {
  useAppLanguage();
  const [audio, save] = useSavedSetting(AUDIO_DEFAULT_KEY, 'original', onError);
  const choices: Choice<string>[] = [
    { value: 'original', label: t('settings.language.asFile') },
    ...offeredLanguages(appLanguage(), systemLanguage()).map((code) => ({
      value: code,
      label: languageName(code) ?? code,
    })),
  ];
  return (
    <ChoiceRow
      label={t('settings.language.audio')}
      choices={choices}
      value={audio}
      onChange={save}
      note={t('settings.language.audioNote')}
    />
  );
}

export function SubtitlesRow({ onError }: Props) {
  useAppLanguage();
  const [subs, save] = useSavedSetting(SUBS_DEFAULT_KEY, defaultSubs(), onError);
  return (
    <ChoiceRow
      label={t('settings.language.subtitles')}
      choices={subtitleChoices(subs)}
      value={subs}
      onChange={save}
      note={t('settings.language.subsNote')}
      hint={t('settings.language.subsHint')}
    />
  );
}

export default function LanguageSection({ onError }: Props) {
  return (
    <>
      <AudioLanguageRow onError={onError} />
      <SubtitlesRow onError={onError} />
    </>
  );
}
