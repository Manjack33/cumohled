/** Search results worded in the language of film details (match.ts, `worded`). */
import { describe, expect, it } from 'vitest';
import { worded } from './match';
import type { Candidate } from './score';

const parasite: Candidate = {
  providerId: '1',
  title: 'Parasite',
  year: 2019,
  originalTitle: '기생충',
  originalLanguage: 'ko',
  overview: 'English words.',
};

describe('worded', () => {
  it('takes the translated title and description', () => {
    const c = worded(parasite, { title: 'Parazit', overview: 'Česky.' }, 'cs-CZ');
    expect([c.title, c.overview]).toEqual(['Parazit', 'Česky.']);
  });

  it('keeps English where TMDB answers with the original title and no description', () => {
    const c = worded(parasite, { title: '기생충', overview: null }, 'cs-CZ');
    expect([c.title, c.overview]).toEqual(['Parasite', 'English words.']);
  });

  it('keeps the original title of a film made in that language', () => {
    const film: Candidate = { ...parasite, title: 'Cosy Dens', originalTitle: 'Pelíšky', originalLanguage: 'cs' };
    expect(worded(film, { title: 'Pelíšky' }, 'cs-CZ').title).toBe('Pelíšky');
  });
});
