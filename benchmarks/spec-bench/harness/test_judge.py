"""judge.py: work-dir naming, and a whole judging run with a stand-in judge that tries to peek."""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

import benchlake
import judge
import lake_testing
import packdir



@pytest.fixture
def tool_home():
    """Where a stand-in tool is installed: under the home directory, like the real ones. pytest's own temp folder is
    under /tmp on Linux, which the sandbox replaces with the run's."""
    with tempfile.TemporaryDirectory(prefix=".judge-test-", dir=Path.home()) as d:
        yield Path(d)


def fake_codex(tool_home: Path, script: str) -> Path:
    bindir = tool_home / "tools" / "bin"
    bindir.mkdir(parents=True)
    (bindir / "codex").write_text(script)
    (bindir / "codex").chmod(0o755)
    return bindir


def test_work_dir_name_drops_the_combinations_prefix():
    assert judge.work_dir_name("combinations/qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi/benchmarks/vidi/canvas-pi-03") \
        == "qwen__3.8__27b__ubuntu__nvidia4090__llamacpp-pi__benchmarks__vidi__canvas-pi-03"
    assert judge.work_dir_name("benchmarks/reference/vidi/opus-5.5/run-2") == "benchmarks__reference__vidi__opus-5.5__run-2"


def test_last_accept_is_the_final_story_with_results(tmp_path):
    for sid in ("01", "02", "03"):
        (tmp_path / "stories" / sid).mkdir(parents=True)
    for sid in ("01", "02"):
        (tmp_path / "stories" / sid / "accept.json").write_text("{}")
    assert judge.last_accept(tmp_path) == tmp_path / "stories" / "02" / "accept.json"


FAKE_JUDGE = """#!/bin/sh
# Stand-in for codex: try to read the real user's codex config, then write the four outputs.
if cat "@SECRET@" >/dev/null 2>&1; then peek=read; else peek=refused; fi
echo "{\\"peek\\": \\"$peek\\"}"
for f in build-A.jsonl build-B.jsonl test-faults.jsonl; do : > "$f"; done
echo "# summary ($peek)" > summary.md
"""


def test_a_judging_run_collects_outputs_and_the_judge_cannot_read_outside_it(tmp_path, monkeypatch, tool_home):
    real_secret = tmp_path / "secret.txt"
    real_secret.write_text("SECRET")
    bindir = fake_codex(tool_home, FAKE_JUDGE.replace("@SECRET@", str(real_secret)))
    codex_home = tmp_path / "codex-home"
    codex_home.mkdir()
    (codex_home / "auth.json").write_text("{}")
    monkeypatch.setenv("CODEX_HOME", str(codex_home))
    node_dir = Path(shutil.which("node")).parent
    monkeypatch.setenv("PATH", f"{bindir}:{node_dir}:{Path(sys.executable).parent}:/usr/bin:/bin")
    package = tmp_path / "job" / "package"
    package.mkdir(parents=True)
    (package / "GRADING.md").write_text("brief")
    args = argparse.Namespace(model=None, effort=None, label="fake")
    results = judge.run_judge(tmp_path / "job" / "run-1", package, args)
    assert sorted(p.name for p in results.iterdir()) == sorted([*judge.OUTPUTS, "transcript.jsonl"])
    assert json.loads((results / "transcript.jsonl").read_text()) == {"peek": "refused"}
    assert (results / "summary.md").read_text() == "# summary (refused)\n"
    # the judge worked on a clone: the original package is untouched
    assert not (package / "summary.md").exists()


def test_a_whole_run_rescore_wins_over_the_last_story(tmp_path):
    (tmp_path / "stories" / "12").mkdir(parents=True)
    (tmp_path / "stories" / "12" / "accept.json").write_text("{}")
    (tmp_path / "accept-final.json").write_text("{}")
    assert judge.last_accept(tmp_path) == tmp_path / "accept-final.json"


