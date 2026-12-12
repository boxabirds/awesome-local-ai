#!/usr/bin/env python3
"""serve_with_default_effort.py -- give ALDRISE Engine's HTTP server a default reasoning effort.

ALDRISE Engine's server (server/server_ipc.py) takes the reasoning effort from each request
(`reasoning_effort`, `enable_thinking`, `thinking`, or `chat_template_kwargs`). It has no flag
for what to do when a request names none: the model's own tokenizer then applies its default,
which is "high". A client that sends no reasoning field (pi, as this repo configures it) would
therefore always be served at high.

This file starts that server unchanged, from its own file and with its own arguments, and adds
one thing in front of it: a chat request that names no thinking setting is given the level
before the server reads it, in the two places the server looks:

    "reasoning_effort": "<level>"                             what the server hands the engine (at low,
                                                              the engine also ends thinking at half the
                                                              reply's token limit)
    "chat_template_kwargs": {"reasoning_effort": "<level>"}   what reaches the chat template

Both are needed. The server passes the first on to the template only when it has loaded the
model's own tokenizer code; when that fails to load it falls back to the bundle's plain
tokenizer and template (in the makers' own image it does fall back: the tokenizer code needs a
package their Dockerfile does not install), and then only the second reaches the template. With
both set, the request is rendered at the level either way.

A request that names any thinking setting is passed through byte for byte. Nothing in the engine
or its server is edited.

A second thing, on the way out, when asked for (`--trim-cut-thinking on`): THINKING THAT WAS CUT
LOSES ITS UNFINISHED SENTENCE. The engine ends repetitive or long thinking itself by writing the
end-of-thinking token wherever the model happens to be (src/q4_engine.cu:8030-8084, 8799-8829, its
"[q4_think_guard]" lines), so the thinking the client gets can stop in the middle of a sentence
("...Actually, let me"). An agent client sends earlier thinking back with every request, and the
model then ends its own thinking on the same stump without the guard. With the trim on, a chat
reply whose thinking ends in an unfinished sentence is returned with the thinking cut back to its
last complete sentence or line, followed by one fixed note (CUT_THINKING_NOTE). Nothing else in
a reply is changed: text, tool calls, finish reason and usage pass as the server wrote them.

  THE NOTE CAN BE LEFT OUT (`--cut-thinking-note off`): the thinking then simply ends at its last
  complete sentence or line (and is empty when it held no complete one). Why one would: the note
  is the same words every time, and a model shown its own history ending in it many times begins
  to write it itself (seen in a replay, 20 replies of 20).

  HOW A CUT IS SEEN. From the text alone. The engine tells its server nothing about a cut: it
  prints the guard line to its own output and sends the end-of-thinking token like any other, and
  the server's reply, usage and stream carry no field for it (server/server_ipc.py:1120-1131,
  1387-1415, 1486-1522 at the pinned commit). So the rule is: thinking is COMPLETE when it ends in
  . ! ? (closing quotes, brackets or emphasis after it allowed), in a closing bracket, in a closed
  code fence, or in inline code whose backticks pair up on its last line; anything else is cut.
  What that gets wrong: complete thinking that ends without any of those (a last list item, a
  heading, a line of code outside a fence) is trimmed by its last line; and a cut that happens to
  fall on a full stop is not seen. It also trims thinking the model itself left unfinished, which
  no signal from the engine would have marked.

  STREAMED REPLIES. Thinking is passed on as it arrives, up to the last sentence or line end seen
  so far; only the sentence still being written is held back, until it ends or the thinking does.
  If a sentence runs past HOLD_BACK_MAX_CHARS with no end, it is let through up to its last space.
  The streamed text and the unstreamed text of the same reply are the same.

  THE ENGINE'S OWN COPY of the conversation holds the thinking as generated. The next request
  carries the trimmed thinking, so the engine can reuse its cached state only up to the cut, and
  reads again what follows it in that reply (the note, the reply's text and tool calls).

    serve_with_default_effort.py [--default-reasoning-effort LEVEL] [--trim-cut-thinking on|off]
                                 [--cut-thinking-note on|off] SERVER.py [the server's own arguments...]

LEVEL is one of the levels the model's tokenizer takes: low, high, xhigh, off. At least one of the
two must ask for something. The note is on unless turned off, and means something only with the trim.

The launcher (lib/runtime/server-aldrise.sh) mounts this file read-only into the HTTP container
and runs it only when a combination or a run asks for a level or for the trim; with
`REASONING_EFFORT=default` and `ALDRISE_TRIM_CUT_THINKING=0` the container runs the server
directly, as its makers' script does.
"""
import json
import re
import runpy
import sys

