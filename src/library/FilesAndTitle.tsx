/**
 * "Identify / Edit metadata" on a title's own page (round 12b; was "Files and
 * title", GitHub #14, and before that "Wrong title?", T19): the files the
 * title holds — a row per file for a film, per folder and season for a show —
 * with its full path and, beside it, what a person can do with it: play it to
 * see what it is, move it to another season, make it a title of its own,
 * unlink it, or put back what the names say. Under them the search from Needs
 * attention for a title that is wrong altogether, and last the poster the
 * title shows (PosterChooser.tsx, a step of its own here).
 *
 * The same rules as the queue: nothing is linked but the entry a person picks,
 * nothing is matched again, and no file is renamed, moved or written beside
 * (placing.ts). "Unlink, decide later" holds the files in Needs attention, so
 * the next scan's matcher cannot simply put the wrong title back.
 *
 * A menu like the Version list: it opens on the first row's Play, the ring
 * never leaves it, Back closes it (or steps back out of a row's choice) and the
 * ring goes back to the button that opened it (focusStore.ts).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFocusGroup } from '../ui/focusGroups';
import FocusButton from '../ui/FocusButton';
import FocusGroup, { FocusProvider } from '../ui/FocusGroup';
import { navFocus } from '../ui/focusStore';
import { describeFailure } from '../metadata/reach';
import { addWithoutMatch, unlinkFiles } from '../metadata/api';
import { applyMatch, loadProviderKeys } from '../metadata/match';
import type { Candidate } from '../metadata/score';
import type { Provider } from '../metadata/match';
import { MatchSearch } from './FixMatch';
import PosterChooser from '../ui/PosterChooser';
import { PlaceChooser } from './PlaceChooser';
import FilePath from './FilePath';
import ScopeDialog from '../ui/ScopeDialog';
import { scopeOptions, unlinkReason, type ScopeOption } from './scope';
import OwnTitle from './OwnTitle';
import {
  folderRows,
  placeFiles,
  seasonLabel,
  titleFiles,
  unplaceFiles,
  type FolderRow,
  type Placement,
  type TitleFile,
} from './placing';
import './fixmatch.css';
import { t } from '../i18n';
import { compareText } from '../i18n/format';

const SEARCH_KEY = 'files-title-search';
const rowKey = (key: string) => `files-row-${key}`;
const OWN_NAME_KEY = 'files-own-name';
const POSTER_KEY = 'files-poster';
const POSTER_CANCEL_KEY = 'files-poster-cancel';

type View =
  | { kind: 'rows' }
  | { kind: 'place'; row: FolderRow }
  | { kind: 'own'; row: FolderRow }
  | { kind: 'poster' };

interface Props {
  titleId: number;
  /** As shown on the page. */
  name: string;
  year: number | null;
  isSeries: boolean;
  /** Kept under its own name (local_title.rs): no search or poster here, Find a match is on its page. */
  isLocal: boolean;
  onClose: () => void;
  /** The files left for another title (its id), or all went to Needs attention (null). */
  onDone: (titleId: number | null) => void;
  /** Some files changed, the title stays: the page reads itself again. */
  onChanged: () => void;
  /** Another poster was chosen: the page and the library's cards show it. */
  onPosterChosen: () => void;
  /** Play one of the files, to see what it is. `rowKey` is the row it was pressed on. */
  onPlay: (file: TitleFile, rowKey: string) => void;
  /** The row to land on, coming back from a Play. */
  startRow?: string | null;
}

