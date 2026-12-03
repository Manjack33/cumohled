/**
 * The Library tab and a Videos folder's page (LOCAL-MEDIA.md phase 2 and
 * decision 1).
 *
 * The Library page holds Playlists (PlaylistsPages.tsx) and Folders on top,
 * as a small row of plain buttons, then one tile per Videos folder with four
 * pictures from inside it (GitHub #31: the two were tiles among the folders,
 * and read as folders). The top bar never grows again. Folders
 * depends on the layout (owner, 2026-10-18): in the TV layout it is Skrin's
 * own browser (FoldersPage.tsx), as a sofa has no Explorer; at a desk it is
 * "Add a folder" — the system's folder window at once, then the same
 * questions (AddFolder.tsx) — as a mouse expects. A Videos folder's
 * page shows its files as they lie on disk: its own files first, then one group
 * per sub-folder, each with Play all, which plays through the group by the same
 * previous/next steps an episode uses (`videos::adjacent`).
 *
 * A folder tile's pictures are frames from four files spread through it
 * (`folder_pictures`), two by two; fewer shown as they are, none as the plain
 * tile with its name. Each tile's picture is a frame from the file (`videos.rs`), asked for one at
 * a time once the page is up, the tiles on screen first (`frameQueue.ts`); until then, and wherever none can be taken (on
 * Android always), a plain picture.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import AddFolder from './AddFolder';
import FocusButton from './FocusButton';
import Art from './Art';
import ScrollingText from './ScrollingText';
import MediaBadges from './MediaBadges';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { SHOW_PLAYLISTS } from './features';
import { PlaylistDialog } from './PlaylistPicker';
import type { NewItem } from '../library/playlists';
import TileGrid from './TileGrid';
import { navFocus, useLanding } from './focusStore';
import { useNavGroup } from './focusGroups';
import { userError } from './errors';
import { useTvMode } from './tv';
import { chooseFolder } from '../library/folders';
import { framesOnScreen, onFrame, wantFrames } from '../library/frameQueue';
import { runScanPipeline } from '../library/pipeline';
import type { LibraryRoot } from '../library/api';
import type { PlaybackTarget } from '../player/api';
import {
  folderPictures,
  groupVideos,
  listVideos,
  playAllStart,
  videoDate,
  videoName,
  videosRoots,
  videoTarget,
  type FolderPicture,
  type VideoItem,
} from '../library/videos';
import { formatDate } from '../i18n/format';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

const LIBRARY_FOCUS_KEY = 'library-page';
const VIDEOS_FOCUS_KEY = 'videos-page';

export function LibraryPage({
  roots,
  onOpen,
  onFolders,
  onPlaylists,
  onSettings,
  onLibraryChanged,
}: {
  roots: LibraryRoot[];
  onOpen: (root: LibraryRoot) => void;
  onFolders: () => void;
  onPlaylists: () => void;
  onSettings: () => void;
  onLibraryChanged: () => void;
}) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: LIBRARY_FOCUS_KEY });
  const folders = videosRoots(roots);
  useLanding(folders[0] ? `library:${folders[0].id}` : 'library:folders');

  const tv = useTvMode();
  /** The folder the system's window gave, while its questions are asked. */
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

  // Back on the folder tile when the questions go away, as the page is
  // drawn without them (the tile is registered by then).
  const asking = picked !== null;
  const wasAsking = useRef(false);
  useLayoutEffect(() => {
    if (wasAsking.current && !asking) navFocus('library:folders');
    wasAsking.current = asking;
  }, [asking]);
  const cancel = () => setPicked(null);

  /** Each Videos folder's tile pictures, by folder; frames fill in as they are taken. */
  const [pictures, setPictures] = useState<Map<number, FolderPicture[]>>(() => new Map());
  const rootsKey = folders.map((r) => `${r.id}:${r.file_count}`).join(',');
  useEffect(() => {
    let live = true;
    folderPictures()
      .then((list) => {
        if (!live) return;
        setPictures(new Map(list.map((f) => [f.root_id, f.pictures])));
        wantFrames(list.flatMap((f) => f.pictures.filter((p) => p.frame === null).map((p) => p.file_id)));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [rootsKey]);
  useEffect(
    () =>
      onFrame((id, frame) =>
        setPictures((all) => {
          let changed = false;
          const next = new Map(
            [...all].map(([root, list]) => [
              root,
              list.map((p) => {
                if (p.file_id !== id) return p;
                changed = true;
                return { ...p, frame };
              }),
            ])
          );
          return changed ? next : all;
        })
      ),
    []
  );

  const added = (name: string) => {
    setPicked(null);
    setNote(t('lists.videos.added', { name }));
    onLibraryChanged();
    void runScanPipeline()
      .then((outcome) => {
        if (outcome.status === 'failed') setError(translateCore(outcome.error));
        else if (outcome.status === 'skipped')
          setNote(t('lists.videos.addedBusy', { name }));
        else setNote(t('lists.videos.addedDone', { name }));
      })
      .catch((e: unknown) => setError(userError(e)))
      .finally(onLibraryChanged);
  };

  // Back while the questions are up only puts them away, as on Folders.
  // Capture phase, so Browse does not also leave the page; in a text box
  // Backspace deletes.
  useEffect(() => {
    if (!picked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Backspace' && e.key !== 'BrowserBack') return;
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      e.stopPropagation();
      if (target.tagName === 'INPUT') {
        if (e.key === 'Backspace') return;
        e.preventDefault();
        target.blur();
        return;
      }
      e.preventDefault();
      setPicked(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [picked]);

  return (
    <FocusProvider value={focusKey}>
      <div className="search library-page" ref={ref}>
        <h2 className="grid-heading">{t('common.nav.library')}</h2>
        <FocusGroup kind="row" className="library-actions">
          {SHOW_PLAYLISTS && (
            <FocusButton
              focusKey="library:playlists"
              className="btn-secondary library-action"
              title={t('lists.videos.playlistsTitle')}
              onSelect={onPlaylists}
            >
              {t('lists.playlist.title')}
            </FocusButton>
          )}
          {tv ? (
            <FocusButton
              focusKey="library:folders"
              className="btn-secondary library-action"
              title={t('lists.videos.foldersTitle')}
              onSelect={onFolders}
            >
                {t('lists.videos.folders')}
            </FocusButton>
          ) : (
            <FocusButton
              focusKey="library:folders"
              className="btn-secondary library-action"
              title={t('lists.videos.addTitle')}
              onSelect={pick}
            >
              {t('lists.videos.addFolder')}
            </FocusButton>
          )}
        </FocusGroup>
        <TileGrid className="library-tiles" count={folders.length}>
          {folders.map((root) => {
            const shown = (pictures.get(root.id) ?? []).filter((p) => p.frame !== null);
            return (
              <FocusButton
                key={root.id}
                focusKey={`library:${root.id}`}
                label={root.name ?? root.path}
                className={`library-tile${shown.length ? ' library-tile-pictured' : ''}`}
                onSelect={() => onOpen(root)}
              >
                {shown.length > 0 && (
                  <span className={`library-tile-pics pics-${shown.length}`} aria-hidden>
                    {shown.map((p) => (
                      <Art
                        key={p.file_id}
                        local={p.frame}
                        remote={null}
                        lazy
                        fallback={<span className="library-tile-pic-plain" />}
                      />
                    ))}
                  </span>
                )}
                <span className="library-tile-name">{root.name ?? root.path}</span>
                <span className="library-tile-meta">{t('lists.videos.count', { n: root.file_count })}</span>
              </FocusButton>
            );
          })}
        </TileGrid>
        {picked && <AddFolder key={picked} path={picked} onAdded={added} onCancel={cancel} />}
        {note && <p className="settings-note">{note}</p>}
        {error && <p className="leave-error">{error}</p>}
        {folders.length === 0 && (
          <p className="muted library-empty">
            {t('lists.videos.about')}
          </p>
        )}
        <FocusGroup kind="row" className="settings-row">
          <FocusButton focusKey="library:settings" className="btn-secondary" onSelect={onSettings}>
            {t(folders.length === 0 ? 'lists.videos.addVideos' : 'lists.videos.libraryFolders')}
          </FocusButton>
        </FocusGroup>
      </div>
    </FocusProvider>
  );
}

export function VideosPage({
  root,
  filesChanged = 0,
  onPlay,
  onBack,
}: {
  root: LibraryRoot;
  /** Changes when a file was relinked or taken out (MissingFile.tsx): read the folder again. */
  filesChanged?: number;
  onPlay: (target: PlaybackTarget) => void;
  onBack: () => void;
}) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: VIDEOS_FOCUS_KEY });
  const [videos, setVideos] = useState<VideoItem[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listVideos(root.id)
      .then((list) => {
        if (!live) return;
        setVideos(list);
        const order = groupVideos(list, root.path).flatMap((g) => g.items);
        wantFrames(order.filter((v) => v.frame === null).map((v) => v.id));
      })
      .catch((e) => live && setFailed(String(e)));
    return () => {
      live = false;
    };
  }, [root.id, root.path, filesChanged]);

  // Frames arrive one at a time, the tiles on screen first (frameQueue.ts);
  // the rest go on after the page is left.
  useEffect(
    () =>
      onFrame((id, frame) =>
        setVideos((list) => list && list.map((v) => (v.id === id ? { ...v, frame } : v)))
      ),
    []
  );
  const tiles = videos?.length ?? 0;
  useEffect(() => {
    if (!tiles) return;
    const shown = new Set<number>();
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = Number((e.target as HTMLElement).dataset.video);
        if (e.isIntersecting) shown.add(id);
        else shown.delete(id);
      }
      framesOnScreen(new Set(shown));
    });
    document.querySelectorAll('.videos-page [data-video]').forEach((tile) => seen.observe(tile));
    return () => {
      seen.disconnect();
      framesOnScreen(new Set());
    };
  }, [tiles]);

  const groups = useMemo(() => groupVideos(videos ?? [], root.path), [videos, root.path]);
  /** A group being added to a playlist, and the sentence after. */
  const [adding, setAdding] = useState<{ what: string; items: NewItem[] } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  /** The video in hand — focused or under the pointer — whose badges show. */
  const [shown, setShown] = useState<VideoItem | null>(null);
  const first = groups[0]?.items[0];
  useLanding(videos !== null && first ? `video:${first.id}` : 'videos:back');

  return (
    <FocusProvider value={focusKey}>
      <div className="search videos-page" ref={ref}>
        <FocusGroup kind="row" className="grid-head">
          <FocusButton focusKey="videos:back" className="back-button" onSelect={onBack}>
            {t('common.back')}
          </FocusButton>
          <h2 className="grid-heading">
            {root.name ?? root.path} <span className="muted">{videos?.length ?? ''}</span>
          </h2>
        </FocusGroup>
        {failed && <p className="muted">{translateCore(failed)}</p>}
        {added && <p className="muted videos-added">{added}</p>}
        {adding && (
          <PlaylistDialog
            items={adding.items}
            what={adding.what}
            onClose={(message) => {
              setAdding(null);
              setAdded(message);
            }}
          />
        )}
        {videos !== null && videos.length === 0 && (
          <p className="muted">{t('lists.videos.none')}</p>
        )}
        {groups.map((group) => (
          <section key={group.dir} className="videos-group">
            {/* The row is there even with no heading (a folder holding only
                its own videos), or its videos could be added to a playlist
                only from the player. A row that is arrived at on Play all,
                and left by its own box: + Playlist beside it lies between
                two tiles, and the engines disagreed on which was nearer. */}
            <FocusGroup kind="row" current={`video-group:${group.dir}`} className="videos-group-head">
              {(group.name || groups.length > 1) && <h3>{group.name || t('lists.videos.inThis')}</h3>}
              <FocusButton
                focusKey={`video-group:${group.dir}`}
                className="btn-secondary"
                onSelect={() => {
                  const start = playAllStart(group);
                  if (start) onPlay(videoTarget(start));
                }}
              >
                {t('lists.videos.playAll')}
              </FocusButton>
              {SHOW_PLAYLISTS && (
                <FocusButton
                  className="btn-secondary"
                  onSelect={() =>
                    setAdding({
                      what: group.name
                        ? `“${group.name}”`
                        : group.items.length === 1
                          ? `“${videoName(group.items[0].file_name)}”`
                          : t('lists.videos.these'),
                      items: group.items.map((v) => ({
                        path: v.path,
                        file_id: v.id,
                      })),
                    })
                  }
                >
                  {t('detail.playlist')}
                </FocusButton>
              )}
            </FocusGroup>
            <TileGrid className="videos-tiles" count={group.items.length}>
              {group.items.map((video) => (
                <VideoTile
                  key={video.id}
                  video={video}
                  onPlay={onPlay}
                  onHighlight={() => setShown(video)}
                />
              ))}
            </TileGrid>
          </section>
        ))}
        {shown && (
          // What the file holds, as a film's page shows it; kept in view at
          // the foot of the page, since the tile in hand may be far down.
          <div className="video-facts">
            <div className="video-facts-name">{videoName(shown.file_name)}</div>
            <MediaBadges fileId={shown.id} kind="video" studios={[]} />
          </div>
        )}
      </div>
    </FocusProvider>
  );
}

