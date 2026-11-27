// node --test tools/vidi-gallery/tests/  — what a served build is given when the browser withholds it (src/shim.js):
// a page reached over plain http from another machine has no crypto.randomUUID and no navigator.clipboard.
const test = require("node:test");
const assert = require("node:assert");
const { webcrypto } = require("node:crypto");
const { install } = require("../src/shim.js");

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/// A window as an insecure page sees it: random bytes, but no randomUUID and no clipboard.
function insecure(copies = true) {
  const copied = [], boxes = [];
  const body = { appendChild: (b) => boxes.push(b) };
  const document = {
    body, activeElement: null,
    createElement: () => ({ value: "", style: {}, setAttribute() {}, select() { document.selected = this; }, remove() { boxes.splice(boxes.indexOf(this), 1); } }),
    execCommand: (command) => { if (command === "copy" && copies) copied.push(document.selected.value); return copies; },
  };
  return { crypto: { getRandomValues: (a) => webcrypto.getRandomValues(a) }, navigator: {}, document, copied, boxes };
}

test("a page without randomUUID gets version 4 ids that differ", () => {
  const win = insecure();
  install(win);
  const ids = new Set(Array.from({ length: 200 }, () => win.crypto.randomUUID()));
  assert.strictEqual(ids.size, 200);
  for (const id of ids) assert.match(id, UUID_V4);
});

test("copying writes the text and leaves nothing in the page", async () => {
  const win = insecure();
  install(win);
  await win.navigator.clipboard.writeText("a link");
  assert.deepStrictEqual(win.copied, ["a link"]);
  assert.strictEqual(win.boxes.length, 0);
});

test("a copy the browser refuses is reported as refused", async () => {
  const win = insecure(false);
  install(win);
  await assert.rejects(win.navigator.clipboard.writeText("x"), { name: "NotAllowedError" });
});

test("reading the clipboard is refused, as without permission, never answered with something else", async () => {
  const win = insecure();
  install(win);
  await win.navigator.clipboard.writeText("x");
  await assert.rejects(win.navigator.clipboard.readText(), { name: "NotAllowedError" });
});

test("what the browser provides is left as it is", () => {
  const randomUUID = () => "theirs", clipboard = {};
  const win = { crypto: { randomUUID }, navigator: { clipboard }, document: {} };
  install(win);
  assert.strictEqual(win.crypto.randomUUID, randomUUID);
  assert.strictEqual(win.navigator.clipboard, clipboard);
});
