//! A Dolby Vision film's own metadata frame by frame, a few seconds at a
//! time, for the stats panel's Dolby Vision tab (notes: STATS-PANEL.md,
//! "Live Dolby Vision and queues").
//!
//! mpv passes on only L1 (the frame's brightness); the trims the grader made
//! for other screens (L2, L8), the picture's active area (L5) and the rest
//! sit in each frame's RPU, which is read here, from the file, while the
//! tab is open. The RPU is the last NAL unit of a frame — a few hundred
//! bytes of a frame of 100 kB or more — so only each frame's last
//! [`TAIL`] bytes are read (Matroska and MP4, on a drive or a share), and
//! the RPU is found from the end and read by the `dolby_vision` crate.
//!
//! What is shown is the file's metadata, nothing more: Skrin's tone mapping
//! (mpv, libplacebo) uses L1; the trims are for screens that play Dolby
//! Vision themselves. A Blu-ray's transport stream (its RPU in a second
//! stream) is not read yet.

use crate::mkv_audio::Mkv;
use crate::mp4_audio::Mp4;
use dolby_vision::rpu::dovi_rpu::DoviRpu;
use dolby_vision::rpu::extension_metadata::blocks::ExtMetadataBlock;
use dolby_vision::utils::pq_to_nits;
use serde::Serialize;
use std::io;
use std::path::Path;

/// Bytes read from the end of each frame. RPUs measured 150–600 bytes
/// (2026-11-29); a frame whose RPU does not fit is counted as missed.
const TAIL: u32 = 4096;
/// The longest stretch asked for at once.
const MAX_WINDOW: f64 = 10.0;

/// One trim, for one target screen, as the change from neutral: 0 leaves
/// the picture as it is, -0.5 … +0.5 is the code's whole range.
#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Trim {
    /// The target screen's peak, in nits.
    pub target: u16,
    pub slope: f32,
    pub offset: f32,
    pub power: f32,
    pub chroma: f32,
    pub saturation: f32,
    pub ms_weight: f32,
    /// L8 only (content mapping 4.0).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mid_contrast: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip: Option<f32>,
}

#[derive(Debug, Serialize, PartialEq, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    /// When it is shown, in seconds of the film.
    pub t: f64,
    /// L1: the frame's darkest, average and brightest, in nits.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub l1: Option<[f32; 3]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub l2: Vec<Trim>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub l8: Vec<Trim>,
    /// L5: the picture's edges inside the frame, in pixels — left, right, top, bottom.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub l5: Option<[u16; 4]>,
    /// L11: what the content is (1 film, 2 game, 3 sport, 4 user-generated),
    /// whether it was graded for a reference mode, and its white point code.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub l11: Option<(u8, bool, u8)>,
}

#[derive(Debug, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct DvWindow {
    pub from: f64,
    pub to: f64,
    pub profile: Option<u8>,
    /// The content-mapping version: "2.9" or "4.0".
    pub cm: Option<String>,
    /// Frames read whose RPU was not found in their last bytes.
    pub missed: u32,
    pub frames: Vec<Frame>,
}

enum Source {
    Mkv(Mkv, u64),
    Mp4(Mp4, usize),
}

impl Source {
    /// The reader for a film with an HEVC picture track; `None` for any other.
    fn open(path: &Path) -> io::Result<Option<Source>> {
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase();
        Ok(match ext.as_str() {
            "mkv" | "webm" => {
                // A small buffer: each frame's head and tail are read, the rest skipped.
                let m = Mkv::open_with_buffer(path, 8 << 10)?;
                let track = m.tracks.iter().find(|t| t.kind == 1 && t.codec == "V_MPEGH/ISO/HEVC").map(|t| t.number);
                track.map(|t| Source::Mkv(m, t))
            }
            "mp4" | "m4v" | "mov" => {
                let m = Mp4::open(path)?;
                m.video_track().map(|t| Source::Mp4(m, t))
            }
            _ => None,
        })
    }

    fn tails(&mut self, from: f64, to: f64, each: &mut dyn FnMut(f64, &[u8])) -> io::Result<()> {
        match self {
            Source::Mkv(m, track) => m.block_tails(*track, from, to, u64::from(TAIL), each),
            Source::Mp4(m, track) => m.sample_tails(*track, from, to, TAIL, each),
        }
    }
}

