import { describe, expect, it } from 'vitest';
import { splitLeadingNumber, stripLeadingNumber } from './leadingNumber';
import { isLanguageFolder, stripLanguageTags } from './titleTags';

describe('a running number in front of a name', () => {
  it.each([
    ['I - Thor - Ragnarok', 'Thor - Ragnarok', 'I'],
    ['II - Quantum of Solace.mkv', 'Quantum of Solace.mkv', 'II'],
    ['18 - Thor - Ragnarok', 'Thor - Ragnarok', '18'],
    ['06 - Aquaman.mkv', 'Aquaman.mkv', '06'],
    ['09 - Petrolejovy princ (1965).mkv', 'Petrolejovy princ (1965).mkv', '09'],
    ['1- Justice.League.Crisis.On.Two.Earths.2010.mkv', 'Justice.League.Crisis.On.Two.Earths.2010.mkv', '1'],
    ['10. Dobytí severního pólu.avi', 'Dobytí severního pólu.avi', '10'],
    ['XIV - Poslední díl', 'Poslední díl', 'XIV'],
  ])('%s loses it', (name, rest, number) => {
    expect(splitLeadingNumber(name)).toEqual({ name: rest, number });
  });

  it.each([
    '12 Angry Men',
    '21 Jump Street',
    '2012 - The Film',
    '1917 - Something',
    'X - Men',
    'X-Men III - Poslední vzdor.mkv',
    'Batman I - Začíná.mkv',
    'Epizoda IV - Nová naděje.mkv',
    'Thor - Ragnarok',
    '12 - 3',
    '300',
    'I - 1',
  ])('%s is a name as it stands', (name) => {
    expect(stripLeadingNumber(name)).toBe(name);
  });
});

describe('language tags after a title', () => {
  it.each([
    ['Killers Of The Flower Moon CZtit', 'Killers Of The Flower Moon'],
    ['Červený Trpaslík Země zaslíbená cz dabing', 'Červený Trpaslík Země zaslíbená'],
    ['Bláznivá střela 1 novinka CZ dabing', 'Bláznivá střela 1'],
    ['The Movie CZ-EN', 'The Movie'],
    ['The Fantastic Four First Steps CZ tit', 'The Fantastic Four First Steps'],
  ])('%s → %s', (title, clean) => {
    expect(stripLanguageTags(title)).toBe(clean);
  });

  it('leaves real titles and a lone word', () => {
    expect(stripLanguageTags('Hd Mobile')).toBe('Hd Mobile');
    expect(stripLanguageTags('CZ')).toBe('CZ');
    expect(stripLanguageTags('Spider-Man - Návrat domů')).toBe('Spider-Man - Návrat domů');
  });

  it('knows a language folder', () => {
    expect(isLanguageFolder('ENG')).toBe(true);
    expect(isLanguageFolder('CZ dabing')).toBe(true);
    expect(isLanguageFolder('Engineers')).toBe(false);
  });
});
