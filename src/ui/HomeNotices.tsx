/**
 * The notices between the hero and the rails.
 *
 * Two things Home used to keep quiet about:
 *
 *  - **Videos Skrin could not identify.** They were absent from Home and
 *    listed only halfway down Settings, so a library with twenty refusals
 *    looked like a library missing twenty films. Refusing to guess is only
 *    fair if the refusals are in plain sight.
 *  - **Equipment that could do better** than the current settings let it —
 *    see `qualityNotice.ts`.
 *
 * And one that should never appear: TMDB refusing the key Skrin came with
 * (builtinKey.ts), which leaves new movies to Wikidata — no posters — until an
 * update or a key of the user's own.
 *
 * Quiet on purpose: one line each, in the flow of the page, reached with one
 * press of Down from the hero — never a dialog in front of what you came for.
 */
import { useEffect, useState } from 'react';
import { useCapabilities } from '../capabilities';
import { listWorthALook } from '../library/worthALook';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import FocusButton from './FocusButton';
import { FfmpegInstallButton, FfmpegInstallStatus } from './FfmpegInstall';
import { ffmpegInstallWords } from './ffmpegInstallState';
import type { Upgrade } from './qualityNotice';
import type { ScanTrouble } from './scanTrouble';
import { t } from '../i18n';

/** The startup scan notice's OK, so OK by remote can tell it was pressed there. */
export const SCAN_OK_KEY = 'notice-scan-ok';
export const SCAN_IGNORE_KEY = 'notice-scan-ignore';
export const SCAN_REMOVE_KEY = 'notice-scan-remove';

interface Props {
  /** The startup scan's problems, in words (scanTrouble.ts); null when none. */
  scanTrouble: ScanTrouble | null;
  onDismissScanTrouble: () => void;
  /** The scan's emptied-folder line (GitHub #33): not again for those folders. */
  onIgnoreEmptied: () => void;
  /** …or the videos the library held there taken out. */
  onRemoveEmptied: () => void;
  reviewCount: number;
  onReview: () => void;
  keyRejected: boolean;
  onAddKey: () => void;
  upgrades: Upgrade[];
  /** Add each device to its "only these" list. */
  onApply: () => void;
  /** Open Settings → Picture & sound, for questions never answered. */
  onChoose: () => void;
  onDismiss: () => void;
  ffmpegMissing: boolean;
  /** Settings' ffmpeg section, where it cannot be installed from Home. */
  onFfmpeg: () => void;
  onDismissFfmpeg: () => void;
}

/**
 * What the review notice says. Worth a look counts in the number but is not
 * unidentified: those files are matched and on Home, only a second look is
 * asked for. Say each for what it is.
 */
export function reviewNoticeWords(total: number, worth: number): { head: string; tail: string } {
  const w = Math.min(Math.max(worth, 0), total);
  const unidentified = total - w;
  if (unidentified === 0) {
    return {
      head: t('home.notice.secondLook', { n: w }),
      tail: t('home.notice.secondLookTail'),
    };
  }
  const more = w === 0 ? '' : ` ${t('home.notice.otherMatches', { n: w })}`;
  return {
    head: t('home.notice.unidentified', { n: unidentified }),
    tail: ` ${t('home.notice.notOnHome', { n: unidentified })}${more} ${t('home.notice.picking')}`,
  };
}