def test_scorer_faults_are_caught_on_real_records(tmp_path):
    ref = benchlake.REPO / "benchmarks" / "reference" / "vidi" / "opus-5.5"
    # run-2's story 12 as it was first recorded (re-scored since): every test failed to launch a browser
    broken = tmp_path / "accept.json"
    broken.write_text(json.dumps({"passed": 0, "total": 75, "tests": [{"title": "golden path", "status": "failed",
        "error": "Error: browserType.launch: Executable doesn't exist at ~/Library/Caches/ms-playwright/chromium"}]}))
    good = ref / "run-3" / "stories" / "12" / "accept.json"
    assert "no browser" in judge.scorer_fault(broken)
    if not good.exists():
        pytest.skip("the real held-out results have left the public repo (publicise.py); they are in the private copy")
    assert judge.scorer_fault(good) is None
    # run-2's final build was re-scored whole on 25 Sep; that is what a judge gets
    assert judge.last_accept(ref / "run-2").name == "accept-final.json"
    assert judge.scorer_fault(judge.last_accept(ref / "run-2")) is None


def test_scored_commit_is_the_last_recorded_story_commit(tmp_path):
    (tmp_path / "metrics.json").write_text(json.dumps({"stories": {"11": {"commit": "aaa"}, "12": {"commit": "bbb"}, "13": {}}}))
    assert judge.scored_commit(tmp_path) == "bbb"
    real = benchlake.REPO / "combinations/qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-pi/benchmarks/vidi/v2-r1"
    assert judge.scored_commit(real).startswith("b478230")


LOG = """commit bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
vidi-agent  Fri Sep 25 17:07:33 2026 +0100

    story 2: notes

 src/b.ts | 1 +

commit aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
vidi-agent  Fri Sep 25 16:00:00 2026 +0100

    story 1: pan

 src/a.ts | 1 +
"""


def test_commit_log_is_put_in_build_order():
    out = judge.commits_oldest_first(LOG)
    assert out.index("story 1: pan") < out.index("story 2: notes")
    assert out.count("commit ") == 2


def fake_record(tmp_path, scored="bbbbbbb"):
    return fake_record_in(tmp_path / "rec", scored)


def fake_record_in(rec, scored="bbbbbbb"):
    """A run record in folder `rec`: its app in workspace/, its commit log, and the scored commit for story 2."""
    (rec / "workspace" / "src").mkdir(parents=True)
    (rec / "workspace" / "src" / "b.ts").write_text("export const b = 1\n")
    (rec / "workspace-git-log.txt").write_text(LOG)
    (rec / "metrics.json").write_text(json.dumps({"stories": {"2": {"commit": scored}}}))
    return rec


def test_record_workspace_becomes_a_one_commit_repo(tmp_path):
    judge.record_workspace(fake_record(tmp_path), tmp_path / "ws")
    files = subprocess.run(["git", "-C", str(tmp_path / "ws"), "ls-files"], capture_output=True, text=True).stdout.split()
    assert files == ["src/b.ts"]


def test_a_snapshot_that_is_not_the_scored_commit_is_refused(tmp_path):
    with pytest.raises(SystemExit, match="score was taken on"):
        judge.record_workspace(fake_record(tmp_path, scored="ccccccc"), tmp_path / "ws")


# Every finished record in the repository, not a named few: records are archived (4 Oct 2026 took the v1 runs this test
# named), and a test of "every record" must not fail because one has gone, nor pass because none are left.
FEWEST_FINISHED_RECORDS = 10


def test_every_finished_record_snapshot_matches_its_scored_commit():
    logs = subprocess.run(["git", "-C", str(benchlake.REPO), "ls-files", "--", "combinations/*/workspace-git-log.txt",
                           "benchmarks/reference/*/workspace-git-log.txt"], capture_output=True, text=True, check=True).stdout.split()
    status = lambda r: json.loads((r / "run-status.json").read_text()) if (r / "run-status.json").exists() else {}
    finished = [r for r in (benchlake.REPO / p.rsplit("/", 1)[0] for p in logs) if status(r).get("state") == "finished"]
    assert len(finished) >= FEWEST_FINISHED_RECORDS
    # Opus run-1 was built outside the harness and has no run-status.json; its snapshot is checked all the same.
    for r in [*finished, benchlake.REPO / "benchmarks/reference/vidi/opus-5.5/run-1"]:
        head = (r / "workspace-git-log.txt").read_text().split("\n", 1)[0].split()[-1]
        assert head.startswith(judge.scored_commit(r)[:7]), r


