/**
 * Settings → Library → Folders, a folder opened: its subfolders and videos,
 * a level at a time from the database (fileTree.ts). Each video says what it
 * is identified as and can be played, identified again or unlinked; a folder
 * with episodes has the last two for everything under it.
 *
 * The same rules as the other file lists: "Identify again" unlinks, reads the
 * names again and goes to Needs attention, "Unlink" only sends the files
 * there, and neither links anything. On an episode both first ask how far to
 * go (ScopeDialog.tsx). No file is renamed, moved or deleted.
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import ConfirmButton from './ConfirmButton';
import ScopeDialog from './ScopeDialog';
import { toggled, treeKey, treeToggleKey, type TreeView } from './folderTreeView';
import FileEntry from '../library/FileEntry';
import {
  identifiedAs,
  isProblem,
  recognisedCount,
  treeFiles,
  treeLevel,
  type TreeData,
  type TreeFile,
  type TreeFolder,
} from '../library/fileTree';
import {
  episodeScope,
  recogniseAgain,
  unlinkReason,
  waitingWords,
  type ScopeOption,
  type Sent,
} from '../library/scope';
import type { LibraryRoot, MediaFile } from '../library/api';
import { unlinkFiles } from '../metadata/api';
import { describeFailure } from '../metadata/reach';
import { compareText } from '../i18n/format';
import { t } from '../i18n';

/** Rows of a folder listed before "and more" is pressed. */
const SHOWN = 100;

const playKey = (fileId: number) => `tree-play-${fileId}`;

type Action = 'again' | 'unlink';

const byName = (a: string, b: string) => compareText(a, b, { numeric: true });

/** A video of the tree: what it is identified as, its path, and its buttons. */
export function FileRow({
  file,
  videos,
  onPlay,
  onAgain,
  onUnlink,
}: {
  file: TreeFile;
  /** Of a Videos folder: never identified, so only played. */
  videos: boolean;
  onPlay: () => void;
  onAgain: () => void;
  onUnlink: () => void;
}) {
  return (
    <FileEntry
      words={identifiedAs(file)}
      path={file.path}
      missing={file.missing}
      playKey={playKey(file.file_id)}
      onPlay={onPlay}
    >
      {!videos && (
        <>
          <FocusButton tip={t('settings.duplicates.identifyTip')} onSelect={onAgain}>
            {t('settings.duplicates.identify')}
          </FocusButton>
          <FocusButton tip={t('library.files.unlinkTip')} onSelect={onUnlink}>
            {t('library.files.unlink')}
          </FocusButton>
        </>
      )}
    </FileEntry>
  );
}

/** A subfolder's own line: its name opens it; one with episodes has two buttons more. */
export function FolderLine({
  rootId,
  folder,
  videos,
  open,
  onToggle,
  onAgain,
  onUnlink,
}: {
  rootId: number;
  folder: TreeFolder;
  videos: boolean;
  open: boolean;
  onToggle: () => void;
  onAgain: () => void;
  onUnlink: () => void;
}) {
  const key = treeToggleKey(rootId, folder.path);
  return (
    <FocusGroup kind="row" className="tree-folder-line" current={key}>
      <FocusButton focusKey={key} className="tree-folder-name" expanded={open} onSelect={onToggle}>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        <span className="tree-folder-words">{folder.name}</span>
        {folder.total > 0 && (
          <span className="muted">
            {t('settings.tree.recognised', { identified: folder.identified, total: folder.total })}
          </span>
        )}
      </FocusButton>
      {!videos && folder.episodes > 0 && (
        <>
          <ConfirmButton
            tip={t('settings.tree.folderAgainTip')}
            confirmLabel={t('settings.tree.againConfirm')}
            onConfirm={onAgain}
          >
            {t('settings.duplicates.identify')}
          </ConfirmButton>
          <ConfirmButton
            tip={t('settings.tree.folderUnlinkTip')}
            confirmLabel={t('settings.tree.unlinkConfirm')}
            onConfirm={onUnlink}
          >
            {t('library.files.unlink')}
          </ConfirmButton>
        </>
      )}
    </FocusGroup>
  );
}

