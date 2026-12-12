# Sequence diagrams: collection

Source: `tools/dbench/src/collector.rs`, `scope_collect.rs`, `lake_code.rs`, `ingest/`. All diagrams show scope mode
(`--scopes`). Reference: [collector](../components/collector.md).

## 1. One pass with the change feed

```mermaid
sequenceDiagram
  participant C as collector
  participant D as state folder
  participant N as node
  participant W as warehouse
  C->>D: free space at the store
  C->>D: read annotations
  C->>D: read points/node.json
  C->>N: GET /v1/changes after cursor
  N-->>C: changes, runs, next, more
  Note over C,N: repeat while more is true
  C->>N: GET /v1/runs/scopes for each named run
  N-->>C: files, streams, final
  C->>N: file chunks and event pages
  C->>D: append to the lake
  C->>D: write collection.json
  C->>N: GET /v1/runs/code
  N-->>C: bundle or 204
  C->>D: update code.git
  C->>N: retry owed code of runs not named
  C->>D: write point, if all named runs collected
  C->>W: ingest changed runs
  C->>W: update analytics.db
  Note over C: log the pass line, sleep 10 s
```

## 2. First look or refused point (full look)

```mermaid
sequenceDiagram
  participant C as collector
  participant N as node
  participant D as state folder
  C->>D: read point
  opt point exists
    C->>N: GET /v1/changes after cursor
    N-->>C: 409 E-CURSOR-REFUSED
    C->>D: remove point
  end
  C->>N: GET /v1/changes after head
  N-->>C: next cursor at now minus 2 s
  Note over C: keep this cursor in memory
  C->>N: GET /v1/runs
  N-->>C: run list
  loop each wanted run that is due
    C->>N: scopes, files, events, code
    C->>D: lake, collection.json, code.git
  end
  alt every visited run collected
    C->>D: write the head cursor as the point
  else a run failed
    Note over C,D: no point, full look again next pass
  end
```

## 3. Large file pull with resume

```mermaid
sequenceDiagram
  participant C as collector
  participant N as node
  participant L as lake
  C->>N: scope-file from 0
  N-->>C: chunk, size, mtime M, eof 0
  C->>L: write .name.partial
  C->>L: record partial in collection.json
  Note over C: pass cut short here
  C->>L: read collection.json
  C->>L: cut partial to the recorded bytes
  C->>N: scope-file from offset, mtime M
  alt file unchanged
    N-->>C: remaining chunks, eof 1
    C->>L: check length equals size
    C->>L: rename partial to final name
  else file rewritten
    N-->>C: 409 E-BLOB-CHANGED
    C->>L: delete partial
    C->>N: scope-file from 0
  end
```

## 4. Growing log and event stream

```mermaid
sequenceDiagram
  participant C as collector
  participant N as node
  participant L as lake
  Note over C,L: append file, for example server.log
  C->>L: local length n, hash of last 4096 bytes
  C->>N: scope-file from n with check
  alt prefix matches
    N-->>C: new bytes
    C->>L: append and sync
  else differs or shorter
    N-->>C: 409
    C->>L: empty the file, fetch from 0
  end
  Note over C,L: event stream, for example agent-events.jsonl
  C->>L: cursor from the note, or scan the file
  loop until an empty page, or caught up twice
    C->>N: GET /v1/runs/events after cursor
    N-->>C: events, next, final
    C->>L: append one event per line
  end
```

## 5. Code pull

```mermaid
sequenceDiagram
  participant C as collector
  participant N as node
  participant G as code.git
  C->>G: list refs of this run
  C->>N: GET /v1/runs/code with have list
  alt 200
    N-->>C: git bundle
    C->>G: write incoming bundle
    C->>G: verify, then atomic fetch
    C->>G: set story refs from metrics.json
    C->>G: clear pending mark
  else 204, or 404 with a message
    N-->>C: nothing, or no repository
    C->>G: set story refs, clear pending mark
  else old node or error
    N-->>C: empty 404, 500, or no answer
    C->>G: mark pending
  end
  Note over C,G: pending runs are retried on later passes
```

## 6. Ingest

```mermaid
sequenceDiagram
  participant C as collector
  participant L as lake
  participant A as annotations
  participant W as conversations.db
  participant Y as analytics.db
  C->>A: read decisions
  opt full ingest
    C->>W: delete reference and archived runs
  end
  C->>L: list records and full logs
  loop each candidate story
    C->>W: compare input digest
    opt changed
      C->>L: read logs and records
      C->>W: run, story, rows, events, collection
    end
  end
  C->>L: read server.log of changed runs
  C->>W: place requests
  C->>W: replace verdicts, apply decisions
  C->>Y: purge, then compute changed stories
```

## 7. Failure and retry

```mermaid
sequenceDiagram
  participant C as collector
  participant N as node
  participant D as state folder
  C->>N: changes after cursor P
  N-->>C: runs A and B
  C->>N: collect A
  N-->>C: done
  C->>N: collect B
  N--xC: connection lost
  C->>D: log problem for B
  Note over C,D: point stays at P
  Note over C: next pass, 10 s later
  C->>N: changes after cursor P
  N-->>C: runs A and B again
  C->>N: collect A, nothing new
  C->>N: collect B, resume
  N-->>C: done
  C->>D: point moves forward
```

Two cases do not retry cleanly: append files already pulled when a later file fails, and a failed partial ingest. See
[known limits](../components/collector.md#known-defects-and-limits-from-reading-the-code-not-reproduced-by-running-it).

## 8. A new node

```mermaid
sequenceDiagram
  participant O as operator
  participant F as nodes.toml
  participant C as collector
  participant N as new node
  participant D as state folder
  O->>N: install and start dbench serve
  O->>F: add the node with url and token
  O->>C: restart the collector
  C->>F: read once at start
  C->>D: no point for this node
  C->>N: GET /v1/changes after head
  Note over N: node id created on first use
  N-->>C: head cursor
  C->>N: GET /v1/runs, then each run
  C->>D: collected/node, code.git
  C->>D: write points/node.json
  C->>N: later passes use the feed only
```
