/**
 * Settings → the language film and show details come in from TMDB (GitHub
 * #18, #19; detailsLanguage.ts).
 *
 * English, Czech, the system's own language and the one chosen are on the row; the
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
  languageForSystem,
  saveDetailsLanguage,
} from '../metadata/detailsLanguage';
import { scanAfterThis } from '../library/pipeline';
import ChoiceRow, { type Choice } from './ChoiceRow';
import { userError } from './errors';
import { detailsLanguagesShown } from './languageChoices';
import { t, useAppLanguage } from '../i18n';
import { translateCore } from '../i18n/coreText';

const MORE = 'more';

/** `rescan` false: see AppLanguageRow; the first run's first scan fetches in the language chosen. */
export default function DetailsLanguageRow({
  onError,
  rescan = true,
}: {
  onError: (message: string) => void;
  rescan?: boolean;
}) {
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
      .then(() => (rescan ? scanAfterThis() : null))
      .then((outcome) => {
        if (outcome?.status === 'failed') onError(translateCore(outcome.error));
      })
      .catch((e) => onError(userError(e)));
  };

  const system = languageForSystem(typeof navigator === 'undefined' ? null : navigator.language);
  const shown = detailsLanguagesShown(system, value);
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
