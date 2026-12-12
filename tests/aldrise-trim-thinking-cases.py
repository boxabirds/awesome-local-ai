#!/usr/bin/env python3
"""Checks of the cut-thinking trim in lib/runtime/aldrise/serve_with_default_effort.py.

Run by tests/aldrise-test.sh, one check per call, so each shows as its own line there:

    aldrise-trim-thinking-cases.py --list FIXTURE            the checks, one "id<TAB>description" per line
    aldrise-trim-thinking-cases.py SHIM FIXTURE CHECK_ID     exit 0 when the check holds

FIXTURE is tests/data/aldrise-recorded-thinking.json: thinking text of single replies taken from a
benchmark run's records (cut by the engine's guard, cut by the model copying earlier cuts, and
complete), and a few written cases for endings the records do not hold (marked synthetic).
Needs no server, no Docker and no GPU: the server is a stand-in ASGI app.
"""
import asyncio
import importlib.util
import json
import sys

CHAT_PATH = "/v1/chat/completions"
OTHER_PATH = "/tokenize"
# How the stand-in server splits thinking into stream events: one character at a time, a few, and
# the whole text at once (what a client sees must not depend on it).
CHUNK_SIZES = (1, 7, 0)
WHOLE = 0
# Body pieces of this many bytes cut stream events (and multi-byte characters) in the middle.
BODY_PIECE_BYTES = 5
TOOL_CALL_DELTA = {"tool_calls": [{"index": 0, "id": "call_1", "type": "function",
                                   "function": {"name": "read", "arguments": "{\"path\": \"a.ts\"}"}}]}
USAGE = {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}
HTTP_OK = 200
HTTP_ERROR = 500
EXIT_FAIL = 1
EXIT_USAGE = 2


