# Vault format

Reference page: every folder and note shape Sutra reads or writes, with a minimal example of each. Read this when you want to know exactly what a given file should look like, or when you are editing a note by hand.

## Folders (Settings → Paths; defaults shown)

| Path key | Default | Contents |
|---|---|---|
| `pillars` | `10 Compass/Pillars.md` | Frontmatter list `pillars` (name, color) |
| `rules` | `10 Compass/Rules.md` | One rule per line: `- <text>` |
| `purpose` | `10 Compass/Purpose.md` | Free text, opened from Journal |
| `goals` | `10 Compass/Goals` | One note per goal (Goals section, off by default) |
| `habits` | `20 Rhythm/Habits.md` | Frontmatter list `habits` |
| `work` | `30 Work` | Root of Work; tasks are read from notes inside it |
| `areas` | `30 Work/Areas` | One note per area |
| `projects` | `30 Work/Projects` | One note per project |
| `deadlines` | `30 Work/Deadlines` | One note per deadline |
| `calendar` | `40 Calendar` | One note per event |
| `daily` / `weekly` / `monthly` | `50 Journal/Daily` etc. | Journal notes |
| `reflect` | `50 Journal/Reflect` | Data drops, period reviews, semester snapshots |
| `problems` | `60 Mind/Problems` | Problem notes |
| `scripts` | `60 Mind/Scripts.md` | "I messed up" script, free text |
| `method` | `60 Mind/Problem Solving.md` | Free text |
| `newme` | `60 Mind/Me.md` | Journal landing page |
| `kb` | `70 Knowledge` | Root of Academics / KB graph |
| `knowledge` | `70 Knowledge/Course Lectures` | `<Course>/<Topic>.md` |
| `resources` | `70 Knowledge/Resources` | Reference notes |
| `activity` | `90 System/Activity` | One append-only note per day |
| `templates` | `90 System/Templates` | `Goal.md`, `Project.md`, `Problem.md` |
| `inbox` | `Inbox.md` | Tasks with no `#area` |
| `inboxNotes` | `Inbox` | Untitled quick notes |
| `home` | `Home.md` | Map note |

## Task line (any note under Work, or a journal/problem note)

```
- [ ] Route board #hardware ⏰ 18:00 [sort:: urgent] [rank:: 3] 🔁 every week 📅 2026-12-31 ⏳ 2026-12-28 🛫 2026-12-26 ➕ 2026-12-24
```

Field order is fixed: checkbox, text, `#tags`, `⏰` time, `[sort::]`, `[rank::]`, legacy priority emoji (only if no `[sort::]`), `🔁` repeat, `📅` deadline, `⏳` schedule, `🛫` start, `➕` created, `✅` done. `[sort::]` is one of `urgent`/`normal`/`planned`/`unknown`. This is the same field order the community Tasks plugin uses, so both can read the line. Sutra never writes `🛫` itself; it only keeps one already on the line, from the Tasks plugin or typed by hand.

## Milestone line (inside a project/goal note)

```
- [ ] [phase:: Delivery] Final board sign-off 📅 2026-12-31
```

`[phase:: <name>]` must come immediately after `- [ ] `; a milestone with no phase prefix is Unassigned.

## Engineering log entry (`## Engineering log` in a project note)

```
## Engineering log
- **Next action** · 2026-12-24 14:02:11 · Route the analog front end
- **Signed off** · 2026-12-24 14:10:00 · Final board sign-off · Contract: ... · Outcome: Pass · ...
```

## Artifact fingerprint (`## Artifact fingerprints` in a project note)

```
## Artifact fingerprints
- **Fingerprint** · flex.kicad_pcb · 2026-12-24 14:00:00 · KiCad · 48213 · <sha256>
```

## Track line (`## Track` in a daily note only)

```
## Track
- sleep [h:: 7.5] [q:: 4] 07:10
- workout calisthenics [min:: 30] 18:30
- ₹250 Food #lunch 13:05
```

## Day review line (`## Day review` in a daily note)

```
## Day review
- **Review** · 21:40 · Finished the filter draft → Start the enclosure tomorrow
```

## Project / goal note (frontmatter)

```
---
title: Beacon
symbol: radio
cover:
contract: Transmits a valid frame over 10 m with under 1% packet loss.
deadline: 2026-12-31
status:
parent:
code_folder: Projects/Beacon
---
```

## Course topic note

```
---
course: "Analog Lab"
tags:
  - study/topic
---
## Introduction

## Subtopics

## Practice

## Tasks / Research / Inference
```

## Assessment note (one per note, inside a course's Sessions folder)

```
---
sutra_kind: assessment
kind: Exam
title: Midterm
due: 2026-12-20
maximum: 100
score: 82
weight: 30
id: <uuid>
---

## Feedback
```

## Paper note (created next to a linked PDF)

```
---
sutra_id: <uuid>
title: "filter-notes"
authors: []
year:
doi:
edition:
work_id:
citekey:
project:
domain:
question:
---
# filter-notes

Source: [[filter-notes.pdf]]

## Summary

## Inference

## Limitations

## Cited claims and pages

### Passband ripple drives the order
[[filter-notes.pdf#page=4|filter-notes.pdf, p. 4]] · revision <sha256>

> measured passband ripple of 0.2 dB

Interpretation: Matches the 4th-order target.

Limitations: Single sample, room temperature only.
```

## Reflect data-drop note

```
---
type: reflect
created: 2026-12-24 20:10
---
# Data drop · Thu 24 Dec, 20:10

## Data drop

## How is it affecting me

## Specific moments · events · people

## Thought record
- Situation:
- Automatic thought:
- Evidence for:
- Evidence against:
- Balanced thought:

## Next action
```

## Problem note

```
# Short-circuit on 5V rail

- **Hypothesis** unknown
- **Status** open
```

Any `- **Label** value` line anywhere in the note is read as a question/answer pair; the note's title comes from its first `# ` heading.

## Deadline / calendar note (frontmatter)

```
---
title: Submit report
due: 2026-12-31
done:
---
```

```
---
title: Weekly sync
date: 2026-12-28
start: "09:00"
end: "09:30"
repeat: mon
---
```

## Habits / periodic routine (one file, frontmatter list)

```
---
habits:
  - name: Workout
    cadence: daily
    area: chore
    track: workout
  - name: Study block
    cadence: weekly
    days: [Mon, Thu]
---
```

Every example above is plain Markdown or YAML frontmatter — open any of these files in a plain text editor and they remain fully readable; Sutra adds nothing that depends on a binary index to interpret.
