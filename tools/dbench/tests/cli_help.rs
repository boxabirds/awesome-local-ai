//! The text `dbench --help` prints is the first documentation anyone reads. These tests run the real binary and
//! check that each command is described by its own text, and that `cancel` says what it costs.

use std::process::Command;

fn help(args: &[&str]) -> String {
    let out = Command::new(env!("CARGO_BIN_EXE_dbench"))
        .args(args)
        .arg("--help")
        .output()
        .expect("run dbench");
    assert!(out.status.success());
    String::from_utf8(out.stdout).expect("utf-8 help")
}

/// The one-line summary `dbench --help` lists for a command.
fn listed_summary(command: &str) -> String {
    let top = help(&[]);
    let line = top
        .lines()
        .find(|l| l.trim_start().starts_with(&format!("{command} ")))
        .unwrap_or_else(|| panic!("`{command}` is not listed"));
    line.trim_start()[command.len()..].trim().to_string()
}

#[test]
fn collect_is_described_as_the_collector_not_as_skip_story() {
    let summary = listed_summary("collect");
    assert!(!summary.contains("PARTIAL"), "collect is described as: {summary}");
    assert!(summary.to_lowercase().contains("lake"), "collect is described as: {summary}");
}

#[test]
fn skip_story_is_described_as_ending_the_running_story_as_partial() {
    let summary = listed_summary("skip-story");
    assert!(summary.contains("PARTIAL"), "skip-story is described as: {summary:?}");
}

#[test]
fn cancel_says_recorded_stories_are_kept_and_the_same_run_id_resumes() {
    let text = help(&["cancel"]);
    assert!(text.contains("recorded"), "{text}");
    assert!(text.contains("same run id"), "{text}");
    assert!(text.contains("submit"), "{text}");
    assert!(!text.to_lowercase().contains("lost"), "{text}");
}

/// A dbench command that never asks for free space does not start CoreFoundation. Linking it for the free-space figure
/// (A-049) initialised it in every dbench process at start, 4.3 MB more resident memory (6.1 to 10.5 MB for `--help`),
/// which put the ingest's memory peak over its limit. dyld maps the framework anyway and moves it to "delayed" when
/// nothing in the program needs it; this reads dyld's own library log for that line.
/// From macOS 27.2.1 (12 Dec 2026) dyld neither maps nor names CoreFoundation for dbench, which opens it on first use
/// (collector.rs): no line names the framework at all. Either log means it was not started.
#[cfg(target_os = "macos")]
#[test]
fn a_command_that_checks_no_free_space_does_not_start_core_foundation() {
    let out = std::process::Command::new(env!("CARGO_BIN_EXE_dbench"))
        .arg("--help")
        .env("DYLD_PRINT_LIBRARIES", "1")
        .output()
        .unwrap();
    assert!(out.status.success());
    let log = String::from_utf8_lossy(&out.stderr);
    assert!(!core_foundation_started(&log), "CoreFoundation was started at launch:\n{log}");
}

/// dyld's line for a framework it mapped but did not start (macOS 26 and earlier).
const CF_DELAYED: &str = "move loaded to delayed: CoreFoundation";
/// The framework's own path, as dyld names it when it loads it. Not `libswiftCoreFoundation.dylib`, a different library.
const CF_FRAMEWORK: &str = "CoreFoundation.framework";

/// Whether a `DYLD_PRINT_LIBRARIES` log shows CoreFoundation started at launch: loaded, and not moved to delayed.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn core_foundation_started(dyld_log: &str) -> bool {
    dyld_log.contains(CF_FRAMEWORK) && !dyld_log.contains(CF_DELAYED)
}

/// The rule, on logs recorded on macOS 27.2.1: dbench `--help` (no CoreFoundation line), and a two-line C program
/// built with `-framework CoreFoundation` that uses none of it (loaded, nothing delayed). The delayed case is the line
/// the earlier macOS printed for dbench, beside the framework's path.
#[test]
fn the_core_foundation_rule_fails_a_log_where_it_was_loaded_and_not_delayed() {
    let dbench_now = "dyld[22336]: <E34E1D44-62D0-3A9C-B451-08576EB878ED> /private/tmp/dbench\n\
                      dyld[22336]: <4FF0A750-C631-3959-8C50-030C5B02A61E> /usr/lib/libiconv.2.dylib\n\
                      dyld[22336]: <DEAF2098-8EDD-3E5D-A821-F63A14D6C055> /usr/lib/libSystem.B.dylib\n";
    let linked = "dyld[28601]: <0E72BE04-5C19-3F5D-9809-94553E6A31F0> \
                  /System/Library/Frameworks/CoreFoundation.framework/Versions/A/CoreFoundation\n\
                  dyld[28601]: <9089145C-1294-3880-9DA4-A3F5CA934103> /usr/lib/swift/libswiftCoreFoundation.dylib\n";
    let delayed = format!("{linked}dyld[28601]: {CF_DELAYED}\n");
    assert!(!core_foundation_started(dbench_now));
    assert!(!core_foundation_started(&delayed));
    assert!(core_foundation_started(linked));
    assert!(!core_foundation_started("dyld[1]: <00> /usr/lib/swift/libswiftCoreFoundation.dylib\n"));
}
