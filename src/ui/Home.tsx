/**
 * Home: a hero of what was being watched (else a title suggested), the
 * notices, then rows of what there is to go on with, what the person keeps,
 * what is newly out, what is missing and what was added. Each row shows what
 * fits (FitTrack.tsx), and an empty one is not shown at all.
 */
import { useEffect, useMemo, useState } from 'react';
import Art from './Art';
import { drawnStyle } from './drawnColour';
import Rail from './Rail';
import ContinueRail from './ContinueRail';
import { continueLine, continuePercent, continueStanding } from './continueWords';
import ReleaseRail from './ReleaseRail';
import type { ReleaseEntry, Releases } from '../metadata/releases';
import { SHOW_PLAYLISTS } from './features';
import { PlaylistsRail } from './PlaylistsPages';
import FocusButton from './FocusButton';
import FirstRun from './FirstRun';
import SetupPages from './SetupPages';
import HomeNotices from './HomeNotices';
import type { ScanTrouble } from './scanTrouble';
import type { Upgrade } from './qualityNotice';
import { FocusScreen } from './focusEngine';
import { navFocus, navFocused, useLanding } from './focusStore';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useFocusGroup, useNavGroup } from './focusGroups';
import type { ContinueItem } from '../player/api';
import { parseGenres, type Title } from './api';
import { chosenHero, findChosen, heroResume, pickHero } from './hero';
import { useScanStatus } from '../library/pipeline';
import { scanWords } from '../library/scanWords';
import { useMyList } from '../library/myList';
import {
  fits,
  ruleName,
  useSavedCollections,
  useTitleTraits,
} from '../library/collections';
import { t } from '../i18n';

interface Props {
  titles: Title[];
  /** False until the library has been read once — see `loaded` in Browse. */
  loaded: boolean;
  resumable: ContinueItem[];
  onSelect: (title: Title) => void;
  onPlay: (title: Title) => void;
  onResume: (item: ContinueItem) => void;
  onOpenResumable: (item: ContinueItem) => void;
  onRemoveResumable: (item: ContinueItem) => void;
  /** What is newly out and what is missing of what the library holds. */
  releases: Releases;
  onOpenRelease: (entry: ReleaseEntry) => void;
  /** One of those two lists in full, in Settings. */
  onReleaseList: (list: 'fresh' | 'missing') => void;
  /** Open a rail's full contents as a grid. */
  onSeeAll: (heading: string, titles: Title[]) => void;
  /** Play something, from the whole library (somethingPick.ts). */
  onPlaySomething: () => void;
  /** Start the first scan, from the first-run panel. */
  onFirstScan: () => void;
  /** A Videos folder with something in it: a library, if not of titles. */
  hasVideos?: boolean;
  /** The folders added, and the files the scans found in them (all kinds). */
  folders?: { count: number; files: number };
  /** Settings → Library, on its Add movies folder. */
  onAddFolder?: () => void;
  /** A playlist's tile on its rail (PlaylistsPages.tsx). */
  onOpenPlaylist: (id: number) => void;
  /** A kept smart collection's page (CollectionPage.tsx). */
  onOpenCollection: (id: string) => void;
  /** The setup pages are up, in front of everything else here. */
  setupOpen: boolean;
  onSetupClosed: () => void;
  reviewCount: number;
  onReview: () => void;
  keyRejected: boolean;
  onAddKey: () => void;
  upgrades: Upgrade[];
  onApplyUpgrades: () => void;
  onChooseUpgrades: () => void;
  onDismissUpgrades: () => void;
  ffmpegMissing: boolean;
  scanTrouble: ScanTrouble | null;
  onDismissScanTrouble: () => void;
  /** The scan's emptied-folder line: not again for those folders, or take their videos out (GitHub #33). */
  onIgnoreEmptied: () => void;
  onRemoveEmptied: () => void;
  onFfmpeg: () => void;
  onDismissFfmpeg: () => void;
}

/**
 * Where focus starts. A remote has no way to bootstrap focus the way a mouse
 * does by hovering, so without an explicit landing spot the first arrow press
 * from the couch does nothing at all and the app looks dead.
 */
export const HERO_PLAY_FOCUS_KEY = 'hero-play';
const HERO_REMOVE_FOCUS_KEY = 'hero-remove';

/**
 * Home, or what stands in for it: the setup pages, the first run, the first
 * scan. Apart from the rows below because a focus container measures its
 * element once, when it mounts: Home's used to mount on an empty library with
 * no element (the console's "Component added without a node reference"), and
 * kept no place on the screen once the titles came.
 */
