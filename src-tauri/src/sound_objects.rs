//! Where a Dolby Atmos track's sound objects are, a few seconds at a time,
//! for the stats panel's Sound objects tab (notes: OBJECT-AUDIO.md, step B).
//!
//! Metadata only: no sound is decoded or written. The track's bytes come out
//! of the file with our own Matroska reader (`mkv_audio.rs`); the open
//! `truehd` parser (truehdd, Apache-2.0) splits them into access units and
//! reads each one's object audio metadata (OAMD, Evolution payload 11) — the
//! same steps its own decoder takes before it decodes, which this skips.
//!
//! Read only while the tab is open, only just ahead of the playhead: about a
//! second of work per minute of sound (measured 2026-11-28), and the film's
//! own bitrate read from disk while it runs.

use crate::mkv_audio::Mkv;
use serde::Serialize;
use std::path::Path;
use truehd::process::extract::Extractor;
use truehd::process::parse::Parser;
use truehd::structs::oamd::{ObjectAudioMetadataPayload, GAIN_MINUS_INFINITY};

/// One TrueHD access unit is 1/1200 s at 48 kHz and its multiples.
const ACCESS_UNIT: f64 = 1.0 / 1200.0;
/// OAMD's sample offsets count at 48 kHz.
const OAMD_RATE: f64 = 48_000.0;
/// The Evolution payload that carries OAMD.
const OAMD_PAYLOAD: u32 = 11;
/// The longest window asked for at once.
const MAX_WINDOW: f64 = 30.0;

/// The film last read, kept open while the tab reads it again and again.
/// One at a time: there is one film playing. Closed when another is asked for.
static OPEN: std::sync::Mutex<Option<(String, Mkv)>> = std::sync::Mutex::new(None);

/// A stretch of the film's objects.
#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ObjectWindow {
    /// The seconds read, in the file's own time.
    pub from: f64,
    pub to: f64,
    /// Objects that move (the bed's channels are not among them).
    pub objects: usize,
    /// Objects that are fixed bed channels.
    pub beds: usize,
    /// Each moment new positions arrived, in time order.
    pub moments: Vec<Moment>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Moment {
    pub t: f64,
    /// Per moving object: x (-1 left … 1 right), y (-1 back … 1 front),
    /// z (0 ear height … 1 ceiling), gain in dB; `None` while it is silent.
    pub p: Vec<Option<[f32; 4]>>,
}

/// The positions in one OAMD payload: its moving objects at the end of its
/// last block, which is where they are heading.
fn positions(oamd: &ObjectAudioMetadataPayload) -> (usize, Vec<Option<[f32; 4]>>) {
    let beds = oamd.program_assignment.beds_or_isf_count().min(oamd.object_count);
    let pos = oamd.get_damf_pos();
    let data = oamd.object_element.as_ref().map(|e| &e.object_data);
    let p = (beds..oamd.object_count)
        .map(|i| {
            let block = data.and_then(|d| d.get(i)).and_then(|b| b.last())?;
            let gain = block.object_basic_info.object_gain;
            if block.b_object_not_active || gain == GAIN_MINUS_INFINITY {
                return None;
            }
            let [x, y, z] = *pos.get(i)?.last()?;
            Some([x as f32, y as f32, z as f32, gain as f32])
        })
        .collect();
    (beds, p)
}

