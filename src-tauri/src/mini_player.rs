//! The floating mini-player (PLAN.md "From the fork review"): minimising
//! while a film plays turns Skrin's window into a small player that stays on
//! top, and Restore puts back the window exactly as it was — full screen,
//! maximised, or its own size and place.
//!
//! Windows only. There mpv draws inside Skrin's transparent window, so the
//! player is simply the window made small. On Linux the picture is mpv's own
//! window and the page reaches it as a photo (overlay.rs); Wayland lets an
//! app neither place a window nor keep one above the others, so the two
//! could not follow each other into a corner (docs/HISTORY.md). Android has
//! no windows.
//!
//! What it was is Windows' own record of the window (`GetWindowPlacement`):
//! its normal size and place, and whether it goes back maximised, kept even
//! while it is minimised, which is the moment this starts. Full screen is
//! Tauri's and is kept beside it. The screen's mode is never touched here, so
//! a film that switched the screen stays switched in the small window and
//! is still switched when it fills the screen again.

/// The window as it was before it became the mini-player.
#[cfg(windows)]
struct Before {
    placement: windows::Win32::UI::WindowsAndMessaging::WINDOWPLACEMENT,
    fullscreen: bool,
    /// Already on top of other windows (a self-test's window is): kept so.
    on_top: bool,
}

#[cfg(windows)]
// SAFETY: plain numbers; HWND is not part of it.
unsafe impl Send for Before {}

#[cfg(windows)]
static BEFORE: std::sync::Mutex<Option<Before>> = std::sync::Mutex::new(None);

/// The mini-player's width as a share of the screen's working area, and the
/// least it is made, in logical pixels, so the controls fit.
#[cfg(windows)]
const SHARE: f64 = 0.25;
#[cfg(windows)]
const LEAST_WIDTH: f64 = 400.0;
/// The smallest it may be dragged to, in logical pixels.
#[cfg(windows)]
const MIN_SIZE: (f64, f64) = (320.0, 180.0);
/// Clear of the screen's edges, in logical pixels.
#[cfg(windows)]
const MARGIN: f64 = 24.0;

/// The window becomes the mini-player: out of full screen, its own size, in
/// the bottom-right corner of the screen it is on, on top of other windows,
/// without taking the keyboard from what was in front. `aspect` is the
/// film's width over its height. Returns the size it was given, physical.
#[tauri::command]
pub async fn mini_player_enter(
    window: tauri::WebviewWindow,
    aspect: f64,
) -> Result<(u32, u32), String> {
    #[cfg(windows)]
    {
        win::enter(&window, aspect)
    }
    #[cfg(not(windows))]
    {
        let _ = (window, aspect);
        Err("the mini-player is not made for this system".into())
    }
}

/// The window as it was before: its size and place, maximised if it was,
/// and full screen again if it was and `fullscreen` asks for it (leaving
/// the player wants the window, not full screen). Nothing to put back is
/// not an error.
#[tauri::command]
pub async fn mini_player_leave(window: tauri::WebviewWindow, fullscreen: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        win::leave(&window, fullscreen)
    }
    #[cfg(not(windows))]
    {
        let _ = (window, fullscreen);
        Err("the mini-player is not made for this system".into())
    }
}

/// The mini-player's outer rectangle, physical: `share` of the working
/// area's width (at least `least`), the film's shape plus the frame, in the
/// bottom-right corner `margin` in from the edges. Pure, for the tests.
#[cfg(any(windows, test))]
fn corner_rect(
    work: (i32, i32, i32, i32),
    aspect: f64,
    frame: (i32, i32),
    scale: f64,
    share: f64,
    least: f64,
    margin: f64,
) -> (i32, i32, i32, i32) {
    let (l, t, r, b) = work;
    let work_w = (r - l) as f64;
    let work_h = (b - t) as f64;
    let aspect = if aspect.is_finite() && aspect > 0.5 { aspect.min(3.0) } else { 16.0 / 9.0 };
    let mut w = (work_w * share).max(least * scale).min(work_w - 2.0 * margin * scale);
    let mut h = w / aspect;
    // A tall film on a short screen: the height decides instead.
    let most_h = work_h / 2.0;
    if h > most_h {
        h = most_h;
        w = h * aspect;
    }
    let outer_w = w.round() as i32 + frame.0;
    let outer_h = h.round() as i32 + frame.1;
    let m = (margin * scale).round() as i32;
    let right = r - m;
    let bottom = b - m;
    (right - outer_w, bottom - outer_h, right, bottom)
}

