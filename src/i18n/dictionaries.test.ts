/**
 * Every language that ships has every English text, with the same
 * placeholders and the plural forms its grammar needs.
 */
import { describe, expect, it } from 'vitest';
import { parseLanguageFile, type Dictionary, type PluralForms } from './core';

const files = import.meta.glob('../../languages/*.json', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

const codeOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.json'.length);

function read(code: string, text: string) {
  const file = parseLanguageFile(code, text);
  if (!file) throw new Error(`${code}.json cannot be read`);
  return file;
}

const english = read('en', files['../../languages/en.json']).texts;

const placeholders = (value: Dictionary[string]) => {
  const texts = typeof value === 'string' ? [value] : Object.values(value);
  return [...new Set(texts.flatMap((t) => t.match(/\{\w+\}/g) ?? []))].sort();
};

describe('built-in languages', () => {
  it('has English and Czech', () => {
    expect(Object.keys(files).map(codeOf)).toEqual(expect.arrayContaining(['en', 'cs']));
  });

  // The privacy test reads every quoted `a.b.app` in the code as a web address.
  it('has no key that reads as one', () => {
    expect(Object.keys(english).filter((k) => /\.(com|org|net|tv|app|io|dev)$/.test(k))).toEqual([]);
  });

  for (const [path, text] of Object.entries(files)) {
    const code = codeOf(path);
    describe(code, () => {
      it('names itself, and no entry is dropped on reading', () => {
        const raw = JSON.parse(text) as Record<string, unknown>;
        expect(typeof raw._name).toBe('string');
        expect(Object.keys(read(code, text).texts)).toEqual(
          Object.keys(raw).filter((k) => k !== '_name')
        );
      });

      if (code === 'en') return;
      const own = read(code, text).texts;

      it('has the same keys as English', () => {
        expect(Object.keys(own).sort()).toEqual(Object.keys(english).sort());
      });

      it('keeps every placeholder', () => {
        for (const [key, value] of Object.entries(own)) {
          if (!(key in english)) continue;
          expect(placeholders(value), key).toEqual(placeholders(english[key]));
        }
      });

      it('has the plural forms its grammar needs', () => {
        const needed = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
        for (const [key, value] of Object.entries(own)) {
          if (!(key in english)) continue;
          expect(typeof value, key).toBe(typeof english[key]);
          if (typeof value === 'object') {
            expect(Object.keys(value as PluralForms), key).toEqual(expect.arrayContaining(needed));
          }
        }
      });
    });
  }
});
