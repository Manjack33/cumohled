/**
 * Manual fix-match: the safety net the strict matching threshold assumes exists.
 *
 * Refusing to guess is only defensible if correcting the refusal is easy, so
 * this is the other half of "a wrong match is worse than no match". Everything
 * the matcher declined to decide ends up here with the reason it gave, next to
 * a search box for deciding it by hand.
 *
 * Works on *groups*, not files, for the same reason matching does: a season
 * fails as a unit, and fixing twelve episodes one at a time would be enough
 * friction that nobody would do it.
 *
 * Provider keys are never held in state here — they are read from the database
 * at the moment of each search and each link. See `loadProviderKeys`.
 */
import { describeFailure } from '../metadata/reach';
import { userError, withoutQueries } from '../ui/errors';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import RemoteImg from '../ui/RemoteImg';
import FocusButton from '../ui/FocusButton';
import FocusInput from '../ui/FocusInput';
import FocusGroup from '../ui/FocusGroup';
import { useFocusLeaf } from '../ui/focusGroups';
import { navFocus } from '../ui/focusStore';
import { lineUp, MOTION_MS } from '../ui/focusScroll';
import { NamesDialog, NamesHelpButton } from './NamesHelp';
import { addWithoutMatch, findLocalPictures, listNeedsReview, recordMatch } from '../metadata/api';
import { readLocalName, shelfOf, yearTyped } from './localTitle';
import { plainReason } from './plainReason';
import { listLibraryRoots, type LibraryRoot, type MediaFile } from './api';
import {
  applyMatch,
  prepareTitle,
  groupFiles,
  groupName,
  ignoreFiles,
  loadProviderKeys,
  providerForKeys,
  searchForPerson,
  inDetailsLanguage,
  suggestCandidates,
  returnFilesToReview,
  searchableName,
  type FileGroup,
  type Provider,
} from '../metadata/match';
import type { Candidate } from '../metadata/score';
import { groupWorth, listWorthALook, worthRowKey, type WorthALookEntry } from './worthALook';
import { WorthALookSection } from './WorthALookSection';
import { PlaceDialog } from './PlaceChooser';
import {
  BESIDE_REASON,
  placeAsBeside,
  placedBeside,
  seasonLabel,
  titleFiles,
  wouldStack,
  type Beside,
  type PlaceFile,
  type Placement,
} from './placing';
import { adviceFor } from './fixAdvice';
import FileEntry from './FileEntry';
import PagedList, { ListCount } from '../ui/PagedList';
import { pageHolding, pageSlice } from '../ui/pagination';
import { usePages } from '../ui/usePages';
import { readFileWords } from './versions';
import OwnTitle from './OwnTitle';
import { useOwnForm } from './useOwnForm';
import { keepReviewOpen, reviewReopened, reviewToReopen } from './reopenReview';
import { groupsHolding, type Sent } from './scope';
import { useReviewCount } from '../metadata/reviewCount';
import { useScanStatus } from './pipeline';
import './fixmatch.css';
import { t } from '../i18n';

/** Files to be found in the queue: a group of theirs is opened and looked up at once. */
export type IdentifyRequest = Sent;

interface Props {
  /** The section's heading, written in Settings, whose search looks for it there. */
  heading: string;
  /**
   * Reload library data after anything is written, and report what happened.
   * Reporting upward rather than keeping a status line here means there is
   * exactly one message on screen — two independent ones drift apart and end
   * up contradicting each other.
   */
  onChanged: (message: string) => Promise<void>;
  /**
   * Changes whenever the queue was altered from outside this component (a
   * rescan, say): the list is re-read and any open row is closed, as its
   * group may be gone.
   */
  reloadToken?: number;
  /** Set to take the person to a file's group; `onIdentified` once done. */
  identify?: IdentifyRequest | null;
  onIdentified?: () => void;
  /** Play one of the queue's files, to see what it is. */
  onPlay: (file: MediaFile) => void;
  /** Whether the list is shown; kept by Settings while its sections change. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** "Rescan items": the waiting files read and matched again. */
  rescan: { running: boolean; disabled: boolean; start: () => void };
}

/**
 * Upper bound on the queue.
 *
 * A cap is unavoidable — the alternative is an unbounded IPC payload — but it
 * now applies to *review candidates* rather than to the file table as a whole,
 * so a library of any size has to have this many unresolved files before
 * anything is hidden.
 */
const QUEUE_LIMIT = 2000;

/** The list's name: starts the bar's focus keys, and its page size is kept under it. */
const LIST = 'fixmatch';

/** The bar's show/hide button, where focus lands when Settings opens on the queue. */
export const REVIEW_LIST_KEY = `${LIST}-toggle`;

/** Likeliest titles offered as one-press choices. */
const SUGGESTIONS_SHOWN = 2;

/** Files of a group listed before "and more" is pressed. */
const FILES_SHOWN = 8;

const playKey = (file: MediaFile) => `fixmatch-play:${file.id}`;
const ownKey = (file: MediaFile) => `fixmatch-own:${file.id}`;
const OWN_NAME_KEY = 'fixmatch-own-name';