FLAG = "--default-reasoning-effort"
TRIM_FLAG = "--trim-cut-thinking"
TRIM_ON, TRIM_OFF = "on", "off"
NOTE_FLAG = "--cut-thinking-note"
NOTE_ON, NOTE_OFF = "on", "off"
# The tokenizer's own list (encoding_qwen4.py, SUPPORTED_REASONING_EFFORTS).
EFFORTS = ("low", "high", "xhigh", "off")
CHAT_PATHS = ("/v1/chat/completions",)
# What the server's chat handler reads to decide thinking: any of these in a request means the
# client has chosen, and the request is left alone.
REQUEST_KEYS = ("reasoning_effort", "enable_thinking", "thinking")
TEMPLATE_KWARGS = "chat_template_kwargs"
TEMPLATE_KEYS = ("reasoning_effort", "enable_thinking")
USAGE_EXIT = 2


def names_thinking(request: dict) -> bool:
    """Does this chat request carry a thinking setting of its own?"""
    if any(key in request for key in REQUEST_KEYS):
        return True
    template = request.get(TEMPLATE_KWARGS)
    return isinstance(template, dict) and any(key in template for key in TEMPLATE_KEYS)


def with_default_effort(body: bytes, effort: str) -> bytes:
    """The request body with the default effort added, or the same bytes when it is not ours to change."""
    try:
        request = json.loads(body)
    except ValueError:
        return body
    if not isinstance(request, dict) or names_thinking(request):
        return body
    request["reasoning_effort"] = effort
    template = request.get(TEMPLATE_KWARGS)
    request[TEMPLATE_KWARGS] = dict(template if isinstance(template, dict) else {}, reasoning_effort=effort)
    return json.dumps(request).encode("utf-8")


class DefaultEffort:
    """ASGI wrapper: rewrites the body of a chat request that names no thinking setting."""

    def __init__(self, app, effort: str):
        self.app = app
        self.effort = effort

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") != "POST" or scope.get("path") not in CHAT_PATHS:
            await self.app(scope, receive, send)
            return

        chunks = []
        interrupted = None
        while True:
            message = await receive()
            if message["type"] != "http.request":
                interrupted = message   # the client went away before the body ended
                break
            chunks.append(message.get("body", b""))
            if not message.get("more_body", False):
                break
        original = b"".join(chunks)
        body = original if interrupted else with_default_effort(original, self.effort)

        if body is not original:
            length = str(len(body)).encode("ascii")
            headers = [(k, v) for k, v in scope.get("headers", []) if k.lower() != b"content-length"]
            scope = dict(scope, headers=headers + [(b"content-length", length)])

        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                if interrupted is not None:
                    return interrupted
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)


