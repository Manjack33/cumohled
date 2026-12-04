/**
 * Adding a folder that has been chosen: Movies or TV shows, and the merge
 * offer where it holds library folders already. The caller scans once it is
 * added (`useAddFolder` below does both for a page with an "Add folder"
 * button, and skips the question on a page that holds one kind only).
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
  listLibraryRoots,
  mergeLibraryRoots,
  rootsToMerge,
  type LibraryKind,
  type LibraryRoot,
} from '../library/api';
import { lastPart } from '../library/videos';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

/** The library folders of `kind` a chosen folder holds: merging them is on offer. */
export interface Merge {
  kind: LibraryKind;
  inside: LibraryRoot[];
}

type Step = { step: 'kind' } | ({ step: 'merge' } & Merge);

/** A folder's path as the library compares them (library.rs `comparable`). */
const comparable = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** Why a chosen folder was not added: a merge to be answered first, or the other kind it already is. */
type NotAdded = { merge: Merge } | { already: LibraryKind };

const ALREADY = {
  movies: 'lists.add.alreadyMovies',
  tv: 'lists.add.alreadyShows',
  videos: 'lists.add.alreadyVideos',
} as const satisfies Record<LibraryKind, string>;

/**
 * Adds `path` as `kind`; null once added. Adds nothing, and says why, where
 * merging is on offer or the library holds the folder as another kind (the
 * core would answer as if it had added it).
 */
export async function addAs(path: string, kind: LibraryKind): Promise<NotAdded | null> {
  const known = (await listLibraryRoots()).find((root) => comparable(root.path) === comparable(path));
  if (known && known.kind !== kind) return { already: known.kind };
  const inside = await rootsToMerge(path, kind);
  if (inside.length > 0) return { merge: { kind, inside } };
  await addLibraryRoot(path, kind);
  return null;
}

export default function AddFolder({
  path,
  merge: offered,
  onAdded,
  onCancel,
}: {
  path: string;
  /** The kind was known and the folder holds some of it: straight to the offer. */
  merge?: Merge;
  /** Added (or merged into): the name it was added under. */
  onAdded: (name: string) => void;
  onCancel: () => void;
}) {
  const [at, setAt] = useState<Step>(offered ? { step: 'merge', ...offered } : { step: 'kind' });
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
      const not = await addAs(path, kind);
      if (!not) onAdded(lastPart(path));
      else if ('merge' in not) setAt({ step: 'merge', ...not.merge });
      else setError(t(ALREADY[not.already]));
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
 * A page of one kind gives it as `kind`: the folder is added as that without a
 * question, and `AddFolder` is only needed for a merge offer.
 * Shared by the Movies / TV shows pages and the universes.
 */
export function useAddFolder(onLibraryChanged?: () => void, kind?: LibraryKind) {
  /** What `AddFolder` is drawn for, as its props. */
  const [asked, setAsked] = useState<{ path: string; merge?: Merge } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const added = (name: string) => {
    setAsked(null);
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
  const chosen = async (path: string) => {
    if (!kind) {
      setAsked({ path });
      return;
    }
    setAsked(null);
    const not = await addAs(path, kind);
    if (!not) added(lastPart(path));
    else if ('merge' in not) setAsked({ path, merge: not.merge });
    else setError(t(ALREADY[not.already]));
  };
  const pick = () => {
    setNote(null);
    setError(null);
    chooseFolder('the library') // i18n-ignore: what is chosen, not words shown
      .then((path) => (path ? chosen(path) : undefined))
      .catch((e: unknown) => setError(userError(e)));
  };
  return { asked, note, error, pick, added, cancel: () => setAsked(null) };
}
