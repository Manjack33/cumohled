/**
 * What the core says (src-tauri/src/ui_text.rs): a marker with a key and its
 * values, `⟦{"k":"core.updates.noStart","p":{"error":"x"}}⟧`, alone or inside
 * a longer line. It is kept as it came and translated where it is shown, so a
 * change of language reaches it too. Logic and anything written down for
 * others read it in English.
 */
import { inEnglish, t, type MessageKey } from '.';

const OPEN = '⟦';
const CLOSE = '⟧';

interface Marker {
  k: string;
  p?: Record<string, unknown>;
}

/** A marker made on this side, for an error the page raises itself. */
export function coreMessage(key: MessageKey): string {
  return `${OPEN}${JSON.stringify({ k: key })}${CLOSE}`;
}

function read(json: string): Marker | null {
  try {
    const marker = JSON.parse(json) as Marker | null;
    return typeof marker?.k === 'string' ? marker : null;
  } catch {
    return null;
  }
}

function say(marker: Marker): string {
  const params: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(marker.p ?? {})) {
    const text = translateCore(String(value));
    // A count arrives as text; the plural forms need the number.
    params[name] = name === 'n' && /^\d+$/.test(text) ? Number(text) : text;
  }
  return t(marker.k as MessageKey, params);
}

/** `text` with every marker said in the app's language. What is not a marker stays. */
export function translateCore(text: string): string {
  let out = '';
  let rest = text;
  for (let start = rest.indexOf(OPEN); start >= 0; start = rest.indexOf(OPEN)) {
    out += rest.slice(0, start);
    const after = rest.slice(start + 1);
    const end = after.indexOf(CLOSE);
    const marker = end >= 0 ? read(after.slice(0, end)) : null;
    if (marker) {
      out += say(marker);
      rest = after.slice(end + 1);
    } else {
      out += OPEN;
      rest = after;
    }
  }
  return out + rest;
}

/** The same in English: for what the code matches on, stores or logs. */
export function coreInEnglish(text: string): string {
  return inEnglish(() => translateCore(text));
}
