/**
 * Words after an episode's numbering never name the show, whatever field
 * guessit puts them in. The minified parser answered `title` where the package
 * answers `alternative_title`; this stand-in does the same on purpose.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { initParser, parseMediaFile } from './parse';
import type { MediaFile } from './api';

vi.mock('guessit-js', async (original) => {
  const real = await original<typeof import('guessit-js')>();
  return {
    ...real,
    guessit: (...args: Parameters<typeof real.guessit>) => {
      const raw = { ...(real.guessit(...args) as Record<string, unknown>) };
      if (raw.title === undefined && raw.alternative_title !== undefined) {
        raw.title = raw.alternative_title;
        delete raw.alternative_title;
      }
      return raw;
    },
  };
});

function parse(path: string, kind: 'movies' | 'tv') {
  const cut = path.lastIndexOf('/');
  const file = {
    id: 1,
    path,
    parent_dir: path.slice(0, cut),
    file_name: path.slice(cut + 1),
  } as MediaFile;
  return parseMediaFile(file, kind, 'D:/TV');
}

describe('guessit calling the words after the numbering a title', () => {
  beforeAll(initParser);

  it.each([
    'S01E05.Meltdown.mkv',
    's01e05 - Meltdown.mkv',
    '1x05 Meltdown.mkv',
    '05 - Meltdown.mkv',
    'E05 - Meltdown.mkv',
  ])('%s is still named by its folder', (name) => {
    expect(parse(`D:/TV/Batman Beyond/Serie 1/${name}`, 'tv')).toMatchObject({
      title: 'Batman Beyond',
      season: 1,
      episode: 5,
    });
  });

  it('the same in a film folder for S01E05', () => {
    expect(parse('D:/TV/Batman Beyond/S01E05.Meltdown.mkv', 'movies').title).toBe('Batman Beyond');
  });

  it('with no folder to name it, the file has no title', () => {
    expect(parse('D:/TV/S01E05.Meltdown.mkv', 'tv').title).toBeNull();
  });
});
