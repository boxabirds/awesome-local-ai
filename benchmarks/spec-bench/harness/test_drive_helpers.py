"""drive.py's helpers, pinned branch by branch before the story loop is rebuilt (CLAUDE.md, "Refactor DELETE FIRST").

Each test says what a helper returns, writes or calls for one kind of input: shell calls, the sandbox profile, log
compaction and publishing, the workspace and the partial rerun's base, event-log readers, server statistics, the
machine's conditions (both platforms, whichever one the tests run on), the fault-isolating wrapper, and the time
split over a story's attempts. Nothing here starts an agent, reads the machine's power or memory, or touches a
repository outside tmp_path: commands the helpers would run are faked where the answer depends on the machine.
"""
from __future__ import annotations

import json
import os
import re
import stat
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import pytest

import accounting
import attempts
import drive
import hostenv
import sandbox
from clients import PiClient

G = ["git", "-c", "user.name=t", "-c", "user.email=t@t"]
NOMINAL = {"ac": True, "low_power": False, "thermal": "nominal"}
ON_BATTERY = {"ac": False, "low_power": False, "thermal": "nominal"}
# `pmset -g` as an Apple-silicon laptop on mains printed it on 12 Dec 2026, set to High Power: the settings in use for
# the power source in use, the mode among them. The other recorded forms differ in that one line.
PMSET_G_HIGH_POWER = """System-wide power settings:
Currently in use:
 standby              1
 Sleep On Power Button 1
 hibernatefile        /var/vm/sleepimage
 powernap             1
 networkoversleep     0
 disksleep            10
 sleep                0 (sleep prevented by a process)
 hibernatemode        3
 ttyskeepawake        1
 displaysleep         60
 tcpkeepalive         1
 powermode            2
 womp                 1
"""
PMSET_MODE_LINE = " powermode            2\n"


def pmset_g(mode_line: str) -> str:
    """The recorded `pmset -g` with its power mode line replaced (an empty line: a system that prints none)."""
    assert PMSET_MODE_LINE in PMSET_G_HIGH_POWER
    return PMSET_G_HIGH_POWER.replace(PMSET_MODE_LINE, mode_line)


