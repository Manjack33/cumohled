//! The user's universes: `universes/<id>.json` in the data folder, each beside
//! its own poster `<id>.<svg|png|webp|jpg|jpeg>`, if it has one. A file with
//! the id of a universe built into the app replaces it. What a definition may
//! hold is the page's to judge (src/universes); here only what keeps reading
//! and writing inside the folder is checked.

use base64::Engine;
use std::io::Write;
use std::path::{Path, PathBuf};

/// Far more than a definition or a poster needs.
pub(crate) const MAX_BYTES: u64 = 2 * 1024 * 1024;
pub(crate) const MAX_FILES: usize = 200;
pub(crate) const EXTENSIONS: [&str; 5] = ["svg", "png", "webp", "jpg", "jpeg"];

#[derive(serde::Serialize, serde::Deserialize, Debug, PartialEq, Clone)]
pub struct Picture {
    /// Lower case: `svg`, `png`, `webp`, `jpg`, `jpeg`.
    pub ext: String,
    /// The file, base64.
    pub data: String,
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct StoredUniverse {
    /// From the file's name, and the same as the definition's own.
    pub id: String,
    /// The file as it is.
    pub json: String,
    /// The picture the definition's `poster` names, when it is there.
    pub poster: Option<Picture>,
}

/// A universe id: letters, digits, `-` and `_`.
pub(crate) fn check_id(id: &str) -> Result<(), String> {
    let fits = !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if fits {
        Ok(())
    } else {
        Err(format!("not a universe id: {id}"))
    }
}

/// The definition as JSON, which has to be an object carrying this very id.
pub(crate) fn parse(id: &str, json: &str) -> Result<serde_json::Value, String> {
    if json.len() as u64 > MAX_BYTES {
        return Err("larger than 2 MB".into());
    }
    let value: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    if value.get("id").and_then(|v| v.as_str()) != Some(id) {
        return Err(format!("not a definition of the universe {id}"));
    }
    Ok(value)
}

fn read_limited(path: &Path) -> Result<Vec<u8>, String> {
    let found = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !found.is_file() {
        return Err("not a file".into());
    }
    if found.len() > MAX_BYTES {
        return Err("larger than 2 MB".into());
    }
    std::fs::read(path).map_err(|e| e.to_string())
}

/// The picture in the file at `path`, if it is of a kind and size a poster may be.
pub fn picture_at(path: &Path) -> Result<Picture, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|e| EXTENSIONS.contains(&e.as_str()))
        .ok_or("not a picture: svg, png, webp or jpg")?;
    let bytes = read_limited(path)?;
    Ok(Picture { ext, data: base64::engine::general_purpose::STANDARD.encode(bytes) })
}

/// The picture a definition names: only `<its id>.<ext>` is ever read, so a
/// name cannot lead out of the folder.
fn poster_of(dir: &Path, id: &str, definition: &serde_json::Value) -> Option<Picture> {
    let name = definition.get("poster")?.as_str()?;
    if !EXTENSIONS.iter().any(|ext| name == format!("{id}.{ext}")) {
        crate::log!("universes: {id}: the poster is not named after the universe");
        return None;
    }
    picture_at(&dir.join(name)).map_err(|e| crate::log!("universes: {name}: {e}")).ok()
}

fn read_universe(dir: &Path, id: String, path: &Path) -> Result<StoredUniverse, String> {
    let json = String::from_utf8(read_limited(path)?).map_err(|e| e.to_string())?;
    let definition = parse(&id, &json)?;
    let poster = poster_of(dir, &id, &definition);
    Ok(StoredUniverse { id, json, poster })
}

/// The universes in `dir`, in order of their ids. A file that cannot be used
/// is named in the log and left out; a folder that is not there has none.
pub fn list_dir(dir: &Path) -> Vec<StoredUniverse> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                crate::log!("universes: {}: {e}", dir.display());
            }
            return Vec::new();
        }
    };
    let mut files: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if path.extension()?.to_str()? != "json" {
                return None;
            }
            let id = path.file_stem()?.to_str()?.to_string();
            if let Err(e) = check_id(&id) {
                crate::log!("universes: {}: {e}", path.display());
                return None;
            }
            Some((id, path))
        })
        .collect();
    files.sort();

    let mut found = Vec::new();
    for (id, path) in files {
        if found.len() == MAX_FILES {
            crate::log!("universes: more than {MAX_FILES} files; the rest are left out");
            break;
        }
        match read_universe(dir, id, &path) {
            Ok(universe) => found.push(universe),
            Err(e) => crate::log!("universes: {}: {e}", path.display()),
        }
    }
    found
}

