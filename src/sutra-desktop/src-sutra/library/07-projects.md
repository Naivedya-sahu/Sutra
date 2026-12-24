# Projects

Read this page when a project note's fields, milestones, phases or Engineering log do not do what you expect.

## Project note fields

A project is one Markdown note under `30 Work/Projects` (frontmatter-driven, same shape as a Goal note):

| Field | Meaning |
|---|---|
| `title` | Shown instead of the file name, if present |
| `symbol`, `cover` | Icon / cover image for the project tile |
| `contract` | The acceptance contract text shown when signing off a milestone |
| `deadline` | Used to sort project tiles (nearest deadline first, undated last) |
| `status` | `archived` or `done` marks the project archived; anything else is active |
| `parent` | Makes this project a sub-project (see below) |
| `code_folder` | Links a real folder on disk for Devspace (page 11); notes inside it are read as the project's sheets, not as more projects |

Milestones are plain checklist lines inside the note; the Engineering log, Artifact fingerprints and other sections are plain Markdown headings Sutra reads and appends to — open the file in any editor and it still makes sense.

## Sub-projects

`parent:` accepts a wikilink (`[[Note]]`, `[[path/Note|alias]]`), a bare note name, or a path, and is read as plain text either way — no parent is created from an empty value. Sutra refuses to set a parent that would create a circular relation (a project cannot be its own ancestor), and an ambiguous project name (two projects with the same title) is not silently resolved to the wrong one. Archiving a project does not delete its children or its history; restoring it brings the same note back.

## Milestones and phases

A milestone is a task-style checklist line inside the project note, optionally prefixed with `[phase:: <name>]`. Phases group milestones; **Phases** (the project's phase board) shows each phase with its done/total count and marks the first phase (in note order) that still has open rows as **current** — later phases stay visible but are not "current" until the earlier ones close. Milestones with no phase land under **Unassigned**.

Assigning or clearing a phase, or setting/clearing a milestone's own deadline, is only allowed when the exact line is unambiguous (not touched by something else since the project was indexed, and not using Markdown that defeats the phase/date syntax — a stray fence, comment or duplicate line all refuse with "Check the phase prefix" or "Ambiguous date. Edit in source."). Overdue and invalid-date milestones are counted but never auto-moved.

## Engineering log

Every meaningful engineering record is one line appended under `## Engineering log`, in the form `- **<Kind>** · <timestamp> · <details>`:

| Kind | Recorded from |
|---|---|
| Next action | One concrete next step |
| Blocked | Dependency, owner, review date (never writes to the calendar) |
| Resolved | How the last blocker was resolved |
| Decision | Choice, reason/trade-off, optional source link |
| Evidence | Artifact, revision/run ID, outcome (Not tested / Fail / Pass), observation |
| Reflection | Expected, observed, what changes next |
| Signed off | Written only by a milestone sign-off (below) |
| Run | A Devspace Save & run / Live result in this project's linked folder, written automatically (page 11) |

Continuity (page 02) reads the latest "Next action" (or the first open milestone, if none) and a "Blocked"/"Resolved" pair to show each project's current state at a glance. The log is Project-note-only text — nothing in it is ever executed, run or copied elsewhere. An automatic **Run** row counts up in place while you leave it alone. If you edit it or add a note under it, it stays and the next run starts a new row. After a restart of Obsidian the next run also starts a new row.

## Evidence and artifact fingerprints

**Check file** reads a chosen file's bytes in the browser (never through a vault or filesystem path) and records its SHA-256, size and exact file-kind as a `- **Fingerprint**` line — supported kinds are KiCad (`.kicad_pcb`/`.kicad_sch`), LTspice (`.asc`/`.raw`/`.net`), firmware (`.bin`/`.hex`/`.elf`), measurement (`.csv`/`.tsv`/`.log`) and CAD (`.step`/`.stp`). Recording again on an unchanged file is flagged "Match" rather than duplicated. A matching hash proves identical bytes — not a passing test.

The project's Engineering log dialog also has a **Compare CSV** button, shown only when **Show experiments** is turned on in Settings → Devspace. It is unfinished; use sample data.

## Sign-off

Signing off a milestone (**Sign off**) requires a Pass outcome; a Fail is recorded as Evidence but can never sign anything off — Sutra throws "Pass evidence required" rather than let a failing run close a milestone. A successful sign-off checks the milestone's checkbox, stamps it `✅ <date>`, appends a `Signed off` sub-line with the reviewer and revision ID, and records the exact artifact fingerprint(s) approved. Signing off re-checks that fingerprint against the file on disk every time it is displayed afterward — any byte difference shows `stale`, a missing file shows `missing`; a sign-off can never silently stay valid once the tested bytes have moved on. History is never deleted: a superseded sign-off stays in the log alongside the newer one.

## Dependency graph

**Dependencies** reads every project's milestone lines written as `- [ ] <title> [id:: x] [after:: y, z] [days:: n]` and shows: **Ready** (no unfinished prerequisite), **Blocked** (which ids are still open), **Cycles** (a dependency loop, excluded from the estimate), **Unknown or hidden** (an `after::` id that does not exist or belongs to a private/archived note), **Across projects** (a dependency that crosses project files), and the longest remaining chain with its estimated days — missing day estimates count as zero, and this is explicitly not a delivery forecast.
