/**
 * Cutting a series tile into seasons (a run of neighbours becomes a tile, as do
 * those before and after it), and merging a series' tiles back into one.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { navFocus } from './focusStore';
import { describeFailure } from '../metadata/reach';
import { pickSeason, seasonsOfSeries, seasonsOfTile } from '../universes/addWorks';
import { changeDraft } from '../universes/draft';
import { mergeSeries, splitSeries } from '../universes/editOps';
import type { UniverseItem } from '../universes/types';
import { t } from '../i18n';

const CLOSE_KEY = 'edit-split-close';
const seasonKey = (n: number) => `edit-split-season:${n}`;

interface Props {
  item: UniverseItem;
  name: string;
  onClose: () => void;
}

export function SplitDialog({ item, name, onClose }: Props) {
  const [seasons, setSeasons] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  // Read once, as the dialog opens.
  const tile = useRef(item);

  useEffect(() => {
    let live = true;
    seasonsOfTile(tile.current)
      .then((list) => live && setSeasons(list))
      .catch(async (e: unknown) => {
        const words = await describeFailure(e);
        if (live) setError(t('universes.edit.split.error', { error: words }));
      });
    return () => {
      live = false;
    };
  }, []);

  const several = seasons !== null && seasons.length > 1;
  const first = several ? seasons[0] : undefined;
  // Onto the seasons once they are drawn; Close holds the ring until then.
  useLayoutEffect(() => {
    if (first !== undefined) navFocus(seasonKey(first));
  }, [first]);

  const ready = several && chosen.length > 0 && chosen.length < seasons.length;
  return (
    <EditDialog title={t('universes.edit.split.title', { name })} current={CLOSE_KEY} onClose={onClose}>
      {error && <p className="detail-error">{error}</p>}
      {!error && seasons === null && <p className="muted">{t('universes.edit.split.reading')}</p>}
      {seasons !== null && !several && <p className="muted">{t('universes.edit.split.one')}</p>}
      {several && (
        <>
          <p className="muted">{t('universes.edit.split.help')}</p>
          <FocusGroup kind="panel" className="shortcuts-list edit-list">
            {seasons.map((n) => (
              <FocusButton
                key={n}
                focusKey={seasonKey(n)}
                className={`edit-row ${chosen.includes(n) ? 'chosen' : ''}`}
                onSelect={() => setChosen((c) => pickSeason(seasons, c, n))}
              >
                <span className="edit-check" aria-hidden="true">
                  {chosen.includes(n) ? '✓' : ''}
                </span>
                <span>{t('universes.item.season', { n })}</span>
              </FocusButton>
            ))}
          </FocusGroup>
          {chosen.length === seasons.length && <p className="muted">{t('universes.edit.split.all')}</p>}
        </>
      )}
      <FocusGroup kind="row" className="edit-dialog-foot">
        {several && (
          <FocusButton
            className="btn-primary"
            disabled={!ready}
            onSelect={() => {
              changeDraft((d) => splitSeries(d, item.id, seasons, chosen));
              onClose();
            }}
          >
            {t('universes.edit.split.go')}
          </FocusButton>
        )}
        <FocusButton focusKey={CLOSE_KEY} className="btn-secondary" onSelect={onClose}>
          {t('common.close')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}

export function MergeDialog({ item, name, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  /** Closed while the seasons were being asked for: nothing is merged. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const merge = async () => {
    if (busy) return;
    setBusy(true);
    // Without a connection the tiles merge into a range, not knowing the whole.
    const seasons = await seasonsOfSeries(item.tmdb.id);
    if (!open.current) return;
    changeDraft((d) => mergeSeries(d, item.id, seasons));
    onClose();
  };

  return (
    <EditDialog title={t('universes.edit.merge.title', { name })} current={CLOSE_KEY} onClose={onClose}>
      <p className="muted">{t('universes.edit.merge.text')}</p>
      <FocusGroup kind="row" className="edit-dialog-foot" current={CLOSE_KEY}>
        <FocusButton className="btn-primary" onSelect={() => void merge()}>
          {t('universes.edit.merge.go')}
        </FocusButton>
        <FocusButton focusKey={CLOSE_KEY} className="btn-secondary" onSelect={onClose}>
          {t('common.close')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );
}
