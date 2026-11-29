//! The screen's own clock, for the stats panel's measured frame drift
//! (notes: STATS-PANEL.md "Measured timing"). One sample = the moment of a
//! refresh on the screen the picture is on, on the system's steady clock:
//!
//! - **Windows**: wait for the next vertical blank of that screen's output
//!   (DXGI `WaitForVBlank`, the same on AMD, Intel and NVIDIA), then read the
//!   performance counter. Windows gives no refresh count here; the panel
//!   counts refreshes between samples from the time between them.
//! - **Linux**: ask the kernel for the screen's last vertical blank (DRM
//!   `WAIT_VBLANK`, relative 0 — answers at once, no waiting): its sequence
//!   number and the kernel's own timestamp. Needs no DRM master; reads only.
//!
//! The panel asks once a second while it is open and fits a line through the
//! samples: refreshes per second of the steady clock, measured. Where the
//! screen cannot be told apart (several screens, none named as the picture's)
//! the answer is an error and the panel keeps the system's reported rate.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
pub struct VblankSample {
    /// Seconds on the system's steady clock (performance counter / monotonic).
    pub t: f64,
    /// The kernel's refresh count, where the system keeps one (Linux).
    pub count: Option<u64>,
}

/// One wait at a time: a screen that has gone to sleep may hold a wait, and
/// the panel must not pile up threads behind it.
static BUSY: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub async fn vblank_sample(
    window: tauri::WebviewWindow,
    screen: Option<String>,
) -> Result<VblankSample, String> {
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("the last sample has not come back".into());
    }
    #[cfg(windows)]
    let target = {
        let _ = screen;
        let hwnd = window.hwnd().map_err(|e| {
            BUSY.store(false, Ordering::Release);
            e.to_string()
        })?;
        crate::equipment::win::monitor_of(hwnd)
    };
    #[cfg(not(windows))]
    let target = {
        let _ = window;
        screen
    };
    let out = tauri::async_runtime::spawn_blocking(move || sample(target))
        .await
        .map_err(|e| e.to_string())
        .and_then(|r| r);
    BUSY.store(false, Ordering::Release);
    out
}

#[cfg(windows)]
fn sample(gdi: String) -> Result<VblankSample, String> {
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
    use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
    let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.map_err(|e| e.to_string())?;
    let mut i = 0;
    while let Ok(adapter) = unsafe { factory.EnumAdapters1(i) } {
        i += 1;
        let mut j = 0;
        while let Ok(output) = unsafe { adapter.EnumOutputs(j) } {
            j += 1;
            let Ok(desc) = (unsafe { output.GetDesc() }) else { continue };
            if !crate::equipment::win::wide(&desc.DeviceName).eq_ignore_ascii_case(&gdi) {
                continue;
            }
            unsafe { output.WaitForVBlank() }.map_err(|e| e.to_string())?;
            let (mut now, mut freq) = (0i64, 0i64);
            unsafe {
                QueryPerformanceCounter(&mut now).map_err(|e| e.to_string())?;
                QueryPerformanceFrequency(&mut freq).map_err(|e| e.to_string())?;
            }
            if freq <= 0 {
                return Err("no performance counter".into());
            }
            // Whole seconds and the remainder apart, so days of uptime keep
            // sub-microsecond precision.
            let t = (now / freq) as f64 + (now % freq) as f64 / freq as f64;
            return Ok(VblankSample { t, count: None });
        }
    }
    Err(format!("no graphics output is {gdi}"))
}

#[cfg(target_os = "linux")]
fn sample(screen: Option<String>) -> Result<VblankSample, String> {
    linux::sample(screen.as_deref())
}

#[cfg(not(any(windows, target_os = "linux")))]
fn sample(_screen: Option<String>) -> Result<VblankSample, String> {
    Err("the screen's clock is not read on this system".into())
}

#[cfg(target_os = "linux")]
mod linux {
    use super::VblankSample;
    use std::fs::File;
    use std::os::fd::AsRawFd;
    use std::sync::Mutex;

