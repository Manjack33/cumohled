/**
 * Settings → Library: films and episodes here more than once (versions.rs).
 * Each is already one title with a Version choice beside Play; this is the
 * list, in pages, for anyone tidying a library: what each file is, where it is,
 * Play to see it and, for a file that is really something else, the same two
 * ways out as "Identify / Edit metadata": a title of its own, or unlinked into
 * Needs attention. The app never deletes or moves a file.
 *
 * Always drawn, so Settings search lands on it; with nothing here twice it
 * says so. The heading says how many there are; only the list and its bar are
 * framed. The versions' words need each file's facts, so they are read when
 * the list is opened, not before, and only for the page shown.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import PagedList, { ListCount } from './PagedList';
import { navFocus } from './focusStore';
import { pageHolding, pageSlice } from './pagination';
import { usePages } from './usePages';
import FileEntry from '../library/FileEntry';
import OwnTitle from '../library/OwnTitle';
import { useOwnForm } from '../library/useOwnForm';
import { duplicateKey, isEpisode, placeAfter } from '../library/duplicates';
import { shelfOf } from '../library/localTitle';
import { titleFiles, type NamedFile } from '../library/placing';
import { addWithoutMatch, findLocalPictures, unlinkFiles } from '../metadata/api';
import { describeFailure } from '../metadata/reach';
import { duplicateTitles, readVersions, titleVersions, type Duplicate, type Version } from '../library/versions';
import { duplicatesReopened, duplicatesToReopen, keepDuplicatesOpen } from '../library/reopenReview';
import type { MediaFile } from '../library/api';
import { t } from '../i18n';

function what(d: Duplicate): string {
  const name = d.year ? `${d.title} (${d.year})` : d.title;
  if (d.episode === null) return name;
  const s = String(d.season ?? 0).padStart(2, '0');
  const e = String(d.episode).padStart(2, '0');
  return `${name} · S${s}E${e}`;
}

const playKey = (fileId: number) => `settings-duplicate-play-${fileId}`;
const ownKey = (fileId: number) => `settings-duplicate-own-${fileId}`;
const OWN_NAME_KEY = 'settings-duplicate-own-name';

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** An item's files, in Skrin's words. */
async function versionsOf(d: Duplicate): Promise<Version[]> {
  const files = (await titleVersions(d.title_id).catch(() => [])).filter((f) =>
    d.file_ids.includes(f.file_id)
  );
  return readVersions(files);
}

/** The file whose "its own title" form is up. */
interface Own {
  item: Duplicate;
  fileId: number;
  path: string;
  named: NamedFile;
}

