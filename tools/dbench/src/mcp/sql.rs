//! The warehouse as the query tools see it: opened read-only (`mode=ro`, `query_only`), with an authorizer that
//! allows reading and nothing else, a time limit on every statement, and a cap on the rows returned. The guard on
//! `query_sql` is layered: the text must be one SELECT or WITH statement, SQLite must call the prepared statement
//! read-only, and the authorizer refuses any action that is not a read. Any one of the three refuses a write; the
//! connection itself cannot write either.

use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
use rusqlite::{types::ValueRef, Connection, OpenFlags};
use serde_json::{json, Map, Value};
use std::path::Path;
use std::time::{Duration, Instant};

/// How long one tool call may spend in SQLite.
pub const QUERY_TIMEOUT: Duration = Duration::from_secs(10);
/// How many SQLite virtual-machine steps pass between checks of the time limit.
const PROGRESS_STEPS: i32 = 10_000;
/// How long to wait for the collector's write lock before giving up (a reader in WAL mode rarely waits at all).
const BUSY_TIMEOUT: Duration = Duration::from_secs(2);
/// query_sql's row cap: the default and the most a caller may ask for.
pub const ROWS_DEFAULT: usize = 100;
pub const ROWS_MAX: usize = 1000;
/// A text cell longer than this is cut, and says so (conversation text runs to megabytes).
pub const CELL_CHARS_MAX: usize = 2000;