class Clock:
    """time.monotonic and time.sleep for a wait: sleeping moves the clock and nothing else."""
    def __init__(self):
        self.now, self.slept = 0.0, []

    def monotonic(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.now += seconds


@pytest.fixture
def clock(monkeypatch) -> Clock:
    c = Clock()
    monkeypatch.setattr(drive.time, "monotonic", c.monotonic)
    monkeypatch.setattr(drive.time, "sleep", c.sleep)
    return c


def git(cwd: Path, *args: str) -> str:
    return subprocess.run([*G, *args], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


def done(stdout: str = "", returncode: int = 0, stderr: str = "") -> SimpleNamespace:
    """What a faked subprocess.run returns."""
    return SimpleNamespace(stdout=stdout, returncode=returncode, stderr=stderr)


def fake_run(monkeypatch, answer) -> list[tuple[list[str], dict]]:
    """subprocess.run replaced by answer(cmd, **kwargs); returns the list the calls are recorded in."""
    calls: list[tuple[list[str], dict]] = []

    def run(cmd, **kwargs):
        calls.append((list(cmd), kwargs))
        return answer(cmd, **kwargs)
    monkeypatch.setattr(drive.subprocess, "run", run)
    return calls


def never(*a, **k):
    raise AssertionError("must not be called")


@pytest.fixture(autouse=True)
def clean_story_state():
    """The module's per-story state, as a fresh process has it, before and after every test."""
    def reset():
        drive.STORY_FAULTS.clear()
        drive.STORY_SKIP.clear()
        drive.RUN_ABORT.clear()
    reset()
    yield
    reset()


def lines(*events) -> str:
    return "".join((e if isinstance(e, str) else json.dumps(e)) + "\n" for e in events)


# ---------- sh, tree_hash ----------

def test_sh_returns_stdout_and_passes_extra_environment(tmp_path):
    out = drive.sh([sys.executable, "-c", "import os; print(os.environ['COV_EXTRA'], os.getcwd())"], tmp_path,
                   {"COV_EXTRA": "given"})
    assert out.split() == ["given", str(tmp_path.resolve())]


def test_sh_raises_with_the_command_and_its_stderr_when_it_fails(tmp_path):
    cmd = [sys.executable, "-c", "import sys; sys.stderr.write('went wrong'); sys.exit(3)"]
    with pytest.raises(RuntimeError) as e:
        drive.sh(cmd, tmp_path)
    assert str(e.value) == f"{' '.join(cmd)} failed: went wrong"


def test_sh_unchecked_returns_the_failed_command_s_stdout(tmp_path):
    cmd = [sys.executable, "-c", "import sys; print('partial'); sys.exit(3)"]
    assert drive.sh(cmd, tmp_path, check=False) == "partial\n"


def test_tree_hash_covers_names_and_contents_of_files_only(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    for root in (a, b):
        (root / "sub").mkdir(parents=True)
        (root / "sub" / "f.md").write_text("same")
    (b / "empty-dir").mkdir()                       # a directory alone changes nothing
    assert drive.tree_hash(a) == drive.tree_hash(b)
    (b / "sub" / "f.md").write_text("other")
    assert drive.tree_hash(a) != drive.tree_hash(b)
    (b / "sub" / "f.md").write_text("same")
    (b / "sub" / "f.md").rename(b / "sub" / "g.md")
    assert drive.tree_hash(a) != drive.tree_hash(b)


# ---------- publishing: home paths redacted in what is committed ----------

def test_redact_replaces_the_home_directory_with_a_tilde():
    assert drive._redact(f"at {Path.home()}/work and {Path.home()}") == "at ~/work and ~"




def test_publishing_redacts_text_files_and_leaves_everything_else_as_it_is(tmp_path):
    run = tmp_path / "run"
    home = str(Path.home())
    files = {
        "notes.md": f"built in {home}/work",
        "metrics.json": json.dumps({"dir": f"{home}/x"}),
        "clean.txt": "nothing personal",
        "work_dir.txt": f"{home}/bench/work",                         # machine-local, git-ignored: real paths stay
        "progress.json": json.dumps({"ws": f"{home}/ws"}),
        "current_story": f"{home}",
        "image.png": f"{home} in a file that isn't text",
        "node_modules/pkg/readme.md": f"{home}/pkg",
        ".git/config.txt": f"{home}/repo",
        "stories/01/agent-events.jsonl": f'{{"cwd": "{home}"}}\n',     # the git-ignored raw log: never published, kept as written
    }
    for rel, text in files.items():
        (run / rel).parent.mkdir(parents=True, exist_ok=True)
        (run / rel).write_text(text)
    undecodable = b"\xff\xfe " + home.encode() + b" not utf-8"
    (run / "broken.log").write_bytes(undecodable)
    assert drive.make_publishable(run) == []
    assert (run / "notes.md").read_text() == "built in ~/work"
    assert json.loads((run / "metrics.json").read_text()) == {"dir": "~/x"}
    assert (run / "clean.txt").read_text() == "nothing personal"
    for rel in ("work_dir.txt", "progress.json", "current_story", "image.png", "node_modules/pkg/readme.md",
                ".git/config.txt", "stories/01/agent-events.jsonl"):
        assert (run / rel).read_text() == files[rel], rel
    assert (run / "broken.log").read_bytes() == undecodable            # can't be read as text: not rewritten


def test_publishing_leaves_the_raw_story_logs_as_written_so_the_lake_gets_the_thinking_that_was_counted(tmp_path):
    """The story's conversation profile counts its thinking from the raw log; the collector then pulls that log into
    the lake, where the analysis counts it again. Publishing rewrote the git-ignored raw log (the home path to ~), so
    every mention of it in the thinking left the lake 12 characters short (11 on Linux) and the analysis set the story
    aside as incomplete: 14 story runs by 4 October 2026."""
    import conversation
    home = str(Path.home())
    run = tmp_path / "run"
    (run / "stories" / "01").mkdir(parents=True)
    raw = run / "stories" / "01" / "agent-events.jsonl"
    raw.write_text(lines({"type": "message_end", "_rx": 1.0, "message": {"role": "assistant", "content": [
        {"type": "thinking", "thinking": f"the error loads {home}/cloudflare as a file"}]}}))
    conditions = run / "stories" / "01" / drive.CONDITIONS_FILE
    conditions.write_text(json.dumps({"at": 1.0, "cwd": f"{home}/work"}) + "\n")
    counted = conversation.profile(raw, 0, 10)["thinking_chars"]
    as_written = {f: f.read_bytes() for f in (raw, conditions)}
    drive.make_publishable(run)
    assert {f: f.read_bytes() for f in (raw, conditions)} == as_written
    assert conversation.profile(raw, 0, 10)["thinking_chars"] == counted


def test_publishing_names_the_files_still_over_their_limit_but_never_the_ignored_raw_log(tmp_path, monkeypatch):
    run = tmp_path / "run"
    (run / "stories" / "01").mkdir(parents=True)
    (run / "node_modules").mkdir()
    for rel in ("big.md", "small.md", "stories/01/agent-events.jsonl", "node_modules/big.md"):
        (run / rel).write_text("x" * (10 if rel == "small.md" else 100))
    monkeypatch.setattr(drive.publicise, "size_limit", lambda path: 50)
    assert drive.make_publishable(run) == [str(run / "big.md")]


# ---------- the workspace, and the partial rerun's base ----------

def make_spec(root: Path) -> Path:
    spec = root / "spec"
    (spec / "stories" / "001-first").mkdir(parents=True)
    (spec / "README.md").write_text("# the spec\n")
    (spec / "stories" / "001-first" / "story.md").write_text("# First story\n\nbody\n")
    return spec


def mode(p: Path) -> int:
    return stat.S_IMODE(p.stat().st_mode)


def test_a_fresh_workspace_is_a_readme_the_read_only_spec_and_one_harness_commit(tmp_path, monkeypatch):
    monkeypatch.setattr(drive, "SPEC", make_spec(tmp_path))
    ws = tmp_path / "work" / "run" / "workspace"
    drive.setup_workspace(ws)
    assert (ws / "README.md").read_text() == "# vidi6\n\nA shared board for thinking together.\n"
    assert (ws / "spec" / "stories" / "001-first" / "story.md").read_text() == "# First story\n\nbody\n"
    assert mode(ws / "spec" / "README.md") == 0o444 and mode(ws / "spec" / "stories" / "001-first" / "story.md") == 0o444
    assert mode(ws / "spec" / "stories") & stat.S_IWUSR              # directories stay writable
    assert git(ws, "log", "--format=%an <%ae> %s") == "vidi-agent <agent@vidi.invalid> harness: empty repository with spec"
    assert git(ws, "rev-parse", "--abbrev-ref", "HEAD") == "main" and git(ws, "status", "--porcelain") == ""


def test_a_workspace_that_already_has_a_repository_is_left_exactly_as_it_is(tmp_path, monkeypatch):
    monkeypatch.setattr(drive, "SPEC", make_spec(tmp_path))
    ws = tmp_path / "workspace"
    (ws / ".git").mkdir(parents=True)
    (ws / "agent-file.ts").write_text("the agent's work")
    monkeypatch.setattr(drive, "sh", never)
    drive.setup_workspace(ws)
    assert sorted(p.name for p in ws.iterdir()) == [".git", "agent-file.ts"]


def reference_run(tmp_path: Path, spec_files: dict[str, str] | None = None, tag_last: bool = False) -> tuple[Path, dict]:
    """A finished reference run: a bundle with one commit per story, and metrics naming each story's end commit."""
    ws, run = tmp_path / "ref-ws", tmp_path / "ref-run"
    for rel, text in (spec_files or {"prd.md": "the spec"}).items():
        (ws / "spec" / rel).parent.mkdir(parents=True, exist_ok=True)
        (ws / "spec" / rel).write_text(text)
    git(ws, "init", "-q", "-b", "main")
    git(ws, "add", "-A")
    git(ws, "commit", "-qm", "harness: empty repository with spec")
    stories = {}
    for sid in (1, 2, 3):
        (ws / f"story{sid}.ts").write_text(f"story {sid}")
        git(ws, "add", "-A")
        git(ws, "commit", "-qm", f"story {sid}")
        stories[str(sid)] = {"title": f"feature {sid}", "commit": git(ws, "rev-parse", "HEAD"), "finished": 1.0}
    if tag_last:
        git(ws, "tag", "after-story-3")
        git(ws, "branch", "side")
    run.mkdir()
    # As the host sends it from the lake (story 23): the run's story refs; with tag_last, a tag and a branch as well.
    for sid, s in stories.items():
        git(ws, "update-ref", f"refs/runs/node-t/ref-run/story/{int(sid):02d}", s["commit"])
    git(ws, "bundle", "create", str(run / "code.bundle"), "--glob=refs/runs", *(["--tags", "--branches"] if tag_last else []))
    (run / "metrics.json").write_text(json.dumps({"stories": stories}))
    return (LAKE_RUN, run / "code.bundle", run / "metrics.json"), stories


LAKE_RUN = "combinations/q/s/benchmarks/vidi/ref-run"


def test_known_good_base_takes_the_stories_before_from_a_record_without_a_processed_queue(tmp_path):
    ref, stories = reference_run(tmp_path)
    base = drive.known_good_base(*ref, 3)
    assert base == {"bundle": ref[1], "from_run": LAKE_RUN, "story": 3, "commit": stories["2"]["commit"],
                    "processed": [{"id": 1, "title": "feature 1", "status": drive.DONE, "ended_by": drive.KNOWN_GOOD_BY},
                                  {"id": 2, "title": "feature 2", "status": drive.DONE, "ended_by": drive.KNOWN_GOOD_BY}]}


@pytest.mark.parametrize("sid, missing, message", [
    (2, 1, "code.bundle is missing (the job's input from the lake)"),
    (2, 2, "metrics.json is missing (the job's input from the lake)"),
    (9, None, "partial rerun: the reference run never processed story 9"),
    (1, None, "partial rerun: story 1 is the reference run's first; run it from empty instead"),
])
def test_known_good_base_stops_when_there_is_no_base_to_build_on(tmp_path, sid, missing, message):
    ref, _ = reference_run(tmp_path)
    if missing:
        ref[missing].unlink()
    with pytest.raises(SystemExit) as e:
        drive.known_good_base(*ref, sid)
    assert message in str(e.value)
    if missing:
        assert str(e.value) == f"partial rerun: {ref[missing]} is missing (the job's input from the lake)"


def test_a_known_good_workspace_keeps_only_main_at_the_base_with_a_read_only_spec(tmp_path):
    ref, stories = reference_run(tmp_path, {"prd.md": "the spec", "stories/001/story.md": "# One"}, tag_last=True)
    spec = tmp_path / "ref-ws" / "spec"
    base = drive.known_good_base(*ref, 3)
    ws = tmp_path / "work" / "run" / "workspace"
    drive.setup_workspace_from(ws, base, spec)
    assert git(ws, "rev-parse", "HEAD") == stories["2"]["commit"] and base["spec_updated"] is False
    assert git(ws, "for-each-ref", "--format=%(refname)") == "refs/heads/main"      # no tag, no other branch, no remote
    assert git(ws, "remote") == ""
    gone = subprocess.run(["git", "cat-file", "-e", stories["3"]["commit"]], cwd=ws, capture_output=True)
    assert gone.returncode != 0                                                    # the later story is not in the repository
    assert sorted(p.name for p in ws.iterdir() if p.name != ".git") == ["spec", "story1.ts", "story2.ts"]
    assert mode(ws / "spec" / "prd.md") == 0o444 and mode(ws / "spec" / "stories" / "001" / "story.md") == 0o444
    assert mode(ws / "spec" / "stories") & stat.S_IWUSR


OTHER_BRANCH = "side"       # the branch reference_run(tag_last=True) leaves beside main, at the same commit


def test_a_known_good_workspace_is_on_main_whichever_branch_the_clone_took_for_head(tmp_path, monkeypatch):
    """A bundle doesn't say which branch HEAD was on: where two branches end at HEAD's commit, git clone guessed
    (init.defaultBranch first, then by name), and a clone that guessed the other branch lost HEAD when that branch
    was deleted (`git rev-parse HEAD` exited 128). The workspace is made on main whatever init.defaultBranch says."""
    ref, stories = reference_run(tmp_path, tag_last=True)
    for k, v in {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "init.defaultBranch", "GIT_CONFIG_VALUE_0": OTHER_BRANCH}.items():
        monkeypatch.setenv(k, v)
    ws = tmp_path / "work" / "run" / "workspace"
    drive.setup_workspace_from(ws, drive.known_good_base(*ref, 3), tmp_path / "ref-ws" / "spec")
    assert git(ws, "rev-parse", "HEAD") == stories["2"]["commit"]
    assert git(ws, "symbolic-ref", "HEAD") == "refs/heads/main"
    assert git(ws, "for-each-ref", "--format=%(refname)") == "refs/heads/main"
    assert git(ws, "status", "--porcelain") == ""


def spec_repo(tmp_path: Path) -> tuple[Path, str]:
    """A workspace whose first commit is the harness's, with the spec; returns it and that commit."""
    ws = tmp_path / "ws"
    for rel, text in {"prd.md": "requirements", "stories/001/tasks.md": "| 1 | Do it | proposed |", "stories/001/story.md": "# One"}.items():
        (ws / "spec" / rel).parent.mkdir(parents=True, exist_ok=True)
        (ws / "spec" / rel).write_text(text)
    git(ws, "init", "-q", "-b", "main")
    git(ws, "add", "-A")
    git(ws, "commit", "-qm", "harness: empty repository with spec")
    drive.spec_files_read_only(ws)
    return ws, git(ws, "rev-parse", "HEAD")


def test_the_first_commit_is_the_harness_s_however_many_follow(tmp_path):
    ws, first = spec_repo(tmp_path)
    (ws / "a.ts").write_text("a")
    git(ws, "add", "-A")
    git(ws, "commit", "-qm", "story 1")
    assert drive.first_commit(ws) == first != git(ws, "rev-parse", "HEAD")


def test_restoring_the_spec_undoes_edits_deletions_additions_and_closed_directories_and_names_the_files(tmp_path):
    ws, first = spec_repo(tmp_path)
    before = drive.tree_hash(ws / "spec")
    tasks = ws / "spec" / "stories" / "001" / "tasks.md"
    tasks.chmod(0o644)
    tasks.write_text("| 1 | Do it | done |")                                 # edited and committed
    git(ws, "rm", "-q", "spec/prd.md")                                       # deleted and committed
    (ws / "spec" / "design").mkdir()
    (ws / "spec" / "design" / "mine.md").write_text("my own design")         # added and committed
    git(ws, "add", "-A")
    git(ws, "commit", "-qm", "spec: suit myself")
    (ws / "spec" / "stories" / "001" / "story.md").unlink()                  # deleted, not committed
    (ws / "spec" / "loose.md").write_text("left lying")                      # added, not committed
    (ws / "src.ts").write_text("the agent's uncommitted work")
    (ws / "spec" / "design").chmod(0o500)                                    # a directory closed to writing
    changed = drive.restore_spec(ws, first, 7)
    assert changed == ["spec/design/mine.md", "spec/loose.md", "spec/prd.md", "spec/stories/001/story.md", "spec/stories/001/tasks.md"]
    assert drive.tree_hash(ws / "spec") == before and not (ws / "spec" / "design").exists()
    assert all(mode(f) == drive.SPEC_FILE_MODE for f in (ws / "spec").rglob("*") if f.is_file())
    assert git(ws, "log", "-1", "--format=%an|%s") == "vidi-agent|harness: spec restored after story 7"
    assert git(ws, "diff", "--name-only", first, "HEAD", "--", "spec") == ""       # the spec at HEAD is the first commit's
    assert git(ws, "status", "--porcelain") == "?? src.ts"                   # the agent's own work is left as it was


def test_restoring_a_spec_changed_only_in_the_working_tree_makes_no_commit(tmp_path):
    ws, first = spec_repo(tmp_path)
    (ws / "spec" / "prd.md").chmod(0o644)
    (ws / "spec" / "prd.md").write_text("rewritten")
    assert drive.restore_spec(ws, first, 2) == ["spec/prd.md"]
    assert (ws / "spec" / "prd.md").read_text() == "requirements" and git(ws, "rev-parse", "HEAD") == first
    assert git(ws, "status", "--porcelain") == ""


def test_the_progress_file_is_committed_by_itself_even_where_the_agent_ignored_it_and_once_while_unchanged(tmp_path):
    ws, first = spec_repo(tmp_path)
    (ws / ".gitignore").write_text("PROGRESS.md\n")
    (ws / "half.ts").write_text("staged by the agent, not committed")
    git(ws, "add", ".gitignore", "half.ts")
    tasks = [{"n": 1, "title": "Do it"}]
    drive.begin_progress_file(ws, 3, "Third", tasks)
    assert git(ws, "log", "--format=%an|%s").split("\n") == ["vidi-agent|harness: PROGRESS.md for story 3", "t|harness: empty repository with spec"]
    assert git(ws, "show", "--name-only", "--format=", "HEAD") == "PROGRESS.md"
    assert (ws / "PROGRESS.md").read_text() == drive.progress_file.text(3, "Third", tasks)
    assert git(ws, "status", "--porcelain") == "A  .gitignore\nA  half.ts"   # what the agent had staged is still only staged
    head = git(ws, "rev-parse", "HEAD")
    drive.begin_progress_file(ws, 3, "Third", tasks)                         # the story started again: nothing new to commit
    assert git(ws, "rev-parse", "HEAD") == head


def test_a_known_good_workspace_that_already_exists_is_not_rebuilt(tmp_path, monkeypatch):
    ws = tmp_path / "workspace"
    (ws / ".git").mkdir(parents=True)
    base = {"bundle": tmp_path / "none.bundle", "commit": "abc"}
    monkeypatch.setattr(drive, "sh", never)
    drive.setup_workspace_from(ws, base, tmp_path / "no-spec")
    assert "spec_updated" not in base and [p.name for p in ws.iterdir()] == [".git"]


def test_a_known_good_workspace_gets_this_pack_s_spec_in_a_harness_commit_when_it_differs(tmp_path):
    ref, stories = reference_run(tmp_path, {"prd.md": "the old spec", "dropped.md": "gone in the new spec"})
    current = tmp_path / "current-spec"
    current.mkdir()
    (current / "prd.md").write_text("the new spec")
    (current / ".DS_Store").write_text("finder")
    base = drive.known_good_base(*ref, 3)
    ws = tmp_path / "work" / "workspace"
    drive.setup_workspace_from(ws, base, current)
    assert base["spec_updated"] is True
    assert sorted(p.name for p in (ws / "spec").iterdir()) == ["prd.md"] and (ws / "spec" / "prd.md").read_text() == "the new spec"
    assert mode(ws / "spec" / "prd.md") == 0o444
    assert git(ws, "log", "-1", "--format=%an %s") == "vidi-agent harness: spec updated to this pack's version (partial rerun's base)"
    assert git(ws, "rev-parse", "HEAD~1") == stories["2"]["commit"] and git(ws, "status", "--porcelain") == ""


def test_the_spec_hash_ignores_finder_files_and_nothing_else(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    for root in (a, b):
        (root / "stories").mkdir(parents=True)
        (root / "stories" / "s.md").write_text("story")
    (b / ".DS_Store").write_text("finder")
    (b / "stories" / ".DS_Store").write_text("finder")
    assert drive._spec_hash(a) == drive._spec_hash(b)
    (b / "stories" / "extra.md").write_text("")
    assert drive._spec_hash(a) != drive._spec_hash(b)


@pytest.mark.parametrize("lockfile, installed", [(False, False), (False, True), (True, True)])
def test_base_dependencies_are_not_installed_without_a_lockfile_or_when_already_there(tmp_path, monkeypatch, lockfile, installed):
    if lockfile:
        (tmp_path / "package-lock.json").write_text("{}")
    if installed:
        (tmp_path / "node_modules").mkdir()
    calls = fake_run(monkeypatch, never)
    drive.install_base_deps(tmp_path)
    assert calls == []


def test_base_dependencies_are_installed_from_the_base_s_lockfile(tmp_path, monkeypatch):
    (tmp_path / "package-lock.json").write_text("{}")
    calls = fake_run(monkeypatch, lambda cmd, **k: done())
    drive.install_base_deps(tmp_path)
    assert calls == [(["npm", "ci", "--no-audit", "--no-fund"],
                      {"cwd": tmp_path, "capture_output": True, "text": True, "timeout": drive.NPM_CI_TIMEOUT_S})]


def test_a_failed_install_of_the_base_s_dependencies_stops_the_run_with_npm_s_error(tmp_path, monkeypatch):
    (tmp_path / "package-lock.json").write_text("{}")
    fake_run(monkeypatch, lambda cmd, **k: done(returncode=1, stderr="x" * 3000 + "npm ERR! ERESOLVE"))
    with pytest.raises(SystemExit) as e:
        drive.install_base_deps(tmp_path)
    message = str(e.value)
    assert message.startswith("partial rerun: npm ci failed in the base: x") and message.endswith("npm ERR! ERESOLVE")
    assert len(message) == len("partial rerun: npm ci failed in the base: ") + 2000


# ---------- the agent's home ----------

def test_the_agent_s_browsers_are_linked_once_and_an_existing_cache_is_left_alone(tmp_path):
    work, real = tmp_path / "run", tmp_path / "real-home"
    home, view = work / "agent-home", Path("/w")
    shared = hostenv.agent_playwright_cache(real)
    (shared / "chromium-1").mkdir(parents=True)
    default = hostenv.playwright_cache(home)
    drive.link_agent_browsers(work, home, view, real)
    # The run's own browsers directory links each browser of the shared cache; the default place in the agent's home
    # leads to that directory as the agent names it, even though that path does not exist here.
    assert (work / "browsers" / "chromium-1").is_symlink() and (work / "browsers" / "chromium-1").resolve() == (shared / "chromium-1").resolve()
    assert default.is_symlink() and os.readlink(default) == "/w/browsers"
    (shared / "chromium-2").mkdir()
    drive.link_agent_browsers(work, home, Path("/elsewhere"), real)           # later: a new browser is linked, the link kept
    assert (work / "browsers" / "chromium-2").is_symlink() and os.readlink(default) == "/w/browsers"
    own_home = tmp_path / "home-with-cache"
    own = hostenv.playwright_cache(own_home)
    own.mkdir(parents=True)
    drive.link_agent_browsers(work, own_home, view, real)
    assert own.is_dir() and not own.is_symlink()
    nothing = tmp_path / "no-cache-at-all"
    drive.link_agent_browsers(tmp_path / "run2", tmp_path / "run2" / "agent-home", view, nothing)
    assert (tmp_path / "run2" / "browsers").is_dir() and list((tmp_path / "run2" / "browsers").iterdir()) == []


def _playwright_core(at: Path, chromium: int, shell: int, ffmpeg: int) -> Path:
    """A playwright-core package as npm installs it: browsers.json names the revisions it launches."""
    at.mkdir(parents=True, exist_ok=True)
    (at / "browsers.json").write_text(json.dumps({"browsers": [
        {"name": "chromium", "revision": str(chromium), "installByDefault": True},
        {"name": "chromium-headless-shell", "revision": str(shell), "installByDefault": True},
        {"name": "firefox", "revision": "1497", "installByDefault": True},
        {"name": "ffmpeg", "revision": str(ffmpeg), "installByDefault": True}]}))
    return at


def test_the_browsers_a_playwright_wants_are_read_from_its_browsers_json(tmp_path):
    core = _playwright_core(tmp_path / "node_modules" / "playwright-core", 1248, 1248, 1013)
    assert drive.wanted_browsers(core) == {"chromium": 1248, "chromium_headless_shell": 1248, "ffmpeg": 1013}
    assert drive.wanted_browsers(tmp_path / "no-playwright-here") == {}


def test_a_newer_playwright_finds_its_revisions_linked_to_the_newest_shared_browser_and_downloads_nothing(tmp_path):
    # 13 runs from 2 Oct 2026: the agent's Playwright wanted a revision the shared cache lacked, its own
    # `playwright install` went to the CDN, which redirects outside the sandbox's hosts, and was refused.
    work, real = tmp_path / "run", tmp_path / "real-home"
    shared = hostenv.agent_playwright_cache(real)
    for name in ("chromium-1200", "chromium-1208", "chromium_headless_shell-1208", "chromium_headless_shell-1248",
                 "ffmpeg-1011"):
        (shared / name).mkdir(parents=True)
    drive.link_agent_browsers(work, work / "agent-home", Path("/w"), real)
    wanted = {"chromium": 1248, "chromium_headless_shell": 1248, "ffmpeg": 1013}
    assert drive.link_wanted_browsers(work, wanted, real) == ["chromium-1248", "ffmpeg-1013"]
    browsers = work / "browsers"
    assert os.readlink(browsers / "chromium-1248") == str(shared / "chromium-1208")          # the newest, not 1200
    assert os.readlink(browsers / "ffmpeg-1013") == str(shared / "ffmpeg-1011")
    assert os.readlink(browsers / "chromium_headless_shell-1248") == str(shared / "chromium_headless_shell-1248")
    assert drive.link_wanted_browsers(work, wanted, real) == []                                # once only
    # A kind the shared cache has none of is left to Playwright: there is nothing to link it to.
    assert drive.link_wanted_browsers(work, {"webkit": 2300}, real) == []
    assert not (browsers / "webkit-2300").exists()


def test_the_links_follow_the_workspace_s_own_playwright_at_each_story(tmp_path):
    work, real = tmp_path / "run", tmp_path / "real-home"
    (hostenv.agent_playwright_cache(real) / "chromium-1208").mkdir(parents=True)
    ws = work / "workspace"
    assert drive.link_workspace_browsers(work, ws, real) == []                                 # no Playwright yet
    _playwright_core(ws / "node_modules" / "playwright-core", 1260, 1260, 1013)
    assert drive.link_workspace_browsers(work, ws, real) == ["chromium-1260"]


def test_job_start_links_the_revisions_of_the_playwright_npm_hands_out_today(tmp_path, monkeypatch):
    # An agent's `npm install @playwright/test` gets the current release; story 1 is where it first does that.
    real, work = tmp_path / "real-home", tmp_path / "run"
    (hostenv.agent_playwright_cache(real) / "chromium-1208").mkdir(parents=True)
    released = _playwright_core(tmp_path / "released" / "package", 1248, 1248, 1013)
    tarball = tmp_path / "released" / "playwright-core-1.64.1.tgz"
    subprocess.run(["tar", "-czf", str(tarball), "-C", str(released.parent), "package"], check=True)
    calls = []

    def fake_npm(cmd, cwd, **kw):
        calls.append(cmd)
        (Path(cwd) / tarball.name).write_bytes(tarball.read_bytes())
        return done(stdout=tarball.name + "\n")
    monkeypatch.setattr(drive.subprocess, "run", fake_npm)
    assert drive.link_released_browsers(work, real) == ["chromium-1248"]
    assert calls[0][:3] == ["npm", "pack", "playwright-core@latest"]

    def offline(cmd, cwd, **kw):
        return done(returncode=1, stderr="npm ERR! network")
    monkeypatch.setattr(drive.subprocess, "run", offline)
    with pytest.raises(RuntimeError, match="npm pack playwright-core@latest"):
        drive.link_released_browsers(tmp_path / "run2", real)


def test_the_agent_s_environment_is_its_own_home_temp_dir_ports_and_a_neutral_identity(tmp_path):
    work = tmp_path / "work" / "run"
    view = Path("/w")
    env = drive.agent_env(work, view)
    first, last = sandbox.ports_for(work.name)
    home, tmp, ws = view / "agent-home", sandbox.tmp_view(view, enforced=True), view / "workspace"
    assert (work / "agent-home").is_dir() and (work / drive.AGENT_TMP).is_dir()
    assert env == {
        "HOME": str(home), "TERM": "dumb", "TMPDIR": str(tmp), "TMP": str(tmp), "TEMP": str(tmp), "CLAUDE_CODE_TMPDIR": str(tmp),
        "PWD": str(ws), "OLDPWD": str(ws),
        "XDG_CONFIG_HOME": str(home / ".config"), "XDG_DATA_HOME": str(home / ".local" / "share"),
        "XDG_CACHE_HOME": str(home / ".cache"), "XDG_STATE_HOME": str(home / ".local" / "state"),
        "PLAYWRIGHT_BROWSERS_PATH": "/w/browsers",
        "WRANGLER_SEND_METRICS": "false", "npm_config_update_notifier": "false",
        "AGENT_PORT_FIRST": str(first), "AGENT_PORT_LAST": str(last),
        "GIT_AUTHOR_NAME": "agent", "GIT_AUTHOR_EMAIL": "agent@localhost.invalid",
        "GIT_COMMITTER_NAME": "agent", "GIT_COMMITTER_EMAIL": "agent@localhost.invalid"}
    assert set(env) <= set(sandbox.ENV_ALLOWED)             # every name it makes is on the allow-list


# ---------- the prompt ----------

def test_stories_so_far_names_none_then_the_done_stories_in_order():
    assert drive.stories_so_far([], 1) == "Stories already implemented in this repository, in order: none (empty repository)."
    two = [{"id": 1, "status": drive.DONE}, {"id": 2, "status": drive.DONE}]
    assert drive.stories_so_far(two, 3) == "Stories already implemented in this repository, in order: 1, 2."


def test_stories_so_far_names_each_partial_story_with_its_unverified_tasks():
    processed = [{"id": 1, "status": drive.DONE},
                 {"id": 2, "status": drive.PARTIAL, "tasks": [{"n": 1, "status": "verified"}, {"n": 2, "status": "written"},
                                                              {"n": 3}]},
                 {"id": 3, "status": drive.PARTIAL}]
    text = drive.stories_so_far(processed, 4).splitlines()
    assert text[0] == "Stories already processed in this repository, in order: 1 (done), 2 (partial), 3 (partial)."
    assert len(text) == 3
    assert text[1].startswith("Story 2 was ended before it was complete. Tasks in its tasks.md that were not verified then: 2, 3. ")
    assert "If story 4 needs behaviour story 2 was meant to provide" in text[1] and '"Gap filled from story 2"' in text[1]
    assert text[2].startswith("Story 3 was ended before it was complete. Tasks in its tasks.md that were not verified then: none recorded. ")


def test_the_prompt_fills_every_placeholder_of_the_pack_s_template(tmp_path, monkeypatch):
    template = tmp_path / "story.md.tmpl"
    template.write_text("{{APP_LINE}}|{{RULES}}|{{ID}}|{{TITLE}}|{{SPEC_DIR}}|{{STORY_DIR}}|{{STORIES_SO_FAR}}|{{SCOPE_NOTE}}")
    monkeypatch.setattr(drive, "PROMPT_TMPL", template)
    monkeypatch.setattr(drive, "PK", SimpleNamespace(app_line="the app", rules="1. a rule"))
    story = {"id": 7, "dir": "007-seventh"}
    so_far = drive.stories_so_far([], 7)
    done_line = "\n\n" + drive.harness_paragraph(7) + "\n"        # the harness's own last paragraph
    assert drive.render_prompt(story, "Seventh", [], {"out_of_scope_note": "not the eighth"}) == (
        f"the app|1. a rule|7|Seventh|spec/|spec/stories/007-seventh|{so_far}|not the eighth{done_line}")
    assert drive.render_prompt(story, "Seventh", [], {}) == (                        # a scope without a note
        f"the app|1. a rule|7|Seventh|spec/|spec/stories/007-seventh|{so_far}|{done_line}")


def test_a_story_s_title_is_its_first_line_without_the_heading_marks(tmp_path, monkeypatch):
    monkeypatch.setattr(drive, "SPEC", make_spec(tmp_path))
    assert drive.story_title({"id": 1, "dir": "001-first"}) == "First story"


# ---------- reading the agent's event log ----------

def test_the_last_event_type_is_that_of_the_last_line_that_is_an_event(tmp_path):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines({"type": "message_end"}, {"type": "tool_execution_start"}, "[1, 2]", '{"type": "cut o'))
    assert drive._last_event_type(ev) == "tool_execution_start"       # the cut-off line and the non-event are skipped
    ev.write_text(lines({"type": "tool_execution_start"}, {"no": "type"}))
    assert drive._last_event_type(ev) is None                         # the last event has no type: none is reported


@pytest.mark.parametrize("content", ["", "not json\n[1]\n\"text\"\n"])
def test_a_log_with_no_events_has_no_last_event_type(tmp_path, content):
    ev = tmp_path / "e.jsonl"
    ev.write_text(content)
    assert drive._last_event_type(ev) is None


def test_the_last_event_type_reads_only_the_tail_of_a_long_log(tmp_path, monkeypatch):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines({"type": "tool_execution_start"}) + "x" * 100 + "\n")
    monkeypatch.setattr(drive, "EVENT_TAIL_BYTES", 50)                 # the event is before the tail read
    assert drive._last_event_type(ev) is None


@pytest.mark.parametrize("last, age_s, expected", [
    ("tool_execution_start", 100, True), ("tool_execution_update", 100, True), ("tool_use", 100, True),
    ("message_end", 100, False),                 # silent, but not inside a tool call
    ("tool_execution_start", 0, False),          # inside a tool call, but not silent for long enough
])
def test_a_tool_call_is_interrupted_only_when_it_is_the_last_event_and_silent(tmp_path, monkeypatch, last, age_s, expected):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines({"type": last}))
    old = time.time() - age_s
    os.utime(ev, (old, old))
    killed = []
    monkeypatch.setattr(drive, "kill_workspace_tools", killed.append)
    assert drive.tool_hang_check(ev, tmp_path / "ws", idle_s=50) is expected
    assert killed == ([tmp_path / "ws"] if expected else [])


def test_a_story_with_no_event_log_yet_has_no_hung_tool_call(tmp_path, monkeypatch):
    monkeypatch.setattr(drive, "kill_workspace_tools", never)
    assert drive.tool_hang_check(tmp_path / "missing.jsonl", tmp_path, idle_s=0) is False


def test_stamped_events_of_a_missing_log_are_none(tmp_path):
    assert list(drive._stamped_events(tmp_path / "missing.jsonl")) == []


def test_stamped_events_are_the_stamped_whole_non_delta_lines(tmp_path):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines('{"_rx":1.000,"type":"session","id":"s"}',
                        '{"type":"message_end"}',                                # never stamped: not counted
                        '{"_rx":2.000,"type":"message_update","delta":"x"}',    # a stream delta
                        '{"_rx":3.000,"type":"tool_execution_update"}',
                        '{"_rx":4.000,"type":"message_end","cut',                # cut off mid-write
                        '{"_rx":5.000,"type":"agent_end"}'))
    assert list(drive._stamped_events(ev)) == [{"_rx": 1.0, "type": "session", "id": "s"}, {"_rx": 5.0, "type": "agent_end"}]