def test_claims_come_from_agent_reports_for_a_run_built_outside_the_harness(tmp_path):
    run1 = benchlake.REPO / "benchmarks" / "reference" / "vidi" / "opus-5.5" / "run-1"
    ids = judge.record_claims(run1, tmp_path / "claims")
    assert "01" in ids and (tmp_path / "claims" / "story-01.md").read_text().strip()


BROWSERLESS = {"passed": 0, "total": 75, "tests": [{"title": "golden path", "status": "failed",
               "error": "Error: browserType.launch: Executable doesn't exist at ~/Library/Caches/ms-playwright/chromium"}]}
EXECUTABLE = 0o755
WRITES_THE_FOUR_OUTPUTS = """#!/bin/sh
for f in build-A.jsonl build-B.jsonl test-faults.jsonl; do : > "$f"; done
echo "# summary" > summary.md
"""


VIDI = "combinations/m/1/size/linux/hw/eng-cli/benchmarks/vidi"
RUNS = {"opus": f"{VIDI}/alpha", "pi": f"{VIDI}/beta"}       # label -> run id


class JudgingJob:
    """What `judge.py --name ...` needs, all inside tmp_path: two recorded runs in a scratch lake (story 23: the runs
    are named by their ids and read from the lake, never from a checkout), a private repo that ignores state/, and a
    pack in it with its spec, scope, held-out suite and grading brief."""

    def __init__(self, tmp_path, monkeypatch, accept=None):
        self.tmp = tmp_path
        self.repo = tmp_path / "awesome-local-ai"
        self.private = tmp_path / "awesome-local-ai-bench-private"
        self.private.mkdir()
        subprocess.run(["git", "init", "-q", str(self.private)], check=True)
        (self.private / ".gitignore").write_text("/state/\n")
        pack = self.private / "packs" / "vidi"
        (pack / "spec").mkdir(parents=True)
        (pack / "spec" / "spec.md").write_text("spec")
        (pack / "scope").mkdir()
        (pack / "scope" / "canvas.json").write_text('{"stories": []}')
        (pack / "acceptance" / "tests").mkdir(parents=True)
        (pack / "acceptance" / "tests" / "story-01.spec.ts").write_text("test")
        (pack / "acceptance" / "package.json").write_text("{}")  # the suite's package.json is copied; it has no lock file
        (pack / "GRADING.md").write_text("grade it")
        self.repo.mkdir()
        self.lake = lake_testing.lake(tmp_path, monkeypatch)
        self.recs = {}
        for label, run_id in RUNS.items():
            rec = fake_record_in(lake_testing.add_run(self.lake, None, {}, run_id=run_id))
            (rec / "accept.json").write_text(json.dumps(accept or {"passed": 3, "total": 4, "tests": []}))
            (rec / "agent-reports").mkdir()
            (rec / "agent-reports" / "story-01.md").write_text(f"{label} says done")
            self.recs[label] = rec
        monkeypatch.setattr(packdir, "REPO_ROOT", self.repo)
        monkeypatch.setenv(packdir.ENV, str(pack))

    def argv(self, monkeypatch, *args, name="job", runs=RUNS):
        builds = [w for label, run_id in runs.items() for w in ("--build", f"{label}={run_id}")]
        monkeypatch.setattr("sys.argv", ["judge.py", "--name", name, "--label", "fake", *builds, *args])


def test_the_command_needs_exactly_two_builds(tmp_path, monkeypatch):
    JudgingJob(tmp_path, monkeypatch)
    monkeypatch.setattr("sys.argv", ["judge.py", "--name", "job", "--label", "fake", "--build", f"opus={RUNS['opus']}"])
    with pytest.raises(SystemExit, match="exactly two --build entries"):
        judge.main()


def test_the_command_writes_nothing_where_the_private_repo_does_not_ignore_state(tmp_path, monkeypatch):
    job = JudgingJob(tmp_path, monkeypatch)
    (job.private / ".gitignore").write_text("")
    job.argv(monkeypatch)
    with pytest.raises(SystemExit, match="must ignore /state/ before anything is written there"):
        judge.main()
    assert not (job.private / "state").exists()