interface Shared {
  root: LibraryRoot;
  view: TreeView;
  onView: Dispatch<SetStateAction<TreeView>>;
  /** A scan is running: what it changes is read again as it starts and ends. */
  scanning: boolean;
  onPlay: (file: TreeFile) => void;
  onFile: (action: Action, file: TreeFile) => void;
  onFolder: (action: Action, folder: TreeFolder) => void;
}

/** A folder's level as last read; read again when the library folders are. */
function useLevel({ root, view, scanning }: Shared, dir: string): TreeData | null {
  const key = treeKey(root.id, dir);
  const levels = view.levels;
  const [data, setData] = useState<TreeData | null>(() => levels.get(key) ?? null);
  useEffect(() => {
    let live = true;
    treeLevel(root.id, dir)
      .then((read) => {
        if (!live || !read) return;
        levels.set(key, read);
        setData(read);
      })
      .catch((e: unknown) => console.warn('folder tree:', e));
    return () => {
      live = false;
    };
    // `root` itself: Settings reads the folders again after every change.
  }, [root, dir, key, levels, scanning]);
  return data;
}

function Level(props: Shared & { dir: string; data: TreeData | null }) {
  const { root, view, onView, dir, data } = props;
  if (!data) return <p className="muted">{t('library.files.reading')}</p>;
  const videos = root.kind === 'videos';
  const problems = view.problems && !videos;
  const folders = (problems ? data.folders.filter((f) => f.total > f.identified) : data.folders)
    .slice()
    .sort((a, b) => byName(a.name, b.name));
  const files = (problems ? data.files.filter(isProblem) : data.files)
    .slice()
    .sort((a, b) => byName(a.file_name, b.file_name));
  const key = treeKey(root.id, dir);
  const rows = folders.length + files.length;
  const most = view.all.has(key) ? rows : SHOWN;
  if (rows === 0) {
    return <p className="muted">{t(problems ? 'settings.tree.noProblems' : 'settings.tree.empty')}</p>;
  }
  return (
    <FocusGroup kind="panel" className="tree-level">
      {folders.slice(0, most).map((folder) => (
        <Folder key={folder.path} {...props} folder={folder} />
      ))}
      {files.slice(0, Math.max(0, most - folders.length)).map((file) => (
        <FileRow
          key={file.file_id}
          file={file}
          videos={videos}
          onPlay={() => props.onPlay(file)}
          onAgain={() => props.onFile('again', file)}
          onUnlink={() => props.onFile('unlink', file)}
        />
      ))}
      {rows > most && (
        <FocusButton onSelect={() => onView((v) => ({ ...v, all: toggled(v.all, key) }))}>
          {t('library.fix.andMore', { n: rows - most })}
        </FocusButton>
      )}
    </FocusGroup>
  );
}

function Folder(props: Shared & { folder: TreeFolder }) {
  const { root, view, onView, folder } = props;
  const key = treeKey(root.id, folder.path);
  const open = view.open.has(key);
  return (
    <FocusGroup kind="panel" className="tree-folder">
      <FolderLine
        rootId={root.id}
        folder={folder}
        videos={root.kind === 'videos'}
        open={open}
        onToggle={() => onView((v) => ({ ...v, open: toggled(v.open, key) }))}
        onAgain={() => props.onFolder('again', folder)}
        onUnlink={() => props.onFolder('unlink', folder)}
      />
      {open && <Opened {...props} dir={folder.path} />}
    </FocusGroup>
  );
}

function Opened(props: Shared & { dir: string }) {
  const data = useLevel(props, props.dir);
  return <Level {...props} data={data} />;
}

