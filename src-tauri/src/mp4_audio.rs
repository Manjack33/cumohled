//! One sound track's samples out of an MP4 file, for the sound objects
//! (`audio_source.rs`). Reads the `moov` box once — the track list and each
//! readable track's sample table (where each sample lies, how long, when) —
//! then reads only the samples in the asked stretch, never the picture.
//! Box layout from ISO/IEC 14496-12; Dolby Digital Plus as `ec-3` and
//! TrueHD as `mlpa` sample entries. A fragmented file (`moof`) has no full
//! table to read and is not taken.

use crate::sound_objects::Codec;
use crate::files::Film;
use std::io::{self, BufReader, Read, Seek, SeekFrom};
use std::path::Path;

struct Sample {
    offset: u64,
    size: u32,
    time: f64,
}

struct Track {
    codec: Option<Codec>,
    /// An HEVC picture track (`hvc1`, `hev1`, `dvh1`, `dvhe`): read by
    /// `dv_live.rs` for its Dolby Vision RPUs; its samples in time order.
    video: bool,
    samples: Vec<Sample>,
    #[cfg_attr(not(test), allow(dead_code))]
    duration: Option<f64>,
}

pub struct Mp4 {
    f: BufReader<Film>,
    tracks: Vec<Track>,
}

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what.to_string())
}

fn be32(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

fn be64(b: &[u8], at: usize) -> Option<u64> {
    Some(u64::from_be_bytes(b.get(at..at + 8)?.try_into().ok()?))
}

/// The boxes inside `b`, as (type, body).
fn boxes(b: &[u8]) -> Vec<([u8; 4], &[u8])> {
    let mut out = Vec::new();
    let mut at = 0;
    while at + 8 <= b.len() {
        let Some(size) = be32(b, at) else { break };
        let kind: [u8; 4] = b[at + 4..at + 8].try_into().unwrap_or_default();
        let (head, size) = match size {
            0 => (8, (b.len() - at) as u64),
            1 => match be64(b, at + 8) {
                Some(s) => (16, s),
                None => break,
            },
            s => (8, s as u64),
        };
        let end = at + size as usize;
        if size < head as u64 || end > b.len() {
            break;
        }
        out.push((kind, &b[at + head..end]));
        at = end;
    }
    out
}

fn child<'a>(b: &'a [u8], kind: &[u8; 4]) -> Option<&'a [u8]> {
    boxes(b).into_iter().find(|(k, _)| k == kind).map(|(_, body)| body)
}

fn path<'a>(b: &'a [u8], kinds: &[&[u8; 4]]) -> Option<&'a [u8]> {
    kinds.iter().try_fold(b, |at, k| child(at, k))
}

/// One `trak`: its format, and for a readable one its samples.
fn track_of(trak: &[u8]) -> Track {
    let none = Track { codec: None, video: false, samples: Vec::new(), duration: None };
    let Some(mdia) = child(trak, b"mdia") else { return none };
    let Some(mdhd) = child(mdia, b"mdhd") else { return none };
    let (timescale, duration) = if mdhd.first() == Some(&1) {
        (be32(mdhd, 20), be64(mdhd, 24))
    } else {
        (be32(mdhd, 12), be32(mdhd, 16).map(u64::from))
    };
    let Some(timescale) = timescale.filter(|t| *t > 0) else { return none };
    let duration = duration.map(|d| d as f64 / timescale as f64);
    let Some(stbl) = path(mdia, &[b"minf", b"stbl"]) else { return none };
    // stsd: version/flags, count, then the first entry's size and format.
    let codec = child(stbl, b"stsd").and_then(|s| s.get(12..16)).and_then(|f| match f {
        b"ec-3" => Some(Codec::Eac3),
        b"mlpa" => Some(Codec::TrueHd),
        // DTS and DTS-HD (`dtsx` is DTS-UHD, another codec, not read).
        b"dtsc" | b"dtsh" | b"dtsl" => Some(Codec::Dts),
        _ => None,
    });
    let video = child(stbl, b"stsd")
        .and_then(|s| s.get(12..16))
        .is_some_and(|f| matches!(f, b"hvc1" | b"hev1" | b"dvh1" | b"dvhe"));
    if codec.is_none() && !video {
        return Track { codec, video, samples: Vec::new(), duration };
    }
    let mut samples = samples_of(stbl, timescale).unwrap_or_default();
    if video {
        // A picture's time is when it is shown: its decode time, plus its
        // composition offset (`ctts`), less where the edit list starts the
        // track (`elst`) — as the player counts.
        let shift = edit_start(trak);
        let offsets = composition_offsets(stbl);
        for (i, s) in samples.iter_mut().enumerate() {
            let off = offsets.as_ref().and_then(|o| o.get(i)).copied().unwrap_or(0);
            s.time += (off as f64 - shift as f64) / timescale as f64;
        }
        samples.sort_by(|a, b| a.time.total_cmp(&b.time));
    }
    Track { codec, video, samples, duration }
}

