//! A library folder as a tree, for Settings → Library → Folders
//! (`fileTree.ts`): one level at a time, each video with what it is identified
//! as, each subfolder with how much of what is below it is identified.
//!
//! Read-only, and from the database alone: the disk is not walked, so a share
//! that is asleep shows what the last scan found. A file a scan found gone
//! (`scanner.rs` says when it can tell) is left out; its row is kept, so it
//! comes back with its match and history. What the page's buttons do
//! goes through `lifecycle.rs` (unlink) and `save_parse_results` (read again).
//!
//! Folders are worked out from the files' `parent_dir` here rather than with
//! `LIKE`: `%` and `_` are ordinary letters in a folder's name, and a stored
//! path carries the separator of the system that wrote it.

use crate::library::{Db, MediaFile};
use crate::util::to_string_err;
use rusqlite::Connection;
use serde::Serialize;
use std::collections::BTreeMap;

/// A subfolder holding videos, somewhere below it.
#[derive(Debug, Serialize, PartialEq)]
pub struct TreeFolder {
    pub path: String,
    pub name: String,
    /// Videos below that are there to be identified: not set aside by hand,
    /// not a Videos folder's.
    pub total: i64,
    /// Of those, how many are on a title.
    pub identified: i64,
    /// Episodes below that can be read again or unlinked.
    pub episodes: i64,
}

/// A video lying in the folder itself.
#[derive(Debug, Serialize, PartialEq)]
pub struct TreeFile {
    pub file_id: i64,
    pub path: String,
    pub file_name: String,
    pub match_status: String,
    pub title_id: Option<i64>,
    pub title: Option<String>,
    pub year: Option<i64>,
    pub is_series: bool,
    pub season: Option<i64>,
    pub episode: Option<i64>,
    pub episode_last: Option<i64>,
    pub episode_name: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct TreeLevel {
    pub folders: Vec<TreeFolder>,
    pub files: Vec<TreeFile>,
}

struct Row {
    parent_dir: String,
    episode_file: bool,
    file: TreeFile,
}

fn rows_of(conn: &Connection, root_id: i64) -> rusqlite::Result<Vec<Row>> {
    let mut stmt = conn.prepare(
        "SELECT m.id, m.path, m.file_name, m.match_status, m.title_id, t.title, t.year,
                t.kind = 'series', m.parsed_season, m.parsed_episode, m.parsed_episode_last,
                e.name, m.parent_dir, m.parsed_kind
           FROM media_files m
           LEFT JOIN titles t ON t.id = m.title_id
           LEFT JOIN episodes e ON e.title_id = m.title_id
                               AND e.season  = m.parsed_season
                               AND e.episode = m.parsed_episode
          WHERE m.root_id = ?1 AND m.missing = 0
          ORDER BY m.file_name, m.id",
    )?;
    let rows = stmt.query_map([root_id], |r| {
        let is_series = r.get::<_, Option<bool>>(7)?.unwrap_or(false);
        let season: Option<i64> = r.get(8)?;
        let episode: Option<i64> = r.get(9)?;
        let kind: Option<String> = r.get(13)?;
        Ok(Row {
            parent_dir: r.get(12)?,
            episode_file: is_series
                || season.is_some()
                || episode.is_some()
                || kind.as_deref() == Some("dated"),
            file: TreeFile {
                file_id: r.get(0)?,
                path: r.get(1)?,
                file_name: r.get(2)?,
                match_status: r.get(3)?,
                title_id: r.get(4)?,
                title: r.get(5)?,
                year: r.get(6)?,
                is_series,
                season,
                episode,
                episode_last: r.get(10)?,
                episode_name: r.get(11)?,
            },
        })
    })?;
    rows.collect()
}

fn is_separator(byte: u8) -> bool {
    byte == b'/' || byte == b'\\'
}

/// Where `path` goes on below `dir`, as the byte it starts at: the length of
/// `path` when they are the same folder, `None` when it is not below it.
/// Either separator stands for the other.
fn below(path: &str, dir: &str) -> Option<usize> {
    let dir = dir.trim_end_matches(['/', '\\']).as_bytes();
    let bytes = path.as_bytes();
    if bytes.len() < dir.len() {
        return None;
    }
    let same = bytes
        .iter()
        .zip(dir)
        .all(|(&a, &b)| a == b || (is_separator(a) && is_separator(b)));
    if !same {
        return None;
    }
    let rest = &bytes[dir.len()..];
    match rest.first() {
        None => Some(bytes.len()),
        // `A` does not hold `AB`.
        Some(&b) if !is_separator(b) => None,
        Some(_) => Some(
            dir.len()
                + rest
                    .iter()
                    .position(|&b| !is_separator(b))
                    .unwrap_or(rest.len()),
        ),
    }
}

/// Whether a file's buttons may act on it: not one of a Videos folder, which is
/// never identified, and not one set aside by hand.
fn actionable(file: &TreeFile) -> bool {
    file.match_status != "ignored" && file.match_status != "video"
}

pub fn level(conn: &Connection, root_id: i64, dir: &str) -> rusqlite::Result<TreeLevel> {
    let mut folders: BTreeMap<String, TreeFolder> = BTreeMap::new();
    let mut files = Vec::new();
    for row in rows_of(conn, root_id)? {
        let Some(start) = below(&row.parent_dir, dir) else {
            continue;
        };
        if start == row.parent_dir.len() {
            files.push(row.file);
            continue;
        }
        let rest = &row.parent_dir[start..];
        let end = rest.find(['/', '\\']).unwrap_or(rest.len());
        let name = &rest[..end];
        let folder = folders.entry(name.to_string()).or_insert_with(|| TreeFolder {
            path: row.parent_dir[..start + end].to_string(),
            name: name.to_string(),
            total: 0,
            identified: 0,
            episodes: 0,
        });
        if !actionable(&row.file) {
            continue;
        }
        if row.episode_file {
            folder.episodes += 1;
        }
        folder.total += 1;
        if row.file.match_status == "matched" && row.file.title_id.is_some() {
            folder.identified += 1;
        }
    }
    Ok(TreeLevel {
        folders: folders.into_values().collect(),
        files,
    })
}

/// Every file at or below `dir` that a folder's buttons act on.
pub fn files_below(conn: &Connection, root_id: i64, dir: &str) -> rusqlite::Result<Vec<i64>> {
    Ok(rows_of(conn, root_id)?
        .into_iter()
        .filter(|row| actionable(&row.file) && below(&row.parent_dir, dir).is_some())
        .map(|row| row.file.file_id)
        .collect())
}

#[tauri::command]
pub fn tree_level(db: tauri::State<Db>, root_id: i64, dir: String) -> Result<TreeLevel, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    level(&conn, root_id, &dir).map_err(to_string_err)
}