export default function Home(props: Props) {
  const { titles, loaded, hasVideos = false, setupOpen, onSetupClosed, onFirstScan } = props;
  const { folders = { count: 0, files: 0 }, reviewCount, onReview, onAddFolder } = props;
  const scan = useScanStatus();

  // Until finished or left, however soon the first scan fills the library
  // behind them: titles arriving must not take the questions away mid-answer.
  if (setupOpen) {
    return (
      <FocusScreen key="setup">
        <SetupPages onClose={onSetupClosed} />
      </FocusScreen>
    );
  }

  // An empty library is a first run far more often than it is a mistake, so it
  // gets the setup panel rather than a sentence pointing at Settings. It also
  // covers the other way to arrive here — every root removed — where the same
  // two controls are exactly what is needed.
  // A library of videos alone (videos.ts) is not a first run: Home shows its
  // Continue Watching, and the videos themselves are on the Library page.
  if (titles.length === 0 && !hasVideos) {
    // Nothing rather than the setup panel while the first read is in flight:
    // the view behind is already opaque, and a blank moment is better than a
    // panel that flashes up at every launch and takes focus with it.
    if (!loaded) return null;
    // Setup finished while the first scan is still finding titles: the normal
    // Home, filling as they are found, with what the scan is doing at the top
    // (HomeRows) — not a page of its own.
    if (!scan) {
      // Folders added and scanned, and nothing in them named: what was found and
      // the two ways on. Welcome again here was a loop — setup, a scan that
      // names nothing, Welcome, setup again (INBOX #10) — until a folder that
      // matched by itself was added.
      if (folders.count > 0) {
        return (
          <FocusScreen key="nothing-named">
            <NothingNamed
              files={folders.files}
              reviewCount={reviewCount}
              onReview={onReview}
              onAddFolder={onAddFolder}
              offline={props.scanTrouble?.offline === true}
            />
          </FocusScreen>
        );
      }
      return (
        <FocusScreen key="first-run">
          <FirstRun onScan={onFirstScan} />
        </FocusScreen>
      );
    }
  }

  // Home itself and the pages that stand in for it above are on Skrin's own
  // engine (focusEngine.tsx, round 7).
  return (
    <FocusScreen key="home">
      <HomeRows {...props} />
    </FocusScreen>
  );
}

const NOTHING_NAMED_FOCUS_KEY = 'nothing-named';
const NOTHING_NAMED_REVIEW_KEY = 'nothing-named:review';

/** A library with folders and no title in it yet. */
function NothingNamed({
  files,
  reviewCount,
  onReview,
  onAddFolder,
  offline = false,
}: {
  files: number;
  reviewCount: number;
  onReview: () => void;
  onAddFolder?: () => void;
  offline?: boolean;
}) {
  const { ref, focusKey } = useNavGroup({ kind: 'column' }, { focusKey: NOTHING_NAMED_FOCUS_KEY });
  // The count of files to review comes after Home is up: the ring, already on
  // Add another folder, moves to Review them when it appears, unless a key was
  // pressed meanwhile.
  useLanding(reviewCount > 0 ? NOTHING_NAMED_REVIEW_KEY : NOTHING_NAMED_FOCUS_KEY);
  return (
    <FocusProvider value={focusKey}>
      <section className="first-run first-scan nothing-named" ref={ref}>
        {files > 0 && offline ? (
          <>
            <h1>{t('home.empty.offline', { n: files })}</h1>
            <p className="muted">{t('home.empty.offlineText')}</p>
          </>
        ) : files > 0 ? (
          <>
            <h1>{t('home.empty.unnamed', { n: files })}</h1>
            <p className="muted">{t('home.empty.unnamedText')}</p>
          </>
        ) : (
          <>
            <h1>{t('home.empty.noVideos')}</h1>
            <p className="muted">{t('home.empty.noVideosText')}</p>
          </>
        )}
        <FocusGroup kind="row" className="settings-row">
          {reviewCount > 0 && (
            <FocusButton
              focusKey={NOTHING_NAMED_REVIEW_KEY}
              className="btn-primary"
              onSelect={onReview}
            >
              {t('home.empty.review')}
            </FocusButton>
          )}
          {onAddFolder && (
            <FocusButton
              className={reviewCount > 0 ? 'btn-secondary' : 'btn-primary'}
              onSelect={onAddFolder}
            >
              {t('home.empty.addFolder')}
            </FocusButton>
          )}
        </FocusGroup>
      </section>
    </FocusProvider>
  );
}

