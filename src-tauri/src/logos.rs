//! The user's own universe logos: `logos/<universe id>.<svg|png|webp|jpg|jpeg>`
//! in the data folder, beside the ones built into the app from the project's
//! `logos/` folder (src/universes/logos.ts). Only read here; the page decides
//! which one a universe gets. Logos are trademarks and are not shipped.

use base64::Engine;
use std::path::Path;

/// A logo is a small picture; a larger file is something else.
const MAX_BYTES: u64 = 2 * 1024 * 1024;
const MAX_FILES: usize = 100;
const EXTENSIONS: [&str; 5] = ["svg", "png", "webp", "jpg", "jpeg"];

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct UserLogo {
    /// From the file's name: `marvel`, `my-universe`.
    pub id: String,
    /// Lower case: `svg`, `png`, `webp`, `jpg`, `jpeg`.
    pub ext: String,
    /// The file, base64.
    pub data: String,
}

/// A universe id: letters, digits, `-` and `_`.
fn is_universe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn read_one(path: &Path) -> Result<Vec<u8>, String> {
    let found = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !found.is_file() {
        return Err("not a file".into());
    }
    if found.len() > MAX_BYTES {
        return Err("larger than 2 MB".into());
    }
    std::fs::read(path).map_err(|e| e.to_string())
}

/// The logo files in `dir`, in order of their names. One that cannot be used
/// is named in the log and left out; a folder that is not there has none.
pub fn read_dir_logos(dir: &Path) -> Vec<UserLogo> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                crate::log!("logos: {}: {e}", dir.display());
            }
            return Vec::new();
        }
    };
    let mut files: Vec<(String, String, std::path::PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let ext = path.extension()?.to_str()?.to_ascii_lowercase();
            if !EXTENSIONS.contains(&ext.as_str()) {
                return None;
            }
            let id = path.file_stem()?.to_str()?.to_string();
            if !is_universe_id(&id) {
                crate::log!("logos: {}: the name is not a universe id", path.display());
                return None;
            }
            Some((id, ext, path))
        })
        .collect();
    files.sort();

    let mut found = Vec::new();
    for (id, ext, path) in files {
        if found.len() == MAX_FILES {
            crate::log!("logos: more than {MAX_FILES} files; the rest are left out");
            break;
        }
        match read_one(&path) {
            Ok(bytes) => found.push(UserLogo {
                id,
                ext,
                data: base64::engine::general_purpose::STANDARD.encode(bytes),
            }),
            Err(e) => crate::log!("logos: {}: {e}", path.display()),
        }
    }
    found
}

/// The user's logos, making the folder the first time so there is somewhere
/// to put one.
#[tauri::command]
pub fn user_logos(app: tauri::AppHandle) -> Result<Vec<UserLogo>, String> {
    let dir = crate::data_dir(&app)?.join("logos");
    if let Err(e) = std::fs::create_dir_all(&dir) {
        crate::log!("logos: could not make {}: {e}", dir.display());
    }
    Ok(read_dir_logos(&dir))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn folder(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("cumohled-logos-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn reads_logos_in_order_and_encodes_them() {
        let dir = folder("order");
        fs::write(dir.join("starwars.PNG"), b"abc").unwrap();
        fs::write(dir.join("marvel.svg"), b"<svg/>").unwrap();
        let found = read_dir_logos(&dir);
        assert_eq!(found.iter().map(|l| (l.id.as_str(), l.ext.as_str())).collect::<Vec<_>>(), [("marvel", "svg"), ("starwars", "png")]);
        assert_eq!(found[1].data, "YWJj");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn leaves_out_what_is_not_a_logo() {
        let dir = folder("junk");
        fs::write(dir.join("ok.svg"), b"<svg/>").unwrap();
        for name in ["notes.txt", "a b.svg", "x.gif", ".svg"] {
            fs::write(dir.join(name), b"x").unwrap();
        }
        fs::write(dir.join("big.png"), vec![0u8; MAX_BYTES as usize + 1]).unwrap();
        fs::create_dir(dir.join("dir.svg")).unwrap();
        let found = read_dir_logos(&dir);
        assert_eq!(found.iter().map(|l| l.id.as_str()).collect::<Vec<_>>(), ["ok"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_missing_folder_has_none() {
        assert!(read_dir_logos(Path::new("/nonexistent/cumohled-logos")).is_empty());
    }
}