fn write_new(path: &Path, bytes: &[u8]) -> Result<(), String> {
    std::fs::File::create(path)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            file.sync_all()
        })
        .map_err(|e| format!("{}: {e}", path.display()))
}

fn copy(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::copy(from, to).map(drop).map_err(|e| format!("{}: {e}", to.display()))
}

fn rename(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::rename(from, to).map_err(|e| format!("{}: {e}", to.display()))
}

/// A poster on its way in: written beside its place, the one it replaces kept
/// until the definition is written too.
struct NewPoster {
    target: PathBuf,
    temp: PathBuf,
    old: PathBuf,
    bytes: Vec<u8>,
}

/// Write a universe's definition and, when one is given, its new poster. On
/// failure what was saved before stays as it was; the definition it replaces
/// is kept as `<id>.json.bak`.
pub fn save_in(dir: &Path, id: &str, json: &str, poster: Option<&Picture>) -> Result<(), String> {
    check_id(id)?;
    let definition = parse(id, json)?;
    let poster = match poster {
        None => None,
        Some(picture) => {
            if !EXTENSIONS.contains(&picture.ext.as_str()) {
                return Err("not a picture: svg, png, webp or jpg".into());
            }
            let name = format!("{id}.{}", picture.ext);
            if definition.get("poster").and_then(|v| v.as_str()) != Some(name.as_str()) {
                return Err(format!("the definition's poster is not {name}"));
            }
            let bytes = base64::engine::general_purpose::STANDARD.decode(&picture.data).map_err(|e| e.to_string())?;
            if bytes.len() as u64 > MAX_BYTES {
                return Err("larger than 2 MB".into());
            }
            Some(NewPoster {
                target: dir.join(&name),
                temp: dir.join(format!("{name}.tmp")),
                old: dir.join(format!("{name}.old")),
                bytes,
            })
        }
    };
    std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let target = dir.join(format!("{id}.json"));
    let temp = dir.join(format!("{id}.json.tmp"));
    let written = put_in_place(dir, id, json.as_bytes(), &target, &temp, poster.as_ref());
    // Left over only when something failed.
    let _ = std::fs::remove_file(&temp);
    if let Some(poster) = &poster {
        let _ = std::fs::remove_file(&poster.temp);
        let _ = std::fs::remove_file(&poster.old);
    }
    written?;
    if let Some(poster) = &poster {
        for ext in EXTENSIONS {
            let other = dir.join(format!("{id}.{ext}"));
            if other != poster.target && other.is_file() {
                if let Err(e) = std::fs::remove_file(&other) {
                    crate::log!("universes: could not remove {}: {e}", other.display());
                }
            }
        }
    }
    Ok(())
}

fn put_in_place(
    dir: &Path,
    id: &str,
    json: &[u8],
    target: &Path,
    temp: &Path,
    poster: Option<&NewPoster>,
) -> Result<(), String> {
    write_new(temp, json)?;
    if let Some(poster) = poster {
        write_new(&poster.temp, &poster.bytes)?;
    }
    if target.is_file() {
        copy(target, &dir.join(format!("{id}.json.bak")))?;
    }
    let Some(poster) = poster else {
        return rename(temp, target);
    };
    let replaces = poster.target.is_file();
    if replaces {
        copy(&poster.target, &poster.old)?;
    }
    rename(&poster.temp, &poster.target)?;
    rename(temp, target).inspect_err(|_| {
        let undone = if replaces {
            std::fs::rename(&poster.old, &poster.target)
        } else {
            std::fs::remove_file(&poster.target)
        };
        if let Err(e) = undone {
            crate::log!("universes: could not put {} back: {e}", poster.target.display());
        }
    })
}

/// Take a universe's file out of use. It stays as `<id>.json.bak`, so nothing
/// is lost for good.
pub fn delete_in(dir: &Path, id: &str) -> Result<(), String> {
    check_id(id)?;
    rename(&dir.join(format!("{id}.json")), &dir.join(format!("{id}.json.bak")))
}

pub(crate) fn folder_of(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(crate::data_dir(app)?.join("universes"))
}

#[tauri::command]
pub fn list_universes(app: tauri::AppHandle) -> Result<Vec<StoredUniverse>, String> {
    Ok(list_dir(&folder_of(&app)?))
}

