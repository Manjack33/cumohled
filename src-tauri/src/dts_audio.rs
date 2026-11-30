//! DTS:X and Auro-3D for the stats panel's Sound objects tab (notes:
//! STATS-FINAL.md, OBJECT-AUDIO.md), from the track's own bytes, through the
//! same readers as Atmos (`audio_source.rs`: MKV, MP4, M2TS, local and
//! smb://).
//!
//! DTS:X rides in DTS-HD Master Audio's lossless extension: its extra
//! waveforms (the heights, and in the alternate profiles a few objects) and
//! the objects' positions come out of the lossless decode. That decode is
//! harletty's `dca` crate (LGPL-2.1-or-later, a port of FFmpeg's decoder;
//! vendor/dca). The sound itself is only measured — each channel's and
//! object's level, to light what sounds — never played or written.
//!
//! Auro-3D hides its height layer in the low bits of 24-bit lossless PCM;
//! harletty's `auro` crate (Apache-2.0) finds it, in a DTS-HD MA track's
//! lossless samples or a plain PCM track's. Found, the layout is named
//! ("Auro-3D 11.1 in 7.1"); its heights are folded into the carrier, so
//! there are no objects to draw.

use crate::audio_source::AudioSource;
use crate::sound_objects::{bed_channel, BedChannel, Moment, ObjectWindow, PcmLayout};
use dca::{
    exss_kind, exss_substream_size, parse_header, ExssKind, HdDecoder, SourceRole, SpatialChannel, XMetadata,
    XPresentation, SYNCWORD_CORE_BE, SYNCWORD_SUBSTREAM,
};
use truehd::structs::oamd::SpeakerLabels;

const CORE_SYNC: [u8; 4] = SYNCWORD_CORE_BE.to_be_bytes();
const SUBSTREAM_SYNC: [u8; 4] = SYNCWORD_SUBSTREAM.to_be_bytes();
/// Levels are measured over this long, then one moment is made: about as
/// often as Atmos tracks bring new positions (~12 a second).
const MOMENT_SECONDS: f64 = 1.0 / 12.0;
/// Quieter than this (dB below full scale) counts as silent.
const SILENT_DB: f32 = -60.0;

/// DCA speaker indexes (FFmpeg's `DCA_SPEAKER_*`) as OAMD's speaker labels,
/// so DTS's channels stand in the same room as Atmos's. Centre surround and
/// centre height have no label there and are placed by hand.
fn dca_speaker(index: usize) -> Option<BedChannel> {
    use SpeakerLabels as S;
    let label = match index {
        0 => S::C,
        1 => S::L,
        2 => S::R,
        3 => S::Lss,
        4 => S::Rss,
        5 => S::LFE,
        6 => return Some(BedChannel { name: "Cs".into(), at: [0.0, -1.0, 0.0] }),
        7 => S::Lrs,
        8 => S::Rrs,
        9 => S::Lss,
        10 => S::Rss,
        13 => S::Lfh,
        14 => return Some(BedChannel { name: "Ch".into(), at: [0.0, 1.0, 1.0] }),
        15 => S::Rfh,
        16 => S::LFE2,
        17 => S::Lw,
        18 => S::Rw,
        20 => S::Lts,
        21 => S::Rts,
        23 => S::Lrh,
        24 => S::Rrh,
        _ => return None,
    };
    bed_channel(label as usize)
}

fn spatial_speaker(c: SpatialChannel) -> Option<BedChannel> {
    use SpeakerLabels as S;
    let label = match c {
        SpatialChannel::TopFrontLeft => S::Lfh,
        SpatialChannel::TopFrontRight => S::Rfh,
        SpatialChannel::TopSideLeft => S::Lts,
        SpatialChannel::TopSideRight => S::Rts,
        SpatialChannel::TopBackLeft => S::Lrh,
        SpatialChannel::TopBackRight => S::Rrh,
        SpatialChannel::WideLeft => S::Lw,
        SpatialChannel::WideRight => S::Rw,
        SpatialChannel::TopFrontCenter => return Some(BedChannel { name: "Tfc".into(), at: [0.0, 1.0, 1.0] }),
    };
    bed_channel(label as usize)
}