export default function DuplicatesSection({
  onPlay,
  onChanged,
}: {
  /** Play one of the files, to see what it is. */
  onPlay: (file: Pick<MediaFile, 'path' | 'file_name'>) => void;
  /** A file left its title: what happened, for Settings to say and re-count. */
  onChanged: (message: string) => Promise<void>;
}) {
  const [kept] = useState(duplicatesToReopen);
  useEffect(duplicatesReopened, []);
  const [found, setFound] = useState<Duplicate[]>(kept?.found ?? []);
  const [open, setOpen] = useState(kept !== null);
  const [named, setNamed] = useState<Map<string, Version[]>>(kept?.named ?? new Map());
  const [loaded, setLoaded] = useState(kept !== null);
  const keys = useMemo(() => found.map(duplicateKey), [found]);
  const { page, setPage, size, setSize } = usePages('settings-duplicates', keys, loaded, kept);
  const shown = useMemo(() => pageSlice(found, page, size), [found, page, size]);
  const [own, setOwn] = useState<Own | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A change is under way: a second press waits. Not `disabled`, which would
   *  take the ring off the button pressed. */
  const working = useRef(false);

  useEffect(() => {
    let live = true;
    duplicateTitles()
      .then((list) => {
        if (!live) return;
        setFound(list);
        setLoaded(true);
      })
      .catch((e) => console.warn('duplicates lookup failed', e));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => {
      for (const d of shown) {
        const versions = await versionsOf(d);
        if (!live) return;
        setNamed((before) => new Map(before).set(duplicateKey(d), versions));
      }
    })();
    return () => {
      live = false;
    };
  }, [open, shown]);

  const play = (item: string, path: string) => {
    keepDuplicatesOpen({ found, named, item, page });
    onPlay({ path, file_name: fileName(path) });
  };

  /** Where the ring goes once the changed list is drawn. */
  const landOn = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (landOn.current === null) return;
    navFocus(landOn.current);
    landOn.current = null;
  }, [found, page]);

  /** One file leaves `item`; then the list again, with the ring going on from there. */
  const change = async (item: Duplicate, work: () => Promise<string>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      const message = await work();
      const index = keys.indexOf(duplicateKey(item));
      const after = await duplicateTitles();
      const at = placeAfter(after, item, index);
      // Read before the list is drawn, so its Play is there for the ring.
      const versions = at >= 0 ? await versionsOf(after[at]) : [];
      if (at >= 0) {
        setNamed((before) => new Map(before).set(duplicateKey(after[at]), versions));
        setPage(pageHolding(at, size));
        landOn.current = versions[0] ? playKey(versions[0].file_id) : null;
      }
      setOwn(null);
      setFound(after);
      await onChanged(message);
    } catch (e) {
      setError(await describeFailure(e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const askOwn = async (item: Duplicate, version: Version) => {
    if (working.current) return;
    working.current = true;
    setError(null);
    try {
      const file = (await titleFiles(item.title_id)).find((f) => f.file_id === version.file_id);
      setOwn({
        item,
        fileId: version.file_id,
        path: version.path,
        named: { parsed_title: file?.parsed_title ?? item.title, parent_dir: file?.parent_dir ?? '' },
      });
    } catch (e) {
      setError(await describeFailure(e));
    } finally {
      working.current = false;
    }
  };

  const cancelOwn = useCallback(() => {
    setOwn(null);
    if (own) requestAnimationFrame(() => navFocus(ownKey(own.fileId)));
  }, [own]);
  useOwnForm(own !== null, OWN_NAME_KEY, cancelOwn);

  const keepOwn = (to: Own, name: string, year: number | null) =>
    void change(to.item, async () => {
      const series = isEpisode(to.item);
      await addWithoutMatch([to.fileId], series, name, year);
      void findLocalPictures().catch((e: unknown) => console.warn('local pictures:', e));
      return t('library.fix.added', { name, shelf: shelfOf(series) });
    });

  const unlink = (item: Duplicate, version: Version) =>
    void change(item, async () => {
      await unlinkFiles([version.file_id], `unlinked by hand from “${item.title}”`); // i18n-ignore: stored
      return t('settings.duplicates.unlinked', { file: fileName(version.path) });
    });

  const n = found.length;
  return (
    <section className="settings-section">
      <h2>
        {t('settings.duplicates.heading')}
        {n > 0 && (
          <>
            {' '}
            <ListCount text="settings.duplicates.count" n={n} />
          </>
        )}
      </h2>
      <p className="settings-intro">
        {t(n === 0 ? 'settings.duplicates.none' : 'settings.duplicates.intro')}
      </p>
      {error && (
        <div className="fixmatch-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      {n > 0 && (
        // Framed as Needs attention's list is.
        <div className="fixmatch">
          <PagedList
            name="settings-duplicates"
            total={n}
            page={page}
            // An open form stays behind with its page.
            onPage={(to) => {
              setOwn(null);
              setPage(to);
            }}
            size={size}
            onSize={(to) => {
              setOwn(null);
              setSize(to);
            }}
            open={open}
            onOpen={(to) => {
              setOwn(null);
              setOpen(to);
            }}
          >
            <FocusGroup kind="panel" className="duplicates">
              {shown.map((d) => {
                const versions = named.get(duplicateKey(d));
                return (
                  <div key={duplicateKey(d)} className="duplicate">
                    <div>
                      {what(d)}
                      <span className="muted">
                        {' '}
                        · {t('settings.duplicates.versions', { n: d.file_ids.length })}
                      </span>
                    </div>
                    {versions ? (
                      <FocusGroup kind="panel" className="files-rows">
                        {versions.map((v) =>
                          own?.fileId === v.file_id ? (
                            <OwnTitle
                              key={v.file_id}
                              heading={fileName(v.path)}
                              files={[own.named]}
                              nameKey={OWN_NAME_KEY}
                              isSeries={isEpisode(d)}
                              busy={busy}
                              onCancel={cancelOwn}
                              onKeep={(name, year) => keepOwn(own, name, year)}
                            />
                          ) : (
                            <FileEntry
                              key={v.file_id}
                              words={v.words}
                              path={v.path}
                              playKey={playKey(v.file_id)}
                              onPlay={() => play(duplicateKey(d), v.path)}
                            >
                              <FocusButton
                                focusKey={ownKey(v.file_id)}
                                tip={t('library.files.ownTip')}
                                onSelect={() => void askOwn(d, v)}
                              >
                                {t('library.files.ownDots')}
                              </FocusButton>
                              <FocusButton tip={t('library.files.unlinkTip')} onSelect={() => unlink(d, v)}>
                                {t('library.files.unlink')}
                              </FocusButton>
                            </FileEntry>
                          )
                        )}
                      </FocusGroup>
                    ) : (
                      <p className="muted">{t('library.files.reading')}</p>
                    )}
                  </div>
                );
              })}
            </FocusGroup>
          </PagedList>
        </div>
      )}
    </section>
  );
}
