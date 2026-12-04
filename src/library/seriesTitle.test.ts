import { describe, expect, it } from 'vitest';
import { seriesTitle } from './seriesTitle';

describe('the name a film series is shown under', () => {
  const cases: [string, string][] = [
    ['The Avengers Collection', 'The Avengers'],
    ['Alien COLLECTION', 'Alien'],
    ['Avengers (kolekce)', 'Avengers'],
    ['Vetřelec - kolekce', 'Vetřelec'],
    ['Harry Potter kolekce', 'Harry Potter'],
    ['Harry Potter – Kolekce', 'Harry Potter'],
    ['James Bond: filmová kolekce', 'James Bond'],
    ['Piráti z Karibiku (filmová kolekce)', 'Piráti z Karibiku'],
    ['Kolekce Vetřelec', 'Vetřelec'],
    ['Star Wars - The Collection', 'Star Wars'],
    ['Toy Story [Collection]', 'Toy Story'],
    ['Alien Collection (1979)', 'Alien (1979)'],
    // TMDB's wording in other languages offered for details.
    ['Shrek - Kolekcia', 'Shrek'],
    ['Shrek Kolekcja', 'Shrek'],
    ['James-Bond-Filmreihe', 'James-Bond'],
    ['Alien Sammlung', 'Alien'],
    ['Alien - Saga Collection', 'Alien - Saga'],
    ['Colección Alien', 'Alien'],
    ['Alien - La colección', 'Alien'],
    ['Colección de Alien', 'Alien'],
    ['Alien - Coleção', 'Alien'],
    ['Alien - Collezione', 'Alien'],
    ['Чужой (Коллекция)', 'Чужой'],
    ['Yaratık Koleksiyonu', 'Yaratık'],
    ['エイリアンコレクション', 'エイリアン'],
    ['에이리언 컬렉션', '에이리언'],
    ['异形（合集）', '异形'],
  ];
  it.each(cases)('%s -> %s', (stored, shown) => {
    expect(seriesTitle(stored)).toBe(shown);
  });

  it('leaves other names alone', () => {
    for (const name of [
      'The LEGO Movie',
      'Millennium Trilogy',
      'Die Hard',
      'The Collector',
      'Recollection',
      'Kolekcionář',
      'The Collection Agency',
      'Spider-Man: Spider-Verse',
    ]) {
      expect(seriesTitle(name)).toBe(name);
    }
    expect(seriesTitle('The LEGO Movie Collection')).toBe('The LEGO Movie');
  });

  it('keeps a name that is nothing but the word', () => {
    expect(seriesTitle('Collection')).toBe('Collection');
    expect(seriesTitle('(kolekce)')).toBe('(kolekce)');
  });
});