/// A DTS:X object's stated direction in the room drawing's box: the
/// direction kept, pushed out to the walls the way a room's speakers stand,
/// height from the elevation.
fn room_place(position: dca::SphericalPosition) -> [f32; 3] {
    let [x, y, z] = position.to_adm_cartesian();
    let d = position.distance().clamp(0.0, 1.0);
    let m = x.abs().max(y.abs());
    let (x, y) = if m > 1e-6 { (x / m * d, y / m * d) } else { (0.0, 0.0) };
    let up = if d > 1e-6 { (z / d).clamp(0.0, 1.0) } else { 0.0 };
    [x as f32, y as f32, up as f32]
}

/// Root-mean-square level of a run of samples, in dB below full scale.
fn level_db(sum_squares: f64, count: usize) -> f32 {
    if count == 0 || sum_squares <= 0.0 {
        return f32::NEG_INFINITY;
    }
    (10.0 * (sum_squares / count as f64).log10()) as f32
}

/// What is being added up for the moment being measured.
#[derive(Default)]
struct Meter {
    /// When the stretch began, in the file's time.
    start: Option<f64>,
    samples: usize,
    /// Per bed channel (`ObjectWindow::bed_channels`), the sum of squares.
    beds: Vec<f64>,
    /// Per object: the sum of squares and its last stated place.
    objects: Vec<(f64, Option<[f32; 3]>)>,
}

struct DtsReader {
    out: ObjectWindow,
    hd: HdDecoder,
    /// Bed channel per DCA speaker index, as first seen; fixed heights after.
    bed_of_speaker: Vec<Option<usize>>,
    bed_of_height: Vec<Option<usize>>,
    meter: Meter,
    presentation: Option<XPresentation>,
    lossless: bool,
    lossy_hd: bool,
    auro: Option<auro::Detector>,
    auro_found: Option<auro::Detection>,
    frames_x: usize,
}

impl DtsReader {
    fn new(from: f64, to: f64) -> Self {
        DtsReader {
            out: ObjectWindow { from, to, ..Default::default() },
            hd: HdDecoder::new(),
            bed_of_speaker: vec![None; 32],
            bed_of_height: vec![None; 9],
            meter: Meter::default(),
            presentation: None,
            lossless: false,
            lossy_hd: false,
            auro: None,
            auro_found: None,
            frames_x: 0,
        }
    }

    fn bed_index(&mut self, speaker: usize) -> Option<usize> {
        if let Some(i) = self.bed_of_speaker.get(speaker).copied().flatten() {
            return Some(i);
        }
        let ch = dca_speaker(speaker)?;
        // Two DCA speakers can share a place (Ls and Lss on a 5.1 carrier
        // fold onto the same side): one channel in the drawing.
        let i = match self.out.bed_channels.iter().position(|c| c.name == ch.name) {
            Some(i) => i,
            None => {
                self.out.bed_channels.push(ch);
                self.out.bed_channels.len() - 1
            }
        };
        self.bed_of_speaker[speaker] = Some(i);
        Some(i)
    }

    fn height_index(&mut self, c: SpatialChannel) -> Option<usize> {
        let k = c as usize;
        if let Some(i) = self.bed_of_height.get(k).copied().flatten() {
            return Some(i);
        }
        let ch = spatial_speaker(c)?;
        let i = match self.out.bed_channels.iter().position(|b| b.name == ch.name) {
            Some(i) => i,
            None => {
                self.out.bed_channels.push(ch);
                self.out.bed_channels.len() - 1
            }
        };
        self.bed_of_height[k] = Some(i);
        Some(i)
    }

