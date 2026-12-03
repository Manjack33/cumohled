/**
 * Settings → Advanced → Picture steps given up: what the player gave up to
 * keep up on a graphics card that fell behind (player/stepDown.ts), and a
 * line that forgets it. A reset, not a choice of quality: Skrin still picks
 * every rendering option itself, and steps down again only if frames drop.
 *
 * Only where mpv draws the picture; Media3 has no steps.
 */
import { useCallback, useEffect, useState } from 'react';
import FocusButton from './FocusButton';
import { userError } from './errors';
import { useCapabilities } from '../capabilities';
import { STEPS, forgetStepDown, rememberedStepDowns, type StepState } from '../player/stepDown';
import { t, type MessageKey } from '../i18n';

/** The steps by id, as this page says them; the details panel keeps `label`. */
const STEP_WORDS: Record<string, MessageKey> = {
  enhancement: 'settings.steps.enhancement',
  peak: 'settings.steps.peak',
  chroma: 'settings.steps.chroma',
  downscaling: 'settings.steps.downscaling',
  gamut: 'settings.steps.gamut',
};

/** What is remembered, one line per graphics card; empty when nothing is. */
export function stepDownWords(memory: Record<string, StepState>): string[] {
  return Object.entries(memory).map(([device, s]) =>
    t('settings.steps.given', {
      device,
      steps: STEPS.slice(0, s.level)
        .map((step) => (STEP_WORDS[step.id] ? t(STEP_WORDS[step.id]) : step.label))
        .join('; '),
    })
  );
}

/** What the reset did, plainly. */
export function forgotWords(devices: number): string {
  return devices === 0 ? t('settings.steps.nothing') : t('settings.steps.forgot', { n: devices });
}

export default function StepDownSection() {
  const can = useCapabilities();
  const [memory, setMemory] = useState<Record<string, StepState> | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mpv = can?.engine === 'mpv';

  const read = useCallback(() => {
    rememberedStepDowns()
      .then(setMemory)
      .catch((e: unknown) => setError(userError(e)));
  }, []);
  useEffect(() => {
    if (mpv) read();
  }, [mpv, read]);
  if (!mpv) return null;

  const words = memory ? stepDownWords(memory) : [];
  return (
    <section className="settings-section">
      <h2>{t('settings.advanced.stepsDown')}</h2>
      <p className="settings-intro">
        {t('settings.steps.intro')}
      </p>
      {memory !== null && words.length === 0 && (
        <p className="settings-hint">{t('settings.steps.none')}</p>
      )}
      {words.map((line) => (
        <p key={line} className="settings-hint">
          {line}
        </p>
      ))}
      <FocusButton
        className="btn-secondary"
        onSelect={() =>
          void (async () => {
            setError(null);
            try {
              setNote(forgotWords(await forgetStepDown()));
              read();
            } catch (e) {
              setError(userError(e));
            }
          })()
        }
      >
        {t('settings.steps.forget')}
      </FocusButton>
      {note && <p className="settings-ok">{note}</p>}
      {error && <p className="settings-warn">{error}</p>}
    </section>
  );
}
