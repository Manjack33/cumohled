/** Numbers, dates and order, written the way the app's language writes them. */
import { appLocale } from './index';

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(appLocale(), options).format(value);
}

export function formatDate(date: Date, options?: Intl.DateTimeFormatOptions): string {
  return date.toLocaleDateString(appLocale(), options);
}

/** `22:40`, with the hours as that language counts them. */
export function formatClock(date: Date): string {
  return date.toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** With the seconds, for "last checked at". */
export function formatFullClock(date: Date): string {
  return date.toLocaleTimeString(appLocale());
}

export function compareText(a: string, b: string, options?: Intl.CollatorOptions): number {
  return a.localeCompare(b, appLocale(), options);
}
