/**
 * A physical keyboard while the ring is on the on-screen one: its characters
 * and Backspace go into the same text. True when the key was one of those.
 */
export function typedKey(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>,
  value: string,
  onChange: (value: string) => void
): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  if (e.key === 'Backspace') onChange(value.slice(0, -1));
  else if (e.key.length === 1) onChange(value + e.key);
  else return false;
  return true;
}
