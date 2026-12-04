/**
 * Settings → Library → Move to a new computer: the library's own memory as
 * one file, and taking such a file in (moving.rs).
 *
 * Needs a file picker; on a TV box with none the section is not shown.
 */
import { useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { userError } from './errors';
import { useCapabilities } from '../capabilities';
import { applyMovedMatches, exportMove, importMove, moveWords } from '../metadata/moving';
import { reloadUniverses } from '../universes/store';
import { t } from '../i18n';

const libraryFiles = () => [{ name: t('settings.move.fileType'), extensions: ['json'] }];

export default function MoveSection() {
  const can = useCapabilities();
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!can?.folder_picker) return null;

  const work = (task: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    task()
      .then((words) => words && setNote(words))
      .catch((e: unknown) => setError(userError(e)))
      .finally(() => setBusy(false));
  };

  const exportIt = () =>
    work(async () => {
      const day = new Date().toISOString().slice(0, 10);
      const path = await save({ defaultPath: `cumohled-library-${day}.json`, filters: libraryFiles() });
      if (typeof path !== 'string') return null;
      const rows = await exportMove(path);
      return t('settings.move.saved', { n: rows });
    });

  const importIt = () =>
    work(async () => {
      const path = await open({ multiple: false, directory: false, filters: libraryFiles() });
      if (typeof path !== 'string') return null;
      const report = await importMove(path);
      await reloadUniverses();
      // Matches made by hand whose files are already here, now; the rest
      // after the scans that find them.
      await applyMovedMatches().catch(() => 0);
      return moveWords(report);
    });

  return (
    <section className="settings-section">
      <h2>{t('settings.advanced.move')}</h2>
      <p className="settings-intro">
        {t('settings.move.intro')}
      </p>
      <p className="settings-hint">
        {t('settings.move.hint')}
      </p>
      <FocusGroup kind="row" className="settings-row">
        <FocusButton className="btn-secondary" disabled={busy} onSelect={exportIt}>
          {t('settings.move.save')}
        </FocusButton>
        <FocusButton className="btn-secondary" disabled={busy} onSelect={importIt}>
          {t('settings.move.load')}
        </FocusButton>
      </FocusGroup>
      {error && <p className="settings-warn">{error}</p>}
      {note && <p className="settings-ok">{note}</p>}
    </section>
  );
}
