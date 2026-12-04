type Box = Pick<HTMLElement, 'offsetTop' | 'offsetHeight'>;

/** Whether the second of two wrapping columns has gone under the first; not with one of them hidden. */
export function columnsStacked(first: Box, second: Box): boolean {
  return first.offsetHeight > 0 && second.offsetHeight > 0 && second.offsetTop >= first.offsetTop + first.offsetHeight;
}