def load_shim(path):
    spec = importlib.util.spec_from_file_location("shim", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def frame(obj):
    return ("data: " + json.dumps(obj, ensure_ascii=False) + "\n\n").encode("utf-8")


def chunk_event(delta, finish=None):
    return {"id": "chatcmpl-1", "object": "chat.completion.chunk", "created": 1, "model": "m",
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}


def stream_frames(thinking, size, after=("tool", "finish", "usage", "done")):
    """The stream the server sends for a reply with this thinking, as a list of event frames."""
    pieces = [thinking] if size == WHOLE else [thinking[i:i + size] for i in range(0, len(thinking), size)]
    frames = [frame(chunk_event({"reasoning_content": p})) for p in pieces if p]
    tail = {"tool": frame(chunk_event(TOOL_CALL_DELTA)),
            "content": frame(chunk_event({"content": "Done."})),
            "finish": frame(chunk_event({}, "tool_calls")),
            "usage": frame({"id": "chatcmpl-1", "object": "chat.completion.chunk", "choices": [], "usage": USAGE}),
            "done": b"data: [DONE]\n\n"}
    return frames + [tail[name] for name in after]


def call(shim, bodies, content_type, path=CHAT_PATH, status=HTTP_OK, wrapper=None):
    """Send one request through the wrapper to a stand-in server that answers with these body pieces.
    Returns (start message, list of body pieces the client received, the wrapper)."""
    async def app(scope, receive, send):
        headers = [(b"content-type", content_type.encode())]
        if not content_type.startswith("text/event-stream"):
            headers.append((b"content-length", str(sum(map(len, bodies))).encode()))
        await send({"type": "http.response.start", "status": status, "headers": headers})
        for i, body in enumerate(bodies):
            await send({"type": "http.response.body", "body": body, "more_body": i < len(bodies) - 1})

    sent = []

    async def send(message):
        sent.append(message)

    async def receive():
        return {"type": "http.request", "body": b"{}", "more_body": False}

    wrapper = wrapper or shim.TrimCutThinking(app)
    wrapper.app = app
    asyncio.run(wrapper({"type": "http", "method": "POST", "path": path, "headers": []}, receive, send))
    starts = [m for m in sent if m["type"] == "http.response.start"]
    assert len(starts) == 1, f"{len(starts)} response starts"
    assert sent[0]["type"] == "http.response.start", "the start did not come first"
    assert not sent[-1].get("more_body", False), "the last body piece says more is coming"
    return starts[0], [m.get("body", b"") for m in sent if m["type"] == "http.response.body"], wrapper


def parse_stream(raw):
    """(thinking text, the frames that are not thinking) of a received stream."""
    thinking, others = [], []
    for part in raw.split(b"\n\n"):
        if not part:
            continue
        payload = part[len(b"data: "):]
        event = None if payload == b"[DONE]" else json.loads(payload)
        choices = (event or {}).get("choices") or []
        delta = choices[0].get("delta", {}) if choices else {}
        if "reasoning_content" in delta:
            thinking.append(delta["reasoning_content"])
        else:
            others.append(part + b"\n\n")
    return "".join(thinking), others


def expect(condition, message):
    if not condition:
        raise AssertionError(message)


# ---- the checks ------------------------------------------------------------

def check_text(shim, case):
    text = case["reasoning"]
    out, fired = shim.trim_cut_thinking(text)
    if case["kind"] == "normal":
        expect(not fired and out == text, f"complete thinking was changed: ...{out[-80:]!r}")
        return
    note = shim.CUT_THINKING_NOTE
    expect(fired, f"not seen as cut: ...{text[-60:]!r}")
    expect(out.endswith(note), f"does not end with the closing note: ...{out[-80:]!r}")
    kept = out[:-len(note)].rstrip()
    if kept.endswith(shim.CODE_FENCE) and not text.startswith(kept):
        kept = kept[:-len(shim.CODE_FENCE)].rstrip()   # a fence the trim closed
    expect(text.startswith(kept), "the kept part is not the beginning of the original")
    expect(len(kept) < len(text.rstrip()), "nothing was removed")
    expect(not kept or shim.thinking_is_complete(kept) or "\n" in text[len(kept):len(kept) + 2] or kept.endswith(":"),
           f"the kept part does not end at a sentence or line end: ...{kept[-60:]!r}")
    expect(shim.trim_cut_thinking(out) == (out, False), "trimming the result again changes it")
    expect(out.count(shim.CODE_FENCE) % 2 == 0, "the result leaves a code fence open")


def check_stream(shim, case):
    text = case["reasoning"]
    want, fired = shim.trim_cut_thinking(text)
    for size in CHUNK_SIZES:
        frames = stream_frames(text, size)
        _, bodies, wrapper = call(shim, frames, "text/event-stream")
        got, others = parse_stream(b"".join(bodies))
        expect(got == want, f"chunks of {size}: stream gave ...{got[-70:]!r}, the whole-reply trim gives ...{want[-70:]!r}")
        expect(others == frames[-4:], f"chunks of {size}: the frames after the thinking were changed or reordered")
        expect(wrapper.trimmed == (1 if fired else 0), f"chunks of {size}: counted {wrapper.trimmed} trims")


def check_stream_split_bodies(shim, case):
    text = case["reasoning"]
    want, _ = shim.trim_cut_thinking(text)
    raw = b"".join(stream_frames(text, 7))
    pieces = [raw[i:i + BODY_PIECE_BYTES] for i in range(0, len(raw), BODY_PIECE_BYTES)]
    _, bodies, _ = call(shim, pieces, "text/event-stream")
    got, _ = parse_stream(b"".join(bodies))
    expect(got == want, f"body pieces of {BODY_PIECE_BYTES} bytes: ...{got[-70:]!r} is not ...{want[-70:]!r}")


def check_stream_lag(shim, case):
    """Only the unfinished sentence is held back: after each event, what the client has is the
    text up to the last sentence or line end, and never less."""
    text = case["reasoning"]
    streamer = shim.ThinkingStream()
    fed, out = "", ""
    worst = 0
    for i in range(0, len(text), 7):
        piece = text[i:i + 7]
        fed += piece
        out += streamer.feed(piece)
        expect(fed.startswith(out), "the client was sent text the server did not send")
        held = fed[len(out):]
        expect(shim.last_sentence_end(held) == 0, f"a finished sentence was held back: {held[:80]!r}")
        worst = max(worst, len(held))
    expect(worst <= shim.HOLD_BACK_MAX_CHARS, f"held back {worst} characters")


def check_json(shim, case):
    text = case["reasoning"]
    want, fired = shim.trim_cut_thinking(text)
    reply = {"id": "chatcmpl-1", "object": "chat.completion", "model": "m", "usage": USAGE,
             "choices": [{"index": 0, "finish_reason": "tool_calls",
                          "message": {"role": "assistant", "content": "", "reasoning_content": text,
                                      "tool_calls": TOOL_CALL_DELTA["tool_calls"]}}]}
    raw = json.dumps(reply).encode()
    start, bodies, wrapper = call(shim, [raw[:20], raw[20:]], "application/json")
    body = b"".join(bodies)
    got = json.loads(body)
    expect(got["choices"][0]["message"]["reasoning_content"] == want, "the reply's thinking is not the trimmed text")
    got["choices"][0]["message"]["reasoning_content"] = text
    expect(got == reply, "something other than the thinking changed")
    expect(int(dict(start["headers"])[b"content-length"]) == len(body), "content-length is not the body's length")
    expect(wrapper.trimmed == (1 if fired else 0), f"counted {wrapper.trimmed} trims")
    if not fired:
        expect(body == raw, "a reply that needed no trim was not passed through byte for byte")


def check_no_note(shim, case):
    """With the note left out, a cut reply's thinking is what the note would have followed, and nothing
    else differs: whole, through the wrapper unstreamed, and streamed."""
    text = case["reasoning"]
    with_note, _ = shim.trim_cut_thinking(text)
    out, fired = shim.trim_cut_thinking(text, note=False)
    note = shim.CUT_THINKING_NOTE
    expect(fired, f"not seen as cut: ...{text[-60:]!r}")
    expect(note not in out, f"the note is there: ...{out[-80:]!r}")
    kept = with_note[:-len(note)]
    if kept.endswith(shim.NOTE_SEPARATOR):
        kept = kept[:-len(shim.NOTE_SEPARATOR)]
    expect(out == kept, f"not the with-note text less the note: ...{out[-70:]!r} against ...{kept[-70:]!r}")
    expect(len(out) < len(text.rstrip()), "nothing was removed")
    expect(out.count(shim.CODE_FENCE) % 2 == 0, "the result leaves a code fence open")
    reply = {"id": "chatcmpl-1", "object": "chat.completion", "model": "m", "usage": USAGE,
             "choices": [{"index": 0, "finish_reason": "stop",
                          "message": {"role": "assistant", "content": "x", "reasoning_content": text}}]}
    _, bodies, wrapper = call(shim, [json.dumps(reply).encode()], "application/json",
                              wrapper=shim.TrimCutThinking(None, note=False))
    got = json.loads(b"".join(bodies))["choices"][0]["message"]["reasoning_content"]
    expect(got == out and wrapper.trimmed == 1, f"unstreamed through the wrapper: ...{got[-70:]!r}")
    for size in CHUNK_SIZES:
        frames = stream_frames(text, size)
        _, bodies, wrapper = call(shim, frames, "text/event-stream", wrapper=shim.TrimCutThinking(None, note=False))
        got, others = parse_stream(b"".join(bodies))
        expect(got == out, f"chunks of {size}: stream gave ...{got[-70:]!r}, the whole-reply trim gives ...{out[-70:]!r}")
        expect(others == frames[-4:], f"chunks of {size}: the frames after the thinking were changed or reordered")
        expect(wrapper.trimmed == 1, f"chunks of {size}: counted {wrapper.trimmed} trims")


def check_no_note_leaves_complete(shim, fixture):
    for case in fixture["cases"]:
        if case["kind"] == "normal":
            text = case["reasoning"]
            expect(shim.trim_cut_thinking(text, note=False) == (text, False), f"{case['name']}: complete thinking was changed")


def by_name(fixture, name):
    return next(c for c in fixture["cases"] if c["name"] == name)


def check_untouched(shim, fixture):
    cut = by_name(fixture, "cut-imitated-1")["reasoning"]
    raw = json.dumps({"choices": [{"message": {"reasoning_content": cut}}]}).encode()
    for label, kwargs in (("another path", {"path": OTHER_PATH}), ("an error reply", {"status": HTTP_ERROR})):
        _, bodies, wrapper = call(shim, [raw], "application/json", **kwargs)
        expect(b"".join(bodies) == raw and wrapper.trimmed == 0, f"{label} was changed")
    for label, raw in (("a body that is not JSON", b"not json"), ("JSON that is not a reply", b"[1]"),
                       ("a reply with no thinking", json.dumps({"choices": [{"message": {"content": "hi"}}]}).encode())):
        _, bodies, _ = call(shim, [raw], "application/json")
        expect(b"".join(bodies) == raw, f"{label} was changed")
    odd = b": keep-alive\n\n" + b"data: not json\n\n" + b"data: [DONE]\n\n"
    _, bodies, _ = call(shim, [odd], "text/event-stream")
    expect(b"".join(bodies) == odd, "stream lines that are not chat events were changed")


def check_counts(shim, fixture, capsys_lines):
    cut = by_name(fixture, "cut-imitated-1")["reasoning"]
    whole = by_name(fixture, "normal-one-paragraph")["reasoning"]
    wrapper = None
    for text in (cut, whole, cut, ""):
        _, _, wrapper = call(shim, stream_frames(text, 7), "text/event-stream", wrapper=wrapper)
    expect((wrapper.with_thinking, wrapper.trimmed) == (3, 2),
           f"counted {wrapper.trimmed} trims in {wrapper.with_thinking} replies with thinking, expected 2 in 3")
    lines = [l for l in capsys_lines() if l.startswith(shim.TRIM_LOG_PREFIX)]
    expect(len(lines) == 2, f"{len(lines)} log lines for 2 trims: {lines}")
    expect("2 of 3" in lines[-1], f"the log line does not carry the running count: {lines[-1]!r}")


def check_content_reply(shim, fixture):
    """Thinking followed by text, not a tool call; and thinking that is the whole reply."""
    cut = by_name(fixture, "cut-imitated-2")["reasoning"]
    want, _ = shim.trim_cut_thinking(cut)
    for after in (("content", "finish", "usage", "done"), ("finish", "usage", "done")):
        frames = stream_frames(cut, 7, after)
        _, bodies, _ = call(shim, frames, "text/event-stream")
        got, others = parse_stream(b"".join(bodies))
        expect(got == want and others == frames[-len(after):], f"thinking followed by {after[0]}: wrong stream")


def check_broken_stream(shim, fixture):
    """A stream that ends inside the thinking with no closing event (the server died): nothing is
    dropped and nothing is added."""
    cut = by_name(fixture, "cut-imitated-1")["reasoning"]
    _, bodies, wrapper = call(shim, stream_frames(cut, 7, ()), "text/event-stream")
    got, _ = parse_stream(b"".join(bodies))
    expect(got == cut and wrapper.trimmed == 0, "a stream with no end was trimmed or lost text")


def check_long_unbroken(shim, fixture):
    """Text with no sentence or line end for longer than the hold-back limit is let through."""
    text = "x" * (shim.HOLD_BACK_MAX_CHARS * 3)
    streamer = shim.ThinkingStream()
    out = ""
    for i in range(0, len(text), 50):
        out += streamer.feed(text[i:i + 50])
        expect(i + 50 - len(out) <= shim.HOLD_BACK_MAX_CHARS + 50, "more than the limit was held back")
    tail, fired = streamer.finish()
    expect(fired and (out + tail).endswith(shim.CUT_THINKING_NOTE) and (out + tail).startswith(out), "wrong end")


def checks(fixture):
    out = []
    for case in fixture["cases"]:
        what = "is trimmed to its last complete sentence" if case["kind"] == "cut" else "is left as it is"
        label = f"{case['name']} ({case['origin']}) {what}"
        out.append((f"text:{case['name']}", f"whole reply: {label}", lambda s, c=case: check_text(s, c)))
        out.append((f"json:{case['name']}", f"...through the server wrapper, not streamed", lambda s, c=case: check_json(s, c)))
        out.append((f"stream:{case['name']}", f"...streamed, in events of 1, 7 and all characters: the same text", lambda s, c=case: check_stream(s, c)))
        if case["origin"] == "recorded":
            out.append((f"lag:{case['name']}", "...streamed: only the unfinished sentence is ever held back", lambda s, c=case: check_stream_lag(s, c)))
        if case["kind"] == "cut":
            out.append((f"nonote:{case['name']}", "...with the note left out: the same kept text and no note, whole, unstreamed and streamed", lambda s, c=case: check_no_note(s, c)))
    out.append(("nonote-complete", "with the note left out, complete thinking is still left as it is", lambda s: check_no_note_leaves_complete(s, fixture)))
    for name in ("cut-guard-cycle4g-actually-let-me", "normal-multi-paragraph"):
        case = by_name(fixture, name)
        out.append((f"split:{name}", f"stream events cut across body pieces: {name}", lambda s, c=case: check_stream_split_bodies(s, c)))
    out.append(("untouched", "other paths, error replies, replies with no thinking and odd stream lines pass byte for byte", lambda s: check_untouched(s, fixture)))
    out.append(("content-reply", "thinking followed by text, or by nothing, is trimmed the same way", lambda s: check_content_reply(s, fixture)))
    out.append(("broken-stream", "a stream that ends inside the thinking loses nothing", lambda s: check_broken_stream(s, fixture)))
    out.append(("long-unbroken", "text with no sentence end is not held back beyond the limit", lambda s: check_long_unbroken(s, fixture)))
    out.append(("counts", "each trim is counted and logged with the running count", None))
    return out


def main(argv):
    if len(argv) == 3 and argv[1] == "--list":
        for check_id, description, _ in checks(json.load(open(argv[2]))):
            print(f"{check_id}\t{description}")
        return 0
    if len(argv) != 4:
        print(__doc__, file=sys.stderr)
        return EXIT_USAGE
    shim_path, fixture_path, wanted = argv[1:]
    fixture = json.load(open(fixture_path))
    try:
        shim = load_shim(shim_path)
        if wanted == "counts":
            import contextlib
            import io
            buffer = io.StringIO()
            with contextlib.redirect_stdout(buffer):
                check_counts(shim, fixture, lambda: buffer.getvalue().splitlines())
            return 0
        run = next(fn for check_id, _, fn in checks(fixture) if check_id == wanted)
        import contextlib
        import io
        with contextlib.redirect_stdout(io.StringIO()):
            run(shim)
    except (AssertionError, AttributeError) as error:
        print(f"{wanted}: {error}", file=sys.stderr)
        return EXIT_FAIL
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