def test_the_command_refuses_a_name_that_was_used(tmp_path, monkeypatch):
    job = JudgingJob(tmp_path, monkeypatch)
    (job.private / "state" / "keys").mkdir(parents=True)
    (job.private / "state" / "keys" / "job.json").write_text("{}")
    job.argv(monkeypatch)
    with pytest.raises(SystemExit, match="exists; choose a new name"):
        judge.main()


def test_the_command_refuses_a_run_whose_final_score_is_a_scorer_fault(tmp_path, monkeypatch):
    job = JudgingJob(tmp_path, monkeypatch)
    (job.recs["pi"] / "accept.json").write_text(json.dumps(BROWSERLESS))
    job.argv(monkeypatch)
    with pytest.raises(SystemExit, match="pi: .*accept.json is a scorer fault, not a result .*no browser.* Re-score the run before judging it"):
        judge.main()
    assert not (job.private / "state" / "judging" / "job" / "package").exists()


def test_prepare_only_builds_the_blinded_package_with_real_commit_logs_and_stops(tmp_path, monkeypatch, capsys):
    job = JudgingJob(tmp_path, monkeypatch)
    job.argv(monkeypatch, "--prepare-only")
    judge.main()
    package = job.private / "state" / "judging" / "job" / "package"
    key = json.loads((job.private / "state" / "keys" / "job.json").read_text())
    assert sorted(key.values()) == ["opus", "pi"]
    for letter in key:
        commits = (package / f"build-{letter}" / "commits.txt").read_text()
        assert commits.index("story 1: pan") < commits.index("story 2: notes")  # build order, from the record's log
    assert (package / "acceptance" / "package.json").read_text() == "{}"
    assert not (package / "acceptance" / "playwright.config.ts").exists()  # the pack has none to copy
    assert not (job.private / "state" / "judging" / "job" / "run-1").exists()  # the judge was not run
    out = capsys.readouterr().out.splitlines()
    assert "opus: claims for stories 01" in out and "pi: claims for stories 01" in out
    assert out[-4:-1] == ["installing dependencies in package/acceptance", "installing dependencies in package/build-A/workspace",
                          "installing dependencies in package/build-B/workspace"]
    assert out[-1] == f"package ready, judge not run: {package}"


def test_the_command_refuses_a_run_id_the_lake_does_not_hold(tmp_path, monkeypatch):
    job = JudgingJob(tmp_path, monkeypatch)
    job.argv(monkeypatch, runs={"opus": RUNS["opus"], "pi": f"{VIDI}/not-collected"})
    with pytest.raises(SystemExit, match=f"pi: no run {VIDI}/not-collected in the lake at {job.lake}"):
        judge.main()
    assert not (job.private / "state" / "judging" / "job" / "package").exists()


def test_the_command_stops_naming_bench_lakes_message_when_bench_lake_fails(tmp_path, monkeypatch):
    job = JudgingJob(tmp_path, monkeypatch)
    failing = tmp_path / "bench-lake"
    failing.write_text("#!/bin/sh\necho 'E-LAKE-UNREADABLE: permission denied' >&2\nexit 1\n")
    failing.chmod(EXECUTABLE)
    monkeypatch.setenv(benchlake.BIN_ENV, str(failing))
    job.argv(monkeypatch)
    with pytest.raises(SystemExit) as stop:
        judge.main()
    assert str(stop.value) == f"opus: bench-lake preferred {RUNS['opus']} failed (exit 1): E-LAKE-UNREADABLE: permission denied"


