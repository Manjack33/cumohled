//! How busy the computer is, for the stats panel's system row
//! (notes: STATS-PANEL.md): the whole system's CPU, and the GPU where the
//! system itself counts it. Vendor-neutral sources only — Windows' own GPU
//! engine counters (what Task Manager shows, the same on AMD, Intel and
//! NVIDIA) and Linux's `gpu_busy_percent` where the driver offers it — and a
//! value the system does not give stays null, never zero.
//!
//! Read only while the panel is open (once a second); the first read after
//! opening has nothing to compare with, so CPU is null until the second.
//! Each answer says how long the read took, so its cost is measured.

use serde::Serialize;
use std::sync::Mutex;
use std::time::Instant;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Load {
    /// The whole system's CPU, 0–100, since the last read.
    pub cpu_percent: Option<f64>,
    /// The busiest GPU engine, 0–100 (Task Manager's "GPU" figure).
    pub gpu_percent: Option<f64>,
    /// The busiest video-decode engine, 0–100, where the system counts it.
    pub decode_percent: Option<f64>,
    /// Where the GPU figure came from, in words; None if nothing answered.
    pub gpu_source: Option<&'static str>,
    /// How long this read took, in milliseconds.
    pub read_ms: f64,
}

/// Busy share between two readings of (idle, total) CPU time, any unit.
fn cpu_share(before: (u64, u64), now: (u64, u64)) -> Option<f64> {
    let idle = now.0.checked_sub(before.0)?;
    let total = now.1.checked_sub(before.1)?;
    if total == 0 {
        return None;
    }
    Some(((total.saturating_sub(idle)) as f64 / total as f64 * 1000.0).round() / 10.0)
}

/// `/proc/stat`'s first line as (idle, total) jiffies; idle counts iowait.
#[cfg_attr(not(any(target_os = "linux", target_os = "android", test)), allow(dead_code))]
fn parse_proc_stat(text: &str) -> Option<(u64, u64)> {
    let line = text.lines().next()?;
    let mut parts = line.split_whitespace();
    if parts.next()? != "cpu" {
        return None;
    }
    let v: Vec<u64> = parts.filter_map(|p| p.parse().ok()).collect();
    if v.len() < 4 {
        return None;
    }
    let idle = v[3] + v.get(4).copied().unwrap_or(0);
    // guest and guest_nice (9, 10) are already inside user and nice.
    let total: u64 = v.iter().take(8).sum();
    Some((idle, total))
}

/// Per-engine utilisation from Windows' counter instances
/// ("pid_1234_luid_0x0_0x1_phys_0_eng_3_engtype_3D" → value): summed over
/// processes for each engine, then the busiest engine. Returns (any engine,
/// video decode).
#[cfg_attr(not(any(windows, test)), allow(dead_code))]
fn busiest_engines(items: &[(String, f64)]) -> (Option<f64>, Option<f64>) {
    use std::collections::HashMap;
    let mut engines: HashMap<&str, f64> = HashMap::new();
    for (name, value) in items {
        if !value.is_finite() {
            continue;
        }
        let key = name.find("luid_").map(|i| &name[i..]).unwrap_or(name.as_str());
        *engines.entry(key).or_default() += value;
    }
    let clamp = |v: f64| (v.clamp(0.0, 100.0) * 10.0).round() / 10.0;
    let all = engines.values().copied().fold(None, |m: Option<f64>, v| Some(m.map_or(v, |m| m.max(v))));
    let decode = engines
        .iter()
        .filter(|(k, _)| k.to_ascii_lowercase().contains("engtype_videodecode"))
        .map(|(_, v)| *v)
        .fold(None, |m: Option<f64>, v| Some(m.map_or(v, |m| m.max(v))));
    (all.map(clamp), decode.map(clamp))
}

#[derive(Default)]
struct State {
    cpu: Option<(u64, u64)>,
    #[cfg(windows)]
    gpu: Option<win::Gpu>,
    #[cfg(windows)]
    gpu_failed: bool,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

#[cfg(windows)]
fn cpu_times() -> Option<(u64, u64)> {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::GetSystemTimes;
    let (mut idle, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
    // SAFETY: three locals of the type the call writes.
    unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)) }.ok()?;
    let t = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;
    // Kernel time includes idle time.
    Some((t(idle), t(kernel) + t(user)))
}

#[cfg(any(target_os = "linux", target_os = "android"))]
fn cpu_times() -> Option<(u64, u64)> {
    parse_proc_stat(&std::fs::read_to_string("/proc/stat").ok()?)
}

#[cfg(not(any(windows, target_os = "linux", target_os = "android")))]
fn cpu_times() -> Option<(u64, u64)> {
    None
}

/// The highest `gpu_busy_percent` any card's driver reports (amdgpu and some
/// others do; many do not, and then there is no answer).
#[cfg(any(target_os = "linux", target_os = "android"))]
fn linux_gpu() -> Option<f64> {
    let mut best: Option<f64> = None;
    for entry in std::fs::read_dir("/sys/class/drm").ok()?.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !name.starts_with("card") || name.contains('-') {
            continue;
        }
        let path = entry.path().join("device/gpu_busy_percent");
        if let Some(v) = std::fs::read_to_string(path).ok().and_then(|t| t.trim().parse::<f64>().ok()) {
            best = Some(best.map_or(v, |b: f64| b.max(v)));
        }
    }
    best
}

#[cfg(windows)]
mod win {
    use windows::core::w;
    use windows::Win32::System::Performance::*;

    /// An open counter query for every GPU engine. Opened on the first read
    /// and kept: opening costs more than collecting.
    pub struct Gpu {
        query: PDH_HQUERY,
        counter: PDH_HCOUNTER,
    }

