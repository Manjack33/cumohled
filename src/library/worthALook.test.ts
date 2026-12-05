/**
 * Worth a look: what today's parser reads differently from what the old rules
 * stored, with the real guessit-js, and the sentence each entry says.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { initParser, parseForLibrary } from './parse';
import type { LibraryRoot } from './api';
import { compareParse, runWorthALook, whyWords, type Why, type WorthTodo } from './worthALook';

let todo: WorthTodo[] = [];
const calls: [string, Record<string, unknown>][] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    calls.push([command, args]);
    if (command === 'worth_a_look_next') return todo.splice(0);
    if (command === 'reread_files') return (args.fileIds as number[]).length;
    return (args.found as unknown[] | undefined)?.length ?? 0;
  }),
}));

const roots: LibraryRoot[] = [{ id: 1, path: 'D:/Movies', kind: 'movies' } as LibraryRoot];

/** A file as an older version left it: matched by score, with what it read then. */
function matched(
  path: string,
  stored: { title: string; year: number | null },
  reason = 'title 100%, year exact',
  linked: { title: string; year: number | null } = { title: 'Back to the Future', year: 1985 }
): WorthTodo {
  const cut = path.lastIndexOf('/');
  return {
    id: 1,
    path,
    parent_dir: path.slice(0, cut),
    file_name: path.slice(cut + 1),
    size_bytes: 1,
    missing: false,
    match_status: 'matched',
    parsed_title: stored.title,
    parsed_year: stored.year,
    parsed_season: null,
    parsed_episode: null,
    parsed_kind: 'movie',
    parsed_from: 'parent',
    title_id: 1,
    match_confidence: 1,
    match_reason: reason,
    matched_title: linked.title,
    episode_name: null,
    title_year: linked.year,
  };
}

const check = (file: WorthTodo) => {
  if (file.parsed_title === 'Dune') file.matched_title = 'Dune';
  return compareParse(file, parseForLibrary(file, roots));
};

beforeAll(async () => {
  await initParser();
});

describe('reading a matched file again', () => {
  it('lists the trilogy parts the old rules read as the first film', () => {
    const old = { title: 'Back to the Future', year: 1985 };
    const dir = 'D:/Movies/Back to the Future (1985)';
    const two = check(matched(`${dir}/Back to the Future Part II.mkv`, old));
    const three = check(matched(`${dir}/Back to the Future Part III.mkv`, old));
    expect(two).toMatchObject({ kind: 'title', was: 'Back to the Future' });
    expect(three).toMatchObject({ kind: 'title', was: 'Back to the Future' });
    expect(whyWords(JSON.stringify(two), 'Back to the Future')).toBe(
      'The file\'s own name says Part 2, which Čumahleď did not read before. It is linked to “Back to the Future”.'
    );
    // The first film itself reads as it did: not listed.
    expect(check(matched(`${dir}/Back to the Future (1985).mkv`, old))).toBeNull();
  });

  it('lists a tie settled by popularity with no year, and not one with a year', () => {
    const tie = 'title 100%, no candidate year; tie vs "Dune" broken by popularity';
    const dune = check(matched('D:/Movies/Dune.mkv', { title: 'Dune', year: null }, tie));
    expect(dune).toEqual({ kind: 'tie' });
    expect(whyWords(JSON.stringify(dune), 'Dune')).toMatch(/gives no year.*“Dune”, which is not always/);
    // Against a title of another name the new rule settles it the same way.
    const other = 'title 100%; tie vs "Dune: Part One" broken by popularity';
    expect(check(matched('D:/Movies/Dune.mkv', { title: 'Dune', year: null }, other))).toBeNull();
    expect(
      check(matched('D:/Movies/Dune (2021).mkv', { title: 'Dune', year: 2021 }, tie))
    ).toBeNull();
    // Votes with a year still settle a tie under the new rules.
    expect(
      check(matched('D:/Movies/Dune.mkv', { title: 'Dune', year: null }, 'title 100%; tie vs "Dune" broken by votes'))
    ).toBeNull();
  });

  it('does not list a file an older parser read another way that is still linked right', () => {
    const name = 'The.Godfather.Part.II.1974.1080p.BluRay.x264-GRP.mkv';
    const file = matched(
      `D:/Movies/${name}`,
      { title: 'The Godfather', year: 1974 },
      'title 100%, year exact',
      { title: 'The Godfather Part II', year: 1974 }
    );
    expect(check(file)).toBeNull();
    // Linked to the first part, the same reading is worth a look.
    file.matched_title = 'The Godfather';
    file.title_year = 1972;
    expect(check(file)).toMatchObject({ kind: 'title' });
  });

  it('lists a hyphenated title an older parser cut in two and linked to the second half', () => {
    // 0.15.1 read `Spider-Man.2002.mkv` as "Man" by a release group "Spider".
    const wrong = matched(
      'D:/Movies/Spider-Man.2002.mkv',
      { title: 'Man', year: 2002 },
      'title 100%, year exact',
      { title: 'Man', year: 2002 }
    );
    const why = check(wrong);
    expect(why).toMatchObject({ kind: 'title', was: 'Man' });
    expect(whyWords(JSON.stringify(why), 'Man')).toContain('Spider-Man');
    // Linked to the right film all along: nothing to look at.
    const right = matched(
      'D:/Movies/Spider-Man.2002.mkv',
      { title: 'Man', year: 2002 },
      'title 100%, year exact',
      { title: 'Spider-Man', year: 2002 }
    );
    expect(check(right)).toBeNull();
  });

  it('does not list a name that only differs in spelling', () => {
    expect(check(matched('D:/Movies/Heat (1995)/Heat.1995.mkv', { title: 'heat', year: 1995 }))).toBeNull();
  });

  it('says a year read differently', () => {
    const why: Why = { kind: 'year', was: 1985, now: null };
    expect(whyWords(JSON.stringify(why), 'X')).toBe('Read again, the file gives no year; it was read as 1985.');
    expect(whyWords(JSON.stringify({ kind: 'year', was: 1985, now: 1989 }), 'X')).toBe(
      "Read again, the file's name says 1989, not 1985."
    );
  });
});

