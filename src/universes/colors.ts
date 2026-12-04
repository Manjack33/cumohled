/** Relative luminance (WCAG) of a `#rrggbb` / `#rgb` colour; null when it is not one. */
function luminance(hex: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const lin = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** Dark or light text, whichever reads better on a background of this colour. */
export function inkOn(background: string): '#0a0a0c' | '#ffffff' {
  const l = luminance(background);
  if (l === null) return '#ffffff';
  // Contrast against white is 1.05 / (l + 0.05); against near-black about (l + 0.05) / 0.05.
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? '#0a0a0c' : '#ffffff';
}

/** The colours a group of the user's can be given, as swatches a remote can walk. */
export const GROUP_SWATCHES: string[] = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#9c9c9c',
];