/** The queue's groups still to be decided, in the order listed. */
function pendingGroups(files: MediaFile[], roots: LibraryRoot[]): FileGroup[] {
  // The queue's rows are exactly the work plus the ignored files — the backend
  // decides what counts as work (lifecycle::NEEDS_ATTENTION), so this only
  // separates the two.
  return groupFiles(
    files.filter((f) => f.match_status !== 'ignored'),
    { includeUntitled: true, roots }
  );
}

/** A group's row, so the ring can be put on it. */
const rowKey = (group: FileGroup) => `fixmatch-row:${group.key}`;

export default function FixMatch({
  heading,
  onChanged,
  reloadToken = 0,
  identify = null,
  onIdentified,
  onPlay,
  open: listOpen,
  onOpen,
  rescan,
}: Props) {
  const [files, setFiles] = useState<MediaFile[]>([]);
  const [worth, setWorth] = useState<WorthALookEntry[]>([]);
  /** The library folders, by which a show's folder is one row; read with the queue. */
  const [roots, setRoots] = useState<LibraryRoot[]>([]);
  const [kept] = useState(reviewToReopen);
  useEffect(reviewReopened, []);
  const [openKey, setOpenKey] = useState<string | null>(kept?.item ?? null);
  /** The queue has been read once: until then its page is left as it was. */
  const [loaded, setLoaded] = useState(false);
  const seenToken = useRef(reloadToken);
  const [showIgnored, setShowIgnored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * "Link as…", or a plain link that would stack on episodes another group
   * already has (#14): the show is fetched and stored, and the person says
   * where the files go before anything is linked.
   */
  const [placing, setPlacing] = useState<{
    group: FileGroup;
    titleId: number;
    show: string;
    provider: Provider;
    question?: string;
  } | null>(null);
  /** The show is being fetched for a link: a second press waits. */
  const preparing = useRef(false);

  // Loaded here rather than handed down, because this is the only screen that
  // wants these rows and it wants exactly them.
  const reload = useCallback(async () => {
    try {
      const [queue, toLook, folders] = await Promise.all([
        listNeedsReview(QUEUE_LIMIT),
        listWorthALook(),
        listLibraryRoots(),
      ]);
      const read = folders ?? [];
      setRoots(read);
      setFiles(queue);
      setWorth(toLook);
      setLoaded(true);
      return { queue, roots: read };
    } catch (e) {
      setError(userError(e));
      return null;
    }
  }, []);

  // The heading's count is always in sight: read again when the app's count of
  // waiting files moves, and when a scan ends. Not as one starts: a rescan has
  // by then taken the files out of the queue to read them again.
  const waitingFiles = useReviewCount();
  const idle = useScanStatus() === null;
  const wasIdle = useRef(idle);
  useEffect(() => {
    const ended = idle && !wasIdle.current;
    wasIdle.current = idle;
    if (ended) void reload();
  }, [idle, reload]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    // Rows opened before the queue changed may no longer exist.
    if (seenToken.current !== reloadToken) {
      seenToken.current = reloadToken;
      setOpenKey(null);
    }
  }, [reload, reloadToken, waitingFiles]);

  const pending = useMemo(() => pendingGroups(files, roots), [files, roots]);
  const keys = useMemo(() => pending.map((g) => g.key), [pending]);
  const { page, setPage, size, setSize } = usePages(LIST, keys, loaded, kept);
  const shown = useMemo(() => pageSlice(pending, page, size), [pending, page, size]);
  /** The group sent here to be identified: it takes the ring and searches. */
  const [sent, setSent] = useState<{
    key: string;
    request: IdentifyRequest;
    /** The other groups holding files sent with it, in words. */
    others: string[];
  } | null>(null);
  /** The groups of files sent here together, when they make more than one. */
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!identify) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload().then((read) => {
      if (!live || !read) return;
      const groups = pendingGroups(read.queue, read.roots);
      const { at, others } = groupsHolding(groups, identify);
      setPicked(new Set(others.length > 0 ? [at, ...others].map((i) => groups[i].key) : []));
      if (at >= 0) {
        setPage(pageHolding(at, size));
        setOpenKey(groups[at].key);
        setSent({
          key: groups[at].key,
          request: identify,
          others: others.map((i) =>
            t('library.fix.pickedItem', { name: groupName(groups[i]), page: pageHolding(i, size) })
          ),
        });
      }
      onIdentified?.();
    });
    return () => {
      live = false;
    };
  }, [identify, reload, setPage, size, onIdentified]);
  /** The dialog behind the "i" in the bar. */
  const [namesOpen, setNamesOpen] = useState(false);
  const closeNames = useCallback(() => setNamesOpen(false), []);

  const worthGroups = useMemo(() => groupWorth(worth), [worth]);

  const ignored = useMemo(
    () => groupFiles(files.filter((f) => f.match_status === 'ignored')),
    [files]
  );

  /** Everything waiting for a person; ignored files are not. */
  const waiting = pending.length + worthGroups.length;
  const listed = waiting > 0 || ignored.length > 0;
  // Few, and not paged: over the first page.
  const worthShown = page === 1 && worthGroups.length > 0;

  /**
   * Set when a group was dealt with: its row goes, and the ring with it. By
   * remote the next group is what comes next, so the ring goes there, as the
   * list is drawn.
   */
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    if (worthShown) navFocus(worthRowKey(worthGroups[0]));
    else if (shown.length > 0) navFocus(rowKey(shown[0]));
    else if (listed) navFocus(REVIEW_LIST_KEY);
  }, [shown, worthGroups, worthShown, listed]);

  const run = useCallback(
    /** `stay`: the group keeps other files, so it stays open with the ring on it. */
    async (work: () => Promise<string>, stay?: FileGroup) => {
      setBusy(true);
      setError(null);
      try {
        const message = await work();
        refocus.current = !stay;
        // Re-read the queue here, then let Settings update the count and show
        // the message. Both have to happen: this component owns the list and
        // Settings owns the number beside the button that opens it.
        const read = await reload();
        // A group that stays may have moved to another page.
        if (stay && read) {
          const at = pendingGroups(read.queue, read.roots).findIndex((g) => g.key === stay.key);
          if (at >= 0) setPage(pageHolding(at, size));
        }
        await onChanged(message);
        if (stay) navFocus(rowKey(stay));
        else setOpenKey(null);
      } catch (e) {
        // Nothing left the queue, or it is unknown what did: the ring stays.
        refocus.current = false;
        setError(await describeFailure(e));
      } finally {
        setBusy(false);
      }
    },
    [onChanged, reload, setPage, size]
  );

  const linkPlaced = (
    to: NonNullable<typeof placing>,
    plan: Placement[] | null,
    where: string
  ) =>
    void run(async () => {
      const ids = to.group.files.map((f) => f.id);
      await recordMatch(ids, to.titleId, 1, `manual: “${to.show}” via ${to.provider}` /* i18n-ignore */, plan ?? undefined);
      setPlacing(null);
      return t('library.fix.linkedTo', {
        files: t('library.scan.files', { n: ids.length }),
        show: to.show,
        where: plan ? `, ${where}` : '',
      });
    });

  const allFine = loaded && !listed;

  // The heading and what it is about are plain, as the other sections are;
  // only the list and its bar are framed.
  return (
    <>
      <h2>
        {heading}
        {waiting > 0 && (
          <>
            {' '}
            <ListCount text="library.fix.count" n={waiting} />
          </>
        )}
      </h2>
      <p className="settings-intro">
        {t(allFine ? 'library.fix.allFine' : 'settings.attention.intro')}
      </p>

      {error && (
        <div className="fixmatch-error" onClick={() => setError(null)}>
          {error}
        </div>
      )}

      {listed && (
        <FocusGroup kind="panel" className="fixmatch">
          <PagedList
            name={LIST}
            total={pending.length}
            size={size}
            onSize={(to) => setSize(to, openKey)}
            actions={
              <>
                {waiting > 0 && (
                  <FocusButton disabled={rescan.disabled} onSelect={rescan.start}>
                    {t(rescan.running ? 'library.rescan.running' : 'library.rescan.button')}
                  </FocusButton>
                )}
                <NamesHelpButton onOpen={() => setNamesOpen(true)} />
              </>
            }
            page={page}
            onPage={(to) => {
              // An open row stays behind on its page.
              setOpenKey(null);
              setSent(null);
              setPage(to);
            }}
            open={listOpen}
            onOpen={onOpen}
          >
            {/* First: Down from the bar lands on it, and there are few. */}
            {worthShown && (
              <WorthALookSection groups={worthGroups} busy={busy} run={(work) => void run(work)} />
            )}
            {shown.map((group) => (
              <GroupRow
                key={group.key}
                group={group}
                busy={busy}
                open={openKey === group.key}
                identify={sent?.key === group.key ? sent.request : null}
                pickedNote={
                  sent?.key === group.key && sent.others.length > 0
                    ? t('library.fix.pickedHere', { others: sent.others.join(', ') })
                    : picked.has(group.key)
                      ? t('library.fix.pickedAlso')
                      : null
                }
                onToggle={() => {
                  setSent(null);
                  setOpenKey(openKey === group.key ? null : group.key);
                }}
                onLink={(provider, candidate, isSeries) =>
                  void (async () => {
                    // A show first asks whether these would stack on episodes a
                    // differently named group already has (#14); every other link
                    // is the one press it always was.
                    if (isSeries) {
                      // Not `busy`: that disables the button under the ring, and the
                      // ring would have nowhere to come back to from the question.
                      if (preparing.current) return;
                      preparing.current = true;
                      setError(null);
                      try {
                        const titleId = await prepareTitle(provider, candidate.providerId, true, await loadProviderKeys());
                        const stack = wouldStack(placeFilesOf(group), await titleFiles(titleId));
                        if (stack.count > 0) {
                          setPlacing({
                            group,
                            titleId,
                            show: candidate.title,
                            provider,
                            question: t(
                              stack.seasons.length === 1 ? 'library.fix.stackOne' : 'library.fix.stackMany',
                              {
                                seasons: stack.seasons
                                  .map(seasonLabel)
                                  .reduce((first, second) => t('common.and', { first, second })),
                                episodes: t('library.fix.theseEpisodes', { n: stack.count }),
                              }
                            ),
                          });
                          return;
                        }
                      } catch (e) {
                        setError(await describeFailure(e));
                        return;
                      } finally {
                        preparing.current = false;
                      }
                    }
                    await run(async () => {
                      await applyMatch(
                        group.files,
                        provider,
                        candidate.providerId,
                        isSeries,
                        await loadProviderKeys(),
                        // A hand-picked title is authoritative, so there is no score to
                        // record. The reason keeps it auditable: a manual link stays
                        // distinguishable from one the scorer made.
                        1,
                        manualReason(candidate, provider)
                      );
                      return t('library.fix.linkedShort', {
                        files: t('library.scan.files', { n: group.files.length }),
                        title: candidate.title,
                      });
                    });
                  })()
                }
                onLinkAs={(provider, candidate) =>
                  void (async () => {
                    if (preparing.current) return;
                    preparing.current = true;
                    setError(null);
                    try {
                      const titleId = await prepareTitle(provider, candidate.providerId, true, await loadProviderKeys());
                      setPlacing({ group, titleId, show: candidate.title, provider });
                    } catch (e) {
                      setError(await describeFailure(e));
                    } finally {
                      preparing.current = false;
                    }
                  })()
                }
                onSameAgain={(to) =>
                  void run(async () => {
                    await placeAsBeside(group.files.map((f) => f.id));
                    return t('library.fix.linkedBeside', {
                      files: t('library.scan.files', { n: group.files.length }),
                      title: to.title,
                      season: seasonLabel(to.season),
                    });
                  })
                }
                onPlay={(file) => {
                  keepReviewOpen({ item: group.key, page });
                  onPlay(file);
                }}
                onOwn={(file, name, year) =>
                  void run(async () => {
                    await addWithoutMatch([file.id], group.isSeries, name, year);
                    void findLocalPictures().catch((e: unknown) => console.warn('local pictures:', e));
                    return t('library.fix.added', { name, shelf: shelfOf(group.isSeries) });
                  }, group.files.length > 1 ? group : undefined)
                }
                onIgnore={() =>
                  void run(async () => {
                    await ignoreFiles(group.files);
                    return t('library.fix.ignored', { files: t('library.scan.files', { n: group.files.length }) });
                  })
                }
                onKeep={(name, year, isSeries) =>
                  void run(async () => {
                    await addWithoutMatch(
                      group.files.map((f) => f.id),
                      isSeries,
                      name,
                      year
                    );
                    // Its picture: one beside the files, else a frame from the file.
                    // In the background; the next visit to the shelf shows it.
                    void findLocalPictures().catch((e: unknown) => console.warn('local pictures:', e));
                    return t('library.fix.added', { name, shelf: shelfOf(isSeries) });
                  })
                }
              />
            ))}

            {ignored.length > 0 && (
              <div className="fixmatch-ignored">
                <FocusButton onSelect={() => setShowIgnored((v) => !v)}>
                  {t(showIgnored ? 'library.fix.hideIgnored' : 'library.fix.showIgnored', { n: ignored.length })}
                </FocusButton>
                {showIgnored &&
                  ignored.map((group) => (
                    <div key={group.key} className="fixmatch-row ignored">
                      <div className="fixmatch-summary">
                        <div className="fixmatch-title">
                          {groupName(group)}
                          {group.year ? ` (${group.year})` : ''}
                          <span className="muted"> · {t('library.scan.files', { n: group.files.length })}</span>
                        </div>
                      </div>
                      <FocusButton
                        disabled={busy}
                        onSelect={() =>
                          void run(async () => {
                            await returnFilesToReview(group.files);
                            return t('library.fix.restored', {
                              files: t('library.scan.files', { n: group.files.length }),
                            });
                          })
                        }
                      >
                        {t('library.fix.unignore')}
                      </FocusButton>
                    </div>
                  ))}
              </div>
            )}
          </PagedList>

          {placing && (
            <PlaceDialog
              titleId={placing.titleId}
              show={placing.show}
              files={placeFilesOf(placing.group)}
              busy={busy}
              question={placing.question}
              onClose={() => setPlacing(null)}
              onSecondCopies={() => linkPlaced(placing, null, '')}
              onPlace={(plan, where) => linkPlaced(placing, plan, where)}
            />
          )}

          {namesOpen && <NamesDialog onClose={closeNames} />}
        </FocusGroup>
      )}
    </>
  );
}

