/**
 * Settings → the language of the app itself (src/i18n). Automatic, or any
 * language there is a file for, each under its own name — built in, or put in
 * the data folder (languages.rs). The change shows at once. Where film and
 * show details follow the app's language, a scan fetches them again in the
 * background, as a change on their own row does.
 */
import { useState } from 'react';
import { availableLanguages, languageChoice, t, useAppLanguage } from '../i18n';
import { changeAppLanguage } from '../metadata/detailsLanguage';
import { scanAfterThis } from '../library/pipeline';
import ChoiceRow from './ChoiceRow';
import { userError } from './errors';

export default function AppLanguageRow({ onError }: { onError: (message: string) => void }) {
  useAppLanguage();
  // Kept here too: Automatic and the system's own language look the same
  // from outside, and the ring's mark has to move between them.
  const [value, setValue] = useState(languageChoice);

  const choose = (next: string) => {
    setValue(next);
    void changeAppLanguage(next)
      .then(async (detailsChanged) => {
        if (!detailsChanged) return;
        const outcome = await scanAfterThis();
        if (outcome.status === 'failed') onError(outcome.error);
      })
      .catch((e) => onError(userError(e)));
  };

  return (
    <ChoiceRow
      label={t('settings.language.appLanguage')}
      choices={[
        { value: 'auto', label: t('settings.language.automatic') },
        ...availableLanguages().map((l) => ({ value: l.code, label: l.name })),
      ]}
      value={value}
      onChange={choose}
      note={t('settings.language.appNote')}
    />
  );
}
