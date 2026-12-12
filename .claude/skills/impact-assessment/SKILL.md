---
name: impact-assessment
description: Find every place in a code base that a planned change touches, by repeated text-search passes until a pass finds nothing new. Use before a migration, a removal of a dependency (git, a path layout, a service), or any change whose risk is the place nobody remembered.
---

# Impact assessment by repeated audit passes

Method used for story 19 of the operational-data-separation epic (`ops/refactor/`, passes 01 to 15, 15 to 16 Oct 2026). It
finds the code a change reaches. It does not prove the search could find everything; see "Limits".

## 1. Write the definition first, as a rule a function either meets or does not

Put the owner's rule in one paragraph before searching. Ours: a function is **in** only if it (G) runs git on operational data,
or (T) itself chooses a location that exists only because git tracks it. A function that only *receives* a path is **out**: the
caller that chose the location is the member. Also write what is out of scope (data the old system never tracked, test code,
git inside the agent's own workspace). A vague definition makes every pass argue about scope instead of finding places.

## 2. Seed it with what is already known

A `seed` file lists the places found by hand, each with a reason. Pass 01 must account for every seed row (a row with an outcome).
A seed row that no search finds means a search is wrong, not that the place is absent.

## 3. Write the queries in four categories

Text searches (`git grep`), run by a tool, not by hand, over every scope folder:

- the **command** itself (every spelling: the command line, the library call, the argument list, the wrapper function names);
- the **data** it reads (file names, record names, folder layouts);
- the **location** helpers (roots, `__file__`, working directory, directory walkers);
- the **host and URL** forms, and the tests that build repositories.

Each query has an id, a category, a pattern and the paths it covers. Keep the same queries across passes; later passes **add**
queries in a second form (a different spelling of the same thing), never drop one.

## 4. Run a pass; classify every hit

A pass file holds the queries and a hit table: hit id, file, function, which queries found it, how it accesses (reader or
writer), via what (path, git, URL), the use case it belongs to, an **outcome** (member or excluded) and a **reason** for each.
A function is the unit, not the line; a file head of constants is `<module>`. An excluded hit gets a reason, always.
Classification is judgment work: an agent per chunk of hits is fine, a person or a second agent checks a sample.

The tool must be able to say: running this pass's queries again gives exactly these hits (reproducible), and which hits are new
compared with all earlier passes.

## 5. Repeat until a pass finds no hit an earlier pass lacks

Stop when a pass adds nothing new *and* it was written to try (new spellings, new query forms), not repeated unchanged. End the
file with a one-line verdict. Open findings (things the search cannot settle, such as a file that exists in only one place) go
in a findings table and stay open until the owner closes them.

## 6. Freeze the result and check it mechanically

The committed set of members equals the final pass's members, after the recorded exclusions. A check fails if code added later
(including the new code you wrote for the change) matches a query: re-run a pass, then re-decide.

## Limits (state them in the report)

- Fixed point of the searches, not completeness. A path assembled at run time or read from a setting matches no pattern.
- Counts hits by text, so renamed or generated code is missed.
- The independent safeguard is a check on the real outcome (here: the lake holds the same bytes git did, and a node run without
  git works), not the audit.

## 7. Group the result by what the replacement must do

The audit lists *where*. Before planning the work, also group the members by the **operation** each performs (for example
"list runs", "read one file of a run", "resolve a run's identity", "commit and push a record"), and decide for each operation
one replacement. Sites per operation, not sites per file, is the size of the job. Do this as its own step: the pass tables
group by file and access, which is not the same thing.

## Report

Say: number of passes, number of hits, number of members, what was added in the last passes, the verdict line, the open
findings, and the limits above.
