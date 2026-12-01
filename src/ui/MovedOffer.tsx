/**
 * "It moved…": a library folder that is not found, told where it went
 * (GitHub #14, review 2026-11 finding 5).
 *
 * A drive back under another letter, or a disk mounted under a new name, left
 * the old folder unreachable for good, and adding the new place gave every
 * file a second, empty row (`following::move_root`). Two ways in: the folder's
 * own `It moved…` in Settings, and adding a folder where a missing one's files
 * are (`adding`), which asks before it adds. Inline, as MergeOffer, so the
 * remote stays in the page's focus tree; the ring starts on the button that
 * does it, or on the way out when nothing is there.
 */
import { useLayoutEffect } from 'react';
import { focusTo } from './focus';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import type { LibraryRoot } from '../library/api';
import { t, tParts } from '../i18n';

export interface MovedOfferState {
  root: LibraryRoot;
  /** The new place. */
  path: string;
  found: number;
  total: number;
  /** Picked as a folder to add: "Move it, or add as new?" */
  adding?: boolean;
}

interface Props {
  offer: MovedOfferState;
  onMove: () => void;
  onAddAsNew: () => void;
  onCancel: () => void;
}

export const MOVED_YES = 'moved-offer-yes';
export const MOVED_NO = 'moved-offer-no';

export default function MovedOffer({ offer, onMove, onAddAsNew, onCancel }: Props) {
  const none = offer.found === 0;
  useLayoutEffect(() => {
    focusTo(none ? MOVED_NO : MOVED_YES);
  }, [none]);
  const found = none
    ? t('detail.movedFolder.none', { n: offer.total })
    : t('detail.movedFolder.found', { found: offer.found, n: offer.total });
  return (
    <div className="settings-update moved-offer" role="group" aria-label={t('detail.movedFolder.label')}>
      {offer.adding ? (
        <p>
          {tParts('detail.movedFolder.looksLike', {
            path: <strong>{offer.root.path}</strong>,
            found,
          })}
        </p>
      ) : (
        <p>
          {tParts('detail.movedFolder.isNow', {
            from: <strong>{offer.root.path}</strong>,
            to: <strong>{offer.path}</strong>,
            found,
          })}
        </p>
      )}
      {!none && (
        <p className="muted">{t('detail.movedFolder.same')}</p>
      )}
      <FocusGroup kind="row" className="settings-row">
        {!none && (
          <FocusButton focusKey={MOVED_YES} className="btn-primary" onSelect={onMove}>
            {t(offer.adding ? 'detail.movedFolder.moveIt' : 'detail.movedFolder.move')}
          </FocusButton>
        )}
        {offer.adding ? (
          <FocusButton focusKey={MOVED_NO} className="btn-secondary" onSelect={onAddAsNew}>
            {t('detail.movedFolder.addNew')}
          </FocusButton>
        ) : (
          <FocusButton focusKey={MOVED_NO} className="btn-secondary" onSelect={onCancel}>
            {t('common.cancel')}
          </FocusButton>
        )}
      </FocusGroup>
    </div>
  );
}
