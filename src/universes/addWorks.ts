/**
 * Adding works to a universe and cutting series into seasons: what the search
 * offers, the item a pick becomes, the seasons a series has, and the fetch of
 * posters and details afterwards. TMDB is the only service asked.
 */
import { cacheArtwork } from '../metadata/api';
import { loadProviderKeys, prepareTitle, searchForPerson, type ProviderKeys } from '../metadata/match';
import { tmdbSeasonNumbers } from '../metadata/providers';
import type { Candidate } from '../metadata/score';
import type { Title } from '../ui/api';
import { searchTitles } from '../ui/search';
import { t } from '../i18n';
import { UNASSIGNED } from './editOps';
import { planFetch } from './fetchPlan';
import { groupsOf } from './groups';
import { allItems, itemId } from './ids';
import type { UniverseDef, UniverseItem } from './types';

export type Offer = {
  candidate: Candidate;
  isSeries: boolean;
  /** The library holds files of it. */
  owned: boolean;
  /** Adding it would add nothing (or a series beside its own seasons). */
  inGroup: boolean;
  /** The library's cached poster, where it holds the work. */
  poster: string | null;
};

export type Found = { movies: Candidate[]; series: Candidate[] };

/** Films offered at most, and as many series. */
export const SEARCH_CAP = 8;

export const offerKey = (offer: Offer) => `${offer.isSeries ? 'tv' : 'movie'}:${offer.candidate.providerId}`;

const rowKind = (isSeries: boolean) => (isSeries ? 'series' : 'movie');

/** The library's films (or series) with files, under a TMDB number. */
function held(titles: Title[], isSeries: boolean): Title[] {
  return titles.filter((row) => row.provider === 'tmdb' && row.kind === rowKind(isSeries) && row.file_count > 0);
}

/**
 * Those of them whose name matches the query, best first: the library search's
 * own rules (case and accents aside; also the English title and a year), but
 * not through an actor or a genre.
 */
export function libraryMatches(titles: Title[], query: string, isSeries: boolean): Candidate[] {
  if (!query.trim()) return [];
  return searchTitles(held(titles, isSeries), query)
    .filter((hit) => hit.why === null || hit.why === hit.title.english_title)
    .map(({ title }) => ({
      providerId: title.provider_id,
      title: title.title,
      year: title.year,
      originalTitle: title.english_title,
      posterUrl: title.poster_url,
    }));
}

/**
 * One kind's results in order, `cap` at most: first what the library holds (its
 * own matches, then any other of TMDB's it has), then the rest of TMDB's, each
 * work once. TMDB's wording is used where it found the work too.
 */
export function libraryFirst(
  matches: Candidate[],
  found: Candidate[],
  owned: ReadonlySet<string>,
  cap = SEARCH_CAP
): { mine: Candidate[]; others: Candidate[] } {
  const byId = new Map(found.map((c) => [c.providerId, c]));
  const mine = new Map<string, Candidate>();
  for (const c of [...matches, ...found.filter((f) => owned.has(f.providerId))]) {
    if (!mine.has(c.providerId)) mine.set(c.providerId, byId.get(c.providerId) ?? c);
  }
  const first = [...mine.values()].slice(0, cap);
  const rest = new Map(found.filter((c) => !mine.has(c.providerId)).map((c) => [c.providerId, c]));
  return { mine: first, others: [...rest.values()].slice(0, cap - first.length) };
}

function inTurn(movies: Offer[], series: Offer[]): Offer[] {
  const out: Offer[] = [];
  for (let i = 0; i < Math.max(movies.length, series.length); i++) {
    if (movies[i]) out.push(movies[i]);
    if (series[i]) out.push(series[i]);
  }
  return out;
}

/**
 * What the dialog lists: the library's works first, then the others, films and
 * series taken in turn, each marked with what is known of it. `found` is null
 * while TMDB has not answered, or cannot be asked: the library's own matches
 * are offered all the same.
 */
