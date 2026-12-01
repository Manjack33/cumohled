/**
 * What a brand-new library looks like.
 *
 * This replaces a single sentence that said "Add a folder in Settings" and then
 * left the user to find Settings, find the right section among eight, and work
 * out on their own that a TMDB key exists at all. That sentence named a
 * destination without being one, which on a first run is the difference between
 * an app that works and an app that appears not to.
 *
 * So the two things a new library actually needs are *here*, as controls, in
 * the order they matter: a folder, then a key. Everything else the app decides
 * or discovers by itself, and none of it is worth a step.
 *
 * It is deliberately not a wizard that must be completed. Adding a folder is
 * enough to get a working library, the key can wait, and both are editable
 * afterwards in Settings — so nothing here is a gate, and there is no way to
 * get stuck part-way through.
 *
 * A released build carries Skrin's own TMDB key (builtinKey.ts), and there
 * the key step is gone: a folder is the one thing left to ask. A build from
 * source has no key, and keeps the step, since without it films and shows
 * stay unidentified.
 *
 * One more step since 2026-10-02, answered in a press: where Skrin will be
 * watched (TV mode — big text and full screen, which screen switching
 * needs), asked first so the rest is already readable from a sofa. Not
 * asked where Skrin has no window (Android): there it is always the TV.
 *
 * A quiet line under the lede since round 11 (Discussion #9): "Keep everything
 * on this computer", a page of its own with Use it / Back (PRIVATE-MODE.md
 * §2, wording a). Not a step: most people never press it. With it on, the
 * TMDB key step goes, since no key would be used.
 *
 * Scan hands over to the setup pages (`SetupPages.tsx`) at once rather than
 * waiting for the scan to end: the questions that can wait for a library are
 * asked while it is being read.
 */
import { userError } from './errors';
import { scanStageWords } from '../library/scanWords';
import { useCallback, useEffect, useState } from 'react';
import { openLink } from './links';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import FocusInput from './FocusInput';
import ChoiceRow from './ChoiceRow';
import { setTvMode, TV_MODE_KEY } from './tv';
import { useCapabilities } from '../capabilities';
import { ALL_ARROWS, useNavGroup } from './focusGroups';
import { navFocus, useLanding } from './focusStore';
import { keepOnDevice, leaveDevice, useOffline } from '../net/offline';
import {
  addLibraryRoot,
  listLibraryRoots,
  mergeLibraryRoots,
  removeLibraryRoot,
  rootsToMerge,
  type LibraryKind,
  type LibraryRoot,
} from '../library/api';
import MergeOffer, { type MergeOfferState } from './MergeOffer';
import { chooseFolder } from '../library/folders';
import { useScanStatus } from '../library/pipeline';
import { getSetting, setSetting } from '../metadata/api';
import { BUILTIN_TMDB_KEY } from '../metadata/builtinKey';
import { t } from '../i18n';
import FirstRunLanguages, { FIRST_RUN_LANGUAGES_KEY } from './FirstRunLanguages';

/** Where TMDB hands out a free key. Linked rather than described. */
const TMDB_KEY_URL = 'https://www.themoviedb.org/settings/api';

const FIRST_RUN_FOCUS_KEY = 'first-run';
const KEEP_LINE_KEY = 'first-run-keep';
const FIRST_RUN_STEPS_KEY = 'first-run-steps';
const KEEP_USE_KEY = 'first-run-keep-use';

/** The questions, as one group: where arriving lands, below the quiet line. */
function StepsGroup({ children }: { children: React.ReactNode }) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: FIRST_RUN_STEPS_KEY });
  return (
    <FocusProvider value={focusKey}>
      <div ref={ref}>{children}</div>
    </FocusProvider>
  );
}

