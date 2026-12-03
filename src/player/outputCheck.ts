/**
 * Is this film reaching the screen and the speakers as it was made — and if
 * not, why, and what would fix it? Step 5 of the native-output plan.
 *
 * Five checks, each a plain verdict with the reason and the fix in words, for
 * the top of the stats panel:
 *
 *  - **Picture size** — 1:1, scaled up by Skrin, or shrunk.
 *  - **HDR** — sent as mastered, tone mapped for an SDR screen, or lost to a
 *    Windows setting.
 *  - **Motion** — the film's frame rate divides evenly into the screen's, or
 *    it judders.
 *  - **Colour depth** — HDR on the cable at 10 bits or more, or squeezed to 8
 *    by the link's bandwidth (4K + HDR + 60 Hz does not fit HDMI 2.0 at 10-bit;
 *    the same link carries it at 24 Hz).
 *  - **Sound** — untouched to the receiver, decoded with every channel, or
 *    folded down / stripped of Atmos and DTS:X.
 *
 * "Limited" is kept for something a person could change: a setting here, one
 * in Windows or the graphics driver, a cable. What cannot be changed — an SDR
 * screen, a TV with no 24 Hz mode — is "info", said once and not nagged about.
 *
 * Pure, so every verdict can be tested without a screen: the stats panel
 * gathers the facts, this only judges them.
 */
import type { AudioDevice, DisplayMode } from './equipment';
import { cadenceRank, type SwitchSettings } from './displayMode';
import { formatRate } from './equipment';
import { screenOwner } from '../capabilities';
import type { SwitchOutcome } from './displaySwitch';
import { t, type MessageKey } from '../i18n';

export type Verdict = 'native' | 'limited' | 'info';

export interface Check {
  /** The check's name, an English identifier: said where drawn (statsWords.ts). */
  label: string;
  /** Which of its answers this is, for the band's word (`brief`). */
  case?: string;
  verdict: Verdict;
  value: string;
  why?: string;
  fix?: string;
  /** The verdict in a word or two, for the stats panel's band ("Tone mapped"). */
  word?: string;
  /** What came in and what went out, on one short line ("HDR → SDR screen"). */
  io?: string;
}

export interface OutputFacts {
  fullscreen: boolean;
  source: { width: number; height: number } | null;
  /** The film's rectangle on screen, margins excluded. */
  drawn: { width: number; height: number } | null;
  screen: {
    width: number;
    height: number;
    hdr: 'unknown' | 'unsupported' | 'off' | 'on';
    /** The screen itself offers HDR (equipment `screen_hdr`). */
    screenHdr?: boolean;
    linkBits: number | null;
    linkEncoding: string | null;
    modes: DisplayMode[];
  } | null;
  /** Frames per second reaching the display (after any deinterlacing). */
  fps: number | null;
  displayHz: number | null;
  hdrSource: boolean;
  /** mpv has reported the source's transfer. False: hdrSource is a guess. Absent counts as known. */
  sourceKnown?: boolean;
  /** From `describeHdr`: what happened to the dynamic range. */
  hdrOut: 'passthrough' | 'compressed' | 'sdr' | 'unknown';
  /** The track's Dolby Vision profile, or null. Always shown as HDR10. */
  dolbyVision?: number | null;
  switches: SwitchSettings;
  /** What the switch for this film asked of the screen and got (displaySwitch.ts). */
  switched?: SwitchOutcome | null;
  audio: {
    /** mpv's decoder name: truehd, dts, eac3, ac3, aac, … */
    codec: string | null;
    /** `audio-out-params/format`: `spdif-truehd` when passed through. */
    outFormat: string | null;
    inChannels: number | null;
    outChannels: number | null;
    direct: boolean;
    device: AudioDevice | null;
    /**
     * The user's corrections this sound used, both values in words
     * ("PCM channels: 8 — you said; the receiver says 2"). Said in the why,
     * so a correction is never read as the device's own answer.
     */
    corrections?: string[];
    /** The PCM channel count the user said the device takes, when corrected and sent straight to it. */
    pcmCorrected?: number | null;
  } | null;
  /** For the wording only (capabilities `system`). Windows unless said. */
  system?: string;
}

const res = (s: { width: number; height: number }) => `${s.width}×${s.height}`;

/** What a Linux graphics driver needs to offer the player HDR (docs/INSTALL.md, "HDR on Linux"). */
const linuxHdrDrivers = () => t('stats.linuxDrivers');