/// Each sample's composition offset, from `ctts` (version 1 offsets are signed).
fn composition_offsets(stbl: &[u8]) -> Option<Vec<i64>> {
    let ctts = child(stbl, b"ctts")?;
    let signed = ctts.first() == Some(&1);
    let mut out = Vec::new();
    for i in 0..be32(ctts, 4)? as usize {
        let n = be32(ctts, 8 + i * 8)?;
        let raw = be32(ctts, 12 + i * 8)?;
        let off = if signed { raw as i32 as i64 } else { raw as i64 };
        out.extend(std::iter::repeat_n(off, n as usize));
    }
    Some(out)
}

/// Where the edit list starts the media, in the track's time units (0 without one).
fn edit_start(trak: &[u8]) -> i64 {
    let Some(elst) = path(trak, &[b"edts", b"elst"]) else { return 0 };
    let v1 = elst.first() == Some(&1);
    let count = be32(elst, 4).unwrap_or(0) as usize;
    // An empty edit (media time -1) first only delays the start: the next one says where.
    let entry = if v1 { 20 } else { 12 };
    for i in 0..count {
        let at = 8 + i * entry;
        let media = if v1 { be64(elst, at + 8).map(|v| v as i64) } else { be32(elst, at + 4).map(|v| v as i32 as i64) };
        match media {
            Some(-1) => continue,
            Some(m) => return m,
            None => return 0,
        }
    }
    0
}

/// The sample table: sizes (`stsz`), chunks (`stco`/`co64`), which samples
/// are in which chunk (`stsc`), and their times (`stts`).
fn samples_of(stbl: &[u8], timescale: u32) -> Option<Vec<Sample>> {
    let stsz = child(stbl, b"stsz")?;
    let fixed = be32(stsz, 4)?;
    let count = be32(stsz, 8)? as usize;
    let size = |i: usize| if fixed != 0 { Some(fixed) } else { be32(stsz, 12 + i * 4) };
    let chunks: Vec<u64> = if let Some(stco) = child(stbl, b"stco") {
        (0..be32(stco, 4)? as usize).filter_map(|i| be32(stco, 8 + i * 4).map(u64::from)).collect()
    } else {
        let co64 = child(stbl, b"co64")?;
        (0..be32(co64, 4)? as usize).filter_map(|i| be64(co64, 8 + i * 8)).collect()
    };
    let stsc = child(stbl, b"stsc")?;
    let runs: Vec<(usize, usize)> = (0..be32(stsc, 4)? as usize)
        .filter_map(|i| Some((be32(stsc, 8 + i * 12)? as usize, be32(stsc, 12 + i * 12)? as usize)))
        .collect();
    let stts = child(stbl, b"stts")?;
    let mut deltas = (0..be32(stts, 4)? as usize)
        .filter_map(|i| Some((be32(stts, 8 + i * 8)?, be32(stts, 12 + i * 8)?)))
        .flat_map(|(n, d)| std::iter::repeat_n(d, n as usize));

    let mut out = Vec::with_capacity(count);
    let mut ticks = 0u64;
    let mut sample = 0;
    for (c, &start) in chunks.iter().enumerate() {
        // The run this chunk (numbered from 1) falls in.
        let per = runs.iter().rev().find(|(first, _)| *first <= c + 1).map(|r| r.1)?;
        let mut at = start;
        for _ in 0..per {
            if sample >= count {
                break;
            }
            let s = size(sample)?;
            out.push(Sample { offset: at, size: s, time: ticks as f64 / timescale as f64 });
            at += s as u64;
            ticks += deltas.next().unwrap_or(0) as u64;
            sample += 1;
        }
    }
    Some(out)
}

