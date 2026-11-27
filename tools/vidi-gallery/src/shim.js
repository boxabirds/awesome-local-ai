// Supplied to every build the gallery serves: what a browser withholds from a page reached over plain http from another
// machine (an insecure context) and the benchmark's apps call. Does nothing where the browser provides them.
// Tested in tests/shim.test.cjs.
(function () {
  "use strict";
  var UUID_BYTES = 16;

  function uuid(crypto) {
    var b = crypto.getRandomValues(new Uint8Array(UUID_BYTES));
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // the variant RFC 9562 defines
    var h = Array.from(b, function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
  }

  function refused(why) {
    var e = new Error(why);
    e.name = "NotAllowedError";
    return Promise.reject(e);
  }

  // The one way left to copy: select the text in a field nobody sees and ask the browser to copy the selection.
  function copy(document, text) {
    var box = document.createElement("textarea");
    box.value = String(text);
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    var before = document.activeElement;
    (document.body || document.documentElement).appendChild(box);
    box.select();
    var copied = false;
    try { copied = document.execCommand("copy"); } catch (e) { copied = false; }
    box.remove();
    if (before && before.focus) before.focus();
    return copied ? Promise.resolve() : refused("the browser refused to copy");
  }

  function install(win) {
    var crypto = win.crypto, navigator = win.navigator;
    if (crypto && !crypto.randomUUID && crypto.getRandomValues) crypto.randomUUID = function () { return uuid(crypto); };
    if (navigator && !navigator.clipboard) {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: function (text) { return copy(win.document, text); },
          readText: function () { return refused("reading the clipboard needs https or this machine"); },
        },
      });
    }
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { install: install };
  else install(window);
})();