    /// One frame (its core, and the extension substream if any) at `t`.
    /// Returns the frame's length in seconds where known.
    fn frame(&mut self, t: f64, core: &[u8], exss: Option<&[u8]>) -> Option<f64> {
        let info = parse_header(core).ok()?;
        let seconds = info.samples_per_channel() as f64 / f64::from(info.sample_rate.max(1));
        let Some(exss) = exss else { return Some(seconds) };
        let Ok(frame) = self.hd.decode(core, exss) else { return Some(seconds) };
        if frame.lossless {
            self.lossless = true;
        } else {
            self.lossy_hd = true;
        }
        let rate = f64::from(frame.sample_rate.max(1));
        let n = frame.bed_sample_count();
        if n == 0 {
            return Some(seconds);
        }
        // Auro-3D: the lossless integers, before any float conversion.
        if frame.lossless && self.auro_found.is_none() {
            let detector = self.auro.get_or_insert_with(|| auro::Detector::new(frame.samples.len()));
            for (speaker, samples) in self.hd.lossless_samples() {
                if let Some(d) = detector.push(speaker, samples) {
                    self.auro_found = Some(d);
                }
            }
        }
        let presentation = XPresentation::detect(&frame);
        if presentation.is_some() {
            self.presentation = presentation;
            self.frames_x += 1;
        }
        let metadata = presentation.and_then(|p| XMetadata::parse(&frame.x_payload, p.feed_count()).ok());

        if self.meter.start.is_none() {
            self.meter.start = Some(t);
        }
        // The bed: each active speaker's level.
        for (speaker, channel) in frame.samples.iter().enumerate() {
            let Some(channel) = channel else { continue };
            let Some(i) = self.bed_index(speaker) else { continue };
            if self.meter.beds.len() <= i {
                self.meter.beds.resize(i + 1, 0.0);
            }
            self.meter.beds[i] += channel.iter().map(|&v| f64::from(v) * f64::from(v)).sum::<f64>();
        }
        // The extension: fixed heights join the bed, objects are objects.
        if let Some(p) = presentation {
            for (feed, &c) in p.fixed_feeds().zip(p.fixed_channels()) {
                let Some(i) = self.height_index(c) else { continue };
                if self.meter.beds.len() <= i {
                    self.meter.beds.resize(i + 1, 0.0);
                }
                if let Some(w) = frame.x_samples.get(feed) {
                    self.meter.beds[i] += w.iter().map(|&v| f64::from(v) * f64::from(v)).sum::<f64>();
                }
            }
            let objects = p.object_feeds();
            if self.meter.objects.len() < objects.len() {
                self.meter.objects.resize(objects.len(), (0.0, None));
            }
            for (k, feed) in objects.enumerate() {
                if let Some(w) = frame.x_samples.get(feed) {
                    self.meter.objects[k].0 += w.iter().map(|&v| f64::from(v) * f64::from(v)).sum::<f64>();
                }
                if let Some(SourceRole::Object { position, .. }) =
                    metadata.as_ref().and_then(|m| m.source(feed)).map(|s| s.role)
                {
                    self.meter.objects[k].1 = Some(room_place(position));
                }
            }
        }
        self.meter.samples += n;
        if self.meter.samples as f64 / rate >= MOMENT_SECONDS {
            self.flush();
        }
        Some(n as f64 / rate)
    }

    /// The measured stretch as one moment.
    fn flush(&mut self) {
        let Some(t) = self.meter.start.take() else { return };
        let n = self.meter.samples;
        let beds = self.out.bed_channels.len();
        let b = (0..beds)
            .map(|i| self.meter.beds.get(i).is_some_and(|&s| level_db(s, n) > SILENT_DB))
            .collect();
        let p = self
            .meter
            .objects
            .iter()
            .map(|&(s, at)| {
                let db = level_db(s, n);
                match at {
                    Some([x, y, z]) if db > SILENT_DB => Some([x, y, z, db]),
                    _ => None,
                }
            })
            .collect::<Vec<_>>();
        self.out.objects = self.out.objects.max(p.len());
        self.out.moments.push(Moment { t, p, b });
        self.meter = Meter::default();
    }

    fn finish(mut self) -> ObjectWindow {
        self.flush();
        self.out.beds = self.out.bed_channels.len();
        // Every moment as long as the room it is drawn in.
        let (objects, beds) = (self.out.objects, self.out.beds);
        for m in &mut self.out.moments {
            m.p.resize(objects, None);
            m.b.resize(beds, false);
        }
        let carrier = if self.lossless {
            "DTS-HD MA"
        } else if self.lossy_hd {
            "DTS-HD HRA"
        } else {
            "DTS"
        };
        self.out.format = Some(match (self.presentation, self.auro_found) {
            (Some(p), _) => format!("DTS:X {} ({carrier})", p.layout_label()),
            (None, Some(d)) => auro_words(&d, carrier),
            (None, None) => carrier.to_string(),
        });
        self.out.experimental = self.presentation.is_some_and(|p| p.is_experimental());
        if self.presentation.is_none() {
            // Not DTS:X: a channel track, with nothing to draw as objects.
            self.out.objects = 0;
            for m in &mut self.out.moments {
                m.p.clear();
            }
        }
        self.out.moments.sort_by(|a, b| a.t.total_cmp(&b.t));
        self.out
    }
}