#[tauri::command]
pub fn save_universe(app: tauri::AppHandle, id: String, json: String, poster: Option<Picture>) -> Result<(), String> {
    save_in(&folder_of(&app)?, &id, &json, poster.as_ref())
}

#[tauri::command]
pub fn delete_universe(app: tauri::AppHandle, id: String) -> Result<(), String> {
    delete_in(&folder_of(&app)?, &id)
}

/// A picture the user chose for a poster.
#[tauri::command]
pub fn read_picture(path: String) -> Result<Picture, String> {
    picture_at(Path::new(&path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cumohled-universes-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn json(id: &str, name: &str) -> String {
        format!(r#"{{"id":"{id}","name":"{name}"}}"#)
    }

    fn with_poster(id: &str, poster: &str) -> String {
        format!(r#"{{"id":"{id}","poster":"{poster}"}}"#)
    }

    fn picture(ext: &str, data: &str) -> Picture {
        Picture { ext: ext.into(), data: data.into() }
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        names.sort();
        names
    }

    #[test]
    fn saves_and_lists() {
        let dir = folder("save");
        let inner = dir.join("universes");
        assert!(list_dir(&inner).is_empty());
        save_in(&inner, "b", &json("b", "B"), None).unwrap();
        save_in(&inner, "a", &with_poster("a", "a.png"), Some(&picture("png", "YWJj"))).unwrap();
        let found = list_dir(&inner);
        assert_eq!(found.iter().map(|u| u.id.as_str()).collect::<Vec<_>>(), ["a", "b"]);
        assert_eq!(found[0].json, with_poster("a", "a.png"));
        assert_eq!(found[0].poster, Some(picture("png", "YWJj")));
        assert_eq!(found[1].poster, None);
        assert_eq!(names(&inner), ["a.json", "a.png", "b.json"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keeps_previous_as_bak() {
        let dir = folder("bak");
        save_in(&dir, "a", &json("a", "One"), None).unwrap();
        save_in(&dir, "a", &json("a", "Two"), None).unwrap();
        assert_eq!(fs::read_to_string(dir.join("a.json")).unwrap(), json("a", "Two"));
        assert_eq!(fs::read_to_string(dir.join("a.json.bak")).unwrap(), json("a", "One"));
        assert_eq!(names(&dir), ["a.json", "a.json.bak"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_new_poster_replaces_the_old_ones() {
        let dir = folder("poster");
        save_in(&dir, "a", &with_poster("a", "a.png"), Some(&picture("png", "YWJj"))).unwrap();
        fs::write(dir.join("b.png"), b"another universe's").unwrap();
        save_in(&dir, "a", &with_poster("a", "a.svg"), Some(&picture("svg", "ZGVm"))).unwrap();
        assert_eq!(names(&dir), ["a.json", "a.json.bak", "a.svg", "b.png"]);
        // Saved again without a picture: the one named stays.
        save_in(&dir, "a", &with_poster("a", "a.svg"), None).unwrap();
        assert_eq!(list_dir(&dir)[0].poster, Some(picture("svg", "ZGVm")));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_bad_id_and_mismatched_id() {
        let dir = folder("ids");
        let long = "a".repeat(65);
        for id in ["", "../x", "a/b", "a b", "a.b", long.as_str()] {
            assert!(save_in(&dir, id, &json(id, "X"), None).is_err(), "{id}");
            assert!(delete_in(&dir, id).is_err(), "{id}");
        }
        for text in [json("b", "X").as_str(), "[]", "{}", "not json", r#"{"id":1}"#] {
            assert!(save_in(&dir, "a", text, None).is_err(), "{text}");
        }
        let large = json("a", &"x".repeat(MAX_BYTES as usize));
        assert!(save_in(&dir, "a", &large, None).is_err());
        assert!(names(&dir).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_a_poster_that_does_not_fit() {
        let dir = folder("badposter");
        let big = base64::engine::general_purpose::STANDARD.encode(vec![0u8; MAX_BYTES as usize + 1]);
        for (text, poster) in [
            (with_poster("a", "b.png"), picture("png", "YWJj")),
            (json("a", "A"), picture("png", "YWJj")),
            (with_poster("a", "a.gif"), picture("gif", "YWJj")),
            (with_poster("a", "a.PNG"), picture("PNG", "YWJj")),
            (with_poster("a", "a.png"), picture("png", "not base64!")),
            (with_poster("a", "a.png"), picture("png", &big)),
        ] {
            assert!(save_in(&dir, "a", &text, Some(&poster)).is_err(), "{text} {}", poster.ext);
        }
        assert!(names(&dir).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn skips_broken_file() {
        let dir = folder("broken");
        fs::write(dir.join("ok.json"), json("ok", "Ok")).unwrap();
        fs::write(dir.join("broken.json"), "{").unwrap();
        fs::write(dir.join("other.json"), json("ok", "Not other")).unwrap();
        fs::write(dir.join("list.json"), "[1]").unwrap();
        fs::write(dir.join("a b.json"), json("a b", "X")).unwrap();
        fs::write(dir.join("notes.txt"), "x").unwrap();
        fs::write(dir.join("latin.json"), [0xff, 0xfe]).unwrap();
        fs::write(dir.join("big.json"), json("big", &"x".repeat(MAX_BYTES as usize))).unwrap();
        fs::create_dir(dir.join("dir.json")).unwrap();
        assert_eq!(list_dir(&dir).iter().map(|u| u.id.as_str()).collect::<Vec<_>>(), ["ok"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn ignores_poster_outside_folder() {
        let dir = folder("outside");
        let inner = dir.join("universes");
        fs::create_dir_all(&inner).unwrap();
        fs::write(dir.join("x.png"), b"abc").unwrap();
        fs::write(inner.join("b.png"), b"abc").unwrap();
        fs::write(inner.join("c.gif"), b"abc").unwrap();
        fs::write(inner.join("d.png"), vec![0u8; MAX_BYTES as usize + 1]).unwrap();
        for (id, poster) in [("a", "../x.png"), ("c", "c.gif"), ("d", "d.png"), ("e", "e.png"), ("f", "b.png")] {
            fs::write(inner.join(format!("{id}.json")), with_poster(id, poster)).unwrap();
        }
        let found = list_dir(&inner);
        assert_eq!(found.len(), 5);
        assert!(found.iter().all(|u| u.poster.is_none()));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn delete_leaves_bak_and_unlists() {
        let dir = folder("delete");
        save_in(&dir, "a", &json("a", "One"), None).unwrap();
        save_in(&dir, "a", &json("a", "Two"), None).unwrap();
        delete_in(&dir, "a").unwrap();
        assert!(list_dir(&dir).is_empty());
        assert_eq!(names(&dir), ["a.json.bak"]);
        assert_eq!(fs::read_to_string(dir.join("a.json.bak")).unwrap(), json("a", "Two"));
        assert!(delete_in(&dir, "a").is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn read_picture_refuses_large_and_other_types() {
        let dir = folder("picture");
        fs::write(dir.join("a.JPG"), b"abc").unwrap();
        fs::write(dir.join("a.gif"), b"abc").unwrap();
        fs::write(dir.join("noext"), b"abc").unwrap();
        fs::write(dir.join("big.png"), vec![0u8; MAX_BYTES as usize + 1]).unwrap();
        fs::create_dir(dir.join("dir.png")).unwrap();
        assert_eq!(picture_at(&dir.join("a.JPG")).unwrap(), picture("jpg", "YWJj"));
        for name in ["a.gif", "noext", "big.png", "dir.png", "missing.png"] {
            assert!(picture_at(&dir.join(name)).is_err(), "{name}");
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn failed_write_leaves_old_file() {
        let dir = folder("fail");
        save_in(&dir, "a", &with_poster("a", "a.png"), Some(&picture("png", "YWJj"))).unwrap();
        fs::create_dir(dir.join("a.json.tmp")).unwrap();
        assert!(save_in(&dir, "a", &with_poster("a", "a.png"), Some(&picture("png", "ZGVm"))).is_err());
        assert_eq!(fs::read_to_string(dir.join("a.json")).unwrap(), with_poster("a", "a.png"));
        assert_eq!(fs::read(dir.join("a.png")).unwrap(), b"abc");
        assert_eq!(names(&dir), ["a.json", "a.json.tmp", "a.png"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_failed_rename_puts_the_old_poster_back() {
        let dir = folder("rename");
        // A folder where the definition belongs: the last step fails.
        fs::create_dir_all(dir.join("a.json").join("full")).unwrap();
        fs::write(dir.join("a.png"), b"abc").unwrap();
        assert!(save_in(&dir, "a", &with_poster("a", "a.png"), Some(&picture("png", "ZGVm"))).is_err());
        assert_eq!(fs::read(dir.join("a.png")).unwrap(), b"abc");
        assert_eq!(names(&dir), ["a.json", "a.png"]);
        fs::remove_dir_all(dir).unwrap();
    }
}
