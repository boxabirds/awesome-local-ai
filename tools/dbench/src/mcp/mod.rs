//! A read-only MCP server for querying dbench runs, served by the collector beside its conversation API (`POST /mcp`).
//!
//! The transport is MCP's Streamable HTTP in its plainest form: each JSON-RPC message is one POST, and each request is
//! answered with one `application/json` body. The server keeps no session and offers no event stream (a GET is 405),
//! both of which the transport allows. Hand-written rather than built on the `rmcp` SDK: four methods over the axum
//! router the collector already runs need no new crates, where the SDK's server and HTTP transport bring in about 35
//! (proc-macro and schema crates among them) to a workspace that keeps its build short (docs/20261003-rust-build-times.md).
//!
//! Read-only, always: every tool opens the warehouse (and, when it reads it, the thinking analytics `analytics.db` beside
//! it) with `mode=ro` and `query_only`, behind an authorizer that allows only reads, with a time limit and row caps
//! (`sql.rs`); the lake is only read. No tool writes, ingests, cancels or
//! holds anything.

pub mod records;
pub mod sql;
pub mod tools;

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};
use std::sync::Arc;

use crate::conversation_api::Shared;

pub const PATH: &str = "/mcp";
/// The protocol versions this server speaks, newest first. A client asking for another is offered the newest.
pub const PROTOCOL_VERSIONS: [&str; 3] = ["2025-11-25", "2025-06-18", "2025-03-26"];
pub const SERVER_NAME: &str = "dbench-collector";
/// How many tool calls may run at once; one more waits. Each holds a reader on the warehouse and may read the lake.
pub const CONCURRENT_CALLS: usize = 2;
/// A tool call is answered within this, even if a read under it hangs (the lake is a hard NFS mount).
pub const CALL_DEADLINE: std::time::Duration = std::time::Duration::from_secs(30);
/// The largest request body taken.
pub const BODY_MAX: usize = 1 << 20;

const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;

const INSTRUCTIONS: &str = "Read-only queries over dbench benchmark runs (the collector's conversation warehouse and the lake). \
Start with list_runs or series_summary. A run's score is its score of record: dbench's final re-score. The live figure its summary.md printed is shown beside it, labelled; neither is recomputed. \
Invalid runs and incomplete runs are left out of series figures by default, and each answer says what it left out. \
thinking_summary gives thinking per reply for a run or series from the thinking analytics (analytics.db). \
query_sql takes one SELECT against the warehouse, or the analytics with database = \"analytics\"; describe_schema lists the tables of either.";

