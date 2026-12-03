/**
 * Settings → Playback → Opening videos: offering Skrin to Windows as a video
 * player (default_player.rs), and taking the offer back. On Linux, the
 * unpacked folder's way to the app menu and "Open with" (app_menu.rs).
 *
 * Windows does not let a program make itself the default; the offer puts
 * Skrin in each video type's "Open with" and in Default apps, and opens
 * Skrin's page there for the choice. Only where the system has that
 * (`offers_player`).
 */
import { useEffect, useState } from 'react';
import ConfirmButton from './ConfirmButton';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { userError } from './errors';
import { offerAsPlayer, openDefaultApps, playerOffer, removeAsPlayer } from './api';
import { t } from '../i18n';

export default function VideoPlayerSection({ linux }: { linux: boolean }) {
  const [offered, setOffered] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    playerOffer()
      .then((answer) => live && setOffered(answer.offered))
      .catch((e: unknown) => live && setError(userError(e)));
    return () => {
      live = false;
    };
  }, []);

  const run = (action: () => Promise<void>) => {
    setError(null);
    action()
      .then(playerOffer)
      .then((answer) => setOffered(answer.offered))
      .catch((e: unknown) => setError(userError(e)));
  };

  return (
    <section className="settings-section">
      <h2>{t('settings.playback.openingVideos')}</h2>
      <p className="settings-intro">
        {t(linux ? 'settings.player.introLinux' : 'settings.player.introWindows')}
      </p>
      {offered === null && !error ? null : linux ? (
        <>
          <FocusGroup kind="row" className="settings-row">
            {offered ? (
              <ConfirmButton
                className="btn-secondary"
                confirmLabel={t('settings.player.takeOutYes')}
                onConfirm={() => run(removeAsPlayer)}
              >
                {t('settings.player.takeOut')}
              </ConfirmButton>
            ) : (
              <FocusButton
                className="btn-secondary"
                onSelect={() => run(offerAsPlayer)}
              >
                {t('settings.player.addMenu')}
              </FocusButton>
            )}
          </FocusGroup>
          <p className="settings-hint">
            {t(offered ? 'settings.player.inMenu' : 'settings.player.putsMenu')}
          </p>
        </>
      ) : offered ? (
        <>
          <FocusGroup kind="row" className="settings-row">
            <FocusButton
              className="btn-secondary"
              onSelect={() => run(openDefaultApps)}
            >
              {t('settings.player.choose')}
            </FocusButton>
            <ConfirmButton
              className="btn-secondary"
              confirmLabel={t('settings.player.removeYes')}
              onConfirm={() => run(removeAsPlayer)}
            >
              {t('common.remove')}
            </ConfirmButton>
          </FocusGroup>
          <p className="settings-hint">
            {t('settings.player.inDefaults')}
          </p>
        </>
      ) : (
        <>
          <FocusGroup kind="row" className="settings-row">
            <FocusButton
              className="btn-secondary"
              onSelect={() => run(offerAsPlayer)}
            >
              {t('settings.player.offer')}
            </FocusButton>
          </FocusGroup>
          <p className="settings-hint">
            {t('settings.player.offerHint')}
          </p>
        </>
      )}
      {error && <p className="settings-error">{error}</p>}
    </section>
  );
}
