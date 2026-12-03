//! The system's file manager, opened in a library file's folder with the file
//! selected (a file's path in Settings, FilePath.tsx).
//!
//! Only a path the library holds is shown: the page cannot have any other
//! place on the disk opened. Nothing goes through a shell.

use crate::library::Db;
use crate::util::to_string_err;
use rusqlite::Connection;
use serde::Serialize;
use std::path::{Path, PathBuf};

/// What came of it; the page puts it into words.
#[derive(Debug, Serialize, PartialEq, Eq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Shown {
    /// The file manager has the file.
    File,
    /// The file is not there; the folder it was in has been opened.
    Folder,
    /// Neither can be reached: a drive or share that is away, or both deleted.
    Gone,
    /// Not a file of the library.
    Unknown,
}

/// What there is to show of a file.
#[derive(Debug, PartialEq, Eq)]
enum Target {
    File(PathBuf),
    Folder(PathBuf),
    Gone,
}

fn in_library(conn: &Connection, path: &str) -> rusqlite::Result<bool> {
    conn.query_row("SELECT EXISTS (SELECT 1 FROM media_files WHERE path = ?1)", [path], |r| r.get(0))
}

fn target(path: &Path) -> Target {
    if path.exists() {
        return Target::File(path.to_path_buf());
    }
    match path.parent().filter(|dir| dir.is_dir()) {
        Some(dir) => Target::Folder(dir.to_path_buf()),
        None => Target::Gone,
    }
}

/// Select the file in the file manager; failing that, open its folder.
fn show(app: &tauri::AppHandle, what: Target) -> Result<Shown, String> {
    use tauri_plugin_opener::OpenerExt;
    let open = |dir: &Path| {
        app.opener()
            .open_path(dir.to_string_lossy(), None::<&str>)
            .map_err(to_string_err)
    };
    // A self-test runs beside someone using the PC: no file manager over
    // their work.
    let quiet = crate::selftest::plan_path().is_some();
    match what {
        Target::File(path) => {
            if quiet {
                crate::log!("reveal: would show a file");
            } else if let Err(e) = app.opener().reveal_item_in_dir(&path) {
                crate::log!("reveal: could not select the file ({e}); opening its folder");
                open(path.parent().ok_or_else(|| e.to_string())?)?;
            }
            Ok(Shown::File)
        }
        Target::Folder(dir) => {
            if !quiet {
                open(&dir)?;
            }
            Ok(Shown::Folder)
        }
        Target::Gone => Ok(Shown::Gone),
    }
}

/// Off the main thread: the file may be on a drive that takes seconds to answer.
#[tauri::command]
pub async fn show_in_folder(
    app: tauri::AppHandle,
    db: tauri::State<'_, Db>,
    path: String,
) -> Result<Shown, String> {
    let known = {
        let conn = db.0.lock().map_err(to_string_err)?;
        in_library(&conn, &path).map_err(to_string_err)?
    };
    if !known {
        return Ok(Shown::Unknown);
    }
    // A share the app opens itself is no folder to the system.
    if crate::netshare::is_share_path(&path) {
        return Ok(Shown::Gone);
    }
    crate::jobs::off_main(move || show(&app, target(Path::new(&path)))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_path_the_library_holds_is_known() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE media_files (path TEXT);
             INSERT INTO media_files VALUES ('/films/A.mkv');",
        )
        .unwrap();
        assert!(in_library(&conn, "/films/A.mkv").unwrap());
        assert!(!in_library(&conn, "/films").unwrap());
        assert!(!in_library(&conn, "/etc/passwd").unwrap());
        assert!(!in_library(&conn, "/films/a.mkv' OR 1=1 --").unwrap());
    }

    #[test]
    fn the_file_else_its_folder_else_nothing() {
        let dir = std::env::temp_dir().join(format!("reveal-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("A film; $(x).mkv");
        std::fs::write(&file, b"x").unwrap();
        assert_eq!(target(&file), Target::File(file.clone()));
        assert_eq!(target(&dir.join("Gone.mkv")), Target::Folder(dir.clone()));
        assert_eq!(target(&dir.join("gone").join("Gone.mkv")), Target::Gone);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