def test_a_stamp_is_spliced_into_an_event_line_and_nothing_else():
    assert drive.stamp('{"type":"x"}\n', 12.3456) == '{"_rx":12.346,"type":"x"}\n'
    assert drive.stamp('{ "type":"x"}\n', 1) == '{"_rx":1.000,"type":"x"}\n'
    assert drive.stamp("{}\n", 1) == '{"_rx":1.000}\n'
    assert drive.stamp("npm warn something\n", 1) == "npm warn something\n"


def test_the_last_session_is_the_latest_one_named_in_the_log(tmp_path):
    client = PiClient(tmp_path)
    ev = tmp_path / "e.jsonl"
    assert drive.last_session(client, ev) is None                     # no log
    ev.write_text(lines({"type": "message_end", "message": {"role": "assistant"}}))
    assert drive.last_session(client, ev) is None                     # a log with no session in it
    ev.write_text(lines({"type": "session", "id": "first"}, "npm warn: not json", {"type": "session", "id": "second"},
                        {"type": "message_end", "message": {"role": "assistant"}}, '{"type": "session", "id": "cut'))
    assert drive.last_session(client, ev) == "second"


def test_the_final_reply_of_a_missing_log_is_empty(tmp_path):
    assert drive.final_reply_text(tmp_path / "missing.jsonl") == ""


