//! The app's name, read from the language files the page reads (`languages/`):
//! the one key `app.name`. The page and this side say the same name, and a
//! later rename is a change to those files alone.
//!
//! Before the library is open the language is the system's (`LC_ALL`,
//! `LC_MESSAGES`, `LANG`); once it is, the one the person chose (`ui_language`,
//! `auto` meaning the system's again). A language file in the data folder wins
//! over the built-in one, and one without the name falls back to the built-in
//! one and then to English, so a name is never missing.

use crate::languages::UserLanguage;
use std::sync::Mutex;

const BUILT_IN: [(&str, &str); 2] = [
    ("en", include_str!("../../languages/en.json")),
    ("cs", include_str!("../../languages/cs.json")),
];
const KEY: &str = "app.name";
const ENGLISH: &str = "en";

struct State {
    /// What is chosen: `None` or `auto` follows the system.
    choice: Option<String>,
    user: Vec<UserLanguage>,
}

static STATE: Mutex<State> = Mutex::new(State { choice: None, user: Vec::new() });

/// `app.name` in one language file's text, if it has it.
fn name_of(text: &str) -> Option<String> {
    let json: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{FEFF}')).ok()?;
    let name = json.get(KEY)?.as_str()?.trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// `cs_CZ.UTF-8` → `cs`, `en-US` → `en`; `C` and `POSIX` say nothing.
fn language_of(tag: &str) -> Option<String> {
    let base = tag.split(['.', '@']).next()?.split(['_', '-']).next()?.to_ascii_lowercase();
    (base.len() >= 2 && base.bytes().all(|b| b.is_ascii_alphabetic())).then_some(base)
}

/// The system's language from the environment; English when it says none.
pub fn system_language() -> String {
    ["LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .filter_map(|var| std::env::var(var).ok())
        .find_map(|tag| language_of(&tag))
        .unwrap_or_else(|| ENGLISH.to_string())
}

/// The name in language `code`: the user's file for it, then the built-in
/// one, then the same two for English.
pub fn name_in(code: &str, user: &[UserLanguage]) -> String {
    let wanted = language_of(code).unwrap_or_else(|| ENGLISH.to_string());
    for language in [wanted.as_str(), ENGLISH] {
        let from_user = user
            .iter()
            .filter(|file| language_of(&file.code).as_deref() == Some(language))
            .find_map(|file| name_of(&file.text));
        let built_in = BUILT_IN
            .iter()
            .find(|(code, _)| *code == language)
            .and_then(|(_, text)| name_of(text));
        if let Some(name) = from_user.or(built_in) {
            return name;
        }
    }
    unreachable!("English always has a name; a test says so")
}

/// The name, in the language in use now.
pub fn app_name() -> String {
    let state = STATE.lock().unwrap_or_else(|e| e.into_inner());
    let code = match state.choice.as_deref() {
        None | Some("auto") | Some("") => system_language(),
        Some(chosen) => chosen.to_string(),
    };
    name_in(&code, &state.user)
}

/// The language the person chose (`ui_language`; `None` or `auto` is the system's).
pub fn use_language(code: Option<String>) {
    STATE.lock().unwrap_or_else(|e| e.into_inner()).choice = code;
}

/// The language files in the data folder, read once the folder is known.
pub fn use_user_files(files: Vec<UserLanguage>) {
    STATE.lock().unwrap_or_else(|e| e.into_inner()).user = files;
}

/// `text` with `{app}` replaced by the name.
pub fn fill(text: &str) -> String {
    text.replace("{app}", &app_name())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(code: &str, text: &str) -> UserLanguage {
        UserLanguage { code: code.into(), text: text.into() }
    }

    #[test]
    fn both_built_in_languages_have_the_name() {
        assert_eq!(name_in("en", &[]), "Čumahleď");
        assert_eq!(name_in("cs", &[]), "Čumahleď");
    }

    #[test]
    fn an_unknown_language_has_the_english_name() {
        assert_eq!(name_in("xx", &[]), name_in("en", &[]));
        assert_eq!(name_in("", &[]), name_in("en", &[]));
    }

    #[test]
    fn a_users_file_wins_and_one_without_the_name_does_not() {
        assert_eq!(name_in("cs", &[file("cs", r#"{"app.name":"Test"}"#)]), "Test");
        assert_eq!(name_in("cs", &[file("cs", r#"{"x":"y"}"#)]), "Čumahleď");
        assert_eq!(name_in("cs", &[file("cs", "{")]), "Čumahleď");
        assert_eq!(name_in("cs", &[file("cs", r#"{"app.name":"  "}"#)]), "Čumahleď");
        // Another language's file does not name this one.
        assert_eq!(name_in("cs", &[file("de", r#"{"app.name":"Test"}"#)]), "Čumahleď");
    }

    #[test]
    fn a_language_with_no_name_of_its_own_uses_the_users_english() {
        assert_eq!(name_in("de", &[file("en", r#"{"app.name":"Test"}"#)]), "Test");
    }

    #[test]
    fn the_system_language_comes_from_its_spelling() {
        assert_eq!(language_of("cs_CZ.UTF-8").as_deref(), Some("cs"));
        assert_eq!(language_of("en-US").as_deref(), Some("en"));
        assert_eq!(language_of("pt_BR@x").as_deref(), Some("pt"));
        assert_eq!(language_of("C"), None);
    }

    /// Windows' Notepad saves UTF-8 with a byte order mark; the page reads such a file.
    #[test]
    fn a_file_with_a_byte_order_mark_is_read_as_the_page_reads_it() {
        let text = "\u{FEFF}{\"app.name\":\"Test\"}";
        assert_eq!(name_in("cs", &[file("cs", text)]), "Test");
    }

    #[test]
    fn fill_puts_the_name_in() {
        assert_eq!(fill("{app} runs"), format!("{} runs", app_name()));
    }

    /// The running code never writes the name: it asks for it. Comments and
    /// the tests at the foot of a file are left out.
    #[test]
    fn no_text_in_the_core_writes_the_name() {
        let mut found = Vec::new();
        let mut folders = vec![std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src")];
        while let Some(folder) = folders.pop() {
            for entry in std::fs::read_dir(folder).unwrap().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    folders.push(path);
                } else if path.extension().is_some_and(|e| e == "rs") {
                    let text = std::fs::read_to_string(&path).unwrap();
                    let running = text.split("#[cfg(test)]").next().unwrap_or("");
                    for (n, line) in running.lines().enumerate() {
                        let code = line.trim_start();
                        if !code.starts_with("//") && !code.starts_with('*') && code.contains("Skrin") {
                            found.push(format!("{}:{}: {}", path.display(), n + 1, code));
                        }
                    }
                }
            }
        }
        assert!(found.is_empty(), "the name is written in:\n{}", found.join("\n"));
    }
}