function HomeRows({
  titles,
  resumable,
  onSelect,
  onPlay,
  onResume,
  onOpenResumable,
  onRemoveResumable,
  releases,
  onOpenRelease,
  onReleaseList,
  onSeeAll,
  onPlaySomething,
  onOpenPlaylist,
  onOpenCollection,
  setupOpen,
  reviewCount,
  onReview,
  keyRejected,
  onAddKey,
  upgrades,
  onApplyUpgrades,
  onChooseUpgrades,
  onDismissUpgrades,
  ffmpegMissing,
  scanTrouble,
  onDismissScanTrouble,
  onIgnoreEmptied,
  onRemoveEmptied,
  onFfmpeg,
  onDismissFfmpeg,
}: Props) {
  // The page: the hero, the notices and the rails one above the other.
  const { ref, focusKey } = useNavGroup(
    { kind: 'column' }
  );
  // The first scan, before any title is in: what it is doing, on Home itself.
  const scan = useScanStatus();

  // The moment Home opened, fixed for its life: the hero is the day's pick,
  // not something that changes under the remote while you browse.
  const [openedAt] = useState(() => Date.now());
  // A film named in home-top.txt, for screenshots (hero.ts); read once.
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void chosenHero().then((name) => live && setChosen(name));
    return () => {
      live = false;
    };
  }, []);
  // What was being watched, unless a title is named for the top.
  const resume = useMemo(
    () => (chosen && findChosen(titles, chosen) ? null : heroResume(resumable, titles)),
    [titles, resumable, chosen]
  );
  const suggested = useMemo(() => pickHero(titles, openedAt, chosen), [titles, openedAt, chosen]);
  const hero = resume?.title ?? suggested;
  // Not twice: what the hero offers is not the first card under it as well.
  const continuing = useMemo(
    () => (resume ? resumable.filter((item) => item !== resume.item) : resumable),
    [resumable, resume]
  );

  // Not sliced here: `Rail` applies the cap, so there is one number governing
  // how long a rail gets rather than one per rail.
  const recentlyAdded = useMemo(
    () => [...titles].sort((a, b) => (b.added_at ?? 0) - (a.added_at ?? 0)),
    [titles]
  );

  // In the order they were put there, newest first; a title not in the
  // library just now (its folder offline) is simply not shown.
  const listIds = useMyList();
  const myList = useMemo(() => {
    const byId = new Map(titles.map((t) => [t.id, t]));
    return listIds.flatMap((id) => byId.get(id) ?? []);
  }, [titles, listIds]);

  // The user's own smart collections (library/collections.ts).
  const traits = useTitleTraits(titles);
  const savedCollections = useSavedCollections();
  const ownRails = useMemo(
    () =>
      savedCollections.map((c) => ({
        id: c.id,
        name: ruleName(c.rule),
        titles: titles.filter((t) => fits(t, traits, c.rule)),
      })),
    [savedCollections, titles, traits]
  );

  // Where Home lands: Play, until the person does something.
  useLanding(hero && !setupOpen ? HERO_PLAY_FOCUS_KEY : null);

  return (
    <FocusProvider value={focusKey}>
      <div className="home" ref={ref}>
        {scan && titles.length === 0 && (
          <section className="first-run first-scan">
            <h1>{t('home.readingTitle')}</h1>
            <p className="muted">{scanWords(scan)}</p>
            <p className="muted">{t('home.readingText')}</p>
          </section>
        )}
        {hero && (
          <Hero
            title={hero}
            resume={resume?.item ?? null}
            onPlay={() => (resume ? onResume(resume.item) : onPlay(hero))}
            onInfo={() => (resume ? onOpenResumable(resume.item) : onSelect(hero))}
            onRemove={onRemoveResumable}
            onPlaySomething={onPlaySomething}
          />
        )}

        <HomeNotices
          scanTrouble={scanTrouble}
          onDismissScanTrouble={onDismissScanTrouble}
          onIgnoreEmptied={onIgnoreEmptied}
          onRemoveEmptied={onRemoveEmptied}
          reviewCount={reviewCount}
          onReview={onReview}
          keyRejected={keyRejected}
          onAddKey={onAddKey}
          upgrades={upgrades}
          onApply={onApplyUpgrades}
          onChoose={onChooseUpgrades}
          onDismiss={onDismissUpgrades}
          ffmpegMissing={ffmpegMissing}
          onFfmpeg={onFfmpeg}
          onDismissFfmpeg={onDismissFfmpeg}
        />

        {/* First rail, as on any streaming service: the thing you were most
            recently in the middle of is what you probably want. */}
        <ContinueRail
          items={continuing}
          onOpen={onOpenResumable}
          onResume={onResume}
          onRemove={onRemoveResumable}
        />
        {/* Hidden while empty, as every rail is (Rail.tsx). */}
        <Rail heading={t('home.myList')} titles={myList} onSelect={onSelect} onSeeAll={onSeeAll} />
        {SHOW_PLAYLISTS && <PlaylistsRail onOpen={onOpenPlaylist} />}
        {ownRails.map((c) => (
          <Rail
            key={c.id}
            heading={c.name}
            titles={c.titles}
            onSelect={onSelect}
            onSeeAll={() => onOpenCollection(c.id)}
            openLabel={t('home.openCollection')}
          />
        ))}

        <ReleaseRail
          id="fresh"
          heading={t('home.release.fresh')}
          entries={releases.fresh}
          onOpen={onOpenRelease}
          onHeading={() => onReleaseList('fresh')}
        />
        <ReleaseRail
          id="missing"
          heading={t('home.release.missing')}
          entries={releases.missing}
          onOpen={onOpenRelease}
          onHeading={() => onReleaseList('missing')}
        />
        <Rail
          heading={t('home.recentlyAdded')}
          titles={recentlyAdded}
          onSelect={onSelect}
          onSeeAll={onSeeAll}
        />
      </div>
    </FocusProvider>
  );
}

