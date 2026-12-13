import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { baseTitle, buildGroups, makeId, mapMedia, mergeSeasonRuns, presetDefinition, seasonNumber } from './build-preset.mjs';

const shipped = JSON.parse(readFileSync(new URL('../../universes/marvel.json', import.meta.url), 'utf8'));

const m = (id, extra = {}) => ({
  id,
  title: id,
  release_date: '2010-01-01',
  mediatype: 'movie',
  universe: 'mcu',
  saga: 'infinite-saga',
  phase: 1,
  summary: 'SECRET SUMMARY',
  connections: { required: [], optional: [], references: [] },
  ...extra,
});

test('seasonNumber and baseTitle', () => {
  assert.equal(seasonNumber({ id: 'loki-season-2', title: 'Loki (Season 2)' }), 2);
  assert.equal(seasonNumber({ id: 'daredevil-born-again', title: 'Daredevil: Born Again (Season 1)' }), 1);
  assert.equal(seasonNumber({ id: 'x', title: 'Hawkeye' }), null);
  assert.equal(baseTitle('Loki (Season 2)'), 'Loki');
  assert.equal(baseTitle('Daredevil Season 1'), 'Daredevil');
});

test('mapMedia: kinds, ids and no summary', async () => {
  const movie = await mapMedia(m('iron-man', { title: 'Iron Man' }), async () => ({ type: 'movie', id: 1726 }));
  assert.deepEqual(movie.item, { id: 'movie:1726', kind: 'movie', tmdb: { type: 'movie', id: 1726 }, title: 'Iron Man', year: 2010 });
  assert.ok(!JSON.stringify(movie).includes('SECRET'));
  const show = await mapMedia(m('hawkeye', { title: 'Hawkeye', mediatype: 'show' }), async () => ({ type: 'tv', id: 88329 }));
  assert.equal(show.item.kind, 'show');
  assert.equal(show.item.id, 'tv:88329');
  const season = await mapMedia(m('loki-season-2', { title: 'Loki (Season 2)', mediatype: 'show' }), async () => ({ type: 'tv', id: 84958 }));
  assert.equal(season.item.kind, 'season');
  assert.equal(season.item.season, 2);
  assert.equal(season.item.id, 'tv:84958:s2');
  assert.equal(season.item.title, 'Loki');
  const special = await mapMedia(m('wbn', { mediatype: 'special' }), async () => ({ type: 'movie', id: 5 }));
  assert.equal(special.item.kind, 'movie');
  const none = await mapMedia(m('x'), async () => ({ reason: 'weak' }));
  assert.deepEqual(none, { unmatched: 'weak' });
  assert.equal(makeId({ type: 'tv', id: 3 }, 1), 'tv:3:s1');
});

test('buildGroups: sections, hints, saga link and dropped hints', async () => {
  const media = [
    m('a', { release_date: '2008-05-02' }),
    m('b', { release_date: '2010-05-07', connections: { required: [{ media_id: 'a' }], optional: [{ media_id: 'gone' }], references: [{ saga_id: 'infinite-saga' }] } }),
    m('c', { release_date: '2012-05-04', phase: 2 }),
    m('gone', { release_date: '2013-01-01' }),
    m('n', { universe: 'netflix', saga: 'defenders-saga', phase: undefined }),
  ];
  const sagas = [{ id: 'infinite-saga', name: 'Infinity' }, { id: 'defenders-saga', name: 'Defenders' }];
  const universes = [
    { id: 'netflix', name: 'Netflix', short_name: 'Netflix', color: '#e50914' },
    { id: 'mcu', name: 'MCU', short_name: 'MCU', color: '#ef4444' },
  ];
  const resolved = new Map();
  let n = 0;
  for (const x of media) if (x.id !== 'gone') resolved.set(x.id, { id: `movie:${++n}`, kind: 'movie', tmdb: { type: 'movie', id: n }, title: x.id, year: 2000 });
  const { groups, dropped } = buildGroups(media, sagas, universes, resolved);
  assert.deepEqual(groups.map((g) => g.id), ['mcu', 'netflix']);
  assert.equal(groups[0].shortName, 'MCU');
  assert.equal(groups[0].color, '#ef4444');
  assert.deepEqual(groups[0].sections.map((s) => s.name), ['Phase 1', 'Phase 2']);
  assert.equal(groups[1].sections[0].name, 'Defenders');
  const b = groups[0].sections[0].items.find((i) => i.title === 'b');
  // saga_id -> last title of the saga is 'gone' (unmatched), so that hint is dropped as well.
  assert.deepEqual(b.hints, { required: ['movie:1'] });
  assert.equal(dropped.length, 2);
});

