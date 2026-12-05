/**
 * Settings → Library: films and episodes here more than once (versions.rs).
 * Each is already one title with a Version choice beside Play; this is the
 * list, in pages, for anyone tidying a library: what each file is, where it is,
 * Play to see it and, for a file that is really something else, two ways out:
 * "Identify again" unlinks it, reads its name again and takes the person to it
 * in Needs attention, where it is looked up at once; "Unlink" only sends it
 * there. On an episode both first ask how far to go (ScopeDialog.tsx).
 * Neither links anything by itself. The app never deletes or moves a file.
 *
 * Always drawn, so Settings search lands on it; with nothing here twice it
 * says so. The heading says how many there are; only the list and its bar are
 * framed. The versions' words need each file's facts, so they are read when
 * the list is opened, not before, and only for the page shown.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import PagedList, { ListCount } from './PagedList';
import ScopeDialog from './ScopeDialog';
import { navFocus } from './focusStore';
import { pageHolding, pageSlice } from './pagination';
import { usePages } from './usePages';
import FileEntry from '../library/FileEntry';
import { duplicateKey, placeAfter } from '../library/duplicates';
import { unlinkFiles } from '../metadata/api';
import {
  episodeScope,
  recogniseAgain,
  unlinkReason,
  waitingWords,
  type ScopeOption,
  type Sent,
} from '../library/scope';
import { filmSeriesName, useSeriesNames } from '../metadata/seriesNames';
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

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** An item's files, in Skrin's words. */
async function versionsOf(d: Duplicate): Promise<Version[]> {
  const files = (await titleVersions(d.title_id).catch(() => [])).filter((f) =>
    d.file_ids.includes(f.file_id)
  );
  return readVersions(files);
}

export default function DuplicatesSection({
  reloadToken,
  onPlay,
  onChanged,
  onIdentify,
}: {
  /** Changes when files were changed elsewhere on the page: the list is read again. */
  reloadToken: number;
  /** Play one of the files, to see what it is. */
  onPlay: (file: Pick<MediaFile, 'path' | 'file_name'>) => void;
  /** A file left its title: what happened, for Settings to say and re-count. */
  onChanged: (message: string) => Promise<void>;
  /** Files were unlinked to be identified again: Needs attention takes over. */
  onIdentify: (sent: Sent, message: string) => Promise<void>;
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
  }, [reloadToken]);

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

  /** Files of `item` leave for Needs attention; one change at a time. */
  const change = async (work: () => Promise<void>, after: (list: Duplicate[]) => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setError(null);
    try {
      await work();
      await after(await duplicateTitles());
    } catch (e) {
      setError(await describeFailure(e));
      // Some of it may have happened: the list is read again either way.
      await duplicateTitles().then(setFound, () => undefined);
    } finally {
      working.current = false;
    }
  };

  /** Unlinked; the list is read again, with the ring going on from there. */
  const unlink = (item: Duplicate, version: Version, ids: number[]) =>
    void change(
      async () => void (await unlinkFiles(ids, unlinkReason(item.title))),
      async (after) => {
        const at = placeAfter(after, item, keys.indexOf(duplicateKey(item)));
        // Read before the list is drawn, so its Play is there for the ring.
        const versions = at >= 0 ? await versionsOf(after[at]) : [];
        if (at >= 0) {
          setNamed((before) => new Map(before).set(duplicateKey(after[at]), versions));
          setPage(pageHolding(at, size));
          landOn.current = versions[0] ? playKey(versions[0].file_id) : null;
        }
        setFound(after);
        await onChanged(waitingWords(ids, fileName(version.path)));
      }
    );

  /** Unlinked, read again, and on to the file in Needs attention: the ring goes with it. */
  const identify = (item: Duplicate, version: Version, ids: number[]) =>
    void change(
      () => recogniseAgain(ids, unlinkReason(item.title)),
      async (after) => {
        setFound(after);
        await onIdentify(
          { fileId: version.file_id, fileIds: ids },
          waitingWords(ids, fileName(version.path))
        );
      }
    );

  /** How far to go, asked about an episode. */
  const [question, setQuestion] = useState<{
    action: 'again' | 'unlink';
    name: string;
    options: ScopeOption[];
    choose: (option: ScopeOption) => void;
  } | null>(null);

  const press = (action: 'again' | 'unlink', item: Duplicate, version: Version) => {
    if (working.current) return;
    const go = (ids: number[]) => (action === 'again' ? identify : unlink)(item, version, ids);
    if (item.episode === null) return go([version.file_id]);
    void episodeScope(item.title_id, version.file_id)
      .then((options) => {
        if (options.length < 2) return go([version.file_id]);
        setQuestion({ action, name: fileName(version.path), options, choose: (o) => go(o.ids) });
      })
      .catch(async (e: unknown) => setError(await describeFailure(e)));
  };

  const seriesNames = useSeriesNames();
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
            onPage={setPage}
            size={size}
            onSize={setSize}
            open={open}
            onOpen={setOpen}
          >
            <FocusGroup kind="panel" className="duplicates">
              {shown.map((d) => {
                const versions = named.get(duplicateKey(d));
                const series = filmSeriesName(
                  d.collection_id,
                  d.collection_name,
                  seriesNames.get(d.collection_id ?? '')
                );
                return (
                  <div key={duplicateKey(d)} className="duplicate">
                    <div>
                      <strong className="duplicate-name">{what(d)}</strong>
                      <span className="muted">
                        {series && <> · {series}</>}
                        {' '}
                        · {t('settings.duplicates.versions', { n: d.file_ids.length })}
                      </span>
                    </div>
                    {versions ? (
                      <FocusGroup kind="panel" className="files-rows">
                        {versions.map((v) => (
                          <FileEntry
                            key={v.file_id}
                            words={v.words}
                            path={v.path}
                            playKey={playKey(v.file_id)}
                            onPlay={() => play(duplicateKey(d), v.path)}
                          >
                            <FocusButton tip={t('settings.duplicates.identifyTip')} onSelect={() => press('again', d, v)}>
                              {t('settings.duplicates.identify')}
                            </FocusButton>
                            <FocusButton tip={t('library.files.unlinkTip')} onSelect={() => press('unlink', d, v)}>
                              {t('library.files.unlink')}
                            </FocusButton>
                          </FileEntry>
                        ))}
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
    </section>
  );
}
