#!/usr/bin/env node
/**
 * Builds universes/marvel.json from a local copy of the mcu-flowchart dataset.
 *
 * The shipped file has since been edited by hand in the app's universe editor
 * (groups, sections, order, hints): running this overwrites those changes.
 *
 *   node scripts/universes/build-preset.mjs <datasetDir> [--cache <file>] [--unmatched <file>]
 *
 * Only facts are taken over (titles, dates, order, links between titles). Summaries and posters are not.
 * Titles are resolved to TMDB ids by search (title + year); an id is accepted only when the title is
 * clearly similar AND the year agrees (+-1). A wrong id is worse than none, so unmatched titles are left out.
 * The TMDB key is read from VITE_TMDB_API_KEY (environment or .env.local) and is never written anywhere.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleSimilarity } from '../../src/metadata/score.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
/** Stricter than the app's matching threshold (0.75): this runs unattended. */
export const ACCEPT = 0.85;
const GROUP_ORDER = [
  'mcu',
  'marvel-television',
  'netflix',
  'fox-marvel-cinematic-universe',
  'sonys-spider-man-universe',
  'columbia-pictures',
  'new-line-cinema',
];

/** The preset's own fields around the groups. Raise `version` when the shipped works change. */
const PRESET = { id: 'marvel', name: 'Marvel', version: 2, order: 1, logoBackground: '#ED1D24' };

/** Short names shown instead of the dataset's. */
const SHORT_NAMES = {
  'fox-marvel-cinematic-universe': 'FOX',
  'sonys-spider-man-universe': 'Sony',
};

/** Works the dataset does not list, each appended to a section of a group. */
const ADDED = [
  {
    group: 'marvel-television',
    section: { id: 'marvel-television-other', name: 'Other' },
    item: { id: 'tv:138502', kind: 'show', tmdb: { type: 'tv', id: 138502 }, title: "X-Men '97", year: 2024 },
  },
];

/** The preset file's content for these groups. */
export function presetDefinition(groups) {
  return { ...PRESET, groups };
}

/** Adds the works of `ADDED` whose group is there and does not hold them. Changes `groups` in place. */
function addByHand(groups) {
  for (const { group, section, item } of ADDED) {
    const target = groups.find((g) => g.id === group);
    if (!target || target.sections.some((s) => s.items.some((i) => i.id === item.id))) continue;
    let into = target.sections.find((s) => s.id === section.id);
    if (!into) target.sections.push((into = { ...section, items: [] }));
    into.items.push({ ...item, tmdb: { ...item.tmdb } });
  }
  return groups;
}

/** Dataset titles that TMDB spells differently (checked by hand; the year check still applies). */
const TITLE_ALIASES = {
  'x-men-dark-phoenix': ['Dark Phoenix'],
  'the-fantastic-four-first-steps': ['The Fantastic 4: First Steps'],
};

/** TMDB often prefixes Marvel TV titles with "Marvel's"; the dataset does not. */
const plain = (t) => (t ?? '').replace(/^marvel['\u2019]s\s+/i, '');
const sim = (a, b) => titleSimilarity(plain(a), plain(b));

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^﻿/, ''));
const yearOf = (d) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);

/** `Loki (Season 2)`, `Daredevil Season 1`, id `…-season-3` → 3; otherwise null. */
export function seasonNumber(media) {
  const t = /\bseason\s+(\d+)/i.exec(media.title);
  if (t) return Number(t[1]);
  const i = /-season-(\d+)$/.exec(media.id);
  return i ? Number(i[1]) : null;
}