/** A file of a group: what it is, its path, Play, and in a group of several its own title. */
function FileLine({
  file,
  busy,
  onPlay,
  onOwn,
}: {
  file: MediaFile;
  busy: boolean;
  onPlay: () => void;
  onOwn?: () => void;
}) {
  // Read when the row is drawn: only an opened group's files are.
  const [words, setWords] = useState('');
  const { id, path, size_bytes } = file;
  useEffect(() => {
    let live = true;
    void readFileWords({ file_id: id, path, size_bytes }).then((w) => live && setWords(w));
    return () => {
      live = false;
    };
  }, [id, path, size_bytes]);
  return (
    <FileEntry words={words} path={path} missing={file.missing} playKey={playKey(file)} onPlay={onPlay}>
      {onOwn && (
        <FocusButton focusKey={ownKey(file)} disabled={busy} tip={t('library.files.ownTip')} onSelect={onOwn}>
          {t('library.files.ownDots')}
        </FocusButton>
      )}
    </FileEntry>
  );
}

/**
 * The summary is the row's own control: it expands the group. Focusable in
 * its own right rather than as a button, because it carries the title and the
 * refusal reason and needs to read as a row, not a control strip. A component
 * of its own, so it registers inside the row's area, before the panel.
 */
function RowSummary({
  group,
  open,
  onToggle,
  advice,
  reason,
  identify,
}: {
  group: FileGroup;
  open: boolean;
  onToggle: () => void;
  advice: string;
  reason: string;
  /** Sent here to be identified: the ring and the view come to the row. */
  identify: IdentifyRequest | null;
}) {
  const {
    ref: summaryRef,
    focused: summaryFocused,
    navProps,
  } = useFocusLeaf<HTMLDivElement>({ focusKey: rowKey(group), onSelect: onToggle });

  // Opened by remote, what opened is below the row and was left off screen
  // (TV-FEEL N8): the opened row goes where the one scroll rule puts an area
  // (focusScroll.ts), once it is drawn.
  useLayoutEffect(() => {
    const summary = summaryRef.current;
    const row = summary?.parentElement;
    if (open && summary && row) lineUp(row, summary, MOTION_MS);
  }, [open, summaryRef]);

  // A frame later: a row new to the list has its areas registered by then.
  const key = rowKey(group);
  useEffect(() => {
    if (!identify) return;
    const frame = requestAnimationFrame(() => {
      const summary = summaryRef.current;
      const row = summary?.parentElement;
      navFocus(key);
      if (summary && row) lineUp(row, summary, MOTION_MS);
    });
    return () => cancelAnimationFrame(frame);
  }, [identify, key, summaryRef]);

  return (
    <div
      ref={summaryRef}
      className={`fixmatch-summary ${summaryFocused ? 'focused' : ''}`}
      onClick={onToggle}
      role="button"
      {...navProps}
      tabIndex={0}
    >
      <div className="fixmatch-title">
        {groupName(group)}
        {group.year ? ` (${group.year})` : ''}
        <span className="muted">
          {' '}
          · {t('library.scan.files', { n: group.files.length })} ·{' '}
          {t(group.isSeries ? 'library.fix.series' : 'library.fix.movie')}
        </span>
      </div>
      <div className="fixmatch-advice">{advice}</div>
      <div className="fixmatch-reason">{plainReason(reason)}</div>
    </div>
  );
}