impl Mp4 {
    pub fn open(path: &Path) -> io::Result<Mp4> {
        let mut f = BufReader::new(Film::open(path)?);
        let len = f.get_ref().len()?;
        // The top level, box by box, to `moov` (often at the end).
        let mut at = 0u64;
        let moov = loop {
            if at + 8 > len {
                return Err(bad("no moov box"));
            }
            f.seek(SeekFrom::Start(at))?;
            let mut h = [0u8; 16];
            f.read_exact(&mut h[..8])?;
            let size = u32::from_be_bytes(h[..4].try_into().unwrap_or_default()) as u64;
            let kind: [u8; 4] = h[4..8].try_into().unwrap_or_default();
            let (head, size) = match size {
                0 => (8, len - at),
                1 => {
                    f.read_exact(&mut h[8..16])?;
                    (16, u64::from_be_bytes(h[8..16].try_into().unwrap_or_default()))
                }
                s => (8, s),
            };
            if size < head {
                return Err(bad("box of no size"));
            }
            if &kind == b"moov" {
                if size > 256 << 20 {
                    return Err(bad("moov box too large"));
                }
                let mut body = vec![0u8; (size - head) as usize];
                f.read_exact(&mut body)?;
                break body;
            }
            if &kind == b"moof" {
                return Err(bad("a fragmented MP4"));
            }
            at += size;
        };
        let tracks = boxes(&moov).into_iter().filter(|(k, _)| k == b"trak").map(|(_, b)| track_of(b)).collect();
        Ok(Mp4 { f, tracks })
    }

    /// The first HEVC picture track's number (`dv_live.rs`).
    pub fn video_track(&self) -> Option<usize> {
        self.tracks.iter().position(|t| t.video)
    }

    /// Each picture of `track` shown in `from..to` seconds, in time order:
    /// its time, its first `head` and its last `tail` bytes (a shorter
    /// picture's bytes split between the two) — where a frame keeps its
    /// HDR10+ and its Dolby Vision RPU. Two small reads a picture.
    pub fn sample_ends(
        &mut self,
        track: usize,
        from: f64,
        to: f64,
        head: u32,
        tail: u32,
        each: &mut SampleEnds,
    ) -> io::Result<()> {
        let Some(t) = self.tracks.get(track) else { return Ok(()) };
        let first = t.samples.partition_point(|s| s.time < from);
        let (mut a, mut b) = (Vec::new(), Vec::new());
        for s in t.samples[first..].iter().take_while(|s| s.time < to) {
            let start = s.size.min(head);
            let take = (s.size - start).min(tail);
            a.resize(start as usize, 0);
            b.resize(take as usize, 0);
            self.f.seek(SeekFrom::Start(s.offset))?;
            self.f.read_exact(&mut a)?;
            if take > 0 {
                self.f.seek(SeekFrom::Start(s.offset + u64::from(s.size - take)))?;
                self.f.read_exact(&mut b)?;
            }
            each(s.time, &a, &b);
        }
        Ok(())
    }
}

/// A picture's time, its first bytes and its last bytes.
pub type SampleEnds<'a> = dyn FnMut(f64, &[u8], &[u8]) + 'a;

impl crate::audio_source::AudioSource for Mp4 {
    fn track(&self, stream: usize) -> Option<(u64, Codec)> {
        Some((stream as u64, self.tracks.get(stream)?.codec?))
    }