/** Its page: what the mode does and what still downloads (sizes measured, round 11 P2a). */
function KeepPage({ on, onUse, onBack }: { on: boolean; onUse: () => void; onBack: () => void }) {
  useEffect(() => {
    navFocus(KEEP_USE_KEY);
  }, []);
  return (
    <section className="first-run-step first-run-keep-page">
      <h2>{t('firstRun.keep.title')}</h2>
      <p>{t('firstRun.keep.a')}</p>
      <p>{t('firstRun.keep.b')}</p>
      <p>{t('firstRun.keep.c')}</p>
      <FocusGroup kind="row" className="settings-row">
        <FocusButton focusKey={KEEP_USE_KEY} className="btn-primary" onSelect={onUse}>
          {on ? t('firstRun.keep.stop') : t('firstRun.keep.use')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onBack}>
          {t('firstRun.back')}
        </FocusButton>
      </FocusGroup>
    </section>
  );
}

type Seat = 'tv' | 'desk' | '';

/** Whether to ask for a TMDB key at all: only a build without one of its own. */
const ASK_FOR_KEY = !BUILTIN_TMDB_KEY;

/**
 * The welcome line, its lede and the quiet "keep everything on this computer"
 * line are hidden for now (owner, 2026-12-01); the code stays.
 */
const SHOW_INTRO = false;

interface Props {
  /** Start the first scan, and the setup pages while it runs. */
  onScan: () => void;
  /** Which page opens: the languages (1, the default) or the setup (2). For tests. */
  startPage?: 1 | 2;
}