function GroupRow({
  group,
  busy,
  open,
  onToggle,
  onLink,
  onLinkAs,
  onSameAgain,
  onIgnore,
  onKeep,
  onPlay,
  onOwn,
  identify,
  pickedNote,
}: {
  group: FileGroup;
  busy: boolean;
  open: boolean;
  /** Sent here to be identified. */
  identify: IdentifyRequest | null;
  /** Said when files sent here together are in several groups. */
  pickedNote: string | null;
  onToggle: () => void;
  onLink: (provider: Provider, candidate: Candidate, isSeries: boolean) => void;
  /** A show: choose the season and numbers before linking (#14). */
  onLinkAs: (provider: Provider, candidate: Candidate) => void;
  /** A new file beside hand-placed ones: where they went. */
  onSameAgain: (to: Beside) => void;
  onIgnore: () => void;
  /** Keep the group as a title of its own, under this name, year and kind. */
  onKeep: (name: string, year: number | null, isSeries: boolean) => void;
  onPlay: (file: MediaFile) => void;
  /** One file of the group made a title of its own. */
  onOwn: (file: MediaFile, name: string, year: number | null) => void;
}) {
  const [allFiles, setAllFiles] = useState(false);
  /** The file whose "its own title" form is up. */
  const [own, setOwn] = useState<MediaFile | null>(null);
  const cancelOwn = useCallback(() => {
    setOwn(null);
    if (own) requestAnimationFrame(() => navFocus(ownKey(own)));
  }, [own]);
  useOwnForm(own !== null, OWN_NAME_KEY, cancelOwn);
  const [isSeries, setIsSeries] = useState(group.isSeries);
  const besidePlaced = group.files.some((f) => f.match_reason === BESIDE_REASON);
  const [beside, setBeside] = useState<Beside | null>(null);
  useEffect(() => {
    if (!open || !besidePlaced) return;
    let cancelled = false;
    placedBeside(group.files.map((f) => f.id))
      .then((b) => !cancelled && setBeside(b))
      .catch((e: unknown) => console.warn('placed beside:', e));
    return () => {
      cancelled = true;
    };
  }, [open, besidePlaced, group.files]);
  // Reasons are genuinely diagnostic — "title 78%, year off by 2" tells you
  // exactly what happened. What they do not do is tell a first-time user what
  // to *do*, and the queue only works if people act on it. So each one gets a
  // plain sentence in front of it, and its facts underneath in plain words
  // (`plainReason`; the advice still matches on the scorer's own wording).
  const reason = group.untitled
    ? 'no title in the file name or its folders' // i18n-ignore: said by plainReason
    : withoutQueries(group.files.find((f) => f.match_reason)?.match_reason ?? 'not matched yet'); // i18n-ignore: said by plainReason
  const advice = group.untitled
    ? t('library.fix.advice.untitled')
    : adviceFor(reason);


  return (
    <FocusGroup kind="panel" className={`fixmatch-row ${open ? 'open' : ''}`}>
      <RowSummary
        group={group}
        open={open}
        onToggle={onToggle}
        advice={advice}
        reason={reason}
        identify={identify}
      />
      {pickedNote && (
        <div className="fixmatch-picked" role="status">
          {pickedNote}
        </div>
      )}

      {open && (
        <div className="fixmatch-panel">
          <FocusGroup kind="panel" className="files-rows">
            {(allFiles ? group.files : group.files.slice(0, FILES_SHOWN)).map((file) =>
              own?.id === file.id ? (
                <OwnTitle
                  key={file.id}
                  heading={file.file_name}
                  files={[file]}
                  nameKey={OWN_NAME_KEY}
                  isSeries={group.isSeries}
                  busy={busy}
                  onCancel={cancelOwn}
                  onKeep={(name, year) => onOwn(file, name, year)}
                />
              ) : (
                <FileLine
                  key={file.id}
                  file={file}
                  busy={busy}
                  onPlay={() => onPlay(file)}
                  onOwn={group.files.length > 1 ? () => setOwn(file) : undefined}
                />
              )
            )}
            {!allFiles && group.files.length > FILES_SHOWN && (
              <FocusButton onSelect={() => setAllFiles(true)}>
                {t('library.fix.andMore', { n: group.files.length - FILES_SHOWN })}
              </FocusButton>
            )}
          </FocusGroup>

          {/* New beside files placed by hand (#14): one press puts them
              where the others went, instead of where their names say. */}
          {beside && (
            <FocusGroup kind="row" className="settings-row fixmatch-beside">
              <span>
                {t('library.fix.beside', {
                  title: beside.title,
                  season: seasonLabel(beside.season),
                })}
              </span>
              <FocusButton className="primary" disabled={busy} onSelect={() => onSameAgain(beside)}>
                {t('library.fix.same')}
              </FocusButton>
            </FocusGroup>
          )}

          <Suggested
            group={group}
            busy={busy}
            linkLabel={t('lists.place.link', { n: group.files.length })}
            onLink={onLink}
            onLinkAs={onLinkAs}
          />

          {/* One field for everything typed: search the databases with the
              name, or keep it as a title of its own (a home video, a fan
              edit) with no lookup. Kind follows the Movie / TV series button. */}
          <h3 className="fixmatch-manual-head">{t('library.fix.manual')}</h3>
          <MatchSearch
            // Files read again can rename their group: the box follows.
            key={`${groupName(group)}:${group.year ?? ''}`}
            initialQuery={group.untitled ? searchableName(group.title) : groupName(group)}
            initialYear={group.year ? String(group.year) : ''}
            isSeries={isSeries}
            onSeries={setIsSeries}
            searchNow={identify}
            busy={busy}
            linkLabel={t('lists.place.link', { n: group.files.length })}
            onLink={onLink}
            onLinkAs={onLinkAs}
            onKeep={(name, year) => onKeep(name, year, isSeries)}
            extra={
              <FocusButton disabled={busy} tip={t('library.fix.ignoreTip')} onSelect={onIgnore}>
                {t('library.fix.ignoreThese')}
              </FocusButton>
            }
          />
        </div>
      )}
    </FocusGroup>
  );
}

