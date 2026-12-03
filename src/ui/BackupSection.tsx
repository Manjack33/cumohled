/**
 * Settings → Advanced → Safety copies: the copies of the library Skrin keeps,
 * and the way back to one.
 *
 * The copies are made without being asked (once a week, and before an upgrade),
 * so this is where their existence is made visible at all. Restoring closes
 * Skrin; the copy is put in place as it starts again (backup.rs).
 */
import { useEffect, useState } from 'react';
import ConfirmButton from './ConfirmButton';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { formatBytes } from './format';
import { userError } from './errors';
import { useCapabilities } from '../capabilities';
import { listBackups, openBackupFolder, restoreBackup, type BackupCopy } from '../metadata/api';
import { formatDate } from '../i18n/format';
import { t, type MessageKey } from '../i18n';

const KIND: Record<BackupCopy['kind'], MessageKey> = {
  weekly: 'settings.backup.weekly',
  before_upgrade: 'settings.backup.beforeUpgrade',
  before_restore: 'settings.backup.beforeRestore',
};

const day = (secs: number) =>
  formatDate(new Date(secs * 1000), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export default function BackupSection() {
  const [copies, setCopies] = useState<BackupCopy[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const can = useCapabilities();

  useEffect(() => {
    let live = true;
    listBackups()
      .then((list) => live && setCopies(list))
      .catch((e: unknown) => live && setError(userError(e)));
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className="settings-section">
      <h2>{t('settings.advanced.backups')}</h2>
      <p className="settings-intro">
        {t('settings.backup.intro')}
      </p>
      {error && <p className="settings-warn">{error}</p>}
      {copies !== null && copies.length === 0 && (
        <p className="settings-hint">{t('settings.backup.none')}</p>
      )}
      {copies?.map((copy) => (
        <FocusGroup kind="row" className="settings-row backup-row" key={copy.name}>
          <span>
            {KIND[copy.kind] ? t(KIND[copy.kind]) : copy.kind} · {day(copy.made_at)} · {formatBytes(copy.bytes)}
          </span>
          <ConfirmButton
            className="btn-secondary"
            confirmLabel={t('settings.backup.confirm')}
            onConfirm={() => void restoreBackup(copy.name).catch((e) => setError(userError(e)))}
          >
            {t('settings.backup.restore')}
          </ConfirmButton>
        </FocusGroup>
      ))}
      {/* Nothing to show a folder in on a TV box (capability `opens_folders`). */}
      {can?.opens_folders && (
        <FocusGroup kind="row" className="settings-row">
          <FocusButton
            className="btn-secondary"
            onSelect={() => void openBackupFolder().catch((e) => setError(userError(e)))}
          >
            {t('settings.backup.open')}
          </FocusButton>
        </FocusGroup>
      )}
    </section>
  );
}
