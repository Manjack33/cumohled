//! Whether a Dolby sound track carries Atmos, from the track's own bytes.
//!
//! On a computer ffprobe says so itself (its `profile` reads "Dolby TrueHD +
//! Dolby Atmos" / "Dolby Digital Plus + Dolby Atmos"). Where Media3 reads the
//! file (Android, `probe_android.rs`) nothing does: its readers name TrueHD
//! and E-AC-3 without saying whether objects ride along, except for E-AC-3
//! in MP4. So the reader keeps the first bytes of those tracks, and this
//! looks at them — the same flag each format's own header sets, the same
//! rule ffprobe applies, so a badge means the same thing on every system.
//!
//! Reading, not decoding: a few header fields, no sound. **Only what is in
//! the bytes**: `None` when no header was found in them (too few bytes, or
//! not this format), and then no badge — never a guess from the track's name.
//!
//! Field layouts: Dolby TrueHD's major sync as the open `truehd` parser reads
//! it (truehdd, Apache-2.0) and FFmpeg's `mlp_parse.c`; E-AC-3's bit stream
//! information from ETSI TS 102 366 Annex E, cross-checked against FFmpeg's
//! `ac3dec.c` and harletty's `eac3` crate (Apache-2.0). Tested on real tracks
//! in notes/OBJECT-AUDIO.md (2026-11-28).

/// TrueHD's major sync word, FBA (the TrueHD syntax; FBB is Meridian's MLP).
const TRUEHD_SYNC: [u8; 4] = [0xF8, 0x72, 0x6F, 0xBA];
/// The major sync's signature, right after its format info.
const TRUEHD_SIGNATURE: [u8; 2] = [0xB7, 0x52];

/// Atmos in a TrueHD stream: the top bit of the major sync's
/// `substream_info` says a fourth, 16-channel presentation is present —
/// the one Atmos's objects travel in. Looks at every major sync in the bytes
/// (one comes at least every 128 access units, about 0.1 s) and answers from
/// the first whose signature checks out.
pub fn truehd_atmos(bytes: &[u8]) -> Option<bool> {
    let mut at = 0;
    while let Some(i) = find(&bytes[at..], &TRUEHD_SYNC) {
        let sync = at + i;
        // sync word 4 · format info 4 · signature 2 · flags 2 · reserved 2 ·
        // rate 2 · substreams + extended info 1 · substream_info 1
        if let Some(h) = bytes.get(sync..sync + 18) {
            if h[8..10] == TRUEHD_SIGNATURE {
                let substreams = h[16] >> 4;
                if (1..=4).contains(&substreams) {
                    return Some(h[17] >> 7 != 0);
                }
            }
        }
        at = sync + 1;
    }
    None
}

/// Atmos in an E-AC-3 stream: Joint Object Coding announces itself in each
/// independent frame's additional bit stream information, whose first byte's
/// lowest bit is `flag_ec3_extension_type_a`. Answers from the first
/// independent E-AC-3 frame whose header can be read through to that point.
/// A plain AC-3 frame (a Blu-ray 7.1's 5.1 core) is passed over; a stream
/// made only of those and the dependent frames that extend them has nowhere
/// to carry objects, so a few whole ones of them are a "no".
pub fn eac3_atmos(bytes: &[u8]) -> Option<bool> {
    let mut at = 0;
    let mut other = 0;
    while let Some(i) = find(&bytes[at..], &[0x0B, 0x77]) {
        let start = at + i;
        match eac3_frame(&bytes[start..]) {
            Frame::Independent(answer) => return Some(answer),
            Frame::Other(len) => {
                other += 1;
                at = start + len;
                continue;
            }
            Frame::Unreadable => {}
        }
        at = start + 1;
    }
    (other >= OTHER_FRAMES_FOR_NO).then_some(false)
}

/// Whole AC-3 / dependent frames in a row, and no independent E-AC-3 one,
/// before the answer is "no objects": a second's worth of a Blu-ray 7.1.
const OTHER_FRAMES_FOR_NO: usize = 8;

enum Frame {
    /// An independent E-AC-3 frame and its `flag_ec3_extension_type_a`.
    Independent(bool),
    /// A whole frame of another kind (AC-3, or a dependent E-AC-3), this long.
    Other(usize),
    /// Not a frame, or not all of it is here.
    Unreadable,
}

