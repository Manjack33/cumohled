//! Watched, said of a whole work from its tile — a film, a show or a run of its
//! seasons — whether or not the library holds a file of it.
//!
//! The mark lives in `watch_history` (history.rs), named by the provider's ids
//! with season and episode, so it needs no file and no schema of its own: a file
//! matched later picks it up, and every copy held now follows at once.
//!
//! A work's items are the film itself, or a show's episodes: the ones held, and,
//! where asked (a universe), every other one in `episodes` that has aired.
//! Specials (season 0) are not part of "the whole show" unless held.

use crate::history::{self, Carried};
use crate::library::Db;
use crate::util::{now_secs, to_string_err};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use std::collections::BTreeSet;

/// A work as a tile names it: the title, and for a show's tile the seasons it
/// stands for (both ends included; none for the whole show).
#[derive(Debug, Clone, Deserialize)]
pub struct WorkRef {
    pub title_id: i64,
    pub from: Option<i64>,
    pub to: Option<i64>,
}

/// Which of a work's items are meant.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Purpose {
    Mark,
    Unmark,
    /// Whether it shows as watched.
    State,
}

/// The film, or the episodes of a show, as `history` names them. None for a
/// title that is not there.
fn items(
    conn: &Connection,
    work: &WorkRef,
    include_unowned: bool,
    purpose: Purpose,
    now: i64,
) -> rusqlite::Result<Vec<Carried>> {
    let title = conn
        .query_row(
            "SELECT kind, provider, provider_id, imdb_id, tmdb_id, title
               FROM titles WHERE id = ?1",
            [work.title_id],
            |r| {
                Ok(Carried {
                    kind: r.get(0)?,
                    provider: r.get(1)?,
                    provider_id: r.get(2)?,
                    imdb_id: r.get(3)?,
                    tmdb_id: r.get(4)?,
                    season: None,
                    episode: None,
                    label: r.get(5)?,
                    position_secs: 0.0,
                    duration_secs: None,
                    completed: true,
                    updated_at: now,
                })
            },
        )
        .optional()?;
    let Some(title) = title else {
        return Ok(Vec::new());
    };
    if title.kind != "series" {
        return Ok(vec![title]);
    }
    Ok(episodes(conn, work, include_unowned, purpose, now)?
        .into_iter()
        .map(|(season, episode)| Carried {
            season: Some(season),
            episode: Some(episode),
            label: format!("{} S{season:02}E{episode:02}", title.label),
            ..title.clone()
        })
        .collect())
}

/// A show's episodes, as (season, episode).
fn episodes(
    conn: &Connection,
    work: &WorkRef,
    include_unowned: bool,
    purpose: Purpose,
    now: i64,
) -> rusqlite::Result<BTreeSet<(i64, i64)>> {
    let ranged = work.from.is_some() || work.to.is_some();
    let wanted = |season: i64| {
        work.from.is_none_or(|from| season >= from) && work.to.is_none_or(|to| season <= to)
    };
    let mut found = BTreeSet::new();

    // Held: a file there now, which may show a run of episodes.
    let mut held = conn.prepare(
        "SELECT parsed_season, parsed_episode, COALESCE(parsed_episode_last, parsed_episode)
           FROM media_files
          WHERE title_id = ?1 AND missing = 0
            AND parsed_season IS NOT NULL AND parsed_episode IS NOT NULL",
    )?;
    let rows = held.query_map([work.title_id], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))
    })?;
    for row in rows {
        let (season, first, last) = row?;
        if wanted(season) {
            found.extend((first..=last.max(first)).map(|episode| (season, episode)));
        }
    }

    if include_unowned {
        // An episode with no date is taken as out; one dated ahead is not.
        let mut listed = conn.prepare(
            "SELECT season, episode FROM episodes
              WHERE title_id = ?1
                AND (air_date IS NULL OR air_date = ''
                     OR air_date <= date(?2, 'unixepoch', 'localtime'))",
        )?;
        let rows = listed.query_map(params![work.title_id, now], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
        })?;
        for row in rows {
            let (season, episode) = row?;
            // Of the whole show, specials nobody holds are only ever taken
            // back, never marked or counted.
            if wanted(season) && (ranged || season > 0 || purpose == Purpose::Unmark) {
                found.insert((season, episode));
            }
        }
    }

    // Whether the whole show is watched does not wait for a special, unless
    // specials are all there is.
    if purpose == Purpose::State && !ranged && found.iter().any(|(season, _)| *season > 0) {
        found.retain(|(season, _)| *season > 0);
    }
    Ok(found)
}