/// The RPU NAL unit (its two header bytes on) at the end of a frame's last
/// bytes: NAL units are each led by a 4-byte length, and the RPU's (type 62)
/// runs exactly to the end.
fn rpu_in(tail: &[u8]) -> Option<&[u8]> {
    let n = tail.len();
    (0..n.saturating_sub(6)).rev().find_map(|p| {
        let len = u32::from_be_bytes(tail[p..p + 4].try_into().ok()?) as usize;
        (len == n - p - 4 && (tail[p + 4] >> 1) & 0x3f == 62).then(|| &tail[p + 4..])
    })
}

/// A 12-bit PQ code in nits.
fn pq12(code: u16) -> f32 {
    pq_to_nits(f64::from(code) / 4095.0) as f32
}

/// A 12-bit trim code as its change from neutral (2048).
fn change(code: u16) -> f32 {
    ((f32::from(code) - 2048.0) / 4096.0 * 1000.0).round() / 1000.0
}

fn frame_of(t: f64, rpu: &DoviRpu) -> Frame {
    let mut f = Frame { t, ..Default::default() };
    let Some(dm) = rpu.vdr_dm_data.as_ref() else { return f };
    for block in dm.level_blocks_iter(1) {
        if let ExtMetadataBlock::Level1(b) = block {
            f.l1 = Some([pq12(b.min_pq), pq12(b.avg_pq), pq12(b.max_pq)]);
        }
    }
    for block in dm.level_blocks_iter(2) {
        if let ExtMetadataBlock::Level2(b) = block {
            f.l2.push(Trim {
                target: pq12(b.target_max_pq).round() as u16,
                slope: change(b.trim_slope),
                offset: change(b.trim_offset),
                power: change(b.trim_power),
                chroma: change(b.trim_chroma_weight),
                saturation: change(b.trim_saturation_gain),
                // L2's weight is signed, -1 for "not given".
                ms_weight: if b.ms_weight < 0 { 0.0 } else { change(b.ms_weight as u16) },
                mid_contrast: None,
                clip: None,
            });
        }
    }
    for block in dm.level_blocks_iter(8) {
        if let ExtMetadataBlock::Level8(b) = block {
            f.l8.push(Trim {
                target: b.trim_target_nits(),
                slope: change(b.trim_slope),
                offset: change(b.trim_offset),
                power: change(b.trim_power),
                chroma: change(b.trim_chroma_weight),
                saturation: change(b.trim_saturation_gain),
                ms_weight: change(b.ms_weight),
                mid_contrast: Some(change(b.target_mid_contrast)),
                clip: Some(change(b.clip_trim)),
            });
        }
    }
    if let Some(ExtMetadataBlock::Level5(b)) = dm.get_block(5) {
        f.l5 = Some([
            b.active_area_left_offset,
            b.active_area_right_offset,
            b.active_area_top_offset,
            b.active_area_bottom_offset,
        ]);
    }
    if let Some(ExtMetadataBlock::Level11(b)) = dm.get_block(11) {
        f.l11 = Some((b.content_type, b.reference_mode_flag, b.whitepoint));
    }
    f
}

/// Reads `from..to` seconds: each frame's RPU, in time order.
fn read_window(src: &mut Source, from: f64, to: f64) -> io::Result<DvWindow> {
    let mut out = DvWindow { from, to, ..Default::default() };
    src.tails(from, to, &mut |t, tail| match rpu_in(tail).map(DoviRpu::parse_unspec62_nalu) {
        Some(Ok(rpu)) => {
            out.profile = out.profile.or(Some(rpu.dovi_profile));
            if out.cm.is_none() {
                if let Some(dm) = rpu.vdr_dm_data.as_ref() {
                    out.cm = Some(if dm.cmv40_metadata.is_some() { "4.0" } else { "2.9" }.to_string());
                }
            }
            out.frames.push(frame_of(t, &rpu));
        }
        _ => out.missed += 1,
    })?;
    out.frames.sort_by(|a, b| a.t.total_cmp(&b.t));
    Ok(out)
}

/// The film last read, kept open between stretches (one film plays at a time).
static OPEN: std::sync::Mutex<Option<(String, Source)>> = std::sync::Mutex::new(None);