# ---- thinking that was cut ---------------------------------------------------
# What ends the thinking of a reply that was trimmed. One fixed sentence, in brackets so that it is
# itself complete, saying what happened in the model's own voice.
CUT_THINKING_NOTE = "(Thinking was stopped here; answering with what I have.)"
NOTE_SEPARATOR = "\n\n"
TRIM_LOG_PREFIX = "[trim-cut-thinking]"
NOTE_LOG_OFF = "no closing note is added"
CODE_FENCE = "```"
INLINE_CODE = "`"
FENCE_CLOSER = "\n" + CODE_FENCE
# Characters that may follow a sentence's last mark and still belong to it: closing quotes,
# brackets, inline code and emphasis.
_AFTER_MARK = r"""[)\]}"'\u2019\u201d`*_]*"""
_SENTENCE_MARK = r"[.!?\u2026]"
# The thinking as a whole ends on a finished sentence ...
_ENDS_SENTENCE = re.compile(_SENTENCE_MARK + _AFTER_MARK + r"\Z")
# ... or on a closing bracket.
CLOSING_BRACKETS = (")", "]", "}")
# Inside the text, a sentence has ended once white space follows its mark, and a line has ended
# once its line break has come. Both need the character after, so the end of the text so far is
# never one: that is what keeps the sentence being written back in a stream.
_SENTENCE_OR_LINE_END = re.compile(_SENTENCE_MARK + _AFTER_MARK + r"(?=\s)|\S(?=[ \t]*\n)")
# A stream holds back at most this many characters of one unfinished sentence (a long line of
# code, a table row); past it, the text is let through up to its last space.
HOLD_BACK_MAX_CHARS = 2000
REASONING_KEY = "reasoning_content"
SSE_FRAME_END = b"\n\n"
SSE_DATA = b"data:"
SSE_DONE = b"[DONE]"
CONTENT_TYPE = b"content-type"
CONTENT_LENGTH = b"content-length"
TYPE_STREAM = b"text/event-stream"
TYPE_JSON = b"application/json"
HTTP_OK = 200


def thinking_is_complete(text: str) -> bool:
    """Does this thinking end where a sentence, a bracket or a piece of code ends? (See the header
    for what this rule gets wrong.) Thinking that is empty is complete: there is nothing to trim."""
    body = text.rstrip()
    if not body or _ENDS_SENTENCE.search(body) or body.endswith(CLOSING_BRACKETS):
        return True
    if body.endswith(CODE_FENCE):
        return body.count(CODE_FENCE) % 2 == 0
    if body.endswith(INLINE_CODE):
        return body.rsplit("\n", 1)[-1].count(INLINE_CODE) % 2 == 0
    return False


def last_sentence_end(text: str, start: int = 0) -> int:
    """The position just after the last finished sentence or line in text[start:], or `start`."""
    end = start
    # One character of what came before is enough for either pattern to see where it stands.
    for match in _SENTENCE_OR_LINE_END.finditer(text, max(start - 1, 0)):
        end = max(end, match.end())
    return end


def _cut_ending(text: str, keep: int, note: bool = True) -> str:
    """What follows text[:keep] in a trimmed reply: a closing fence if the kept part leaves one
    open, and the note unless it is left out."""
    closer = FENCE_CLOSER if text.count(CODE_FENCE, 0, keep) % 2 else ""
    if not note:
        return closer
    return closer + (NOTE_SEPARATOR if keep else "") + CUT_THINKING_NOTE


def trim_cut_thinking(text: str, note: bool = True):
    """(thinking, was it trimmed). Complete thinking comes back as it is."""
    if thinking_is_complete(text):
        return text, False
    keep = last_sentence_end(text.rstrip())
    return text[:keep] + _cut_ending(text, keep, note), True


def unfinished_chars(text: str) -> int:
    """How many characters of cut thinking lie after its last finished sentence or line."""
    body = text.rstrip()
    return len(body) - last_sentence_end(body)


class ThinkingStream:
    """One reply's thinking, as it arrives in pieces. feed() returns what may go to the client now;
    finish() returns what is left to send when the thinking has ended, and whether it was trimmed."""

    def __init__(self, note: bool = True):
        self.text = ""
        self.released = 0
        self.note = note

    def feed(self, piece: str) -> str:
        self.text += piece
        upto = last_sentence_end(self.text, self.released)
        if len(self.text) - upto > HOLD_BACK_MAX_CHARS:
            # No sentence or line end for a long while: let it through up to its last space.
            upto = max(upto, self.text.rfind(" ", upto) + 1) or len(self.text)
            if len(self.text) - upto > HOLD_BACK_MAX_CHARS:
                upto = len(self.text)
        out = self.text[self.released:upto]
        self.released = upto
        return out

    def held(self) -> str:
        return self.text[self.released:]

    def finish(self):
        if thinking_is_complete(self.text):
            return self.held(), False
        # Never before what the client already has (only the hold-back limit can put it there).
        keep = max(last_sentence_end(self.text.rstrip()), self.released)
        return self.text[self.released:keep] + _cut_ending(self.text, keep, self.note), True