describe('an episode matched under older rules', () => {
  const tv: LibraryRoot[] = [{ id: 1, path: 'D:/TV', kind: 'tv' } as LibraryRoot];
  const read = async (files: WorthTodo[]) => {
    todo = files;
    await runWorthALook(tv, async (batch) => batch.map((f) => parseForLibrary(f, tv)));
  };
  const sent = (command: string) => calls.filter((c) => c[0] === command).map((c) => c[1]);
  function episode(id: number, stored: string, linked: string): WorthTodo {
    return {
      ...matched('D:/TV/Batman Beyond/Serie 1/S01E05.Meltdown.mkv', { title: stored, year: null },
        'title 100%, no candidate year', { title: linked, year: null }),
      id,
      parsed_season: 1,
      parsed_episode: 5,
      parsed_kind: 'episode',
      parsed_from: 'file',
    };
  }

  beforeEach(() => {
    calls.length = 0;
  });

  it('goes back to be matched when its name now reads as another show', async () => {
    await read([episode(11, 'Meltdown', 'Meltdown')]);
    expect(sent('reread_files')).toEqual([{ fileIds: [11] }]);
    expect(sent('worth_a_look_save')).toEqual([{ done: [11], found: [] }]);
    // Taken back before it leaves the list: a stop in between loses nothing.
    expect(calls.map((c) => c[0]).slice(1, 3)).toEqual(['reread_files', 'worth_a_look_save']);
  });

  it('is left alone when it reads as it did', async () => {
    await read([episode(12, 'Batman Beyond', 'Batman Beyond')]);
    expect(sent('reread_files')).toEqual([]);
    expect(sent('worth_a_look_save')).toEqual([{ done: [12], found: [] }]);
  });

  it('is left alone while its file is not there, and listed for later', async () => {
    await read([{ ...episode(13, 'Meltdown', 'Meltdown'), missing: true }]);
    expect(sent('reread_files')).toEqual([]);
    expect(sent('worth_a_look_save')[0].found).toHaveLength(1);
  });

  it('a film is only listed, as before', async () => {
    const old = { title: 'Back to the Future', year: 1985 };
    await read([matched('D:/Movies/Back to the Future (1985)/Back to the Future Part II.mkv', old)]);
    expect(sent('reread_files')).toEqual([]);
    expect(sent('worth_a_look_save')[0].found).toHaveLength(1);
  });
});