fn rpc_error(id: Value, code: i64, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

fn rpc_result(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

/// A browser page on another site must not reach this through the user's network (DNS rebinding): an Origin, when
/// sent, must name the host the request was sent to.
fn origin_allowed(headers: &HeaderMap) -> bool {
    let Some(origin) = headers.get(header::ORIGIN).and_then(|o| o.to_str().ok()) else { return true };
    let host = headers.get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or("");
    let origin_host = origin.split("://").nth(1).unwrap_or("");
    !host.is_empty() && origin_host.eq_ignore_ascii_case(host)
}

pub async fn get_or_delete() -> Response {
    (StatusCode::METHOD_NOT_ALLOWED, [(header::ALLOW, "POST")], "this MCP server answers POST only: no session, no event stream").into_response()
}

pub async fn post(State(st): State<Arc<Shared>>, headers: HeaderMap, body: Bytes) -> Response {
    if !origin_allowed(&headers) {
        return (StatusCode::FORBIDDEN, Json(rpc_error(Value::Null, INVALID_REQUEST, "Origin does not match the host"))).into_response();
    }
    if body.len() > BODY_MAX {
        return (StatusCode::PAYLOAD_TOO_LARGE, Json(rpc_error(Value::Null, INVALID_REQUEST, "request too large"))).into_response();
    }
    let msg: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return (StatusCode::BAD_REQUEST, Json(rpc_error(Value::Null, PARSE_ERROR, "not JSON"))).into_response(),
    };
    let Value::Object(m) = &msg else {
        return (StatusCode::BAD_REQUEST, Json(rpc_error(Value::Null, INVALID_REQUEST, "one JSON-RPC message per request (no batches)"))).into_response();
    };
    let method = m.get("method").and_then(Value::as_str);
    let id = m.get("id").cloned();
    match (method, id) {
        // A notification, or a client's answer to a request this server never sends: accepted, nothing to say.
        (Some(_), None) | (None, Some(_)) if m.get("jsonrpc") == Some(&json!("2.0")) => StatusCode::ACCEPTED.into_response(),
        (Some(method), Some(id)) if m.get("jsonrpc") == Some(&json!("2.0")) => {
            let params = m.get("params").cloned().unwrap_or(Value::Null);
            Json(answer(&st, method, id, params).await).into_response()
        }
        _ => (StatusCode::BAD_REQUEST, Json(rpc_error(Value::Null, INVALID_REQUEST, "not a JSON-RPC 2.0 message"))).into_response(),
    }
}

async fn answer(st: &Arc<Shared>, method: &str, id: Value, params: Value) -> Value {
    match method {
        "initialize" => {
            let asked = params.get("protocolVersion").and_then(Value::as_str).unwrap_or("");
            let version = PROTOCOL_VERSIONS.iter().find(|v| **v == asked).unwrap_or(&PROTOCOL_VERSIONS[0]);
            rpc_result(
                id,
                json!({
                    "protocolVersion": version,
                    "capabilities": {"tools": {"listChanged": false}},
                    "serverInfo": {"name": SERVER_NAME, "title": "dbench runs (read-only)", "version": crate::VERSION},
                    "instructions": INSTRUCTIONS,
                }),
            )
        }
        "ping" => rpc_result(id, json!({})),
        "tools/list" => rpc_result(id, json!({"tools": tools::definitions()})),
        "tools/call" => {
            let Some(name) = params.get("name").and_then(Value::as_str).map(String::from) else {
                return rpc_error(id, INVALID_PARAMS, "tools/call needs a tool name");
            };
            let args = params.get("arguments").cloned().unwrap_or(Value::Null);
            match call_tool(st, name.clone(), args).await {
                Some(r) => rpc_result(id, r),
                None => rpc_error(id, INVALID_PARAMS, &format!("no tool {name:?}")),
            }
        }
        _ => rpc_error(id, METHOD_NOT_FOUND, &format!("method {method:?} is not offered by this server (tools only)")),
    }
}

/// A tool's result as MCP carries it: the text table and the compact JSON as text, and the JSON as structured content.
/// A refusal or a failure is a result with `isError`, so the model reads why.
async fn call_tool(st: &Arc<Shared>, name: String, args: Value) -> Option<Value> {
    if !tools::definitions().as_array()?.iter().any(|t| t["name"] == name.as_str()) {
        return None;
    }
    let refused = |why: String| json!({"content": [{"type": "text", "text": why}], "isError": true});
    let Ok(_permit) = st.mcp_calls.acquire().await else { return Some(refused("the server is stopping".into())) };
    let (db, lake) = (st.db_path.clone(), st.lake.clone());
    let work = tokio::task::spawn_blocking(move || -> Result<tools::Answer, String> {
        let conn = sql::open(&db, sql::QUERY_TIMEOUT).map_err(|e| format!("the warehouse could not be opened read-only: {e:#}"))?;
        let analytics = db.with_file_name(crate::analytics::ANALYTICS_FILE);
        tools::call(&conn, Some(&analytics), lake.as_ref(), &name, &args).unwrap_or_else(|| Err(format!("no tool {name:?}")))
    });
    Some(match tokio::time::timeout(CALL_DEADLINE, work).await {
        Ok(Ok(Ok(a))) => json!({
            "content": [{"type": "text", "text": a.text}, {"type": "text", "text": a.json.to_string()}],
            "structuredContent": a.json,
            "isError": false,
        }),
        Ok(Ok(Err(why))) => refused(why),
        Ok(Err(e)) => refused(format!("internal error: {e}")),
        Err(_) => refused(format!("no answer within {} s (the lake or the warehouse is not answering)", CALL_DEADLINE.as_secs())),
    })
}
