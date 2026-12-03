/**
 * The interface stays translated: no words written straight into its files.
 * Every source file is checked but the ones listed below as English.
 */
import { describe, expect, it } from 'vitest';
import { findHardcoded } from './hardcoded';

/** What stays English, by file name. */
const ENGLISH_FILES = new Set([
  // Developer tools, the self-test and the developer's log.
  'LibraryView.tsx',
  'devlog.ts',
  // The reading of names and the matching's reasons, said by plainReason.ts.
  'parse.ts',
  'score.ts',
  // Copied facts, and the technical rows, graphs and sound objects of the
  // details panel.
  'rawFacts.ts',
  'stats.ts',
  'statsGraph.ts',
  'statsMedia3.ts',
  'dolbyVision.ts',
  'dvLive.ts',
  'StatsGraphs.tsx',
  'SoundObjects.tsx',
  'objectsAss.ts',
  'objectWindow.ts',
  // This test's own finder.
  'hardcoded.ts',
]);

const sources = Object.fromEntries(
  Object.entries(
    import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../**/*.d.ts', '!../dev/**'], {
      eager: true,
      query: '?raw',
      import: 'default',
    }) as Record<string, string>
    // By the path from `src/`; this folder's own come as `./`.
  ).map(([path, source]) => [path.startsWith('./') ? `i18n/${path.slice(2)}` : path.slice(3), source])
);

const TRANSLATED = Object.keys(sources).filter((path) => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return !ENGLISH_FILES.has(name) && !name.startsWith('selftest');
});

const texts = (source: string) => findHardcoded(source, 'x.tsx').map((f) => f.text);

describe('findHardcoded', () => {
  it.each([
    ['<p>Hello there</p>', 'Hello there'],
    ['<input placeholder="Search" />', 'Search'],
    ["const a = 'Add a folder';", 'Add a folder'],
    ["const o = { label: 'Off' };", 'Off'],
    ["<Row label={on ? 'Off' : x} />", 'Off'],
    ['const s = `${n} files left`;', '… files left'],
    ['<button aria-label="close">x</button>', 'close'],
  ])('reports %s', (source, text) => {
    expect(texts(source)).toContain(text);
  });

  it.each([
    "t('settings.language.appLanguage');",
    "console.warn('could not read it', e);",
    'console.warn(`could not read ${name} here`);',
    '<div className="choice row" />',
    '<div className={`choice row ${x}`} />',
    "import x from './a b';",
    "type A = 'Some Words';",
    "if (e.key === 'Enter') go();",
    "switch (k) { case 'Escape': break; }",
    "document.querySelector('.settings-content button');",
    "const o = { 'Some Key': 1 };",
    "const w = 'Pick this'; // i18n-ignore",
    "// i18n-ignore-start\nconst w = 'Pick this';\n// i18n-ignore-end",
    '<p>&ldquo;{name}&rdquo; · 4</p>',
    "const mode = 'outline-and-shadow';",
  ])('leaves %s alone', (source) => {
    expect(texts(source)).toEqual([]);
  });

  it('says on which line, and goes on after an ignored block', () => {
    const source = "// i18n-ignore-start\nconst a = 'Not this';\n// i18n-ignore-end\nconst b = 'But this';";
    expect(findHardcoded(source, 'x.ts')).toEqual([{ line: 4, text: 'But this' }]);
  });
});

describe('translated files', () => {
  it('has files to look at, this folder’s among them', () => {
    expect(TRANSLATED.length).toBeGreaterThan(200);
    expect(TRANSLATED).toContain('i18n/coreText.ts');
    expect(TRANSLATED).toContain('ui/Settings.tsx');
  });

  it.each(TRANSLATED)('%s has no words of its own', (file) => {
    expect(findHardcoded(sources[file], file)).toEqual([]);
  });
});