def _thinking_delta(event):
    """The thinking text of a stream event that carries thinking and nothing else, or None."""
    if not isinstance(event, dict):
        return None
    choices = event.get("choices")
    if not isinstance(choices, list) or len(choices) != 1 or not isinstance(choices[0], dict):
        return None
    choice = choices[0]
    delta = choice.get("delta")
    if choice.get("finish_reason") is not None or not isinstance(delta, dict):
        return None
    piece = delta.get(REASONING_KEY)
    if not isinstance(piece, str) or any(delta.get(k) for k in delta if k not in (REASONING_KEY, "role")):
        return None
    return piece


def _thinking_frame(template: dict, piece: str) -> bytes:
    """A stream event like `template` (one that carried thinking), carrying `piece` instead."""
    choice = dict(template["choices"][0], delta=dict(template["choices"][0]["delta"], **{REASONING_KEY: piece}))
    return b"data: " + json.dumps(dict(template, choices=[choice]), ensure_ascii=False).encode("utf-8") + SSE_FRAME_END


class TrimCutThinking:
    """ASGI wrapper: a chat reply's thinking that ends in an unfinished sentence is cut back to its
    last complete one, in a streamed reply and in a whole one. `note`: whether the closing note
    follows what is kept."""

    def __init__(self, app, note: bool = True):
        self.app = app
        self.note = note
        self.with_thinking = 0   # chat replies that carried thinking
        self.trimmed = 0         # ... of which this many were trimmed

    def _count(self, text: str, fired: bool, removed: int, how: str):
        if not text.strip():
            return
        self.with_thinking += 1
        if fired:
            self.trimmed += 1
            print(f"{TRIM_LOG_PREFIX} trimmed {self.trimmed} of {self.with_thinking} replies with thinking: "
                  f"this one lost {removed} characters of an unfinished sentence ({how})", flush=True)

    def _whole_reply(self, body: bytes) -> bytes:
        try:
            reply = json.loads(body)
        except ValueError:
            return body
        choices = reply.get("choices") if isinstance(reply, dict) else None
        if not isinstance(choices, list):
            return body
        changed = False
        for choice in choices:
            message = choice.get("message") if isinstance(choice, dict) else None
            text = message.get(REASONING_KEY) if isinstance(message, dict) else None
            if not isinstance(text, str):
                continue
            new, fired = trim_cut_thinking(text, self.note)
            self._count(text, fired, unfinished_chars(text), "whole reply")
            if fired:
                message[REASONING_KEY] = new
                changed = True
        return json.dumps(reply, ensure_ascii=False).encode("utf-8") if changed else body

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") != "POST" or scope.get("path") not in CHAT_PATHS:
            await self.app(scope, receive, send)
            return

        kind = None            # TYPE_STREAM or TYPE_JSON once the reply has started; None = leave alone
        held_start = None      # a whole reply's start message, kept until its body's length is known
        whole = []             # a whole reply's body pieces
        pending = b""          # bytes of a stream event that has not ended yet
        thinking = None        # the ThinkingStream of the thinking now arriving
        template = None        # the last stream event that carried thinking

        def end_thinking(trim: bool) -> bytes:
            """The thinking has ended (trim) or the stream broke off inside it (not trim)."""
            nonlocal thinking
            if thinking is None:
                return b""
            stream, thinking = thinking, None
            tail, fired = stream.finish() if trim else (stream.held(), False)
            if trim:
                self._count(stream.text, fired, unfinished_chars(stream.text), "streamed")
            return _thinking_frame(template, tail) if tail else b""

        def through_stream(data: bytes) -> bytes:
            nonlocal pending, thinking, template
            out = []
            pending += data
            while SSE_FRAME_END in pending:
                raw, pending = pending.split(SSE_FRAME_END, 1)
                raw += SSE_FRAME_END
                event = None
                if raw.startswith(SSE_DATA) and raw[len(SSE_DATA):].strip() != SSE_DONE:
                    try:
                        event = json.loads(raw[len(SSE_DATA):])
                    except ValueError:
                        event = None
                piece = _thinking_delta(event)
                if piece is None:
                    out.append(end_thinking(trim=True))
                    out.append(raw)
                    continue
                if thinking is None:
                    thinking = ThinkingStream(self.note)
                template = event
                ready = thinking.feed(piece)
                if ready:
                    out.append(_thinking_frame(event, ready))
            return b"".join(out)

        async def send_out(message):
            nonlocal kind, held_start, pending
            if message["type"] == "http.response.start":
                headers = dict((k.lower(), v) for k, v in message.get("headers", []))
                content_type = headers.get(CONTENT_TYPE, b"")
                if message.get("status") == HTTP_OK and content_type.startswith(TYPE_STREAM):
                    kind = TYPE_STREAM
                elif message.get("status") == HTTP_OK and content_type.startswith(TYPE_JSON):
                    kind = TYPE_JSON
                    held_start = message
                    return
                await send(message)
                return
            if message["type"] != "http.response.body" or kind is None:
                await send(message)
                return
            more = message.get("more_body", False)
            if kind == TYPE_JSON:
                whole.append(message.get("body", b""))
                if more:
                    return
                body = self._whole_reply(b"".join(whole))
                headers = [(k, v) for k, v in held_start.get("headers", []) if k.lower() != CONTENT_LENGTH]
                await send(dict(held_start, headers=headers + [(CONTENT_LENGTH, str(len(body)).encode("ascii"))]))
                await send(dict(message, body=body))
                return
            body = through_stream(message.get("body", b""))
            if not more:
                # The stream is over. Thinking still open here means it broke off: pass what is held.
                body += end_thinking(trim=False) + pending
                pending = b""
            if body or not more:
                await send(dict(message, body=body))

        await self.app(scope, receive, send_out)


