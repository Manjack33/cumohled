import { describe, expect, it } from 'vitest';
import { chooseLogos, parseLogoName, posterFor, reportBrokenLogo, userLogoFiles, type LogoFile } from './logos';
import type { Entry } from './store';

const f = (id: string, ext: string, url = `${id}.${ext}`): LogoFile => ({ id, ext, url });

describe('universe logos', () => {
  it('reads the universe id and extension from a file name', () => {
    expect(parseLogoName('/x/logos/marvel.svg')).toEqual({ id: 'marvel', ext: 'svg' });
    expect(parseLogoName('C:\\d\\My-Universe_2.PNG')).toEqual({ id: 'My-Universe_2', ext: 'png' });
    expect(parseLogoName('logos/README.md')).toBeNull();
    expect(parseLogoName('logos/a b.svg')).toBeNull();
    expect(parseLogoName('logos/.svg')).toBeNull();
  });

  it('has no logo for anyone when there are no files', () => {
    expect(chooseLogos([[], []]).size).toBe(0);
  });

  it('gives a logo only to the universe whose file is there', () => {
    const chosen = chooseLogos([[], [f('marvel', 'svg')]]);
    expect(chosen.get('marvel')).toBe('marvel.svg');
    expect(chosen.has('starwars')).toBe(false);
  });

  it('prefers svg over png over webp over jpg within one place', () => {
    const files = [f('a', 'jpg'), f('a', 'webp'), f('a', 'png'), f('a', 'svg')];
    expect(chooseLogos([files]).get('a')).toBe('a.svg');
    expect(chooseLogos([files.slice(0, 3)]).get('a')).toBe('a.png');
    expect(chooseLogos([files.slice(0, 2)]).get('a')).toBe('a.webp');
  });

  it('prefers the data folder to the built-in file, even of a lesser type', () => {
    const user = [f('a', 'jpg', 'user.jpg')];
    const builtIn = [f('a', 'svg', 'built.svg'), f('b', 'svg', 'b.svg')];
    const chosen = chooseLogos([user, builtIn]);
    expect(chosen.get('a')).toBe('user.jpg');
    expect(chosen.get('b')).toBe('b.svg');
  });

  it('passes over a logo that did not load, to the next, else to none', () => {
    const user = [f('a', 'svg', 'user.svg')];
    const builtIn = [f('a', 'svg', 'built.svg')];
    expect(chooseLogos([user, builtIn], new Set(['user.svg'])).get('a')).toBe('built.svg');
    expect(chooseLogos([user, builtIn], new Set(['user.svg', 'built.svg'])).has('a')).toBe(false);
  });

  it('turns the data folder files into data urls and drops unknown types', () => {
    expect(userLogoFiles([{ id: 'a', ext: 'png', data: 'QQ==' }, { id: 'b', ext: 'gif', data: 'QQ==' }])).toEqual([
      { id: 'a', ext: 'png', url: 'data:image/png;base64,QQ==' },
    ]);
  });
});

describe('posterFor', () => {
  const logos = new Map([['u', 'logo.svg']]);
  const entry = (poster: string | null | undefined, picture: Entry['poster'] = null): Entry => ({
    def: { id: 'u', name: 'U', version: 1, sections: [], ...(poster === undefined ? {} : { poster }) },
    origin: 'modified',
    poster: picture,
  });

  it('shows the built-in logo when the definition says nothing', () => {
    expect(posterFor(entry(undefined), logos)).toBe('logo.svg');
    expect(posterFor(entry(undefined), new Map())).toBeUndefined();
  });

  it('shows the logo named by `logoId`, as a copy of a shipped universe does', () => {
    const copy: Entry = { def: { id: 'u-1', logoId: 'u', name: 'U (2)', version: 1, sections: [] }, origin: 'own', poster: null };
    expect(posterFor(copy, logos)).toBe('logo.svg');
    expect(posterFor({ ...copy, def: { ...copy.def, poster: null } }, logos)).toBeUndefined();
  });

  it('shows the name when the poster was removed', () => {
    expect(posterFor(entry(null), logos)).toBeUndefined();
  });

  it("shows the universe's own picture, and the name when it is not there or does not load", () => {
    expect(posterFor(entry('u.svg', { ext: 'svg', data: 'YWJj' }), logos)).toBe('data:image/svg+xml;base64,YWJj');
    expect(posterFor(entry('u.png'), logos)).toBeUndefined();
    const own = entry('u.png', { ext: 'png', data: 'ZGVm' });
    expect(posterFor(own, logos)).toBe('data:image/png;base64,ZGVm');
    reportBrokenLogo('data:image/png;base64,ZGVm');
    expect(posterFor(own, logos)).toBeUndefined();
  });
});
