import { describe, expect, it } from 'vitest';
import { parseLanguageFile, pickLanguage, translate, type Layer } from './core';

const en: Layer = {
  locale: 'en',
  texts: { hi: 'Hello {name}', files: { one: '{n} file', other: '{n} files' }, only: 'English only' },
};
const cs: Layer = {
  locale: 'cs',
  texts: {
    hi: 'Ahoj {name}',
    files: { one: '{n} soubor', few: '{n} soubory', many: '{n} souboru', other: '{n} souborů' },
  },
};

describe('translate', () => {
  it('translates and fills', () => expect(translate([cs, en], 'hi', { name: 'Eva' })).toBe('Ahoj Eva'));
  it.each([
    [0, '0 souborů'],
    [1, '1 soubor'],
    [3, '3 soubory'],
    [5, '5 souborů'],
    [1.5, '1.5 souboru'],
  ])('czech plural %s', (n, out) => expect(translate([cs, en], 'files', { n })).toBe(out));
  it('takes “other” for a form a language file lacks', () =>
    expect(
      translate([{ locale: 'cs', texts: { files: { other: '{n} souborů' } } }, en], 'files', { n: 3 })
    ).toBe('3 souborů'));
  it('falls back to English', () => expect(translate([cs, en], 'only')).toBe('English only'));
  it('uses the fallback layer’s own plural rules', () =>
    expect(translate([{ locale: 'fr', texts: {} }, en], 'files', { n: 0 })).toBe('0 files'));
  it('shows an unknown key as itself', () => expect(translate([en], 'nope')).toBe('nope'));
  it('does not take an object’s own words for a key', () =>
    expect(translate([en], 'constructor')).toBe('constructor'));
  it('leaves a missing parameter visible', () => expect(translate([en], 'hi')).toBe('Hello {name}'));
  it('puts a value in as it is, braces and dollars included', () =>
    expect(translate([en], 'hi', { name: '$& {name}' })).toBe('Hello $& {name}'));
});

describe('parseLanguageFile', () => {
  it('reads a file with a BOM', () =>
    expect(parseLanguageFile('cs', '\uFEFF{"_name":"Čeština","a":"A"}')).toEqual({
      code: 'cs',
      name: 'Čeština',
      texts: { a: 'A' },
    }));
  it('drops only the bad entries', () =>
    expect(parseLanguageFile('de', '{"a":"A","b":5,"c":{"one":"x"},"d":null}')).toEqual({
      code: 'de',
      name: 'de',
      texts: { a: 'A' },
    }));
  it('drops a plural with a form that is not text', () =>
    expect(parseLanguageFile('de', '{"c":{"one":5,"other":"x"}}')?.texts).toEqual({}));
  it.each(['', '{', '[]', '"x"', 'null'])('rejects %j', (text) =>
    expect(parseLanguageFile('de', text)).toBeNull()
  );
});

describe('pickLanguage', () => {
  it.each([
    ['auto', 'cs-CZ', ['en', 'cs'], 'cs'],
    [null, 'de-DE', ['en', 'cs'], 'en'],
    ['cs', 'en-US', ['en', 'cs'], 'cs'],
    ['xx', 'cs', ['en', 'cs'], 'cs'],
    ['auto', 'pt-PT', ['en', 'pt-BR'], 'pt-BR'],
    ['auto', 'pt-PT', ['en', 'pt-BR', 'pt-PT'], 'pt-PT'],
    ['auto', null, ['en', 'cs'], 'en'],
  ])('picks %s / %s', (choice, system, available, out) =>
    expect(pickLanguage(choice, system, available)).toBe(out)
  );
});
