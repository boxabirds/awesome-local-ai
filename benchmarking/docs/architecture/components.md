# Component diagram: who calls whom, and where data rests

Source: commit `0c8a7c95c`. Arrows point from the program that starts the exchange. Cylinders are data at rest.

## The whole suite

```mermaid
flowchart LR
  subgraph console[Operator console]
    cli[dbench command]
    browser[Web browser]
  end
  subgraph node[Node]
    serve[dbench serve :7717]
    harness[harness]
    work[(work folder: agent's git repository)]
    run[(run folder: records and logs)]
  end
  subgraph host[Collector host]
    collect[dbench collect :7761]
    bench[benchmarker :7760]
    gallery[gallery :7800]
    monitor[monitor timer]
    code[(code.git)]
    db[(warehouse)]
    review[(recordings, verdicts, decisions)]
  end
  subgraph storage[Network storage]
    lake[(lake)]
    backup[(backups)]
  end

  cli --> serve
  browser --> bench
  browser --> gallery
  serve --> harness
  harness --> work
  harness --> run
  collect -->|changes, files, bundles| serve
  collect --> lake
  collect --> code
  collect --> db
  bench -->|dbench status and control| serve
  bench --> lake
  bench -->|conversations| collect
  gallery --> lake
  gallery --> code
  gallery --> review
  monitor --> bench
  monitor --> serve
  monitor --> lake
  storage -.->|nightly pull, outside this repository| host
```

## The data's path

```mermaid
flowchart LR
  A[agent writes code] --> W[(work folder repository)]
  A --> L[(raw event log)]
  W --> S[scoring on the node]
  S --> R[(run records)]
  L --> C{collector}
  R --> C
  W -->|bundle| C
  C --> K[(lake)]
  C --> G[(code.git)]
  K --> I[ingest]
  I --> DB[(conversations.db, analytics.db)]
  K --> B[benchmarker rows]
  DB --> B
  G --> V[gallery build and recording]
  V --> P[person's verdict]
```

## Control: who can change what

```mermaid
flowchart LR
  op[Operator] -->|submit, hold, move, cancel, skip| node[node job queue]
  op -->|Queue, Stop, Remove, Restart buttons| bench[benchmarker] --> node
  op -->|add or remove a machine| bench --> list[(nodes.toml)]
  op -->|mark a run invalid or archived| bl[bench-lake annotate] --> dec[(decision log)]
  op -->|verdict| gal[gallery] --> csv[(verdict file)]
  runner[node runner] -->|automatic restart| node
```

**The benchmarker has no login.** Anyone who can reach its port can use every button
([benchmarker, security limits](../components/benchmarker.md#15-security-limits)).