/// Open the warehouse read-only for one tool call. The deadline applies to every statement run on it.
pub fn open(path: &Path, timeout: Duration) -> anyhow::Result<Connection> {
    let uri = format!("file:{}?mode=ro", uri_path(path));
    let conn = Connection::open_with_flags(uri, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_URI | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    conn.busy_timeout(BUSY_TIMEOUT)?;
    conn.pragma_update(None, "query_only", true)?;
    let deadline = Instant::now() + timeout;
    conn.progress_handler(PROGRESS_STEPS, Some(move || Instant::now() > deadline));
    conn.authorizer(Some(read_only_authorizer));
    Ok(conn)
}

/// A path as a SQLite URI path: the characters a URI gives a meaning to are percent-encoded.
fn uri_path(path: &Path) -> String {
    let mut out = String::new();
    for c in path.to_string_lossy().chars() {
        match c {
            '%' | '?' | '#' => out.push_str(&format!("%{:02X}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

/// The pragmas that only describe the schema, allowed as table-valued functions (`pragma_table_info('runs')`) when
/// they set nothing.
const SCHEMA_PRAGMAS: [&str; 5] = ["table_info", "table_xinfo", "index_list", "index_info", "foreign_key_list"];

/// Reading only: a SELECT, the columns it reads, the functions it calls, a recursive CTE, a schema-describing pragma.
/// Everything else (writes, ATTACH, other pragmas, transactions, schema changes) is denied, and the statement fails to
/// prepare.
fn read_only_authorizer(ctx: AuthContext<'_>) -> Authorization {
    match ctx.action {
        AuthAction::Select | AuthAction::Read { .. } | AuthAction::Function { .. } | AuthAction::Recursive => Authorization::Allow,
        AuthAction::Pragma { pragma_name, .. } if SCHEMA_PRAGMAS.contains(&pragma_name.to_ascii_lowercase().as_str()) => Authorization::Allow,
        _ => Authorization::Deny,
    }
}

/// Words a statement may begin with.
const FIRST_WORDS: [&str; 2] = ["select", "with"];

/// The text-level part of the guard: one statement, beginning SELECT or WITH. A `;` may end it, followed only by
/// space or comments. Quoted strings, quoted names and comments are skipped as SQLite reads them.
pub fn check_select(sql: &str) -> Result<(), String> {
    let b = sql.as_bytes();
    let mut i = 0;
    let mut first: Option<String> = None;
    let mut ended = false;
    while i < b.len() {
        let c = b[i];
        if c.is_ascii_whitespace() {
            i += 1;
        } else if b[i..].starts_with(b"--") {
            while i < b.len() && b[i] != b'\n' {
                i += 1;
            }
        } else if b[i..].starts_with(b"/*") {
            match sql[i + 2..].find("*/") {
                Some(n) => i += n + 4,
                None => i = b.len(),
            }
        } else if ended {
            return Err("one statement only: there is more after the ';'".into());
        } else if c == b';' {
            ended = true;
            i += 1;
        } else if matches!(c, b'\'' | b'"' | b'`' | b'[') {
            let close = if c == b'[' { b']' } else { c };
            if first.is_none() {
                return Err("the statement must begin with SELECT or WITH".into());
            }
            i += 1;
            while i < b.len() {
                if b[i] == close {
                    // a doubled quote is a quote inside the string
                    if close != b']' && i + 1 < b.len() && b[i + 1] == close {
                        i += 2;
                        continue;
                    }
                    break;
                }
                i += 1;
            }
            if i >= b.len() {
                return Err("an unterminated quote".into());
            }
            i += 1;
        } else {
            if first.is_none() {
                let start = i;
                while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == b'_') {
                    i += 1;
                }
                let word = sql[start..i].to_ascii_lowercase();
                if !FIRST_WORDS.contains(&word.as_str()) {
                    return Err(format!("only SELECT or WITH statements are run, not {:?}", if word.is_empty() { &sql[start..start + 1] } else { &sql[start..i] }));
                }
                first = Some(word);
                continue;
            }
            i += 1;
        }
    }
    if first.is_none() {
        return Err("no statement".into());
    }
    Ok(())
}

/// The rows of one guarded SELECT, at most `cap`, each cell as JSON (a long text cut, a blob as its length).
#[derive(Debug)]
pub struct Rows {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Value>>,
    /// More rows were there than the cap.
    pub truncated: bool,
}

pub fn run_select(conn: &Connection, sql: &str, cap: usize) -> Result<Rows, String> {
    check_select(sql)?;
    let mut stmt = conn.prepare(sql).map_err(|e| sql_error(&e))?;
    if !stmt.readonly() {
        return Err("the statement would write: refused".into());
    }
    let columns: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let n = columns.len();
    let mut rows = Vec::new();
    let mut truncated = false;
    let mut q = stmt.query([]).map_err(|e| sql_error(&e))?;
    while let Some(r) = q.next().map_err(|e| sql_error(&e))? {
        if rows.len() == cap {
            truncated = true;
            break;
        }
        let mut row = Vec::with_capacity(n);
        for i in 0..n {
            row.push(cell(r.get_ref(i).map_err(|e| sql_error(&e))?));
        }
        rows.push(row);
    }
    Ok(Rows { columns, rows, truncated })
}

fn cell(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => json!(i),
        ValueRef::Real(f) => json!(f),
        ValueRef::Text(t) => {
            let s = String::from_utf8_lossy(t);
            let chars = s.chars().count();
            if chars > CELL_CHARS_MAX {
                let head: String = s.chars().take(CELL_CHARS_MAX).collect();
                json!(format!("{head}… [{} more characters]", chars - CELL_CHARS_MAX))
            } else {
                json!(s)
            }
        }
        ValueRef::Blob(b) => json!(format!("[blob, {} bytes]", b.len())),
    }
}

/// SQLite's words, with the two refusals this module causes said plainly.
pub fn sql_error(e: &rusqlite::Error) -> String {
    let s = e.to_string();
    if s.contains("interrupted") {
        format!("the query ran past the {} s limit and was stopped", QUERY_TIMEOUT.as_secs())
    } else if s.contains("not authorized") {
        "not allowed: the warehouse is read-only here, and only reading is authorised".into()
    } else {
        s
    }
}

/// A table or view: its name, its kind, and each column's name and declared type.
pub type TableShape = (String, String, Vec<(String, String)>);

/// Every table and view with its columns, for `describe_schema`.
pub fn schema(conn: &Connection) -> Result<Vec<TableShape>, String> {
    let mut q = conn
        .prepare("select name, type from sqlite_schema where type in ('table', 'view') and name not like 'sqlite_%' order by name")
        .map_err(|e| sql_error(&e))?;
    let tables: Vec<(String, String)> =
        q.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).and_then(|r| r.collect()).map_err(|e| sql_error(&e))?;
    let mut out = Vec::new();
    for (name, kind) in tables {
        let mut c = conn.prepare("select name, type from pragma_table_info(?1) order by cid").map_err(|e| sql_error(&e))?;
        let cols: Vec<(String, String)> =
            c.query_map([&name], |r| Ok((r.get(0)?, r.get(1)?))).and_then(|r| r.collect()).map_err(|e| sql_error(&e))?;
        out.push((name, kind, cols));
    }
    Ok(out)
}

/// One row as a JSON object.
pub fn row_object(columns: &[String], row: &[Value]) -> Value {
    Value::Object(columns.iter().cloned().zip(row.iter().cloned()).collect::<Map<_, _>>())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_text_guard_takes_one_select_or_with() {
        for ok in [
            "select 1",
            "  SELECT * from runs;",
            "with x as (select 1) select * from x",
            "-- a note\nselect 'a; b' as x -- trailing ; comment",
            "/* lead */ select \"odd;name\" from runs; /* end */",
            "select 'it''s'",
        ] {
            assert_eq!(check_select(ok), Ok(()), "{ok}");
        }
        for bad in [
            "insert into runs(id) values ('x')",
            "update runs set invalid = 0",
            "delete from runs",
            "attach database '/tmp/x' as x",
            "pragma query_only = 0",
            "select 1; delete from runs",
            "select 1; select 2",
            "drop table runs",
            "",
            "  -- only a comment",
            "'select'",
            "select 'unterminated",
            "vacuum into '/tmp/copy.db'",
        ] {
            assert!(check_select(bad).is_err(), "{bad} was let through");
        }
    }
}