def parse_args(argv: list):
    """(effort or None, trim on?, note on?, the server's file and arguments), or None when the command line
    is not ours."""
    effort, trim, note, rest = None, False, True, argv[1:]
    while len(rest) >= 2 and rest[0] in (FLAG, TRIM_FLAG, NOTE_FLAG):
        if rest[0] == FLAG:
            if rest[1] not in EFFORTS:
                return None
            effort = rest[1]
        elif rest[0] == NOTE_FLAG:
            if rest[1] not in (NOTE_ON, NOTE_OFF):
                return None
            note = rest[1] == NOTE_ON
        else:
            if rest[1] not in (TRIM_ON, TRIM_OFF):
                return None
            trim = rest[1] == TRIM_ON
        rest = rest[2:]
    if not rest or rest[0].startswith("--") or (effort is None and not trim):
        return None
    return effort, trim, note, rest


def main(argv: list) -> int:
    parsed = parse_args(argv)
    if parsed is None:
        print(f"usage: {argv[0]} [{FLAG} <{'|'.join(EFFORTS)}>] [{TRIM_FLAG} <{TRIM_ON}|{TRIM_OFF}>] "
              f"[{NOTE_FLAG} <{NOTE_ON}|{NOTE_OFF}>] SERVER.py [server arguments...]\n"
              f"       (at least one of: a level, {TRIM_FLAG} {TRIM_ON})", file=sys.stderr)
        return USAGE_EXIT
    effort, trim, note, rest = parsed

    import uvicorn   # the server's own dependency, present in its image

    run = uvicorn.run

    def run_wrapped(app, *args, **kwargs):
        if effort is not None:
            print(f"[default-effort] chat requests that name no thinking setting get reasoning_effort={effort}", flush=True)
        if trim:
            print(f"{TRIM_LOG_PREFIX} on: thinking that ends in an unfinished sentence is cut back to its last complete one"
                  + ("" if note else f"; {NOTE_LOG_OFF}"), flush=True)
            app = TrimCutThinking(app, note)
        if effort is not None:
            app = DefaultEffort(app, effort)
        return run(app, *args, **kwargs)

    uvicorn.run = run_wrapped
    sys.argv = rest
    runpy.run_path(rest[0], run_name="__main__")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