/// Mark a work watched or not, all of it or none. Returns how many items that
/// was: none means there was nothing to say it of.
fn set(
    conn: &Connection,
    work: &WorkRef,
    include_unowned: bool,
    watched: bool,
    now: i64,
) -> rusqlite::Result<usize> {
    let tx = conn.unchecked_transaction()?;
    let purpose = if watched { Purpose::Mark } else { Purpose::Unmark };
    let items = items(&tx, work, include_unowned, purpose, now)?;
    for item in &items {
        if watched {
            history::mark(&tx, item)?;
        } else {
            history::forget(&tx, item)?;
        }
    }
    tx.commit()?;
    Ok(items.len())
}

/// Whether every item of a work, held or aired, is watched; false with none.
fn is_watched(conn: &Connection, work: &WorkRef, now: i64) -> rusqlite::Result<bool> {
    let items = items(conn, work, true, Purpose::State, now)?;
    for item in &items {
        if !history::is_watched(conn, item)? {
            return Ok(false);
        }
    }
    Ok(!items.is_empty())
}

/// Mark one episode of a show watched, or not, file or none.
fn set_episode(
    conn: &Connection,
    title_id: i64,
    season: i64,
    episode: i64,
    watched: bool,
    now: i64,
) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    let work = WorkRef { title_id, from: Some(season), to: Some(season) };
    let purpose = if watched { Purpose::Mark } else { Purpose::Unmark };
    for item in items(&tx, &work, true, purpose, now)? {
        if item.episode != Some(episode) {
            continue;
        }
        if watched {
            history::mark(&tx, &item)?;
        } else {
            history::forget(&tx, &item)?;
        }
    }
    tx.commit()
}

/// Whether a film shows as watched when no file of it says so.
pub(crate) fn film_watched(conn: &Connection, title_id: i64) -> rusqlite::Result<bool> {
    is_watched(conn, &WorkRef { title_id, from: None, to: None }, now_secs())
}

/// The detail page's episode row with no file.
#[tauri::command]
pub fn set_episode_watched(
    db: tauri::State<Db>,
    title_id: i64,
    season: i64,
    episode: i64,
    watched: bool,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    set_episode(&conn, title_id, season, episode, watched, now_secs()).map_err(to_string_err)
}

/// Mark a title watched, or not: a film, or a show's episodes (seasons `from`
/// to `to`, or all). `include_unowned` takes in aired episodes with no file.
#[tauri::command]
pub fn set_title_watched(
    db: tauri::State<Db>,
    title_id: i64,
    from: Option<i64>,
    to: Option<i64>,
    include_unowned: bool,
    watched: bool,
) -> Result<usize, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    set(&conn, &WorkRef { title_id, from, to }, include_unowned, watched, now_secs())
        .map_err(to_string_err)
}