export default function FilesAndTitle({
  titleId,
  name,
  year,
  isSeries: wasSeries,
  isLocal,
  onClose,
  onDone,
  onChanged,
  onPosterChosen,
  onPlay,
  startRow,
}: Props) {
  const [files, setFiles] = useState<TitleFile[] | null>(null);
  const [view, setView] = useState<View>({ kind: 'rows' });
  const [isSeries, setIsSeries] = useState(wasSeries);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const pickingRef = useRef(false);
  /** How far Unlink on a show's row should go, being asked. */
  const [asking, setAsking] = useState<{ row: FolderRow; options: ScopeOption[] } | null>(null);
  const stopAsking = useCallback(() => setAsking(null), []);
  /** Where the ring goes when the rows come back. */
  const backTo = useRef<string | null>(null);

  const rows = useMemo(() => rowsOf(files ?? [], wasSeries), [files, wasSeries]);
  const { ref, focusKey } = useFocusGroup('menu', {
    current: rows[0] ? rowKey(rows[0].key) : SEARCH_KEY,
  });

  const reload = useCallback(
    () =>
      titleFiles(titleId)
        .then(setFiles)
        .catch(async (e: unknown) => setError(await describeFailure(e))),
    [titleId]
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  const back = useCallback(() => {
    if (view.kind === 'poster') {
      backTo.current = POSTER_KEY;
      setView({ kind: 'rows' });
    } else if (view.kind !== 'rows') {
      backTo.current = rowKey(view.row.key);
      setView({ kind: 'rows' });
    } else onClose();
  }, [view, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // The question is a window of its own, with its own Back.
      if (pickingRef.current || asking) return;
      // Backspace in a text box is a letter taken back, not Back.
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === 'Escape' || e.key === 'BrowserBack' || (e.key === 'Backspace' && !typing)) {
        e.preventDefault();
        e.stopPropagation();
        back();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [back, asking]);

  // A view takes the last one's place: the ring goes with it.
  useLayoutEffect(() => {
    if (view.kind === 'own') navFocus(OWN_NAME_KEY);
    // Cancel holds the ring until the posters are drawn (PosterChooser.tsx).
    else if (view.kind === 'poster') navFocus(POSTER_CANCEL_KEY);
    else if (view.kind === 'rows' && backTo.current) {
      navFocus(backTo.current);
      backTo.current = null;
    }
  }, [view]);
  // The rows arrive a moment after the dialog: it opens on the first.
  const landed = useRef(false);
  useLayoutEffect(() => {
    if (landed.current || rows.length === 0) return;
    landed.current = true;
    const start = rows.find((row) => row.key === startRow) ?? rows[0];
    navFocus(rowKey(start.key));
  }, [rows, startRow]);

  /** One change; then the rows again, or the page left if none are left. */
  const run = useCallback(
    async (work: () => Promise<number | null | 'stay'>, message: string, row?: FolderRow) => {
      setBusy(true);
      setError(null);
      try {
        const went = await work();
        if (went !== 'stay') {
          onDone(went);
          return;
        }
        const left = await titleFiles(titleId);
        if (left.length === 0) {
          onDone(null);
          return;
        }
        setFiles(left);
        setNote(message);
        const after = rowsOf(left, wasSeries);
        const still =
          row &&
          (after.find((r) => r.key === row.key) ?? after.find((r) => r.parentDir === row.parentDir));
        backTo.current = rowKey((still ?? after[0]).key);
        setView({ kind: 'rows' });
        onChanged();
      } catch (e) {
        setError(await describeFailure(e));
      } finally {
        setBusy(false);
      }
    },
    [titleId, wasSeries, onDone, onChanged]
  );

  const link = useCallback(
    (provider: Provider, candidate: Candidate, linkSeries: boolean) =>
      void run(async () => {
        const ids = (files ?? []).map((f) => f.file_id);
        return applyMatch(
          ids.map((id) => ({ id })),
          provider,
          candidate.providerId,
          linkSeries,
          await loadProviderKeys(),
          1,
          `manual: “${candidate.title}”${candidate.year ? ` (${candidate.year})` : ''} via ${provider}, was “${name}”` // i18n-ignore: stored
        );
      }, ''),
    [run, name, files]
  );

  const idsOf = (row: FolderRow) => row.files.map((f) => f.file_id);

  const unlink = (row: FolderRow, ids: number[]) => {
    const counted = t('library.scan.files', { n: ids.length });
    void run(
      async () => {
        await unlinkFiles(ids, unlinkReason(name));
        return 'stay';
      },
      ids.length === row.files.length
        ? t('library.files.wait', { files: counted, folder: row.folder, name })
        : t('settings.tree.waiting', { files: counted }),
      row
    );
  };

  /** On a show, how far to go is asked first, the row's own files offered first. */
  const unlinkRow = (row: FolderRow) => {
    const options = wasSeries ? scopeOptions(files ?? [], idsOf(row)) : [];
    if (options.length > 1) setAsking({ row, options });
    else unlink(row, idsOf(row));
  };

  const namesBack = (row: FolderRow) =>
    void run(
      async () => {
        await unplaceFiles(idsOf(row));
        return 'stay';
      },
      t('library.files.back', { files: t('library.scan.files', { n: row.files.length }), folder: row.folder }),
      row
    );

  const place = (row: FolderRow, plan: Placement[] | null, where: string) =>
    void run(
      async () => {
        if (plan === null) await unplaceFiles(idsOf(row));
        else await placeFiles(plan, `manual: placed by hand on “${name}”`); // i18n-ignore: stored
        return 'stay';
      },
      t('library.files.moved', { files: t('library.scan.files', { n: row.files.length }), where }),
      row
    );

  const total = files?.length ?? 0;

  const posterDone = useCallback(
    (words: string | null) => {
      setNote(
        words === null ? t('library.files.posterFailed') : t('library.files.posterChosen', { words })
      );
      if (words !== null) onPosterChosen();
      backTo.current = POSTER_KEY;
      setView({ kind: 'rows' });
    },
    [onPosterChosen]
  );

  return (
    <FocusProvider value={focusKey}>
      <div className="leave-backdrop" onClick={onClose}>
        <div
          // The poster step keeps the poster list's own wide box (ui.css).
          className={view.kind === 'poster' ? 'leave posters' : 'leave wrong-title files-title'}
          ref={ref}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={t('detail.identify')}
        >
          {error && <div className="fixmatch-error">{error}</div>}
          {view.kind === 'poster' ? (
            <PosterChooser
              titleId={titleId}
              name={name}
              cancelKey={POSTER_CANCEL_KEY}
              onChosen={posterDone}
              onCancel={back}
            />
          ) : view.kind === 'place' ? (
            <PlaceChooser
              titleId={titleId}
              show={name}
              files={view.row.files.map((f) => ({
                id: f.file_id,
                file_name: f.file_name,
                season: f.name_season,
                episode: f.name_episode,
                parsed_title: f.parsed_title,
              }))}
              verb="Move" /* i18n-ignore */
              initial={view.row.placed && view.row.season !== null ? view.row.season : 'names'}
              busy={busy}
              onPlace={(plan, where) => place(view.row, plan, where)}
              onCancel={back}
              pickingRef={pickingRef}
            />
          ) : view.kind === 'own' ? (
            <OwnTitle
              heading={view.row.folder}
              files={view.row.files}
              nameKey={OWN_NAME_KEY}
              isSeries={wasSeries}
              busy={busy}
              onCancel={back}
              onKeep={(keepName, keepYear) =>
                void run(
                  () => addWithoutMatch(idsOf(view.row), wasSeries, keepName, keepYear),
                  ''
                )
              }
            />
          ) : (
            <>
              <h2>{t('library.files.heading', { name })}</h2>
              <p className="muted">
                {files === null
                  ? t('library.files.reading')
                  : t('library.files.linked', { n: total, name, year: year ? ` (${year})` : '' })}
              </p>
              {note && <div className="detail-note">{note}</div>}
              <FocusGroup kind="panel" className="files-rows">
                {rows.map((row) => (
                  <RowItem
                    key={row.key}
                    row={row}
                    isSeries={wasSeries}
                    busy={busy}
                    onPlay={() => onPlay(row.files[0], row.key)}
                    onMove={() => setView({ kind: 'place', row })}
                    onOwn={() => setView({ kind: 'own', row })}
                    onUnlink={() => unlinkRow(row)}
                    onNamesBack={() => namesBack(row)}
                  />
                ))}
              </FocusGroup>
              <p className="muted wrong-title-note">{t('library.files.unlinkedNote')}</p>
              {!isLocal && (
                <>
                  <p className="muted files-search-head">
                    {t(wasSeries ? 'library.files.wrongShow' : 'library.files.wrongFilm')}
                  </p>
                  <section className="fixmatch">
                    <MatchSearch
                      initialQuery={name}
                      isSeries={isSeries}
                      onSeries={setIsSeries}
                      busy={busy || !total}
                      linkLabel={t('library.files.thisOne')}
                      onLink={link}
                      inputFocusKey={SEARCH_KEY}
                    />
                  </section>
                </>
              )}
              {/* Which picture the title shows everywhere: TMDB's or the one
                  beside its files (T20). A person's choice of content. */}
              {!isLocal && (
                <>
                  <p className="muted files-search-head">
                    {t('library.files.poster', { name })}
                  </p>
                  <FocusGroup kind="row" className="settings-row">
                    <FocusButton
                      focusKey={POSTER_KEY}
                      className="btn-secondary"
                      onSelect={() => setView({ kind: 'poster' })}
                    >
                      {t('library.files.choosePoster')}
                    </FocusButton>
                  </FocusGroup>
                </>
              )}
              <FocusGroup kind="row" className="settings-row wrong-title-foot">
                <FocusButton className="btn-primary files-close" onSelect={onClose}>
                  {t('common.close')}
                </FocusButton>
              </FocusGroup>
            </>
          )}
          {asking && (
            <ScopeDialog
              action="unlink"
              name={name}
              options={asking.options}
              onChoose={(option) => {
                setAsking(null);
                unlink(asking.row, option.ids);
              }}
              onCancel={stopAsking}
            />
          )}
        </div>
      </div>
    </FocusProvider>
  );
}

/**
 * The rows of the dialog. A film's files each get their own, so each shows its
 * whole path; a show keeps a row per folder and season, its files in episode
 * order (Play starts the first).
 */
function rowsOf(files: TitleFile[], isSeries: boolean): FolderRow[] {
  if (!isSeries) {
    return files.flatMap((f) => folderRows([f]).map((row) => ({ ...row, key: `file-${f.file_id}` })));
  }
  return folderRows(files).map((row) => ({
    ...row,
    files: [...row.files].sort(
      (a, b) =>
        (a.episode ?? Infinity) - (b.episode ?? Infinity) || compareText(a.file_name, b.file_name)
    ),
  }));
}

/**
 * A row's path, in a box like the search field's but greyed (it cannot be
 * edited or pressed), and its buttons beside it. A component of its own inside
 * its own group, so its controls register inside the row (GOTCHAS: a control's
 * place in the tree is where its hook runs).
 */
function RowItem({
  row,
  isSeries,
  busy,
  onPlay,
  onMove,
  onOwn,
  onUnlink,
  onNamesBack,
}: {
  row: FolderRow;
  isSeries: boolean;
  busy: boolean;
  onPlay: () => void;
  onMove: () => void;
  onOwn: () => void;
  onUnlink: () => void;
  onNamesBack: () => void;
}) {
  const path = row.files.length === 1 ? row.files[0].path : row.parentDir;
  // Where the ring lands on this row: Play, unless there is nothing to play.
  const playable = !row.files[0].missing;
  const key = rowKey(row.key);
  return (
    <FocusGroup kind="row" className="files-file" current={key}>
      <FilePath path={path}>
        {isSeries && (
          <span className="files-path-more">
            {seasonLabel(row.season)} · {t('library.scan.files', { n: row.files.length })}
          </span>
        )}
        {row.missing && <span className="files-path-more">{t('library.files.notFound')}</span>}
      </FilePath>
      <FocusButton focusKey={playable ? key : undefined} disabled={!playable} onSelect={onPlay}>
        {t('common.play')}
      </FocusButton>
      {isSeries && (
        <FocusButton disabled={busy} onSelect={onMove}>
          {t('library.files.moveSeason')}
        </FocusButton>
      )}
      <FocusButton focusKey={playable ? undefined : key} disabled={busy} onSelect={onOwn}>
        {t('library.files.ownDots')}
      </FocusButton>
      <FocusButton disabled={busy} tip={t('library.files.unlinkTip')} onSelect={onUnlink}>
        {t('library.files.unlink')}
      </FocusButton>
      {row.placed && (
        <FocusButton disabled={busy} onSelect={onNamesBack}>
          {t('library.files.namesBack')}
        </FocusButton>
      )}
    </FocusGroup>
  );
}
