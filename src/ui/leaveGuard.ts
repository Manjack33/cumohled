/**
 * Asked before the shell leaves the page on screen (Back, Forward, the top bar,
 * the search field): a page with something unsaved sets a guard, which calls
 * `proceed` when it is fine to go, or never.
 */
type Guard = (proceed: () => void) => void;

let guard: Guard | null = null;

export function setLeaveGuard(fn: Guard | null): void {
  guard = fn;
}

export function guardLeave(proceed: () => void): void {
  if (guard) guard(proceed);
  else proceed();
}