    fn first_track(&self) -> Option<(u64, Codec)> {
        self.tracks.iter().enumerate().find_map(|(i, t)| Some((i as u64, t.codec?)))
    }

    fn duration(&self) -> Option<f64> {
        self.tracks.iter().filter_map(|t| t.duration).reduce(f64::max)
    }

    fn blocks(&mut self, track: u64, from: f64, to: f64, each: &mut dyn FnMut(f64, &[u8])) -> io::Result<()> {
        let Some(t) = self.tracks.get(track as usize) else { return Ok(()) };
        let first = t.samples.partition_point(|s| s.time < from);
        let mut buf = Vec::new();
        for s in t.samples[first..].iter().take_while(|s| s.time < to) {
            buf.resize(s.size as usize, 0);
            self.f.seek(SeekFrom::Start(s.offset))?;
            self.f.read_exact(&mut buf)?;
            each(s.time, &buf);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio_source::AudioSource;

    fn bx(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
        let mut v = ((body.len() + 8) as u32).to_be_bytes().to_vec();
        v.extend_from_slice(kind);
        v.extend_from_slice(body);
        v
    }

    fn full(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
        bx(kind, &[&[0, 0, 0, 0][..], body].concat())
    }

    fn u32s(v: &[u32]) -> Vec<u8> {
        v.iter().flat_map(|x| x.to_be_bytes()).collect()
    }

    /// A file: one E-AC-3 track, 40 samples of 32 ms (1536 at 48 kHz) in
    /// chunks of 4, each sample's bytes saying its number; `moov` at the end.
    fn sample_file() -> std::path::PathBuf {
        let n = 40u32;
        let mut mdat = Vec::new();
        for i in 0..n {
            mdat.extend_from_slice(format!("s{i:03}").as_bytes());
        }
        let mdat_box = bx(b"mdat", &mdat);
        let ftyp = bx(b"ftyp", b"isom\0\0\0\0");
        let data_at = (ftyp.len() + 8) as u32;
        let chunks: Vec<u32> = (0..n / 4).map(|c| data_at + c * 16).collect();
        let stsd = full(b"stsd", &[u32s(&[1]), bx(b"ec-3", &[0u8; 8])].concat());
        let stts = full(b"stts", &u32s(&[1, n, 1536]));
        let stsc = full(b"stsc", &u32s(&[1, 1, 4, 1]));
        let stsz = full(b"stsz", &u32s(&[4, n]));
        let stco = full(b"stco", &[u32s(&[n / 4]), u32s(&chunks)].concat());
        let stbl = bx(b"stbl", &[stsd, stts, stsc, stsz, stco].concat());
        let mdhd = full(b"mdhd", &u32s(&[0, 0, 48000, n * 1536, 0]));
        let mdia = bx(b"mdia", &[mdhd, bx(b"minf", &stbl)].concat());
        let moov = bx(b"moov", &bx(b"trak", &mdia));
        let p = std::env::temp_dir().join(format!("cumohled-mp4-{}.mp4", std::process::id()));
        std::fs::write(&p, [ftyp, mdat_box, moov].concat()).unwrap();
        p
    }

    #[test]
    fn reads_one_tracks_samples_from_a_time() {
        let p = sample_file();
        let mut m = Mp4::open(&p).unwrap();
        assert_eq!(m.track(0), Some((0, Codec::Eac3)));
        assert_eq!(m.duration().map(|d| (d * 1000.0).round()), Some(1280.0));
        let mut got = Vec::new();
        m.blocks(0, 0.5, 0.62, &mut |t, b| got.push(format!("{:.3}:{}", t, String::from_utf8_lossy(b)))).unwrap();
        std::fs::remove_file(&p).ok();
        // 32 ms each: samples 16 (0.512 s) to 19 (0.608 s).
        assert_eq!(got, ["0.512:s016", "0.544:s017", "0.576:s018", "0.608:s019"]);
    }
}
