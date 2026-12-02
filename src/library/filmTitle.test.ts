import { beforeAll, describe, expect, it } from 'vitest';
import { initParser, parseMediaFile } from './parse';
import type { MediaFile } from './api';

function parse(name: string) {
  const file = {
    id: 1,
    path: `D:/Movies/MCU/${name}`,
    parent_dir: 'D:/Movies/MCU',
    file_name: name,
  } as MediaFile;
  return parseMediaFile(file, 'movies', 'D:/Movies');
}

describe('a film name with more than one part after the first dash', () => {
  beforeAll(initParser);

  it.each([
    ['I - Spider-Man - Návrat domů.mkv', 'Spider-Man - Návrat domů'],
    ['I - Thor - Ragnarok.mkv', 'Thor - Ragnarok'],
    ['I - Strážci Galaxie.mkv', 'Strážci Galaxie'],
    // guessit reads "Ia" as the title and the rest as two alternative titles;
    // both are kept, not only the first (the number is then no number).
    ['Ia - Spider-Man - Návrat domů.mkv', 'Ia - Spider-Man - Návrat domů'],
  ])('%s is %s', (name, title) => {
    expect(parse(name).title).toBe(title);
  });
});