    const fn iowr(nr: u64, size: usize) -> u64 {
        (3 << 30) | ((size as u64) << 16) | (0x64 << 8) | nr
    }

    #[repr(C)]
    #[derive(Default)]
    struct CardRes {
        fb_id_ptr: u64,
        crtc_id_ptr: u64,
        connector_id_ptr: u64,
        encoder_id_ptr: u64,
        count_fbs: u32,
        count_crtcs: u32,
        count_connectors: u32,
        count_encoders: u32,
        min_width: u32,
        max_width: u32,
        min_height: u32,
        max_height: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct GetConnector {
        encoders_ptr: u64,
        modes_ptr: u64,
        props_ptr: u64,
        prop_values_ptr: u64,
        count_modes: u32,
        count_props: u32,
        count_encoders: u32,
        encoder_id: u32,
        connector_id: u32,
        connector_type: u32,
        connector_type_id: u32,
        connection: u32,
        mm_width: u32,
        mm_height: u32,
        subpixel: u32,
        pad: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct GetEncoder {
        encoder_id: u32,
        encoder_type: u32,
        crtc_id: u32,
        possible_crtcs: u32,
        possible_clones: u32,
    }

    /// `union drm_wait_vblank`, its reply side (the larger, so the size).
    #[repr(C)]
    #[derive(Default)]
    struct WaitVblank {
        kind: u32,
        sequence: u32,
        tval_sec: libc::c_long,
        tval_usec: libc::c_long,
    }

    const GETRESOURCES: u64 = iowr(0xA0, std::mem::size_of::<CardRes>());
    const GETENCODER: u64 = iowr(0xA6, std::mem::size_of::<GetEncoder>());
    const GETCONNECTOR: u64 = iowr(0xA7, std::mem::size_of::<GetConnector>());
    const WAIT_VBLANK: u64 = iowr(0x3A, std::mem::size_of::<WaitVblank>());
    const VBLANK_RELATIVE: u32 = 0x1;
    const HIGH_CRTC_SHIFT: u32 = 1;
    const HIGH_CRTC_MASK: u32 = 0x3e;

    /// The kernel's connector names (`drm_connector_enum_list`).
    pub(crate) fn connector_name(kind: u32, id: u32) -> String {
        let t = match kind {
            1 => "VGA",
            2 => "DVI-I",
            3 => "DVI-D",
            4 => "DVI-A",
            5 => "Composite",
            6 => "SVIDEO",
            7 => "LVDS",
            8 => "Component",
            9 => "DIN",
            10 => "DP",
            11 => "HDMI-A",
            12 => "HDMI-B",
            13 => "TV",
            14 => "eDP",
            15 => "Virtual",
            16 => "DSI",
            17 => "DPI",
            18 => "Writeback",
            19 => "SPI",
            20 => "USB",
            _ => "Unknown",
        };
        format!("{t}-{id}")
    }

    fn ioctl<T>(f: &File, req: u64, arg: &mut T) -> std::io::Result<()> {
        // The request's type differs between libcs (c_ulong / c_int).
        let r = unsafe { libc::ioctl(f.as_raw_fd(), req as _, arg as *mut T) };
        if r == 0 {
            Ok(())
        } else {
            Err(std::io::Error::last_os_error())
        }
    }

    /// An active screen: its connector's name and the CRTC's index (the pipe
    /// the kernel counts its refreshes by).
    struct Active {
        card: String,
        name: String,
        pipe: u32,
    }

    fn active_on(card: &str) -> std::io::Result<Vec<Active>> {
        let f = File::open(card)?;
        let mut res = CardRes::default();
        ioctl(&f, GETRESOURCES, &mut res)?;
        let mut crtcs = vec![0u32; res.count_crtcs as usize];
        let mut conns = vec![0u32; res.count_connectors as usize];
        let mut res = CardRes {
            crtc_id_ptr: crtcs.as_mut_ptr() as u64,
            connector_id_ptr: conns.as_mut_ptr() as u64,
            count_crtcs: crtcs.len() as u32,
            count_connectors: conns.len() as u32,
            ..Default::default()
        };
        ioctl(&f, GETRESOURCES, &mut res)?;
        crtcs.truncate(res.count_crtcs as usize);
        conns.truncate(res.count_connectors as usize);
        let mut out = Vec::new();
        for id in conns {
            // count_modes 0: a read-only probe for a client that is not the
            // DRM master (the kernel says so in its own debug log).
            let mut c = GetConnector { connector_id: id, ..Default::default() };
            if ioctl(&f, GETCONNECTOR, &mut c).is_err() || c.connection != 1 || c.encoder_id == 0 {
                continue;
            }
            let mut e = GetEncoder { encoder_id: c.encoder_id, ..Default::default() };
            if ioctl(&f, GETENCODER, &mut e).is_err() || e.crtc_id == 0 {
                continue;
            }
            if let Some(pipe) = crtcs.iter().position(|&x| x == e.crtc_id) {
                out.push(Active {
                    card: card.to_string(),
                    name: connector_name(c.connector_type, c.connector_type_id),
                    pipe: pipe as u32,
                });
            }
        }
        Ok(out)
    }

    /// The screen to time: the one named, or the only one lit. None when
    /// several are lit and none is named — a guess would measure the wrong one.
    fn find(name: Option<&str>) -> Option<(String, u32)> {
        let mut all = Vec::new();
        let mut cards: Vec<_> = std::fs::read_dir("/dev/dri")
            .ok()?
            .flatten()
            .map(|e| e.path().to_string_lossy().into_owned())
            .filter(|p| p.rsplit('/').next().is_some_and(|n| n.starts_with("card")))
            .collect();
        cards.sort();
        for card in cards {
            all.extend(active_on(&card).unwrap_or_default());
        }
        let named: Vec<_> = name
            .map(|n| all.iter().filter(|a| a.name == n).collect())
            .unwrap_or_default();
        let pick = match (named.len(), all.len()) {
            (1, _) => named[0],
            (_, 1) => &all[0],
            _ => return None,
        };
        Some((pick.card.clone(), pick.pipe))
    }

    /// The screen found last time, kept so a sample is one ioctl.
    static FOUND: Mutex<Option<(Option<String>, File, u32)>> = Mutex::new(None);

    pub fn sample(name: Option<&str>) -> Result<VblankSample, String> {
        let mut found = FOUND.lock().unwrap_or_else(|e| e.into_inner());
        if found.as_ref().map(|(n, ..)| n.as_deref()) != Some(name) {
            let (card, pipe) = find(name).ok_or("the picture's screen could not be told apart")?;
            let f = File::open(&card).map_err(|e| format!("{card}: {e}"))?;
            *found = Some((name.map(str::to_string), f, pipe));
        }
        let Some((_, f, pipe)) = found.as_ref() else { unreachable!() };
        let mut v = WaitVblank {
            kind: VBLANK_RELATIVE | ((*pipe << HIGH_CRTC_SHIFT) & HIGH_CRTC_MASK),
            ..Default::default()
        };
        if let Err(e) = ioctl(f, WAIT_VBLANK, &mut v) {
            // A screen switched off or a mode change: find it again next time.
            *found = None;
            return Err(format!("vblank: {e}"));
        }
        Ok(VblankSample {
            t: v.tval_sec as f64 + v.tval_usec as f64 / 1e6,
            count: Some(v.sequence as u64),
        })
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn names_match_the_kernel() {
            assert_eq!(connector_name(11, 1), "HDMI-A-1");
            assert_eq!(connector_name(10, 2), "DP-2");
            assert_eq!(connector_name(14, 1), "eDP-1");
        }

        #[test]
        fn request_numbers_match_the_kernel_headers() {
            // From <drm/drm.h> on a 64-bit system.
            if std::mem::size_of::<libc::c_long>() == 8 {
                assert_eq!(WAIT_VBLANK, 0xc018643a);
                assert_eq!(GETRESOURCES, 0xc04064a0);
                assert_eq!(GETCONNECTOR, 0xc05064a7);
                assert_eq!(GETENCODER, 0xc01464a6);
            }
        }
    }
}
