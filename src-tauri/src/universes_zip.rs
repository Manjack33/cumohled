//! Universes as ZIP files: packing for "Export", unpacking for "Import" and
//! "Reimport". One universe is `universe.json` and at most one
//! `poster.<svg|png|webp|jpg|jpeg>` at the root; several are the same in
//! folders named by their ids. What a definition may hold is the page's to
//! judge (src/universes), as in universes.rs. A name read from a ZIP is never
//! used to write anything, and whatever else is in it is not even unpacked.

use crate::ui_text::msg;
use crate::universes::{check_id, parse, Picture, EXTENSIONS, MAX_BYTES, MAX_FILES};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};

/// The most one ZIP may unpack to.
const MAX_TOTAL: u64 = 64 * 1024 * 1024;
/// The largest file read as a ZIP: whatever unpacks within the limit above
/// fits well inside it.
const MAX_ZIP: u64 = 2 * MAX_TOTAL;
/// The most ZIP files offered to choose from.
const MAX_ZIPS: usize = 50;
/// The most bytes of a given name used for a file's name, leaving room for a
/// number and the endings within the 255 a file system takes.
const MAX_NAME: usize = 200;

const DEFINITION: &str = "universe.json";

/// One universe on its way into or out of a ZIP.
#[derive(Debug, Serialize, Deserialize, PartialEq, Clone)]
pub struct Packed {
    /// The definition as it is.
    pub json: String,
    pub poster: Option<Picture>,
}

/// One ZIP to be written.
#[derive(Debug, Deserialize, Clone)]
pub struct Archive {
    /// Without `.zip`.
    pub file_name: String,
    pub universes: Vec<Packed>,
}

/// A ZIP file there is to choose.
#[derive(Debug, Serialize, PartialEq)]
pub struct ZipFile {
    pub path: String,
    /// With its ending.
    pub name: String,
    /// Seconds since 1970.
    pub modified: i64,
}

/// The id a definition gives itself.
pub fn own_id(json: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(json).ok()?;
    value.get("id")?.as_str().map(str::to_string)
}

fn too_big() -> String {
    msg("core.universeZip.tooBig", &[])
}

fn cannot_pack(error: impl std::fmt::Display) -> String {
    msg("core.universeZip.cannotPack", &[("error", &error)])
}

/// A ZIP of `universes`: one at the root, more of them each in a folder.
/// Refuses what [`unpack`] would refuse.
pub fn pack(universes: &[Packed]) -> Result<Vec<u8>, String> {
    if universes.is_empty() {
        return Err(cannot_pack("nothing to pack"));
    }
    if universes.len() > MAX_FILES {
        return Err(too_big());
    }
    let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let mut ids = BTreeSet::new();
    let mut total = 0u64;
    for universe in universes {
        let id = own_id(&universe.json).ok_or_else(|| cannot_pack("a definition without an id"))?;
        check_id(&id).map_err(cannot_pack)?;
        parse(&id, &universe.json).map_err(cannot_pack)?;
        if !ids.insert(id.clone()) {
            return Err(cannot_pack(format!("the universe {id} twice")));
        }
        let folder = if universes.len() == 1 { String::new() } else { format!("{id}/") };
        let mut files = vec![(DEFINITION.to_string(), universe.json.clone().into_bytes())];
        if let Some(poster) = &universe.poster {
            if !EXTENSIONS.contains(&poster.ext.as_str()) {
                return Err(cannot_pack("not a picture: svg, png, webp or jpg"));
            }
            let bytes = base64::engine::general_purpose::STANDARD.decode(&poster.data).map_err(cannot_pack)?;
            files.push((format!("poster.{}", poster.ext), bytes));
        }
        for (name, bytes) in files {
            total += bytes.len() as u64;
            if bytes.len() as u64 > MAX_BYTES || total > MAX_TOTAL {
                return Err(too_big());
            }
            zip.start_file(format!("{folder}{name}"), options).map_err(cannot_pack)?;
            zip.write_all(&bytes).map_err(cannot_pack)?;
        }
    }
    Ok(zip.finish().map_err(cannot_pack)?.into_inner())
}

