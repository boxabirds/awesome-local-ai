//! dbench: a small server that controls the benchmark harness on one machine,
//! plus a CLI that talks to any number of those servers.
//!
//! The server only ever runs the harness entry point of the latest harness release
//! (harness.rs; the checkout's own only with `--allow-unreleased`, before any release
//! exists), with arguments built from validated names. It never runs a shell string
//! it was sent.

pub mod analytics;
pub mod changes;
pub mod cli;
pub mod client;
pub mod collect;
pub mod collector;
pub mod conversation_api;
pub mod control;
pub mod events;
pub mod failure;
pub mod harness;
pub mod ids;
pub mod ingest;
pub mod job;
pub mod job_inputs;
pub mod label;
pub mod lake_code;
pub mod mcp;
pub mod node;
pub mod profile;
pub mod progress;
pub mod recovery;
pub mod release;
pub mod runner;
pub mod scope_collect;
pub mod scopes;
pub mod server;
pub mod service_unit;
pub mod stalls;
pub mod store;
pub mod sys;
pub mod timefmt;

pub const VERSION: &str = env!("DBENCH_VERSION");
