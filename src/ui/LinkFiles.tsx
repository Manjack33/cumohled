/**
 * "Link files" on the page of a work the library does not hold: a real manual
 * match. The person picks library files (a film's file, or for a show the
 * folders of its episodes), and they are matched to this title exactly as in
 * Needs attention (`recordMatch`). Only the chosen files change. Files that
 * already belong to another title are taken only after a second, explicit step.
 *
 * A menu like Identify / Edit metadata: it opens on the search box, the ring
 * stays inside it, Back steps back or closes, and the ring returns to the
 * button that opened it (focusStore.ts).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import FocusButton from './FocusButton';
import FocusInput from './FocusInput';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusGroup } from './focusGroups';
import { navFocus } from './focusStore';
import { describeFailure } from '../metadata/reach';
import { recordMatch } from '../metadata/api';
import { open } from '@tauri-apps/plugin-dialog';
import { capabilitiesNow } from '../capabilities';
import { chooseFolder } from '../library/folders';
import { userError } from './errors';
import {
  addLibraryRoot,
  listLibraryRoots,
  listMediaFiles,
  rootsToMerge,
  scanLibrary,
  type MediaFile,
} from '../library/api';
import {
  folderChoices,
  isPicked,
  pickedIds,
  planLink,
  searchFiles,
  togglePick,
  type LinkPick,
} from '../universes/linking';
import '../library/fixmatch.css';
import { t } from '../i18n';

const SEARCH_KEY = 'link-files-search';
const LINK_KEY = 'link-files-link';
const CONFIRM_BACK_KEY = 'link-files-confirm-back';
const DISK_KEY = 'link-files-disk';
const rowKey = (key: string) => `link-files-row:${key}`;

/** A path as compared here: lower case, forward slashes, no trailing slash (as the scanner does). */
const comparable = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const isWithin = (inner: string, outer: string) => inner === outer || inner.startsWith(`${outer}/`);
const parentOf = (path: string) => path.replace(/[\\/][^\\/]*$/, '');

/** Past this many files the list is cut (the library's own queries use limits too). */
const READ_LIMIT = 100000;

interface Props {
  titleId: number;
  name: string;
  year: number | null;
  isSeries: boolean;
  onClose: () => void;
  /** The files were matched: the page reads the library again. */
  onLinked: () => void;
}

