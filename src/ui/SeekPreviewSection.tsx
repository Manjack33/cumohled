/**
 * Settings → Advanced → Seek previews: the pictures above the seek bar
 * (player/seekPreview.ts), how much space they take, and a button that
 * deletes them. They are kept until their file leaves the library; deleting
 * them is safe, they are made again while watching.
 *
 * Drawn where pictures are made (`capabilities.seek_previews`): a computer,
 * and Android since round 11. On Android they are kept within a cap (a tenth
 * of the device's room, said here), and the whole-library job is not offered:
 * it would only fill the cap and push out the films watched (PLAN.md).
 */
import { useCallback, useEffect, useState } from 'react';
import ChoiceRow from './ChoiceRow';
import FocusButton from './FocusButton';
import { userError } from './errors';
import { formatBytes } from './format';
import { useCapabilities } from '../capabilities';
import { hasMpv } from '../player/engine';
import {
  deleteSeekPreviews,
  previewJobStatus,
  seekPreviewUsage,
  setPreviewJob,
  type PreviewJobStatus,
  type SeekPreviewUsage,
} from '../player/seekPreview';
import { t } from '../i18n';

/** How often the job's progress is read while it is on. */
const JOB_POLL_MS = 3000;

/** The line under the switch: where the job is, in words. */
export function jobLine(job: PreviewJobStatus, bytes: number | null): string {
  const files = t('settings.previews.of', { done: job.done, n: job.total });
  const of = bytes === null ? files : t('settings.previews.used', { of: files, size: formatBytes(bytes) });
  switch (job.state) {
    case 'running':
      return t('settings.previews.running', { of });
    case 'waiting':
      return t('settings.previews.waiting', { of });
    case 'finished':
      return job.unreachable > 0
        ? `${t('settings.previews.done', { of })} ${t('settings.previews.unreachable', { n: job.unreachable })}`
        : t('settings.previews.all', { of });
    case 'idle':
      return t('settings.previews.soon', { of });
    default:
      return job.done > 0 ? t('settings.previews.stopped', { of }) : '';
  }
}

export default function SeekPreviewSection() {
  const can = useCapabilities();
  const [usage, setUsage] = useState<SeekPreviewUsage | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<PreviewJobStatus | null>(null);
  const here = !!can?.seek_previews;
  // The whole-library job: computers (preview_job.rs).
  const jobHere = here && hasMpv();

  const read = useCallback(() => {
    seekPreviewUsage()
      .then(setUsage)
      .catch((e: unknown) => setError(userError(e)));
  }, []);
  useEffect(() => {
    if (here) read();
  }, [here, read]);
  // While the job is on: its progress, and the space, kept up to date.
  const on = job?.enabled ?? false;
  useEffect(() => {
    if (!jobHere) return;
    let cancelled = false;
    const look = () =>
      previewJobStatus()
        .then((s) => !cancelled && setJob(s))
        .catch(() => undefined);
    void look();
    if (!on) return () => void (cancelled = true);
    const timer = window.setInterval(() => {
      void look();
      read();
    }, JOB_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [jobHere, on, read]);
  if (!here) return null;

  return (
    <section className="settings-section">
      <h2>{t('settings.previews.heading')}</h2>
      <p className="settings-intro">
        {usage?.limit != null
          ? t('settings.previews.introLimit', {
              limit: formatBytes(usage.limit),
              n: usage.files,
              size: formatBytes(usage.bytes),
            })
          : usage
            ? t('settings.previews.introCount', { n: usage.files, size: formatBytes(usage.bytes) })
            : t('settings.previews.intro')}
      </p>
      {jobHere && <ChoiceRow
        label={t('settings.previews.whole')}
        choices={[
          { value: 'off', label: t('settings.value.off') },
          { value: 'on', label: t('settings.value.on') },
        ]}
        value={on ? 'on' : 'off'}
        onChange={(v) => {
          setError(null);
          setPreviewJob(v === 'on')
            .then(setJob)
            .catch((e: unknown) => setError(userError(e)));
        }}
        note={t('settings.previews.wholeNote')}
      >
        {job && jobLine(job, usage?.bytes ?? null) && (
          <p className="settings-ok" role="status">
            {jobLine(job, usage?.bytes ?? null)}
          </p>
        )}
      </ChoiceRow>}
      <FocusButton
        className="btn-secondary"
        onSelect={() =>
          void (async () => {
            setError(null);
            try {
              const removed = await deleteSeekPreviews();
              const deleted = t('settings.previews.deleted', { n: removed });
              setNote(on ? `${deleted} ${t('settings.previews.deletedOff')}` : deleted);
              read();
              void previewJobStatus().then(setJob).catch(() => undefined);
            } catch (e) {
              setError(userError(e));
            }
          })()
        }
      >
        {t('settings.previews.delete')}
      </FocusButton>
      {note && <p className="settings-ok">{note}</p>}
      {error && <p className="settings-warn">{error}</p>}
    </section>
  );
}
