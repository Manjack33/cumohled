/**
 * The first page of the first run: the languages. Of the app, of the sound
 * and the subtitles a film starts with, and of film and show details, each
 * the same row Settings has, so what is chosen here is what Settings shows.
 * Asked before the questions about the library so that those are asked in
 * the language chosen.
 */
import { useState } from 'react';
import AppLanguageRow from './AppLanguageRow';
import DetailsLanguageRow from './DetailsLanguageRow';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import { AudioLanguageRow, SubtitlesRow } from './LanguageSection';
import { t } from '../i18n';

/** The questions, as one group: where the first page lands. */
export const FIRST_RUN_LANGUAGES_KEY = 'first-run-languages';

export default function FirstRunLanguages({ onNext }: { onNext: () => void }) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: FIRST_RUN_LANGUAGES_KEY });
  const [error, setError] = useState<string | null>(null);

  const steps = [
    { question: t('firstRun.lang.appLanguage'), row: <AppLanguageRow onError={setError} rescan={false} /> },
    { question: t('firstRun.lang.audio'), row: <AudioLanguageRow onError={setError} /> },
    { question: t('firstRun.lang.subs'), row: <SubtitlesRow onError={setError} /> },
    { question: t('firstRun.lang.details'), row: <DetailsLanguageRow onError={setError} rescan={false} /> },
  ];

  return (
    <>
      <h1>{t('firstRun.welcome')}</h1>
      {error && (
        <div className="settings-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      <FocusProvider value={focusKey}>
        <div ref={ref}>
          {steps.map((step, i) => (
            <section className="first-run-step" key={i}>
              <h2>
                <span className="first-run-num">{i + 1}</span> {step.question}
              </h2>
              {step.row}
            </section>
          ))}
          <section className="first-run-step">
            <FocusGroup kind="row" className="settings-row">
              <FocusButton className="btn-primary" onSelect={onNext}>
                {t('firstRun.next')}
              </FocusButton>
            </FocusGroup>
          </section>
        </div>
      </FocusProvider>
    </>
  );
}