/// Where one universe's files are in a ZIP, by their numbers there.
#[derive(Default)]
struct Found {
    definition: Option<usize>,
    /// By extension, in lower case.
    posters: BTreeMap<String, usize>,
}

/// The folder and file of an entry that is at the root or one folder down.
fn place(name: &str) -> Option<(&str, &str)> {
    match name.split_once('/') {
        None => Some(("", name)),
        Some((folder, file)) => {
            (!matches!(folder, "" | "." | "..") && !file.contains('/')).then_some((folder, file))
        }
    }
}

fn not_a_zip(error: impl std::fmt::Display) -> String {
    msg("core.universeZip.notZip", &[("error", &error)])
}

/// One entry unpacked, counted by what comes out rather than by what the
/// ZIP says its size is.
fn extract(zip: &mut zip::ZipArchive<Cursor<&[u8]>>, index: usize, total: &mut u64) -> Result<Vec<u8>, String> {
    let entry = zip.by_index(index).map_err(not_a_zip)?;
    let mut bytes = Vec::new();
    entry.take(MAX_BYTES + 1).read_to_end(&mut bytes).map_err(not_a_zip)?;
    *total += bytes.len() as u64;
    if bytes.len() as u64 > MAX_BYTES || *total > MAX_TOTAL {
        return Err(too_big());
    }
    Ok(bytes)
}

/// The universes in a ZIP, in order of their folders' names.
pub fn unpack(bytes: &[u8]) -> Result<Vec<Packed>, String> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(not_a_zip)?;
    // In order of the folders' names, the root first.
    let mut folders: BTreeMap<String, Found> = BTreeMap::new();
    for index in 0..zip.len() {
        let Some((folder, file)) = zip.name_for_index(index).and_then(place) else { continue };
        if file == DEFINITION {
            folders.entry(folder.to_string()).or_default().definition = Some(index);
        } else if let Some(ext) = file.strip_prefix("poster.").map(str::to_ascii_lowercase) {
            if EXTENSIONS.contains(&ext.as_str()) {
                folders.entry(folder.to_string()).or_default().posters.insert(ext, index);
            }
        }
    }
    folders.retain(|_, found| found.definition.is_some());
    if folders.len() > MAX_FILES {
        return Err(too_big());
    }
    let mut total = 0;
    let mut universes = Vec::new();
    for (folder, found) in folders {
        let Some(definition) = found.definition else { continue };
        let Ok(json) = String::from_utf8(extract(&mut zip, definition, &mut total)?) else {
            crate::log!("universes: zip: {folder}/{DEFINITION} is not UTF-8; left out");
            continue;
        };
        // Handed over either way: the page names the ones it cannot use.
        if let Err(e) = own_id(&json).ok_or_else(|| "no id".to_string()).and_then(|id| parse(&id, &json)) {
            crate::log!("universes: zip: {folder}/{DEFINITION}: {e}");
        }
        let poster = match found.posters.into_iter().next() {
            Some((ext, index)) => {
                let bytes = extract(&mut zip, index, &mut total)?;
                Some(Picture { ext, data: base64::engine::general_purpose::STANDARD.encode(bytes) })
            }
            None => None,
        };
        universes.push(Packed { json, poster });
    }
    if universes.is_empty() {
        return Err(msg("core.universeZip.empty", &[]));
    }
    Ok(universes)
}

/// `given` as a file's name: letters, digits, spaces and `_.()-` stay, the
/// rest become `-`, and it does not begin with a dot.
fn safe_name(given: &str) -> String {
    let mut name = String::new();
    for c in given.chars() {
        let c = if c.is_alphanumeric() || " _.()-".contains(c) { c } else { '-' };
        if name.len() + c.len_utf8() > MAX_NAME {
            break;
        }
        name.push(c);
    }
    let name = name.trim_start_matches(['.', ' ']).trim_end();
    if name.is_empty() {
        "universe".into()
    } else {
        name.into()
    }
}