export default function LinkFiles({ titleId, name, year, isSeries, onClose, onLinked }: Props) {
  const [files, setFiles] = useState<MediaFile[] | null>(null);
  const [query, setQuery] = useState(name);
  const [picks, setPicks] = useState<LinkPick[]>([]);
  /** Set once the files to take from other titles are listed and wait for a yes. */
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Files chosen from the disk (not found by the name search): picked as they are. */
  const [disk, setDisk] = useState<number[]>([]);
  const { ref, focusKey } = useFocusGroup('menu', { current: SEARCH_KEY });

  useEffect(() => {
    let live = true;
    listMediaFiles(READ_LIMIT)
      .then((list) => live && setFiles(list))
      .catch(async (e: unknown) => {
        const words = await describeFailure(e);
        if (live) {
          setError(words);
          setFiles([]);
        }
      });
    return () => {
      live = false;
    };
  }, []);

  const offered = useMemo(
    () => searchFiles(files ?? [], query, isSeries ? 2000 : 200),
    [files, query, isSeries]
  );
  const folders = useMemo(() => (isSeries ? folderChoices(offered) : []), [isSeries, offered]);
  const ids = useMemo(
    () => [...new Set([...pickedIds(offered, picks), ...disk])],
    [offered, picks, disk]
  );
  const plan = useMemo(() => planLink(files ?? [], ids, titleId), [files, ids, titleId]);

  const back = useCallback(() => {
    if (confirming) setConfirming(false);
    else onClose();
  }, [confirming, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === 'Escape' || e.key === 'BrowserBack' || (e.key === 'Backspace' && !typing)) {
        e.preventDefault();
        e.stopPropagation();
        back();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [back]);

  useLayoutEffect(() => {
    navFocus(confirming ? CONFIRM_BACK_KEY : SEARCH_KEY);
  }, [confirming]);

  /**
   * "Choose on the disk": a file (a folder for a show) anywhere on the disk. A
   * path the library already holds is picked as it is. Otherwise its folder
   * joins the library's folders (as in Settings) unless one already holds it,
   * and a scan (no matching) reads the files in; only then is it picked.
   */
  const chooseOnDisk = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const chosen = isSeries
        ? await chooseFolder('TV')
        : await open({ multiple: false, directory: false, title: t('universes.link.diskTitle', { name }) });
      if (typeof chosen !== 'string') return;
      const inFiles = (list: MediaFile[]) => {
        const base = comparable(chosen);
        return list
          .filter((f) =>
            isSeries ? isWithin(comparable(f.path), base) : comparable(f.path) === base
          )
          .map((f) => f.id);
      };
      let list = files ?? [];
      let found = inFiles(list);
      if (found.length === 0) {
        const dir = isSeries ? chosen : parentOf(chosen);
        const kind = isSeries ? 'tv' : 'movies';
        const roots = await listLibraryRoots();
        if (!roots.some((r) => isWithin(comparable(dir), comparable(r.path)))) {
          if ((await rootsToMerge(dir, kind)).length > 0) {
            setError(t('universes.find.overlap'));
            return;
          }
          await addLibraryRoot(dir, kind);
        }
        await scanLibrary();
        list = await listMediaFiles(READ_LIMIT);
        setFiles(list);
        found = inFiles(list);
      }
      if (found.length === 0) setError(t('universes.link.diskNone'));
      else setDisk(found);
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };

  const doLink = async () => {
    // Nothing picked is nothing to do, and nothing is written.
    if (plan.ids.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await recordMatch(
        plan.ids,
        titleId,
        1,
        `manual: “${name}” via tmdb, linked from a universe` // i18n-ignore: stored
      );
      onLinked();
    } catch (e) {
      setError(await describeFailure(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  /** The first press: straight through when nothing is taken from another title. */
  const press = () => {
    if (plan.ids.length === 0) return;
    if (plan.taken.length > 0) setConfirming(true);
    else void doLink();
  };

  const toggle = (pick: LinkPick) => setPicks((p) => togglePick(p, pick));
  const mark = (on: boolean) => (on ? '✓ ' : '');
  const heading = `${name}${year ? ` (${year})` : ''}`;

  return (
    <FocusProvider value={focusKey}>
      <div className="leave-backdrop" onClick={onClose}>
        <div
          className="leave wrong-title"
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={t('universes.link.button')}
        >
          {error && <div className="fixmatch-error">{error}</div>}
          {confirming ? (
            <>
              <h2>{t('universes.link.takeHeading')}</h2>
              <ul>
                {plan.taken.map((taken) => (
                  <li key={taken.titleId}>
                    {t('universes.link.takeFrom', {
                      files: t('library.scan.files', { n: taken.files }),
                      name: taken.name || String(taken.titleId),
                    })}
                  </li>
                ))}
              </ul>
              <p className="muted">{t('universes.link.takeNote', { name: heading })}</p>
              <FocusGroup kind="row" className="settings-row wrong-title-foot">
                <FocusButton
                  focusKey={CONFIRM_BACK_KEY}
                  className="btn-secondary"
                  onSelect={() => setConfirming(false)}
                >
                  {t('common.cancel')}
                </FocusButton>
                <FocusButton className="btn-primary" disabled={busy} onSelect={() => void doLink()}>
                  {t('universes.link.takeYes')}
                </FocusButton>
              </FocusGroup>
            </>
          ) : (
            <>
              <h2>{t('universes.link.heading', { name: heading })}</h2>
              <p className="muted">{t(isSeries ? 'universes.link.helpShow' : 'universes.link.helpFilm')}</p>
              <FocusGroup kind="row" className="settings-row">
                <FocusInput
                  focusKey={SEARCH_KEY}
                  value={query}
                  onChange={setQuery}
                  placeholder={t('universes.link.search')}
                />
              </FocusGroup>
              {capabilitiesNow()?.folder_picker === false && !isSeries ? null : (
                <FocusGroup kind="row" className="settings-row">
                  <FocusButton
                    focusKey={DISK_KEY}
                    className="btn-secondary"
                    disabled={busy}
                    onSelect={() => void chooseOnDisk()}
                  >
                    {t(isSeries ? 'universes.link.diskFolder' : 'universes.link.diskFile')}
                  </FocusButton>
                </FocusGroup>
              )}
              {disk.length > 0 && (
                <p className="muted">
                  {'✓ '}
                  {t('universes.link.diskPicked', { files: t('library.scan.files', { n: disk.length }) })}
                </p>
              )}
              <p className="muted files-search-head">
                {files === null
                  ? t('universes.link.reading')
                  : offered.length === 0
                    ? t('universes.link.none')
                    : t('universes.link.found', { files: t('library.scan.files', { n: offered.length }) })}
              </p>
              <FocusGroup kind="panel" className="files-rows">
                {isSeries
                  ? folders.map((folder) => {
                      const pick: LinkPick = { kind: 'folder', dir: folder.dir };
                      return (
                        <FocusButton
                          key={folder.dir}
                          focusKey={rowKey(folder.dir)}
                          className="files-row-head"
                          onSelect={() => toggle(pick)}
                        >
                          <span className="files-row-name">
                            {mark(isPicked(picks, pick))}
                            {folder.name}
                          </span>{' '}
                          <span className="muted">
                            {t('library.scan.files', { n: folder.files.length })} · {folder.dir}
                          </span>
                        </FocusButton>
                      );
                    })
                  : offered.map((file) => {
                      const pick: LinkPick = { kind: 'file', id: file.id };
                      return (
                        <FocusButton
                          key={file.id}
                          focusKey={rowKey(String(file.id))}
                          className="files-row-head"
                          onSelect={() => toggle(pick)}
                        >
                          <span className="files-row-name">
                            {mark(isPicked(picks, pick))}
                            {file.file_name}
                          </span>{' '}
                          <span className="muted">{file.parent_dir}</span>
                        </FocusButton>
                      );
                    })}
              </FocusGroup>
              {plan.taken.length > 0 && (
                <p className="muted wrong-title-note">{t('universes.link.someTaken')}</p>
              )}
              <FocusGroup kind="row" className="settings-row wrong-title-foot">
                <FocusButton
                  focusKey={LINK_KEY}
                  className="btn-primary"
                  disabled={busy || plan.ids.length === 0}
                  onSelect={press}
                >
                  {plan.ids.length === 0
                    ? t('universes.link.pick')
                    : t('universes.link.go', { files: t('library.scan.files', { n: plan.ids.length }) })}
                </FocusButton>
                <FocusButton className="btn-secondary" onSelect={onClose}>
                  {t('common.close')}
                </FocusButton>
              </FocusGroup>
            </>
          )}
        </div>
      </div>
    </FocusProvider>
  );
}
