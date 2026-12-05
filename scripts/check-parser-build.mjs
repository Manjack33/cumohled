// The built parser must read names as the unbuilt one does.
//
// guessit-js tells its rules apart by class name (`constructor.name`), so a
// minifier that renames classes changes what it reads, without any error: the
// words after `S01E05` became a show's name instead of the episode's. Tests run
// the unminified package and cannot see it, so the build checks its own chunk.
//
//   node scripts/check-parser-build.mjs     after `vite build` (npm run build)
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { guessit } from 'guessit-js';

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets');
const NAMES = [
  'S01E05.Meltdown.mkv',
  's02e06 - Panic Attack.mkv',
  'Spider-Man.2002.mkv',
  'Dune.Part.Two.2024.1080p.mkv',
];

/** The answer as plain data, so class instances do not make a difference. */
const read = (parse, name, type) => JSON.parse(JSON.stringify(parse(name, { type })));

const chunks = readdirSync(assets).filter((f) => /^guessit-js-.*\.js$/.test(f));
if (chunks.length === 0) {
  console.error(`parser build check: no guessit-js chunk in ${assets}`);
  process.exit(1);
}

let differences = 0;
for (const chunk of chunks) {
  const built = await import(pathToFileURL(join(assets, chunk)).href);
  for (const name of NAMES) {
    for (const type of ['episode', 'movie']) {
      const expected = read(guessit, name, type);
      const got = read(built.guessit, name, type);
      if (isDeepStrictEqual(got, expected)) continue;
      differences++;
      console.error(`parser build check: ${chunk} reads "${name}" (${type}) differently`);
      console.error(`  package: ${JSON.stringify(expected)}`);
      console.error(`  built:   ${JSON.stringify(got)}`);
    }
  }
}
if (differences > 0) process.exit(1);
console.log(`parser build check: ${chunks.length} chunk(s) read ${NAMES.length} names as the package does`);