/// "Auro-3D 11.1, carried in 7.1 DTS-HD MA".
fn auro_words(d: &auro::Detection, carrier: &str) -> String {
    let name = d.original.auro_name().map(|n| format!("Auro-3D {n}")).unwrap_or_else(|| "Auro-3D".into());
    match d.carrier.name() {
        Some(c) => format!("{name}, carried in {c} {carrier}"),
        None => format!("{name}, carried in {carrier}"),
    }
}

/// What the splitter hands each frame to: its time, core and extension
/// substream; it answers the frame's length in seconds.
type FrameSink<'a> = dyn FnMut(f64, &[u8], Option<&[u8]>) -> Option<f64> + 'a;

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

/// Splits the track's bytes into DTS frames (a core, then its extension
/// substream where there is one), as harletty's own demuxer does, keeping
/// each frame's time: the time of the packet it began in, plus the frames
/// since.
struct Splitter {
    buf: Vec<u8>,
    /// Bytes dropped from the front of `buf` so far.
    dropped: usize,
    /// (absolute byte offset, packet time), in order.
    marks: std::collections::VecDeque<(usize, f64)>,
    /// The mark the last frame was timed from, and the seconds since it.
    since: Option<(usize, f64)>,
}

impl Splitter {
    fn new() -> Self {
        Splitter { buf: Vec::new(), dropped: 0, marks: Default::default(), since: None }
    }

    fn push(&mut self, t: f64, bytes: &[u8]) {
        self.marks.push_back((self.dropped + self.buf.len(), t));
        self.buf.extend_from_slice(bytes);
    }

    /// The time of a frame starting at absolute offset `at`.
    fn time_at(&mut self, at: usize) -> Option<f64> {
        while self.marks.len() > 1 && self.marks[1].0 <= at {
            self.marks.pop_front();
        }
        let &(mark, t) = self.marks.front()?;
        let elapsed = match self.since {
            Some((m, s)) if m == mark => s,
            _ => 0.0,
        };
        self.since = Some((mark, elapsed));
        Some(t + elapsed)
    }

    fn advance(&mut self, seconds: f64) {
        if let Some((_, s)) = self.since.as_mut() {
            *s += seconds;
        }
    }

    /// Every complete frame now in the buffer, to `each(time, core, exss)`.
    fn drain(&mut self, at_end: bool, each: &mut FrameSink) {
        let mut consumed = 0usize;
        loop {
            let rest = &self.buf[consumed..];
            let Some(sync) = find(rest, &CORE_SYNC) else {
                consumed += rest.len().saturating_sub(CORE_SYNC.len() - 1);
                break;
            };
            consumed += sync;
            let rest = &self.buf[consumed..];
            let info = match parse_header(rest) {
                Ok(info) => info,
                Err(dca::HeaderParseError::InsufficientData) => break,
                Err(_) => {
                    consumed += CORE_SYNC.len();
                    continue;
                }
            };
            let core_size = info.frame_size;
            let testable = rest.len() >= core_size + SUBSTREAM_SYNC.len();
            if !testable && !(at_end && rest.len() >= core_size) {
                break;
            }
            let mut size = core_size;
            let mut exss: Option<(usize, usize)> = None;
            if testable && rest[core_size..core_size + 4] == SUBSTREAM_SYNC {
                match exss_substream_size(&rest[core_size..]).filter(|&e| rest.len() >= core_size + e) {
                    Some(e) => {
                        size = core_size + e;
                        if exss_kind(&rest[core_size..core_size + e]) != ExssKind::Core {
                            exss = Some((core_size, e));
                        }
                    }
                    None if at_end => {}
                    None => break,
                }
            }
            let start = self.dropped + consumed;
            let time = self.time_at(start);
            let rest = &self.buf[consumed..];
            let core = &rest[..core_size];
            let ext = exss.map(|(o, e)| &rest[o..o + e]);
            if let Some(t) = time {
                if let Some(s) = each(t, core, ext) {
                    self.advance(s);
                }
            }
            consumed += size;
        }
        self.buf.drain(..consumed);
        self.dropped += consumed;
    }
}