/// Reads `from..to` seconds of a TrueHD track (its Matroska track number).
pub fn read_window(mkv: &mut Mkv, track: u64, from: f64, to: f64) -> Result<ObjectWindow, String> {
    let mut extractor = Extractor::default();
    let mut parser = Parser::default();
    let mut out = ObjectWindow { from, to, ..Default::default() };
    // The block each byte of the pushed stream came from: (first byte, time).
    let mut starts: Vec<(u64, f64)> = Vec::new();
    let mut pushed = 0u64;
    let mut last_block = usize::MAX;
    let mut in_block = 0u32;

    let mut take = |frame: truehd::process::extract::Frame,
                    starts: &[(u64, f64)],
                    out: &mut ObjectWindow| {
        let i = starts.partition_point(|s| s.0 <= frame.offset).saturating_sub(1);
        if i != last_block {
            last_block = i;
            in_block = 0;
        }
        let t = starts.get(i).map_or(from, |s| s.1) + in_block as f64 * ACCESS_UNIT;
        in_block += 1;
        let Some(au) = parser.parse_recovering(&frame) else { return };
        let Some(evo) = au.extra_data.as_ref().and_then(|e| e.evo_frame.as_ref()) else { return };
        for payload in evo.evo_payloads.iter().filter(|p| p.evo_payload_id == OAMD_PAYLOAD) {
            let Ok(oamd) = ObjectAudioMetadataPayload::read(&payload.evo_payload_byte) else { continue };
            let offset = payload.evo_payload_config.smploffst.unwrap_or(0) as f64
                + oamd.object_element.as_ref().map_or(0, |e| e.md_update_info.sample_offset) as f64;
            let (beds, p) = positions(&oamd);
            out.beds = beds;
            out.objects = out.objects.max(p.len());
            out.moments.push(Moment { t: t + offset / OAMD_RATE, p });
        }
    };

    mkv.blocks(track, from, to, |t, bytes| {
        starts.push((pushed, t));
        pushed += bytes.len() as u64;
        extractor.push_bytes(bytes);
        for frame in extractor.by_ref() {
            match frame {
                Ok(frame) => take(frame, &starts, &mut out),
                // Mid-stream until the next major sync: carry on.
                Err(_) => continue,
            }
        }
    })
    .map_err(|e| e.to_string())?;
    out.moments.sort_by(|a, b| a.t.total_cmp(&b.t));
    Ok(out)
}

/// Tauri command: the sound objects of a track in `from..from+seconds`.
/// `stream` is the track's place among the file's tracks (mpv's
/// `current-tracks/audio/ff-index`). Nothing (`None`) when the file is not
/// Matroska on a local or mapped disk, or the track is not TrueHD — the tab
/// then says it cannot read this film's objects.
#[tauri::command]
pub async fn sound_objects(
    path: String,
    stream: usize,
    from: f64,
    seconds: f64,
) -> Result<Option<ObjectWindow>, String> {
    crate::jobs::off_main(move || {
        if path.contains("://") || !path.to_ascii_lowercase().ends_with(".mkv") {
            return Ok(None);
        }
        // The file stays open between two stretches: opening reads its track
        // list and Cues, over a second for a large film on a share.
        let mut open = OPEN.lock().map_err(|e| e.to_string())?;
        if open.as_ref().map(|(p, _)| p != &path).unwrap_or(true) {
            *open = None;
            match Mkv::open(Path::new(&path)) {
                Ok(m) => *open = Some((path.clone(), m)),
                Err(e) => {
                    crate::log!("sound objects: {e}");
                    return Ok(None);
                }
            }
        }
        let Some((_, mkv)) = open.as_mut() else { return Ok(None) };
        let Some(track) = mkv.tracks.get(stream).filter(|t| t.codec == "A_TRUEHD").map(|t| t.number) else {
            return Ok(None);
        };
        let from = from.max(0.0);
        let read = read_window(mkv, track, from, from + seconds.clamp(0.5, MAX_WINDOW));
        if read.is_err() {
            // Read again from the start next time.
            *open = None;
        }
        read.map(Some)
    })
    .await
}

