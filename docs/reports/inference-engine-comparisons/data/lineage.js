/* data/lineage.js
   The lineage figure: lanes (the four roots of section 4, plus engines that stand alone),
   where each node sits, and every edge with its evidence tag and source.
   The near-duplicates table in data/near-duplicates.js is the prose form of the same facts.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {};
  IEC.data.lineage = {
    /* The report holds almost no dates. These are all of them. */
    dates: [
      { node: 'qwen4fast', text: 'repository created 6 Dec 2026', tag: 'S', src: 'GitHub API, 11 Dec 2026' },
      { node: 'aldrise', text: 'repository created 8 Dec 2026', tag: 'S', src: 'GitHub API, 11 Dec 2026' },
      { node: 'perence', text: 'all 120 commits since 4 Dec 2026', tag: 'S', src: 'GitHub API, 11 Dec 2026' },
      { node: 'qwengine', text: '67 commits, since 4 Dec 2026', tag: 'S', src: 'GitHub API, 11 Dec 2026' },
      { node: 'x-mlx', text: 'accelerator matmul added Nov 2025', tag: 'S', src: 'MLX `backend/metal/matmul.cpp`' },
      { node: 'tqllm', text: 'repository created 2 Oct 2026; 3.1.0 released 11 Dec 2026', tag: 'M', src: 'repository host API, 12 Dec 2026' },
      { node: 'splash', text: 'repository created 18 Sep 2026; 1.8.0 released 9 Dec 2026', tag: 'M', src: 'repository host API, 12 Dec 2026' },
      { node: 'qwen4metal4', text: 'repository created 12 Dec 2026; no releases; last commit 11 Dec 2026 (US time)', tag: 'M', src: 'repository host API and the commit log, 13 Dec 2026' }
    ],
    /* step: the stage of the build-up animation at which the lane appears */
    lanes: [
      { id: 'strata', label: 'The Strata line', sub: 'forks and descendants of one engine', y0: 34, y1: 176, slot: 1, step: 1 },
      { id: 'llama', label: 'llama.cpp', sub: 'the file-format base', y0: 180, y1: 250, slot: 4, step: 0 },
      { id: 'standalone', label: 'Standing alone', sub: 'least borrowed structure, or not read', y0: 254, y1: 396, slot: 0, step: 4 },
      { id: 'nvfp4', label: 'NVFP4 single-model engines', sub: 'a group by weights, not by code', y0: 400, y1: 516, slot: 2, step: 2 },
      { id: 'mac', label: 'The Mac kernel pool', sub: 'kernels copied between MLX engines', y0: 520, y1: 636, slot: 3, step: 3 }
    ],
    /* kind: engine (profiled in the report) or outside (named or implied by a source, not profiled) */
    nodes: [
      { id: 'strata', lane: 'strata', x: 262, y: 105, note: 'Two engines in one repository: the GGUF engine and `strata-q4-lite` for its own packs [S].' },
      { id: 'basalt', lane: 'strata', x: 500, y: 62, also: 'nvfp4', alsoAbove: true, alsoNote: 'its reading path is built on FP4 products' },
      { id: 'basalt-ada', lane: 'strata', x: 730, y: 62 },
      { id: 'maya', lane: 'strata', x: 500, y: 152 },
      { id: 'llamacpp', lane: 'llama', x: 372, y: 215 },
      { id: 'tqllm', lane: 'llama', x: 690, y: 215, note: 'Not a fork of llama.cpp [M repository host API]: its own engine, carrying llama.cpp\'s quantised matrix-multiply kernels, chat-template engine and quantisation tables [S `NOTICE` at v3.1.0]. Its Mac build runs on a patched MLX [D `docs/ARCHITECTURE.md`]. Its makers name an earlier llama.cpp fork of their own [D `docs/CREDITS.md`].' },
      { id: 'qwen4fast', lane: 'standalone', x: 262, y: 325, also: 'nvfp4', alsoNote: 'a separate NVFP4 track for Blackwell' },
      { id: 'magnitude', lane: 'standalone', x: 470, y: 290 },
      { id: 'radiance', lane: 'standalone', x: 640, y: 290 },
      { id: 'litert', lane: 'standalone', x: 822, y: 290 },
      { id: 'yasakani', lane: 'standalone', x: 470, y: 368 },
      { id: 'x-yasakani-ports', lane: 'standalone', x: 655, y: 368, w: 150, kind: 'outside', name: 'Linux and Mac ports', note: 'Ports of Yasakani, found by a repository search only [D]. Not read.' },
      { id: 'tensorfold', lane: 'standalone', x: 972, y: 368 },
      { id: 'uzu', lane: 'standalone', x: 792, y: 368, w: 66 },
      { id: 'vllm', lane: 'standalone', x: 866, y: 368, w: 70 },
      { id: 'sglang', lane: 'standalone', x: 966, y: 290, w: 86 },
      { id: 'x-four-earlier', lane: 'nvfp4', x: 290, y: 432, kind: 'outside', name: 'four earlier engines', note: 'qwengine\'s notice lists four earlier engines it derives from [D NOTICE]. The report does not name them.' },
      { id: 'qwengine', lane: 'nvfp4', x: 500, y: 432 },
      { id: 'x-prev-model', lane: 'nvfp4', x: 290, y: 488, w: 196, kind: 'outside', name: 'engine for the previous model', note: 'Aldrise\'s engine file says it was forked from an engine for the previous model [S `src/q4_engine.cu:2-4`]. Not named in the report.' },
      { id: 'aldrise', lane: 'nvfp4', x: 500, y: 488 },
      { id: 'perence', lane: 'nvfp4', x: 735, y: 460 },
      { id: 'x-mlx', lane: 'mac', x: 290, y: 578, kind: 'outside', name: 'MLX (framework)', note: 'Apple\'s array framework. oMLX and MTPLX run on it; not an engine for this model on its own.' },
      { id: 'omlx', lane: 'mac', x: 500, y: 550 },
      { id: 'mtplx', lane: 'mac', x: 500, y: 608 },
      { id: 'sushi', lane: 'mac', x: 700, y: 578 },
      { id: 'splash', lane: 'mac', x: 900, y: 548, note: 'Read from its documents and notices at 1.8.0; one first start on an M5 Max on 12 Dec (Appendix A.15, A.16). Not a fork [M repository host API]. Whether it runs on MLX was not read: it loads MLX checkpoints and has its own Metal runtime [D README].' },
      { id: 'qwen4metal4', lane: 'mac', x: 700, y: 620, w: 120, note: 'Read from its documents and parts of its source at `76923b3`, 13 Dec; built and swept on the M5 Max the same day (A.19, A.20). Not a fork on the repository host [M repository host API]; its own notice says the runtime is adapted from mometal [D].' },
      { id: 'x-mometal', lane: 'mac', x: 290, y: 620, w: 110, kind: 'outside', name: 'mometal', note: 'A C++ / Objective-C++ / Metal runtime for several models, MIT. qwen4-metal4 adapts its runtime, safetensors loader, radix KV cache, DFlash2 code and HTTP server [D qwen4-metal4 `THIRD_PARTY_NOTICES.md`]. Not read here.' },
      { id: 'x-mlx-server', lane: 'mac', x: 900, y: 608, kind: 'outside', name: 'an MLX server', note: 'sushi is a detached fork of an MLX server [S sushi `NOTICE:150-273`]. Not named in the report.' }
    ],
    /* The line STYLE (dash) and the letter say what kind of link it is. The line WEIGHT says how much was taken
       (each edge's `amount`, below). `width` here is only the fallback for an edge with no amount. */
    edgeTypes: [
      { id: 'fork', label: 'fork with shared commit history', glyph: 'F', dash: '', width: 2.6 },
      { id: 'started', label: 'started from (stated, no shared history shown)', glyph: 'S', dash: '16 4', width: 1.3 },
      { id: 'kernels', label: 'kernels or code ported', glyph: 'K', dash: '7 4', width: 1.6 },
      { id: 'idea', label: 'an idea credited and reimplemented, no code', glyph: 'I', dash: '3 6', width: 1.2 },
      { id: 'format', label: 'vendors or builds on file-format code', glyph: 'V', dash: '2 4', width: 1.8 },
      { id: 'artifact', label: 'reads the same weight file or drafter', glyph: 'A', dash: '10 3 2 3', width: 1.4 },
      { id: 'bench', label: 'benchmarks or checks itself against', glyph: 'B', dash: '12 3 12 8', width: 1.2 },
      { id: 'runs-on', label: 'runs on this framework', glyph: 'R', dash: '5 2', width: 1 },
      { id: 'similar', label: 'similar design, no code link shown', glyph: '~', dash: '1 5', width: 1.4 }
    ],
    /* How much the later engine took, as far as the source text says. Our reading of each notice, not a line count. */
    amounts: [
      { id: 3, label: 'the codebase, or the framework it stands on', width: 3.6 },
      { id: 2, label: 'several kernels or files, or a format layer', width: 2.1 },
      { id: 1, label: 'one item, an idea, or nothing but a comparison', width: 1 }
    ],
    /* from = the earlier or the source; to = the engine that took from it. step = animation stage.
       amount = how much was taken: 3, 2 or 1 (see `amounts`); it sets the line weight.
       The three arrows into sushi show the range: a fork of an MLX server (3), kernels ported from oMLX and MTPLX (2 each),
       one tree policy from TensorFold (1).
       bend curves an edge sideways; via gives the curve's control point outright, to steer it between nodes. */
    edges: [
      { from: 'strata', to: 'basalt', type: 'fork', amount: 3, step: 1, tags: ['S', 'D'], src: 'Basalt\'s first commit exists in Strata\'s history with the same hash [S, GitHub API]; Basalt\'s docs say it "started as a fork of Strata" [D `docs/about.md`]' },
      { from: 'basalt', to: 'basalt-ada', type: 'fork', amount: 3, step: 1, tags: ['S'], src: 'A GitHub fork of Basalt, 196 commits ahead and 218 behind [S API]. Its delta is an sm_89 code path and a converter [S compare]' },
      { from: 'strata', to: 'maya', type: 'started', amount: 3, step: 1, tags: ['D'], src: 'Maya\'s README says "Started from Strata" [D]. Maya has diverged furthest (four vendors, canonical arithmetic)' },
      { from: 'llamacpp', to: 'strata', type: 'format', amount: 2, step: 1, tags: ['S'], src: 'Vendors or builds on llama.cpp for file formats [S notices]' },
      { from: 'llamacpp', to: 'basalt', type: 'format', amount: 2, step: 1, bend: -9, tags: ['S'], src: 'Vendors or builds on llama.cpp for file formats [S notices]' },
      { from: 'llamacpp', to: 'maya', type: 'format', amount: 2, step: 1, tags: ['S'], src: 'Vendors or builds on llama.cpp for file formats [S notices]; also keeps a written specification checked against llama.cpp [S `ref/llama.cpp-qwen4/README.md`]' },
      { from: 'llamacpp', to: 'radiance', type: 'format', amount: 2, step: 4, tags: ['S'], src: 'Vendors or builds on llama.cpp for file formats [S notices]' },
      { from: 'llamacpp', to: 'magnitude', type: 'format', amount: 2, step: 4, tags: ['S'], src: 'Magnitude\'s converter vendors or builds on llama.cpp for file formats [S notices]' },
      { from: 'x-four-earlier', to: 'qwengine', type: 'started', amount: 3, step: 2, tags: ['D'], src: 'qwengine\'s notice lists four earlier engines it derives from [D NOTICE]. The repository read is itself a fork of another qwengine repository' },
      { from: 'x-prev-model', to: 'aldrise', type: 'fork', amount: 3, step: 2, tags: ['S'], src: 'Aldrise\'s engine file says it was forked from an engine for the previous model [S `src/q4_engine.cu:2-4`]. Shared commit history was not checked' },
      { from: 'qwengine', to: 'aldrise', type: 'artifact', amount: 1, step: 2, both: true, tags: ['D'], src: 'Both read the same published NVFP4 file and name the same DFlash2 drafter [D]' },
      { from: 'qwengine', to: 'perence', type: 'similar', amount: 1, step: 2, both: true, tags: ['S', 'I'], src: 'They overlap most: paged KV pools shared by hash or radix tree, slots, chunk-64 GDN, the same weights [S]. They differ in language and in 4-bit activations. Similarity only: no code link was looked for [I]' },
      { from: 'strata', to: 'perence', type: 'similar', amount: 1, step: 5, via: [820, 60], tags: ['S', 'I'], src: 'Perence\'s lookup drafter has the same 3-gram and 6-gram shape as Strata\'s [S; similarity only: I]. Code lineage for Perence is pending analysis' },
      { from: 'x-mlx', to: 'omlx', type: 'runs-on', amount: 3, step: 3, tags: ['S'], src: 'MLX plus custom Metal kernels [S `pyproject.toml:45-47`]' },
      { from: 'x-mlx', to: 'mtplx', type: 'runs-on', amount: 3, step: 3, tags: ['S'], src: 'Python on MLX, replayed by its own Metal executor [S `native/engine/engine.h:1-10`]' },
      { from: 'omlx', to: 'mtplx', type: 'kernels', amount: 1, step: 3, tags: ['S'], src: 'MTPLX vendors oMLX\'s attention kernel [S MTPLX `NOTICE`]' },
      { from: 'mtplx', to: 'omlx', type: 'kernels', amount: 2, step: 3, tags: ['D'], src: 'oMLX credits MTPLX\'s verify kernels [D oMLX README:503-515]' },
      { from: 'omlx', to: 'sushi', type: 'kernels', amount: 2, step: 3, tags: ['S'], src: 'sushi ports kernels from oMLX [S sushi `NOTICE:150-273`]. The same GDN kernel (12-token pipelined blocks) appears in both [S]' },
      { from: 'mtplx', to: 'sushi', type: 'kernels', amount: 2, step: 3, tags: ['S'], src: 'sushi ports kernels from MTPLX [S sushi `NOTICE:150-273`]' },
      { from: 'x-mlx-server', to: 'sushi', type: 'fork', amount: 3, step: 3, tags: ['S'], src: 'sushi is a detached fork of an MLX server [S sushi `NOTICE:150-273`]' },
      { from: 'tensorfold', to: 'sushi', type: 'kernels', amount: 1, step: 5, via: [930, 520], tags: ['S'], src: 'One tree policy ported [S sushi `NOTICE:36-39`]. Otherwise no shared pack format and almost no shared code' },
      { from: 'strata', to: 'qwen4fast', type: 'bench', amount: 1, step: 5, bend: 7, tags: ['D'], src: 'qwen4_fast benchmarks itself against Strata [D README]. No shared code was found by a search of Strata\'s source [S]' },
      { from: 'strata', to: 'qwen4fast', type: 'artifact', amount: 1, step: 5, both: true, bend: 30, tags: ['M', 'D'], src: 'They read the same GGUF files: both were measured on UD-IQ4_XS [M 9 Dec, Appendix A.1]; qwen4_fast repacks it without loss [D]' },
      { from: 'yasakani', to: 'x-yasakani-ports', type: 'started', amount: 3, step: 4, tags: ['D'], src: 'Ports of Yasakani, found by search only [D]. Not read' },
      { from: 'llamacpp', to: 'tqllm', type: 'kernels', amount: 2, step: 1, tags: ['S'], src: 'tqLLM copies llama.cpp\'s CUDA quantised matrix-multiply kernels (from llama.cpp commit `fb4b273`, tile loaders changed for its own expert layout), its Jinja chat-template engine, and its quantisation grids and tables [S tqLLM `NOTICE` and `third_party/ggml_mmq/NOTICE` at v3.1.0]. It reads GGUF files natively' },
      { from: 'strata', to: 'tqllm', type: 'idea', amount: 1, step: 5, via: [700, 90], tags: ['S'], src: 'tqLLM credits Strata for the idea of launching the quantised kernels directly per expert group from the prefill path; no code [S tqLLM `NOTICE`, `third_party/ggml_mmq/NOTICE`]. It also lists Strata among its comparison baselines [D `docs/CREDITS.md`]' },
      { from: 'splash', to: 'tqllm', type: 'idea', amount: 1, step: 5, via: [728, 432], tags: ['S'], src: 'tqLLM\'s Mac build reimplements Splash\'s staged prefill tile (weights dequantised once per threadgroup, one `matmul2d` per simdgroup per step) for its own 4-bit layout; credited as an idea, no code [S tqLLM `NOTICE` at v3.1.0]' },
      { from: 'omlx', to: 'splash', type: 'kernels', amount: 1, step: 3, bend: -10, tags: ['S'], src: 'The schedule of Splash\'s int8-activation prefill kernel is adapted from one oMLX kernel [S Splash `THIRD_PARTY_NOTICES` at 1.8.0]' },
      { from: 'llamacpp', to: 'splash', type: 'format', amount: 2, step: 3, via: [590, 478], tags: ['S'], src: 'Splash\'s quantisation tables are ggml\'s, and its GGUF decoding and the kernels built on it follow ggml\'s Metal dequantisation and matrix-multiply code [S Splash `THIRD_PARTY_NOTICES` at 1.8.0]' },
      { from: 'x-mometal', to: 'qwen4metal4', type: 'started', amount: 3, step: 3, via: [495, 646], tags: ['S', 'D'], src: 'qwen4-metal4\'s `LICENSE` carries mometal\'s copyright line and `metal4_engine/LICENSE` keeps mometal\'s MIT text [S at `76923b3`]; its notice lists the runtime, loader, radix KV cache, DFlash2 code and server as adapted from mometal, and its own additions as the Metal 4 kernels, the 3-bit expert path and the tree verify [D `THIRD_PARTY_NOTICES.md`]. Shared commit history was not checked' },
      { from: 'splash', to: 'qwen4metal4', type: 'artifact', amount: 1, step: 5, both: true, tags: ['D', 'M'], src: 'Both read the mlx-community 4-bit file and RadixArk\'s DFlash2 drafter: qwen4-metal4 by its README [D]; splash so in our first start [M 12 Dec]' },
      { from: 'omlx', to: 'qwen4metal4', type: 'bench', amount: 1, step: 5, via: [600, 600], tags: ['D'], src: 'qwen4-metal4 measured itself against oMLX 0.8.6rc1, MLX, llama.cpp and mometal on its makers\' M5 Max [D `COMPARISON.md`]; no code from oMLX, MLX or llama.cpp is in the engine [S file list]' }
    ],
    /* Things the section states that are not edges. */
    notes: [
      'qwen4_fast\'s suffix automaton is adapted from another project [S `csrc/metal/sam_lookup.hpp:4`]; the project is not named in the report, so it has no node.',
      'qwen4_fast, TensorFold, Magnitude and Aldrise are the engines with the least borrowed structure.',
      'vLLM, SGLang and uzu are drawn without edges because none is known, not because none exists: for vLLM only a recipe and two pull requests were read, for SGLang a cookbook page, for uzu file names.',
      'A patched recipe for 24 GB cards (`ChriZzn/Qwen4-35B-A3B-RTX3090`) is thirteen patches on a published vLLM image [D its README at `b76710d`]. It is listed under vLLM in the field table and has no node of its own.',
      'Splash also carries code following a looped-model adapter project for this model [S Splash `THIRD_PARTY_NOTICES`]; that project is not an engine and has no node.',
      'tqLLM\'s notice also credits ports of a trellis weight codec from two other projects, for weight formats this report does not cover [S tqLLM `NOTICE`].'
    ]
  };
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
