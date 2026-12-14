/* data/coverage.js
   The coverage matrix is computed, not typed: for each engine and topic it collects the cells of
   the tables named here (rows whose first cell names the engine) and reads their tags and statuses.
   `cols` limits a table to some columns (by index); omit it to take every column after the first.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {};
  IEC.data.coverage = {
    topics: [
      { id: 'architecture', label: 'Architecture', from: [{ table: 'architecture' }, { table: 'field', cols: [1, 3] }], href: '#3-1-architecture' },
      { id: 'build', label: 'Language, build', from: [{ table: 'language' }, { table: 'field', cols: [2, 7] }], href: '#3-2-language-and-build' },
      { id: 'prefill', label: 'Prefill', from: [{ table: 'prefill' }], href: '#prefill-reading-the-prompt' },
      { id: 'speculation', label: 'Decode, drafting', from: [{ table: 'decode' }, { table: 'field', cols: [5] }], href: '#decode-and-speculation' },
      { id: 'kv', label: 'KV, prefix reuse', from: [{ table: 'kv-bytes', cols: [1, 2, 3] }, { table: 'kv-where', cols: [1, 2, 3] }, { table: 'field', cols: [6] }], href: '#conversation-memory-kv-attention-and-prefix-reuse' },
      { id: 'experts', label: 'Experts, PLE', from: [{ table: 'moe' }], href: '#mixture-of-experts-handling-and-the-ple-table' },
      { id: 'concurrency', label: 'Concurrency model', from: [{ table: 'field', cols: [4] }, { table: 'concurrency', cols: [7] }], href: '#3-5-concurrency' },
      { id: 'thinking', label: 'Thinking control', from: [{ table: 'thinking', cols: [1, 2, 3] }], href: '#thinking-control' },
      { id: 'goals', label: 'Goals', from: [{ table: 'goals' }], href: '#3-4-driving-goals' },
      { id: 'speed', label: 'Speed, measured', measured: ['m-3090', 'm-4090', 'm-5090', 'm-spark', 'm-m5', 'm-3090-drafters', 'm-m5-same-cell', 'm-m5-long-window', 'm-m5-callers'], href: '#appendix-a' },
      { id: 'quality', label: 'Quality, measured', quality: true, href: '#quality' }
    ]
  };
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