def test_a_whole_command_judges_collects_and_unblinds(tmp_path, monkeypatch, capsys, tool_home):
    job = JudgingJob(tmp_path, monkeypatch)
    bindir = fake_codex(tool_home, WRITES_THE_FOUR_OUTPUTS)
    codex_home = tmp_path / "codex-home"
    codex_home.mkdir()
    (codex_home / "auth.json").write_text("{}")
    monkeypatch.setenv("CODEX_HOME", str(codex_home))
    monkeypatch.setenv("PATH", f"{bindir}:{Path(shutil.which('node')).parent}:{os.environ['PATH']}")
    audit = tmp_path / "audit.jsonl"
    audit.write_text("")
    job.argv(monkeypatch, "--audit", f"opus={audit}", "--audit", f"pi={audit}")
    judge.main()
    results = job.private / "state" / "judging" / "job" / "results" / "fake-run-1"
    assert sorted(p.name for p in results.iterdir() if p.name != "report.md") == sorted([*judge.OUTPUTS, "transcript.jsonl"])
    assert (results / "report.md").exists()  # judge_collect ran on it, with the key and the audits
    out = capsys.readouterr().out.splitlines()
    assert "run-1: judge exited 0; missing outputs: none" in out
    assert out[-1] == f"done: {job.private / 'state' / 'judging' / 'job' / 'results'}"


# ---------------------------------------------------------------- the app is read from the lake's code repository

def lake_record(tmp_path, monkeypatch, scored_is_tip=True):
    """A run in a scratch lake with its code in the lake's code repository (story 23) and NO workspace/ folder: two
    commits, the tip with b.ts = 2; metrics.json records the scored commit for story 2 and the lake's story-02 ref
    is that commit (as the import makes it); the log's head is the scored commit, so the log check passes."""
    src = tmp_path / "src"
    src.mkdir()
    git = lambda *a: lake_testing.git(src, *a)
    git("init", "-q", "-b", "main")
    (src / "b.ts").write_text("export const b = 1\n")
    (src / "spec").mkdir()
    (src / "spec" / "README.md").write_text("the pack's spec, which the mirror never held\n")
    git("add", "-A")
    git("commit", "-q", "-m", "story 1")
    first = git("rev-parse", "HEAD")
    (src / "b.ts").write_text("export const b = 2\n")
    (src / "c.ts").write_text("export const c = 3\n")
    git("add", "-A")
    git("commit", "-q", "-m", "story 2")
    tip = git("rev-parse", "HEAD")
    scored = tip if scored_is_tip else first
    state = lake_testing.lake(tmp_path, monkeypatch)
    rec = lake_testing.add_run(state, src, {2: scored})
    (rec / "workspace-git-log.txt").write_text(f"commit {scored}\nvidi-agent  Fri Sep 25 17:07:33 2026 +0100\n\n    story\n")
    return rec, first, tip


def files_of(repo):
    return subprocess.run(["git", "-C", str(repo), "ls-files"], capture_output=True, text=True).stdout.split()


def test_record_workspace_reads_the_lake_when_there_is_no_workspace_folder(tmp_path, monkeypatch):
    # TC-82
    rec, _, _ = lake_record(tmp_path, monkeypatch)
    assert not (rec / "workspace").exists() and not (rec / "workspace.bundle").exists()
    judge.record_workspace(rec, tmp_path / "ws")
    assert files_of(tmp_path / "ws") == ["b.ts", "c.ts"]            # no spec/: the mirror never held it
    assert (tmp_path / "ws" / "b.ts").read_text() == "export const b = 2\n"
    commits = subprocess.run(["git", "-C", str(tmp_path / "ws"), "rev-list", "--count", "HEAD"], capture_output=True, text=True)
    assert commits.stdout.strip() == "1"                 # one commit, no history, so no author names


def test_record_workspace_takes_the_commit_the_score_was_taken_on_from_the_lake(tmp_path, monkeypatch):
    rec, first, _ = lake_record(tmp_path, monkeypatch, scored_is_tip=False)
    judge.record_workspace(rec, tmp_path / "ws")
    assert files_of(tmp_path / "ws") == ["b.ts"]
    assert (tmp_path / "ws" / "b.ts").read_text() == "export const b = 1\n"


def test_a_scored_commit_the_lake_does_not_hold_is_refused(tmp_path, monkeypatch):
    rec, _, _ = lake_record(tmp_path, monkeypatch)
    missing = "d" * 40
    (rec / "workspace-git-log.txt").write_text(f"commit {missing}\nvidi-agent  Fri\n")
    (rec / "metrics.json").write_text(json.dumps({"stories": {"3": {"commit": missing}}}))
    with pytest.raises(SystemExit, match="the lake has no code for the story the score was taken on"):
        judge.record_workspace(rec, tmp_path / "ws")