@pytest.mark.parametrize("line, expected", [
    ({"timestamp": "2026-10-01T12:00:00Z"}, 1790856000.0),
    ({"timestamp": "2026-10-01T13:00:00+01:00"}, 1790856000.0),
    ({"timestamp": 1790856000123}, 1790856000.123),               # milliseconds
    ({"timestamp": 1790856000}, 1790856000.0),                    # seconds
    ({"timestamp": 1790856000.5}, 1790856000.5),
])
def test_the_first_event_time_reads_iso_milliseconds_or_seconds(tmp_path, line, expected):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines("not json", "[1]", {"type": "session"}, {"timestamp": None}, {"timestamp": [1]}, line,
                        {"timestamp": 5}))
    got = drive.first_event_time(ev)
    assert got == expected and isinstance(got, float)


def test_a_log_with_no_timestamp_or_no_log_has_no_first_event_time(tmp_path):
    ev = tmp_path / "e.jsonl"
    assert drive.first_event_time(ev) is None
    ev.write_text(lines({"type": "session"}, "garbage"))
    assert drive.first_event_time(ev) is None


def test_an_agent_s_record_is_rebuilt_from_its_log_alone(tmp_path):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines({"type": "session", "id": "s9", "timestamp": "2026-10-01T12:00:00Z"},
                        {"type": "tool_execution_start", "toolName": "bash", "args": {}},
                        {"type": "message_end", "message": {"role": "assistant", "usage": {"input": 3, "output": 4}}},
                        {"type": "compaction_end"}))
    os.utime(ev, (1790856090.26, 1790856090.26))
    assert drive.reconstruct_agent(PiClient(tmp_path), ev) == {
        "seconds": 90.3, "steps": 1, "tool_calls": 1, "compactions": 1, "tool_interruptions": 0,
        "tokens": {"input": 3, "output": 4, "reasoning": 0, "cache_read": 0, "cache_write": 0}, "exit": None,
        "stalled": False, "resumes": 0, "nudges": 0, "errors": [], "ended_in_error": False, "sessions": ["s9"],
        "interventions": {"total": 0, "stop_message": 0, "toolcall_text_resumes": 0, "error_resumes": 0},
        "ended_by_operator": True, "reconstructed_from_log": True}


def test_a_record_rebuilt_from_a_log_without_times_has_no_seconds(tmp_path):
    ev = tmp_path / "e.jsonl"
    ev.write_text(lines({"type": "session", "id": "s9"}))
    rec = drive.reconstruct_agent(PiClient(tmp_path), ev)
    assert rec["seconds"] == 0.0 and rec["steps"] == 0 and rec["sessions"] == ["s9"]


# ---------- server statistics, lines of code ----------

def test_server_stats_without_a_log_are_empty(tmp_path):
    assert drive.server_stats(None, 0, 10) == {}
    assert drive.server_stats(tmp_path / "missing.jsonl", 0, 10) == {}


def test_server_stats_count_the_requests_in_every_attempt_s_window_and_skip_broken_lines(tmp_path):
    log = tmp_path / "request-log.jsonl"
    log.write_text(lines(
        {"logged_at_s": 5, "prompt_tokens": 100, "completion_tokens": 10, "cached_tokens": 50, "ttft_s": 1.0,
         "prefill_tok_s": 300.0, "decode_tok_s": 30.0, "context_len": 15_999},
        "a line cut off when the server was kil",
        {"logged_at_s": 10, "prompt_tokens": 200, "completion_tokens": 20, "cached_tokens": None, "ttft_s": 3.0,
         "prefill_tok_s": 100.0, "decode_tok_s": 10.0, "context_len": 16_000},
        {"logged_at_s": 11, "prompt_tokens": 999, "completion_tokens": 999, "context_len": 999_999},   # in no window
        {"logged_at_s": 22, "prompt_tokens": 1, "completion_tokens": 2, "context_len": 120_000, "decode_tok_s": 20.0},
        {"prompt_tokens": 7, "completion_tokens": 7}))                                                  # no time: none
    assert drive.server_stats(log, 20, 30, earlier=[(5, 10)]) == {
        "requests": 3, "prompt_tokens": 301, "completion_tokens": 32, "cached_tokens": 50,
        "ttft_median_s": 3.0, "prefill_tok_s_median": 300.0, "decode_tok_s_median": 20.0, "max_context": 120_000,
        "decode_by_context": {"0-16k": {"requests": 1, "decode_tok_s_median": 30.0},
                              "16-32k": {"requests": 1, "decode_tok_s_median": 10.0},
                              "100-+k": {"requests": 1, "decode_tok_s_median": 20.0}}}


def test_server_stats_of_a_window_with_no_requests_are_zeroes(tmp_path):
    log = tmp_path / "request-log.jsonl"
    log.write_text(lines({"logged_at_s": 500, "prompt_tokens": 1}))
    assert drive.server_stats(log, 0, 10) == {
        "requests": 0, "prompt_tokens": 0, "completion_tokens": 0, "cached_tokens": 0, "ttft_median_s": None,
        "prefill_tok_s_median": None, "decode_tok_s_median": None, "max_context": 0, "decode_by_context": {}}


def test_the_median_ignores_missing_values_and_takes_the_upper_middle():
    assert drive._median([]) is None and drive._median([None, None]) is None
    assert drive._median([3, None, 1]) == 3 and drive._median([5, 1, 3]) == 3 and drive._median(iter([2])) == 2


def test_lines_of_code_count_tracked_files_under_src_and_tests(tmp_path):
    git(tmp_path, "init", "-q", "-b", "main")
    for rel, text in {"src/a.ts": "1\n2\n3\n", "tests/a.test.ts": "1\n2\n", "README.md": "1\n", "src/untracked.ts": "1\n"}.items():
        (tmp_path / rel).parent.mkdir(exist_ok=True)
        (tmp_path / rel).write_text(text)
    git(tmp_path, "add", "src/a.ts", "tests/a.test.ts", "README.md")
    assert drive.loc(tmp_path) == {"files": 2, "lines": 5}
    (tmp_path / "src" / "a.ts").unlink()                      # tracked but deleted from disk: a file, no lines
    assert drive.loc(tmp_path) == {"files": 2, "lines": 2}


def test_lines_of_code_outside_a_repository_are_none(tmp_path):
    assert drive.loc(tmp_path) == {"files": 0, "lines": 0}


# ---------- the machine's conditions, on either platform ----------