/** Who owns HDR and the screen's mode, as the sentences name it. */
function ownerWords(system: string | undefined, start = false): string {
  if (screenOwner(system) === 'Windows') return t(start ? 'stats.owner.windowsStart' : 'stats.owner.windows');
  return t(start ? 'stats.owner.desktopStart' : 'stats.owner.desktop');
}

function sizeName(s: { width: number; height: number }): string {
  if (s.width >= 3800 || s.height >= 2000) return '4K';
  if (s.width >= 1900 || s.height >= 1000) return '1080p';
  if (s.width >= 1270 || s.height >= 700) return '720p';
  return 'SD';
}

export function checkPicture(f: OutputFacts): Check | null {
  if (!f.source || !f.drawn) return null;
  const label = 'Picture size'; // i18n-ignore: identifier
  const film = sizeName(f.source);
  if (!f.fullscreen) {
    return {
      label,
      verdict: 'info',
      case: 'window',
      value: t('stats.out.windowValue', { source: res(f.source), drawn: res(f.drawn) }),
      fix: t('stats.out.windowFix'),
    };
  }
  // The limiting side decides: a scope film fills the width, not the height.
  const scale = Math.min(f.drawn.width / f.source.width, f.drawn.height / f.source.height);
  if (Math.abs(scale - 1) < 0.01) {
    return { label, case: 'native', verdict: 'native', value: t('stats.out.nativeValue', { source: res(f.source) }) };
  }
  if (scale > 1) {
    return {
      label,
      verdict: 'info',
      case: 'scaled',
      value: t('stats.out.upValue', { film, scale: scale.toFixed(2) }),
      why: t('stats.out.upWhy'),
      fix: f.switches.resolution !== 'match' ? t('stats.out.upFix') : undefined,
    };
  }
  // Full screen, yet the picture smaller than the screen on both sides: the
  // window has not got the screen's size (it once kept a 1080p desktop's size
  // after a switch to 4K). Saying "the desktop is set lower" would be untrue.
  if (f.screen && f.drawn.width < f.screen.width - 2 && f.drawn.height < f.screen.height - 2) {
    return {
      label,
      verdict: 'limited',
      case: 'shrunk',
      value: t('stats.out.shrunkWindowValue', { film, scale: scale.toFixed(2) }),
      why: t('stats.out.shrunkWindowWhy', { drawn: res(f.drawn), screen: res(f.screen) }),
      fix: t('stats.out.shrunkWindowFix'),
    };
  }
  const canShow = f.screen?.modes.some(
    (m) => m.width >= f.source!.width && m.height >= f.source!.height
  );
  return {
    label,
    // Only a problem if something could change it.
    verdict: canShow ? 'limited' : 'info',
    case: 'shrunk',
    value: t('stats.out.shrunkValue', { film, scale: scale.toFixed(2) }),
    why: t(canShow ? 'stats.out.shrunkCanWhy' : 'stats.out.shrunkCannotWhy', { film }),
    fix: canShow
      ? t(
          f.switches.resolution === 'off'
            ? 'stats.out.shrunkAutoFix'
            : screenOwner(f.system) === 'Windows'
              ? 'stats.out.shrunkSetFixWindows'
              : 'stats.out.shrunkSetFix'
        )
      : undefined,
  };
}