/// Tauri command: the tab is closed; let go of the film, which Windows would
/// otherwise keep from being moved or deleted.
#[tauri::command]
pub fn sound_objects_close() {
    if let Ok(mut open) = OPEN.lock() {
        *open = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mkv_audio::tests::{el, uint};

    /// A Matroska file around a TrueHD stream: one block per access unit
    /// (as in the wild), all in one cluster.
    fn mkv_around(truehd: &[u8]) -> std::path::PathBuf {
        let mut units = Vec::new();
        let mut extractor = Extractor::default();
        extractor.push_bytes(truehd);
        for f in extractor.by_ref().flatten() {
            units.push(f.data.to_vec());
        }
        assert!(!units.is_empty());
        let tracks = el(0xAE, &[uint(0xD7, 1), uint(0x83, 2), el(0x86, b"A_TRUEHD")].concat());
        let mut cluster = uint(0xE7, 0);
        for (i, u) in units.iter().enumerate() {
            let mut b = vec![0x81];
            b.extend_from_slice(&(i as i16).to_be_bytes());
            b.push(0x80);
            b.extend_from_slice(u);
            cluster.extend(el(0xA3, &b));
        }
        let seg = [el(0x1549_A966, &uint(0x2A_D7B1, 1_000_000)), el(0x1654_AE6B, &tracks), el(0x1F43_B675, &cluster)].concat();
        let file = [el(0x1A45_DFA3, &[]), el(0x1853_8067, &seg)].concat();
        let p = std::env::temp_dir().join(format!("skrin-objects-{}.mkv", std::process::id()));
        std::fs::write(&p, file).unwrap();
        p
    }

    #[test]
    fn a_stream_without_objects_gives_no_moments() {
        let p = mkv_around(truehd::process::EXAMPLE_DATA);
        let mut m = Mkv::open(&p).unwrap();
        let w = read_window(&mut m, 1, 0.0, 10.0).unwrap();
        std::fs::remove_file(&p).ok();
        assert_eq!(w.objects, 0);
        assert!(w.moments.is_empty());
    }

    /// On a whole film, as the tab reads it: `SKRIN_OBJECT_AUDIO_FILM` (an
    /// .mkv with a TrueHD Atmos track), 10 s from 40 % through; says how long
    /// the seek and the read took and how much moved.
    #[test]
    #[ignore]
    fn real_film() {
        let path = std::env::var("SKRIN_OBJECT_AUDIO_FILM").expect("SKRIN_OBJECT_AUDIO_FILM");
        let started = std::time::Instant::now();
        let mut m = Mkv::open(Path::new(&path)).unwrap();
        let track = m.tracks.iter().find(|t| t.codec == "A_TRUEHD").unwrap().number;
        let at = m.duration.unwrap() * 0.4;
        let opened = started.elapsed();
        let w = read_window(&mut m, track, at, at + 10.0).unwrap();
        let changed = w.moments.windows(2).filter(|x| x[0].p != x[1].p).count();
        println!(
            "opened in {opened:?}, read in {:?}: {} objects + {} beds, {} moments, {changed} change, from {:.2} to {:.2}",
            started.elapsed() - opened,
            w.objects,
            w.beds,
            w.moments.len(),
            w.moments.first().map_or(0.0, |x| x.t),
            w.moments.last().map_or(0.0, |x| x.t),
        );
        assert!(changed > 0);
        assert!(w.moments.iter().all(|x| x.t >= at && x.t < at + 10.5));
    }

    /// On real tracks: `SKRIN_OBJECT_AUDIO_SAMPLES` names a folder of .mkv
    /// clips (cut with `ffmpeg -c copy`, never committed); a file named
    /// `*truehd-atmos*` must move objects, `*truehd-plain*` must have none.
    #[test]
    #[ignore]
    fn real_tracks() {
        let dir = std::env::var("SKRIN_OBJECT_AUDIO_SAMPLES").expect("SKRIN_OBJECT_AUDIO_SAMPLES");
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            if !name.contains("truehd") {
                continue;
            }
            let mut m = Mkv::open(&path).unwrap();
            let track = m.tracks.iter().find(|t| t.codec == "A_TRUEHD").unwrap().number;
            let started = std::time::Instant::now();
            let w = read_window(&mut m, track, 2.0, 12.0).unwrap();
            let moving = w.moments.iter().filter(|x| x.p.iter().any(|o| o.is_some())).count();
            let changed = w.moments.windows(2).filter(|x| x[0].p != x[1].p).count();
            println!("{name}: {changed} moments change a position or gain");
            println!(
                "{name}: {} objects + {} beds, {} moments ({moving} with a sounding object) in {:?}",
                w.objects,
                w.beds,
                w.moments.len(),
                started.elapsed()
            );
            if let Some(m) = w.moments.iter().find(|x| x.p.iter().any(|o| o.is_some())) {
                println!("  first at {:.2} s: {:?}", m.t, m.p);
            }
            if name.contains("atmos") {
                assert!(w.objects > 0 && moving > 0, "{name}");
                assert!(w.moments.iter().all(|x| (2.0..12.5).contains(&x.t)), "{name}");
            } else {
                assert_eq!(w.objects, 0, "{name}");
            }
        }
    }
}