fn eac3_frame(frame: &[u8]) -> Frame {
    let mut r = Bits::new(frame);
    let (Some(_), Some(_), Some(_), Some(frmsiz), Some(_), Some(_), Some(_), Some(bsid)) = (
        r.read(16),
        r.read(2),
        r.read(3),
        r.read(11),
        r.read(4),
        r.read(3),
        r.read(1),
        r.read(5),
    ) else {
        return Frame::Unreadable;
    };
    if bsid <= 10 {
        // AC-3: its own size table (fscod, frmsizecod), not E-AC-3's field.
        return match ac3_frame_len(frame) {
            Some(len) if len <= frame.len() => Frame::Other(len),
            _ => Frame::Unreadable,
        };
    }
    let len = (frmsiz as usize + 1) * 2;
    match eac3_frame_extension_a(frame) {
        Some(answer) => Frame::Independent(answer),
        None if (11..=16).contains(&bsid) && len <= frame.len() && (frame[2] >> 6) == 1 => {
            Frame::Other(len)
        }
        None => Frame::Unreadable,
    }
}

/// An AC-3 frame's length in bytes, from its sample rate and size code.
fn ac3_frame_len(frame: &[u8]) -> Option<usize> {
    // Words per frame at 48 kHz for each bit-rate code (ATSC A/52 table 5.18);
    // 44.1 kHz adds a word on odd codes, 32 kHz is 1.5 × the 48 kHz size.
    const WORDS_48K: [usize; 19] = [64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512, 640, 768, 896, 1024, 1152, 1280];
    let b = *frame.get(4)?;
    let (fscod, code) = (b >> 6, (b & 0x3F) as usize);
    let words = *WORDS_48K.get(code / 2)?;
    let words = match fscod {
        0 => words,
        1 => words * 147 / 160 + (code & 1),
        2 => words * 3 / 2,
        _ => return None,
    };
    Some(words * 2)
}

/// One frame's `flag_ec3_extension_type_a`, or None when this is not an
/// independent E-AC-3 frame or its header runs past the bytes.
fn eac3_frame_extension_a(frame: &[u8]) -> Option<bool> {
    let mut r = Bits::new(frame);
    if r.read(16)? != 0x0B77 {
        return None;
    }
    let strmtyp = r.read(2)?;
    r.skip(3)?; // substreamid
    let frmsiz = r.read(11)? as usize;
    if (frmsiz + 1) * 2 > frame.len() {
        return None; // not all of the frame is here: no answer from half a header
    }
    let fscod = r.read(2)?;
    let numblks = if fscod == 3 {
        if r.read(2)? == 3 {
            return None;
        }
        6
    } else {
        [1, 2, 3, 6][r.read(2)? as usize]
    };
    let acmod = r.read(3)?;
    let lfeon = r.read(1)? == 1;
    let bsid = r.read(5)?;
    // 11–16 is E-AC-3; 10 and under is AC-3, which has no such flag.
    if !(11..=16).contains(&bsid) || strmtyp != 0 {
        return None;
    }
    let programmes = if acmod == 0 { 2 } else { 1 };
    for _ in 0..programmes {
        r.skip(5)?; // dialnorm
        if r.flag()? {
            r.skip(8)?; // compr
        }
    }
    // Mixing metadata (an independent frame, so the full set).
    if r.flag()? {
        if acmod > 2 {
            r.skip(2)?; // dmixmod
        }
        if acmod & 1 != 0 && acmod > 2 {
            r.skip(6)?; // ltrtcmixlev, lorocmixlev
        }
        if acmod & 4 != 0 {
            r.skip(6)?; // ltrtsurmixlev, lorosurmixlev
        }
        if lfeon && r.flag()? {
            r.skip(5)?; // lfemixlevcod
        }
        for _ in 0..programmes {
            if r.flag()? {
                r.skip(6)?; // pgmscl
            }
        }
        if r.flag()? {
            r.skip(6)?; // extpgmscl
        }
        match r.read(2)? {
            1 => r.skip(5)?,
            2 => r.skip(12)?,
            3 => {
                let mixdatal = r.read(5)? as usize + 2;
                r.skip(mixdatal * 8)?;
            }
            _ => {}
        }
        if acmod < 2 {
            if r.flag()? {
                r.skip(14)?; // panmean, paninfo
            }
            if acmod == 0 && r.flag()? {
                r.skip(14)?;
            }
        }
        if r.flag()? {
            // frmmixcfginfoe
            if numblks == 1 {
                r.skip(5)?;
            } else {
                for _ in 0..numblks {
                    if r.flag()? {
                        r.skip(5)?;
                    }
                }
            }
        }
    }
    // Informational metadata.
    if r.flag()? {
        r.skip(3)?; // bsmod
        r.skip(2)?; // copyrightb, origbs
        if acmod == 2 {
            r.skip(4)?; // dsurmod, dheadphonmod
        } else if acmod >= 6 {
            r.skip(2)?; // dsurexmod
        }
        for _ in 0..programmes {
            if r.flag()? {
                r.skip(8)?; // mixlevel, roomtyp, adconvtyp
            }
        }
        if fscod < 3 {
            r.skip(1)?; // sourcefscod
        }
    }
    if numblks != 6 {
        r.skip(1)?; // convsync
    }
    // Additional bit stream information.
    if !r.flag()? {
        return Some(false);
    }
    r.skip(6)?; // addbsil
    Some(r.read(8)? & 1 != 0)
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

/// Most-significant-bit-first reading over a byte slice.
struct Bits<'a> {
    data: &'a [u8],
    pos: usize,
}