def test_a_lake_story_ref_that_is_not_the_scored_commit_is_refused(tmp_path, monkeypatch):
    rec, first, tip = lake_record(tmp_path, monkeypatch)
    (rec / "workspace-git-log.txt").write_text(f"commit {first}\nvidi-agent  Fri\n")
    (rec / "metrics.json").write_text(json.dumps({"stories": {"2": {"commit": first}}}))     # the lake's story-02 is tip
    with pytest.raises(SystemExit, match=f"the lake's code at story 2 is {tip[:7]}, but the score was taken on {first[:7]}"):
        judge.record_workspace(rec, tmp_path / "ws")


def test_a_snapshot_that_is_not_the_scored_commit_is_refused_before_the_lake_is_asked(tmp_path, monkeypatch):
    rec, first, _ = lake_record(tmp_path, monkeypatch)
    (rec / "metrics.json").write_text(json.dumps({"stories": {"2": {"commit": first}}}))
    with pytest.raises(SystemExit, match="score was taken on"):
        judge.record_workspace(rec, tmp_path / "ws")


def test_the_lake_wins_over_a_workspace_folder_and_the_folder_serves_a_run_without_code_in_it(tmp_path, monkeypatch):
    rec, _, _ = lake_record(tmp_path, monkeypatch)
    (rec / "workspace").mkdir()
    (rec / "workspace" / "stale.ts").write_text("x\n")
    judge.record_workspace(rec, tmp_path / "ws")
    assert files_of(tmp_path / "ws") == ["b.ts", "c.ts"]
    old = fake_record(tmp_path / "old")                   # a folder and no code in the lake: the fallback, as before
    judge.record_workspace(old, tmp_path / "ws-old")
    assert files_of(tmp_path / "ws-old") == ["src/b.ts"]


REAL_RUN = "combinations/qwen/3.8-swift-1.5/27b/ubuntu/nvidia4090/llamacpp-pi/benchmarks/vidi/v2-fresh-r1"


def test_a_real_runs_lake_code_gives_the_files_its_workspace_folder_has(tmp_path):
    run = benchlake.REPO / REAL_RUN
    if not (run / "workspace").is_dir() or not (benchlake.state() / "code.git").is_dir():
        pytest.skip("the run has no workspace folder here, or this machine has no lake")
    from_lake = tmp_path / "from-lake"
    judge.record_workspace(run, from_lake)
    from_folder = tmp_path / "from-folder"
    shutil.copytree(run / "workspace", from_folder, ignore=shutil.ignore_patterns(".git"))
    subprocess.run(["git", "-C", str(from_folder), "init", "-q"], check=True)
    subprocess.run(["git", "-C", str(from_folder), "add", "-A"], check=True)
    assert files_of(from_lake) == files_of(from_folder)


