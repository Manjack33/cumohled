#!/usr/bin/env node
// The stats panel sofa test kit for the TV PC (notes: STATS-FINAL.md, item 5).
//
//   node scripts/sofa-test/build.mjs [kit folder] [--exe <folder with cumohled.exe>]
//
// Writes the kit: Skrin\ (the exe and its two DLLs, from the test build in
// src-tauri\target\fast\release by default), Automatic test\ (run.ps1 and one
// plan per film), "Run sofa test.cmd" and "READ ME.txt". The owner
// double-clicks the .cmd on the TV PC; results come back in
// "Results from the TV PC" beside it (run.ps1 says what is in them).
//
// Each plan picks its film from the TV PC's own library (selftest.rs:
// `dv7`, `3d`, `24hz`), opens the stats panel full, goes through every
// tab by its number, Sound objects larger, then compact and closed, and
// measures the panel after each step (`panelAudit`, panelAudit.ts).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const args = process.argv.slice(2);
const exeAt = args.indexOf('--exe');
const exeDir = exeAt >= 0 ? resolve(args[exeAt + 1]) : join(root, 'src-tauri', 'target', 'fast', 'release');
const kit = resolve(args.find((a, i) => !a.startsWith('--') && i !== exeAt + 1) ?? 'Z:\\Media\\Temp\\Skrin stats sofa test');

/** One film's steps, in plan seconds (the self-test's clock). */
export function sofaActions() {
  const a = [
    { at: 0.8, do: 'call', fn: 'setFullscreen', args: [true] },
    { at: 6, do: 'mpv', args: ['set', 'mute', 'yes'] },
    // Twenty minutes in: past the logos, into the film's own pictures.
    { at: 8, do: 'seek', to: 1200 },
    { at: 12, do: 'key', key: 'i' },
  ];
  // Every tab by its number (1 is Overview); a number with no tab does nothing.
  for (let k = 1; k <= 8; k++) {
    const t = 13 + (k - 1) * 5;
    a.push({ at: t, do: 'key', key: String(k) });
    a.push({ at: t + 4, do: 'call', fn: 'panelAudit', args: [`full-${k}`] });
  }
  a.push(
    { at: 53, do: 'call', fn: 'clickStatsTab', args: ['Sound objects'] },
    { at: 57, do: 'call', fn: 'panelAudit', args: ['objects'] },
    { at: 58, do: 'call', fn: 'objectsLarger', args: [] },
    { at: 62, do: 'call', fn: 'panelAudit', args: ['objects-larger'] },
    { at: 63, do: 'call', fn: 'objectsLarger', args: [] },
    { at: 64, do: 'key', key: '1' },
    // `i` from the full panel: its sentence and checks only.
    { at: 65, do: 'key', key: 'i' },
    { at: 69, do: 'call', fn: 'panelAudit', args: ['compact'] },
    { at: 70, do: 'key', key: 'i' },
    { at: 72, do: 'call', fn: 'panelAudit', args: ['closed'] },
    { at: 74, do: 'key', key: 'Escape' },
    { at: 75, do: 'key', key: 'Escape' }
  );
  return a;
}

// A 3D film (`'3d'`) is left out until the TV PC's library has one (owner,
// 2026-11-29): put `['02-3d', '3d', 'a 3D film']` back then.
const FILMS = [
  ['01-dolby-vision-p7', 'dv7', 'a Dolby Vision profile 7 film'],
  ['03-24hz', '24hz', 'a 24 Hz film'],
];

function main() {
  if (!existsSync(join(exeDir, 'cumohled.exe'))) {
    console.error(`No cumohled.exe in ${exeDir}: run npm run app:build:test first.`);
    process.exit(1);
  }
  const app = join(kit, 'Skrin');
  const auto = join(kit, 'Automatic test');
  mkdirSync(app, { recursive: true });
  mkdirSync(auto, { recursive: true });
  for (const f of ['cumohled.exe', 'libmpv-2.dll', 'libmpv-wrapper.dll']) copyFileSync(join(exeDir, f), join(app, f));
  for (const f of ['LICENSE', 'NOTICE.md', 'LICENSE.LGPL-2.1.txt']) copyFileSync(join(root, f), join(app, f));
  copyFileSync(join(here, 'run.ps1'), join(auto, 'run.ps1'));
  for (const [folder, pick, what] of FILMS) {
    mkdirSync(join(auto, folder), { recursive: true });
    const plan = {
      label: `Sofa test: ${what}`,
      path: '',
      pick,
      fileId: null,
      titleId: null,
      openAfter: 4,
      seconds: 80,
      usbTimeout: 240,
      actions: sofaActions(),
      probe: ['display-fps', 'video-params/gamma', 'container-fps', 'audio-codec-name', 'current-ao'],
    };
    // No byte-order mark: the app's plan reader refuses one.
    writeFileSync(join(auto, folder, 'plan.json'), JSON.stringify(plan, null, 2));
  }
  writeFileSync(
    join(kit, 'Run sofa test.cmd'),
    '@echo off\r\nrem Skrin stats panel sofa test. About five minutes; touch nothing while it runs.\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Automatic test\\run.ps1"\r\npause\r\n'
  );
  writeFileSync(
    join(kit, 'READ ME.txt'),
    [
      'Skrin: the stats panel, tested from the sofa, on the TV PC.',
      '',
      '1. Leave the desktop as you keep it (the TV in its usual mode, sound on the receiver).',
      '2. Double-click "Run sofa test.cmd". It plays two films from your own library, one',
      '   after the other, muted: a Dolby Vision profile 7 film and a 24 Hz film, and opens',
      '   the stats panel on each through every tab. About five minutes.',
      '   Please do not touch the mouse or keyboard while it runs.',
      '3. Close the window when it says Done.',
      '',
      'Screenshots are taken only while Skrin is the window on top; nothing else on the screen',
      'is kept. Everything lands in "Results from the TV PC" in this folder. Nothing is installed',
      'and your library is not changed (each film plays on a copy of it).',
      '',
    ].join('\r\n')
  );
  console.log(`Kit written to ${kit}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
