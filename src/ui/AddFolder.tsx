/**
 * Adding a folder that has been chosen: Movies or TV shows, and the merge
 * offer where it holds library folders already. The caller scans once it is
 * added (`useAddFolder` below does both for a page with an "Add folder" button).
 *
 * Shared by Library → Folders (the folder shown) and the desk layout's "Add a
 * folder" tile on the Library page (the folder the system's window gave),
 * so the two ask the same questions in the same words.
 */
import { useLayoutEffect, useState } from 'react';
import { chooseFolder } from '../library/folders';
import { runScanPipeline } from '../library/pipeline';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { focusTo } from './focus';
import MergeOffer from './MergeOffer';
import { userError } from './errors';
import { kindWord } from './format';
import {
  addLibraryRoot,
  mergeLibraryRoots,
  rootsToMerge,
  type LibraryKind,
  type LibraryRoot,
} from '../library/api';
import { lastPart } from '../library/videos';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

type Step =
  | { step: 'kind' }
  | { step: 'merge'; kind: LibraryKind; inside: LibraryRoot[] };

export default function AddFolder({
  path,
  onAdded,
  onCancel,
}: {
  path: string;
  /** Added (or merged into): the name it was added under. */
  onAdded: (name: string) => void;
  onCancel: () => void;
}) {
  const [at, setAt] = useState<Step>({ step: 'kind' });
  const [error, setError] = useState<string | null>(null);

  // The ring onto the first answer the moment a question appears, as it is
  // drawn: the controls are registered by then (focusStore.ts).
  const step = at.step;
  useLayoutEffect(() => {
    if (step === 'kind') focusTo('folders-kind:movies');
  }, [step]);

  const add = async (kind: LibraryKind) => {
    setError(null);
    try {
      const inside = await rootsToMerge(path, kind);
      if (inside.length > 0) {
        setAt({ step: 'merge', kind, inside });
        return;
      }
      await addLibraryRoot(path, kind);
      onAdded(lastPart(path));
    } catch (e) {
      setError(userError(e));
    }
  };

  const merge = async (kind: LibraryKind) => {
    setError(null);
    try {
      await mergeLibraryRoots(path, kind);
      onAdded(lastPart(path));
    } catch (e) {
      setError(userError(e));
    }
  };

  return (
    <>
      {at.step === 'kind' && (
        <div className="folders-add" role="group" aria-label={t('lists.add.as')}>
          <p>{t('lists.add.asText', { path })}</p>
          <FocusGroup kind="row" className="settings-row">
            {(['movies', 'tv'] as const).map((kind) => (
              <FocusButton
                key={kind}
                focusKey={`folders-kind:${kind}`}
                className="btn-secondary"
                onSelect={() => void add(kind)}
              >
                {kindWord(kind)}
              </FocusButton>
            ))}
            <FocusButton className="btn-secondary" onSelect={onCancel}>
              {t('common.cancel')}
            </FocusButton>
          </FocusGroup>
          <p className="muted">
            {t('lists.add.note')}
          </p>
        </div>
      )}

      {at.step === 'merge' && (
        <MergeOffer
          offer={{ path, kind: at.kind, inside: at.inside }}
          onMerge={() => void merge(at.kind)}
          onCancel={onCancel}
        />
      )}

      {error && <p className="leave-error">{error}</p>}
    </>
  );
}

/**
 * The "Add folder" button of a page: the system's folder window first, then
 * `AddFolder` asks Movies or TV shows, and once added the library is scanned.
 * Shared by the Movies / TV shows pages and the universes.
 */
export function useAddFolder(onLibraryChanged?: () => void) {
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pick = () => {
    setNote(null);
    setError(null);
    chooseFolder('the library') // i18n-ignore: what is chosen, not words shown
      .then((path) => path && setPicked(path))
      .catch((e: unknown) => setError(userError(e)));
  };
  const added = (name: string) => {
    setPicked(null);
    setNote(t('lists.videos.added', { name }));
    onLibraryChanged?.();
    void runScanPipeline()
      .then((outcome) => {
        if (outcome.status === 'failed') setError(translateCore(outcome.error));
        else if (outcome.status === 'skipped') setNote(t('lists.videos.addedBusy', { name }));
        else setNote(t('lists.videos.addedDone', { name }));
      })
      .catch((e: unknown) => setError(userError(e)))
      .finally(() => onLibraryChanged?.());
  };
  return { picked, note, error, pick, added, cancel: () => setPicked(null) };
}
