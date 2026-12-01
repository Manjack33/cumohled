/**
 * Web pages Skrin points to: a free TMDB key, a trailer, ffmpeg’s download.
 *
 * On a desktop the system's browser opens them. A TV box may have nothing
 * that opens a web page at all — an operator's box had only what its owner
 * had installed — and then the button did nothing, silently. So when the
 * system cannot open the address, Skrin shows it instead, with a QR code to
 * open it on a phone (owner, 2026-10-04). The card is `LinkCard.tsx`, shown
 * once, at the top of the tree (App.tsx).
 */
import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useSyncExternalStore } from 'react';

/** An address the system could not open, and its QR code (a data URL). */
export interface ShownLink {
  url: string;
  qr: string | null;
}

/** The QR code as an image source, so no markup is put into the page. */
export function qrSource(svg: string | null): string | null {
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
}

let shown: ShownLink | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Open `url` in the system's browser, or show it where there is none. */
export async function openLink(url: string): Promise<void> {
  try {
    await openUrl(url);
  } catch (e) {
    console.warn('link: the system could not open it, so it is shown instead', e);
    const svg = await invoke<string | null>('link_qr', { url }).catch(() => null);
    shown = { url, qr: qrSource(svg) };
    emit();
  }
}

export function closeLink(): void {
  shown = null;
  emit();
}

/** The address on show, for the one place that shows it (App.tsx). */
export function useShownLink(): ShownLink | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown
  );
}
