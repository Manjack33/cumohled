/**
 * Picture and sound where the system does most of it (capabilities
 * `system_output` — Android, through Media3).
 *
 * There, Android turns the TV's HDR on for an HDR film by itself, and Media3
 * sends the sound to a receiver untouched wherever Android says the HDMI
 * output takes it. Skrin adds one thing, matching the screen's mode to the
 * film — the same rule as on Windows and Linux (`displayMode.ts`: the film's
 * frame rate, and the resolution only ever upwards) — behind one switch, on
 * unless switched off (owner, 2026-10-04: nobody watches anything else on a
 * TV box while a film plays, and that is what TV apps do). Nothing is asked
 * per device and nothing at the first run.
 *
 * The rest is what Settings says about it, worded here so it can be tested.
 */
import type { SwitchSettings } from './displayMode';
import { t } from '../i18n';

/** "on" or "off"; anything else, nothing stored included, is on. */
export const DISPLAY_MATCH_KEY = 'display_match';

export function matchOn(stored: string | null): boolean {
  return stored !== 'off';
}

/** The switch as `displayMode.ts` takes it. HDR is never Skrin's here. */
export function switchSettings(on: boolean): SwitchSettings {
  return { refresh: on, resolution: on ? 'auto' : 'off', hdr: false };
}

/**
 * What the system reports about the TV and the receiver (Media3Plugin.kt
 * `output`), and what the player did with the last film's sound.
 *
 * Only what is known goes in. Android's own surround setting is left out on
 * purpose: on an operator's box it read "never" one night and "always" the
 * next while the box's own menu decided, so it proved nothing (2026-10-04).
 */
export interface SystemOutput {
  /** HDR kinds the screen reports showing: "HDR10", "HLG", "Dolby Vision", "HDR10+". */
  hdr: string[];
  /** Sound formats Android says the HDMI output takes untouched, by name. */
  sound: string[];
  /** How many modes the screen offers: one means nothing can be switched. */
  modes: number;
  /**
   * The last film's sound as the player opened it on this device: its
   * format, and whether it went out untouched, was decoded here, or could
   * not be played at all. Null until a film's sound has opened.
   */
  lastSound: { format: string; way: 'untouched' | 'decoded' | 'none' } | null;
}

const list = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : t('common.listAnd', { rest: items.slice(0, -1).join(', '), last: items[items.length - 1] });

export function matchNote(out: SystemOutput | null): string | null {
  if (out && out.modes <= 1) {
    return t('settings.output.oneMode');
  }
  return null;
}

/**
 * The HDR kinds are what the system was told about the screen, which is not
 * always what the TV can do: an operator's box that restarted while the TV
 * was off told Android none, and showed HDR films in ordinary colour until it
 * was restarted with the TV on (2026-10-05, and again the next night).
 */
export function pictureNote(out: SystemOutput | null, system: string): string {
  if (!out) return t('settings.output.hdrByItself', { system });
  if (out.hdr.length === 0) {
    return t('settings.output.noHdr', { system });
  }
  return t('settings.output.hdrTakes', { system, kinds: list(out.hdr) });
}

export function soundNote(out: SystemOutput | null, system: string): string {
  if (!out || out.sound.length === 0) {
    return t('settings.output.noSurround', { system });
  }
  return t('settings.output.surround', { system, formats: list(out.sound) });
}

/** What happened to the last film's sound, as the player opened it; null before any film. */
export function lastSoundNote(out: SystemOutput | null): string | null {
  const last = out?.lastSound;
  if (!last) return null;
  if (last.way === 'untouched') {
    return t('settings.output.lastUntouched', { format: last.format });
  }
  if (last.way === 'decoded') {
    return t('settings.output.lastDecoded', { format: last.format });
  }
  return t('settings.output.lastNone', { format: last.format });
}

/**
 * What the player says when the sound had to take another way
 * (Media3Plugin.kt `fallBack`): decoded on the device, another of the film's
 * sound tracks (`chosen`, when it is not the one that failed), or none.
 */
export function audioFallbackNotice(
  step: number,
  format: string,
  chosen: string | null,
  system: string
): string {
  const what = format ? t('player.sound.thisFilmFormat', { format }) : t('player.sound.thisFilm');
  if (step >= 2) return t('player.sound.cannot', { what });
  if (chosen && chosen !== format) {
    return t('player.sound.otherTrack', { what, track: chosen });
  }
  return t('player.sound.systemPlays', { what, system });
}