export function checkHdr(f: OutputFacts): Check {
  const label = 'HDR';
  const windows = screenOwner(f.system) === 'Windows';
  const owner = ownerWords(f.system);
  const unknown: Check = { label, case: 'unknown', verdict: 'info', value: t('stats.out.notKnown') };
  if (f.sourceKnown === false) return unknown;
  if (!f.hdrSource) return { label, case: 'sdrFilm', verdict: 'native', value: t('stats.out.sdrValue') };
  const dv = f.dolbyVision && f.dolbyVision > 0 ? f.dolbyVision : null;
  const shownSdr = { label, case: 'shownSdr', value: t('stats.out.shownSdrValue') };
  switch (f.hdrOut) {
    case 'passthrough':
      if (dv) {
        return {
          label,
          case: 'dv',
          verdict: 'info',
          value: t('stats.out.dvValue', { n: dv }),
          // True on every system: no PC playback path sends a Dolby Vision
          // signal, mpv included.
          why: t(dv === 5 ? 'stats.out.dv5Why' : 'stats.out.dvWhy'),
        };
      }
      // HDR10 left Skrin, but the screen shows no HDR: the system in between
      // converted it, and Skrin's own tone mapping never ran. Seen on Plasma
      // when the desktop could not be asked (2026-11-28, an SDR monitor).
      if (f.screen?.hdr === 'unsupported' || f.screen?.hdr === 'off') {
        return {
          label,
          case: 'converted',
          verdict: 'limited',
          value: t('stats.out.handedValue', { owner }),
          why: t('stats.out.handedWhy', { owner }),
        };
      }
      if (f.screen?.hdr === 'unknown') {
        return {
          label,
          case: 'sentUnknown',
          verdict: 'info',
          value: t('stats.out.unknownValue'),
          why: t('stats.out.unknownWhy', { owner: ownerWords(f.system, true) }),
        };
      }
      return { label, case: 'asMastered', verdict: 'native', value: t('stats.out.masteredValue') };
    case 'compressed':
      return {
        label,
        case: 'compressed',
        verdict: 'limited',
        value: t('stats.out.compressedValue', { owner }),
        why: t('stats.out.compressedWhy'),
      };
    case 'sdr':
      if (f.screen?.hdr === 'off') {
        return {
          ...shownSdr,
          verdict: 'limited',
          why: t('stats.out.offWhy', { owner }),
          fix: t(
            f.switches.hdr
              ? 'stats.out.offSwitchFix'
              : windows
                ? 'stats.out.offFixWindows'
                : 'stats.out.offFixDesktop'
          ),
        };
      }
      if (f.screen?.hdr === 'on') {
        // The screen is in HDR and the film still left as SDR: the part in
        // between offered nothing better. On Linux that is the graphics
        // driver — it has to offer windows an HDR format, and older ones do
        // not (NVIDIA's 580 does not, measured on a test stick; 595 does).
        return {
          ...shownSdr,
          verdict: 'limited',
          why: t(windows ? 'stats.out.onWindowsWhy' : 'stats.out.onDesktopWhy'),
          fix: windows ? t('stats.out.onWindowsFix') : linuxHdrDrivers(),
        };
      }
      if (f.screen?.hdr === 'unknown') {
        // The screen says it can (its EDID), the desktop does not say
        // whether HDR is on — Hyprland switches it by itself — so which part
        // kept it out is not known.
        return {
          ...shownSdr,
          verdict: 'limited',
          why: t('stats.out.unsaidWhy', { owner }),
          fix: windows
            ? t('stats.out.unsaidFixWindows')
            : t('stats.out.unsaidFixDesktop', { drivers: linuxHdrDrivers() }),
        };
      }
      if (f.screen?.screenHdr) {
        // An HDR TV on a desktop with no HDR at all (Cinnamon; GNOME on an
        // old driver): nothing in Skrin or its settings can change that.
        return {
          label,
          case: 'toneMapped',
          verdict: 'info',
          value: t('stats.out.toneValue'),
          why: t('stats.out.toneNoDesktopWhy'),
        };
      }
      return {
        label,
        case: 'toneMapped',
        verdict: 'info',
        value: t('stats.out.toneScreenValue'),
        why: t('stats.out.toneScreenWhy'),
      };
    default:
      return unknown;
  }
}

/**
 * The same rule the mode switch uses to choose a rate, so the check never
 * calls a mode "even" that the switch would not pick — a looser tolerance
 * here once named a monitor's 72 Hz mode (at 800×600) a fit for 23.976 fps.
 */
function evenCadence(fps: number, hz: number): boolean {
  return cadenceRank(hz, fps) !== null;
}