def test_conditions_on_linux_are_hostenv_s_power_and_thermal(monkeypatch):
    monkeypatch.setattr(drive, "IS_MAC", False)
    monkeypatch.setattr(hostenv, "linux_power", lambda: {"ac": True, "low_power": True})
    monkeypatch.setattr(hostenv, "linux_thermal", lambda: "unmonitored")
    calls = fake_run(monkeypatch, never)
    assert drive.conditions() == {"ac": True, "low_power": True, "thermal": "unmonitored"} and calls == []


def test_conditions_on_macos_are_pmset_s_power_and_the_thermal_pressure(monkeypatch):
    monkeypatch.setattr(drive, "IS_MAC", True)
    monkeypatch.setattr(drive, "thermal", lambda: "heavy")
    answers = {("pmset", "-g", "batt"): done("Now drawing from 'Battery Power'\n"),
               ("pmset", "-g"): done(" lowpowermode         1\n")}
    calls = fake_run(monkeypatch, lambda cmd, **k: answers[tuple(cmd)])
    assert drive.conditions() == {"ac": False, "low_power": True, "power_mode": drive.POWER_MODE_LOW, "thermal": "heavy"}
    assert [c for c, _ in calls] == [["pmset", "-g", "batt"], ["pmset", "-g"]]


# 12 Dec 2026: a laptop on mains set to High Power (`powermode 2`) was read as being in Low Power Mode, and its run
# waited 4.5 hours for that to clear without sending a request. Only mode 1 is Low Power.
@pytest.mark.parametrize("mode_line, mode, low", [
    (" powermode            0\n", drive.POWER_MODE_AUTOMATIC, False),
    (" powermode            1\n", drive.POWER_MODE_LOW, True),
    (PMSET_MODE_LINE, drive.POWER_MODE_HIGH, False),
    (" lowpowermode         0\n", drive.POWER_MODE_AUTOMATIC, False),       # the older form: on or off
    (" lowpowermode         1\n", drive.POWER_MODE_LOW, True),
    (" lowpowermode         1\n powermode            1\n", drive.POWER_MODE_LOW, True),   # both printed
    (" lowpowermode         0\n powermode            2\n", drive.POWER_MODE_HIGH, False),  # powermode is the newer and wins
    ("", drive.POWER_MODE_UNKNOWN, False),                                   # no mode printed
    (" powermode            7\n", drive.POWER_MODE_UNKNOWN, False),          # a mode this harness has no name for
    (" lowpowermode         2\n", drive.POWER_MODE_UNKNOWN, False),          # not a value the older form has
    (" powermode            banana\n", drive.POWER_MODE_UNKNOWN, False),
    (" powermode\n", drive.POWER_MODE_UNKNOWN, False),
])
def test_only_low_power_mode_is_low_power_and_the_mode_is_recorded_by_name(mode_line, mode, low):
    assert drive.parse_power("Now drawing from 'AC Power'", pmset_g(mode_line)) == {"ac": True, "low_power": low, "power_mode": mode}


def test_output_that_is_not_pmset_s_is_an_unknown_mode_and_not_low_power():
    for garbage in ("", "pmset: command not found\n", "\x00\x01 powermodes 2 are fun\n", "powermode=1\n"):
        assert drive.parse_power("", garbage) == {"ac": False, "low_power": False, "power_mode": drive.POWER_MODE_UNKNOWN}


def test_a_laptop_on_mains_in_high_power_is_fit_to_measure(monkeypatch):
    """The whole reading, as the wait sees it: the run of 12 Dec 2026 would have started at once."""
    monkeypatch.setattr(drive, "IS_MAC", True)
    monkeypatch.setattr(drive, "thermal", lambda: "nominal")
    answers = {("pmset", "-g", "batt"): done("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged;\n"),
               ("pmset", "-g"): done(PMSET_G_HIGH_POWER)}
    fake_run(monkeypatch, lambda cmd, **k: answers[tuple(cmd)])
    monkeypatch.setattr(drive.time, "sleep", never)
    c = drive.wait_for_conditions()
    assert c == {"ac": True, "low_power": False, "power_mode": drive.POWER_MODE_HIGH, "thermal": "nominal"}
    assert drive.conditions_ok(c)


@pytest.mark.parametrize("c, ok", [
    (NOMINAL, True), ({**NOMINAL, "thermal": "unmonitored"}, True), (ON_BATTERY, False),
    ({**NOMINAL, "low_power": True}, False), ({**NOMINAL, "thermal": "heavy"}, False)])
def test_a_machine_is_fit_on_mains_out_of_low_power_and_cool(c, ok):
    assert bool(drive.conditions_ok(c)) is ok


def test_waiting_for_conditions_says_why_each_time_the_reason_changes_and_polls_until_fit(clock, monkeypatch, capsys):
    hot = {**NOMINAL, "thermal": "heavy"}
    seen = iter([ON_BATTERY, ON_BATTERY, hot, NOMINAL])
    monkeypatch.setattr(drive, "conditions", lambda: next(seen))
    told = []
    assert drive.wait_for_conditions(on_wait=told.append) == NOMINAL
    assert clock.slept == [drive.CONDITION_POLL_S] * 3
    limit = f"at most {drive.CONDITION_WAIT_LIMIT_S:.0f} s"
    assert capsys.readouterr().out == (
        f"  waiting for AC power, no Low Power Mode, nominal thermals ({limit}): on battery; now {ON_BATTERY}\n"
        f"  waiting for AC power, no Low Power Mode, nominal thermals ({limit}): thermal state heavy; now {hot}\n")
    assert told == [f"on battery ({limit})", f"thermal state heavy ({limit})"]


def test_what_keeps_a_machine_from_being_fit_is_named_reading_by_reading():
    assert drive.unfit_reasons(NOMINAL) == [] and drive.unfit_reasons({**NOMINAL, "thermal": "unmonitored"}) == []
    assert drive.unfit_reasons({"ac": False, "low_power": True, "thermal": "unknown (no reader)"}) == [
        "on battery", "Low Power Mode is on", "thermal state unknown (no reader)"]


def test_a_wait_for_conditions_ends_the_run_at_its_limit_and_says_why(clock, monkeypatch, capsys):
    """12 Dec 2026: with no limit a run sat for 4.5 hours on a reading that could not change by itself."""
    low = {**NOMINAL, "low_power": True, "power_mode": drive.POWER_MODE_LOW}
    monkeypatch.setattr(drive, "conditions", lambda: dict(low))
    with pytest.raises(SystemExit) as stop:
        drive.wait_for_conditions()
    assert str(stop.value) == (f"CONDITIONS UNFIT: the run failed after waiting {drive.CONDITION_WAIT_LIMIT_S:.0f} s for AC power, "
                               f"no Low Power Mode and nominal thermals: Low Power Mode is on; now {low}")
    assert stop.value.code != 0                      # a message: Python exits 1 and prints it on stderr
    # Polled until the limit and not past it; said once, because the reason never changed.
    assert sum(clock.slept) == drive.CONDITION_WAIT_LIMIT_S and set(clock.slept) == {drive.CONDITION_POLL_S}
    assert capsys.readouterr().out.count("waiting for AC power") == 1


def test_the_wait_s_limit_can_be_set_and_a_machine_fit_in_time_is_not_failed(clock, monkeypatch):
    seen = iter([ON_BATTERY, ON_BATTERY, NOMINAL])
    monkeypatch.setattr(drive, "conditions", lambda: next(seen))
    assert drive.wait_for_conditions(limit_s=3 * drive.CONDITION_POLL_S) == NOMINAL
    monkeypatch.setattr(drive, "conditions", lambda: ON_BATTERY)
    with pytest.raises(SystemExit, match="after waiting 60 s"):
        drive.wait_for_conditions(limit_s=2 * drive.CONDITION_POLL_S)


def test_the_wait_s_limit_is_the_default_unless_the_environment_names_another(monkeypatch):
    monkeypatch.delenv(drive.CONDITION_WAIT_LIMIT_ENV, raising=False)
    assert drive.condition_wait_limit_s() == drive.CONDITION_WAIT_LIMIT_S
    monkeypatch.setenv(drive.CONDITION_WAIT_LIMIT_ENV, "90")
    assert drive.condition_wait_limit_s() == 90.0


def test_a_run_told_not_to_wait_takes_the_conditions_as_they_are(monkeypatch, capsys):
    monkeypatch.setattr(drive, "conditions", lambda: ON_BATTERY)
    monkeypatch.setattr(drive.time, "sleep", never)
    assert drive.wait_for_conditions(wait=False) == ON_BATTERY and capsys.readouterr().out == ""


def test_a_fit_machine_is_not_waited_for(monkeypatch, capsys):
    monkeypatch.setattr(drive, "conditions", lambda: NOMINAL)
    monkeypatch.setattr(drive.time, "sleep", never)
    assert drive.wait_for_conditions() == NOMINAL and capsys.readouterr().out == ""


def test_the_swap_in_use_is_parsed_from_megabytes_to_gigabytes():
    assert drive.parse_swap_gb("total = 4096.00M  used = 2048.00M  free = 2048.00M  (encrypted)") == 2.0
    assert drive.parse_swap_gb("no figures here") == 0.0


@pytest.mark.parametrize("unit, gb", [("KB", 1 / 1024 ** 2), ("MB", 1 / 1024), ("GB", 1.0), ("TB", 1024.0)])
def test_a_footprint_is_read_in_any_unit(unit, gb):
    out = f"    phys_footprint: 2 {unit}\n    phys_footprint_peak: 4 {unit}\n"
    assert drive.parse_footprint_gb(out) == (2 * gb, 4 * gb)


def test_a_footprint_that_is_not_reported_is_none():
    assert drive.parse_footprint_gb("phys_footprint: 3 GB\n") == (3.0, None)
    assert drive.parse_footprint_gb("footprint: no such process") == (None, None)


def test_the_server_s_pid_is_the_first_listener_on_its_port(monkeypatch):
    calls = fake_run(monkeypatch, lambda cmd, **k: done("4321\n4322\n"))
    assert drive.server_pid(18010) == 4321
    assert [c for c, _ in calls] == [["lsof", "-nP", "-t", "-iTCP:18010", "-sTCP:LISTEN"]]


def test_a_port_nothing_listens_on_has_no_server_pid(monkeypatch):
    fake_run(monkeypatch, lambda cmd, **k: done(""))
    assert drive.server_pid(18010) is None


def test_the_server_s_footprint_is_unknown_without_a_port_or_a_listener(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "process_rows", lambda: [])     # nothing that looks like an engine either
    monkeypatch.setattr(drive, "server_pid", never)
    assert drive.server_footprint_gb(None) == (None, None)
    monkeypatch.setattr(drive, "server_pid", lambda port: None)
    fake_run(monkeypatch, never)
    assert drive.server_footprint_gb(18010) == (None, None)


def test_the_server_s_footprint_on_linux_is_hostenv_s(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "IS_MAC", False)
    monkeypatch.setattr(drive, "server_pid", lambda port: 77)
    monkeypatch.setattr(drive, "process_rows", lambda: [(77, 90_000_000, "/usr/bin/llama-server --port 18010")])
    monkeypatch.setattr(hostenv, "linux_process_gb", lambda pid: (pid / 10, pid / 5))
    fake_run(monkeypatch, never)
    assert drive.server_footprint_gb(18010) == (7.7, 15.4)


def test_the_server_s_footprint_on_macos_is_read_from_footprint(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "IS_MAC", True)
    monkeypatch.setattr(drive, "server_pid", lambda port: 77)
    monkeypatch.setattr(drive, "process_rows", lambda: [(77, 90_000_000, "/usr/bin/llama-server --port 18010")])
    calls = fake_run(monkeypatch, lambda cmd, **k: done("  phys_footprint: 90 GB\n  phys_footprint_peak: 2048 MB\n"))
    assert drive.server_footprint_gb(18010) == (90.0, 2.0)
    assert [c for c, _ in calls] == [["footprint", "-p", "77"]]


