//! The user's own language files: `languages/<code>.json` in the data folder,
//! beside the ones built into the app (src/i18n). Only read here; what is in
//! them is the page's to judge.

use std::path::Path;

/// Far more than a translation needs; a larger file is something else.
const MAX_BYTES: u64 = 1024 * 1024;
const MAX_FILES: usize = 100;

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct UserLanguage {
    /// From the file's name: `de`, `pt-BR`.
    pub code: String,
    pub text: String,
}

/// `de`, `fil`, `pt-BR`, `zh-Hant-TW`.
fn is_language_code(code: &str) -> bool {
    let mut parts = code.split('-');
    let base = parts.next().unwrap_or("");
    (2..=3).contains(&base.len())
        && base.bytes().all(|b| b.is_ascii_alphabetic())
        && parts.all(|p| (2..=8).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_alphanumeric()))
}

fn read_one(path: &Path) -> Result<String, String> {
    let found = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !found.is_file() {
        return Err("not a file".into());
    }
    if found.len() > MAX_BYTES {
        return Err("larger than 1 MB".into());
    }
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

/// The language files in `dir`, in order of their codes. One that cannot be
/// used is named in the log and left out; a folder that is not there has none.
pub fn read_dir_languages(dir: &Path) -> Vec<UserLanguage> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                crate::log!("languages: {}: {e}", dir.display());
            }
            return Vec::new();
        }
    };
    let mut files: Vec<(String, std::path::PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if path.extension()?.to_str()? != "json" {
                return None;
            }
            let code = path.file_stem()?.to_str()?.to_string();
            if !is_language_code(&code) {
                crate::log!("languages: {}: the name is not a language code", path.display());
                return None;
            }
            Some((code, path))
        })
        .collect();
    files.sort();

    let mut found = Vec::new();
    for (code, path) in files {
        if found.len() == MAX_FILES {
            crate::log!("languages: more than {MAX_FILES} files; the rest are left out");
            break;
        }
        match read_one(&path) {
            Ok(text) => found.push(UserLanguage { code, text }),
            Err(e) => crate::log!("languages: {}: {e}", path.display()),
        }
    }
    found
}

/// The user's language files, making the folder the first time so there is
/// somewhere to put one.
#[tauri::command]
pub fn user_languages(app: tauri::AppHandle) -> Result<Vec<UserLanguage>, String> {
    let dir = crate::data_dir(&app)?.join("languages");
    if let Err(e) = std::fs::create_dir_all(&dir) {
        crate::log!("languages: could not make {}: {e}", dir.display());
    }
    Ok(read_dir_languages(&dir))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    /// An empty folder of this test's own.
    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cumohled-languages-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn codes(found: &[UserLanguage]) -> Vec<&str> {
        found.iter().map(|l| l.code.as_str()).collect()
    }

    #[test]
    fn reads_language_files_in_order_of_their_codes() {
        let dir = folder("order");
        fs::write(dir.join("pt-BR.json"), "{\"_name\":\"Português\"}").unwrap();
        fs::write(dir.join("de.json"), "{\"_name\":\"Deutsch\"}").unwrap();
        let found = read_dir_languages(&dir);
        assert_eq!(codes(&found), ["de", "pt-BR"]);
        assert_eq!(found[0].text, "{\"_name\":\"Deutsch\"}");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn leaves_out_what_is_not_a_language_file() {
        let dir = folder("junk");
        fs::write(dir.join("cs.json"), "{}").unwrap();
        for name in ["notes.txt", "a b.json", "x.json", "deutsch.json", "de-.json", "de-x.json"] {
            fs::write(dir.join(name), "{}").unwrap();
        }
        fs::write(dir.join("it.json"), vec![b' '; MAX_BYTES as usize + 1]).unwrap();
        fs::write(dir.join("es.json"), [0xff, 0xfe, 0x00]).unwrap();
        fs::create_dir(dir.join("fr.json")).unwrap();
        assert_eq!(codes(&read_dir_languages(&dir)), ["cs"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn takes_a_file_of_exactly_the_largest_size() {
        let dir = folder("size");
        fs::write(dir.join("it.json"), vec![b' '; MAX_BYTES as usize]).unwrap();
        assert_eq!(codes(&read_dir_languages(&dir)), ["it"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn stops_at_the_most_files() {
        let dir = folder("many");
        for i in 0..=MAX_FILES {
            fs::write(dir.join(format!("de-{i:03}.json")), "{}").unwrap();
        }
        assert_eq!(read_dir_languages(&dir).len(), MAX_FILES);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_missing_folder_has_none() {
        let dir = folder("missing");
        assert!(read_dir_languages(&dir.join("languages")).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