export function checkMotion(f: OutputFacts): Check | null {
  if (!f.fps || !f.displayHz) return null;
  const label = 'Motion'; // i18n-ignore: identifier
  const pair = t('stats.out.pair', { fps: formatRate(f.fps), hz: formatRate(f.displayHz) });
  if (evenCadence(f.fps, f.displayHz)) {
    return { label, case: 'even', verdict: 'native', value: t('stats.out.evenValue', { pair }) };
  }
  const fps = f.fps;
  const hz = f.displayHz;
  // More frames than refreshes: some are left out, evenly or not.
  const leftOut = fps > hz * 1.01;
  const kind = leftOut ? 'leftOut' : 'judders';
  const value = leftOut
    ? t('stats.out.leftOutValue', { percent: Math.round((1 - hz / fps) * 100), pair })
    : t('stats.out.juddersValue', { pair });
  const why = t(leftOut ? 'stats.out.leftOutWhy' : 'stats.out.juddersWhy');
  // A fitting mode was asked for and not had: said, with what stood in the way.
  const s = f.switched;
  if (
    s &&
    evenCadence(fps, s.asked.rate) &&
    (s.error || (s.got && !evenCadence(fps, s.got.rate)))
  ) {
    const asked = t('stats.out.mode', {
      size: `${s.asked.width}×${s.asked.height}`,
      hz: formatRate(s.asked.rate),
    });
    const owner = t(screenOwner(f.system) === 'Windows' ? 'stats.owner.driver' : 'stats.owner.desktop');
    return {
      label,
      case: kind,
      verdict: 'limited',
      value,
      why: s.error
        ? t('stats.out.refused', { why, asked, owner })
        : t('stats.out.kept', { why, asked, owner, hz: formatRate(s.got!.rate) }),
      fix: t('stats.out.chainFix'),
    };
  }
  const fitting = (f.screen?.modes ?? [])
    .filter((m) => evenCadence(fps, m.rate))
    .sort((a, b) => b.width * b.height - a.width * a.height);
  const here = fitting.some(
    (m) => f.screen && m.width === f.screen.width && m.height === f.screen.height
  );
  if (here) {
    return {
      label,
      case: kind,
      verdict: 'limited',
      value,
      why,
      fix: !f.switches.refresh
        ? t('stats.out.matchFix')
        : !f.fullscreen
          ? t('stats.out.matchFullscreenFix')
          : undefined,
    };
  }
  if (fitting.length > 0) {
    const m = fitting[0]!;
    return {
      label,
      case: kind,
      verdict: 'info',
      value,
      why: t('stats.out.onlyAtWhy', { why, size: `${m.width}×${m.height}` }),
    };
  }
  return {
    label,
    case: kind,
    verdict: 'info',
    value,
    why: t('stats.out.noModeWhy', { why }),
  };
}

export function checkColourDepth(f: OutputFacts): Check | null {
  const bits = f.screen?.linkBits;
  if (!bits) return null;
  const label = 'Colour depth'; // i18n-ignore: identifier
  const link = `${bits}-bit ${f.screen?.linkEncoding ?? ''}`.trim();
  const sw = f.switched;
  const lowered =
    sw?.got && sw.linkBefore && sw.linkAfter && sw.linkBefore !== sw.linkAfter
      ? t('stats.out.lowered', { before: sw.linkBefore, after: sw.linkAfter, hz: formatRate(sw.got.rate) })
      : undefined;
  const toScreen = { label, case: 'toScreen', value: t('stats.out.toScreen', { link }) };
  if (f.hdrOut !== 'passthrough') {
    if (lowered) return { ...toScreen, verdict: 'info', why: lowered };
    return { ...toScreen, verdict: 'native' };
  }
  const squeezed = { label, case: 'squeezed', value: t('stats.out.squeezedValue', { link }) };
  if (lowered && bits < 10) {
    return { ...squeezed, verdict: 'limited', why: t('stats.out.squeezedLoweredWhy', { lowered }) };
  }
  if (bits >= 10) return { label, case: 'hdrAt', verdict: 'native', value: t('stats.out.hdrAtValue', { link }) };
  // Whether the cable is the limit or the driver's setting. 10-bit RGB at 4K
  // does not fit HDMI 2.0 above 30 Hz; at 30 Hz and below it does, and an
  // 8-bit link there is the graphics driver's colour-depth setting — a test
  // TV at 4K 23.976 Hz stayed at 8-bit RGB with room to spare.
  const fourK = (f.screen?.width ?? 0) >= 3800;
  if (fourK && (f.displayHz ?? 0) > 31) {
    return {
      ...squeezed,
      verdict: 'limited',
      why: t('stats.out.cableWhy'),
      fix: t(f.switches.refresh ? 'stats.out.cableFixDriver' : 'stats.out.cableFixRefresh'),
    };
  }
  return {
    ...squeezed,
    verdict: 'limited',
    why: t('stats.out.driverWhy'),
    // Seen on a test PC: at 4K the driver offered only 8 bpc while the output
    // colour format was RGB, and 10/12 bpc once it was set to YCbCr 4:2:2 —
    // after which this check read "HDR at 10-bit YCbCr 4:2:2".
    fix: t('stats.out.driverFix'),
  };
}

/** mpv's decoder name → the bitstream the device would need to take it untouched. */
export function bitstreamFor(codec: string | null, device: AudioDevice | null): string | null {
  if (!codec) return null;
  const takes = (c: string) =>
    device?.bitstream.some((b) => b.codec === c && b.result === 'yes') ?? false;
  if (codec === 'truehd' || codec === 'eac3' || codec === 'ac3') return codec;
  // DTS in a file does not say whether it is core or HD MA; the device's HD
  // answer is what passthrough would use.
  if (codec === 'dts' || codec === 'dca') return takes('dts-hd') ? 'dts-hd' : 'dts';
  return null;
}

