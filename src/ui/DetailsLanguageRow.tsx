/**
 * Settings → the language film and show details come in from TMDB (GitHub
 * #18, #19; detailsLanguage.ts).
 *
 * English, the system's own language and the one chosen are on the row; the
 * rest of TMDB's languages one press away under "More languages", so the row
 * stays short on a television and every language is reachable by remote.
 *
 * A change starts a scan, which fetches every title in another language again
 * in the background (owner, 2026-11-20: the whole library, not each title as
 * it is opened).
 */
import { useEffect, useState } from 'react';
import {
  DETAILS_LANGUAGES,
  detailsLanguage,
  detailsLanguageLabel,
  ENGLISH,
  knownLanguage,
  languageForSystem,
  saveDetailsLanguage,
  type DetailsLanguage,
} from '../metadata/detailsLanguage';
import { scanAfterThis } from '../library/pipeline';
import ChoiceRow, { type Choice } from './ChoiceRow';
import { userError } from './errors';
import { t, useAppLanguage } from '../i18n';

const MORE = 'more';

export default function DetailsLanguageRow({ onError }: { onError: (message: string) => void }) {
  const [value, setValue] = useState(ENGLISH);
  const [more, setMore] = useState(false);
  const [changed, setChanged] = useState(false);
  const language = useAppLanguage();

  // Read again when the app's language changes: an unchosen one follows it.
  useEffect(() => {
    let live = true;
    void detailsLanguage().then((code) => {
      if (live) setValue(code);
    });
    return () => {
      live = false;
    };
  }, [language]);

  const choose = (code: string) => {
    if (code === value) return;
    setValue(code);
    setChanged(true);
    void saveDetailsLanguage(code)
      .then(() => scanAfterThis())
      .then((outcome) => {
        if (outcome.status === 'failed') onError(outcome.error);
      })
      .catch((e) => onError(userError(e)));
  };

  const system = languageForSystem(typeof navigator === 'undefined' ? null : navigator.language);
  const shown: DetailsLanguage[] = [knownLanguage(ENGLISH) as DetailsLanguage];
  for (const l of [system, knownLanguage(value)]) {
    if (l && !shown.some((s) => s.code === l.code)) shown.push(l);
  }
  const choices: Choice<string>[] = [
    ...shown.map((l) => ({ value: l.code, label: detailsLanguageLabel(l.code) })),
    { value: MORE, label: t(more ? 'settings.language.fewerLanguages' : 'settings.language.moreLanguages') },
  ];

  return (
    <>
      <ChoiceRow
        label={t('settings.language.details')}
        choices={choices}
        value={value}
        onChange={(v) => (v === MORE ? setMore((m) => !m) : choose(v))}
        note={t('settings.language.detailsNote')}
        hint={t(changed ? 'settings.language.detailsChanged' : 'settings.language.detailsChange')}
      />
      {more && (
        <ChoiceRow
          label={t('settings.language.allLanguages')}
          choices={DETAILS_LANGUAGES.map((l) => ({ value: l.code, label: detailsLanguageLabel(l.code) }))}
          value={value}
          onChange={choose}
        />
      )}
    </>
  );
}