/** Title without the season suffix, used to search for the series. */
export function baseTitle(title) {
  return title
    .replace(/\s*\(?\bseason\s+\d+\)?/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Item id derived from TMDB, same shape as `itemId` in src/universes/ids.ts. */
export function makeId(ref, season) {
  const base = `${ref.type}:${ref.id}`;
  return season == null ? base : `${base}:s${season}`;
}

/**
 * Maps one dataset entry to a preset item, or `{ unmatched: reason }`.
 * `resolveTmdb(media, season)` returns `{ type, id } | { reason }` (or null). Summaries are never carried over.
 */
export async function mapMedia(media, resolveTmdb) {
  const season = seasonNumber(media);
  const ref = await resolveTmdb(media, season);
  if (!ref || ref.reason || !ref.id) return { unmatched: ref?.reason ?? 'no TMDB match' };
  const kind = ref.type === 'movie' ? 'movie' : season != null ? 'season' : 'show';
  const item = {
    id: makeId(ref, kind === 'season' ? season : null),
    kind,
    tmdb: { type: ref.type, id: ref.id },
    ...(kind === 'season' ? { season } : {}),
    // The app says which seasons a tile stands for itself; the name is the series'.
    title: kind === 'season' ? baseTitle(media.title) : media.title,
    year: yearOf(media.release_date),
  };
  return { item };
}

const RELATIONS = ['required', 'optional', 'references'];

/** Hints with ids renamed, `self` dropped and each target kept once, under its strongest relation. */
function tidyHints(hints, rename, self) {
  const seen = new Set([self]);
  const out = {};
  for (const rel of RELATIONS) {
    const ids = [];
    for (const raw of hints[rel] ?? []) {
      const id = rename.get(raw) ?? raw;
      if (!seen.has(id)) ids.push(id);
      seen.add(id);
    }
    if (ids.length) out[rel] = ids;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Seasons of one series that follow immediately one after another in a section become one item
 * (`season`..`seasonTo`) with the id and year of the first and the hints of all. Hints pointing at
 * an id that went away point at the merged item. Changes `groups` in place and returns it.
 */
export function mergeSeasonRuns(groups) {
  const rename = new Map();
  const merged = new Set();
  for (const section of groups.flatMap((g) => g.sections)) {
    const items = [];
    for (const item of section.items) {
      const prev = items[items.length - 1];
      const follows =
        prev?.kind === 'season' &&
        item.kind === 'season' &&
        prev.tmdb.id === item.tmdb.id &&
        item.season === (prev.seasonTo ?? prev.season) + 1;
      if (!follows) {
        items.push({ ...item });
        continue;
      }
      const run = items[items.length - 1];
      run.seasonTo = item.seasonTo ?? item.season;
      const hints = Object.fromEntries(RELATIONS.map((r) => [r, [...(run.hints?.[r] ?? []), ...(item.hints?.[r] ?? [])]]));
      run.hints = hints;
      rename.set(item.id, run.id);
      merged.add(run);
    }
    section.items = items;
  }
  const all = groups.flatMap((g) => g.sections.flatMap((s) => s.items));
  // An id another group still lists on its own keeps its meaning.
  for (const item of all) rename.delete(item.id);
  for (const item of all) {
    if (!item.hints) continue;
    const touched = merged.has(item) || Object.values(item.hints).flat().some((id) => rename.has(id));
    if (!touched) continue;
    const hints = tidyHints(item.hints, rename, item.id);
    if (hints) item.hints = hints;
    else delete item.hints;
  }
  // The range reads next to the first season.
  for (const section of groups.flatMap((g) => g.sections)) {
    section.items = section.items.map((item) => {
      if (item.seasonTo === undefined) return item;
      const { id, kind, tmdb, season, seasonTo, ...rest } = item;
      return { id, kind, tmdb, season, seasonTo, ...rest };
    });
  }
  return groups;
}

const byDate = (a, b) => (a.release_date ?? '').localeCompare(b.release_date ?? '') || a.title.localeCompare(b.title);

/** Sections of one group: MCU one per phase, the rest one per saga; items by release date. */
function sectionKey(m, isMcu) {
  if (isMcu) return m.phase ? { id: `phase-${m.phase}`, name: `Phase ${m.phase}`, n: m.phase } : { id: 'other', name: 'Other', n: 99 };
  return m.saga ? { id: m.saga, name: null } : { id: 'other', name: 'Other' };
}

/**
 * Builds the groups. `resolved` maps dataset id → preset item (unmatched ones are absent).
 * Returns `{ groups, dropped }`; `dropped` lists hints left out because their target is unmatched.
 */
export function buildGroups(media, sagas, universes, resolved) {
  const sagaName = new Map(sagas.map((s) => [s.id, s.name]));
  const mediaById = new Map(media.map((m) => [m.id, m]));
  const dropped = [];

  // "Last title of a saga": the API turns saga_id into it.
  const lastOfSaga = new Map();
  for (const s of sagas) {
    const members = media.filter((m) => m.saga === s.id).sort(byDate);
    if (members.length) lastOfSaga.set(s.id, members[members.length - 1].id);
  }

  const hintsFor = (m, self) => {
    const out = {};
    for (const rel of ['required', 'optional', 'references']) {
      const ids = [];
      for (const c of m.connections?.[rel] ?? []) {
        const targetId = c.media_id ?? lastOfSaga.get(c.saga_id);
        const target = targetId ? resolved.get(targetId) : undefined;
        if (!target) {
          dropped.push({ from: m.id, to: targetId ?? `saga:${c.saga_id}`, relation: rel });
        } else if (target.id !== self.id && !ids.includes(target.id)) {
          ids.push(target.id);
        }
      }
      if (ids.length) out[rel] = ids;
    }
    return Object.keys(out).length ? out : undefined;
  };

  const groups = [];
  const ordered = [...universes].sort((a, b) => GROUP_ORDER.indexOf(a.id) - GROUP_ORDER.indexOf(b.id));
  for (const u of ordered) {
    const isMcu = u.id === 'mcu';
    const members = media.filter((m) => m.universe === u.id && resolved.has(m.id)).sort(byDate);
    const sections = new Map();
    const seen = new Set();
    for (const m of members) {
      const item = { ...resolved.get(m.id) };
      if (seen.has(item.id)) {
        dropped.push({ from: m.id, to: item.id, relation: 'duplicate item in group' });
        continue;
      }
      seen.add(item.id);
      const hints = hintsFor(m, item);
      if (hints) item.hints = hints;
      const k = sectionKey(m, isMcu);
      if (!sections.has(k.id)) {
        sections.set(k.id, { id: `${u.id}-${k.id}`, name: k.name ?? sagaName.get(k.id) ?? k.id, first: m.release_date ?? '', n: k.n, items: [] });
      }
      sections.get(k.id).items.push(item);
    }
    const list = [...sections.values()].sort((a, b) => (a.n ?? 0) - (b.n ?? 0) || a.first.localeCompare(b.first));
    groups.push({
      id: u.id,
      name: u.name,
      shortName: SHORT_NAMES[u.id] ?? u.short_name,
      color: u.color,
      sections: list.map(({ id, name, items }) => ({ id, name, items })),
    });
  }
  void mediaById;
  return { groups: addByHand(mergeSeasonRuns(groups)), dropped };
}

// ---------------------------------------------------------------- TMDB lookups

function loadKey() {
  if (process.env.VITE_TMDB_API_KEY) return process.env.VITE_TMDB_API_KEY.trim();
  const envFile = join(ROOT, '.env.local');
  if (!existsSync(envFile)) return null;
  const m = /^VITE_TMDB_API_KEY=(.*)$/m.exec(readFileSync(envFile, 'utf8'));
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}

function makeFetcher(key, cacheFile) {
  const cache = cacheFile && existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
  let last = 0;
  return async (path, params) => {
    const ck = `${path}?${new URLSearchParams(params)}`;
    if (cache[ck]) return cache[ck];
    const wait = 150 - (Date.now() - last);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const url = `https://api.themoviedb.org/3${path}?${new URLSearchParams({ api_key: key, language: 'en-US', ...params })}`;
    let res;
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetch(url);
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
    if (!res.ok) throw new Error(`TMDB ${path} answered ${res.status}`);
    const json = await res.json();
    cache[ck] = json;
    if (cacheFile) writeFileSync(cacheFile, JSON.stringify(cache));
    return json;
  };
}

/** Best search result whose title is clearly similar and whose year agrees; otherwise a reason. */
function pickResult(results, type, titles, year) {
  const scored = [];
  for (const r of results ?? []) {
    const names = [type === 'movie' ? r.title : r.name, type === 'movie' ? r.original_title : r.original_name].filter(Boolean);
    const best = Math.max(0, ...titles.flatMap((t) => names.map((n) => sim(t, n))));
    const y = yearOf(type === 'movie' ? r.release_date : r.first_air_date);
    scored.push({ r, sim: best, y, yearOk: year == null || (y != null && Math.abs(y - year) <= 1) });
  }
  const good = scored.filter((s) => s.sim >= ACCEPT && s.yearOk).sort((a, b) => b.sim - a.sim || (b.r.popularity ?? 0) - (a.r.popularity ?? 0));
  if (good.length) return { type, id: good[0].r.id, found: type === 'movie' ? good[0].r.title : good[0].r.name };
  const near = scored.sort((a, b) => b.sim - a.sim)[0];
  return {
    reason: near
      ? `best candidate "${near.r.title ?? near.r.name}" (${near.y ?? '?'}), similarity ${near.sim.toFixed(2)}, ${near.yearOk ? 'year ok' : 'year differs'}`
      : 'no search results',
  };
}

function makeResolver(fetchTmdb) {
  return async (media, season) => {
    const year = yearOf(media.release_date);
    if (season != null) {
      // A series: find it by base title, then confirm the season exists and aired within +-1 year of the dataset date.
      const title = baseTitle(media.title);
      const found = await fetchTmdb('/search/tv', { query: title });
      const tried = [];
      const cands = (found.results ?? [])
        .map((r) => ({ r, sim: Math.max(sim(title, r.name ?? ''), sim(title, r.original_name ?? '')) }))
        .filter((c) => c.sim >= ACCEPT)
        .sort((a, b) => b.sim - a.sim || (b.r.popularity ?? 0) - (a.r.popularity ?? 0))
        .slice(0, 3);
      for (const c of cands) {
        const s = await fetchTmdb(`/tv/${c.r.id}/season/${season}`, {}).catch(() => null);
        const y = yearOf(s?.air_date ?? s?.episodes?.[0]?.air_date);
        if (y != null && year != null && Math.abs(y - year) <= 1) return { type: 'tv', id: c.r.id };
        tried.push(`${c.r.name} (tv:${c.r.id}) season ${season} aired ${y ?? '?'}`);
      }
      return { reason: tried.length ? `series found but season year differs: ${tried.join('; ')}` : 'no clearly similar series' };
    }
    // Specials and unknown kinds are searched as movie and tv; the TMDB type decides the item kind.
    const types = media.mediatype === 'movie' ? ['movie'] : media.mediatype === 'show' ? ['tv'] : ['movie', 'tv'];
    let last = null;
    for (const type of types) {
      const found = await fetchTmdb(`/search/${type}`, { query: media.title });
      const pick = pickResult(found.results, type, [media.title, ...(TITLE_ALIASES[media.id] ?? [])], year);
      if (pick.id) return pick;
      last = pick;
    }
    return last;
  };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args.splice(i, 2)[1] : null;
  };
  const cacheFile = opt('--cache');
  const unmatchedFile = opt('--unmatched');
  const dataset = args[0];
  if (!dataset) throw new Error('usage: build-preset.mjs <datasetDir> [--cache <file>] [--unmatched <file>]');
  const key = loadKey();
  if (!key) throw new Error('VITE_TMDB_API_KEY is missing (environment or .env.local)');

  const dir = join(dataset, 'data');
  const load = (sub) => readdirSync(join(dir, sub)).filter((f) => f.endsWith('.json')).map((f) => readJson(join(dir, sub, f)));
  const media = load('media').sort(byDate);
  const sagas = load('sagas');
  const universes = load('universes');

  const resolver = makeResolver(makeFetcher(key, cacheFile));
  const resolved = new Map();
  const unmatched = [];
  for (const m of media) {
    const r = await mapMedia(m, resolver);
    if (r.item) resolved.set(m.id, r.item);
    else unmatched.push({ id: m.id, title: m.title, date: m.release_date, reason: r.unmatched });
  }
  const { groups, dropped } = buildGroups(media, sagas, universes, resolved);
  const def = presetDefinition(groups);
  writeFileSync(join(ROOT, 'universes/marvel.json'), `${JSON.stringify(def, null, 2)}\n`);

  const hints = groups.flatMap((g) => g.sections.flatMap((s) => s.items)).reduce((n, it) => n + Object.values(it.hints ?? {}).flat().length, 0);
  console.log(`titles ${resolved.size}/${media.length}, groups ${groups.length}, sections ${groups.reduce((n, g) => n + g.sections.length, 0)}, hints ${hints}`);
  console.log(`unmatched ${unmatched.length}`);
  for (const u of unmatched) console.log(`  ${u.id} (${u.date}): ${u.reason}`);
  for (const d of dropped) console.log(`  dropped: ${d.from} -> ${d.to} (${d.relation})`);
  if (unmatchedFile) {
    writeFileSync(unmatchedFile, JSON.stringify({ unmatched, dropped }, null, 2));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
