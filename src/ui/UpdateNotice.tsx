/**
 * "Skrin X is available" with the one-press update (Settings → Advanced).
 *
 * Pressing "Update to Skrin X" downloads the release's file for this kind of
 * copy, checks it against the release's checksum and hands it to the system's
 * own installer (updates.rs). Never on its own. A copy that cannot update
 * itself (the Windows ZIP, a tar.gz) keeps "Open the download page".
 */
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import FocusButton from './FocusButton';
import { useClaim } from './focusStore';
import { openLink } from './links';
import type { Release } from './updates';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

type Step =
  | { s: 'ready' }
  | { s: 'downloading'; done: number; total: number | null }
  | { s: 'closing' }
  | { s: 'installed' }
  | { s: 'opened' }
  | { s: 'permission' }
  | { s: 'failed'; message: string };

const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

export default function UpdateNotice({ update }: { update: Release }) {
  const [step, setStep] = useState<Step>({ s: 'ready' });
  // The pressed button goes as the steps change: the ring follows to the next
  // control instead of sitting on nothing (a remote would be stranded).
  useClaim('update-go', Boolean(update.install) && (step.s === 'ready' || step.s === 'permission'));
  useClaim('update-restart', step.s === 'installed');
  useClaim('update-page', step.s === 'failed');

  useEffect(() => {
    let live = true;
    const off = listen<{ done: number; total: number | null }>('update-progress', (e) => {
      if (live) setStep({ s: 'downloading', done: e.payload.done, total: e.payload.total });
    });
    return () => {
      live = false;
      void off.then((f) => f());
    };
  }, []);

  const start = () => {
    setStep({ s: 'downloading', done: 0, total: null });
    invoke<{ state: 'closing' | 'installed' | 'opened' | 'permission' }>('install_update')
      .then((r) => setStep({ s: r.state }))
      .catch((e: unknown) => setStep({ s: 'failed', message: String(e) }));
  };

  const page = (
    <FocusButton
      focusKey="update-page"
      className={update.install ? undefined : 'btn-primary'}
      onSelect={() => void openLink(update.url)}
    >
      {t('common.update.download')}
    </FocusButton>
  );

  let body: React.ReactNode;
  switch (step.s) {
    case 'ready':
    case 'permission':
      body = update.install ? (
        <>
          <FocusButton focusKey="update-go" className="btn-primary" onSelect={start}>
            {t('common.update.to', { version: update.version })}
          </FocusButton>
          {step.s === 'permission' && (
            <p className="settings-update-note">
              {t('common.update.permission')}
            </p>
          )}
        </>
      ) : (
        page
      );
      break;
    case 'downloading':
      body = (
        <span className="settings-update-note" role="status">
          {step.total
            ? t('common.update.percent', {
                percent: Math.floor((step.done / step.total) * 100),
                size: mb(step.total),
              })
            : step.done
              ? t('common.update.sofar', { size: mb(step.done) })
              : t('common.update.starting')}
        </span>
      );
      break;
    case 'closing':
      body = (
        <span className="settings-update-note" role="status">
          {t('common.update.closing')}
        </span>
      );
      break;
    case 'opened':
      body = (
        <span className="settings-update-note" role="status">
          {t('common.update.android')}
        </span>
      );
      break;
    case 'installed':
      body = (
        <>
          <span className="settings-update-note" role="status">
            {t('common.update.installed', { version: update.version })}
          </span>
          <FocusButton
            focusKey="update-restart"
            className="btn-primary"
            onSelect={() => void invoke('restart_after_update')}
          >
            {t('common.update.restart')}
          </FocusButton>
        </>
      );
      break;
    case 'failed':
      body = (
        <>
          <p className="settings-update-note" role="alert">
            {translateCore(step.message)}
          </p>
          {page}
        </>
      );
      break;
  }

  return (
    <div className="settings-update">
      <strong>{t('common.update.available', { version: update.version })}</strong>
      {body}
    </div>
  );
}