/// Tauri command: `seconds` of a Dolby Vision film's per-frame metadata from
/// `from`; `None` for a film this cannot read (not MKV or MP4, no HEVC
/// track, a stream, an unreadable file — logged).
#[tauri::command]
pub async fn dv_frames(path: String, from: f64, seconds: f64) -> Result<Option<DvWindow>, String> {
    crate::jobs::off_main(move || {
        if path.contains("://") && !crate::netshare::is_share_path(&path) {
            return Ok(None);
        }
        let mut open = OPEN.lock().map_err(|e| e.to_string())?;
        if open.as_ref().map(|(p, _)| p != &path).unwrap_or(true) {
            *open = None;
            match Source::open(Path::new(&path)) {
                Ok(Some(s)) => *open = Some((path.clone(), s)),
                Ok(None) => return Ok(None),
                Err(e) => {
                    crate::log!("dv live: {e}");
                    return Ok(None);
                }
            }
        }
        let Some((_, src)) = open.as_mut() else { return Ok(None) };
        let from = from.max(0.0);
        let read = read_window(src, from, from + seconds.clamp(0.5, MAX_WINDOW));
        if let Err(e) = &read {
            crate::log!("dv live: {e}");
            *open = None;
        }
        read.map(Some).map_err(|e| e.to_string())
    })
    .await
}

/// Tauri command: the tab is closed; let go of the film.
#[tauri::command]
pub fn dv_frames_close() {
    if let Ok(mut open) = OPEN.lock() {
        *open = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_rpu_is_found_at_the_end_of_a_frame() {
        // A slice NAL (type 1) of 10 bytes, then an RPU NAL (0x7C01) of 6.
        let mut frame = vec![0, 0, 0, 10, 0x02, 0x01, 1, 2, 3, 4, 5, 6, 7, 8];
        frame.extend_from_slice(&[0, 0, 0, 6, 0x7C, 0x01, 9, 9, 9, 9]);
        assert_eq!(rpu_in(&frame), Some(&[0x7C, 0x01, 9, 9, 9, 9][..]));
        // Cut into the middle of the slice: still found from the end.
        assert_eq!(rpu_in(&frame[5..]), Some(&[0x7C, 0x01, 9, 9, 9, 9][..]));
        // No RPU last: none.
        assert_eq!(rpu_in(&frame[..14]), None);
    }

    #[test]
    fn trims_are_told_as_their_change_from_neutral() {
        assert_eq!(change(2048), 0.0);
        assert_eq!(change(4095), 0.5);
        assert_eq!(change(0), -0.5);
    }

    /// On a real film: `SKRIN_DV_FILM` (MKV or MP4, Dolby Vision), read at
    /// `SKRIN_DV_AT` seconds (default 600) for 10 s.
    #[test]
    #[ignore]
    fn real_film() {
        let path = std::env::var("SKRIN_DV_FILM").expect("SKRIN_DV_FILM");
        let _ = crate::netshare::test_share();
        let at = std::env::var("SKRIN_DV_AT").ok().and_then(|v| v.parse().ok()).unwrap_or(600.0);
        let started = std::time::Instant::now();
        let mut src = Source::open(Path::new(&path)).unwrap().expect("an HEVC track");
        let opened = started.elapsed();
        let w = read_window(&mut src, at, at + 10.0).unwrap();
        println!(
            "opened in {opened:?}, read in {:?}: profile {:?}, CM {:?}, {} frames, {} missed",
            started.elapsed() - opened,
            w.profile,
            w.cm,
            w.frames.len(),
            w.missed
        );
        let mut avgs: Vec<String> = w.frames.iter().filter_map(|f| f.l1.map(|l| format!("{:.2}/{:.1}", l[1], l[2]))).collect();
        avgs.dedup();
        println!("  L1 avg/max changes: {} {:?}", avgs.len(), &avgs[..avgs.len().min(12)]);
        for f in w.frames.iter().step_by(48) {
            println!("  {f:?}");
        }
        assert!(w.frames.len() > 200, "10 s of frames");
        assert!(w.frames.windows(2).all(|x| x[1].t > x[0].t), "one frame per time");
        assert!(w.frames.iter().all(|f| f.t >= at - 0.05 && f.t < at + 10.0));
    }
}