/// Reads `from..to` seconds of a DTS track: DTS:X's heights and objects,
/// the bed's channels lit where they sound, Auro-3D if it is there.
pub fn read_dts(src: &mut dyn AudioSource, track: u64, from: f64, to: f64) -> Result<ObjectWindow, String> {
    let mut reader = DtsReader::new(from, to);
    let mut split = Splitter::new();
    src.blocks(track, from, to, &mut |t, bytes| {
        split.push(t, bytes);
        split.drain(false, &mut |t, core, exss| reader.frame(t, core, exss));
    })
    .map_err(|e| e.to_string())?;
    split.drain(true, &mut |t, core, exss| reader.frame(t, core, exss));
    Ok(reader.finish())
}

/// Reads `from..to` seconds of a plain PCM track for Auro-3D. Nothing to
/// draw: the window says what the track is ("Auro-3D 11.1, carried in 7.1
/// PCM", or "PCM 7.1") and has no objects.
pub fn read_pcm(src: &mut dyn AudioSource, track: u64, layout: PcmLayout, from: f64, to: f64) -> Result<ObjectWindow, String> {
    let mut out = ObjectWindow { from, to, ..Default::default() };
    let mut detector: Option<auro::Detector> = None;
    let mut found: Option<auro::Detection> = None;
    let mut channels_seen = layout.channels as usize;
    let mut planes: Vec<Vec<i32>> = Vec::new();
    src.blocks(track, from, to, &mut |_, bytes| {
        if found.is_some() {
            return;
        }
        let Some((channels, bits, data)) = pcm_payload(layout, bytes) else { return };
        channels_seen = channels;
        if !(24..=32).contains(&bits) {
            return;
        }
        let width = (bits as usize).div_ceil(8);
        // Blu-ray pads an odd channel count to even in the stream.
        let stored = if layout.bluray { channels + channels % 2 } else { channels };
        let frames = data.len() / (width * stored);
        planes.resize(channels, Vec::new());
        for p in &mut planes {
            p.clear();
        }
        for f in 0..frames {
            for (c, plane) in planes.iter_mut().enumerate() {
                let at = (f * stored + c) * width;
                let s = &data[at..at + width];
                let v = if layout.big_endian || layout.bluray {
                    (i32::from(s[0] as i8) << 16) | (i32::from(s[1]) << 8) | i32::from(s[2])
                } else {
                    // Little-endian: the top three bytes of a 32-bit sample
                    // are its 24 bits.
                    let (lo, mid, hi) = if width == 4 { (s[1], s[2], s[3]) } else { (s[0], s[1], s[2]) };
                    (i32::from(hi as i8) << 16) | (i32::from(mid) << 8) | i32::from(lo)
                };
                plane.push(v);
            }
        }
        let d = detector.get_or_insert_with(|| auro::Detector::new(channels));
        for (c, plane) in planes.iter().enumerate() {
            if let Some(det) = d.push(c, plane) {
                found = Some(det);
            }
        }
    })
    .map_err(|e| e.to_string())?;
    let carrier = format!("PCM {}", channel_words(channels_seen));
    out.format = Some(match found {
        Some(d) => auro_words(&d, "PCM"),
        None => carrier,
    });
    Ok(out)
}

fn channel_words(n: usize) -> String {
    match n {
        1 => "mono".into(),
        2 => "stereo".into(),
        6 => "5.1".into(),
        8 => "7.1".into(),
        n => format!("{n} channels"),
    }
}

