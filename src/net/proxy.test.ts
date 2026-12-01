import { describe, expect, it } from 'vitest';
import { isRemote, mayFetch } from './proxy';

describe('pictures', () => {
  it('come from the internet only from TMDB', () => {
    expect(mayFetch('https://image.tmdb.org/t/p/w185/a.jpg')).toBe(true);
    expect(mayFetch('https://pictures.example.com/a.jpg')).toBe(false);
    expect(mayFetch('https://image.tmdb.org.example.com/a.jpg')).toBe(false);
    expect(mayFetch('http://image.tmdb.org/t/p/w185/a.jpg')).toBe(false);
  });

  /** Windows and Android serve the app's own files over http://…localhost. */
  it('are not the internet when they are the app’s own', () => {
    expect(isRemote('http://asset.localhost/C%3A%2Fart%2F1.jpg')).toBe(false);
    expect(isRemote('http://thumb.localhost/1.jpg?w=300')).toBe(false);
    expect(isRemote('asset://localhost/art/1.jpg')).toBe(false);
    expect(isRemote('https://pictures.example.com/a.jpg')).toBe(true);
    expect(isRemote('https://localhost.example.com/a.jpg')).toBe(true);
  });
});