/**
 * The search half of fixing a match: a name, Movie or TV series, Search, and
 * what the provider answered, each with its own Link. Shared by Needs
 * attention and the title page's "Identify / Edit metadata" (FilesAndTitle.tsx), so both
 * follow the same rule: nothing is linked but the entry a person picks.
 */
/** The search box and its buttons: Right from the box is Movie / TV series, Down the results. */
function SearchRow({ children }: { children: ReactNode }) {
  return (
    <FocusGroup kind="row" className="fixmatch-search">
      {children}
    </FocusGroup>
  );
}

export function MatchSearch({
  initialQuery,
  initialYear = '',
  onKeep,
  isSeries,
  onSeries,
  busy,
  linkLabel,
  onLink,
  extra,
  inputFocusKey,
  onLinkAs,
  searchNow,
}: {
  initialQuery: string;
  /** With `onKeep`: the year offered for a title kept without a match. */
  initialYear?: string;
  /**
   * Adds a "keep without a match" button that uses the same name field (and a
   * year field): nothing is looked up, the name is the person's own.
   */
  onKeep?: (name: string, year: number | null) => void;
  isSeries: boolean;
  onSeries: (isSeries: boolean) => void;
  busy: boolean;
  linkLabel: string;
  onLink: (provider: Provider, candidate: Candidate, isSeries: boolean) => void;
  /** Needs attention: a show's result also offers `Link as…` (#14). */
  onLinkAs?: (provider: Provider, candidate: Candidate) => void;
  /** More controls at the end of the search row (Ignore these). */
  extra?: ReactNode;
  /** The search box's, for a dialog that opens on it. */
  inputFocusKey?: string;
  /** Each new value runs the search without a press. */
  searchNow?: object | null;
}) {
  // An untitled group is named after its file; searched as it is, "F1 [2025]"
  // sent its brackets and year to the provider as words (T13).
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Candidate[] | null>(null);
  /**
   * The provider and kind that produced `results`. A provider id is only
   * meaningful for the endpoint it came from, so linking must use these rather
   * than the live controls: toggling "TV series" after a search and then
   * linking would otherwise look up a TV id against the movie endpoint and
   * store whatever came back.
   */
  const [used, setUsed] = useState<{ provider: Provider; isSeries: boolean } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [year, setYear] = useState(initialYear);
  const [keepError, setKeepError] = useState<string | null>(null);
  const keep = () => {
    const read = readLocalName(query, year);
    if (typeof read === 'string') {
      setKeepError(read);
      return;
    }
    setKeepError(null);
    onKeep?.(read.name, read.year);
  };

  // A second press while a search runs is ignored here, not by `disabled`: a
  // disabled button under the ring sends the ring to "Ignore these".
  const searchingRef = useRef(false);
  const search = useCallback(async () => {
    if (searchingRef.current) return;
    searchingRef.current = true;
    setSearching(true);
    setSearchError(null);
    try {
      const keys = await loadProviderKeys();
      const provider = providerForKeys(keys);
      if (!provider) {
        setResults(null);
        setSearchError(t('library.reason.noKey'));
        return;
      }
      // The year is deliberately not passed. The parsed year is often the very
      // thing that made the automatic match fail, so filtering by it here would
      // hide the entry being searched for.
      const found = await searchForPerson(provider, keys, query.trim(), isSeries);
      setResults(found);
      setUsed({ provider, isSeries });
    } catch (e) {
      setSearchError(await describeFailure(e));
    } finally {
      searchingRef.current = false;
      setSearching(false);
    }
  }, [query, isSeries]);

  const latestSearch = useRef(search);
  useEffect(() => {
    latestSearch.current = search;
  });
  useEffect(() => {
    if (searchNow) void latestSearch.current();
  }, [searchNow]);

  return (
    <>
      <SearchRow>
        <FocusInput
          focusKey={inputFocusKey}
          className="fixmatch-input"
          value={query}
          onChange={setQuery}
          onEnter={() => void search()}
          placeholder={t('library.fix.searchPlaceholder')}
        />
        {/* Both kinds in sight, the chosen one marked: buttons rather than a
            checkbox, which is a poor target for a remote. */}
        <FocusButton className={isSeries ? '' : 'chosen'} onSelect={() => onSeries(false)}>
          {t('library.fix.movieChoice')}
        </FocusButton>
        <FocusButton className={isSeries ? 'chosen' : ''} onSelect={() => onSeries(true)}>
          {t('library.fix.tvSeries')}
        </FocusButton>
        <FocusButton
          className="primary"
          disabled={!query.trim()}
          tip={t('library.fix.searchTip')}
          onSelect={() => void search()}
        >
          {t(searching ? 'library.fix.searching' : 'common.nav.search')}
        </FocusButton>
        {onKeep && (
          <FocusInput
            className="fixmatch-input fixmatch-year"
            value={year}
            onChange={(v) => setYear(yearTyped(v))}
            placeholder={t('detail.year')}
          />
        )}
        {onKeep && (
          <FocusButton disabled={busy} tip={t('library.fix.addWithoutTip')} onSelect={keep}>
            {t('library.fix.addWithout')}
          </FocusButton>
        )}
        {extra}
      </SearchRow>
      {keepError && <div className="fixmatch-error">{keepError}</div>}

      {searchError && <div className="fixmatch-error">{searchError}</div>}

      {results && results.length === 0 && (
        <p className="muted">{t('library.fix.noResults')}</p>
      )}

      {results && results.length > 0 && used && (
        <>
          {/* Which source answered is load-bearing, not decoration: IMDb's
              list has no pictures and no plot. */}
          <div className="fixmatch-source">
            <span className="provider-pill on">{used.provider}</span>
            <span>
              {t(used.isSeries ? 'library.fix.resultsSeries' : 'library.fix.resultsMovie', {
                n: results.length,
              })}
            </span>
          </div>
          <FocusGroup kind="panel" className="fixmatch-results">
            {results.map((candidate) => (
              <CandidateCard
                key={candidate.providerId}
                candidate={candidate}
                provider={used.provider}
                isSeries={used.isSeries}
                busy={busy}
                linkLabel={linkLabel}
                onLink={onLink}
                onLinkAs={onLinkAs}
              />
            ))}
          </FocusGroup>
        </>
      )}
    </>
  );
}

