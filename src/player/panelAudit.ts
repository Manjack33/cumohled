/**
 * The stats panel measured as a viewer sees it, for the sofa test on the TV
 * PC (notes: STATS-FINAL.md, item 5): a self-test plan calls it after each
 * step (`{"do":"call","fn":"panelAudit","args":["dv-full-smooth"]}`), and the
 * report keeps what it found. A screenshot says how it looks; this says, in
 * numbers anyone can check, whether anything is cut, scrolls, overlaps, is
 * off the screen or has no value, and how tall the text is in screen pixels
 * (turned into millimetres on the TV afterwards, from its size).
 */

export interface PanelAudit {
  label: string;
  open: boolean;
  /** CSS pixels, the device pixel ratio, and the screen in CSS pixels. */
  viewport: { width: number; height: number; dpr: number; screenWidth: number; screenHeight: number };
  mode?: 'full' | 'compact';
  tab?: string | null;
  tabs?: string[];
  rect?: { left: number; top: number; width: number; height: number };
  /** Part of the panel outside the window. */
  offscreen?: boolean;
  /** Boxes whose content is taller than they are and that scroll or clip it. */
  scrolls?: string[];
  /** Boxes whose content is wider than they are and that clip it. */
  cut?: string[];
  /** Pairs of rows drawn over each other. */
  overlaps?: number;
  /** The first few of those pairs, with where each row is, to tell why. */
  overlapping?: string[];
  /** Rows the engine gave no believable box for (left out of the overlaps). */
  unmeasured?: number;
  /** Text heights in screen (device) pixels: smallest, typical, and the values' own. */
  font?: { min: number; median: number; values: number };
  values?: number;
  /** Values that read "—", "reading…" or nothing. */
  missing?: string[];
  text?: string;
}

import { OBJECTS_SIZE_EVENT } from './objectWindow';

const ROWS = '.sw-row, .stats-row, .sw-check';
const VALUES = '.sw-v, .stats-value';

/** Where an element is, in a few words, for the report. */
function where(el: Element, inner: number, outer: number): string {
  const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
  const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
  return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} ${Math.round(inner)}>${Math.round(outer)} "${text}"`;
}

/** The middle of a list of numbers; 0 for none. */
export function median(list: number[]): number {
  if (list.length === 0) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** A value with nothing in it: no reading, or still waiting for one. */
export function isMissing(value: string): boolean {
  const v = value.trim();
  return v === '' || v === '—' || /^reading/i.test(v);
}

export function panelAudit(label: string): Promise<PanelAudit> {
  // The sofa kit's runner photographs the screen when it sees this line in
  // app.log (and only while Skrin is the window on top).
  console.info(`selftest shot: ${label}`);
  const dpr = window.devicePixelRatio || 1;
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
  };
  const panel = document.querySelector<HTMLElement>('.stats-panel');
  if (!panel) return Promise.resolve({ label, open: false, viewport });
  const r = panel.getBoundingClientRect();
  const scrolls: string[] = [];
  const cut: string[] = [];
  const sizes: number[] = [];
  for (const el of panel.querySelectorAll<HTMLElement>('*')) {
    if (el instanceof SVGElement) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1 && /auto|scroll|hidden|clip/.test(cs.overflowY)) {
      scrolls.push(where(el, el.scrollHeight, el.clientHeight));
    }
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && /auto|scroll|hidden|clip/.test(cs.overflowX)) {
      cut.push(where(el, el.scrollWidth, el.clientWidth));
    }
    const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
    if (ownText && el.getClientRects().length > 0) sizes.push(parseFloat(cs.fontSize) * dpr);
  }
  // Each row's boxes, one per piece of it the page draws (getClientRects),
  // not its bounding box: WebKitGTK on the Linux test PC answers the bounding
  // box of a row in All's columns as ~1270 px tall, from above the screen and
  // across columns, though it draws it right, and that read as ~650 overlaps;
  // its pieces are right (2026-11-30). A piece larger than the whole panel
  // still cannot be a row's; it is counted as not measured, not as overlaps.
  let unmeasured = 0;
  const v = panel.querySelector('.sw-body')?.getBoundingClientRect();
  const boxes = [...panel.querySelectorAll(ROWS)]
    .flatMap((el) => {
      const all = [...el.getClientRects()].filter((b) => b.width > 0 && b.height > 0);
      const real = all.filter((b) => b.height <= r.height + 1 && b.width <= r.width + 1);
      if (all.length > 0 && real.length === 0) unmeasured++;
      return real.map((b) => ({ el, b }));
    })
    // Rows scrolled out of the body's view (All scrolls on purpose) are not
    // drawn, so they cannot be drawn over anything.
    .filter(({ b }) => !v || (b.bottom > v.top && b.top < v.bottom && b.right > v.left && b.left < v.right));
  let overlaps = 0;
  const overlapping: string[] = [];
  const box = (el: Element, b: DOMRect) =>
    `"${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)}" ${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}×${Math.round(b.height)}`;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].el === boxes[j].el) continue;
      const a = boxes[i].b;
      const b = boxes[j].b;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      // A row inside another (a check inside its band) is not drawn over it.
      const inside =
        (a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom) ||
        (b.left <= a.left && b.right >= a.right && b.top <= a.top && b.bottom >= a.bottom);
      if (w > 1 && h > 1 && !inside) {
        overlaps++;
        if (overlapping.length < 5) overlapping.push(`${box(boxes[i].el, a)} / ${box(boxes[j].el, b)}`);
      }
    }
  }
  const valueEls = [...panel.querySelectorAll<HTMLElement>(VALUES)];
  const valueSizes = valueEls.map((el) => parseFloat(getComputedStyle(el).fontSize) * dpr);
  const missing = valueEls
    .filter((el) => isMissing(el.textContent ?? ''))
    .map((el) => {
      const row = el.closest(ROWS);
      return (row?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    });
  return Promise.resolve({
    label,
    open: true,
    viewport,
    mode: panel.classList.contains('compact') ? 'compact' : 'full',
    tab: panel.querySelector('.sw-tab.current')?.textContent?.trim() ?? null,
    tabs: [...panel.querySelectorAll('.sw-tab')].map((t) => (t.textContent ?? '').trim()),
    rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    offscreen: r.left < -1 || r.top < -1 || r.right > viewport.width + 1 || r.bottom > viewport.height + 1,
    scrolls,
    cut,
    overlaps,
    overlapping,
    unmeasured,
    font: {
      min: sizes.length ? Math.min(...sizes) : 0,
      median: median(sizes),
      values: median(valueSizes),
    },
    values: valueEls.length,
    missing,
    text: panel.innerText,
  });
}

/** The panel's tab whose name starts with `name`, chosen as a click on it would; whether there was one. */
export function clickStatsTab(name: string): Promise<boolean> {
  const tab = [...document.querySelectorAll<HTMLElement>('.stats-panel .sw-tab')].find((t) =>
    (t.textContent ?? '').trim().replace(/^\d+\s*/, '').startsWith(name)
  );
  tab?.click();
  return Promise.resolve(!!tab);
}

/** Sound objects larger or smaller, as its number pressed again does. */
export function objectsLarger(): Promise<void> {
  window.dispatchEvent(new Event(OBJECTS_SIZE_EVENT));
  return Promise.resolve();
}