def test_swap_in_use_on_linux_is_hostenv_s(monkeypatch):
    monkeypatch.setattr(drive, "IS_MAC", False)
    monkeypatch.setattr(hostenv, "linux_swap_used_gb", lambda: 3.25)
    fake_run(monkeypatch, never)
    assert drive.swap_used_gb() == 3.25


def test_swap_in_use_on_macos_is_read_from_sysctl(monkeypatch):
    monkeypatch.setattr(drive, "IS_MAC", True)
    calls = fake_run(monkeypatch, lambda cmd, **k: done("total = 2048.00M  used = 512.00M  free = 1536.00M"))
    assert drive.swap_used_gb() == 0.5
    assert [c for c, _ in calls] == [["sysctl", "-n", "vm.swapusage"]]


def perf_dir(tmp_path: Path, monkeypatch, body: str | None) -> None:
    """drive.BENCHMARKS pointed at a made-up benchmarks/ whose perf/thermal.py has this body (None: no such file),
    with the import state (sys.path, the cached module) put back when the test ends."""
    benchmarks = tmp_path / "benchmarks"
    (benchmarks / "perf").mkdir(parents=True)
    if body is not None:
        (benchmarks / "perf" / "thermal.py").write_text(body)
    monkeypatch.setattr(drive, "BENCHMARKS", benchmarks)
    monkeypatch.setattr(sys, "path", [p for p in sys.path if Path(p).name != "perf"])
    monkeypatch.delitem(sys.modules, "thermal", raising=False)
    monkeypatch.setattr(sys, "dont_write_bytecode", True)


def test_thermal_is_what_the_perf_benchmark_s_reader_says(tmp_path, monkeypatch):
    perf_dir(tmp_path, monkeypatch, "def thermal_pressure():\n    return 'moderate'\n")
    assert drive.thermal() == "moderate"
    monkeypatch.delitem(sys.modules, "thermal", raising=False)


def test_a_thermal_reader_that_fails_is_reported_as_unknown_with_its_error(tmp_path, monkeypatch):
    perf_dir(tmp_path, monkeypatch, "def thermal_pressure():\n    raise OSError('no sensor')\n")
    assert drive.thermal() == "unknown (no sensor)"
    monkeypatch.delitem(sys.modules, "thermal", raising=False)


def test_a_missing_thermal_reader_is_reported_as_unknown(tmp_path, monkeypatch):
    perf_dir(tmp_path, monkeypatch, None)
    assert drive.thermal() == "unknown (No module named 'thermal')"


def test_conditions_are_summarised_as_degraded_by_power_and_throttled_by_heat():
    bad = [{**ON_BATTERY, "t": 1.0}, {**NOMINAL, "low_power": True, "t": 2.0}, {**NOMINAL, "thermal": "heavy", "t": 3.0}]
    assert drive.summarise_conditions(4, bad) == {"samples": 4, "degraded": True, "throttled_share": 0.25, "bad_samples": bad}
    hot = [{**NOMINAL, "thermal": "heavy", "t": 3.0}]
    assert drive.summarise_conditions(3, hot) == {"samples": 3, "degraded": False, "throttled_share": 0.33, "bad_samples": hot}
    assert drive.summarise_conditions(0, []) == {"samples": 0, "degraded": False, "throttled_share": 0.0, "bad_samples": []}


# ---------- processed stories and the operator's skip ----------

def test_the_processed_queue_is_the_record_s_own_when_it_has_one():
    queue = [{"id": 2, "status": drive.PARTIAL}]
    metrics = {"processed": queue, "stories": {"1": {"finished": 1.0}}}
    assert drive.load_processed(metrics, [{"id": 1}, {"id": 2}]) is queue


def test_an_older_record_s_finished_stories_become_done_in_scope_order():
    metrics = {"stories": {"3": {"finished": 3.0, "title": "Third"}, "1": {"finished": 1.0}, "2": {"title": "unfinished"},
                           "9": {"finished": 9.0, "title": "not in this scope"}}}
    assert drive.load_processed(metrics, [{"id": 1}, {"id": 2}, {"id": 3}]) == [
        {"id": 1, "title": None, "status": drive.DONE, "ended_by": "agent"},
        {"id": 3, "title": "Third", "status": drive.DONE, "ended_by": "agent"}]


def skip_file(run: Path) -> Path:
    f = run / drive.CONTROL_DIR / drive.SKIP_FILE
    f.parent.mkdir(parents=True, exist_ok=True)
    return f


def test_a_skip_request_counts_only_for_its_own_story_and_never_names_who_sent_it(tmp_path):
    assert drive.pending_skip(tmp_path, 4) is None                     # no request
    f = skip_file(tmp_path)
    f.write_text("{ not json")
    assert drive.pending_skip(tmp_path, 4) is None
    f.write_text(json.dumps({"story": 4, "reason": "stuck", "by": "someone@example.invalid", "at": 9.0}))
    assert drive.pending_skip(tmp_path, 4) == {"story": 4, "reason": "stuck", "by": drive.OPERATOR, "at": 9.0}
    assert drive.pending_skip(tmp_path, 5) is None                     # another story's request


def test_an_applied_skip_request_is_moved_aside_and_another_story_s_is_left(tmp_path):
    f = skip_file(tmp_path)
    f.write_text(json.dumps({"story": 4, "reason": "stuck"}))
    drive.mark_skip_applied(tmp_path, 5)
    assert f.exists()
    drive.mark_skip_applied(tmp_path, 4)
    assert not f.exists() and json.loads(f.with_name("skip-story-4.applied.json").read_text())["reason"] == "stuck"
    drive.mark_skip_applied(tmp_path, 4)                                # nothing waiting: nothing to do


# ---------- faults in the harness's own bookkeeping ----------

class Boom(RuntimeError):
    pass


def failing(message: str = "injected"):
    def fn():
        raise Boom(message)
    return fn


def test_a_derived_step_that_works_returns_its_result_and_records_nothing(tmp_path):
    assert drive.derived("a step", lambda: 42, "default", run=tmp_path) == 42
    assert drive.STORY_FAULTS == [] and not (tmp_path / "interventions.md").exists()


def test_a_fault_without_a_run_is_kept_with_the_story_and_logged_nowhere(tmp_path, capsys):
    assert drive.derived("a step", failing(), "the default") == "the default"
    assert len(drive.STORY_FAULTS) == 1
    fault = drive.STORY_FAULTS[0]
    assert fault["step"] == "a step" and fault["error"] == "Boom: injected"
    name, line = fault["where"].split(":")
    assert name == Path(__file__).name and int(line) > 0
    assert capsys.readouterr().out == "    HARNESS FAULT in a step (Boom: injected); the story is recorded without it\n"
    assert list(tmp_path.iterdir()) == []


def test_a_fault_with_a_run_is_also_written_to_its_interventions(tmp_path):
    assert drive.derived("a step", failing()) is None and drive.derived("a step", failing(), run=tmp_path) is None
    log = (tmp_path / "interventions.md").read_text()
    assert log.startswith("# Interventions\n\n") and log.count("harness fault in a step: Boom: injected (") == 1
    assert log.rstrip().endswith("); the story was recorded without it")
    assert [f["step"] for f in drive.STORY_FAULTS] == ["a step", "a step"]


def test_a_fault_s_error_is_cut_to_its_limit(tmp_path):
    drive.derived("a step", failing("m" * 1000))
    assert drive.STORY_FAULTS[0]["error"] == ("Boom: " + "m" * 1000)[:drive.FAULT_ERROR_CHARS]


def test_a_fault_while_logging_a_fault_is_recorded_too_and_goes_no_further(tmp_path):
    missing = tmp_path / "no-such-run"                                # interventions.md can't be written there
    assert drive.derived("a step", failing(), "d", run=missing) == "d"
    assert [f["step"] for f in drive.STORY_FAULTS] == ["a step", "interventions log"]
    assert drive.STORY_FAULTS[1]["error"].startswith("FileNotFoundError")


@pytest.mark.parametrize("stop", [SystemExit(75), KeyboardInterrupt()])
def test_a_stop_is_never_taken_for_a_fault(stop):
    def fn():
        raise stop
    with pytest.raises(type(stop)):
        drive.derived("a step", fn, "default")
    assert drive.STORY_FAULTS == []


def test_faults_are_copied_into_the_story_s_record_only_when_there_are_any():
    rec: dict = {}
    drive.keep_faults(rec)
    assert rec == {}
    drive.derived("a step", failing())
    drive.keep_faults(rec)
    assert rec["harness_faults"] == drive.STORY_FAULTS and rec["harness_faults"] is not drive.STORY_FAULTS


def test_interventions_get_their_heading_once_and_a_dated_line_each(tmp_path):
    drive.log_intervention(tmp_path, "first thing")
    drive.log_intervention(tmp_path, "second thing")
    text = (tmp_path / "interventions.md").read_text()
    head, _, body = text.partition("\n\n- ")
    assert head == ("# Interventions\n\nEvery manual or automatic intervention in this run, oldest first. "
                    "The run's numbers should be read with these in mind.")
    entries = ("- " + body).splitlines()
    assert [e.split(" ", 2)[2] for e in entries] == ["first thing", "second thing"]
    for e in entries:
        time.strptime(e.split(" ", 2)[1], "%Y-%m-%dT%H:%M:%SZ")


# ---------- a story's attempts, provenance and time split ----------

def test_a_fresh_story_has_no_earlier_attempts_and_its_record_is_left_alone(tmp_path):
    ev = tmp_path / "e.jsonl"
    assert drive.begin_attempt(PiClient(tmp_path), ev, None, 100.0, {}) == [] and not ev.exists()
    rec = {"agent": {"seconds": 5}, "started": 1.0, "agent_finished": 2.0}
    drive.record_attempts(rec, [])
    assert rec == {"agent": {"seconds": 5}, "started": 1.0, "agent_finished": 2.0}


def test_a_story_s_provenance_names_the_pack_version_it_started_under_only_when_it_moved():
    harness = {"harness_commit": "abc1234", "harness_dirty": False, "harness_release": None}
    assert drive.story_provenance(harness, "pack-v1", "pack-v1") == {
        **harness, "pack_version": "pack-v1", "source": drive.provenance.LIVE}
    assert drive.story_provenance(harness, "pack-v1", "pack-v2") == {
        **harness, "pack_version": "pack-v2", "source": drive.provenance.LIVE, "started_under": {"pack_version": "pack-v1"}}


def test_harness_provenance_is_the_code_s_commit_and_its_release(tmp_path, monkeypatch):
    monkeypatch.setattr(drive.provenance, "at_start", lambda root: {"harness_commit": "abc1234", "harness_dirty": True})
    monkeypatch.setattr(drive.roots, "release_tag", lambda root: "harness-v9")
    assert drive.harness_provenance(tmp_path) == {"harness_commit": "abc1234", "harness_dirty": True,
                                                  "harness_release": "harness-v9"}


def split(wall: float, model: dict | None = None, problems: list[str] | None = None, **extra) -> dict:
    return {"wall_s": wall, "tools_s": 0.0, "compaction_s": 0.0, "other_s": wall, "model": model,
            "accounting": {"version": 1, "ok": not problems, "problems": list(problems or [])}, **extra}


def test_a_story_run_once_is_split_over_its_own_window_and_checked_against_the_agent_s_clock(tmp_path, monkeypatch):
    windows = []
    monkeypatch.setattr(drive, "time_split", lambda ev, log, a, b: windows.append((ev, log, a, b)) or split(30.0, problems=["an old problem"]))
    monkeypatch.setattr(attempts, "split_of", never)
    monkeypatch.setattr(accounting, "draft_figures", never)
    checked = []
    monkeypatch.setattr(accounting, "check", lambda s, agent_seconds=None: checked.append(agent_seconds) or ["an old problem", "a clock problem"])
    rec = {"started": 100.0, "agent_finished": 130.0, "agent": {"seconds": 29.0, "attempts": [{"source": "harness"}]}}
    got = drive.story_time_split(rec, tmp_path / "e.jsonl", tmp_path / "server.log")
    assert windows == [(tmp_path / "e.jsonl", tmp_path / "server.log", 100.0, 130.0)] and checked == [29.0]
    assert got["accounting"] == {"version": 1, "ok": False, "problems": ["an old problem", "a clock problem"]}   # no duplicate
    assert rec["agent"] == {"seconds": 29.0, "attempts": [{"source": "harness"}]}       # one attempt: nothing rewritten