/// Write one ZIP into `dir`, under its name or, where that is taken, the name
/// with `-2`, `-3`… Nothing there is overwritten, and no half-written ZIP is
/// left under either name.
pub fn write_in(dir: &Path, archive: &Archive) -> Result<PathBuf, String> {
    let bytes = pack(&archive.universes)?;
    let failed = |e: std::io::Error| msg("core.universeZip.noWrite", &[("error", &e)]);
    let name = safe_name(&archive.file_name);
    for n in 1..1000 {
        let numbered = if n == 1 { format!("{name}.zip") } else { format!("{name}-{n}.zip") };
        let path = dir.join(&numbered);
        if path.symlink_metadata().is_ok() {
            continue;
        }
        // Beside it first: a full disk leaves no half ZIP under its name.
        let part = dir.join(format!("{numbered}.part"));
        let mut file = match std::fs::File::create_new(&part) {
            Ok(file) => file,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(failed(e)),
        };
        let written = file.write_all(&bytes).and_then(|()| file.sync_all());
        drop(file);
        return match written.and_then(|()| std::fs::rename(&part, &path)) {
            Ok(()) => Ok(path),
            Err(e) => {
                let _ = std::fs::remove_file(&part);
                Err(failed(e))
            }
        };
    }
    Err(failed(std::io::ErrorKind::AlreadyExists.into()))
}

/// The ZIP files in `dir`, the newest first, no more than [`MAX_ZIPS`].
pub fn zips_in(dir: &Path) -> Vec<ZipFile> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            crate::log!("universes: {}: {e}", dir.display());
            return Vec::new();
        }
    };
    let mut found: Vec<ZipFile> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.extension()?.eq_ignore_ascii_case("zip") {
                return None;
            }
            let about = std::fs::metadata(&path).ok().filter(std::fs::Metadata::is_file)?;
            let modified = about
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_secs() as i64);
            Some(ZipFile {
                path: path.to_str()?.to_string(),
                name: path.file_name()?.to_str()?.to_string(),
                modified,
            })
        })
        .collect();
    found.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| a.name.cmp(&b.name)));
    found.truncate(MAX_ZIPS);
    found
}

/// Save each archive in the Downloads folder; answers the files' paths, in
/// the same order. It stops at the first that fails; those before it stay.
#[tauri::command]
pub async fn export_universes(app: tauri::AppHandle, archives: Vec<Archive>) -> Result<Vec<String>, String> {
    crate::jobs::off_main(move || {
        let folder = crate::report::downloads(&app)?;
        archives
            .iter()
            .map(|archive| {
                let path = write_in(&folder, archive)?;
                crate::log!("universes: exported {}", path.display());
                Ok(path.to_string_lossy().into_owned())
            })
            .collect()
    })
    .await
}

/// The universes in the ZIP file at `path`, which the user chose.
#[tauri::command]
pub async fn read_universe_zip(path: String) -> Result<Vec<Packed>, String> {
    crate::jobs::off_main(move || {
        let failed = |e: &dyn std::fmt::Display| msg("core.universeZip.noRead", &[("error", e)]);
        let about = std::fs::metadata(&path).map_err(|e| failed(&e))?;
        if !about.is_file() {
            return Err(failed(&"not a file"));
        }
        if about.len() > MAX_ZIP {
            return Err(too_big());
        }
        unpack(&std::fs::read(&path).map_err(|e| failed(&e))?)
    })
    .await
}

/// The ZIP files in the Downloads folder, to choose from with a remote.
#[tauri::command]
pub async fn downloads_zips(app: tauri::AppHandle) -> Result<Vec<ZipFile>, String> {
    crate::jobs::off_main(move || Ok(zips_in(&crate::report::downloads(&app)?))).await
}