/** One title the provider offered: picture, name, year, and the way to link it. */
function CandidateCard({
  candidate,
  provider,
  isSeries,
  busy,
  linkLabel,
  onLink,
  onLinkAs,
}: {
  candidate: Candidate;
  provider: Provider;
  isSeries: boolean;
  busy: boolean;
  linkLabel: string;
  onLink: (provider: Provider, candidate: Candidate, isSeries: boolean) => void;
  onLinkAs?: (provider: Provider, candidate: Candidate) => void;
}) {
  return (
    <div className="fixmatch-candidate">
      {candidate.posterUrl ? (
        <RemoteImg src={candidate.posterUrl} />
      ) : (
        <div className="poster-placeholder">{t('common.noPoster')}</div>
      )}
      <div className="fixmatch-candidate-text">
        <div className="fixmatch-candidate-name">
          {candidate.title}
          {candidate.year ? ` (${candidate.year})` : ''}
        </div>
        {candidate.overview && <p className="fixmatch-candidate-overview">{candidate.overview}</p>}
      </div>
      {onLinkAs && isSeries ? (
        // Two buttons side by side are a row (GOTCHAS).
        <FocusGroup kind="row" className="fixmatch-link-as">
          <FocusButton className="primary" disabled={busy} onSelect={() => onLink(provider, candidate, isSeries)}>
            {linkLabel}
          </FocusButton>
          <FocusButton
            disabled={busy}
            label={t('library.fix.linkAsLabel', { title: candidate.title })}
            onSelect={() => onLinkAs(provider, candidate)}
          >
            {t('library.fix.linkAs')}
          </FocusButton>
        </FocusGroup>
      ) : (
        <FocusButton className="primary" disabled={busy} onSelect={() => onLink(provider, candidate, isSeries)}>
          {linkLabel}
        </FocusButton>
      )}
    </div>
  );
}