#[cfg(windows)]
mod win {
    use super::*;
    use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalSize};
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClientRect, GetWindowPlacement, GetWindowRect, SetWindowPlacement, SW_SHOWMAXIMIZED,
        SW_SHOWNOACTIVATE, SW_SHOWNORMAL, WINDOWPLACEMENT, WPF_RESTORETOMAXIMIZED,
    };

    pub fn enter(window: &tauri::WebviewWindow, aspect: f64) -> Result<(u32, u32), String> {
        let e = |e: tauri::Error| e.to_string();
        let fullscreen = window.is_fullscreen().map_err(e)?;
        if fullscreen {
            window.set_fullscreen(false).map_err(e)?;
        }
        let hwnd = window.hwnd().map_err(e)?;
        let mut placement =
            WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
        unsafe { GetWindowPlacement(hwnd, &mut placement) }.map_err(|e| e.to_string())?;
        let on_top = window.is_always_on_top().map_err(e)?;
        let was = Before { placement, fullscreen, on_top };

        let monitor = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !unsafe { GetMonitorInfoW(monitor, &mut info) }.as_bool() {
            return Err("the window's screen could not be read".into());
        }
        let work = info.rcWork;
        let scale = window.scale_factor().map_err(e)?;
        // The frame round the page, as the window has it in its normal size:
        // the title bar and borders Windows adds.
        let frame = frame_of(hwnd).unwrap_or(((16.0 * scale) as i32, (39.0 * scale) as i32));
        let to = corner_rect(
            (work.left, work.top, work.right, work.bottom),
            aspect,
            frame,
            scale,
            SHARE,
            LEAST_WIDTH,
            MARGIN,
        );

        window.set_min_size(Some(LogicalSize::new(MIN_SIZE.0, MIN_SIZE.1))).map_err(e)?;
        // Straight from minimised to the small window, not by way of its old
        // size: the normal place is the corner, given in the "workspace"
        // coordinates a placement uses (the working area's corner is 0,0 on
        // the main screen), then set exactly on the screen.
        let mut small = placement;
        small.flags &= !WPF_RESTORETOMAXIMIZED;
        small.showCmd = SW_SHOWNOACTIVATE.0 as u32;
        let (dx, dy) = (info.rcWork.left - info.rcMonitor.left, info.rcWork.top - info.rcMonitor.top);
        small.rcNormalPosition = RECT { left: to.0 - dx, top: to.1 - dy, right: to.2 - dx, bottom: to.3 - dy };
        unsafe { SetWindowPlacement(hwnd, &small) }.map_err(|e| e.to_string())?;
        window.set_size(PhysicalSize::new((to.2 - to.0 - frame.0) as u32, (to.3 - to.1 - frame.1) as u32)).map_err(e)?;
        // The frame guessed while minimised may be a few pixels out: the
        // corner is kept from the size the window really has.
        let outer = window.outer_size().map_err(e)?;
        window
            .set_position(PhysicalPosition::new(to.2 - outer.width as i32, to.3 - outer.height as i32))
            .map_err(e)?;
        window.set_always_on_top(true).map_err(e)?;
        *BEFORE.lock().unwrap_or_else(|p| p.into_inner()) = Some(was);
        let size = window.outer_size().map_err(e)?;
        crate::log!(
            "mini-player: on, {}×{} (was {}{})",
            size.width,
            size.height,
            if fullscreen { "full screen, " } else { "" },
            if was_maximised(&placement) { "maximised" } else { "its own size" }
        );
        Ok((size.width, size.height))
    }

    pub fn leave(window: &tauri::WebviewWindow, fullscreen: bool) -> Result<(), String> {
        let e = |e: tauri::Error| e.to_string();
        let Some(was) = BEFORE.lock().unwrap_or_else(|p| p.into_inner()).take() else {
            return Ok(());
        };
        window.set_always_on_top(was.on_top).map_err(e)?;
        // The least size the window is made with (tauri.conf.json).
        let least = window
            .app_handle()
            .config()
            .app
            .windows
            .first()
            .and_then(|w| Some(LogicalSize::new(w.min_width?, w.min_height?)));
        window.set_min_size(least).map_err(e)?;
        let hwnd = window.hwnd().map_err(e)?;
        let mut back = was.placement;
        back.showCmd =
            if was_maximised(&back) { SW_SHOWMAXIMIZED.0 as u32 } else { SW_SHOWNORMAL.0 as u32 };
        unsafe { SetWindowPlacement(hwnd, &back) }.map_err(|e| e.to_string())?;
        if fullscreen && was.fullscreen {
            window.set_fullscreen(true).map_err(e)?;
        }
        let _ = window.set_focus();
        crate::log!(
            "mini-player: off, back to {}",
            if fullscreen && was.fullscreen {
                "full screen"
            } else if was_maximised(&was.placement) {
                "maximised"
            } else {
                "its own size"
            }
        );
        Ok(())
    }

    fn was_maximised(p: &WINDOWPLACEMENT) -> bool {
        p.showCmd == SW_SHOWMAXIMIZED.0 as u32 || (p.flags.0 & WPF_RESTORETOMAXIMIZED.0) != 0
    }

    /// The window's frame now, outer size less the page's, when the window
    /// is shown at a size (not minimised, where both read nothing useful).
    fn frame_of(hwnd: windows::Win32::Foundation::HWND) -> Option<(i32, i32)> {
        let mut outer = RECT::default();
        let mut inner = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut outer) }.ok()?;
        unsafe { GetClientRect(hwnd, &mut inner) }.ok()?;
        let fw = (outer.right - outer.left) - (inner.right - inner.left);
        let fh = (outer.bottom - outer.top) - (inner.bottom - inner.top);
        // Minimised or full screen: no frame to read.
        (inner.right > 0 && fw > 0 && fh > 0 && fw < 100 && fh < 150).then_some((fw, fh))
    }

    use std::mem::size_of;
}