#[tauri::command]
pub fn tree_files(db: tauri::State<Db>, root_id: i64, dir: String) -> Result<Vec<i64>, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    files_below(&conn, root_id, &dir).map_err(to_string_err)
}

/// These files as the parser takes them, to read their names again.
#[tauri::command]
pub fn files_by_id(db: tauri::State<Db>, file_ids: Vec<i64>) -> Result<Vec<MediaFile>, String> {
    if file_ids.is_empty() {
        return Ok(Vec::new());
    }
    // Numbers, so they can be written into the statement.
    let list = file_ids
        .iter()
        .map(i64::to_string)
        .collect::<Vec<_>>()
        .join(",");
    crate::library::query_files_public(
        db,
        &format!("WHERE m.id IN ({list}) ORDER BY m.id LIMIT ?1"),
        i64::MAX,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lifecycle;

    fn library() -> Connection {
        let conn = Connection::open_in_memory().expect("open");
        crate::db::migrate(&conn).expect("migrate");
        conn.execute_batch(
            "INSERT INTO library_roots (id, path, kind, added_at) VALUES
               (1, '/tv', 'tv', 0), (2, 'D:\\TV', 'tv', 0), (3, '/home', 'videos', 0);
             INSERT INTO titles (id, kind, provider, provider_id, title, year, fetched_at) VALUES
               (1, 'series', 'tmdb', '513', 'Batman Beyond', 1999, 0),
               (2, 'movie', 'tmdb', '105', 'Heat', 1995, 0);
             INSERT INTO episodes (title_id, season, episode, name) VALUES (1, 1, 5, 'Meltdown');",
        )
        .expect("setup");
        conn
    }

    fn add(conn: &Connection, id: i64, root: i64, dir: &str, status: &str, title: Option<i64>, episode: Option<i64>) {
        conn.execute(
            "INSERT INTO media_files
                (id, root_id, path, parent_dir, file_name, extension, size_bytes, modified_at,
                 first_seen_at, last_seen_at, match_status, title_id, parsed_season,
                 parsed_episode, parsed_title)
             VALUES (?1, ?2, ?3 || '/' || ?1 || '.mkv', ?3, ?1 || '.mkv', 'mkv', 1, 0, 0, 0,
                     ?4, ?5, CASE WHEN ?6 IS NULL THEN NULL ELSE 1 END, ?6, 'x')",
            rusqlite::params![id, root, dir, status, title, episode],
        )
        .expect("file");
    }

    fn names(level: &TreeLevel) -> Vec<(&str, i64, i64, i64)> {
        level
            .folders
            .iter()
            .map(|f| (f.name.as_str(), f.identified, f.total, f.episodes))
            .collect()
    }

    fn ids(level: &TreeLevel) -> Vec<i64> {
        level.files.iter().map(|f| f.file_id).collect()
    }

    /// A file a scan found gone is not part of the tree: no row, no folder of
    /// its own, and no button of a folder acts on it. Its row stays in the
    /// database, for the file coming back.
    #[test]
    fn a_missing_file_is_not_in_the_tree() {
        let conn = library();
        add(&conn, 1, 1, "/tv/Show", "matched", Some(2), Some(1));
        add(&conn, 2, 1, "/tv/Show", "matched", Some(2), Some(2));
        add(&conn, 3, 1, "/tv/Show/Gone", "matched", Some(2), Some(3));
        conn.execute("UPDATE media_files SET missing = 1 WHERE id IN (2, 3)", []).unwrap();

        let show = level(&conn, 1, "/tv/Show").unwrap();
        assert_eq!(ids(&show), vec![1]);
        assert!(show.folders.is_empty());
        assert_eq!(files_below(&conn, 1, "/tv/Show").unwrap(), vec![1]);

        conn.execute("UPDATE media_files SET missing = 0", []).unwrap();
        let back = level(&conn, 1, "/tv/Show").unwrap();
        assert_eq!(ids(&back), vec![1, 2]);
        assert_eq!(back.folders[0].name, "Gone");
    }

    #[test]
    fn a_level_lists_its_own_files_and_counts_all_below_its_folders() {
        let conn = library();
        add(&conn, 1, 1, "/tv", "matched", Some(2), None);
        add(&conn, 2, 1, "/tv/Batman Beyond/Serie 1", "matched", Some(1), Some(5));
        add(&conn, 3, 1, "/tv/Batman Beyond/Serie 1", "unmatched", None, Some(6));
        add(&conn, 4, 1, "/tv/Batman Beyond/Serie 2", "ignored", None, Some(1));
        add(&conn, 5, 1, "/tv/Batman Beyond", "parsed", None, Some(7));
        add(&conn, 6, 1, "/tv/Films", "matched", Some(2), None);
        add(&conn, 7, 1, "/tv/Films", "matched", Some(2), None);
        conn.execute("UPDATE media_files SET missing = 1 WHERE id = 7", []).unwrap();

        let top = level(&conn, 1, "/tv").unwrap();
        assert_eq!(ids(&top), vec![1]);
        // The ignored file and the missing one are in no count.
        assert_eq!(names(&top), vec![("Batman Beyond", 1, 3, 3), ("Films", 1, 1, 0)]);
        assert_eq!(top.folders[0].path, "/tv/Batman Beyond");

        let show = level(&conn, 1, &top.folders[0].path).unwrap();
        assert_eq!(ids(&show), vec![5]);
        assert_eq!(names(&show), vec![("Serie 1", 1, 2, 2), ("Serie 2", 0, 0, 0)]);

        let season = level(&conn, 1, "/tv/Batman Beyond/Serie 1").unwrap();
        assert!(season.folders.is_empty());
        let first = &season.files[0];
        assert_eq!(first.title.as_deref(), Some("Batman Beyond"));
        assert!(first.is_series);
        assert_eq!((first.season, first.episode), (Some(1), Some(5)));
        assert_eq!(first.episode_name.as_deref(), Some("Meltdown"));

        // Recursive, without what was set aside and what is gone.
        assert_eq!(files_below(&conn, 1, "/tv/Batman Beyond").unwrap(), vec![2, 3, 5]);
        assert_eq!(files_below(&conn, 1, "/tv/Films").unwrap(), vec![6]);
    }

    #[test]
    fn a_folder_does_not_hold_another_whose_name_starts_alike() {
        let conn = library();
        add(&conn, 1, 1, "/tv/A", "unmatched", None, None);
        add(&conn, 2, 1, "/tv/AB", "unmatched", None, None);
        add(&conn, 3, 1, "/tv/A%", "unmatched", None, None);
        add(&conn, 4, 1, "/tv/A_/x", "unmatched", None, None);
        add(&conn, 5, 1, "/tv/Ax/x", "unmatched", None, None);

        assert_eq!(ids(&level(&conn, 1, "/tv/A").unwrap()), vec![1]);
        assert!(level(&conn, 1, "/tv/A").unwrap().folders.is_empty());
        assert_eq!(files_below(&conn, 1, "/tv/A").unwrap(), vec![1]);
        assert_eq!(files_below(&conn, 1, "/tv/A%").unwrap(), vec![3]);
        assert_eq!(files_below(&conn, 1, "/tv/A_").unwrap(), vec![4]);
        assert_eq!(
            level(&conn, 1, "/tv").unwrap().folders.iter().map(|f| f.name.clone()).collect::<Vec<_>>(),
            vec!["A", "A%", "AB", "A_", "Ax"]
        );
    }

    #[test]
    fn either_separator_and_a_trailing_one() {
        let conn = library();
        add(&conn, 1, 2, "D:\\TV", "unmatched", None, None);
        add(&conn, 2, 2, "D:\\TV\\Show\\Season 1", "unmatched", None, Some(1));

        let top = level(&conn, 2, "D:\\TV\\").unwrap();
        assert_eq!(ids(&top), vec![1]);
        assert_eq!(top.folders[0].path, "D:\\TV\\Show");
        assert_eq!(level(&conn, 2, "D:/TV/Show").unwrap().folders[0].name, "Season 1");
        assert_eq!(files_below(&conn, 2, "D:/TV/Show").unwrap(), vec![2]);

        // A library folder that is the whole filesystem.
        add(&conn, 3, 1, "/films", "unmatched", None, None);
        assert_eq!(level(&conn, 1, "/").unwrap().folders[0].path, "/films");
    }

    #[test]
    fn a_videos_folder_has_nothing_to_identify_or_act_on() {
        let conn = library();
        add(&conn, 1, 3, "/home/2020", "video", None, None);
        assert_eq!(names(&level(&conn, 3, "/home").unwrap()), vec![("2020", 0, 0, 0)]);
        assert!(files_below(&conn, 3, "/home").unwrap().is_empty());
    }

    /// "Recognise again": unlinked first, then read again. The file stays held,
    /// waits in Needs attention, and the matcher cannot take it.
    #[test]
    fn a_hand_placed_file_unlinked_and_read_again_stays_held_with_its_names_numbers() {
        let mut conn = library();
        add(&conn, 1, 1, "/tv/Show", "parsed", None, Some(5));
        lifecycle::matched(&mut conn, &[1], 1, Some(1.0), Some("title 100%")).unwrap();
        lifecycle::placed(
            &mut conn,
            &[lifecycle::Placement { file_id: 1, season: Some(0), episode: Some(9), episode_last: None }],
            Some("manual: placed"),
        )
        .unwrap();

        lifecycle::unlinked(&mut conn, &[1], "unlinked by hand").unwrap();
        let numbers = |conn: &Connection| -> (Option<i64>, Option<i64>) {
            conn.query_row("SELECT parsed_season, parsed_episode FROM media_files WHERE id = 1", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap()
        };
        assert_eq!(numbers(&conn), (Some(1), Some(5)));

        let again = crate::library::ParseResult {
            id: 1,
            title: Some("Show".into()),
            year: None,
            season: Some(1),
            episode: Some(6),
            episode_last: None,
            kind: Some("episode".into()),
            from: Some("file".into()),
            raw_json: None,
        };
        crate::library::store_parse_results(&mut conn, &[again]).unwrap();
        assert_eq!(numbers(&conn), (Some(1), Some(6)));

        let count = |sql: String| -> i64 { conn.query_row(&sql, [], |r| r.get(0)).unwrap() };
        assert_eq!(
            count(format!(
                "SELECT COUNT(*) FROM media_files m WHERE {}",
                lifecycle::NEEDS_ATTENTION
            )),
            1
        );
        assert_eq!(
            count(format!("SELECT COUNT(*) FROM media_files m {}", lifecycle::MATCHABLE_WHERE)),
            0
        );
        assert_eq!(count("SELECT match_hold FROM media_files".into()), 1);
    }
}