export default function HomeNotices({
  scanTrouble,
  onDismissScanTrouble,
  onIgnoreEmptied,
  onRemoveEmptied,
  reviewCount,
  onReview,
  keyRejected,
  onAddKey,
  upgrades,
  onApply,
  onChoose,
  onDismiss,
  ffmpegMissing,
  onFfmpeg,
  onDismissFfmpeg,
}: Props) {
  // How many of the count are Worth a look: matched, and on Home.
  const [worth, setWorth] = useState(0);
  useEffect(() => {
    let live = true;
    if (reviewCount === 0) return;
    listWorthALook()
      .then((l) => live && setWorth(l.length))
      .catch(() => live && setWorth(0));
    return () => {
      live = false;
    };
  }, [reviewCount]);
  const words = reviewNoticeWords(reviewCount, reviewCount === 0 ? 0 : worth);
  const empty =
    !scanTrouble && reviewCount === 0 && upgrades.length === 0 && !keyRejected && !ffmpegMissing;
  // Not a place to move to while empty — see ContinueRail.tsx.
  // Windows installs ffmpeg from the notice itself (FfmpegInstall.tsx).
  const installs = Boolean(useCapabilities()?.installs_ffmpeg);
  // On Skrin's engine a column of rows, one per notice: Left and Right
  // inside a notice, Up and Down between them (NAV-MAP), Down from the hero
  // the top one and Up from the rails the bottom one, as they stand.
  const { ref, focusKey } = useNavGroup<HTMLElement>(
    { kind: 'column', disabled: empty },
    { focusable: !empty }
  );
  // Empty, still its element, unseen: the focus area measures it once, at
  // mount ("Component added without a node reference" otherwise). Same shape
  // as below, so React keeps the one element when there is something to show.
  if (empty) {
    return (
      <FocusProvider value={focusKey}>
        <section className="home-notices" ref={ref} style={{ display: 'none' }} />
      </FocusProvider>
    );
  }
  // Only additions to an "only these" list can be done here in a press; a
  // question never answered is answered where all three answers are.
  const onlyAdds = upgrades.every((u) => u.action === 'add');

  return (
    <FocusProvider value={focusKey}>
      <section className="home-notices" ref={ref}>
        {/* The startup scan's line, here on Home rather than above the page,
            so a remote can put it away: OK, as the other notices are left
            (owner, 2026-10-11). Amber, like the line it replaces elsewhere. */}
        {scanTrouble && (
          <FocusGroup kind="row" className="home-notice home-notice-scan">
            <span className="home-notice-icon" aria-hidden="true">
              !
            </span>
            <div className="home-notice-text">
              {scanTrouble.text}
              {scanTrouble.note && <span className="muted">. {scanTrouble.note}</span>}
            </div>
            {/* A folder emptied where it held videos (GitHub #33): emptied on
                purpose, it can be left unsaid, or its videos taken out. */}
            {scanTrouble.emptied && (
              <>
                <FocusButton
                  focusKey={SCAN_REMOVE_KEY}
                  className="btn-secondary"
                  onSelect={onRemoveEmptied}
                >
                  {t('home.notice.removeEmptied')}
                </FocusButton>
                <FocusButton
                  focusKey={SCAN_IGNORE_KEY}
                  className="btn-secondary"
                  onSelect={onIgnoreEmptied}
                >
                  {t('home.notice.dontShow')}
                </FocusButton>
              </>
            )}
            <FocusButton
              focusKey={SCAN_OK_KEY}
              className="btn-secondary"
              onSelect={onDismissScanTrouble}
            >
              {t('common.ok')}
            </FocusButton>
          </FocusGroup>
        )}

        {keyRejected && (
          <FocusGroup kind="row" className="home-notice">
            <span className="home-notice-icon" aria-hidden="true">
              !
            </span>
            <div className="home-notice-text">
              <strong>{t('home.notice.keyRefused')}</strong>
              <span className="muted"> {t('home.notice.keyRefusedMore')}</span>
            </div>
            <FocusButton
              focusKey="notice-tmdb-key"
              className="btn-primary"
              onSelect={onAddKey}
            >
              {t('home.notice.addKey')}
            </FocusButton>
          </FocusGroup>
        )}

        {reviewCount > 0 && (
          <FocusGroup kind="row" className="home-notice">
            <span className="home-notice-icon" aria-hidden="true">
              ?
            </span>
            <div className="home-notice-text">
              <strong>{words.head}</strong>
              <span className="muted">{words.tail}</span>
            </div>
            {/* Stable keys on these, so Back from the review queue lands on
                Review again — docs/GOTCHAS.md, "Back can only return to a
                control with a stable key". */}
            <FocusButton
              focusKey="notice-review"
              className="btn-primary"
              onSelect={onReview}
            >
              {t('home.notice.review')}
            </FocusButton>
          </FocusGroup>
        )}

        {upgrades.length > 0 && (
          <FocusGroup kind="row" className="home-notice">
            <span className="home-notice-icon" aria-hidden="true">
              ★
            </span>
            <div className="home-notice-text">
              <strong>
                {t(onlyAdds ? 'home.notice.upgradeAdds' : 'home.notice.upgradeChoose')}
              </strong>
              <ul>
                {upgrades.map((u) => (
                  <li key={u.id}>{u.text}</li>
                ))}
              </ul>
              <span className="muted">
                {t(onlyAdds ? 'home.notice.upgradeAddsHint' : 'home.notice.upgradeChooseHint')}
              </span>
            </div>
            <div className="home-notice-actions">
              <FocusButton
                focusKey="notice-apply"
                className="btn-primary"
                onSelect={onlyAdds ? onApply : onChoose}
              >
                {t(onlyAdds ? 'home.notice.useIt' : 'home.notice.choose')}
              </FocusButton>
              <FocusButton
                focusKey="notice-dismiss"
                className="btn-secondary"
                onSelect={onDismiss}
              >
                {t('common.notNow')}
              </FocusButton>
            </div>
          </FocusGroup>
        )}

        {ffmpegMissing && (
          <FocusGroup kind="row" className="home-notice">
            <span className="home-notice-icon" aria-hidden="true">
              +
            </span>
            <div className="home-notice-text">
              <strong>{t('home.notice.ffmpegNeeded')}</strong>
              <span className="muted">
                {' '}
                {t('home.notice.ffmpegWithout')}{' '}
                {installs
                  ? t('home.notice.ffmpegFree', { install: ffmpegInstallWords() })
                  : t('home.notice.ffmpegYourself')}
              </span>
              {installs && <FfmpegInstallStatus />}
            </div>
            <div className="home-notice-actions">
              {installs ? (
                <FfmpegInstallButton focusKey="notice-ffmpeg" />
              ) : (
                <FocusButton
                  focusKey="notice-ffmpeg"
                  className="btn-primary"
                  onSelect={onFfmpeg}
                >
                  {t('home.notice.howToAdd')}
                </FocusButton>
              )}
              <FocusButton
                focusKey="notice-ffmpeg-dismiss"
                className="btn-secondary"
                onSelect={onDismissFfmpeg}
              >
                {t('common.notNow')}
              </FocusButton>
            </div>
          </FocusGroup>
        )}
      </section>
    </FocusProvider>
  );
}
