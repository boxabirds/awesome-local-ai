/* Figure B: one small explainer per idea. Each is draw(t) -> SVG markup, t in 0..1.
   Colour roles are fixed across all of them: slot 1 (blue) = on the card / GPU work,
   slot 2 (orange) = host RAM / CPU work, slot 3 (aqua) = file / SSD. Every block is also
   labelled, so colour never carries the meaning alone. Where the report does not describe
   a mechanism, the drawing says "pending analysis" instead of inventing one. */
(function (IEC) {
  'use strict';
  var G = IEC.G, S = IEC.seg, L = IEC.lerp, W = 720, H = 300;
  var E = function (t, a, b) { return IEC.ease(S(t, a, b)); };
  /* keyT: the time whose frame is the static picture (print, reduced motion, SVG export). Default: the end. */
  function reg(id, title, dur, steps, draw, keyT) { IEC.registerFigure('ex-' + id, { title: 'How it works: ' + title, w: W, h: H, duration: dur, keyT: keyT == null ? 1 : keyT, steps: steps, draw: draw }); }
  var illus = function (x, y, s) { return G.text(x, y, s || 'Illustrative values, not measurements.', 't2 ts', { anchor: 'end' }); };
  var lane = function (y, s) { return G.text(20, y, s, 't tb'); };
  var bar = function (x, y, w, h, p, cls, label) { return G.rect(x, y, w, h, 'fw', { rx: 3 }) + G.rect(x, y, w * p, h, cls, { rx: 3 }) + (label ? G.text(x + 8, y + h / 2 + 4.5, label, p > 0.5 ? 'tin' : 't') : ''); };

  reg('decode-once-gemm', 'decode in the loop, or decode once', 12, [
    { at: 0, text: 'A chunk of the prompt meets one weight matrix that is stored quantised (about 4 bits a weight).' },
    { at: 0.1, text: 'Decoding in the kernel loop: every tile of the product expands the weights it needs, again and again.' },
    { at: 0.5, text: 'Decoding once: the whole matrix is expanded to fp16 one time, into a 48 MiB workspace [S].' },
    { at: 0.7, text: 'Then a single tensor-core GEMM multiplies the whole chunk.' },
    { at: 0.88, text: 'On the same file and card this engine reads 1.6 to 1.8 times llama.cpp [M]. Which part carries the gain is not isolated (X2).' }
  ], function (t) {
    var o = lane(26, 'Decode inside the kernel loop') + G.text(700, 26, 'qwen4_fast on Metal; Strata\'s fused int8 path', 't2 ts', { anchor: 'end' });
    o += G.block(20, 42, 112, 50, 'quantised W', 'fn', { tcls: 't tb' });
    var p = S(t, 0.1, 0.48) * 8, k;
    for (k = 0; k < 8; k++) {
      var x = 150 + k * 69, q = IEC.clamp(p - k, 0, 1);
      o += G.rect(x, 42, 62, 50, 'fw');
      o += G.rect(x, 42, 62 * Math.min(q * 2, 1) * 0.4, 50, 'f2') + G.rect(x + 62 * 0.4 + 2, 42, (62 * 0.6 - 2) * IEC.clamp(q * 2 - 1, 0, 1), 50, 'f1');
      if (q > 0.2) o += G.text(x + 12, 72, 'dec', 'tin ts', { anchor: 'middle' });
      if (q > 0.75) o += G.text(x + 44, 72, '×', 'tin', { anchor: 'middle' });
    }
    o += G.text(700, 110, 'decodes of the weights so far: ' + Math.min(8, Math.ceil(p)) + ' (one per tile; 8 tiles drawn)', 't2 ts', { anchor: 'end' });
    o += G.line(20, 132, 700, 132, 'hair w1');
    o += lane(158, 'Decode once per chunk, then GEMM') + G.text(700, 158, 'qwen4_fast on CUDA; Strata\'s fallback; sushi\'s wide prefill', 't2 ts', { anchor: 'end' });
    o += G.block(20, 174, 112, 50, 'quantised W', 'fn', { tcls: 't tb' });
    var d = S(t, 0.5, 0.68), m = S(t, 0.7, 0.86);
    o += bar(150, 174, 200, 50, d, 'f2', 'decode to fp16, once') + bar(362, 174, 338, 50, m, 'f1', 'one tensor-core GEMM, whole chunk');
    o += G.text(700, 242, 'decodes of the weights so far: ' + (d > 0 ? 1 : 0), 't2 ts', { anchor: 'end' });
    o += G.text(20, 284, 'Widths show order, not time.', 't2 ts');
    o += G.group(G.text(700, 284, 'Reads 1.6x (RTX 3090) and 1.8x (RTX 4090) llama.cpp, same file [M 9 to 10 Dec]. Cause not isolated.', 't ts', { anchor: 'end' }), { op: E(t, 0.88, 0.95) });
    return o;
  });

  reg('host-kv-paging', 'the authoritative copy in host RAM, pages on the card', 13, [
    { at: 0, text: 'All of the conversation\'s KV lives in pinned host RAM. That copy is the authoritative one.' },
    { at: 0.14, text: 'Attention needs only a bounded set of earlier tokens. Their pages are copied to the card.' },
    { at: 0.46, text: 'The next step asks for other pages. One is already resident (a hit); the rest need room.' },
    { at: 0.62, text: 'A clock hand sweeps the card\'s slots and evicts pages not used lately. Nothing is lost: host RAM still has them.' },
    { at: 0.9, text: 'Result: a 1M window on a 24 GB card, 88 tok/s writing, 2.0 s next turn [M 10 Dec, RTX 3090, Strata].' }
  ], function (t) {
    var o = G.frame(20, 14, 680, 98, 'Pinned host RAM', { sub: 'authoritative KV: every token of the conversation, about 10.5 GB per million tokens at int8 [I]' }), i;
    var R1 = [3, 4, 17, 18, 30], R2 = [4, 5, 22, 23, 36], old = [9, 10, 11];
    var px = function (p) { return 32 + p * 16.6; }, sx = function (s) { return 44 + s * 82; };
    var a1 = S(t, 0.14, 0.44), a2 = S(t, 0.62, 0.88), ask2 = t >= 0.46;
    for (i = 0; i < 40; i++) { var hot = (R1.indexOf(i) >= 0 && t >= 0.14 && !ask2) || (R2.indexOf(i) >= 0 && ask2); o += G.rect(px(i), 60, 14, 38, 'f2', { op: hot ? 1 : 0.3, rx: 2 }); }
    o += G.frame(20, 150, 680, 124, 'Card', { sub: 'resident pages only, behind a residency map; at least 20,480 cells [S]' });
    var slots = [3, 4, 17, 18, 30, 9, 10, 11], first = [null, null, null, null, null, 9, 10, 11], evict = [5, 6, 7, 0], incoming = [5, 22, 23, 36];
    for (i = 0; i < 8; i++) {
      var page = i < 5 ? (a1 >= (i + 1) / 5 ? slots[i] : null) : first[i], ei = evict.indexOf(i);
      if (ei >= 0 && a2 > (ei + 1) / 4) page = incoming[ei];
      o += G.rect(sx(i), 208, 70, 44, 'fw');
      if (page != null) o += G.block(sx(i), 208, 70, 44, 'page ' + page, 'f1');
      if (ask2 && page === 4) o += G.rect(sx(i) - 3, 205, 76, 50, 'f0 ink w2', { rx: 5 }) + G.text(sx(i) + 35, 200, 'hit', 't ts tb', { anchor: 'middle' });
    }
    /* a page in flight from host to card */
    var fly = function (p, s, q) { if (q <= 0 || q >= 1) return ''; var e = IEC.ease(q); return G.rect(L(px(p), sx(s) + 28, e), L(60, 214, e), 14, 32, 'f1', { rx: 2 }); };
    for (i = 0; i < 5; i++) o += fly(R1[i], i, a1 * 5 - i);
    for (i = 0; i < 4; i++) o += fly(incoming[i], evict[i], a2 * 4 - i);
    if (t >= 0.62 && t < 0.9) { var hi = evict[Math.min(3, Math.floor(a2 * 4))]; o += G.path('M' + (sx(hi) + 35) + ' 262 l-7 10 h14 z', 'fi') + G.text(sx(hi) + 35, 284, 'clock hand', 't2 ts', { anchor: 'middle' }); }
    o += G.text(700, 140, ask2 ? 'attention asks for pages 4, 5, 22, 23, 36' : (t >= 0.14 ? 'attention asks for pages 3, 4, 17, 18, 30' : ''), 't ts', { anchor: 'end' });
    return o;
  });

  reg('cost-policy', 'the drafter is chosen by what it yields per millisecond', 12, [
    { at: 0, text: 'Two drafters are timed while serving: tokens accepted per millisecond spent. Here the text is prose and MTP pays more.' },
    { at: 0.34, text: 'The text turns into an edit that repeats earlier code. Lookup now yields far more, and the policy switches to it.' },
    { at: 0.67, text: 'A near tie: lookup is ahead by 2 %. Strata takes lookup only if it beats MTP by 3 % [S], so it stays with MTP.' }
  ], function (t) {
    var sc = [{ n: 'prose', m: 0.14, l: 0.05 }, { n: 'an edit that repeats earlier code', m: 0.15, l: 0.6 }, { n: 'a near tie', m: 0.15, l: 0.153 }];
    var k = t < 0.34 ? 0 : (t < 0.67 ? 1 : 2), prev = sc[Math.max(0, k - 1)], cur = sc[k], q = k === 0 ? 1 : E(t, k === 1 ? 0.34 : 0.67, (k === 1 ? 0.34 : 0.67) + 0.14);
    var m = L(prev.m, cur.m, q), l = L(prev.l, cur.l, q), take = l > m * 1.03, X = 170, sw = 720;
    var o = G.text(20, 34, 'Text being written: ' + cur.n, 't tl tb');
    o += G.text(20, 96, 'MTP head', 't tb') + G.rect(X, 78, m * sw, 24, 'f1', { rx: 0 }) + G.rect(X + m * sw - 4, 78, 4, 24, 'f1', { rx: 4 }) + G.text(X + m * sw + 10, 95, m.toFixed(3) + ' tokens per ms', 't ts');
    o += G.text(20, 146, 'Lookup copy', 't tb') + G.rect(X, 128, l * sw, 24, 'f2', { rx: 0 }) + G.text(X + l * sw + 10, 145, l.toFixed(3) + ' tokens per ms', 't ts');
    o += G.line(X, 66, X, 164, 'mut w1');
    o += G.line(X + m * 1.03 * sw, 118, X + m * 1.03 * sw, 162, 'ink w15', { extra: 'stroke-dasharray="3 3"' }) + G.text(X + m * 1.03 * sw + 4, 174, 'bar to beat: MTP x 1.03', 't2 ts');
    o += G.frame(20, 196, 680, 62, 'In use now');
    o += G.block(160, 210, 220, 34, take ? 'Lookup copy' : 'MTP head', take ? 'f2' : 'f1');
    o += G.text(396, 232, take ? 'lookup beats MTP by more than 3 %' : (k === 2 ? 'ahead by 2 % only: not enough to switch' : 'MTP yields more'), 't');
    o += illus(700, 284) + G.text(20, 284, 'Because timing picks the drafter, output repeats only with fixed cost tables [S].', 't2 ts');
    return o;
  });

  reg('nvme-snapshots', 'state written to disk in the background, mapped back after a restart', 12, [
    { at: 0, text: 'A conversation\'s state (KV and the recurrent state) sits in the engine\'s memory.' },
    { at: 0.1, text: 'It is written to an NVMe file in the background while the engine keeps serving [S, Aldrise `.asnap`].' },
    { at: 0.4, text: 'The engine restarts. Everything in memory is gone.' },
    { at: 0.58, text: 'The file is mapped back instead of being read again, and the conversation continues.' },
    { at: 0.84, text: 'Measured: next turn 0.07 s at 8K and 1.4 s at 1M, and reuse after a restart observed [M 11 Dec, DGX Spark].' }
  ], function (t) {
    var wr = S(t, 0.1, 0.36), gone = E(t, 0.4, 0.5), back = E(t, 0.6, 0.8);
    var o = G.frame(30, 30, 290, 150, 'Engine process', { sub: 'memory', dashed: gone > 0.5 && back < 0.5 }) + G.frame(400, 30, 290, 150, 'NVMe', { sub: 'survives a restart' });
    o += G.block(60, 86, 230, 60, 'KV + recurrent state', 'f1', { op: 1 - gone });
    o += G.group(G.rect(60, 86, 230, 60, 'f0 s1 w2', { extra: 'stroke-dasharray="6 3"' }) + G.text(175, 121, 'mapped from the file', 't tb', { anchor: 'middle' }), { op: back });
    o += bar(430, 86, 230, 60, wr, 'f3', wr > 0.5 ? 'snapshot file' : '');
    if (wr > 0 && wr < 1) o += G.arrow(296, 116, 424, 116, 'ink w15', { extra: 'stroke-dasharray="5 4"' }) + G.text(360, 106, 'background write', 't2 ts', { anchor: 'middle' });
    if (back > 0) o += G.arrow(424, 130, 296, 130, 'ink w15', { op: back }) + G.text(360, 150, 'map, do not re-read', 't2 ts', { anchor: 'middle', op: back });
    o += G.group(G.text(175, 205, 'restart: memory cleared', 't tb', { anchor: 'middle' }), { op: gone * (1 - back) });
    o += G.group(G.text(30, 236, 'Next turn after restore: 0.07 s at 8K, 1.4 s at 1M [M 11 Dec, DGX Spark, Aldrise 5.9.2].', 't'), { op: E(t, 0.84, 0.92) });
    o += G.text(30, 284, 'The cost is disk: a cache with no cap grows. One reached 115 GiB in a single run [M 9 Dec, oMLX].', 't2 ts');
    return o;
  });

  reg('state-checkpoints', 'resume from the last checkpoint before the text changes', 13, [
    { at: 0, text: 'Turn 1 is read chunk by chunk. At chunk boundaries the state of the 30 recurrent layers is saved: a checkpoint.' },
    { at: 0.34, text: 'Turn 2 arrives: the same conversation plus new text. The recurrent layers cannot be rewound to an arbitrary token.' },
    { at: 0.5, text: 'So the engine finds the last checkpoint at or before the point where the text differs, and resumes there.' },
    { at: 0.62, text: 'Only the tail is read. Checkpoints must sit on chunk boundaries, or replies stop being identical [M 10 Dec].' },
    { at: 0.86, text: 'With the prefix-cache patch on qwen4_fast: next turn of a 47K conversation 8.4 s to 0.5 s, replies byte-identical [M 11 Dec, RTX 3090].' }
  ], function (t) {
    var X = 40, cw = 40, n = 16, i, o = '', rd = S(t, 0.02, 0.3) * 12, split = 11.45, end2 = 13.3;
    o += lane(28, 'Turn 1') + G.text(700, 28, 'one cell = one prefill chunk', 't2 ts', { anchor: 'end' });
    for (i = 0; i < n; i++) o += G.rect(X + i * cw, 42, cw - 2, 30, 'fw', { rx: 2 });
    o += G.rect(X, 42, Math.min(rd, 12) * cw - 2, 30, 'f1', { rx: 2 });
    for (i = 1; i <= 12; i++) if (rd >= i) { var hot = t >= 0.5 && i === 11; o += G.path('M' + (X + i * cw - 1) + ' 76 l7 9 l-7 9 l-7 -9 z', hot ? 'fi' : 'fs ink w15'); }
    o += G.text(X, 112, 'checkpoints of the recurrent state, 73 MiB each in the patch [M]', 't2 ts');
    var a2 = E(t, 0.34, 0.44);
    o += G.group(lane(150, 'Turn 2') + G.rect(X, 164, split * cw - 2, 30, 'fw', { rx: 2 }) + G.rect(X + split * cw, 164, (end2 - split) * cw, 30, 'fw', { rx: 2 }) +
      G.rect(X + split * cw, 164, (end2 - split) * cw, 30, 'f0 ink w1', { rx: 2, extra: 'stroke-dasharray="3 3"' }) + G.text(X + split * cw / 2, 184, 'same text as turn 1', 't2 ts', { anchor: 'middle' }) +
      G.text(X + split * cw + 4, 212, 'new text starts here', 't ts'), { op: a2 });
    var a3 = E(t, 0.5, 0.6);
    o += G.group(G.line(X + 11 * cw - 1, 94, X + 11 * cw - 1, 196, 'ink w15', { extra: 'stroke-dasharray="4 3"' }) + G.text(X + 11 * cw - 8, 140, 'resume from this checkpoint', 't ts tb', { anchor: 'end' }), { op: a3 });
    var rr = S(t, 0.62, 0.82);
    o += G.rect(X + 11 * cw, 164, (end2 - 11) * cw * rr, 30, 'f1', { rx: 2 });
    o += G.group(G.text(X, 244, 'Read again: 2.3 chunks, not 13.3.', 't tb'), { op: E(t, 0.78, 0.86) });
    o += G.group(G.text(X, 284, 'Our follow-up also keeps each parked conversation\'s KV in host RAM, so two conversations can alternate [M 11 Dec].', 't2 ts'), { op: E(t, 0.86, 0.94) });
    return o;
  });

  reg('kernel-autotune', 'candidates are timed on this machine, inside a time box', 11, [
    { at: 0, text: 'First start on a machine the engine has not seen. Several versions of a kernel could be used.' },
    { at: 0.1, text: 'Each candidate is timed on the real hardware until a time box runs out (Magnitude\'s makers state 60 s [D]).' },
    { at: 0.62, text: 'The fastest is kept and written to a cache file keyed by the hardware and the driver [S].' },
    { at: 0.84, text: 'The next start finds the file and skips the search. A new card or driver invalidates it (Maya) [S].' }
  ], function (t) {
    var ms = [0.72, 0.5, 0.86, 0.38, 0.6], o = '', p = S(t, 0.1, 0.6) * 5, i, best = 3;
    o += G.text(20, 28, 'Time box', 't tb') + bar(110, 14, 590, 18, S(t, 0.1, 0.6), 'fn');
    for (i = 0; i < 5; i++) {
      var y = 56 + i * 30, q = IEC.clamp(p - i, 0, 1), win = t >= 0.62 && i === best;
      o += G.text(20, y + 16, 'candidate ' + 'ABCDE'[i], win ? 't tb' : 't') + G.rect(110, y, 300 * ms[i] * q, 22, 'f1', { rx: 0, op: t >= 0.62 && !win ? 0.35 : 1 });
      if (q >= 1) o += G.text(110 + 300 * ms[i] + 8, y + 16, 'time per call measured' + (win ? ': fastest' : ''), win ? 't ts tb' : 't2 ts');
    }
    o += G.line(110, 50, 110, 204, 'mut w1');
    var c = E(t, 0.66, 0.8);
    o += G.group(G.frame(470, 214, 230, 50, 'Cache file', { sub: 'key: hardware + driver; value: candidate D' }) + G.arrow(392, 176, 464, 226, 'ink w15'), { op: c });
    o += G.group(G.text(20, 248, 'Next start: cache hit, no search.', 't tb'), { op: E(t, 0.84, 0.92) });
    o += G.pending(20, 212, 250, 'which candidates are searched: pending analysis', { op: 1 - E(t, 0.84, 0.9) });
    o += illus(700, 284);
    return o;
  });

  reg('expert-tiers', 'experts ranked by use, in three tiers, fetched ahead on the router\'s hint', 14, [
    { at: 0, text: 'Experts are ranked by how often the router picks them. The hottest sit on the device, the rest in host RAM or on file.' },
    { at: 0.14, text: 'For each token the router picks 8 experts. Most are on the device. A miss in host RAM is computed by the CPU (Strata) [S].' },
    { at: 0.44, text: 'The router\'s output also hints at what comes next. An expert on file is fetched into host RAM before it is needed.' },
    { at: 0.7, text: 'When it is picked, it is already in memory. Experts that stay hot are swapped onto the device.' },
    { at: 0.9, text: 'Makers claim usable speed on 8 to 16 GB devices this way [D]. We have measured none of it: no lab card has under 24 GB.' }
  ], function (t) {
    var o = G.frame(20, 14, 216, 196, 'Device', { sub: 'hot experts' }) + G.frame(252, 14, 216, 196, 'Host RAM, pinned', { sub: 'the rest; CPU computes misses' }) + G.frame(484, 14, 216, 196, 'File', { sub: 'coldest; read on demand' });
    var pos = {}, i, tier = function (r) { return r <= 8 ? 0 : (r <= 18 ? 1 : 2); };
    var place = function (tr, k) { return [44 + tr * 232 + (k % 5) * 40, 70 + Math.floor(k / 5) * 44]; };
    var cnt = [0, 0, 0]; for (i = 1; i <= 24; i++) { var tr = tier(i); pos[i] = place(tr, cnt[tr]++); }
    var pre = E(t, 0.46, 0.62), swp = E(t, 0.76, 0.9), to21 = place(1, 10), p21 = [L(pos[21][0], to21[0], pre), L(pos[21][1], to21[1], pre)];
    var p11 = [L(pos[11][0], pos[8][0], swp), L(pos[11][1], pos[8][1], swp)], p8 = [L(pos[8][0], pos[11][0], swp), L(pos[8][1], pos[11][1], swp)];
    pos[21] = p21; pos[11] = p11; pos[8] = p8;
    var pick = t >= 0.7 ? [1, 2, 3, 5, 6, 11, 14, 21] : (t >= 0.14 && t < 0.44 ? [1, 2, 3, 5, 6, 7, 11, 14] : []);
    for (i = 1; i <= 24; i++) {
      var x = pos[i][0], y = pos[i][1], onDev = x < 236, onHost = x >= 236 && x < 470, hit = pick.indexOf(i) >= 0;
      o += G.circle(x, y, 15, onDev ? 'f1' : (onHost ? 'f2' : 'f3'), { op: pick.length && !hit ? 0.35 : 1 }) + G.text(x, y + 4.5, String(i), i > 18 && !onHost ? 't tb' : 'tin', { anchor: 'middle', op: pick.length && !hit ? 0.5 : 1 });
      if (hit) o += G.circle(x, y, 18.5, 'f0 ink w2');
    }
    if (pre > 0 && pre < 1) o += G.text(592, 198, 'prefetch on the router\'s hint', 't ts tb', { anchor: 'middle' });
    o += G.frame(20, 224, 680, 44, 'Router');
    o += G.text(90, 251, pick.length ? 'picks ' + pick.join(', ') + ': ' + pick.filter(function (q) { return pos[q][0] < 236; }).length + ' on the device, ' + pick.filter(function (q) { return pos[q][0] >= 236; }).length + ' computed from host RAM' : (t >= 0.44 && t < 0.7 ? 'hints that expert 21 is likely next' : '8 of 256 experts per token, plus a shared one (24 drawn)'), 't');
    o += G.text(20, 288, 'Numbers are ranks. 24 experts stand for 256 per layer.', 't2 ts') + illus(700, 288, 'Placement and picks are illustrative.');
    return o;
  });

  reg('gpu-split', 'a reader arrives while others are writing', 11, [
    { at: 0, text: 'Three callers are being written to. A fourth sends a 16K prompt that has to be read.' },
    { at: 0.14, text: 'With one GPU context the read takes the card: the writers freeze until a chunk finishes. Claimed longest freeze: 168 ms [D].' },
    { at: 0.5, text: 'With the GPU split into two contexts, reading and writing each have their own share of the cores.' },
    { at: 0.62, text: 'Claimed longest freeze: 74 ms [D, RTX 5090]. Reading has fewer cores, so it is slower; by how much is not stated.' }
  ], function (t) {
    var o = '', X = 150, row = function (y, label, gap, readW, p, note) {
      var s = G.text(20, y + 4, label, 't tb') + G.text(20, y + 46, 'writers', 't2 ts') + G.text(20, y + 80, 'reader', 't2 ts'), x, sweep = X + p * 540;
      s += G.line(X, y + 54, 690, y + 54, 'hair w1');
      for (x = X; x < sweep; x += 9) { if (x > X + 150 && x < X + 150 + gap) continue; s += G.rect(x, y + 30, 5, 22, 'f1', { rx: 1 }); }
      if (sweep > X + 150) { s += G.rect(X + 150, y + 68, Math.min(readW, sweep - X - 150), 18, 'f2', { rx: 2 }); }
      if (sweep > X + 150 + gap) s += G.path('M' + (X + 150) + ' ' + (y + 24) + ' v-6 h' + gap + ' v6', 'nf ink w15') + G.text(X + 150 + gap / 2, y + 12, note, 't ts tb', { anchor: 'middle' });
      return s;
    };
    o += row(22, 'One context', 84, 210, S(t, 0.04, 0.46), 'freeze 168 ms');
    o += G.line(20, 128, 700, 128, 'hair w1');
    o += row(144, 'Split in two', 37, 260, S(t, 0.52, 0.94), 'freeze 74 ms');
    o += G.text(X + 150, 122, '16K prompt read', 't2 ts') + G.text(X + 150, 244, '16K prompt read, on fewer cores', 't2 ts', { op: E(t, 0.6, 0.7) });
    o += G.pending(20, 248, 420, 'how the cores are divided, in either engine: pending analysis');
    o += G.text(700, 294, 'Both figures are the makers\' [D], on an RTX 5090. Not measured by us.', 't2 ts', { anchor: 'end' });
    return o;
  });

  reg('fp4-activations', 'both operands of the product in 4 bits', 11, [
    { at: 0, text: 'Reading multiplies weights by activations. In the exact path the weights are 4-bit and the activations stay 16-bit.' },
    { at: 0.24, text: 'In the fast-read tier the activations are also snapped to 4-bit floats: 16 codes instead of 65,536.' },
    { at: 0.56, text: 'Now both operands are FP4 and the product runs on Blackwell\'s FP4 tensor cores. Claimed: 33 to 65 % faster reading [D].' },
    { at: 0.8, text: 'The snapping error flows into the result: the output is no longer bit-identical. One tool-call failure was traced to it and fixed [D].' }
  ], function (t) {
    var v = [0.93, 0.61, 0.34, 0.78, 0.12, 0.49, 0.87, 0.27, 0.7, 0.55], i, o = '', q = E(t, 0.24, 0.5), lv = 7;
    o += lane(28, 'Exact path') + lane(164, 'Fast-read tier');
    var row = function (y, snap) {
      var s = '';
      for (i = 0; i < 10; i++) {
        var h0 = v[i] * 84, sn = Math.round(v[i] * lv) / lv * 84, h = L(h0, sn, snap), x = 150 + i * 30;
        s += G.rect(x, y + 96 - h, 22, h, 'f1', { rx: 0 });
        if (snap > 0.5 && Math.abs(h0 - sn) > 1) s += G.rect(x, y + 96 - Math.max(h0, sn), 22, Math.abs(h0 - sn), 'f0 ink w1', { rx: 0, extra: 'stroke-dasharray="2 2"' });
      }
      if (snap > 0) for (i = 0; i <= lv; i++) s += G.line(146, y + 96 - i / lv * 84, 452, y + 96 - i / lv * 84, 'hair w1', { op: snap });
      return s + G.line(146, y + 96.5, 452, y + 96.5, 'mut w1');
    };
    o += row(36, 0) + G.text(20, 80, 'activations', 't2 ts') + G.text(20, 96, '16-bit', 't');
    o += row(172, q) + G.text(20, 216, 'activations', 't2 ts') + G.text(20, 232, q > 0.5 ? '4-bit (FP4)' : '16-bit', 't');
    o += G.text(478, 90, '×', 't tl') + G.block(500, 66, 84, 40, 'W, 4-bit', 'fn', { tcls: 't tb' }) + G.arrow(590, 86, 618, 86) + G.block(624, 66, 76, 40, 'exact', 'f1');
    o += G.text(478, 226, '×', 't tl') + G.block(500, 202, 84, 40, 'W, 4-bit', 'fn', { tcls: 't tb' }) + G.arrow(590, 222, 618, 222) + G.block(624, 202, 76, 40, t >= 0.8 ? '≠ exact' : (t >= 0.56 ? 'FP4 GEMM' : '…'), t >= 0.56 ? 'f2' : 'fw', { tcls: t >= 0.56 ? 'tin' : 't' });
    o += G.text(150, 284, 'Dashed outlines: the part of each value lost or added by snapping. 8 levels drawn for 16 codes.', 't2 ts');
    return o;
  });

  reg('elastic-memory', 'one pool of card memory, divided at run time', 11, [
    { at: 0, text: 'The card\'s memory left after the fixed parts is one pool: slots for experts and pages for conversation memory.' },
    { at: 0.16, text: 'More callers, or longer conversations, need more KV pages. Expert slots are given up; those experts are served from host RAM.' },
    { at: 0.58, text: 'When conversations end, the pages are released and the experts come back onto the card.' },
    { at: 0.84, text: 'Claimed: 8 callers at 128K keep all experts on a 32 GB card [D]. Not measured by us; our one series on this engine fell with callers.' }
  ], function (t) {
    var d = t < 0.58 ? L(0.68, 0.36, E(t, 0.16, 0.5)) : L(0.36, 0.64, E(t, 0.58, 0.8)), X = 40, Wd = 640, o = '';
    o += G.frame(20, 20, 680, 116, 'Card memory pool');
    o += G.rect(X, 62, Wd * d - 1, 56, 'f1', { rx: 3 }) + G.rect(X + Wd * d + 1, 62, Wd * (1 - d) - 1, 56, 'f2', { rx: 3 });
    o += G.text(X + 10, 95, 'expert slots', 'tin') + G.text(X + Wd - 10, 95, 'KV pages', 'tin', { anchor: 'end' });
    o += G.path('M' + (X + Wd * d) + ' 54 l-6 -9 h12 z', 'fi') + G.text(X + Wd * d, 40, 'the divider moves', 't ts', { anchor: 'middle' });
    var out = Math.round((0.68 - d) / 0.32 * 6), i;
    o += G.frame(20, 156, 330, 76, 'Host RAM', { sub: 'experts displaced from the card' });
    for (i = 0; i < Math.max(0, out); i++) o += G.circle(48 + i * 34, 212, 11, 'f1', { op: 0.55 });
    o += G.frame(370, 156, 330, 76, 'Demand', { sub: 'callers x context length' });
    o += G.rect(384, 200, 300 * (1 - d) / 0.64, 16, 'f2', { rx: 3 });
    o += G.pending(20, 246, 400, 'the rule that decides when to trade: pending analysis');
    o += illus(700, 284, 'Proportions are illustrative.');
    return o;
  });

  reg('memory-bill', 'everything is added up before anything is loaded', 10, [
    { at: 0, text: 'Before loading, the engine writes a bill for the window asked for: weights, KV pool, drafter, workspaces.' },
    { at: 0.36, text: 'The total fits under the machine\'s memory, so the load goes ahead. It cannot run out later: nothing grows after this.' },
    { at: 0.56, text: 'A larger window is asked for. Only the KV pool changes, and the bill no longer fits.' },
    { at: 0.8, text: 'The start is refused with the reason, before any weight is read. sushi passed all 131 grid cells this way, 1M included [M 10 Dec].' }
  ], function (t) {
    var parts = [['weights', 0.46, 'fn', 't tb'], ['KV pool', 0.2, 'f1', 'tin'], ['drafter', 0.11, 'f2', 'tin'], ['work', 0.1, 'f3', 'tin']], X = 40, Wd = 560, o = '', i;
    var row = function (y, title, kv, p, verdict, vop) {
      var s = G.text(X, y - 10, title, 't tb'), x = X, tot = 0;
      s += G.rect(X, y, Wd, 34, 'fw', { rx: 3 });
      for (i = 0; i < 4; i++) { var w = (i === 1 ? kv : parts[i][1]) * Wd, a = IEC.clamp(p * 4 - i, 0, 1); if (a > 0) { s += G.rect(x, y, w * a - 2, 34, parts[i][2], { rx: 3 }); if (a >= 1 && w > 44) s += G.text(x + 7, y + 21.5, parts[i][0], parts[i][3] + ' ts'); } x += w; tot += w; }
      s += G.line(X + Wd, y - 8, X + Wd, y + 42, 'ink w2') + G.text(X + Wd, y - 14, 'memory in the machine', 't2 ts', { anchor: 'end' });
      s += G.group(G.text(X, y + 56, verdict, 't tb'), { op: vop });
      return s;
    };
    o += row(46, 'A 131K window', 0.2, S(t, 0.04, 0.34), 'Fits: load.', E(t, 0.36, 0.44));
    o += G.group(row(164, 'A 1M window', 0.44, S(t, 0.56, 0.78), 'Does not fit: start refused, nothing loaded.', E(t, 0.8, 0.88)), { op: E(t, 0.54, 0.6) });
    o += illus(700, 284, 'Sizes are illustrative.') + G.text(X, 284, 'The price: windows are fixed at load.', 't2 ts');
    return o;
  });

  reg('launch-replay', 'record the framework\'s GPU launches, then replay them', 12, [
    { at: 0, text: 'MTPLX runs on MLX. Each decode step passes through Python and the framework before any GPU work is launched.' },
    { at: 0.14, text: 'A native executor watches one step and records the Metal launches the framework makes.' },
    { at: 0.5, text: 'For later steps it replays that recording straight to the GPU. The model code is not rewritten; the framework is stepped around.' },
    { at: 0.82, text: 'Measured: 208 tok/s cool and empty on an M5 Max [M 10 Dec]. The first rounds of each request fall back to an older path [M].' }
  ], function (t) {
    var o = '', lay = ['Python model code', 'MLX framework: builds and schedules', 'Metal launches', 'GPU'], i, rec = S(t, 0.14, 0.46), rp = S(t, 0.5, 0.8), replay = t >= 0.5;
    for (i = 0; i < 4; i++) o += G.rect(40, 20 + i * 50, 300, 36, i === 3 ? 'f1' : 'fw', { op: replay && i < 2 ? 0.35 : 1 }) + G.text(52, 43 + i * 50, lay[i], i === 3 ? 'tin' : 't', { op: replay && i < 2 ? 0.45 : 1 });
    for (i = 0; i < 3; i++) o += G.arrow(190, 57 + i * 50, 190, 69 + i * 50, 'ink w15', { op: replay && i < 2 ? 0.25 : 1 });
    o += G.frame(400, 20, 300, 104, 'Recording', { sub: 'the launches of one step, in order' });
    for (i = 0; i < 6; i++) { var a = IEC.clamp(rec * 6 - i, 0, 1), cur = replay && Math.floor(rp * 18) % 6 === i && rp < 1; o += G.rect(416 + i * 46, 70, 40, 36, a > 0 ? 'f2' : 'fw', { op: a > 0 ? (replay && !cur ? 0.55 : 1) : 1 }) + (a > 0 ? G.text(436 + i * 46, 93, 'L' + (i + 1), 'tin', { anchor: 'middle' }) : ''); }
    if (rec > 0 && rec < 1) o += G.arrow(344, 138, 396, 92, 'ink w15', { extra: 'stroke-dasharray="5 4"' }) + G.text(346, 104, 'record', 't2 ts');
    o += G.group(G.block(400, 150, 300, 36, 'Native executor: replay', 'f2') + G.arrow(396, 178, 344, 186, 'ink w15') + G.text(400, 208, 'steps replayed: ' + Math.floor(rp * 3), 't ts'), { op: E(t, 0.5, 0.56) });
    o += G.pending(40, 232, 400, 'what invalidates a recording, and why the first rounds fall back: pending analysis');
    return o;
  });

  reg('joined-rows', 'a caller\'s tokens do not depend on who else is served', 9, [
    { at: 0, text: 'Caller A is served alone, one token per step.' },
    { at: 0.3, text: 'The same request served again, this time joined in one decode step with callers B and C.' },
    { at: 0.72, text: 'The property claimed: A\'s tokens are bit-identical in both. sushi [D], TensorFold [S] and oMLX [S comment] state it; we have verified none.' }
  ], function (t) {
    var tok = 'the cache keeps its place'.split(' '), o = '', i, p1 = S(t, 0.02, 0.28) * 5, p2 = S(t, 0.34, 0.68) * 5, X = 150;
    var cells = function (y, p, cls, words, op) { var s = ''; for (i = 0; i < 5; i++) { var on = p > i; s += G.rect(X + i * 92, y, 86, 30, on ? cls : 'fw', { op: op }) + (on ? G.text(X + i * 92 + 43, y + 20, words[i], cls === 'f4' ? 'tin4' : 'tin', { anchor: 'middle', op: op }) : ''); } return s; };
    o += lane(30, 'A alone') + G.text(20, 62, 'caller A', 't') + cells(42, p1, 'f1', tok, 1);
    o += G.line(20, 88, 700, 88, 'hair w1') + lane(120, 'A joined with B, C') + G.text(700, 120, 'one decode step for all three callers', 't2 ts', { anchor: 'end' });
    var a = E(t, 0.3, 0.36);
    o += G.group(G.text(20, 152, 'caller A', 't') + cells(132, p2, 'f1', tok, 1) + G.text(20, 190, 'caller B', 't2') + cells(170, p2, 'f2', ['a', 'row', 'of', 'its', 'own'], 0.6) + G.text(20, 228, 'caller C', 't2') + cells(208, p2, 'f3', ['and', 'one', 'more', 'row', 'here'], 0.6), { op: a });
    var eq = E(t, 0.72, 0.82);
    for (i = 0; i < 5; i++) o += G.text(X + i * 92 + 43, 108, '=', 't tl tb', { anchor: 'middle', op: eq });
    o += G.pending(20, 252, 420, 'how each engine keeps a row independent of its neighbours: pending analysis');
    return o;
  });

  reg('blind-cache', 'only a file name is known', 8, [
    { at: 0, text: 'Perence has a file named for an "ephemeral blind cache". The name suggests prefixes cached in RAM in encrypted form.' },
    { at: 0.5, text: 'And that the cache can be erased on demand. Nothing more is known: the file was not read, so nothing more is drawn.' }
  ], function (t) {
    var o = G.frame(40, 30, 420, 150, 'RAM prefix cache', { sub: 'as the file name suggests' }), i, gone = E(t, 0.5, 0.75);
    for (i = 0; i < 6; i++) { var a = E(t, 0.05 + i * 0.06, 0.12 + i * 0.06) * (1 - gone); o += G.rect(60 + (i % 3) * 130, 80 + Math.floor(i / 3) * 44, 118, 34, 'ink2 w1', { op: a, extra: 'fill="url(#hatch)" fill-opacity="0.5"' }); }
    o += G.text(250, 200, gone > 0.5 ? 'erased' : 'entries held encrypted', 't tb', { anchor: 'middle' });
    o += G.pending(490, 60, 210, 'key handling, what "blind" means, when entries are erased, whether the server uses it: all pending analysis');
    o += G.text(40, 284, 'This drawing shows a claim read from a file name [S: the file exists], not a mechanism.', 't2 ts');
    return o;
  }, 0.46);

  reg('prefill-chunking', 'the prompt is read a chunk at a time', 10, [
    { at: 0, text: 'The same prompt, read with two chunk sizes. Each chunk is one pass through the model.' },
    { at: 0.1, text: 'Small chunks: many passes, and many points between them where another caller can be served.' },
    { at: 0.45, text: 'Large chunks: few passes and faster reading, but the GPU is held for a whole chunk at a time.' },
    { at: 0.78, text: 'So engines choose: by card memory (qwen4_fast), or the largest chunk free buffers allow, up to 8,192 (Strata `auto`) [S].' }
  ], function (t) {
    var o = '', X = 150, Wd = 432, i, row = function (y, label, n, p, note) {
      var s = G.text(20, y + 20, label, 't tb') + G.text(20, y + 36, note, 't2 ts'), cw = Wd / n, done = Math.floor(p * n + 1e-6);
      for (i = 0; i < n; i++) s += G.rect(X + i * cw, y, cw - 3, 30, i < done ? 'f1' : 'fw', { rx: 2 });
      for (i = 1; i < n; i++) s += G.path('M' + (X + i * cw - 1.5) + ' ' + (y + 36) + ' l4 7 h-8 z', i <= done ? 'f2' : 'fn');
      s += G.text(X + Wd + 10, y + 14, 'passes: ' + done + ' of ' + n, 't ts') + G.text(X + Wd + 10, y + 30, 'yields: ' + Math.max(0, Math.min(done, n - 1)), 't2 ts');
      return s;
    };
    o += row(40, 'chunk 512', 16, S(t, 0.1, 0.44), '16 passes');
    o += row(128, 'chunk 2,048', 4, S(t, 0.45, 0.76), '4 passes');
    o += G.path('M150 216 l4 7 h-8 z', 'f2') + G.text(162, 224, 'a point where another caller\'s tokens can be written', 't2 ts');
    o += G.text(20, 256, 'Measured once: 1,024 read 14 % faster than 512 in llama.cpp on an RTX 4090, and did not load at 128K [M 10 Dec].', 't ts');
    o += G.text(20, 284, 'Counts, not time: an 8,192-token prompt is drawn. How long a pass takes is not shown.', 't2 ts');
    return o;
  });

  reg('chunked-gdn', 'the recurrent layers, token by token or 64 at a time', 10, [
    { at: 0, text: '30 of the model\'s 40 layers are recurrent: each token\'s result depends on the state left by the one before.' },
    { at: 0.1, text: 'Serial: one token, update the state, next token. Exact by construction, and one small step at a time.' },
    { at: 0.5, text: 'Chunked: 64 tokens are processed together in a parallel form the engines call "WY"; the state is handed on once per chunk.' },
    { at: 0.82, text: 'Every fast reader on CUDA uses the chunked form [S]. Whether it is bit-identical to the serial scan is open (X3).' }
  ], function (t) {
    var o = '', X = 170, i, n = 32, cw = 14.5, p1 = Math.floor(S(t, 0.1, 0.48) * n), p2 = Math.floor(S(t, 0.5, 0.8) * 4 + 1e-6);
    o += lane(30, 'Serial') + G.text(20, 46, 'qwen4_fast on Metal;', 't2 ts') + G.text(20, 60, 'sushi, 12-token blocks', 't2 ts');
    for (i = 0; i < n; i++) o += G.rect(X + i * cw, 40, cw - 3, 30, i < p1 ? 'f1' : 'fw', { rx: 2 });
    if (p1 > 0 && p1 < n) o += G.path('M' + (X + (p1 - 1) * cw + 6) + ' 76 q' + (cw / 2) + ' 14 ' + cw + ' 0', 'nf ink w15', { extra: 'marker-end="url(#ah)"' }) + G.text(X + p1 * cw, 104, 'state', 't2 ts', { anchor: 'middle' });
    o += G.text(X + n * cw + 8, 60, 'steps: ' + p1, 't ts');
    o += G.line(20, 122, 700, 122, 'hair w1');
    o += lane(150, 'Chunked') + G.text(20, 166, 'qwen4_fast on CUDA, Perence,', 't2 ts') + G.text(20, 180, 'qwengine, TensorFold', 't2 ts');
    for (i = 0; i < 4; i++) { o += G.rect(X + i * 8 * cw, 190, 8 * cw - 5, 30, i < p2 ? 'f1' : 'fw', { rx: 2 }) + G.text(X + i * 8 * cw + 4 * cw - 2, 210, '64 tokens', i < p2 ? 'tin' : 't2', { anchor: 'middle' });
      if (i > 0 && i <= p2) o += G.path('M' + (X + i * 8 * cw - 16) + ' 226 q14 14 28 0', 'nf ink w15', { extra: 'marker-end="url(#ah)"' }); }
    o += G.text(X + n * cw + 8, 210, 'steps: ' + p2, 't ts');
    o += G.pending(150, 246, 400, 'how a chunk is computed in parallel (the "WY" algebra): pending analysis');
    o += G.text(700, 284, '8 cells stand for 64 tokens.', 't2 ts', { anchor: 'end' });
    return o;
  });

  reg('lookup-window', 'bet that the text repeats, and double the bet each time it does', 15, [
    { at: 0, text: 'The last 4 tokens written also appear earlier in the conversation. A hash index of every 4-gram finds the place [S].' },
    { at: 0.12, text: 'The engine bets the text will continue as it did there: it drafts the next 8 tokens by copying.' },
    { at: 0.22, text: 'The model checks all 8 in one pass. Every one matches what it would have written, so all 8 are accepted.' },
    { at: 0.32, text: 'Full acceptance doubles the next bet: 16, then 32, 64, and 128 tokens in one pass [S].' },
    { at: 0.72, text: 'Illustrated: a bet fails part-way, at token 41. Output must equal undrafted output [S comment; D], so nothing after the disagreement is kept; that the 40 before it are kept is our inference [I].' },
    { at: 0.88, text: 'What the window does after a partial acceptance is not described in the report: pending analysis. Only full acceptance is documented, and it doubles the window [S].' }
  ], function (t) {
    var o = '', X = 40, i, px = 3.6;
    o += G.text(X, 22, 'The conversation so far', 't tb');
    o += G.rect(X, 32, 640, 20, 'fw', { rx: 2 }) + G.rect(X + 172, 32, 20, 20, 'f2', { rx: 2 }) + G.rect(X + 620, 32, 20, 20, 'f2', { rx: 2 });
    o += G.rect(X + 194, 32, L(0, 280, S(t, 0.12, 0.7)), 20, 'f1', { rx: 2, op: 0.35 }) + (t >= 0.2 ? G.text(X + 200, 46, 'copied from here', 't ts') : '');
    o += G.group(G.path('M' + (X + 182) + ' 56 Q' + (X + 406) + ' 84 ' + (X + 630) + ' 56', 'nf ink w15', { extra: 'stroke-dasharray="4 3"' }) + G.text(X + 520, 82, 'the same 4 tokens', 't2 ts'), { op: E(t, 0.02, 0.1) });
    var sizes = [8, 16, 32, 64, 128, 128], y0 = 96;
    for (i = 0; i < 6; i++) {
      var a = 0.12 + i * 0.1 + (i === 5 ? 0.1 : 0), y = y0 + i * 25, w = sizes[i] * px, p = S(t, a, a + 0.045), v = S(t, a + 0.05, a + 0.09);
      if (p <= 0) continue;
      var fail = i === 5, okw = fail ? 40 * px : w;
      o += G.text(X, y + 15, 'bet ' + sizes[i], 't ts tb');
      o += G.rect(X + 54, y, w * p, 20, 'f0 ink w1', { rx: 2, extra: 'stroke-dasharray="3 2"' });
      o += G.rect(X + 54, y, Math.min(w * v, okw), 20, 'f1', { rx: 2 });
      if (fail && v * w > okw) o += G.rect(X + 54 + okw + 2, y, px + 2, 20, 'f2', { rx: 1 });
      if (v >= 1) o += G.text(X + 54 + w + 10, y + 15, fail ? '40 kept [I], rest discarded' : sizes[i] + ' of ' + sizes[i] + ' accepted' + (i < 4 ? ': double' : ''), 't ts');
    }
    o += G.group(G.pending(X, 250, 400, 'the next window after a partial acceptance: pending analysis'), { op: E(t, 0.88, 0.94) });
    o += G.text(X, 292, 'Dashed: drafted by copying. Filled: verified and kept. Bar length is tokens. The failing bet is illustrative.', 't2 ts');
    return o;
  });

  reg('block-drafter-tree', 'a small model drafts a block; the full model checks a tree of it at once', 12, [
    { at: 0, text: 'DFlash2, a separate 5-layer drafter, proposes several next tokens at once instead of one.' },
    { at: 0.14, text: 'Where it is unsure, the engine keeps alternatives. The candidates form a small tree, at most 4 wide in qwen4_fast [S].' },
    { at: 0.4, text: 'Every node of the tree is one row of a single verify pass (4, 6 or 8 rows). The full model scores them all together.' },
    { at: 0.62, text: 'The model\'s own choice is followed down the tree. The longest branch it agrees with is accepted: here 3 tokens from one pass.' },
    { at: 0.86, text: 'The other branches are thrown away. With its drafters on, qwen4_fast wrote 57 to 71 % faster on prose [M 9 to 10 Dec].' }
  ], function (t) {
    var N = [[150, 150, 'the', -1], [280, 96, 'cache', 0], [280, 204, 'store', 0], [410, 60, 'keeps', 1], [410, 132, 'holds', 1], [410, 204, 'saves', 2], [540, 60, 'its', 3], [540, 132, 'a', 4]], good = [1, 3, 6], i, o = '';
    o += G.block(20, 20, 110, 44, 'DFlash2', 'f2') + G.text(20, 80, '5-layer block drafter', 't2 ts');
    o += G.block(590, 232, 110, 44, 'full model', 'f1', { op: E(t, 0.4, 0.48) });
    var ver = E(t, 0.4, 0.58), acc = t >= 0.62, drop = E(t, 0.86, 0.96);
    for (i = 1; i < N.length; i++) { var a = E(t, 0.1 + i * 0.035, 0.16 + i * 0.035), n = N[i], pa = N[n[3]], g = acc && good.indexOf(i) >= 0;
      o += G.line(pa[0] + 34, pa[1], n[0] - 34, n[1], g ? 'ink w2' : 'mut w15', { op: a * (acc && !g ? 1 - drop * 0.85 : 1) }); }
    for (i = 0; i < N.length; i++) { var a2 = i === 0 ? 1 : E(t, 0.1 + i * 0.035, 0.16 + i * 0.035), m = N[i], g2 = i === 0 || good.indexOf(i) >= 0, op = a2 * (acc && !g2 ? 1 - drop * 0.85 : 1);
      o += G.rect(m[0] - 34, m[1] - 15, 68, 30, i === 0 ? 'fn' : (acc && g2 ? 'f1' : 'fw'), { op: op, rx: 15 }) + (ver > 0 && i > 0 ? G.rect(m[0] - 34, m[1] - 15, 68, 30, 'f0 s1 w2', { op: ver * (acc ? 0 : 1), rx: 15 }) : '') +
        G.text(m[0], m[1] + 4.5, m[2], i === 0 ? 't tb' : (acc && g2 ? 'tin' : 't'), { anchor: 'middle', op: op });
      if (acc && i > 0) o += G.text(m[0] + 40, m[1] - 10, g2 ? '✓' : '✗', 't tb', { op: op }); }
    o += G.text(150, 190, 'last accepted token', 't2 ts', { anchor: 'middle' });
    o += G.text(20, 252, t >= 0.4 ? 'One verify pass: 7 rows, one per drafted node.' : 'Drafted candidates: 7.', 't');
    o += G.text(20, 284, 'Words and tree shape are illustrative. Width 4 and passes of 4, 6 or 8 rows are from source [S].', 't2 ts');
    return o;
  });

  reg('shared-verify-window', 'a fixed window of rows per step: drafts or callers', 12, [
    { at: 0, text: 'Each decode step pushes a fixed window of rows through one pre-captured GPU graph. A row carries one token position.' },
    { at: 0.14, text: 'qwen4_fast spends every row on one conversation: its next token plus drafts, up to 128 rows deep [S].' },
    { at: 0.4, text: 'Strata\'s release has 8 rows a step [S]. With several callers it gives each a row and, its makers say, stops drafting [D].' },
    { at: 0.66, text: 'A proposal, not measured: divide the window by acceptance, so a caller who is copying gets depth and the others one row each.' },
    { at: 0.88, text: 'Whether drafts and callers must compete at all is open. Strata\'s unmerged pull request 9141 appears to attempt the division [D; I].' }
  ], function (t) {
    var o = '', X = 250, i, row = function (y, title, sub, cells, a) {
      var s = G.text(20, y + 16, title, 't tb') + G.text(20, y + 32, sub, 't2 ts');
      for (i = 0; i < 8; i++) { var c = cells[i]; s += G.rect(X + i * 54, y, 48, 38, c ? c[1] : 'fw') + (c ? G.text(X + i * 54 + 24, y + 23.5, c[0], c[1] === 'fw' ? 't2' : 'tin', { anchor: 'middle' }) : '');
        if (c && c[2]) s += G.rect(X + i * 54 + 2, y + 2, 44, 34, 'f0 ssurf w15', { extra: 'stroke-dasharray="3 3"', rx: 2 }); }
      return G.group(s, { op: a });
    };
    var A = ['A', 'f1'], dA = ['A', 'f1', 1], B = ['B', 'f2'], C = ['C', 'f3'], D = ['D', 'f5'], idle = ['idle', 'fw'];
    o += G.text(X, 24, 'one decode step: 8 rows', 't2 ts') + G.text(X + 8 * 54 - 6, 24, 'dashed inset = a drafted token', 't2 ts', { anchor: 'end' });
    o += row(36, 'qwen4_fast', 'one caller; 8 of up to 128 rows', [A, dA, dA, dA, dA, dA, dA, dA], E(t, 0.14, 0.24));
    o += row(104, 'Strata release', '4 callers: no drafting [D]', [A, B, C, D, idle, idle, idle, idle], E(t, 0.4, 0.5));
    o += row(172, 'Proposed division', 'by measured acceptance', [A, dA, dA, dA, dA, B, C, D], E(t, 0.66, 0.76));
    o += G.group(G.rect(X - 6, 166, 8 * 54 + 6, 50, 'f0 ink2 w15', { extra: 'stroke-dasharray="1 4" stroke-linecap="round"', rx: 6 }), { op: E(t, 0.66, 0.76) });
    o += G.text(20, 252, 'Measured: llama.cpp, rows to callers, scales 2.8x from 1 to 8 callers [M]; qwen4_fast queues callers (flat) [M].', 't ts');
    o += G.text(20, 284, 'Letters are callers. The third row is this report\'s proposal: nobody has measured it (X7, X12).', 't2 ts');
    return o;
  });

  reg('sparse-attention', 'attention reads a fixed budget, however long the context', 10, [
    { at: 0, text: 'An attention layer in this model does not look at every earlier token.' },
    { at: 0.12, text: 'An indexer chooses which to read: 2,048 earlier tokens, taken in groups of 4 [S].' },
    { at: 0.4, text: 'As the conversation grows from 8K to 1M tokens, the number read stays the same.' },
    { at: 0.8, text: 'That is why writing slows only gently with context in every engine, and why a 1M window is possible at all. It is the model\'s design.' }
  ], function (t) {
    var g = S(t, 0.4, 0.78), Wd = L(150, 660, IEC.ease(g)), X = 30, o = '', i, fr = [0.04, 0.11, 0.19, 0.27, 0.33, 0.46, 0.52, 0.63, 0.71, 0.8, 0.88, 0.95], sel = E(t, 0.12, 0.3);
    var ctx = Math.round(L(8, 1000, IEC.ease(g)));
    o += G.text(X, 30, 'Context: ' + (ctx >= 1000 ? '1M' : ctx + 'K') + ' tokens', 't tl tb');
    o += G.rect(X, 46, Wd, 34, 'fw', { rx: 3 });
    for (i = 0; i < 12; i++) o += G.rect(X + fr[i] * (Wd - 10), 46, 9, 34, 'f1', { rx: 1, op: sel });
    o += G.group(G.text(X, 104, 'filled: groups the indexer selected (12 drawn)', 't2 ts'), { op: sel });
    o += G.text(X, 160, 'tokens in context', 't') + G.rect(190, 146, 8 + 420 * IEC.ease(g), 20, 'fn', { rx: 0 }) + G.text(206 + 420 * IEC.ease(g), 161, ctx >= 1000 ? '1,000,000' : (ctx * 1000).toLocaleString('en-US'), 't ts');
    o += G.text(X, 196, 'tokens attention reads', 't') + G.rect(190, 182, 8, 20, 'f1', { rx: 0, op: sel }) + G.text(206, 197, '2,048', 't ts', { op: sel });
    o += G.line(190, 138, 190, 210, 'mut w1');
    o += G.pending(X, 232, 380, 'how the indexer scores and chooses groups: pending analysis');
    o += G.text(700, 284, 'Lower bars share one scale, except that 2,048 is drawn at a minimum visible width.', 't2 ts', { anchor: 'end' });
    return o;
  });

  reg('kv-precision', 'fewer bits per token, a longer window in the same memory', 9, [
    { at: 0, text: 'Each token\'s KV for the 10 attention layers costs bytes: 20,480 at 16 bits in Strata [D; S].' },
    { at: 0.3, text: 'At 8 bits it costs 10,560, and at 4 bits 5,760. The same memory then holds two or nearly four times the tokens.' },
    { at: 0.7, text: 'Low precision buys window, not speed: 8-bit cost 5 % of writing speed and 4-bit 13 % [M 9 Dec, DGX Spark]. Its cost in quality is unmeasured.' }
  ], function (t) {
    var rows = [['16-bit (fp16)', 20480, 0.02], ['8-bit (int8, fp8)', 10560, 0.3], ['4-bit (q4_0)', 5760, 0.45]], B = 8 * 1073741824, X = 190, sc = 430 / 1.5e6, o = '', i;
    o += G.text(20, 28, 'Tokens that fit in 8 GiB of KV memory', 't tb');
    [0, 0.5e6, 1e6, 1.5e6].forEach(function (v) { o += G.line(X + v * sc, 44, X + v * sc, 196, v ? 'hair w1' : 'mut w1') + G.text(X + v * sc, 212, v ? (v / 1e6) + 'M' : '0', 't2 ts', { anchor: 'middle' }); });
    for (i = 0; i < 3; i++) { var n = B / rows[i][1], p = E(t, rows[i][2], rows[i][2] + 0.24), y = 56 + i * 48, w = n * sc * p;
      o += G.text(20, y + 12, rows[i][0], 't') + G.text(20, y + 27, rows[i][1].toLocaleString('en-US') + ' bytes a token', 't2 ts');
      if (w > 4) o += G.rect(X, y, w - 4, 24, 'f1', { rx: 0 }) + G.rect(X + w - 8, y, 8, 24, 'f1', { rx: 4 });
      if (p >= 1) o += G.text(X + w + 8, y + 17, n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.round(n / 1000) + 'K', 't ts tb'); }
    o += G.text(20, 244, 'Bytes per token are Strata\'s [D `docs/QWEN4_35B.md:85-86`; S]. The token counts are our arithmetic from them [I];', 't2 ts');
    o += G.text(20, 258, '8 GiB is an example budget, not a measurement. Other engines\' bytes differ slightly (table in section 3.3).', 't2 ts');
    return o;
  });

  reg('paged-kv-pool', 'conversations that start the same share the same pages', 11, [
    { at: 0, text: 'KV memory is one pool of fixed-size pages (64 tokens each in qwengine, 16 in Perence) [S].' },
    { at: 0.12, text: 'Conversation A is a list of pointers into the pool.' },
    { at: 0.36, text: 'Conversation B begins with the same tokens, such as the same system prompt and tools. Its first pages hash to pages already there.' },
    { at: 0.6, text: 'B points at A\'s pages instead of computing them again, and gets new pages only where its text differs.' },
    { at: 0.86, text: 'Perence is now measured with 1 to 32 callers [M 11 Dec], but nothing isolates the pool itself. What happens to a shared page on an edit was not read.' }
  ], function (t) {
    var o = G.frame(190, 96, 510, 110, '') + G.text(690, 114, 'Page pool on the card', 't tb', { anchor: 'end' }), i, px = function (k) { return 206 + k * 48; };
    var aA = E(t, 0.12, 0.3), aB = E(t, 0.36, 0.5), sh = E(t, 0.6, 0.74), nw = E(t, 0.72, 0.84);
    for (i = 0; i < 10; i++) { var used = (i < 6 && aA > i / 6) || (i >= 6 && i < 8 && nw > 0.5); o += G.rect(px(i), 140, 42, 44, used ? (i < 6 ? 'f1' : 'f2') : 'fw') + G.text(px(i) + 21, 167, 'p' + i, used ? 'tin' : 't2', { anchor: 'middle' });
      if (i < 3 && sh > 0.5) o += G.text(px(i) + 21, 132, 'used by 2', 't2', { anchor: 'middle', extra: 'style="font-size:10px"' }); }
    o += G.text(20, 44, 'Conversation A', 't tb');
    for (i = 0; i < 6; i++) if (aA > i / 6) o += G.rect(px(i) + 8, 28, 26, 22, 'f1', { rx: 2 }) + G.line(px(i) + 21, 52, px(i) + 21, 138, 's1 w15');
    o += G.group(G.text(20, 258, 'Conversation B', 't tb'), { op: aB });
    for (i = 0; i < 5; i++) { var tgt = i < 3 ? i : i + 3, show = i < 3 ? sh : nw;
      o += G.group(G.rect(px(tgt) + 8, 242, 26, 22, i < 3 ? 'f0 s2 w2' : 'f2', { rx: 2 }), { op: aB }) + G.line(px(tgt) + 21, 240, px(tgt) + 21, 186, 's2 w15', { op: show, extra: i < 3 ? 'stroke-dasharray="4 3"' : '' }); }
    o += G.group(G.text(px(0), 284, 'same first 3 pages: same hash', 't2 ts') + G.text(px(6), 284, 'its own text', 't2 ts'), { op: sh });
    o += G.text(20, 150, 'found by a hash of', 't2 ts') + G.text(20, 164, 'the page (qwengine)', 't2 ts') + G.text(20, 178, 'or a radix tree over', 't2 ts') + G.text(20, 192, 'prefixes (Perence)', 't2 ts');
    return o;
  });

  reg('matmul2d', 'two ways to multiply on an M5 GPU; only one reaches the accelerator', 11, [
    { at: 0, text: 'From the M5 on, each GPU core has a matrix-multiply unit beside its ordinary shader arithmetic [D Apple].' },
    { at: 0.12, text: 'A kernel written with `simdgroup_matrix` multiplies 8x8 blocks in the shader units. The accelerator is not used: 0 % in Apple\'s demo [D].' },
    { at: 0.46, text: 'A kernel that calls Metal 4 `matmul2d` hands whole tiles (64x64 in MTPLX) to the accelerator. Apple shows it "over four times faster" [D].' },
    { at: 0.74, text: 'MTPLX does not decode weights to memory first: it dequantises them in registers inside the accelerator kernel, tile by tile [S].' },
    { at: 0.9, text: 'qwen4_fast\'s Metal engine uses simdgroup only in v0.4.0 [S]; work to move it to `matmul2d` is in progress, nothing measured. That the unit explains part of its reading gap is inferred [I].' }
  ], function (t) {
    var o = '', core = function (y, title, who, useAcc, p, pre) {
      var s = G.text(20, y + 14, title, 't tb') + G.text(20, y + 30, who, 't2 ts');
      s += G.frame(330, y - 6, 370, 100, 'One GPU core');
      s += G.rect(346, y + 26, 160, 52, !useAcc && p > 0 ? 'f1' : 'fw') + G.text(426, y + 57, 'shader arithmetic', !useAcc && p > 0 ? 'tin' : 't2', { anchor: 'middle' });
      s += G.rect(524, y + 26, 160, 52, useAcc && p > 0 ? 'f1' : 'fw') + G.text(604, y + 57, useAcc && p > 0 ? 'Neural Accelerator' : 'accelerator: idle', useAcc && p > 0 ? 'tin' : 't2', { anchor: 'middle' });
      var n = useAcc ? 3 : 8, sz = useAcc ? 30 : 11, i, done = Math.floor(p * n + 1e-6);
      for (i = 0; i < n; i++) { var x = 30 + i * (sz + 5); s += G.rect(x, y + 46, sz, sz, i < done ? 'fn' : 'f2', { rx: 2, op: i < done ? 0.5 : 1 }); }
      s += G.text(30, y + 44 + sz + 18, useAcc ? '64x64 tiles' : '8x8 blocks', 't2 ts');
      if (p > 0 && p < 1) s += G.arrow(useAcc ? 150 : 170, y + 60, useAcc ? 520 : 342, y + 54, 'ink w15');
      if (pre) s += G.block(170, y + 38, 138, 30, 'dequantise in registers', 'f2', { op: pre }) ;
      return s;
    };
    o += core(22, 'simdgroup multiply', 'qwen4_fast\'s Metal build [S]', false, S(t, 0.12, 0.44), 0);
    o += G.line(20, 136, 700, 136, 'hair w1');
    o += core(160, 'Metal 4 matmul2d', 'MTPLX; MLX on M5 with macOS 26.2+ [S]', true, S(t, 0.46, 0.72), E(t, 0.74, 0.82));
    o += G.text(20, 284, 'The unit: M5, M5 Pro, M5 Max per Apple [D]; other chips pending confirmation. sushi, TensorFold, oMLX\'s own kernels: not read.', 't2 ts');
    return o;
  });

  reg('thinking-budget', 'close the thinking block before the reply limit does', 12, [
    { at: 0, text: 'A reply has a length limit: 32,768 tokens in these runs. Thinking and answer both count against it.' },
    { at: 0.1, text: 'With no budget the model can think until the limit cuts the reply off. The whole reply is discarded [M 10-11 Dec].' },
    { at: 0.4, text: 'The cut-off thinking is not carried into the next request, so the model starts the same plan again [M]. In dbench this is how story 2 scores 0.' },
    { at: 0.6, text: 'With the thinking-budget patch the server counts thinking tokens. At the budget it closes the thinking block itself.' },
    { at: 0.78, text: 'The model goes on to the answer: 28 of 28 forced closes continued to a tool call [M 11 Dec]. What closing early costs in quality is not measured.' }
  ], function (t) {
    var X = 150, Wd = 520, o = '', lim = X + Wd;
    o += lane(30, 'No budget') + G.text(20, 46, 'qwen4_fast today [S]', 't2 ts');
    var a1 = S(t, 0.1, 0.36), cut = t >= 0.37, again = S(t, 0.44, 0.58);
    o += G.rect(X, 34, Wd, 30, 'fw') + G.rect(X, 34, Wd * (cut ? 1 : a1), 30, 'f2', { op: cut ? 0.35 : 1 }) + G.text(X + 8, 54, 'thinking', 'tin');
    if (cut) o += G.rect(X, 34, Wd, 30, 'f0 ink w15', { extra: 'stroke-dasharray="5 4"' }) + G.text(X + Wd / 2, 54, 'cut off at the limit: reply discarded', 't tb', { anchor: 'middle' });
    o += G.group(G.rect(X, 76, Wd, 30, 'fw') + G.rect(X, 76, Wd * again * 0.5, 30, 'f2') + G.text(X + 8, 96, 'thinking, the same plan again', again > 0.45 ? 'tin' : 't') + G.text(20, 96, 'next request', 't2 ts'), { op: E(t, 0.4, 0.46) });
    o += G.line(lim, 20, lim, 204, 'ink w2') + G.text(lim - 6, 16, 'reply limit 32,768', 't ts tb', { anchor: 'end' });
    o += G.line(20, 126, 700, 126, 'hair w1');
    o += lane(156, 'Server-side budget') + G.text(20, 172, 'a patch, off by default', 't2 ts');
    var b = 0.36, a2 = S(t, 0.6, 0.76), a3 = S(t, 0.79, 0.94);
    o += G.rect(X, 160, Wd, 30, 'fw') + G.rect(X, 160, Wd * b * a2 - 1, 30, 'f2') + (a2 > 0.3 ? G.text(X + 8, 180, 'thinking', 'tin') : '');
    o += G.group(G.line(X + Wd * b, 150, X + Wd * b, 200, 'ink w15', { extra: 'stroke-dasharray="3 3"' }) + G.text(X + Wd * b, 144, 'budget: block closed by the server', 't ts', { anchor: 'middle' }), { op: E(t, 0.6, 0.66) });
    o += G.rect(X + Wd * b + 1, 160, Wd * 0.26 * a3, 30, 'f1') + (a3 > 0.4 ? G.text(X + Wd * b + 9, 180, 'answer', 'tin') : '');
    o += G.group(G.text(X + Wd * (b + 0.26) + 8, 180, 'complete', 't ts tb'), { op: E(t, 0.94, 0.98) });
    o += G.text(20, 232, 'Today the effort level is a chat-template argument only in qwen4_fast [S]; MTPLX applies a budget only if the client sends one [S].', 't2 ts');
    o += illus(700, 284, 'Where the budget sits and how long the answer runs are illustrative.');
    return o;
  });

  reg('exactness-tiers', 'every feature labelled by what it does to the output', 10, [
    { at: 0, text: 'Tier 0 is the default: output bit-identical to an undrafted, unbatched reference.' },
    { at: 0.16, text: 'Speed features are sorted by what they do to the output. Exact speculation belongs in tier 0 once verified (X5).' },
    { at: 0.4, text: 'Two features wait on experiments before they can be placed: chunked GDN (X3) and timing-driven drafter choice.' },
    { at: 0.6, text: '4-bit activations change results. Strata\'s pull request calls that "tier 2" [D]; it is never the default.' },
    { at: 0.8, text: 'The response names the tier it was served at, so a caller can tell an exact answer from a fast one. Proposed: no engine reports this today.' }
  ], function (t) {
    var o = '', tiers = [['Tier 0', 'bit-identical to an undrafted, unbatched reference; the default', 30], ['Tier 1', 'named in Strata\'s pull request 9141 [D]; its contents: pending analysis', 110], ['Tier 2', 'results change; opt-in and labelled', 190]], i;
    for (i = 0; i < 3; i++) o += G.frame(20, tiers[i][2], 470, 68, tiers[i][0], { sub: tiers[i][1], dashed: i === 1 });
    var chip = function (x, y, label, a, cls, q) { return G.group(G.rect(x, y, label.length * 6.6 + 20, 24, cls, { rx: 12 }) + G.text(x + 10, y + 16.5, label, cls === 'fw' ? 't ts' : 'tin ts') + (q ? G.text(x + label.length * 6.6 + 26, y + 16.5, q, 't2 ts') : ''), { op: a }); };
    o += chip(34, 66, 'drafting with exact verification', E(t, 0.16, 0.26), 'f1') + chip(282, 66, 'joined rows', E(t, 0.22, 0.32), 'f1');
    o += chip(34, 146, 'chunked GDN', E(t, 0.4, 0.5), 'fw', '? X3') + chip(200, 146, 'drafter chosen by timing', E(t, 0.46, 0.56), 'fw', '?');
    o += chip(34, 226, '4-bit activations (FP4 reading)', E(t, 0.6, 0.7), 'f2');
    var on2 = t >= 0.9;
    o += G.group(G.frame(520, 80, 180, 120, 'Response') + G.text(532, 128, 'exactness:', 't2') + G.block(532, 138, 156, 34, on2 ? 'tier 2' : 'tier 0', on2 ? 'f2' : 'f1') + G.text(532, 190, on2 ? 'fast read switched on' : 'defaults', 't2 ts'), { op: E(t, 0.8, 0.86) });
    o += G.text(20, 284, 'Where the two waiting features land is not known; they are drawn in tier 1 only for want of a place.', 't2 ts');
    return o;
  });
})(window.IEC);
