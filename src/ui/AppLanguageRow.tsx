/**
 * Settings → the language of the app itself (src/i18n). Automatic, or any
 * language there is a file for, each under its own name — built in, or put in
 * the data folder (languages.rs). The change shows at once.
 */
import { useState } from 'react';
import { availableLanguages, languageChoice, setAppLanguage, t, useAppLanguage } from '../i18n';
import ChoiceRow from './ChoiceRow';
import { userError } from './errors';

export default function AppLanguageRow({ onError }: { onError: (message: string) => void }) {
  useAppLanguage();
  // Kept here too: Automatic and the system's own language look the same
  // from outside, and the ring's mark has to move between them.
  const [value, setValue] = useState(languageChoice);

  const choose = (next: string) => {
    setValue(next);
    void setAppLanguage(next).catch((e) => onError(userError(e)));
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