export function offers(
  found: Found | null,
  query: string,
  def: UniverseDef,
  groupId: string,
  titles: Title[]
): Offer[] {
  const everywhere = allItems(def);
  const group = groupsOf(def).find((g) => g.id === groupId);
  // "Unassigned" holds only what no other group does.
  const here = groupId === UNASSIGNED ? everywhere : (group?.sections.flatMap((s) => s.items) ?? []);
  const ofKind = (isSeries: boolean) => {
    const rows = new Map(held(titles, isSeries).map((row) => [row.provider_id, row]));
    const type = isSeries ? 'tv' : 'movie';
    const offer = (candidate: Candidate): Offer => {
      const same = (item: UniverseItem) => item.tmdb.type === type && item.tmdb.id === Number(candidate.providerId);
      return {
        candidate,
        isSeries,
        owned: rows.has(candidate.providerId),
        inGroup: here.some(same) || everywhere.some((item) => item.kind === 'season' && same(item)),
        poster: rows.get(candidate.providerId)?.poster_path ?? null,
      };
    };
    const { mine, others } = libraryFirst(
      libraryMatches(titles, query, isSeries),
      (isSeries ? found?.series : found?.movies) ?? [],
      new Set(rows.keys())
    );
    return { mine: mine.map(offer), others: others.map(offer) };
  };
  const movies = ofKind(false);
  const series = ofKind(true);
  return [...inTurn(movies.mine, series.mine), ...inTurn(movies.others, series.others)];
}

export function toItem({ candidate, isSeries }: Offer): UniverseItem {
  const tmdb = { type: isSeries ? ('tv' as const) : ('movie' as const), id: Number(candidate.providerId) };
  return { id: itemId(tmdb), kind: isSeries ? 'show' : 'movie', tmdb, title: candidate.title, year: candidate.year };
}

/** The keys to ask TMDB with; throws, in words for the person, when there are none. */
async function tmdbKeys(): Promise<ProviderKeys & { tmdb: string }> {
  const keys = await loadProviderKeys();
  if (!keys.tmdb) throw new Error(t('universes.edit.add.noKey'));
  return { ...keys, tmdb: keys.tmdb };
}

export async function searchWorks(query: string): Promise<Found> {
  const keys = await tmdbKeys();
  const [movies, series] = await Promise.all([
    searchForPerson('tmdb', keys, query, false),
    searchForPerson('tmdb', keys, query, true),
  ]);
  return { movies, series };
}

/** The seasons a series tile can be cut into: a range's own, else all TMDB lists. */
export async function seasonsOfTile(item: UniverseItem): Promise<number[]> {
  if (item.kind === 'season' && item.season !== undefined) {
    const from = item.season;
    return Array.from({ length: (item.seasonTo ?? from) - from + 1 }, (_, n) => from + n);
  }
  return tmdbSeasonNumbers((await tmdbKeys()).tmdb, String(item.tmdb.id));
}

/** All seasons of a series; null when they cannot be asked for. */
export async function seasonsOfSeries(id: number): Promise<number[] | null> {
  try {
    return await tmdbSeasonNumbers((await tmdbKeys()).tmdb, String(id));
  } catch (e) {
    console.warn('universes: the seasons could not be read', e);
    return null;
  }
}

/**
 * The seasons chosen after a press on `n`: always neighbours. A press next to
 * the run extends it, one on its end gives that season up, any other starts a
 * new run there.
 */
export function pickSeason(all: number[], chosen: number[], n: number): number[] {
  const at = all.indexOf(n);
  if (at < 0) return chosen;
  const run = chosen.map((s) => all.indexOf(s)).sort((a, b) => a - b);
  const low = run[0];
  const high = run[run.length - 1];
  if (run.length === 0) return [n];
  if (at === low - 1 || at === high + 1) return all.slice(Math.min(at, low), Math.max(at, high) + 1);
  if (at === low) return all.slice(low + 1, high + 1);
  if (at === high) return all.slice(low, high);
  return [n];
}

/** Works fetched at once. */
const FETCH_CONCURRENCY = 4;

/**
 * Title rows (no files) for works just added, so their posters and details are
 * there. `cached`: the TMDB keys that have a row already, left as they are.
 */
export async function fetchWorks(items: UniverseItem[], cached: Set<string>): Promise<void> {
  const keys = await loadProviderKeys();
  if (!keys.tmdb) return;
  const plan = planFetch(items, cached, FETCH_CONCURRENCY);
  for (const batch of plan) {
    await Promise.all(
      batch.map((item) =>
        prepareTitle('tmdb', String(item.tmdb.id), item.tmdb.type === 'tv', keys).catch((e) =>
          console.warn('universes: could not fetch', item.id, e)
        )
      )
    );
  }
  if (plan.length > 0) await cacheArtwork().catch(() => undefined);
}
