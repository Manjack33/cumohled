//! A web address as a QR code, for a device that cannot open web pages itself:
//! scanned with a phone instead (`ui/links.ts`).

#[tauri::command]
pub fn link_qr(url: String) -> Option<String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::new(url.as_bytes()).ok()?;
    Some(
        code.render::<svg::Color>()
            .quiet_zone(true)
            .dark_color(svg::Color("#000000"))
            .light_color(svg::Color("#ffffff"))
            .build(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_web_address_becomes_an_svg_qr_code() {
        let svg = link_qr("https://www.themoviedb.org/settings/api".into()).unwrap();
        assert!(svg.starts_with("<?xml"));
    }
}
