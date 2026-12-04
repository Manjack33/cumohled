/**
 * Settings → Library: what is newly out and what is missing of what the
 * library holds (metadata/releases.ts), each list in full and in pages. A row
 * opens the title's page, as the tile on Home does; Back comes here again, the
 * list open on the same page and row.
 *
 * Always drawn, so Settings search lands on it; with nothing to list it says
 * so, and keeps "Check now", which otherwise is in the open list's bar.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import PagedList, { ListCount } from './PagedList';
import { navFocus, navFocused, navWanted } from './focusStore';
import { pageSlice } from './pagination';
import { usePages } from './usePages';
import { releaseDate, releaseKey, releaseListKey, releaseListName, releaseRange } from './releaseWords';
import { InfoButton, InfoDialog, type Part } from '../library/NamesHelp';
import { keepReleasesOpen, releasesReopened, releasesToReopen } from '../library/reopenReview';
import { useScanStatus } from '../library/pipeline';
import {
  checkReleases,
  releaseLists,
  releaseRunning,
  useReleaseRunning,
  useReleaseVersion,
  type ReleaseEntry,
} from '../metadata/releases';
import { loadProviderKeys } from '../metadata/match';
import { filmSeriesName, useSeriesNames } from '../metadata/seriesNames';
import { userError } from './errors';
import { t, type MessageKey } from '../i18n';

type List = 'fresh' | 'missing';

const WORDS: Record<List, { heading: MessageKey; intro: MessageKey; none: MessageKey; help: Part }> = {
  fresh: {
    heading: 'home.release.fresh',
    intro: 'settings.releases.freshIntro',
    none: 'settings.releases.freshNone',
    help: {
      heading: 'home.release.fresh',
      text: ['settings.releases.freshEpisodes', 'settings.releases.freshFilms'],
    },
  },
  missing: {
    heading: 'home.release.missing',
    intro: 'settings.releases.missingIntro',
    none: 'settings.releases.missingNone',
    help: {
      heading: 'home.release.missing',
      text: ['settings.releases.missingShows', 'settings.releases.missingFilms'],
    },
  },
};

const WHEN: Part = {
  heading: 'settings.releases.whenHeading',
  text: ['settings.releases.when'],
};

const checkKey = (list: List) => `${releaseListName(list)}-check`;
const rowKey = (list: List, item: string) => `${releaseListName(list)}-row-${item}`;

/** How long after arriving from Home the sections above may still push the list down. */
const SETTLE_MS = 2500;