/** The library folder's own level, with the filter and the count over it. */
function Top(props: Shared) {
  const { root, view, onView } = props;
  const data = useLevel(props, root.path);
  const count = data ? recognisedCount(data) : null;
  return (
    <>
      {root.kind !== 'videos' && (
        <FocusGroup kind="row" className="tree-bar">
          <FocusButton
            className={view.problems ? 'chosen' : ''}
            tip={t('settings.tree.problemsTip')}
            onSelect={() => onView((v) => ({ ...v, problems: !v.problems }))}
          >
            {t('settings.tree.problems')}
          </FocusButton>
          {count && count.total > 0 && (
            <span className="muted">{t('settings.tree.recognised', count)}</span>
          )}
        </FocusGroup>
      )}
      <Level {...props} dir={root.path} data={data} />
    </>
  );
}

interface Props {
  root: LibraryRoot;
  view: TreeView;
  onView: Dispatch<SetStateAction<TreeView>>;
  scanning: boolean;
  /** Play one of the files, to see what it is. */
  onPlay: (file: Pick<MediaFile, 'path' | 'file_name'>) => void;
  /** Files changed: what happened, for Settings to say and read again. */
  onChanged: (message: string | null) => Promise<void>;
  /** Files unlinked to be identified again: Needs attention takes over. */
  onIdentify: (sent: Sent, message: string) => Promise<void>;
}

interface Question {
  action: Action;
  name: string;
  options: ScopeOption[];
  choose: (option: ScopeOption) => void;
}

/** The change itself; what went wrong in words, or null. Nothing is linked. */
async function carryOut(action: Action, ids: number[], reason: string): Promise<string | null> {
  try {
    if (action === 'again') await recogniseAgain(ids, reason);
    else await unlinkFiles(ids, reason);
    return null;
  } catch (e) {
    return describeFailure(e);
  }
}

export default function FolderTree({ root, view, onView, scanning, onPlay, onChanged, onIdentify }: Props) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** A change is under way: a second press waits. Not `disabled`, which would
   *  take the ring off the button pressed. */
  const working = useRef(false);

  const change = async (action: Action, ids: number[], reason: string, message: string, fileId?: number) => {
    if (working.current) return;
    working.current = true;
    setError(null);
    const failed = await carryOut(action, ids, reason);
    working.current = false;
    if (failed !== null) {
      setError(failed);
      // Some of it may have happened: the lists are read again either way.
      await onChanged(null);
    } else if (action === 'again') await onIdentify({ fileId, fileIds: ids }, message);
    else await onChanged(message);
  };

  const onFile = (action: Action, file: TreeFile) => {
    if (working.current) return;
    const go = (ids: number[]) =>
      void change(action, ids, unlinkReason(file.title), waitingWords(ids, file.file_name), file.file_id);
    if (!file.is_series || file.title_id === null) return go([file.file_id]);
    void episodeScope(file.title_id, file.file_id)
      .then((options) => {
        if (options.length < 2) return go([file.file_id]);
        setQuestion({ action, name: file.file_name, options, choose: (o) => go(o.ids) });
      })
      .catch(async (e: unknown) => setError(await describeFailure(e)));
  };

  const onFolder = (action: Action, folder: TreeFolder) => {
    if (working.current) return;
    void treeFiles(root.id, folder.path)
      .then((ids) =>
        ids.length === 0
          ? onChanged(t('settings.tree.nothing', { folder: folder.name }))
          : change(
              action,
              ids,
              unlinkReason(null),
              t('settings.tree.waiting', { files: t('library.scan.files', { n: ids.length }) })
            )
      )
      .catch(async (e: unknown) => setError(await describeFailure(e)));
  };

  return (
    <>
      <div className="fixmatch folder-tree">
        {error && (
          <div className="fixmatch-error" onClick={() => setError(null)}>
            {error}
          </div>
        )}
        <Top
          root={root}
          view={view}
          onView={onView}
          scanning={scanning}
          onPlay={(file) => onPlay({ path: file.path, file_name: file.file_name })}
          onFile={onFile}
          onFolder={onFolder}
        />
      </div>
      {question && (
        <ScopeDialog
          action={question.action}
          name={question.name}
          options={question.options}
          onChoose={(option) => {
            setQuestion(null);
            question.choose(option);
          }}
          onCancel={() => setQuestion(null)}
        />
      )}
    </>
  );
}