export function VideoTile({
  video,
  onPlay,
  onHighlight,
}: {
  video: VideoItem;
  onPlay: (t: PlaybackTarget) => void;
  /** The tile is focused or under the pointer. */
  onHighlight?: () => void;
}) {
  const percent =
    video.duration_secs && !video.completed
      ? Math.min(100, (video.position_secs / video.duration_secs) * 100)
      : 0;
  const date = videoDate(video.file_name, video.modified_at);
  return (
    <FocusButton
      focusKey={`video:${video.id}`}
      // Read out by its name; the date is drawn under it.
      label={videoName(video.file_name)}
      className="video-tile"
      onSelect={() => onPlay(videoTarget(video))}
      onHighlight={onHighlight}
    >
      <span className="video-tile-art" data-video={video.id}>
        <Art local={video.frame} remote={null} lazy fallback={<span className="video-tile-plain">▶</span>} />
        {percent > 0 && (
          <span className="continue-progress">
            <span className="continue-progress-fill" style={{ width: `${percent}%` }} />
          </span>
        )}
        {video.completed && <span className="video-tile-watched" aria-label={t('common.watched')}>✓</span>}
      </span>
      <ScrollingText as="span" className="video-tile-name">
        {videoName(video.file_name)}
      </ScrollingText>
      {date && (
        <span className="video-tile-date">
          {/* As the other dates in Skrin are written. */}
          {formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' })}
        </span>
      )}
    </FocusButton>
  );
}