function Hero({
  title,
  resume,
  onPlay,
  onInfo,
  onRemove,
  onPlaySomething,
}: {
  title: Title;
  /** The item of Continue watching the hero stands for; null for a suggestion. */
  resume: ContinueItem | null;
  /** Goes on with that item, or plays the title. */
  onPlay: () => void;
  onInfo: () => void;
  /** Takes that item out of Continue watching. */
  onRemove: (item: ContinueItem) => void;
  onPlaySomething: () => void;
}) {
  // A row landing on Play (NAV-MAP, agreed 2026-10-11): Up from a notice
  // under it is Play, whichever notice button it came from.
  const { ref, focusKey } = useFocusGroup<HTMLElement>('row', { current: HERO_PLAY_FOCUS_KEY });

  return (
    <FocusProvider value={focusKey}>
      <header className="hero" ref={ref}>
        <Art
          className="hero-backdrop"
          screenRem="window"
          local={title.backdrop_path}
          remote={title.backdrop_url}
          fallback={<div className="hero-backdrop drawn-backdrop" style={drawnStyle(title.title, title.year)} />}
        />
        <div className="hero-scrim" />
        <div className="hero-content">
          {/* The title as designed, where every streaming service puts it. The
              heading is the fallback rather than something hidden alongside:
              `Art` renders it when there is no logo *and* when one exists but
              fails to load, so a broken image can never leave the hero
              nameless. `alt` carries the name for anything not looking at it. */}
          <Art
            className="hero-logo"
            local={title.logo_path}
            remote={title.logo_url}
            alt={title.title}
            fallback={<h1 className="hero-title">{title.title}</h1>}
          />
          <div className="hero-meta">
            {title.year ?? ''}
            {title.rating ? ` · ★ ${title.rating.toFixed(1)}` : ''}
            {title.kind === 'series' ? ` · ${t('home.hero.episodes', { n: title.file_count })}` : ''}
            {parseGenres(title.genres).length > 0 ? ` · ${parseGenres(title.genres).join(', ')}` : ''}
          </div>
          {resume && <HeroResume item={resume} />}
          {title.overview && <p className="hero-overview">{title.overview}</p>}
          <div className="hero-actions">
            {/* Top row of the page: arriving here from the rails below has to
                put the hero back on screen whole, not merely reveal the
                button. */}
            <FocusButton
              focusKey={HERO_PLAY_FOCUS_KEY}
              className="btn-primary"
              onSelect={onPlay}
            >
              {t('home.hero.play')}
            </FocusButton>
            <FocusButton
              focusKey="hero-info"
              className="btn-secondary"
              onSelect={onInfo}
            >
              {t('home.hero.info')}
            </FocusButton>
            {/* The day's pick is one suggestion; this is the next one, for
                when that is not it. In the hero's row, where Home lands. */}
            <FocusButton
              focusKey="hero-something"
              className="btn-secondary"
              onSelect={onPlaySomething}
            >
              {t('home.hero.something')}
            </FocusButton>
            {/* The item is not in the row below, so it is put away here. */}
            {resume && (
              <FocusButton
                focusKey={HERO_REMOVE_FOCUS_KEY}
                className="btn-secondary"
                onSelect={() => {
                  // The button may now stand for the next item: the ring goes
                  // to Play, so that a second press removes nothing.
                  if (navFocused() === HERO_REMOVE_FOCUS_KEY) navFocus(HERO_PLAY_FOCUS_KEY);
                  onRemove(resume);
                }}
              >
                {t('home.continue.remove')}
              </FocusButton>
            )}
          </div>
        </div>
      </header>
    </FocusProvider>
  );
}

/** Which episode the hero goes on with, and how far into it the person is. */
function HeroResume({ item }: { item: ContinueItem }) {
  const line = continueLine(item);
  const standing = continueStanding(item);
  return (
    <div className="hero-resume">
      {line && <div className="hero-episode">{line}</div>}
      {!item.is_next_up && (
        <div className="hero-progress" aria-hidden="true">
          <div className="continue-progress-fill" style={{ width: `${continuePercent(item)}%` }} />
        </div>
      )}
      {standing && <div className="hero-standing">{standing}</div>}
    </div>
  );
}
