//! One sound track's bytes from a film file, whatever the container, for the
//! stats panel's sound objects (`sound_objects.rs`): Matroska
//! (`mkv_audio.rs`), MP4 (`mp4_audio.rs`) and the Blu-ray transport stream
//! (`ts_audio.rs`). Each finds the track the player plays, jumps near a time
//! and hands over that track's packets with their times, nothing else.

use crate::sound_objects::Codec;
use std::io;
use std::path::Path;

pub trait AudioSource: Send {
    /// The track at `stream` — its place among the file's streams as the
    /// player counts them (mpv's `current-tracks/audio/ff-index`) — as this
    /// reader names it, and its format; `None` when it is not one whose
    /// objects can be read.
    fn track(&self, stream: usize) -> Option<(u64, Codec)>;

    /// The first track whose objects can be read (for the tests).
    #[cfg_attr(not(test), allow(dead_code))]
    fn first_track(&self) -> Option<(u64, Codec)>;

    /// The first track of a kind (for the tests).
    #[cfg(test)]
    fn first_track_of(&self, want: fn(Codec) -> bool) -> Option<(u64, Codec)> {
        (0..64).find_map(|i| self.track(i).filter(|&(_, c)| want(c)))
    }

    /// The film's length in seconds, where the file says (for the tests).
    #[cfg_attr(not(test), allow(dead_code))]
    fn duration(&self) -> Option<f64>;

    /// Every packet of `track` whose time is in `from..to` seconds, in file
    /// order, with its time.
    fn blocks(&mut self, track: u64, from: f64, to: f64, each: &mut dyn FnMut(f64, &[u8])) -> io::Result<()>;
}

/// The reader for a file, by its extension; `None` for one no reader takes.
pub fn open(path: &Path) -> io::Result<Option<Box<dyn AudioSource>>> {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase();
    Ok(match ext.as_str() {
        "mkv" | "mka" | "webm" => Some(Box::new(crate::mkv_audio::Mkv::open(path)?)),
        "mp4" | "m4v" | "m4a" | "mov" => Some(Box::new(crate::mp4_audio::Mp4::open(path)?)),
        "m2ts" | "mts" | "ts" => Some(Box::new(crate::ts_audio::Ts::open(path)?)),
        _ => None,
    })
}

impl AudioSource for crate::mkv_audio::Mkv {
    fn track(&self, stream: usize) -> Option<(u64, Codec)> {
        self.tracks.get(stream).and_then(|t| Some((t.number, t.readable()?)))
    }

    fn first_track(&self) -> Option<(u64, Codec)> {
        self.tracks.iter().find_map(|t| Some((t.number, t.readable()?)))
    }

    fn duration(&self) -> Option<f64> {
        self.duration
    }

    fn blocks(&mut self, track: u64, from: f64, to: f64, each: &mut dyn FnMut(f64, &[u8])) -> io::Result<()> {
        crate::mkv_audio::Mkv::blocks(self, track, from, to, |t, b| each(t, b))
    }
}