/// Where exports are saved: Downloads, or the data folder where there is none.
#[tauri::command]
pub fn downloads_folder(app: tauri::AppHandle) -> Result<String, String> {
    Ok(crate::report::downloads(&app)?.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{Duration, SystemTime};

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cumohled-zip-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn packed(id: &str, poster: Option<(&str, &str)>) -> Packed {
        let json = match poster {
            Some((ext, _)) => format!(r#"{{"id":"{id}","poster":"{id}.{ext}"}}"#),
            None => format!(r#"{{"id":"{id}"}}"#),
        };
        Packed { json, poster: poster.map(|(ext, data)| Picture { ext: ext.into(), data: data.into() }) }
    }

    /// A zip of `entries`, made here so that it may hold anything.
    fn zip_of(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, data) in entries {
            zip.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    fn entry_names(bytes: &[u8]) -> Vec<String> {
        let zip = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        let mut names: Vec<String> = zip.file_names().map(str::to_string).collect();
        names.sort();
        names
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        names.sort();
        names
    }

    #[test]
    fn round_trip_one() {
        let one = packed("a", Some(("png", "YWJj")));
        let bytes = pack(std::slice::from_ref(&one)).unwrap();
        assert_eq!(entry_names(&bytes), ["poster.png", "universe.json"]);
        assert_eq!(unpack(&bytes).unwrap(), [one]);
    }

    #[test]
    fn round_trip_many() {
        let both = [packed("a", None), packed("b", Some(("svg", "ZGVm")))];
        let bytes = pack(&both).unwrap();
        assert_eq!(entry_names(&bytes), ["a/universe.json", "b/poster.svg", "b/universe.json"]);
        assert_eq!(unpack(&bytes).unwrap(), both);
    }

    #[test]
    fn refuses_to_pack_what_would_not_unpack() {
        assert!(pack(&[]).is_err());
        assert!(pack(&[packed("a/b", None)]).is_err());
        assert!(pack(&[packed("a", None), packed("a", None)]).is_err());
        assert!(pack(&[packed("a", Some(("exe", "YWJj")))]).is_err());
        assert!(pack(&[packed("a", Some(("png", "not base64!")))]).is_err());
        let many: Vec<Packed> = (0..=MAX_FILES).map(|n| packed(&format!("u{n}"), None)).collect();
        assert!(pack(&many).is_err());
        let picture = base64::engine::general_purpose::STANDARD.encode(vec![0u8; MAX_BYTES as usize]);
        let heavy: Vec<Packed> = (0..33).map(|n| packed(&format!("u{n}"), Some(("png", &picture)))).collect();
        assert!(pack(&heavy).is_err());
    }

    #[test]
    fn ignores_strangers() {
        let strangers: [(&str, &[u8]); 5] = [
            ("../x.json", b"{}"),
            ("a/b/universe.json", br#"{"id":"b"}"#),
            ("readme.txt", b"hello"),
            ("poster.exe", b"MZ"),
            ("../universe.json", br#"{"id":"up"}"#),
        ];
        assert!(unpack(&zip_of(&strangers)).is_err());
        let mut entries = strangers.to_vec();
        entries.push(("universe.json", br#"{"id":"a"}"#));
        assert_eq!(unpack(&zip_of(&entries)).unwrap(), [packed("a", None)]);
    }

    #[test]
    fn a_broken_definition_is_handed_over_and_what_is_not_text_is_not() {
        let bytes = zip_of(&[
            ("c/universe.json", br#"{"id":"c"}"#),
            ("a/universe.json", b"{"),
            ("b/universe.json", &[0xff, 0xfe]),
            ("d/poster.png", b"abc"),
        ]);
        let found = unpack(&bytes).unwrap();
        assert_eq!(found.iter().map(|u| u.json.as_str()).collect::<Vec<_>>(), ["{", r#"{"id":"c"}"#]);
        assert!(found.iter().all(|u| u.poster.is_none()));
    }

    #[test]
    fn refuses_too_big() {
        let full = vec![b' '; MAX_BYTES as usize];
        let over = vec![b' '; MAX_BYTES as usize + 1];
        assert!(unpack(&zip_of(&[("universe.json", &full)])).is_ok());
        assert!(unpack(&zip_of(&[("universe.json", &over)])).is_err());
        assert!(unpack(&zip_of(&[("universe.json", b"{}"), ("poster.png", &over)])).is_err());
        // Each within its own limit, together past the whole one.
        let folders: Vec<String> = (0..33).map(|n| format!("u{n}/universe.json")).collect();
        let entries: Vec<(&str, &[u8])> = folders.iter().map(|name| (name.as_str(), full.as_slice())).collect();
        assert!(unpack(&zip_of(&entries)).is_err());
        assert!(unpack(&zip_of(&entries[..32])).is_ok());
        let folders: Vec<String> = (0..=MAX_FILES).map(|n| format!("u{n}/universe.json")).collect();
        let entries: Vec<(&str, &[u8])> = folders.iter().map(|name| (name.as_str(), b"{}".as_slice())).collect();
        assert!(unpack(&zip_of(&entries)).is_err());
        assert!(unpack(&zip_of(&entries[..MAX_FILES])).is_ok());
    }

    #[test]
    fn measures_what_comes_out_not_what_the_header_says() {
        let over = vec![b' '; MAX_BYTES as usize + 1];
        let mut bytes = zip_of(&[("universe.json", &over)]);
        // The unpacked size, in the file's own header and in the directory.
        let real = (over.len() as u32).to_le_bytes();
        let places: Vec<usize> = (0..bytes.len() - 3).filter(|&at| bytes[at..at + 4] == real).collect();
        assert_eq!(places.len(), 2);
        for at in places {
            bytes[at..at + 4].copy_from_slice(&10u32.to_le_bytes());
        }
        assert!(unpack(&bytes).is_err());
    }

    #[test]
    fn not_a_zip() {
        assert!(unpack(b"abc").is_err());
        assert!(unpack(b"").is_err());
    }

    #[test]
    fn never_overwrites() {
        let dir = folder("overwrite");
        let archive = |id: &str| Archive { file_name: "x".into(), universes: vec![packed(id, None)] };
        let first = write_in(&dir, &archive("a")).unwrap();
        let kept = fs::read(&first).unwrap();
        let second = write_in(&dir, &archive("b")).unwrap();
        assert_eq!((first, second), (dir.join("x.zip"), dir.join("x-2.zip")));
        assert_eq!(fs::read(dir.join("x.zip")).unwrap(), kept);
        assert_eq!(names(&dir), ["x-2.zip", "x.zip"]);
        // Nor a half-written file somebody left there.
        fs::write(dir.join("x-3.zip.part"), b"theirs").unwrap();
        assert_eq!(write_in(&dir, &archive("c")).unwrap(), dir.join("x-4.zip"));
        assert_eq!(fs::read(dir.join("x-3.zip.part")).unwrap(), b"theirs");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_name_cannot_lead_out_of_the_folder() {
        let dir = folder("names");
        for (given, written) in [
            ("../Šílený svět: 2 (a_b.c)", "-Šílený svět- 2 (a_b.c).zip"),
            ("a/b\\c\0d", "a-b-c-d.zip"),
            ("..", "universe.zip"),
        ] {
            let archive = Archive { file_name: given.into(), universes: vec![packed("a", None)] };
            assert_eq!(write_in(&dir, &archive).unwrap(), dir.join(written), "{given}");
        }
        let long = Archive { file_name: "ž".repeat(300), universes: vec![packed("a", None)] };
        assert!(write_in(&dir, &long).is_ok());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_failed_pack_writes_nothing() {
        let dir = folder("failed");
        assert!(write_in(&dir, &Archive { file_name: "x".into(), universes: vec![] }).is_err());
        assert!(names(&dir).is_empty());
        assert!(write_in(&dir.join("gone"), &Archive { file_name: "x".into(), universes: vec![packed("a", None)] }).is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn lists_zips_newest_first() {
        let dir = folder("list");
        let start = SystemTime::UNIX_EPOCH + Duration::from_secs(1_000_000);
        for n in 0..52u64 {
            let name = if n == 51 { "z51.ZIP".to_string() } else { format!("z{n:02}.zip") };
            let file = fs::File::create(dir.join(name)).unwrap();
            file.set_modified(start + Duration::from_secs(n)).unwrap();
        }
        fs::write(dir.join("notes.txt"), "x").unwrap();
        fs::write(dir.join("half.zip.part"), "x").unwrap();
        fs::create_dir(dir.join("folder.zip")).unwrap();
        let found = zips_in(&dir);
        assert_eq!(found.len(), 50);
        assert_eq!(found[0].name, "z51.ZIP");
        assert_eq!(found[0].modified, 1_000_051);
        assert_eq!(found[0].path, dir.join("z51.ZIP").to_string_lossy());
        assert_eq!(found[1].name, "z50.zip");
        assert_eq!(found[49].name, "z02.zip");
        assert!(zips_in(&dir.join("gone")).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