/// A PCM packet's channels, bit depth and sample bytes. Blu-ray LPCM starts
/// each packet with a 4-byte header that says them (channel assignment,
/// bits per sample); Matroska's and MP4's say them once, in the track.
fn pcm_payload(layout: PcmLayout, bytes: &[u8]) -> Option<(usize, u32, &[u8])> {
    if !layout.bluray {
        return Some((layout.channels as usize, u32::from(layout.bits), bytes));
    }
    let head = bytes.get(..4)?;
    let channels = match head[2] >> 4 {
        1 => 1,
        3 => 2,
        4 | 5 => 3,
        6 | 7 => 4,
        8 => 5,
        9 => 6,
        10 => 7,
        11 => 8,
        _ => return None,
    };
    let bits = match head[3] >> 6 {
        1 => 16,
        2 => 20,
        3 => 24,
        _ => return None,
    };
    Some((channels, bits, &bytes[4..]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dts_speakers_stand_where_atmos_beds_do() {
        assert_eq!(dca_speaker(1).unwrap().name, "L");
        assert_eq!(dca_speaker(5).unwrap().name, "LFE");
        // Side surrounds on a 7.1 carrier and a 5.1's surrounds share a place.
        assert_eq!(dca_speaker(3).unwrap().name, dca_speaker(9).unwrap().name);
        assert_eq!(dca_speaker(7).unwrap().name, "Lrs");
        assert_eq!(spatial_speaker(SpatialChannel::TopFrontLeft).unwrap().name, "Lfh");
        assert!(dca_speaker(31).is_none());
    }

    #[test]
    fn an_object_ahead_and_up_lands_on_the_front_wall_above_ear_height() {
        let p = dca::SphericalPosition { azimuth_half_degrees: 0, elevation_half_degrees: 60, distance_64ths: 64 };
        let [x, y, z] = room_place(p);
        assert!(x.abs() < 1e-6);
        assert!((y - 1.0).abs() < 1e-6);
        assert!((z - 0.5).abs() < 1e-3);
        // Hard left at ear height: the left wall.
        let p = dca::SphericalPosition { azimuth_half_degrees: -180, elevation_half_degrees: 0, distance_64ths: 64 };
        let [x, _, z] = room_place(p);
        assert!((x + 1.0).abs() < 1e-6 && z.abs() < 1e-6);
    }

    #[test]
    fn levels_are_in_db_below_full_scale() {
        assert!((level_db(1.0 * 10.0, 10) - 0.0).abs() < 1e-6);
        assert!((level_db(0.01 * 0.01 * 4.0, 4) + 40.0).abs() < 1e-3);
        assert_eq!(level_db(0.0, 4), f32::NEG_INFINITY);
    }

    #[test]
    fn bluray_lpcm_says_its_channels_and_depth_in_each_packet() {
        let layout = PcmLayout { channels: 0, bits: 0, big_endian: true, bluray: true };
        // 7.1 (assignment 11), 48 kHz (1), 24-bit (3).
        let packet = [0u8, 48, 0xB1, 0xC0, 1, 2, 3];
        assert_eq!(pcm_payload(layout, &packet), Some((8, 24, &packet[4..])));
        assert_eq!(pcm_payload(layout, &[0, 0, 0x11, 0x40]).map(|p| (p.0, p.1)), Some((1, 16)));
        assert_eq!(pcm_payload(layout, &[0, 0, 0x21, 0x40]), None);
    }

    #[test]
    fn the_splitter_times_frames_from_their_packet() {
        let mut s = Splitter::new();
        s.push(10.0, &[1, 2, 3]);
        s.push(11.0, &[4, 5, 6]);
        assert_eq!(s.time_at(0), Some(10.0));
        s.advance(0.25);
        assert_eq!(s.time_at(1), Some(10.25));
        // A frame starting in the second packet takes that packet's time.
        assert_eq!(s.time_at(4), Some(11.0));
    }

    /// Real DTS:X tracks from the library (`SKRIN_DTS_SAMPLES`, paths joined
    /// by `;`; `SKRIN_OBJECT_AUDIO_AT` seconds in, default 600): what each
    /// says, how long it took. Run with `--ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_dts() {
        let Ok(list) = std::env::var("SKRIN_DTS_SAMPLES") else { return };
        let at: f64 = std::env::var("SKRIN_OBJECT_AUDIO_AT").ok().and_then(|v| v.parse().ok()).unwrap_or(600.0);
        for path in list.split(';').filter(|p| !p.is_empty()) {
            let mut src = crate::audio_source::open(std::path::Path::new(path)).unwrap().unwrap();
            let Some((track, codec)) = src.first_track_of(|c| matches!(c, crate::sound_objects::Codec::Dts | crate::sound_objects::Codec::Pcm(_))) else {
                println!("{path}: no DTS or PCM track");
                continue;
            };
            let started = std::time::Instant::now();
            let w = crate::sound_objects::read_window(src.as_mut(), track, codec, at, at + 10.0).unwrap();
            let changes = w.moments.windows(2).filter(|p| p[0].p != p[1].p).count();
            println!(
                "{path}: {:?} · {} objects · beds {:?} · {} moments ({} with new objects) · sounding now {} · {:.2} s",
                w.format,
                w.objects,
                w.bed_channels.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
                w.moments.len(),
                changes,
                w.moments.get(w.moments.len() / 2).map_or(0, |m| m.b.iter().filter(|&&x| x).count()),
                started.elapsed().as_secs_f64()
            );
        }
    }
}