def test_a_story_with_no_agent_record_is_still_split_and_passes_with_no_problems(tmp_path, monkeypatch):
    monkeypatch.setattr(drive, "time_split", lambda *a: split(30.0))
    checked = []
    monkeypatch.setattr(accounting, "check", lambda s, agent_seconds=None: checked.append(agent_seconds) or [])
    got = drive.story_time_split({"started": 1.0, "agent_finished": 31.0}, tmp_path / "e", tmp_path / "s")
    assert checked == [None] and got["accounting"]["ok"] is True and got["accounting"]["problems"] == []


def restarted_story(monkeypatch, tmp_path: Path, log_split: dict, live_split: dict):
    """A story with one attempt the log recorded and one the harness ran; returns (rec, calls)."""
    calls = {"split_of": [], "draft": []}
    monkeypatch.setattr(drive, "time_split", lambda *a: live_split)
    monkeypatch.setattr(attempts, "split_of", lambda ev, log, a: calls["split_of"].append(a["attempt"]) or log_split)
    monkeypatch.setattr(accounting, "draft_figures",
                        lambda ev, log, windows: calls["draft"].append(windows) or {"draft_acceptance": 0.5})
    monkeypatch.setattr(accounting, "check", lambda s, agent_seconds=None: [])
    rec = {"started": 500.0, "agent_finished": 530.0, "agent": {"seconds": 999.0, "attempts": [
        {"attempt": 1, "source": "log", "started": 100.0, "ended": 200.0, "seconds": 100.0},
        {"attempt": 2, "source": "harness", "started": 500.0, "ended": 530.0, "seconds": 29.0}]}}
    return rec, calls


def test_a_restarted_story_is_split_attempt_by_attempt_and_summed(tmp_path, monkeypatch):
    model = {"source": "client-stream", "requests": 2, "prefill_s": 1.0, "prefill_tokens": 10, "decode_s": 1.0,
             "decode_tokens": 10, "cached_tokens": 0, "prefill_tok_s": 10.0, "decode_tok_s": 10.0}
    log_split = split(100.0, dict(model), between_sessions_s=20.0, suspended_s=5.0)
    live_split = split(30.0, dict(model))
    rec, calls = restarted_story(monkeypatch, tmp_path, log_split, live_split)
    got = drive.story_time_split(rec, tmp_path / "e.jsonl", tmp_path / "server.log")
    assert calls["split_of"] == [1]                                   # only the attempt the log recorded
    first, second = rec["agent"]["attempts"]
    assert first["time_split"] is log_split and second["time_split"] is live_split
    assert first["seconds"] == 75.0                                   # its span less the waits and the sleep
    assert second["seconds"] == 29.0                                  # the harness's own clock: kept
    assert rec["agent"]["seconds"] == 104.0
    assert got["attempts"] == 2 and got["wall_s"] == 130.0
    assert calls["draft"] == [[(100.0, 200.0), (500.0, 530.0)]]       # draft figures over every attempt's window
    assert got["model"]["draft_acceptance"] == 0.5 and got["model"]["requests"] == 4


def test_a_restarted_story_with_no_model_calls_in_any_attempt_gets_no_draft_figures(tmp_path, monkeypatch):
    rec, calls = restarted_story(monkeypatch, tmp_path, split(100.0), split(30.0))
    got = drive.story_time_split(rec, tmp_path / "e.jsonl", tmp_path / "server.log")
    assert got["model"] is None and calls["draft"] == []
    assert rec["agent"]["attempts"][0]["seconds"] == 100.0 and rec["agent"]["seconds"] == 129.0


def test_a_story_skipped_before_its_restart_takes_every_attempt_s_split_from_the_log(tmp_path, monkeypatch):
    rec, calls = restarted_story(monkeypatch, tmp_path, split(50.0), split(30.0))
    rec["agent"]["attempts"][1].update(source="log", seconds=None)
    got = drive.story_time_split(rec, tmp_path / "e.jsonl", tmp_path / "server.log")
    assert calls["split_of"] == [1, 2]
    assert [a["seconds"] for a in rec["agent"]["attempts"]] == [50.0, 50.0] and rec["agent"]["seconds"] == 100.0
    assert got["wall_s"] == 100.0


def test_the_time_split_is_accounting_s_over_the_given_window(tmp_path, monkeypatch):
    seen = []
    monkeypatch.setattr(accounting, "time_split", lambda *a: seen.append(a) or {"wall_s": 1.0})
    assert drive.time_split(tmp_path / "e", tmp_path / "s", 1.0, 2.0) == {"wall_s": 1.0}
    assert seen == [(tmp_path / "e", tmp_path / "s", 1.0, 2.0)]


# ---------- stopping the run ----------

def test_a_story_the_guards_did_not_stop_carries_on(tmp_path):
    drive.stop_if_machine_unfit(tmp_path, 3, {"aborted_swap": False, "aborted_memory": False})
    drive.stop_if_machine_unfit(tmp_path, 3, {})
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("conditions, guard", [
    ({"aborted_swap": True, "aborted_memory": False}, "swap"),
    ({"aborted_swap": False, "aborted_memory": True}, "memory"),
    ({"aborted_swap": True, "aborted_memory": True}, "memory"),
])
def test_a_story_a_guard_stopped_ends_the_run_as_machine_unfit(tmp_path, monkeypatch, capsys, conditions, guard):
    recorded = []
    monkeypatch.setattr(drive.machine_fit, "record_unfit", lambda *a: recorded.append(a))
    c = {**conditions, "swap_start_gb": 1.0, "swap_max_gb": 6.5, "free_min_pct": 7.0}
    with pytest.raises(SystemExit) as e:
        drive.stop_if_machine_unfit(tmp_path, 3, c)
    assert e.value.code == drive.machine_fit.EXIT_MACHINE_UNFIT
    reason = f"{guard} guard: swap 1.0 -> 6.5 GB, free memory at least 7.0%"
    assert recorded == [(tmp_path, 3, reason, 1.0, 6.5, 7.0)]
    assert capsys.readouterr().err == (f"[story 3] stopped by the {reason}. Not checkpointed; the run resumes once the "
                                       f"machine has recovered (machine_fit.py).\n")


def test_missing_resources_and_interrupted_scoring_each_stop_the_run_with_their_own_label(capsys):
    drive.stop_if_missing_resources(2, {"all_green": False}, {"harness_fault": None})
    assert capsys.readouterr().err == ""
    for prefix, label in ((drive.gates.MISSING_RESOURCES, "MISSING RESOURCES"), (drive.gates.SCORING_INTERRUPTED, "SCORING INTERRUPTED")):
        with pytest.raises(SystemExit) as e:
            drive.stop_if_missing_resources(2, {}, {"harness_fault": f"{prefix} the reason"})
        assert e.value.code == drive.EXIT_MISSING_RESOURCES
        assert capsys.readouterr().err == (f"{label}: the reason. Story 2's scores are void: fix it, re-score the story "
                                           f"(gates.py), then re-run to continue with the next story.\n")


# ---------- labels and work directories ----------

def test_a_run_is_labelled_and_named_by_its_place_in_the_results_and_its_work_dir_is_short_and_neutral(tmp_path, monkeypatch):
    """The agent's cwd is under its work dir, and pi puts the cwd in the system prompt: the old name
    (<model>__<engine>__…__benchmarks__vidi__<run>) told every model it was in a benchmark, and 594 tool calls
    mistyped it. The work dir is now WORK_ROOT/<id>, the id a hash of the long name, which stays the name of a
    symlink under the bench home for people and tools (link_work_dir)."""
    monkeypatch.setattr(drive, "REPO_ROOT", tmp_path / "repo")
    monkeypatch.setattr(drive, "WORK_ROOT", tmp_path / "w")
    combo = tmp_path / "repo" / "combinations" / "fam" / "ver" / "size" / "os" / "ram" / "stack" / "benchmarks" / "vidi" / "r1"
    assert drive.combination_label(combo) == "fam/ver/size/os/ram/stack"
    assert drive.work_dir_name(combo) == "fam__ver__size__os__ram__stack__benchmarks__vidi__r1"
    work = drive.work_dir_for(combo)
    assert work.parent == tmp_path / "w" and re.fullmatch(f"[0-9a-f]{{{drive.WORK_ID_CHARS}}}", work.name) and drive.WORK_ID_CHARS == 10
    assert work.name == drive.work_id("fam__ver__size__os__ram__stack__benchmarks__vidi__r1")
    for word in ("fam", "stack", "bench", "vidi", "r1"):
        assert word not in str(work.relative_to(tmp_path))
    ref = tmp_path / "repo" / "benchmarks" / "reference" / "vidi" / "some-stack" / "run-2"
    assert drive.combination_label(ref) == "reference/some-stack"
    assert drive.work_dir_name(ref) == "benchmarks__reference__vidi__some-stack__run-2"
    elsewhere = tmp_path / "elsewhere" / "run-9"
    assert drive.combination_label(elsewhere) == "run-9" and drive.work_dir_name(elsewhere) == "run-9"
    assert len({drive.work_dir_for(r) for r in (combo, ref, elsewhere)}) == 3
    assert drive.WORK_ROOT_NAME == ".w"                                       # ~/.w by default (VIDI_WORK_ROOT overrides)


def test_the_long_name_is_a_symlink_to_the_short_work_dir_and_a_run_from_before_is_moved_there(tmp_path, monkeypatch):
    monkeypatch.setattr(drive, "REPO_ROOT", tmp_path / "repo")
    monkeypatch.setattr(drive, "WORK_ROOT", tmp_path / "w")
    monkeypatch.setattr(drive, "WORK_LINKS", tmp_path / "bench" / "work")
    run = tmp_path / "repo" / "combinations" / "fam" / "ver" / "size" / "os" / "ram" / "stack" / "benchmarks" / "vidi" / "r1"
    work = drive.work_dir_for(run)
    link = tmp_path / "bench" / "work" / drive.work_dir_name(run)
    # A new run: the link is made (its target may not exist yet: setup makes the workspace after).
    drive.link_work_dir(run, work)
    assert link.is_symlink() and link.resolve() == work.resolve() and not work.exists()
    drive.link_work_dir(run, work)                                             # again: nothing changes
    assert link.is_symlink() and link.resolve() == work.resolve()
    # A run that began under an earlier harness has a real directory at the long name: moved, and linked.
    link.unlink()
    (link / "workspace" / "src").mkdir(parents=True)
    (link / "workspace" / "src" / "a.ts").write_text("the agent's work so far")
    drive.link_work_dir(run, work)
    assert link.is_symlink() and (work / "workspace" / "src" / "a.ts").read_text() == "the agent's work so far"
    # Both a real directory at the long name and the short dir: nobody can say which is the run's. Stop.
    link.unlink()
    (link / "workspace").mkdir(parents=True)
    with pytest.raises(SystemExit) as e:
        drive.link_work_dir(run, work)
    assert str(link) in str(e.value) and str(work) in str(e.value)


def test_set_pack_points_every_pack_global_at_the_new_pack(tmp_path, monkeypatch):
    for name in ("PK", "PACK", "SPEC", "PROMPT_TMPL"):
        monkeypatch.setattr(drive, name, getattr(drive, name))
    pack = tmp_path / "packs" / "covpack"
    make_spec(pack)
    monkeypatch.setenv("SPEC_BENCH_PACK_DIR", str(pack))
    drive.set_pack("covpack")
    assert drive.PK.name == "covpack" and drive.PACK == pack.resolve() and drive.SPEC == pack.resolve() / "spec"
    assert drive.PROMPT_TMPL == drive.PK.template and drive.PK.stories == {1: "001-first"}