export default function FirstRun({ onScan, startPage = 1 }: Props) {
  const [page, setPage] = useState<1 | 2>(startPage);
  // A page of its own (NAV-MAP, agreed 2026-10-11): Up from the first
  // question is nothing, not the top bar, and Right with nothing beside it is
  // nothing, not "Add TV folder" a section higher.
  // Arriving lands on the first question, not on the quiet line above it.
  const { ref, focusKey } = useNavGroup(
    { kind: 'column', hold: ALL_ARROWS },
    { focusKey: FIRST_RUN_FOCUS_KEY }
  );

  const [roots, setRoots] = useState<LibraryRoot[]>([]);
  const [tmdbKey, setTmdbKey] = useState('');
  const [savedKey, setSavedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seat, setSeat] = useState<Seat>('');
  const scan = useScanStatus();
  const can = useCapabilities();
  const offline = useOffline() === true;
  const [keepPage, setKeepPage] = useState(false);
  useLanding(page === 1 ? FIRST_RUN_LANGUAGES_KEY : keepPage ? FIRST_RUN_FOCUS_KEY : FIRST_RUN_STEPS_KEY);
  const closeKeepPage = useCallback(() => {
    setKeepPage(false);
    // Back on the line it came from, once it is drawn again.
    setTimeout(() => navFocus(KEEP_LINE_KEY), 0);
  }, []);
  const chooseKeep = useCallback(async () => {
    setError(null);
    try {
      if (offline) await leaveDevice();
      else await keepOnDevice();
    } catch (e) {
      setError(userError(e));
    }
    closeKeepPage();
  }, [offline, closeKeepPage]);
  // Only a window can be at a desk (tv.ts); without one there is no question.
  const askSeat = can?.windowed !== false;

  useEffect(() => {
    void (async () => {
      try {
        const [list, key, tv] = await Promise.all([
          listLibraryRoots(),
          getSetting('tmdb_api_key'),
          getSetting(TV_MODE_KEY),
        ]);
        setRoots(list);
        // Asked, not assumed: an answer only once one has been given.
        setSeat(tv === 'on' ? 'tv' : tv === 'off' ? 'desk' : '');
        if (key) {
          setTmdbKey(key);
          setSavedKey(true);
        }
      } catch (e) {
        setError(userError(e));
      }
    })();
  }, []);

  /** A picked folder that holds folders already added: merge them, or not. */
  const [mergeOffer, setMergeOffer] = useState<MergeOfferState | null>(null);
  const pickFolder = useCallback(async (kind: LibraryKind) => {
    setError(null);
    try {
      const selected = await chooseFolder(kind === 'tv' ? 'TV' : 'movies');
      if (!selected) return;
      const inside = await rootsToMerge(selected, kind);
      if (inside.length > 0) {
        setMergeOffer({ path: selected, kind, inside });
        return;
      }
      await addLibraryRoot(selected, kind);
      setRoots(await listLibraryRoots());
    } catch (e) {
      setError(userError(e));
    }
  }, []);

  const merge = useCallback(async (offer: MergeOfferState) => {
    setMergeOffer(null);
    setError(null);
    try {
      await mergeLibraryRoots(offer.path, offer.kind);
      setRoots(await listLibraryRoots());
    } catch (e) {
      setError(userError(e));
    }
  }, []);

  /** A folder added by mistake goes here, not only in Settings → Library. */
  const removeRoot = useCallback(async (id: number) => {
    setError(null);
    try {
      await removeLibraryRoot(id);
      setRoots(await listLibraryRoots());
    } catch (e) {
      setError(userError(e));
    }
  }, []);

  const saveKey = useCallback(async () => {
    setError(null);
    try {
      await setSetting('tmdb_api_key', tmdbKey.trim());
      setSavedKey(tmdbKey.trim().length > 0);
    } catch (e) {
      setError(userError(e));
    }
  }, [tmdbKey]);

  /**
   * Save the key first, then scan. Typing a key and pressing the scan button
   * without leaving the field is the obvious way to use this panel, and it
   * would otherwise match everything with no key at all.
   */
  const scanNow = useCallback(async () => {
    setError(null);
    if (tmdbKey.trim()) await saveKey();
    onScan();
  }, [onScan, saveKey, tmdbKey]);

  const hasRoots = roots.length > 0;
  const folderStep = askSeat ? 2 : 1;

  const chooseSeat = useCallback((next: Seat) => {
    setSeat(next);
    if (next) setTvMode(next === 'tv');
  }, []);

  return (
    <FocusProvider value={focusKey}>
      <div className="first-run" ref={ref}>
        {page === 1 ? (
          <FirstRunLanguages onNext={() => setPage(2)} />
        ) : (
          <>
        {/* The welcome and its lede are the first page's now; the quiet line is hidden for the time being. */}
        {SHOW_INTRO && (
          <>
            <h1>{t('firstRun.welcome')}</h1>
            <p className="first-run-lede">{t('firstRun.lede')}</p>
          </>
        )}
        <FocusGroup kind="row" className="settings-row">
          <FocusButton className="btn-secondary" onSelect={() => setPage(1)}>
            {t('firstRun.back')}
          </FocusButton>
        </FocusGroup>

        {/* A quiet line, not a step: before any folder, and gone once one is added. */}
        {SHOW_INTRO && !hasRoots && !keepPage && (
          <FocusGroup kind="row" className="settings-row first-run-keep">
            <FocusButton
              focusKey={KEEP_LINE_KEY}
              className="btn-link"
              onSelect={() => setKeepPage(true)}
            >
              {offline ? t('firstRun.keepLineOn') : t('firstRun.keepLine')}
            </FocusButton>
          </FocusGroup>
        )}

        {error && (
          <div className="settings-error" onClick={() => setError(null)}>
            {error}
          </div>
        )}

        {keepPage ? (
          <KeepPage on={offline} onUse={() => void chooseKeep()} onBack={closeKeepPage} />
        ) : (
        <StepsGroup>
        {askSeat && (
          <section className="first-run-step">
            <h2>
              <span className="first-run-num">1</span> {t('firstRun.seat.title')}
            </h2>
            <ChoiceRow<Seat>
              label={t('firstRun.seat.label')}
              choices={[
                { value: 'tv', label: t('firstRun.seat.onTv') },
                { value: 'desk', label: t('firstRun.seat.desk') },
              ]}
              value={seat}
              onChange={chooseSeat}
              note={t('firstRun.seat.note')}
            />
          </section>
        )}

        <section className="first-run-step">
          <h2>
            <span className="first-run-num">{folderStep}</span> {t('firstRun.folders.title')}
          </h2>
          <p className="muted">
            {can?.folder_picker === false
              ? can.network_shares
                ? t('firstRun.folders.nas')
                : t('firstRun.folders.device')
              : t('firstRun.folders.local')}{' '}
            {t('firstRun.folders.readOnly')}
          </p>
          <FocusGroup kind="row" className="settings-row">
            {/* Kept on screen: without the seat question above them, these
                are where the first run starts, near the foot of a TV. */}
            <FocusButton
             
              className="btn-primary"
              onSelect={() => void pickFolder('movies')}
            >
              {t('firstRun.folders.addMovies')}
            </FocusButton>
            <FocusButton
             
              className="btn-primary"
              onSelect={() => void pickFolder('tv')}
            >
              {t('firstRun.folders.addTv')}
            </FocusButton>
          </FocusGroup>
          {mergeOffer && (
            <MergeOffer
              offer={mergeOffer}
              onMerge={() => void merge(mergeOffer)}
              onCancel={() => setMergeOffer(null)}
            />
          )}
          {hasRoots && (
            <ul className="first-run-roots">
              {roots.map((root) => (
                <li key={root.id}>
                  <span className={`root-kind ${root.kind}`}>
                    {root.kind === 'tv'
                      ? t('firstRun.folders.kindTv')
                      : root.kind === 'videos'
                        ? t('firstRun.folders.kindVideos')
                        : t('firstRun.folders.kindMovies')}
                  </span>
                  <span className="root-path">{root.path}</span>
                  <FocusButton
                    className="settings-remove"
                    label={t('firstRun.folders.removeLabel', { path: root.path })}
                    onSelect={() => void removeRoot(root.id)}
                  >
                    {t('firstRun.folders.remove')}
                  </FocusButton>
                </li>
              ))}
            </ul>
          )}
        </section>

        {ASK_FOR_KEY && !offline && (
          <section className="first-run-step">
            <h2>
              <span className="first-run-num">{folderStep + 1}</span> {t('firstRun.key.title')}
            </h2>
            <p className="muted">
              {t('firstRun.key.note')}
            </p>
            <FocusGroup kind="row" className="settings-row">
              <FocusButton
               
                className="btn-secondary"
                onSelect={() => void openLink(TMDB_KEY_URL)}
              >
                {t('firstRun.key.get')}
              </FocusButton>
            </FocusGroup>
            <label className="settings-field">
              <span>{t('firstRun.key.paste')}</span>
              <FocusInput
                className="settings-input"
                value={tmdbKey}
                onChange={(v) => {
                  setTmdbKey(v);
                  setSavedKey(false);
                }}
                onEnter={() => void saveKey()}
                type="password"
                placeholder={t('firstRun.key.placeholder')}
              />
            </label>
            <FocusGroup kind="row" className="settings-row">
              <FocusButton
               
                className="btn-secondary"
                onSelect={() => void saveKey()}
              >
                {t('firstRun.key.save')}
              </FocusButton>
              {savedKey && <span className="muted">{t('firstRun.key.saved')}</span>}
            </FocusGroup>
          </section>
        )}

        <section className="first-run-step">
          <FocusGroup kind="row" className="settings-row">
            <FocusButton
             
              className="btn-primary"
              disabled={!hasRoots || scan !== null}
              onSelect={() => void scanNow()}
            >
              {scan ? scanStageWords(scan.stage) : t('firstRun.scan')}
            </FocusButton>
            <span className="muted">
              {hasRoots
                ? t('firstRun.scan.some')
                : t('firstRun.scan.none')}
            </span>
          </FocusGroup>
        </section>
        </StepsGroup>
        )}
          </>
        )}
      </div>
    </FocusProvider>
  );
}