test('mergeSeasonRuns: only seasons that follow immediately become one item', () => {
  const s = (n, hints) => ({ id: `tv:7:s${n}`, kind: 'season', tmdb: { type: 'tv', id: 7 }, season: n, title: 'Show', year: 2000 + n, ...(hints ? { hints } : {}) });
  const film = (hints) => ({ id: 'movie:1', kind: 'movie', tmdb: { type: 'movie', id: 1 }, title: 'Film', year: 2003, ...(hints ? { hints } : {}) });
  const groups = mergeSeasonRuns([
    {
      sections: [
        {
          items: [
            s(1, { optional: ['movie:9'] }),
            s(2, { required: ['tv:7:s1', 'movie:9'] }),
            s(3, { required: ['tv:7:s2'] }),
            film({ required: ['tv:7:s3'], optional: ['tv:7:s1', 'tv:7:s2'] }),
            s(4, { required: ['tv:7:s3'] }),
          ],
        },
        { items: [s(5)] },
      ],
    },
  ]);
  const [first, second] = groups[0].sections;
  assert.deepEqual(first.items.map((i) => [i.id, i.season, i.seasonTo]), [
    ['tv:7:s1', 1, 3],
    ['movie:1', undefined, undefined],
    ['tv:7:s4', 4, undefined],
  ]);
  assert.equal(first.items[0].year, 2001);
  assert.deepEqual(first.items[0].hints, { required: ['movie:9'] });
  assert.deepEqual(first.items[1].hints, { required: ['tv:7:s1'] });
  assert.deepEqual(first.items[2].hints, { required: ['tv:7:s1'] });
  // A section break parts them.
  assert.deepEqual(second.items.map((i) => i.id), ['tv:7:s5']);
});

test('presetDefinition: writes every top level field of the shipped Marvel file', () => {
  const def = presetDefinition(shipped.groups);
  assert.deepEqual(Object.keys(def), Object.keys(shipped));
  assert.deepEqual(def, shipped);
});

test('buildGroups: group names as shipped, and the works added by hand', () => {
  // The shipped file also holds groups added by hand, which the dataset has not.
  const fromDataset = shipped.groups.filter((g) => !g.id.startsWith('group-'));
  const universes = fromDataset.map((g) => ({
    id: g.id,
    name: g.name,
    // As the dataset words the two that were renamed.
    short_name: { 'fox-marvel-cinematic-universe': 'Fox MCU', 'sonys-spider-man-universe': 'SSU' }[g.id] ?? g.shortName,
    color: g.color,
  }));
  const media = [m('hit-monkey', { universe: 'marvel-television', saga: undefined, phase: undefined, release_date: '2021-11-17' })];
  const resolved = new Map([['hit-monkey', { id: 'tv:1', kind: 'show', tmdb: { type: 'tv', id: 1 }, title: 'Hit-Monkey', year: 2021 }]]);
  const { groups } = buildGroups(media, [], universes, resolved);
  assert.deepEqual(
    groups.map((g) => [g.id, g.name, g.shortName, g.color]),
    fromDataset.map((g) => [g.id, g.name, g.shortName, g.color])
  );
  const television = groups.find((g) => g.id === 'marvel-television');
  const other = television.sections.find((s) => s.id === 'marvel-television-other');
  const inFile = shipped.groups.flatMap((g) => g.sections.flatMap((s) => s.items)).find((i) => i.id === 'tv:138502');
  assert.deepEqual(other.items.map((i) => i.id), ['tv:1', 'tv:138502']);
  assert.deepEqual(other.items[1], inFile);
});

test('buildGroups: a work added by hand is not added twice', () => {
  const universes = [{ id: 'marvel-television', name: 'Marvel Television', short_name: 'Marvel TV', color: '#a855f7' }];
  const media = [m('x-men-97', { universe: 'marvel-television', saga: undefined, phase: undefined })];
  const resolved = new Map([['x-men-97', { id: 'tv:138502', kind: 'show', tmdb: { type: 'tv', id: 138502 }, title: "X-Men '97", year: 2024 }]]);
  const { groups } = buildGroups(media, [], universes, resolved);
  assert.equal(groups[0].sections.flatMap((s) => s.items).length, 1);
});
