/**
 * TMDB's film genres in the app's language. The library keeps them in English
 * (providers.ts); one not listed here is shown as stored.
 */
import { t, type MessageKey } from '../i18n';

const GENRES: Record<string, MessageKey> = {
  Action: 'home.genre.action',
  Adventure: 'home.genre.adventure',
  Animation: 'home.genre.animation',
  Comedy: 'home.genre.comedy',
  Crime: 'home.genre.crime',
  Documentary: 'home.genre.documentary',
  Drama: 'home.genre.drama',
  Family: 'home.genre.family',
  Fantasy: 'home.genre.fantasy',
  History: 'home.genre.history',
  Horror: 'home.genre.horror',
  Music: 'home.genre.music',
  Mystery: 'home.genre.mystery',
  Romance: 'home.genre.romance',
  'Science Fiction': 'home.genre.scienceFiction', // i18n-ignore: TMDB's name
  'TV Movie': 'home.genre.tvMovie', // i18n-ignore: TMDB's name
  Thriller: 'home.genre.thriller',
  War: 'home.genre.war',
  Western: 'home.genre.western',
};

export function genreName(genre: string): string {
  return Object.prototype.hasOwnProperty.call(GENRES, genre) ? t(GENRES[genre]) : genre;
}
