/**
 * TMDB's genres of films and TV shows in the app's language. The library keeps them in English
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
  // TV shows only.
  'Action & Adventure': 'home.genre.actionAdventure', // i18n-ignore: TMDB's name
  Kids: 'home.genre.kids',
  News: 'home.genre.news',
  Reality: 'home.genre.reality',
  'Sci-Fi & Fantasy': 'home.genre.sciFiFantasy', // i18n-ignore: TMDB's name
  Soap: 'home.genre.soap',
  Talk: 'home.genre.talk',
  'War & Politics': 'home.genre.warPolitics', // i18n-ignore: TMDB's name
};

/** The message naming a genre, for those listed. */
export const genreKey = (genre: string): MessageKey | undefined =>
  Object.prototype.hasOwnProperty.call(GENRES, genre) ? GENRES[genre] : undefined;

export function genreName(genre: string): string {
  const key = genreKey(genre);
  return key ? t(key) : genre;
}