// i18n-ignore-start: format names
const CODEC_NAME: Record<string, string> = {
  truehd: 'Dolby TrueHD',
  eac3: 'Dolby Digital Plus',
  ac3: 'Dolby Digital',
  'dts-hd': 'DTS-HD',
  dts: 'DTS',
};
// i18n-ignore-end

export function checkSound(f: OutputFacts): Check | null {
  const check = soundVerdict(f);
  const said = f.audio?.corrections?.filter(Boolean) ?? [];
  if (!check || said.length === 0) return check;
  const words = t('stats.out.correction', { said: said.join('; ') });
  return { ...check, why: check.why ? `${check.why} ${words}` : words };
}

/**
 * Why sound sent straight to a device was folded down. A corrected channel
 * count is the user's word, never the cause unless it is what was sent: a
 * device that took fewer than the user said is said as the device's doing.
 */
export function foldedWhy(name: string, out: number, corrected: number | null): string {
  const start = `${name[0].toUpperCase()}${name.slice(1)}`;
  if (corrected === null) return t('stats.out.takesOnly', { name: start, n: out });
  if (out < corrected) return t('stats.out.saidTakes', { name, said: corrected, n: out });
  return t('stats.out.sentAs', { name, n: out });
}

function soundVerdict(f: OutputFacts): Check | null {
  const a = f.audio;
  if (!a || (!a.codec && !a.outFormat)) return null;
  const label = 'Sound'; // i18n-ignore: identifier
  if (a.outFormat?.startsWith('spdif-')) {
    return {
      label,
      case: 'untouched',
      verdict: 'native',
      value: t('stats.out.untouchedValue', {
        codec: CODEC_NAME[bitstreamFor(a.codec, a.device) ?? ''] ?? a.codec ?? '',
      }),
      why: t('stats.out.untouchedWhy'),
    };
  }
  const system = f.system ?? 'Windows'; // i18n-ignore: a system's name
  const stream = bitstreamFor(a.codec, a.device);
  const couldPass =
    stream !== null &&
    (a.device?.bitstream.some((b) => b.codec === stream && b.result === 'yes') ?? false);
  const folded = a.inChannels !== null && a.outChannels !== null && a.outChannels < a.inChannels;
  const decoded = {
    label,
    case: folded ? 'decodedFolded' : 'decoded',
    value: folded
      ? t('stats.out.decodedByFolded', { from: a.inChannels!, to: a.outChannels! })
      : t('stats.out.decodedBy'),
  };
  const codec = stream ? (CODEC_NAME[stream] ?? stream) : '';
  // The device takes it, but Windows will not let a program have the device
  // to itself, which passthrough needs: said, not passed off as the device's
  // own limit.
  const blocked =
    stream !== null &&
    (a.device?.bitstream.some((b) => b.codec === stream && b.result === 'not_allowed') ?? false);
  if (blocked && a.direct) {
    return {
      ...decoded,
      verdict: 'limited',
      why: t('stats.out.blockedWhy', { device: a.device?.name ?? t('stats.theDevice'), codec }),
      fix: t('stats.out.blockedFix'),
    };
  }
  if (couldPass && !a.direct) {
    return {
      ...decoded,
      verdict: 'limited',
      why: t('stats.out.throughWhy', { device: a.device?.name ?? t('stats.theDeviceStart'), codec, system }),
      fix: t('stats.out.sendFix'),
    };
  }
  if (folded) {
    return {
      label,
      case: 'folded',
      verdict: 'limited',
      value: t('stats.out.foldedValue', { from: a.inChannels!, to: a.outChannels! }),
      why: a.direct
        ? foldedWhy(a.device?.name ?? t('stats.theDevice'), a.outChannels!, a.pcmCorrected ?? null)
        : t('stats.out.fewerWhy', { system }),
      fix: a.direct ? undefined : t('stats.out.sendOrSetFix', { system }),
    };
  }
  return {
    label,
    case: 'decoded',
    verdict: 'native',
    value:
      a.inChannels === 1 && a.outChannels === 2
        ? t('stats.out.monoBoth')
        : a.outChannels === 1
          ? t('stats.out.monoKept')
          : a.outChannels
            ? t('stats.out.allKept', { n: a.outChannels })
            : t('stats.out.allKeptUnknown'),
    why:
      stream && !couldPass
        ? t('stats.out.losslessWhy', { device: a.device?.name ?? t('stats.theDeviceStart'), codec })
        : undefined,
  };
}