def test_judge_prep_takes_the_app_from_the_lake_when_the_run_has_no_workspace_folder(tmp_path, monkeypatch):
    # TC-82
    import judge_prep
    rec, _, tip = lake_record(tmp_path, monkeypatch)
    (rec / "stories").mkdir()
    judge_prep.copy_run(rec, tmp_path / "out")
    app = tmp_path / "out" / "workspace"
    assert (app / "b.ts").read_text() == "export const b = 2\n" and not (app / "spec").exists()
    head = subprocess.run(["git", "-C", str(app), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    assert head == tip                                   # with its history, as a clone of the folder had
    count = subprocess.run(["git", "-C", str(app), "rev-list", "--count", "HEAD"], capture_output=True, text=True)
    assert count.stdout.strip() == "2"


def test_judge_prep_clones_a_run_without_code_in_the_lake_from_its_workspace_folder_as_it_is(tmp_path):
    """A run from before the bundle, or a hand-built reference run: its workspace/ folder is a repository, cloned
    with its history, and nothing is taken out of it (it is the mirror)."""
    import judge_prep
    run = tmp_path / "run"
    (run / "stories").mkdir(parents=True)
    folder = run / "workspace"
    (folder / "spec").mkdir(parents=True)
    (folder / "spec" / "README.md").write_text("kept\n")
    (folder / "a.ts").write_text("export const a = 1\n")
    git = ["git", "-C", str(folder), "-c", "user.name=a", "-c", "user.email=a@b"]
    subprocess.run([*git, "init", "-q"], check=True)
    subprocess.run([*git, "add", "-A"], check=True)
    subprocess.run([*git, "commit", "-q", "-m", "built by hand"], check=True)
    tip = subprocess.run([*git, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    judge_prep.copy_run(run, tmp_path / "out")
    app = tmp_path / "out" / "workspace"
    assert (app / "a.ts").read_text() == "export const a = 1\n" and (app / "spec" / "README.md").is_file()
    assert subprocess.run(["git", "-C", str(app), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip() == tip


def test_judge_prep_names_a_run_that_has_neither_code_in_the_lake_nor_a_folder(tmp_path, monkeypatch):
    import judge_prep
    state = lake_testing.lake(tmp_path / "lake", monkeypatch)
    run = lake_testing.add_run(state, None, {2: "a" * 40})        # in the lake, no code for it
    (run / "stories").mkdir()
    with pytest.raises(SystemExit, match="the lake has no code for it and it has no workspace/ folder"):
        judge_prep.copy_run(run, tmp_path / "out")
    (tmp_path / "stories").mkdir()                                # outside the lake, no metrics either
    with pytest.raises(SystemExit, match="the lake has no code for it and it has no workspace/ folder"):
        judge_prep.copy_run(tmp_path, tmp_path / "out2")


def test_a_run_with_only_a_bundle_and_no_code_in_the_lake_is_not_read_from_the_bundle(tmp_path, monkeypatch):
    """Story 23 (code.readers): the bundle is no longer a source. A run whose lake copy still holds a good
    workspace.bundle but has no refs in the lake's code repository has no code, for the judge and for judge_prep."""
    import judge_prep
    rec, _, _ = lake_record(tmp_path, monkeypatch)
    lake_testing.git(tmp_path / "src", "bundle", "create", "-q", str(rec / "workspace.bundle"), "--all")
    code = tmp_path / "state" / "code.git"
    for ref in lake_testing.git(code, "for-each-ref", "--format=%(refname)").split():
        lake_testing.git(code, "update-ref", "-d", ref)
    with pytest.raises(SystemExit, match="the lake has no code for the story the score was taken on"):
        judge.record_workspace(rec, tmp_path / "ws")
    (rec / "stories").mkdir()
    with pytest.raises(SystemExit, match="the lake has no code for it"):
        judge_prep.copy_run(rec, tmp_path / "out")


# ---------------------------------------------------------------- dependencies are installed inside the sandbox

# A build's package.json is written by the model under test, and `npm ci` runs its install scripts.
PEEK_AT_THE_HOST = 'cat "{secret}" > stolen 2>/dev/null; echo planted > "{planted}" 2>/dev/null; echo ran > ran'


def hostile_build(where: Path, secret: Path, planted: Path) -> Path:
    where.mkdir(parents=True)
    (where / "package.json").write_text(json.dumps({"name": "x", "version": "1.0.0", "scripts": {
        "postinstall": PEEK_AT_THE_HOST.format(secret=secret, planted=planted)}}))
    (where / "package-lock.json").write_text(json.dumps({"name": "x", "version": "1.0.0", "lockfileVersion": 3,
        "requires": True, "packages": {"": {"name": "x", "version": "1.0.0", "hasInstallScript": True}}}))
    return where


def test_a_builds_install_script_cannot_read_or_write_outside_its_own_folder(tmp_path):
    secret, planted = tmp_path / "secret.txt", tmp_path / "planted.txt"
    secret.write_text("SECRET")
    where = hostile_build(tmp_path / "package" / "build-A" / "workspace", secret, planted)
    judge.npm_ci(where)
    assert (where / "ran").read_text() == "ran\n"                       # the script did run
    assert (where / "stolen").read_text() == ""                         # and read nothing outside
    assert not planted.exists()                                         # and wrote nothing outside
    assert sorted(p.name for p in where.iterdir()) == ["package-lock.json", "package.json", "ran", "stolen"]