/**
 * The two likeliest titles for an opened group, one press from linked. Asked
 * for only when the row is opened (one to three requests to the provider), and
 * kept while the row stays on screen. Links nothing by itself.
 */
function Suggested({
  group,
  busy,
  linkLabel,
  onLink,
  onLinkAs,
}: {
  group: FileGroup;
  busy: boolean;
  linkLabel: string;
  onLink: (provider: Provider, candidate: Candidate, isSeries: boolean) => void;
  onLinkAs: (provider: Provider, candidate: Candidate) => void;
}) {
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'done'; provider: Provider | null; candidates: Candidate[] } | { status: 'failed' }
  >({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const keys = await loadProviderKeys();
        const found = await suggestCandidates(group, keys);
        const shown = await inDetailsLanguage(
          found.provider,
          keys,
          found.candidates.slice(0, SUGGESTIONS_SHOWN),
          group.isSeries
        );
        if (!cancelled) setState({ status: 'done', provider: found.provider, candidates: shown });
      } catch (e) {
        console.warn('suggestions:', e);
        if (!cancelled) setState({ status: 'failed' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [group]);

  if (state.status === 'failed') return null;
  if (state.status === 'loading') return <p className="muted">{t('library.fix.suggestLoading')}</p>;
  if (!state.provider || state.candidates.length === 0) return null;
  const provider = state.provider;
  return (
    <>
      <p className="muted fixmatch-suggest-head">{t('library.fix.suggested')}</p>
      <FocusGroup kind="panel" className="fixmatch-results">
        {state.candidates.map((candidate) => (
          <CandidateCard
            key={candidate.providerId}
            candidate={candidate}
            provider={provider}
            isSeries={group.isSeries}
            busy={busy}
            linkLabel={linkLabel}
            onLink={onLink}
            onLinkAs={onLinkAs}
          />
        ))}
      </FocusGroup>
    </>
  );
}

/** A queue group's files as "Where do these go?" reads them. */
function placeFilesOf(group: FileGroup): PlaceFile[] {
  return group.files.map((f) => ({
    id: f.id,
    file_name: f.file_name,
    season: f.parsed_season,
    episode: f.parsed_episode,
    parsed_title: f.parsed_title,
  }));
}

const manualReason = (candidate: Candidate, provider: Provider) =>
  `manual: “${candidate.title}”${candidate.year ? ` (${candidate.year})` : ''} via ${provider}`; // i18n-ignore: stored