export default function ReleasesSection({
  list,
  initiallyOpen,
  onOpen,
}: {
  list: List;
  /** Opened from the row's heading on Home. */
  initiallyOpen: boolean;
  onOpen: (entry: ReleaseEntry) => void;
}) {
  const [kept] = useState(() => {
    const was = releasesToReopen();
    return was?.list === list ? was : null;
  });
  useEffect(() => {
    if (kept) releasesReopened();
  }, [kept]);
  const [found, setFound] = useState<ReleaseEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(initiallyOpen || kept !== null);
  const keys = useMemo(() => found.map(releaseKey), [found]);
  const { page, setPage, size, setSize } = usePages(releaseListName(list), keys, loaded, kept);
  const shown = useMemo(() => pageSlice(found, page, size), [found, page, size]);

  // Read as the section comes up, after each check, and when a scan ends.
  const version = useReleaseVersion();
  const scanning = useScanStatus() !== null;
  useEffect(() => {
    let live = true;
    releaseLists()
      .then((lists) => {
        if (!live) return;
        setFound(lists[list]);
        setLoaded(true);
      })
      .catch((e) => console.warn('release lists:', e));
    return () => {
      live = false;
    };
  }, [list, version, scanning]);

  // The row come back for is no longer listed (a file linked to it): the ring
  // goes to the page's first row instead, unless a press was made meanwhile.
  const looked = useRef(false);
  useLayoutEffect(() => {
    if (!kept || !loaded || looked.current) return;
    looked.current = true;
    if (keys.includes(kept.item) || navWanted() !== rowKey(list, kept.item)) return;
    const first = shown[0];
    navFocus(first ? rowKey(list, releaseKey(first)) : checkKey(list));
  }, [kept, loaded, keys, shown, list]);

  // Arrived from Home with the ring on this list: it is kept in sight while
  // the sections above fill in, until the person does something.
  const [arriving] = useState(initiallyOpen && !kept);
  useEffect(() => {
    const content = arriving ? document.querySelector('.settings-content') : null;
    if (!content) return;
    const watch = new MutationObserver(() => {
      if (navFocused() === releaseListKey(list)) navFocus(releaseListKey(list));
    });
    const stop = () => {
      watch.disconnect();
      window.clearTimeout(timer);
      for (const type of ACTS) window.removeEventListener(type, stop, true);
    };
    const timer = window.setTimeout(stop, SETTLE_MS);
    for (const type of ACTS) window.addEventListener(type, stop, true);
    watch.observe(content, { childList: true, subtree: true });
    return stop;
  }, [arriving, list]);

  const seriesNames = useSeriesNames();
  const checking = useReleaseRunning();
  const [problem, setProblem] = useState<string | null>(null);
  /**
   * Everything asked about again. While a check runs a press does nothing: it
   * would only be handed that one. Not `disabled`, which would take the ring
   * off the button.
   */
  const check = async () => {
    if (releaseRunning()) return;
    setProblem(null);
    try {
      const provider = await loadProviderKeys();
      if (provider.offline) setProblem(t('settings.releases.offline'));
      else if (!provider.tmdb) setProblem(t('library.fix.advice.noKey'));
      else {
        const result = await checkReleases(true);
        if (result.unreachable) setProblem(t('settings.releases.unreachable'));
        else if (result.errors.length > 0) {
          setProblem(t('settings.releases.failed', { error: result.errors[0] }));
        }
      }
    } catch (e) {
      setProblem(userError(e));
    }
  };

  const [helpOpen, setHelpOpen] = useState(false);
  const words = WORDS[list];
  const n = found.length;

  const checkButton = (
    <FocusButton
      focusKey={checkKey(list)}
      className={checking ? 'release-checking' : ''}
      onSelect={() => void check()}
    >
      {t(checking ? 'settings.releases.checking' : 'settings.releases.check')}
    </FocusButton>
  );
  const problemLine = problem && (
    <div className="fixmatch-error" onClick={() => setProblem(null)}>
      {problem}
    </div>
  );

  return (
    <section className="settings-section">
      <h2>
        {t(words.heading)}
        {n > 0 && (
          <>
            {' '}
            <ListCount text="settings.releases.count" n={n} />
          </>
        )}
      </h2>
      <p className="settings-intro">{t(loaded && n === 0 ? words.none : words.intro)}</p>
      {loaded && n === 0 && (
        <div className="fixmatch">
          {problemLine}
          <FocusGroup kind="row" className="settings-row">
            {checkButton}
            <InfoButton label={t('settings.releases.help')} onOpen={() => setHelpOpen(true)} />
          </FocusGroup>
        </div>
      )}
      {n > 0 && (
        // Framed as Needs attention's list is.
        <div className="fixmatch">
          <PagedList
            name={releaseListName(list)}
            total={n}
            page={page}
            onPage={setPage}
            size={size}
            onSize={setSize}
            open={open}
            onOpen={setOpen}
            actions={
              <>
                {checkButton}
                <InfoButton label={t('settings.releases.help')} onOpen={() => setHelpOpen(true)} />
              </>
            }
          >
            {problemLine}
            <FocusGroup kind="panel" className="releases">
              {shown.map((entry) => {
                const item = releaseKey(entry);
                const series = filmSeriesName(
                  entry.collection_id,
                  entry.collection_name,
                  seriesNames.get(entry.collection_id ?? '')
                );
                return (
                  <FocusButton
                    key={item}
                    focusKey={rowKey(list, item)}
                    className="release-row"
                    onSelect={() => {
                      keepReleasesOpen({ list, page, item });
                      onOpen(entry);
                    }}
                  >
                    <span className="release-name">{entry.title}</span>
                    <span className="muted">{releaseRange(entry) ?? t('home.card.film')}</span>
                    {series && <span className="muted release-series">{series}</span>}
                    <span className="muted release-date">{releaseDate(entry.date)}</span>
                  </FocusButton>
                );
              })}
            </FocusGroup>
          </PagedList>
        </div>
      )}
      {/* Outside the bar, which is a layer of its own. */}
      {helpOpen && (
        <InfoDialog
          titleKey="settings.releases.helpHeading"
          introKey="settings.releases.helpIntro"
          parts={[words.help, WHEN]}
          onClose={() => setHelpOpen(false)}
        />
      )}
    </section>
  );
}

/** What counts as the person doing something. */
const ACTS = ['keydown', 'pointerdown', 'wheel'] as const;