/** The band's word for each of a check's answers. */
const WORDS: Record<string, MessageKey> = {
  window: 'stats.word.window',
  scaled: 'stats.word.scaled',
  shrunk: 'stats.word.shrunk',
  unknown: 'stats.word.unknown',
  dv: 'stats.word.sentHdr10',
  converted: 'stats.word.converted',
  sentUnknown: 'stats.word.sentHdr10',
  asMastered: 'stats.word.mastered',
  compressed: 'stats.word.compressed',
  shownSdr: 'stats.word.shownSdr',
  toneMapped: 'stats.word.toneMapped',
  even: 'stats.word.even',
  judders: 'stats.word.judders',
  leftOut: 'stats.word.leftOut',
  squeezed: 'stats.word.squeezed',
  untouched: 'stats.word.untouched',
  folded: 'stats.word.folded',
  decodedFolded: 'stats.word.decodedFolded',
  decoded: 'stats.word.decoded',
};

/**
 * The check in a word and an in → out line, for the stats panel's band. Kept
 * beside the checks and worked out from which answer each gave, so a value
 * this does not know still shows, as itself.
 */
export function brief(c: Check, f: OutputFacts): Check {
  const s = f.source && f.drawn ? `${res(f.source)} → ${res(f.drawn)}` : undefined;
  const key = c.case ? WORDS[c.case] : undefined;
  const said = key ? t(key) : c.value;
  switch (c.label) {
    case 'Picture size':
      return {
        ...c,
        word: c.case === 'native' ? '1:1' : said,
        io: c.case === 'native' && f.source ? t('stats.io.everyPixel', { source: res(f.source) }) : s,
      };
    case 'HDR': {
      const dv = f.dolbyVision && f.dolbyVision > 0 ? `Dolby Vision ${f.dolbyVision}` : 'HDR'; // i18n-ignore: format names
      const io =
        c.case === 'sdrFilm'
          ? t('stats.io.sdr')
          : c.case === 'converted'
            ? `${dv} → HDR10 → SDR`
            : c.case === 'dv' || c.case === 'sentUnknown'
              ? `${dv} → HDR10`
              : c.case === 'asMastered'
                ? t('stats.io.toScreen')
                : c.case === 'compressed'
                  ? t('stats.io.toPeak', { source: dv })
                  : c.case === 'shownSdr' || c.case === 'toneMapped'
                    ? `${dv} → SDR`
                    : undefined;
      return { ...c, word: c.case === 'sdrFilm' ? 'SDR' : said, io };
    }
    case 'Motion':
      return {
        ...c,
        word: said,
        io:
          f.fps && f.displayHz
            ? t('stats.io.motion', { fps: formatRate(f.fps), hz: formatRate(f.displayHz) })
            : undefined,
      };
    case 'Colour depth': {
      const bits = f.screen?.linkBits;
      const encoding = f.screen?.linkEncoding;
      const squeezed = c.case === 'squeezed';
      return {
        ...c,
        word: squeezed ? said : bits ? t('stats.word.bits', { n: bits }) : c.value,
        // The word has the bits already; the line says how and to what.
        io: squeezed
          ? t('stats.out.hdrAtValue', { link: `${bits}-bit ${encoding ?? ''}`.trim() })
          : c.case === 'hdrAt'
            ? `HDR${encoding ? `, ${encoding}` : ''}`
            : encoding
              ? t('stats.io.encodingScreen', { encoding })
              : t('stats.io.onlyScreen'),
      };
    }
    case 'Sound': {
      const a = f.audio;
      return {
        ...c,
        word: said,
        io:
          c.case === 'untouched'
            ? `${CODEC_NAME[bitstreamFor(a?.codec ?? null, a?.device ?? null) ?? ''] ?? a?.codec ?? ''} → receiver`
            : a?.inChannels && a.outChannels
              ? t('stats.io.channels', { from: a.inChannels, to: a.outChannels })
              : undefined,
      };
    }
    default:
      return c;
  }
}

export function outputCheck(f: OutputFacts): Check[] {
  return [checkPicture(f), checkHdr(f), checkMotion(f), checkColourDepth(f), checkSound(f)]
    .filter((c): c is Check => c !== null)
    .map((c) => brief(c, f));
}
