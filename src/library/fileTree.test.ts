import { afterEach, describe, expect, it } from 'vitest';
import { identifiedAs, isProblem, recognisedCount, type TreeFile } from './fileTree';
import { showLanguageForTest } from '../i18n';

afterEach(() => showLanguageForTest('en'));

const file = (over: Partial<TreeFile>): TreeFile => ({
  file_id: 1,
  path: '/tv/a.mkv',
  file_name: 'a.mkv',
  missing: false,
  match_status: 'matched',
  title_id: 1,
  title: 'Batman Beyond',
  year: 1999,
  is_series: true,
  season: 1,
  episode: 5,
  episode_last: null,
  episode_name: 'Meltdown',
  ...over,
});

const film = file({ title: 'Heat', year: 1995, is_series: false, season: null, episode: null, episode_name: null });
const unknown = file({ match_status: 'unmatched', title_id: null, title: null });

describe('identifiedAs', () => {
  it('names an episode by its show, numbers and name', () => {
    expect(identifiedAs(file({}))).toBe('Batman Beyond · S01E05 · Meltdown');
    expect(identifiedAs(file({ episode_name: null }))).toBe('Batman Beyond · S01E05');
  });

  it('names both episodes of a double file', () => {
    expect(identifiedAs(file({ episode_last: 6, episode_name: null }))).toBe('Batman Beyond · S01E05-E06');
  });

  it('says what it can without numbers', () => {
    expect(identifiedAs(file({ season: null, episode: null, episode_name: null }))).toBe('Batman Beyond');
  });

  it('names a film with its year', () => {
    expect(identifiedAs(film)).toBe('Heat (1995)');
    expect(identifiedAs({ ...film, year: null })).toBe('Heat');
  });

  it('says what is not recognised, and what was set aside', () => {
    expect(identifiedAs(unknown)).toBe('Not recognised');
    expect(identifiedAs({ ...unknown, match_status: 'ignored' })).toBe('Ignored');
    showLanguageForTest('cs');
    expect(identifiedAs(unknown)).toBe('Nerozpoznáno');
    expect(identifiedAs({ ...unknown, match_status: 'ignored' })).toBe('Ignorováno');
  });

  it('says nothing of a Videos folder’s file', () => {
    expect(identifiedAs({ ...unknown, match_status: 'video' })).toBe('');
  });
});

describe('problems only', () => {
  it('is a video there and not recognised', () => {
    expect(isProblem(unknown)).toBe(true);
    expect(isProblem(file({ match_status: 'parsed', title_id: null, title: null }))).toBe(true);
    expect(isProblem(film)).toBe(false);
    expect(isProblem({ ...unknown, missing: true })).toBe(false);
    expect(isProblem({ ...unknown, match_status: 'ignored' })).toBe(false);
    expect(isProblem({ ...unknown, match_status: 'video' })).toBe(false);
  });

  it('counts a level with all below it', () => {
    const level = {
      folders: [{ path: '/tv/S', name: 'S', total: 4, identified: 3, episodes: 4 }],
      files: [film, unknown, { ...unknown, match_status: 'ignored' }, { ...film, missing: true }],
    };
    expect(recognisedCount(level)).toEqual({ identified: 4, total: 6 });
  });
});