    // SAFETY: the handles are only used under the module's Mutex.
    unsafe impl Send for Gpu {}

    impl Drop for Gpu {
        fn drop(&mut self) {
            // SAFETY: the query was opened by `open` and is closed once.
            unsafe { PdhCloseQuery(self.query) };
        }
    }

    impl Gpu {
        pub fn open() -> Option<Gpu> {
            let mut query = PDH_HQUERY::default();
            let mut counter = PDH_HCOUNTER::default();
            // SAFETY: out-parameters are locals; the path is a static string.
            unsafe {
                if PdhOpenQueryW(None, 0, &mut query) != 0 {
                    return None;
                }
                if PdhAddEnglishCounterW(query, w!("\\GPU Engine(*)\\Utilization Percentage"), 0, &mut counter) != 0 {
                    PdhCloseQuery(query);
                    return None;
                }
                // A rate needs two collections; the first is the baseline.
                PdhCollectQueryData(query);
            }
            Some(Gpu { query, counter })
        }

        /// Every engine instance and its utilisation since the last call.
        pub fn read(&self) -> Option<Vec<(String, f64)>> {
            // PDH_FMT_DOUBLE | PDH_FMT_NOCAP100: summing per engine, so no cap.
            let format = PDH_FMT(0x200 | 0x8000);
            // SAFETY: the buffer is sized by PDH's own first answer and read
            // only within the item count it returns.
            unsafe {
                if PdhCollectQueryData(self.query) != 0 {
                    return None;
                }
                let (mut size, mut count) = (0u32, 0u32);
                let status = PdhGetFormattedCounterArrayW(self.counter, format, &mut size, &mut count, None);
                if status != PDH_MORE_DATA || size == 0 {
                    return if count == 0 { Some(Vec::new()) } else { None };
                }
                let items_n = (size as usize).div_ceil(std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>());
                let mut buf: Vec<PDH_FMT_COUNTERVALUE_ITEM_W> = vec![Default::default(); items_n];
                if PdhGetFormattedCounterArrayW(self.counter, format, &mut size, &mut count, Some(buf.as_mut_ptr())) != 0 {
                    return None;
                }
                let mut out = Vec::with_capacity(count as usize);
                for item in buf.iter().take(count as usize) {
                    // PDH_CSTATUS_VALID_DATA (0) and PDH_CSTATUS_NEW_DATA (1).
                    if item.FmtValue.CStatus > 1 {
                        continue;
                    }
                    let name = item.szName.to_string().unwrap_or_default();
                    out.push((name, item.FmtValue.Anonymous.doubleValue));
                }
                Some(out)
            }
        }
    }
}

/// How busy the computer is now (the stats panel, once a second while open).
#[tauri::command]
pub fn system_load() -> Load {
    let started = Instant::now();
    let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
    let state = guard.get_or_insert_with(State::default);
    let mut load = Load::default();

    let now = cpu_times();
    if let (Some(before), Some(now)) = (state.cpu, now) {
        load.cpu_percent = cpu_share(before, now);
    }
    state.cpu = now;

    #[cfg(windows)]
    {
        if state.gpu.is_none() && !state.gpu_failed {
            state.gpu = win::Gpu::open();
            state.gpu_failed = state.gpu.is_none();
        }
        if let Some(items) = state.gpu.as_ref().and_then(|g| g.read()) {
            if !items.is_empty() {
                let (all, decode) = busiest_engines(&items);
                load.gpu_percent = all;
                load.decode_percent = decode;
                load.gpu_source = Some("Windows' GPU engine counters");
            }
        }
    }
    #[cfg(any(target_os = "linux", target_os = "android"))]
    {
        load.gpu_percent = linux_gpu();
        if load.gpu_percent.is_some() {
            load.gpu_source = Some("the graphics driver (gpu_busy_percent)");
        }
    }

    load.read_ms = (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;
    load
}

/// The panel closed: let go of the counter query and the CPU baseline, so a
/// closed panel holds and costs nothing.
#[tauri::command]
pub fn system_load_stop() {
    let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
    *guard = None;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_share_is_busy_time_over_total() {
        assert_eq!(cpu_share((100, 1000), (150, 1200)), Some(75.0));
        assert_eq!(cpu_share((100, 1000), (100, 1000)), None);
        // A counter that went backwards is no reading.
        assert_eq!(cpu_share((100, 1000), (50, 900)), None);
    }

    #[test]
    fn proc_stat_first_line() {
        let text = "cpu  10 0 5 80 5 0 0 0 0 0\ncpu0 1 2 3 4\n";
        assert_eq!(parse_proc_stat(text), Some((85, 100)));
        assert_eq!(parse_proc_stat("intr 1 2 3"), None);
        assert_eq!(parse_proc_stat(""), None);
    }

    #[test]
    fn engines_summed_over_processes_then_the_busiest() {
        let items = vec![
            ("pid_1_luid_0x0_0x1_phys_0_eng_0_engtype_3D".to_string(), 20.0),
            ("pid_2_luid_0x0_0x1_phys_0_eng_0_engtype_3D".to_string(), 15.0),
            ("pid_1_luid_0x0_0x1_phys_0_eng_4_engtype_VideoDecode".to_string(), 12.0),
            ("pid_3_luid_0x0_0x1_phys_0_eng_1_engtype_Copy".to_string(), f64::NAN),
        ];
        assert_eq!(busiest_engines(&items), (Some(35.0), Some(12.0)));
        assert_eq!(busiest_engines(&[]), (None, None));
    }
}