/// For each work, whether it shows as watched, files or none.
#[tauri::command]
pub fn work_watched(db: tauri::State<Db>, works: Vec<WorkRef>) -> Result<Vec<bool>, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    let now = now_secs();
    works
        .iter()
        .map(|work| is_watched(&conn, work, now).map_err(to_string_err))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 2026-12-03, midday UTC.
    const NOW: i64 = 1_796_299_200;
    const FILM: i64 = 1;
    const SHOW: i64 = 2;

    /// A film and a show with no files: specials, two aired seasons of two
    /// episodes, and one episode still to come.
    fn library() -> Connection {
        static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("pn-work-watched-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let conn = crate::db::open(&dir.join("library.db")).unwrap();
        conn.execute_batch(
            "INSERT INTO library_roots (id, path, kind, added_at) VALUES (1, '/media', 'tv', 0);
             INSERT INTO titles (id, kind, provider, provider_id, imdb_id, tmdb_id, title, fetched_at)
                  VALUES (1, 'movie',  'tmdb', '100', 'tt0000100', '100', 'Example Film', 0),
                         (2, 'series', 'tmdb', '200', 'tt0000200', '200', 'Example Show', 0);
             INSERT INTO episodes (title_id, season, episode, air_date) VALUES
                  (2, 0, 1, '2020-01-01'),
                  (2, 1, 1, '2020-01-01'), (2, 1, 2, ''),
                  (2, 2, 1, '2021-01-01'), (2, 2, 2, NULL),
                  (2, 3, 1, '2099-01-01');",
        )
        .unwrap();
        conn
    }

    fn file(conn: &Connection, id: i64, title: Option<i64>, episode: Option<(i64, i64)>) {
        conn.execute(
            "INSERT INTO media_files (id, root_id, path, parent_dir, file_name, extension,
                                      size_bytes, modified_at, first_seen_at, last_seen_at,
                                      title_id, parsed_season, parsed_episode)
             VALUES (?1, 1, '/media/' || ?1, '/media', 'file', 'mkv', 1, 0, 0, 0, ?2, ?3, ?4)",
            params![id, title, episode.map(|e| e.0), episode.map(|e| e.1)],
        )
        .unwrap();
    }

    fn whole(title_id: i64) -> WorkRef {
        WorkRef { title_id, from: None, to: None }
    }

    fn seasons(from: i64, to: i64) -> WorkRef {
        WorkRef { title_id: SHOW, from: Some(from), to: Some(to) }
    }

    /// The episodes the history calls watched.
    fn ticked(conn: &Connection) -> Vec<(i64, i64)> {
        let mut stmt = conn
            .prepare(
                "SELECT season, episode FROM watch_history
                  WHERE completed = 1 AND season IS NOT NULL ORDER BY 1, 2",
            )
            .unwrap();
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        rows.collect::<rusqlite::Result<_>>().unwrap()
    }

    fn file_watched(conn: &Connection, id: i64) -> bool {
        conn.query_row(
            "SELECT completed FROM playback_state WHERE file_id = ?1",
            [id],
            |r| r.get::<_, i64>(0),
        )
        .optional()
        .unwrap()
            == Some(1)
    }

    fn match_later(conn: &Connection, id: i64, title: i64) {
        conn.execute("UPDATE media_files SET title_id = ?2 WHERE id = ?1", params![id, title])
            .unwrap();
        history::restore(conn, &[id]).unwrap();
    }

    #[test]
    fn a_film_without_a_file_can_be_marked_and_unmarked() {
        let conn = library();
        assert!(!is_watched(&conn, &whole(FILM), NOW).unwrap());
        assert_eq!(set(&conn, &whole(FILM), true, true, NOW).unwrap(), 1);
        assert!(is_watched(&conn, &whole(FILM), NOW).unwrap());
        assert_eq!(set(&conn, &whole(FILM), true, false, NOW).unwrap(), 1);
        assert!(!is_watched(&conn, &whole(FILM), NOW).unwrap());
    }

    #[test]
    fn marking_a_season_range_leaves_other_seasons() {
        let conn = library();
        set(&conn, &whole(SHOW), true, true, NOW).unwrap();
        set(&conn, &seasons(2, 2), true, false, NOW).unwrap();
        assert_eq!(ticked(&conn), [(1, 1), (1, 2)]);
        assert!(is_watched(&conn, &seasons(1, 1), NOW).unwrap());
        assert!(!is_watched(&conn, &seasons(2, 2), NOW).unwrap());
        assert!(!is_watched(&conn, &whole(SHOW), NOW).unwrap());
        set(&conn, &seasons(2, 3), true, true, NOW).unwrap();
        assert!(is_watched(&conn, &whole(SHOW), NOW).unwrap());
    }

    #[test]
    fn unaired_episodes_are_not_marked() {
        let conn = library();
        assert_eq!(set(&conn, &whole(SHOW), true, true, NOW).unwrap(), 4);
        // Nor the specials nobody holds: they are not "the whole show".
        assert_eq!(ticked(&conn), [(1, 1), (1, 2), (2, 1), (2, 2)]);
        assert_eq!(set(&conn, &seasons(3, 3), true, true, NOW).unwrap(), 0);
        assert!(!is_watched(&conn, &seasons(3, 3), NOW).unwrap(), "nothing is not watched");
    }

    #[test]
    fn specials_are_marked_when_asked_for_or_held() {
        let conn = library();
        assert_eq!(set(&conn, &seasons(0, 0), true, true, NOW).unwrap(), 1);
        set(&conn, &seasons(0, 0), true, false, NOW).unwrap();
        file(&conn, 1, Some(SHOW), Some((0, 1)));
        assert_eq!(set(&conn, &whole(SHOW), true, true, NOW).unwrap(), 5);
        assert!(file_watched(&conn, 1));
        set(&conn, &whole(SHOW), true, false, NOW).unwrap();
        assert!(ticked(&conn).is_empty());
        assert!(!file_watched(&conn, 1));
    }

    #[test]
    fn a_file_matched_later_takes_the_mark() {
        let conn = library();
        set(&conn, &whole(FILM), true, true, NOW).unwrap();
        set(&conn, &seasons(1, 1), true, true, NOW).unwrap();
        file(&conn, 1, None, None);
        file(&conn, 2, None, Some((1, 2)));
        match_later(&conn, 1, FILM);
        match_later(&conn, 2, SHOW);
        assert!(file_watched(&conn, 1));
        assert!(file_watched(&conn, 2));
    }

    #[test]
    fn unmarking_forgets_history_so_a_later_file_is_unwatched() {
        let conn = library();
        file(&conn, 1, Some(FILM), None);
        file(&conn, 2, Some(FILM), None);
        set(&conn, &whole(FILM), false, true, NOW).unwrap();
        assert!(file_watched(&conn, 1) && file_watched(&conn, 2), "every copy");
        set(&conn, &whole(FILM), false, false, NOW + 1).unwrap();
        assert!(!file_watched(&conn, 1) && !file_watched(&conn, 2));
        file(&conn, 3, None, None);
        match_later(&conn, 3, FILM);
        assert!(!file_watched(&conn, 3));
    }

    #[test]
    fn owned_only_marks_only_held_episodes() {
        let conn = library();
        file(&conn, 1, Some(SHOW), Some((1, 1)));
        // One file, two episodes; and one the episode list does not know.
        file(&conn, 2, Some(SHOW), Some((2, 1)));
        conn.execute("UPDATE media_files SET parsed_episode_last = 2 WHERE id = 2", []).unwrap();
        file(&conn, 3, Some(SHOW), Some((4, 7)));
        assert_eq!(set(&conn, &whole(SHOW), false, true, NOW).unwrap(), 4);
        assert_eq!(ticked(&conn), [(1, 1), (2, 1), (2, 2), (4, 7)]);
        assert!(file_watched(&conn, 1) && file_watched(&conn, 2) && file_watched(&conn, 3));
        // In a universe the aired episode with no file still counts.
        assert!(!is_watched(&conn, &whole(SHOW), NOW).unwrap());
    }

    /// The history already says watched, but one copy lost its own tick (a
    /// lone copy of half a double episode was un-watched): marking gives it back.
    #[test]
    fn marking_ticks_a_copy_the_history_already_covers() {
        let conn = library();
        file(&conn, 1, Some(SHOW), Some((1, 1)));
        set(&conn, &seasons(1, 1), false, true, NOW).unwrap();
        conn.execute("DELETE FROM playback_state", []).unwrap();
        set(&conn, &seasons(1, 1), false, true, NOW + 1).unwrap();
        assert!(file_watched(&conn, 1));
    }

    #[test]
    fn one_episode_without_a_file_can_be_marked_alone() {
        let conn = library();
        set_episode(&conn, SHOW, 1, 2, true, NOW).unwrap();
        assert_eq!(ticked(&conn), [(1, 2)]);
        file(&conn, 1, None, Some((1, 2)));
        match_later(&conn, 1, SHOW);
        assert!(file_watched(&conn, 1));
        set_episode(&conn, SHOW, 1, 2, false, NOW + 1).unwrap();
        assert!(ticked(&conn).is_empty() && !file_watched(&conn, 1));
        // A film has no episodes, and a title not there has nothing.
        set_episode(&conn, FILM, 1, 1, true, NOW).unwrap();
        set_episode(&conn, 99, 1, 1, true, NOW).unwrap();
        assert!(ticked(&conn).is_empty() && !is_watched(&conn, &whole(FILM), NOW).unwrap());
    }

    #[test]
    fn a_title_that_is_not_there_has_nothing_to_mark() {
        let conn = library();
        assert_eq!(set(&conn, &whole(99), true, true, NOW).unwrap(), 0);
        assert!(!is_watched(&conn, &whole(99), NOW).unwrap());
    }
}
