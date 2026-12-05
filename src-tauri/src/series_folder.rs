//! The files matched to shows, with where they lie: the page lets a new file
//! join the show its folder's other files belong to, without a search
//! (`seriesFolder.ts`, which decides which folders may do that).
//!
//! Read-only. A file a person unlinked or set aside (`match_hold`) is not
//! listed, nor one that is missing: neither says what its folder holds.

use crate::library::Db;
use crate::util::to_string_err;
use rusqlite::Connection;
use serde::Serialize;

#[derive(Serialize, Debug, PartialEq)]
pub struct SiblingFile {
    pub file_id: i64,
    pub path: String,
    pub parent_dir: String,
    /// The library folder it was found in.
    pub root_path: String,
    pub title_id: i64,
    pub provider: String,
    pub provider_id: String,
    pub title: String,
    pub year: Option<i64>,
    pub parsed_title: Option<String>,
}

pub fn matched_series(conn: &Connection) -> rusqlite::Result<Vec<SiblingFile>> {
    let mut stmt = conn.prepare(
        "SELECT m.id, m.path, m.parent_dir, r.path, t.id, t.provider, t.provider_id, t.title,
                t.year, m.parsed_title
           FROM media_files m
           JOIN titles t ON t.id = m.title_id
           JOIN library_roots r ON r.id = m.root_id
          WHERE t.kind = 'series' AND m.match_status = 'matched'
            AND m.missing = 0 AND m.match_hold = 0
          ORDER BY m.path",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SiblingFile {
            file_id: r.get(0)?,
            path: r.get(1)?,
            parent_dir: r.get(2)?,
            root_path: r.get(3)?,
            title_id: r.get(4)?,
            provider: r.get(5)?,
            provider_id: r.get(6)?,
            title: r.get(7)?,
            year: r.get(8)?,
            parsed_title: r.get(9)?,
        })
    })?;
    rows.collect()
}

#[tauri::command]
pub fn matched_series_files(db: tauri::State<Db>) -> Result<Vec<SiblingFile>, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    matched_series(&conn).map_err(to_string_err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_files_that_speak_for_their_folder_are_listed() {
        let dir = std::env::temp_dir().join(format!("pn-series-folder-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("dir");
        let conn = crate::db::open(&dir.join("library.db")).expect("open");
        conn.execute_batch(
            "INSERT INTO library_roots (id, path, kind, added_at) VALUES (1, 'D:/TV', 'tv', 0);
             INSERT INTO titles (id, kind, provider, provider_id, title, year, fetched_at) VALUES
               (1, 'series', 'tmdb', '513', 'Batman Beyond', 1999, 0),
               (2, 'movie', 'tmdb', '105', 'Heat', 1995, 0);",
        )
        .expect("titles");
        // id, status, title, missing, held
        for (id, status, title, missing, held) in [
            (1, "matched", Some(1), 0, 0),
            (2, "matched", Some(2), 0, 0),
            (3, "matched", Some(1), 1, 0),
            (4, "matched", Some(1), 0, 1),
            (5, "unmatched", None::<i64>, 0, 1),
            (6, "ignored", None, 0, 0),
        ] {
            conn.execute(
                "INSERT INTO media_files
                    (id, root_id, path, parent_dir, file_name, extension, size_bytes, modified_at,
                     first_seen_at, last_seen_at, match_status, title_id, missing, match_hold,
                     parsed_title)
                 VALUES (?1, 1, 'D:/TV/Batman Beyond/' || ?1 || '.mkv', 'D:/TV/Batman Beyond',
                         ?1 || '.mkv', 'mkv', 1, 0, 0, 0, ?2, ?3, ?4, ?5, 'Batman Beyond')",
                rusqlite::params![id, status, title, missing, held],
            )
            .expect("file");
        }

        let found = matched_series(&conn).expect("list");
        assert_eq!(found.iter().map(|f| f.file_id).collect::<Vec<_>>(), vec![1]);
        assert_eq!(found[0].root_path, "D:/TV");
        assert_eq!(found[0].provider_id, "513");
        assert_eq!(found[0].year, Some(1999));
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