impl<'a> Bits<'a> {
    fn new(data: &'a [u8]) -> Self {
        Bits { data, pos: 0 }
    }

    fn read(&mut self, n: usize) -> Option<u32> {
        let mut v = 0u32;
        for _ in 0..n {
            let byte = *self.data.get(self.pos / 8)?;
            v = (v << 1) | u32::from((byte >> (7 - self.pos % 8)) & 1);
            self.pos += 1;
        }
        Some(v)
    }

    fn flag(&mut self) -> Option<bool> {
        self.read(1).map(|b| b == 1)
    }

    fn skip(&mut self, n: usize) -> Option<()> {
        if (self.pos + n).div_ceil(8) > self.data.len() {
            return None;
        }
        self.pos += n;
        Some(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A TrueHD access unit's start: 4 bytes of unit header, then a major
    /// sync with this `substream_info`.
    fn truehd_unit(substream_info: u8, signature: [u8; 2]) -> Vec<u8> {
        let mut v = vec![0x51, 0x2A, 0x00, 0x00];
        v.extend_from_slice(&TRUEHD_SYNC);
        v.extend_from_slice(&[0x00, 0x00, 0x00, 0x00]); // format info
        v.extend_from_slice(&signature);
        v.extend_from_slice(&[0x00, 0x00, 0x00, 0x00, 0x80, 0x00]); // flags, reserved, rate
        v.push(0x40); // 4 substreams
        v.push(substream_info);
        v.extend_from_slice(&[0u8; 32]);
        v
    }

    #[test]
    fn truehd_with_the_16_channel_presentation_is_atmos() {
        assert_eq!(truehd_atmos(&truehd_unit(0x80 | 0x04, TRUEHD_SIGNATURE)), Some(true));
        assert_eq!(truehd_atmos(&truehd_unit(0x04, TRUEHD_SIGNATURE)), Some(false));
    }

    #[test]
    fn truehd_answers_from_a_major_sync_found_later_in_the_bytes() {
        let mut bytes = vec![0x12; 500];
        bytes.extend(truehd_unit(0x84, TRUEHD_SIGNATURE));
        assert_eq!(truehd_atmos(&bytes), Some(true));
    }

    #[test]
    fn truehd_skips_a_sync_word_whose_signature_does_not_check_out() {
        let mut bytes = truehd_unit(0x84, [0x00, 0x00]);
        assert_eq!(truehd_atmos(&bytes), None);
        bytes.extend(truehd_unit(0x04, TRUEHD_SIGNATURE));
        assert_eq!(truehd_atmos(&bytes), Some(false));
    }

    #[test]
    fn truehd_says_nothing_without_a_major_sync() {
        assert_eq!(truehd_atmos(&[]), None);
        assert_eq!(truehd_atmos(&[0xF8, 0x72, 0x6F, 0xBA, 0x00]), None);
    }

    /// Bits written most significant first, as the header reader reads them.
    struct Writer {
        bits: Vec<bool>,
    }
    impl Writer {
        fn put(&mut self, n: usize, v: u32) -> &mut Self {
            for i in (0..n).rev() {
                self.bits.push((v >> i) & 1 == 1);
            }
            self
        }
        fn bytes(&self, frame_len: usize) -> Vec<u8> {
            let mut out = vec![0u8; frame_len];
            for (i, b) in self.bits.iter().enumerate() {
                if *b {
                    out[i / 8] |= 0x80 >> (i % 8);
                }
            }
            out
        }
    }

    /// An independent E-AC-3 frame, 5.1, 48 kHz, six blocks, 768 bytes:
    /// with or without mixing and informational metadata ahead of addbsi.
    fn eac3_frame(metadata: bool, addbsi: Option<u8>) -> Vec<u8> {
        let len = 768;
        let mut w = Writer { bits: Vec::new() };
        w.put(16, 0x0B77).put(2, 0).put(3, 0).put(11, (len / 2 - 1) as u32);
        w.put(2, 0).put(2, 3); // 48 kHz, six blocks
        w.put(3, 7).put(1, 1).put(5, 16); // 3/2 + LFE, bsid 16
        w.put(5, 27).put(1, 0); // dialnorm, no compr
        if metadata {
            w.put(1, 1); // mixmdate
            w.put(2, 1).put(6, 0b100100).put(6, 0b100100); // dmixmod, centre and surround levels
            w.put(1, 1).put(5, 10); // lfemixlevcode
            w.put(1, 0).put(1, 0); // pgmscle, extpgmscle
            w.put(2, 3).put(5, 1).put(3 * 8, 0); // mixdef 3 with 3 bytes
            w.put(1, 0); // frmmixcfginfoe
            w.put(1, 1); // infomdate
            w.put(3, 0).put(2, 3).put(2, 0); // bsmod, copyright/orig, dsurexmod
            w.put(1, 1).put(8, 0x5A); // audprodie
            w.put(1, 0); // sourcefscod
        } else {
            w.put(1, 0).put(1, 0);
        }
        match addbsi {
            Some(first) => {
                w.put(1, 1).put(6, 1).put(8, first as u32).put(8, 0x10);
            }
            None => {
                w.put(1, 0);
            }
        }
        w.bytes(len)
    }

    #[test]
    fn eac3_with_extension_type_a_is_atmos() {
        assert_eq!(eac3_atmos(&eac3_frame(false, Some(0x01))), Some(true));
        assert_eq!(eac3_atmos(&eac3_frame(true, Some(0x01))), Some(true));
    }

    #[test]
    fn eac3_without_it_is_not() {
        assert_eq!(eac3_atmos(&eac3_frame(true, None)), Some(false));
        assert_eq!(eac3_atmos(&eac3_frame(false, Some(0x00))), Some(false));
    }

    #[test]
    fn eac3_needs_the_whole_frame_and_passes_over_ac3() {
        let frame = eac3_frame(true, Some(0x01));
        assert_eq!(eac3_atmos(&frame[..100]), None);
        // An AC-3 frame (bsid 8) first, then the E-AC-3 one.
        let mut ac3 = frame.clone();
        ac3[5] = (ac3[5] & 0x07) | (8 << 3);
        let mut both = ac3;
        both.extend(frame);
        assert_eq!(eac3_atmos(&both), Some(true));
    }

    #[test]
    fn eac3_made_only_of_ac3_frames_has_no_objects() {
        // AC-3, 48 kHz, size code 4 (128 words = 256 bytes), bsid 8.
        let mut frame = vec![0u8; 256];
        frame[..6].copy_from_slice(&[0x0B, 0x77, 0, 0, 0x04, 8 << 3]);
        let stream: Vec<u8> = frame.repeat(OTHER_FRAMES_FOR_NO);
        assert_eq!(eac3_atmos(&stream), Some(false));
        assert_eq!(eac3_atmos(&stream[..256 * 3]), None);
    }

    /// The tracks read in the test of 2026-11-28 (notes/OBJECT-AUDIO.md),
    /// when their first bytes are at hand: `SKRIN_OBJECT_AUDIO_SAMPLES` a
    /// folder with `truehd-atmos.thd` and `eac3-joc.eac3` (not in the
    /// repository: film sound).
    #[test]
    #[ignore]
    fn real_tracks() {
        let dir = std::path::PathBuf::from(std::env::var("SKRIN_OBJECT_AUDIO_SAMPLES").unwrap());
        let thd = std::fs::read(dir.join("truehd-atmos.thd")).unwrap();
        assert_eq!(truehd_atmos(&thd[..thd.len().min(192 * 1024)]), Some(true));
        let eac3 = std::fs::read(dir.join("eac3-joc.eac3")).unwrap();
        assert_eq!(eac3_atmos(&eac3[..eac3.len().min(32 * 1024)]), Some(true));
        if let Ok(plain) = std::fs::read(dir.join("eac3-plain.eac3")) {
            assert_eq!(eac3_atmos(&plain), Some(false));
        }
        if let Ok(plain) = std::fs::read(dir.join("truehd-plain.thd")) {
            assert_eq!(truehd_atmos(&plain), Some(false));
        }
    }
}
