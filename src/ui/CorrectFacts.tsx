/**
 * Settings → Your equipment → "Correct a fact" (Expert drawer,
 * notes/EXPERT-DRAWER.md): the few facts a device can report wrong, each
 * Auto (what the device says) first, kept for that device alone
 * (corrections.ts). A fact, never a taste: the choices are what a receiver
 * or a screen *is*, and both values are said wherever a correction is set.
 *
 * Remote, keyboard and mouse alike: every control is a FocusButton row; a
 * number is a step list (− / value / +), never a text box.
 */
import ChoiceRow from './ChoiceRow';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { BITSTREAM_CODECS } from '../player/audioOutput';
import {
  bothValues,
  formatBothValues,
  nextPeak,
  formatFact,
  pcmFact,
  peakFact,
  PCM_STEPS,
  setFact,
  type Corrections,
} from '../player/corrections';
import type { AudioDevice, Display } from '../player/equipment';
import { t } from '../i18n';

type Change = (next: Corrections) => void;

function probeWords(device: AudioDevice, codec: string): string {
  const result = device.bitstream.find((b) => b.codec === codec)?.result;
  return t(
    result === 'yes' ? 'detail.facts.takes' : result === 'no' ? 'detail.facts.not' : 'detail.facts.unknown'
  );
}

/** A sound device: the PCM channels it takes, and each format untouched. */
export function SoundCorrections({
  device,
  corrections,
  onChange,
}: {
  device: AudioDevice;
  corrections: Corrections;
  onChange: Change;
}) {
  const pcm = pcmFact(corrections, device);
  const formats = BITSTREAM_CODECS.filter((codec) => device.bitstream.some((b) => b.codec === codec));
  return (
    <div className="correct-facts">
      <ChoiceRow
        label={t('detail.facts.pcm')}
        choices={[
          {
            value: 'auto',
            label: t('detail.facts.auto', {
              value: pcm.device === null ? t('detail.facts.notReported') : pcm.device,
            }),
          },
          ...PCM_STEPS.map((n) => ({ value: String(n), label: String(n) })),
        ]}
        value={pcm.corrected === null ? 'auto' : String(pcm.corrected)}
        onChange={(v) =>
          onChange(setFact(corrections, device.id, 'pcm_channels', v === 'auto' ? null : Number(v)))
        }
        note={
          bothValues(pcm, t('detail.facts.theDevice'), (n) => t('detail.facts.channels', { n })) ??
            t('detail.facts.deviceReports')
        }
        hint={t('detail.facts.pcmHint')}
      />
      {formats.map((codec) => {
        const f = formatFact(corrections, device, codec);
        const label = device.bitstream.find((b) => b.codec === codec)?.label ?? codec;
        return (
          <ChoiceRow
            key={codec}
            label={t('detail.facts.untouched', { format: label })}
            choices={[
              { value: 'auto', label: t('detail.facts.auto', { value: probeWords(device, codec) }) },
              { value: 'on', label: t('common.on') },
              { value: 'off', label: t('common.off') },
            ]}
            value={f.corrected ?? 'auto'}
            onChange={(v) =>
              onChange(
                setFact(corrections, device.id, `formats.${codec}`, v === 'auto' ? null : v)
              )
            }
            note={formatBothValues(f, t('detail.facts.theDevice')) ?? undefined}
          />
        );
      })}
      <p className="choice-hint">
        {t('detail.facts.onlyForce')}
      </p>
    </div>
  );
}

/** A screen: its peak brightness, said only (owner, 2026-11-22). */
export function ScreenCorrections({
  display,
  corrections,
  onChange,
}: {
  display: Display;
  corrections: Corrections;
  onChange: Change;
}) {
  const peak = peakFact(corrections, display);
  const set = (v: number | null) => onChange(setFact(corrections, display.id, 'peak_nits', v));
  return (
    <div className="correct-facts">
      <div className="choice-row">
        <div className="choice-label">{t('detail.facts.peak')}</div>
        <FocusGroup kind="row" className="choice-options">
          <FocusButton
            className={`choice ${peak.corrected === null ? 'chosen' : ''}`}
            onSelect={() => set(null)}
          >
            {peak.corrected === null && <span className="choice-tick">✓</span>}
            {t('detail.facts.auto', {
              value:
                peak.device === null
                  ? t('detail.facts.notReported')
                  : t('detail.facts.nitsAuto', { n: peak.device }),
            })}
          </FocusButton>
          <FocusButton
            className="choice"
            label={t('detail.facts.lower')}
            onSelect={() => set(nextPeak(peak.used, false))}
          >
            −
          </FocusButton>
          <span className="choice-value">{peak.corrected === null ? '—' : `${peak.corrected} nits`}</span>
          <FocusButton
            className="choice"
            label={t('detail.facts.higher')}
            onSelect={() => set(nextPeak(peak.used, true))}
          >
            +
          </FocusButton>
        </FocusGroup>
        <p className="choice-note">
          {bothValues(peak, t('detail.facts.theScreen'), (n) => t('detail.facts.nitsAuto', { n })) ??
            t('detail.facts.screenReports')}
        </p>
        <p className="choice-hint">
          {t('detail.facts.peakHint')}
        </p>
      </div>
    </div>
  );
}