#[cfg(test)]
mod tests {
    use super::corner_rect;

    const WORK: (i32, i32, i32, i32) = (0, 0, 1920, 1040);

    #[test]
    fn a_quarter_of_the_screen_in_the_bottom_right_corner() {
        let (l, t, r, b) = corner_rect(WORK, 16.0 / 9.0, (0, 0), 1.0, 0.25, 400.0, 24.0);
        assert_eq!((r, b), (1896, 1016));
        assert_eq!(r - l, 480);
        assert_eq!(b - t, 270);
    }

    #[test]
    fn the_frame_is_added_round_the_picture() {
        let (l, t, r, b) = corner_rect(WORK, 16.0 / 9.0, (14, 37), 1.0, 0.25, 400.0, 24.0);
        assert_eq!((r - l, b - t), (494, 307));
    }

    #[test]
    fn never_smaller_than_the_least_width_at_the_screen_scale() {
        let small = (0, 0, 1280, 680);
        let (l, _, r, _) = corner_rect(small, 16.0 / 9.0, (0, 0), 1.5, 0.25, 400.0, 24.0);
        assert_eq!(r - l, 600);
    }

    #[test]
    fn a_tall_film_is_held_to_half_the_screen_height() {
        let (l, t, r, b) = corner_rect(WORK, 0.75, (0, 0), 1.0, 0.25, 400.0, 24.0);
        assert_eq!(b - t, 520);
        assert_eq!(r - l, 390);
    }

    #[test]
    fn an_unknown_shape_is_taken_as_16_by_9() {
        let (_, t, _, b) = corner_rect(WORK, f64::NAN, (0, 0), 1.0, 0.25, 400.0, 24.0);
        assert_eq!(b - t, 270);
    }

    #[test]
    fn a_working_area_off_the_origin_keeps_its_corner() {
        let second = (1920, 0, 3840, 1080);
        let (_, _, r, b) = corner_rect(second, 16.0 / 9.0, (0, 0), 1.0, 0.25, 400.0, 24.0);
        assert_eq!((r, b), (3816, 1056));
    }
}
