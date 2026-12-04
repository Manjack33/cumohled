import { useEffect, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Entry } from './store';

/**
 * Universe logos are trademarks, so none is shipped. A logo is a file named
 * after the universe's id, `<id>.<ext>`, and shows when the file exists; a
 * universe without one shows its name. It is looked for in two places, as
 * language files are:
 *  - `logos/` in the project, built into the app at build time (the glob below
 *    finds nothing, and nothing breaks, where the folder has no files);
 *  - `logos/` in the data folder (src-tauri/src/logos.rs), which wins.
 * Several files for one id: the first extension of EXTENSIONS wins.
 */

/** In order of preference. */
export const LOGO_EXTENSIONS = ['svg', 'png', 'webp', 'jpg', 'jpeg'] as const;

export interface LogoFile {
  id: string;
  ext: string;
  url: string;
}

const MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

/** `logos/marvel.svg` -> { id: 'marvel', ext: 'svg' }; null when it is not a logo's name. */
export function parseLogoName(path: string): { id: string; ext: string } | null {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  const id = name.slice(0, dot);
  const ext = name.slice(dot + 1).toLowerCase();
  if (!/^[A-Za-z0-9_-]+$/.test(id) || !(LOGO_EXTENSIONS as readonly string[]).includes(ext)) return null;
  return { id, ext };
}

/**
 * The logo of each universe id. `layers` are in order of preference (the data
 * folder's files first); within a layer the extension decides; `broken` are
 * urls that did not load and are passed over.
 */
export function chooseLogos(layers: LogoFile[][], broken: ReadonlySet<string> = new Set()): Map<string, string> {
  const chosen = new Map<string, string>();
  for (const layer of layers) {
    const ids = new Set(layer.map((f) => f.id));
    for (const id of ids) {
      if (chosen.has(id)) continue;
      const files = layer
        .filter((f) => f.id === id && !broken.has(f.url))
        .sort((a, b) => LOGO_EXTENSIONS.indexOf(a.ext as never) - LOGO_EXTENSIONS.indexOf(b.ext as never));
      if (files[0]) chosen.set(id, files[0].url);
    }
  }
  return chosen;
}

/** The data folder's files as the page wants them. */
export function userLogoFiles(files: { id: string; ext: string; data: string }[]): LogoFile[] {
  return files.flatMap((f) => {
    const mime = MIME[f.ext];
    return mime ? [{ id: f.id, ext: f.ext, url: `data:${mime};base64,${f.data}` }] : [];
  });
}

const builtIn: LogoFile[] = Object.entries(
  import.meta.glob('../../logos/*.{svg,png,webp,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<
    string,
    string
  >
).flatMap(([path, url]) => {
  const name = parseLogoName(path);
  return name ? [{ ...name, url }] : [];
});

let user: LogoFile[] = [];
const broken = new Set<string>();
let snapshot = chooseLogos([user, builtIn], broken);
let requested = false;
const listeners = new Set<() => void>();

function publish() {
  snapshot = chooseLogos([user, builtIn], broken);
  listeners.forEach((l) => l());
}

async function loadUserLogos() {
  if (requested) return;
  requested = true;
  try {
    const files = await invoke<{ id: string; ext: string; data: string }[]>('user_logos');
    user = userLogoFiles(files ?? []);
    publish();
  } catch (e) {
    console.warn('logos: could not read the logo folder', e);
  }
}

/** A logo that does not load (a damaged file) is left out: the universe shows its name. */
export function reportBrokenLogo(url: string) {
  if (broken.has(url)) return;
  broken.add(url);
  publish();
}

/**
 * The picture a universe shows, or undefined for its name: the logo file of its
 * id (of `logoId`, in a copy) while the definition says nothing of a poster, else its own picture, if it
 * names one that is there and loads. `logos` is `useUniverseLogos()`, which
 * also renews when a picture is reported broken.
 */
export function posterFor(entry: Entry, logos: ReadonlyMap<string, string>): string | undefined {
  const { id, logoId, poster } = entry.def;
  if (poster === undefined) return logos.get(logoId ?? id);
  if (poster === null || !entry.poster) return undefined;
  const [file] = userLogoFiles([{ id, ...entry.poster }]);
  return file && !broken.has(file.url) ? file.url : undefined;
}

/** Universe id -> logo url, for the universes that have a logo file. */
export function useUniverseLogos(): ReadonlyMap<string, string> {
  useEffect(() => {
    void loadUserLogos();
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot
  );
}