# ---------- how a story ended, in one word ----------

@pytest.mark.parametrize("agent, skip, checked, reason", [
    ({"finished": True, "nudges": 0}, None, True, "agent-finished"),
    ({"finished": True, "nudges": 1}, None, True, "stop-message-then-finished"),
    ({"finished": False, "nudges": 1}, {"by": drive.STOP_SENT_BY}, True, "stop-message-exhausted"),
    ({"finished": False, "nudges": 0}, {"by": drive.CAP_BY}, True, "cap-time"),
    ({"finished": False, "nudges": 1}, {"by": drive.OPERATOR}, True, "operator-skip"),
    ({"finished": False, "nudges": 0, "stalled": False, "ended_in_error": True}, None, True, "engine-fault-gave-up"),
    ({"finished": False, "nudges": 0, "stalled": False, "ended_in_error": False}, None, True, "engine-fault-gave-up"),   # no session
    ({"finished": False, "nudges": 0, "stalled": True}, None, True, "stalled"),
    ({"finished": False, "nudges": 0, "stalled": False}, None, False, "harness-fault"),
])
def test_a_story_s_end_reason_is_one_word_from_what_its_record_says(agent, skip, checked, reason):
    assert drive.end_reason(agent, skip, checked) == reason


def test_the_interventions_of_a_story_are_counted_by_kind_and_in_all():
    assert drive.interventions_of(resumes=2, nudges=1, toolcall_text_resumes=3) == {
        "total": 6, "stop_message": 1, "toolcall_text_resumes": 3, "error_resumes": 2}


# ---------- the agent's launch ----------

def test_an_agent_is_launched_in_the_world_it_was_given_or_the_run_s_and_its_temp_dir_is_made(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(drive.sandbox, "launch", lambda *a: calls.append(a) or "launched")
    mine, theirs = sandbox.World(run="mine"), sandbox.World(run="theirs")
    own = tmp_path / "w"
    assert drive.launch_agent(["pi"], own, {"HOME": "/h"}, {"T": "t"}, mine) == "launched"
    assert (own / drive.AGENT_TMP).is_dir() and calls == [(["pi"], own, mine, {"HOME": "/h"}, {"T": "t"})]
    monkeypatch.setattr(drive, "WORLD", theirs)
    drive.launch_agent(["pi"], own, {})
    assert calls[-1] == (["pi"], own, theirs, {}, None)


def test_the_prompt_names_the_ports_the_agent_may_serve_on_by_their_variables():
    paragraph = drive.harness_paragraph(3)
    assert paragraph.endswith(drive.PORTS_PROMPT)
    assert "$AGENT_PORT_FIRST to $AGENT_PORT_LAST" in drive.PORTS_PROMPT and "16 ports" in drive.PORTS_PROMPT
    assert sandbox.PORT_FIRST_ENV == "AGENT_PORT_FIRST" and sandbox.PORT_LAST_ENV == "AGENT_PORT_LAST"


def test_the_agent_s_own_commits_carry_a_name_that_says_nothing_and_the_harness_s_keep_theirs():
    assert drive.AGENT_GIT_IDENTITY == {"GIT_AUTHOR_NAME": "agent", "GIT_AUTHOR_EMAIL": "agent@localhost.invalid",
                                        "GIT_COMMITTER_NAME": "agent", "GIT_COMMITTER_EMAIL": "agent@localhost.invalid"}
    assert drive.GIT_IDENTITY["GIT_AUTHOR_NAME"] == "vidi-agent"
    assert "vidi" not in " ".join(drive.AGENT_GIT_IDENTITY.values())


# ---------- the footprint of a containerised engine ----------

def test_the_engine_is_measured_not_the_container_port_shim(monkeypatch):
    drive.reset_engine_pid_cache()
    """The listener on the port is podman's shim; the engine is the big process beside it."""
    monkeypatch.setattr(drive, "server_pid", lambda port: 101)
    monkeypatch.setattr(drive, "process_rows", lambda: [
        (101, 2048, "/usr/libexec/podman/rootlessport"),
        (103, 92_000_000, "gufo serve --host 0.0.0.0 llm --model /models/x.gguf"),
    ])
    assert drive.engine_pid(8080) == 103


def test_a_plain_engine_on_the_port_is_used_as_it_is(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "server_pid", lambda port: 200)
    monkeypatch.setattr(drive, "process_rows", lambda: [(200, 90_000_000, "/usr/bin/llama-server --port 18010")])
    assert drive.engine_pid(18010) == 200


def test_no_listener_still_finds_the_engine_by_name(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "server_pid", lambda port: None)
    monkeypatch.setattr(drive, "process_rows", lambda: [(300, 88_000_000, "gufo serve llm --model x.gguf")])
    assert drive.engine_pid(8080) == 300


def test_nothing_that_looks_like_an_engine_is_none(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "server_pid", lambda port: 101)
    monkeypatch.setattr(drive, "process_rows", lambda: [(101, 2048, "conmon --api-version 1")])
    assert drive.engine_pid(8080) is None


def test_the_pid_is_looked_up_once_and_kept(monkeypatch):
    """Finding the engine lists the process table. The condition sampler polls in a loop, and doing it per tick
    slowed the loop enough that it recorded the FIRST low memory reading instead of the lowest."""
    drive.reset_engine_pid_cache()
    looks = []
    monkeypatch.setattr(drive, "server_pid", lambda port: None)
    monkeypatch.setattr(drive, "process_rows",
                        lambda: looks.append(1) or [(300, 88_000_000, "gufo serve llm --model x.gguf")])
    for _ in range(25):
        assert drive.engine_pid(8080) == 300
    assert len(looks) == 1


def test_clearing_the_cache_makes_it_look_again(monkeypatch):
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "server_pid", lambda port: None)
    monkeypatch.setattr(drive, "process_rows", lambda: [(300, 88_000_000, "gufo serve llm --model x.gguf")])
    assert drive.engine_pid(8080) == 300
    drive.reset_engine_pid_cache()
    monkeypatch.setattr(drive, "process_rows", lambda: [(400, 88_000_000, "/usr/bin/llama-server --port 1")])
    assert drive.engine_pid(8080) == 400


def test_process_rows_keeps_only_well_formed_lines(monkeypatch):
    ps_output = "  12  3400 /usr/bin/llama-server --port 1\n  PID RSS COMMAND\n  13  notanumber cmd\n  14\n  15  5 x y z\n"
    monkeypatch.setattr(drive.subprocess, "run", lambda *a, **k: SimpleNamespace(stdout=ps_output))
    assert drive.process_rows() == [(12, 3400, "/usr/bin/llama-server --port 1"), (15, 5, "x y z")]


# ---------- the memory snapshot at a story's start ----------

def test_the_memory_snapshot_joins_the_total_the_weights_and_the_engine_s_log(monkeypatch, tmp_path):
    drive.reset_engine_pid_cache()
    run = tmp_path / "run"
    run.mkdir()
    (run / "server.log").write_text("0.0 W srv  alloc:  - making room for prompt cache entry, removing oldest entry (size = 4096.0 MiB)\n")
    root = tmp_path / "install"
    (root / "models").mkdir(parents=True)
    (root / "models/m.gguf").write_bytes(b"w" * 2048)
    env = root / "install.env"
    env.write_text('MODEL_SUBDIR="models"\nMODEL_FILE="m.gguf"\n')
    monkeypatch.setattr(drive, "server_footprint_gb", lambda port: (90.0, 95.0))
    monkeypatch.setattr(drive, "server_process_detail", lambda port: (None, None))
    snap = drive.memory_at_story_start(run, 18010, env)
    assert snap["resident_mib"] == 90.0 * 1024
    assert snap["model_bytes"] == 2048
    assert snap["prompt_cache"]["evictions"] == 1 and snap["prompt_cache"]["evicted_mib"] == 4096.0


def test_without_an_install_manifest_the_snapshot_still_has_the_total_and_the_weights_are_unknown(monkeypatch, tmp_path):
    monkeypatch.setattr(drive, "server_footprint_gb", lambda port: (12.0, 13.0))
    monkeypatch.setattr(drive, "server_process_detail", lambda port: (None, None))
    snap = drive.memory_at_story_start(tmp_path, 18010, None)
    assert snap["resident_mib"] == 12.0 * 1024 and snap["model_bytes"] is None


def test_a_server_whose_total_cannot_be_read_gives_none_not_zero(monkeypatch, tmp_path):
    monkeypatch.setattr(drive, "server_footprint_gb", lambda port: (None, None))
    monkeypatch.setattr(drive, "server_process_detail", lambda port: (None, None))
    assert drive.memory_at_story_start(tmp_path, 18010, None)["resident_mib"] is None
    assert drive.memory_at_story_start(tmp_path, None, None)["resident_mib"] is None       # no port to ask about


# ---- the server's memory detail: macOS footprint categories, Linux anonymous/file split ----------------------------

def test_the_server_detail_is_the_footprint_table_on_a_mac(monkeypatch):
    monkeypatch.setattr(drive, "IS_MAC", True)
    monkeypatch.setattr(drive, "engine_pid", lambda port: 4242)
    seen = []
    def run(cmd, **kw):
        seen.append(cmd)
        return SimpleNamespace(stdout="  61 MB  0 B  0 B  3  IOAccelerator\n")
    monkeypatch.setattr(drive.subprocess, "run", run)
    assert drive.server_process_detail(8011) == ("  61 MB  0 B  0 B  3  IOAccelerator\n", None)
    assert seen == [["footprint", "-p", "4242"]]


def test_the_server_detail_is_the_anonymous_and_file_split_on_linux(monkeypatch):
    monkeypatch.setattr(drive, "IS_MAC", False)
    monkeypatch.setattr(drive, "engine_pid", lambda port: 4242)
    monkeypatch.setattr(drive.hostenv, "linux_process_split", lambda pid: {"anon_mib": 1.0, "file_mib": 2.0} if pid == 4242 else None)
    assert drive.server_process_detail(8011) == (None, {"anon_mib": 1.0, "file_mib": 2.0})


def test_the_server_detail_is_nothing_when_there_is_no_port_or_no_server(monkeypatch):
    monkeypatch.setattr(drive, "engine_pid", lambda port: None)
    assert drive.server_process_detail(None) == (None, None)       # no port to ask about
    assert drive.server_process_detail(8011) == (None, None)       # nothing listening


def test_the_story_start_snapshot_carries_the_detail_it_was_given(monkeypatch, tmp_path):
    monkeypatch.setattr(drive, "server_footprint_gb", lambda port: (90.0, 95.0))
    monkeypatch.setattr(drive, "server_process_detail", lambda port: ("  56 MB  0 B  0 B  1  IOAccelerator\n", None))
    snap = drive.memory_at_story_start(tmp_path, 18010, None)
    assert snap["footprint_categories_mib"] == {"IOAccelerator": 56.0}
    monkeypatch.setattr(drive, "server_process_detail", lambda port: (None, {"anon_mib": 5.0, "file_mib": 6.0}))
    assert drive.memory_at_story_start(tmp_path, 18010, None)["process_split_mib"] == {"anon_mib": 5.0, "file_mib": 6.0}


def test_a_storys_tag_is_story_and_its_number_in_two_digits():
    # Story 23 (code.lake_repo): the lake keeps the tag as refs/runs/<node>/<run>/story/NN, as the story folders.
    assert [drive.STORY_TAG.format(n) for n in (1, 9, 10, 99, 100)] == ["story-01", "story-09", "story-10", "story-99", "story-100"]
