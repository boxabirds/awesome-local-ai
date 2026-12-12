//! Story 23 (readers.gallery), TC-70 to TC-73: the real `vidi-gallery` binary over a fixture lake, through HTTP. The checkout
//! holds no run; the lake (the private checkout's `state/`, the gallery's default) holds the runs and their code in
//! `code.git`. A spy `git` first on the PATH logs every git command the gallery runs, so the test can say it never pulls a
//! checkout and only reads the lake's code repository.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, SocketAddr, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

const NODE: &str = "node-t";
const ID_PREFIX: &str = "combinations/q/1/s/os/hw/eng-cli/benchmarks/vidi/";
const SLUG_PREFIX: &str = "q_1_s_os_hw_eng-cli_";
const START_DEADLINE: Duration = Duration::from_secs(30);

fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "init.defaultBranch=main"])
        .args(args)
        .output()
        .unwrap();
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

struct World {
    root: PathBuf,
    repo: PathBuf,
    state: PathBuf,
    home: PathBuf,
    spy_log: PathBuf,
    bin: PathBuf,
}

impl Drop for World {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

impl World {
    fn new(tag: &str) -> World {
        let root = std::env::temp_dir().join(format!("vidi-gallery-lake-it-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let repo = root.join("awesome-local-ai");
        std::fs::create_dir_all(&repo).unwrap();
        let state = root.join("awesome-local-ai-bench-private/state");
        std::fs::create_dir_all(state.join("collected")).unwrap();
        std::fs::create_dir_all(state.join("reference")).unwrap();
        git(&state, &["init", "-q", "--bare", "code.git"]);
        let home = root.join("home");
        std::fs::create_dir_all(&home).unwrap();
        // The spy: logs its arguments and working folder, then runs the real git.
        let real = String::from_utf8(Command::new("sh").args(["-c", "command -v git"]).output().unwrap().stdout).unwrap().trim().to_string();
        let bin = root.join("spy-bin");
        std::fs::create_dir_all(&bin).unwrap();
        let spy_log = root.join("git-calls.log");
        std::fs::write(bin.join("git"), format!("#!/bin/sh\nprintf '%s | %s\\n' \"$PWD\" \"$*\" >> '{}'\nexec '{real}' \"$@\"\n", spy_log.display())).unwrap();
        Command::new("chmod").arg("+x").arg(bin.join("git")).status().unwrap();
        World { root, repo, state, home, spy_log, bin }
    }

    /// A run in the lake: run.json, metrics.json naming each story's commit, and (unless `code` is false) its code in code.git,
    /// one commit per story adding `story-NN.txt`, with the story refs dbench makes.
    fn add_run(&self, name: &str, stories: &[u64], code: bool) -> PathBuf {
        self.add_run_with(name, stories, code, &[])
    }

    /// The same, with these files (name, contents) in the run's code.
    fn add_run_with(&self, name: &str, stories: &[u64], code: bool, files: &[(&str, &str)]) -> PathBuf {
        let id = format!("{ID_PREFIX}{name}");
        let src = self.root.join("src").join(name);
        std::fs::create_dir_all(&src).unwrap();
        git(&src, &["init", "-q"]);
        for (file, text) in files {
            std::fs::write(src.join(file), text).unwrap();
        }
        let mut commits = serde_json::Map::new();
        for &s in stories {
            std::fs::write(src.join(format!("story-{s:02}.txt")), format!("{s}\n")).unwrap();
            git(&src, &["add", "-A"]);
            git(&src, &["commit", "-q", "-m", &format!("story {s}")]);
            commits.insert(s.to_string(), serde_json::json!({"commit": git(&src, &["rev-parse", "HEAD"])}));
        }
        let run = self.state.join("collected").join(NODE).join(&id);
        std::fs::create_dir_all(&run).unwrap();
        std::fs::write(run.join("run.json"), r#"{"pack_version": "vidi-v2.0-pre2"}"#).unwrap();
        std::fs::write(run.join("metrics.json"), serde_json::json!({"stories": commits}).to_string()).unwrap();
        if code {
            let code_repo = self.state.join("code.git");
            let prefix = format!("refs/runs/{NODE}/{id}");
            git(&code_repo, &["fetch", "-q", "--no-tags", src.to_str().unwrap(), &format!("+refs/heads/*:{prefix}/heads/*")]);
            for (s, c) in &commits {
                let n: u64 = s.parse().unwrap();
                git(&code_repo, &["update-ref", &format!("{prefix}/story/{n:02}"), c["commit"].as_str().unwrap()]);
            }
        }
        run
    }
}

struct Gallery {
    child: Child,
    port: u16,
}

impl Drop for Gallery {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Starts the gallery on a port the system picks and reads it from the gallery's first line.
fn start(w: &World) -> Gallery {
    start_with(w, &[])
}

fn start_with(w: &World, extra: &[&str]) -> Gallery {
    let path = format!("{}:{}", w.bin.display(), std::env::var("PATH").unwrap_or_default());
    let mut child = Command::new(env!("CARGO_BIN_EXE_vidi-gallery"))
        .arg("--repo")
        .arg(&w.repo)
        .args(["--port", "0"])
        .args(extra)
        .env("HOME", &w.home)
        .env("PATH", path)
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .unwrap();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    let mut g = Gallery { child, port: 0 };
    let started = Instant::now();
    loop {
        let mut line = String::new();
        assert_ne!(out.read_line(&mut line).unwrap(), 0, "the gallery ended before it said where it listens");
        if let Some(rest) = line.strip_prefix("vidi-gallery: http://") {
            g.port = rest.split('/').next().and_then(|a| a.parse::<SocketAddr>().ok()).expect("an address").port();
        }
        if line.starts_with("story review: ") {
            break;
        }
        assert!(started.elapsed() < START_DEADLINE, "the gallery did not start");
    }
    std::thread::spawn(move || {
        let mut sink = String::new();
        let _ = out.read_to_string(&mut sink);
    });
    g
}

fn request(port: u16, method: &str, path: &str) -> (u16, serde_json::Value) {
    let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(s, "{method} {path} HTTP/1.0\r\nContent-Length: 0\r\n\r\n").unwrap();
    let mut raw = String::new();
    s.read_to_string(&mut raw).unwrap();
    let status = raw.split_whitespace().nth(1).unwrap().parse().unwrap();
    let body = raw.split_once("\r\n\r\n").map(|(_, b)| b.to_string()).unwrap_or_default();
    (status, serde_json::from_str(&body).unwrap_or(serde_json::Value::Null))
}

/// Whether the system's socket table shows a TCP listener on `port` bound to every address (0.0.0.0 or ::), and
/// none bound to one address only. Read with `lsof` (macOS, most Linux) or else `ss` (Linux): the table, not a
/// connection, so it needs no permission to reach this machine's network address.
fn listens_on_every_address(port: u16) -> bool {
    let lsof = Command::new("lsof").args(["-nP", &format!("-iTCP:{port}"), "-sTCP:LISTEN"]).output();
    let rows: Vec<String> = match lsof {
        Ok(out) => String::from_utf8_lossy(&out.stdout)
            .lines()
            .skip(1)
            .filter_map(|l| l.split_whitespace().rev().nth(1).map(str::to_string))
            .collect(),
        Err(_) => {
            let out = Command::new("ss").args(["-Hltn", &format!("sport = :{port}")]).output().expect("neither lsof nor ss");
            String::from_utf8_lossy(&out.stdout).lines().filter_map(|l| l.split_whitespace().nth(3).map(str::to_string)).collect()
        }
    };
    let every = [format!("*:{port}"), format!("0.0.0.0:{port}"), format!("[::]:{port}")];
    !rows.is_empty() && rows.iter().all(|a| every.contains(a))
}

/// This machine's address on its network. Connecting a UDP socket sends nothing: it only picks the route.
fn network_address() -> IpAddr {
    let s = UdpSocket::bind("0.0.0.0:0").unwrap();
    s.connect(("192.0.2.1", 9)).unwrap(); // an address reserved for documentation
    let ip = s.local_addr().unwrap().ip();
    assert!(!ip.is_loopback() && !ip.is_unspecified(), "this test needs the machine to have a network address, found {ip}");
    ip
}

/// Every gallery gives its first build the same ports, so tests that start a build's server take turns.
static BUILD_PORTS: Mutex<()> = Mutex::new(());

fn own_the_build_ports() -> MutexGuard<'static, ()> {
    BUILD_PORTS.lock().unwrap_or_else(PoisonError::into_inner)
}

/// An `npm` that installs and builds nothing, and an `npx wrangler dev` that serves the checkout on the port it is given.
fn fake_node(w: &World) {
    let npm = "#!/bin/sh\n[ \"$1\" = ci ] && mkdir -p node_modules\nexit 0\n";
    let npx = "#!/bin/sh\nwhile [ $# -gt 0 ]; do [ \"$1\" = --port ] && port=$2; shift; done\nexec python3 -m http.server \"$port\" --bind 127.0.0.1\n";
    for (name, text) in [("npm", npm), ("npx", npx)] {
        std::fs::write(w.bin.join(name), text).unwrap();
        Command::new("chmod").arg("+x").arg(w.bin.join(name)).status().unwrap();
    }
}

/// An `npm` whose `run build` fails and whose `exec -c <command>` ends with `exec_status`; every call is logged.
fn failing_build(w: &World, exec_status: i32) -> PathBuf {
    fake_node(w);
    let log = w.root.join("npm-calls.log");
    let npm = format!(
        "#!/bin/sh\nprintf '%s\\n' \"$*\" >> '{}'\ncase \"$1\" in\n  ci) mkdir -p node_modules ;;\n  run) echo \"error TS2339: Property 'style' does not exist\"; exit 2 ;;\n  exec) exit {exec_status} ;;\nesac\n",
        log.display()
    );
    std::fs::write(w.bin.join("npm"), npm).unwrap();
    log
}

/// Opens a run whose package.json has this build command, with an npm that fails `run build`: the build's state, its
/// page if it is running, and the npm calls.
fn open_failing(tag: &str, build: &str, exec_status: i32) -> (serde_json::Value, Option<String>, String) {
    let _ports = own_the_build_ports();
    let w = World::new(tag);
    let package = serde_json::json!({ "scripts": { "build": build } }).to_string();
    w.add_run_with("built", &[1], true, &[("package.json", &package)]);
    let log = failing_build(&w, exec_status);
    let g = start(&w);
    let slug = format!("{SLUG_PREFIX}built");
    let state = opened(g.port, &slug);
    let page = state["port"].as_u64().map(|p| {
        let mut s = TcpStream::connect(("127.0.0.1", p as u16)).expect("the build's port");
        write!(s, "GET / HTTP/1.0\r\n\r\n").unwrap();
        let mut raw = String::new();
        s.read_to_string(&mut raw).unwrap();
        raw
    });
    // stopped before anything is asserted, so a failure leaves no server holding its port
    let _ = request(g.port, "POST", &format!("/api/stop/{slug}"));
    (state, page, std::fs::read_to_string(log).unwrap_or_default())
}

const NOTE: &str = "built without the type check";

// 26 Nov 2026: a build whose agent-written test file failed the type check could not be opened at all
#[test]
fn a_build_whose_type_check_fails_is_built_without_it_and_says_so() {
    let (state, page, calls) = open_failing("untyped", "tsc --noEmit && tsc -p tsconfig.worker.json && vite build", 0);
    assert_eq!(state["state"], "running", "{state}");
    assert!(page.as_deref().is_some_and(|p| p.contains(NOTE)), "{page:?}");
    assert!(calls.lines().any(|c| c == "exec -c vite build"), "{calls}");
}

#[test]
fn a_build_that_also_fails_without_the_type_check_reports_the_first_failure() {
    let (state, _, _) = open_failing("untyped-bad", "tsc --noEmit && vite build", 1);
    assert_eq!(state["state"], "failed", "{state}");
    assert!(state["error"].as_str().is_some_and(|e| e.contains("TS2339")), "{state}");
}

#[test]
fn a_failed_build_with_no_type_check_is_not_retried() {
    let (state, _, calls) = open_failing("plain-bad", "vite build", 0);
    assert_eq!(state["state"], "failed", "{state}");
    assert!(!calls.contains("exec"), "{calls}");
}

/// More install output than the gallery quotes in an error, so the conflict's code is not in the quoted tail.
const LONG_OUTPUT_BYTES: usize = 4000;
const PEER_NOTE: &str = "installed without the peer check";

/// An `npm` whose plain `ci` fails with `code`, and whose `ci --legacy-peer-deps` ends with `legacy_status`; every call
/// is logged. Everything else succeeds.
fn conflicting_install(w: &World, code: &str, legacy_status: i32) -> PathBuf {
    fake_node(w);
    let log = w.root.join("npm-calls.log");
    let npm = format!(
        "#!/bin/sh\nprintf '%s\\n' \"$*\" >> '{}'\n[ \"$1\" = ci ] || exit 0\ncase \"$*\" in\n  *--legacy-peer-deps*) [ {legacy_status} = 0 ] && mkdir -p node_modules; echo 'second failure'; exit {legacy_status} ;;\nesac\necho 'npm error code {code}'\nprintf '%{LONG_OUTPUT_BYTES}s\\n' end\nexit 1\n",
        log.display()
    );
    std::fs::write(w.bin.join("npm"), npm).unwrap();
    log
}

fn page_of(state: &serde_json::Value) -> String {
    let port = state["port"].as_u64().unwrap_or_else(|| panic!("not running: {state}"));
    let mut s = TcpStream::connect(("127.0.0.1", port as u16)).expect("the build's port");
    write!(s, "GET / HTTP/1.0\r\n\r\n").unwrap();
    let mut raw = String::new();
    s.read_to_string(&mut raw).unwrap();
    raw
}

/// Everything the story review asks of a run: a scope in the checkout, all its stories finished, and a final score.
fn make_reviewable(w: &World, run: &Path, stories: &[u64]) {
    let scope = w.repo.join("benchmarks/vidi/scope");
    std::fs::create_dir_all(&scope).unwrap();
    std::fs::write(scope.join("canvas.json"), serde_json::json!({"stories": stories}).to_string()).unwrap();
    let mut metrics: serde_json::Value = serde_json::from_slice(&std::fs::read(run.join("metrics.json")).unwrap()).unwrap();
    for story in stories {
        metrics["stories"][story.to_string()]["finished"] = serde_json::json!(1.0);
    }
    std::fs::write(run.join("metrics.json"), metrics.to_string()).unwrap();
    std::fs::write(run.join("run-status.json"), r#"{"state": "finished"}"#).unwrap();
    std::fs::write(run.join("accept-final-summary.json"), r#"{"passed": 3, "total": 4}"#).unwrap();
    // the story review compares one spec family, taken from the private checkout's latest tag
    let private = w.root.join("awesome-local-ai-bench-private");
    git(&private, &["init", "-q"]);
    git(&private, &["commit", "-q", "--allow-empty", "-m", "pack"]);
    git(&private, &["tag", "vidi-v2.0"]);
}

/// Opens a run's final build with such an npm: the build's state, its page if it is running, and the npm calls.
fn open_conflicting(tag: &str, code: &str, legacy_status: i32) -> (serde_json::Value, Option<String>, String) {
    let _ports = own_the_build_ports();
    let w = World::new(tag);
    w.add_run("built", &[1], true);
    let log = conflicting_install(&w, code, legacy_status);
    let g = start(&w);
    let slug = format!("{SLUG_PREFIX}built");
    let state = opened(g.port, &slug);
    let page = state["port"].is_u64().then(|| page_of(&state));
    let _ = request(g.port, "POST", &format!("/api/stop/{slug}"));
    (state, page, std::fs::read_to_string(log).unwrap_or_default())
}

// 27 Nov 2026: builds whose agent-written dependencies conflict could not be opened at all
#[test]
fn a_build_with_conflicting_dependencies_is_installed_without_the_peer_check_and_says_so() {
    let (state, page, calls) = open_conflicting("peers", "ERESOLVE", 0);
    assert_eq!(state["state"], "running", "{state}");
    assert!(page.as_deref().is_some_and(|p| p.contains(PEER_NOTE)), "{page:?}");
    assert!(calls.lines().any(|c| c == "ci --ignore-scripts --no-audit --no-fund --legacy-peer-deps"), "{calls}");
}

#[test]
fn conflicting_dependencies_that_also_fail_without_the_peer_check_report_the_first_failure() {
    let (state, _, _) = open_conflicting("peers-bad", "ERESOLVE", 1);
    assert_eq!(state["state"], "failed", "{state}");
    assert!(state["error"].as_str().is_some_and(|e| !e.contains("second failure")), "{state}");
}

#[test]
fn an_install_that_fails_for_another_reason_is_not_retried() {
    let (state, _, calls) = open_conflicting("no-registry", "E404", 0);
    assert_eq!(state["state"], "failed", "{state}");
    assert!(!calls.contains("legacy"), "{calls}");
}

#[test]
fn a_story_build_cloned_from_a_store_installed_without_the_peer_check_says_so_too() {
    let _ports = own_the_build_ports();
    let w = World::new("peers-stories");
    make_reviewable(&w, &w.add_run("built", &[1, 2], true), &[1, 2]);
    let log = conflicting_install(&w, "ERESOLVE", 0);
    let g = start(&w);
    let pages: Vec<String> = [1, 2]
        .iter()
        .map(|story| {
            let (status, v) = request(g.port, "POST", &format!("/api/review/open/{story}/0"));
            assert_eq!(status, 200, "{v}");
            let slug = format!("{SLUG_PREFIX}built@{story:02}");
            let started = Instant::now();
            let state = loop {
                let (_, all) = request(g.port, "GET", "/api/status");
                if all[&slug]["state"] != "preparing" || started.elapsed() > START_DEADLINE {
                    break all[&slug].clone();
                }
                std::thread::sleep(Duration::from_millis(100));
            };
            let page = page_of(&state);
            let _ = request(g.port, "POST", &format!("/api/stop/{slug}"));
            page
        })
        .collect();
    let calls = std::fs::read_to_string(log).unwrap_or_default();
    assert!(pages.iter().all(|p| p.contains(PEER_NOTE)), "{pages:?}");
    assert_eq!(calls.lines().filter(|c| c.contains("legacy")).count(), 1, "the second story reuses the first one's store: {calls}");
}

/// Opens `slug` and waits for its server: the build's state once it is no longer being prepared.
fn opened(port: u16, slug: &str) -> serde_json::Value {
    let (status, v) = request(port, "POST", &format!("/api/open/{slug}"));
    assert_eq!(status, 200, "{v}");
    let started = Instant::now();
    loop {
        let (_, all) = request(port, "GET", "/api/status");
        if all[slug]["state"] != "preparing" || started.elapsed() > START_DEADLINE {
            return all[slug].clone();
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

#[test]
fn bound_to_every_address_an_opened_build_listens_on_every_address_with_its_banner() {
    let _ports = own_the_build_ports();
    let w = World::new("bind-build");
    w.add_run("built", &[1], true);
    fake_node(&w);
    let g = start_with(&w, &["--bind", "0.0.0.0"]);
    let slug = format!("{SLUG_PREFIX}built");
    let state = opened(g.port, &slug);
    let found = state["port"].as_u64().map(|p| {
        let every = listens_on_every_address(p as u16);
        let page = (|| {
            let mut s = TcpStream::connect(("127.0.0.1", p as u16))?;
            write!(s, "GET / HTTP/1.0\r\n\r\n")?;
            let mut raw = String::new();
            s.read_to_string(&mut raw)?;
            std::io::Result::Ok(raw)
        })();
        (every, page)
    });
    // stopped before anything is asserted, so a failure leaves no server holding its port
    let _ = request(g.port, "POST", &format!("/api/stop/{slug}"));
    assert_eq!(state["state"], "running", "{state}");
    let (every, page) = found.unwrap_or_else(|| panic!("a running build says which port it is on: {state}"));
    assert!(every, "the build's port is not bound to every address");
    let page = page.expect("the build's port on 127.0.0.1");
    assert!(page.contains("vidi-gallery-banner"), "{page:.300}");
}

/// The same reached over this machine's network address. Ignored by default: on macOS (seen on 27.2.1, 12 Dec 2026)
/// Local Network privacy keeps a freshly built, unsigned binary from accepting a connection to that address until
/// someone allows it, so the test hangs. Run it with `--ignored` on Linux, or on a Mac after allowing the binary.
#[test]
#[ignore = "needs Local Network permission on macOS; run with --ignored on Linux"]
fn bound_to_every_address_an_opened_build_answers_on_the_network_with_its_banner() {
    let _ports = own_the_build_ports();
    let w = World::new("bind-build");
    w.add_run("built", &[1], true);
    fake_node(&w);
    let g = start_with(&w, &["--bind", "0.0.0.0"]);
    let slug = format!("{SLUG_PREFIX}built");
    let state = opened(g.port, &slug);
    let page = state["port"].as_u64().map(|p| {
        let mut s = TcpStream::connect((network_address(), p as u16))?;
        write!(s, "GET / HTTP/1.0\r\n\r\n")?;
        let mut raw = String::new();
        s.read_to_string(&mut raw)?;
        std::io::Result::Ok(raw)
    });
    // stopped before anything is asserted, so a failure leaves no server holding its port
    let _ = request(g.port, "POST", &format!("/api/stop/{slug}"));
    assert_eq!(state["state"], "running", "{state}");
    let page = page.unwrap_or_else(|| panic!("a running build says which port it is on: {state}")).expect("the build's port on the network address");
    assert!(page.contains("vidi-gallery-banner"), "{page:.300}");
}

#[test]
fn the_gallery_lists_opens_and_scores_runs_from_the_lake_and_never_pulls_a_checkout() {
    let w = World::new("lake");
    let built = w.add_run("built", &[1, 2, 3], true);
    // TC-72: the full held-out result is in the lake copy only; there is no private copy of the run anywhere
    std::fs::create_dir_all(built.join("stories/03")).unwrap();
    std::fs::write(built.join("stories/03/accept.json"), r#"{"passed": 9, "total": 12, "tests": []}"#).unwrap();
    // TC-73: a record whose code is not in the lake; it keeps a bundle file, which is not code
    let uncoded = w.add_run("uncoded", &[1], false);
    std::fs::create_dir_all(uncoded.join("workspace")).unwrap();
    std::fs::write(uncoded.join("workspace.bundle"), "not code").unwrap();
    let g = start(&w);

    // TC-70: the list is the lake's runs; the checkout holds none
    assert!(std::fs::read_dir(&w.repo).unwrap().next().is_none(), "the checkout is empty");
    let (status, v) = request(g.port, "GET", "/api/runs");
    assert_eq!(status, 200, "{v}");
    let runs = v["runs"].as_array().unwrap();
    let names: Vec<&str> = runs.iter().map(|r| r["run"].as_str().unwrap()).collect();
    assert_eq!(names, ["built", "uncoded"]);
    let built_run = &runs[0];
    assert_eq!((built_run["has_history"].as_bool(), built_run["score"]["passed"].as_u64(), built_run["score"]["total"].as_u64()),
               (Some(true), Some(9), Some(12)), "TC-72: the score from the lake copy's held-out result");
    assert_eq!(runs[1]["has_history"].as_bool(), Some(false), "TC-73: no code in the lake");

    // TC-71: opening the run checks out its last story, 3, equal to code.git at story/03
    let slug = format!("{SLUG_PREFIX}built");
    let (status, v) = request(g.port, "POST", &format!("/api/open/{slug}"));
    assert_eq!(status, 200, "{v}");
    let checkout = w.home.join(".cache/awesome-local-ai/vidi-gallery/checkouts").join(format!("{slug}@03"));
    let story_3 = git(&w.state.join("code.git"), &["rev-parse", &format!("refs/runs/{NODE}/{ID_PREFIX}built/story/03")]);
    assert_eq!(git(&checkout, &["rev-parse", "HEAD"]), story_3);
    assert_eq!(git(&checkout, &["status", "--porcelain"]), "", "the files are that commit's");
    assert!(checkout.join("story-03.txt").is_file());
    let _ = request(g.port, "POST", &format!("/api/stop/{slug}"));

    // TC-73: the run without code opens its hand-built folder, never the bundle
    let (status, v) = request(g.port, "POST", &format!("/api/open/{SLUG_PREFIX}uncoded"));
    assert_eq!(status, 200, "{v}");
    let _ = request(g.port, "POST", &format!("/api/stop/{SLUG_PREFIX}uncoded"));
    drop(g);

    // No pull, no fetch from a remote, nothing run in the checkout: git ran only on the lake's code repository and the
    // working copies made from it (and `describe` in the private checkout, for the pack version).
    let calls = std::fs::read_to_string(&w.spy_log).unwrap_or_default();
    assert!(!calls.is_empty(), "the spy saw the checkout being made");
    let repo = w.repo.canonicalize().unwrap();
    for call in calls.lines() {
        assert!(!call.contains(" pull") && !call.contains("ls-files"), "{call}");
        // the checkout's path as a whole path, not as the prefix of `awesome-local-ai-bench-private`
        let on_checkout = [repo.display().to_string(), w.repo.display().to_string()]
            .iter()
            .any(|r| call.split([' ', '|']).any(|word| word == r || word.starts_with(&format!("{r}/"))));
        assert!(!on_checkout, "git ran on the checkout: {call}");
        assert!(!call.contains("workspace.bundle"), "a bundle was read: {call}");
    }
    assert!(calls.lines().any(|c| c.contains("code.git")), "the code came from the lake's code repository: {calls}");
}
