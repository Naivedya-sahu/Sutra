# Start here

Read this page once, before anything else, or any time you forget where a given screen lives.

## The four roots

Sutra's left column always shows four roots (a fifth, Goals, exists but is off by default in Settings → Sections):

| Root | What it is |
|---|---|
| Routine | Today's habits and tasks, the Priority list, Inbox, Continuity (project blockers and next actions), day review |
| Journal | Daily, weekly and monthly notes, Problems, Reflect data-drops |
| Work | Projects, Research (PDFs and papers), Devspace (linked code folders) |
| Academics | Courses, topics, attempts, reviews, grades, Reference Library |

Switch roots from the left column, or with commands **Routine**, **Journal**, **Work**, **Academics** (and **Goals**, if you turned it on).

## The first five minutes

Command palette → **Sutra: Replay the workday guide** repeats this walkthrough at any time; it writes nothing to the vault.

1. Routine. Today combines habits and tasks. Continuity shows project blockers, next actions and recent reviews. Inbox keeps tasks, notes and proposals apart — accepting a proposal never runs it.
2. Work. Select Research to read a PDF; use the notebook icon to write a note, since reading alone creates no note. In Projects, the clipboard icon opens decisions, evidence and file fingerprints.
3. Academics. Type a course name and press Enter to create one. Use the calculator for marks: blank means unknown, zero is an earned zero. In Reference Library, switch Shelves to Atlas for dated notes and related editions.
4. Journal. Routine → Continuity → Review day appends to the daily note. Record one next step. The left ribbon can save a pane layout without storing any document text.
5. A rehearsal page lets you try signing off a sample milestone with a failing run and a passing run, with no vault changes, so you know what sign-off will ask for later.

## Where everything is stored

Sutra keeps two kinds of state:

- Plugin settings (`data.json`, inside `.obsidian/plugins/sutra/`): paths, timer and alarm state, music library, graph controls, paper bindings, dismissed notices. Only values that differ from the built-in defaults are written, so a later update to a default still reaches a setting you never touched.
- Your notes: ordinary Markdown files in folders you choose under Settings → Paths. The built-in defaults are:

| Thing | Default location |
|---|---|
| Pillars, Rules, Purpose, Goals | `10 Compass/` |
| Periodic routine (habits and chores) | `20 Rhythm/Habits.md` |
| Work (areas, projects, deadlines) | `30 Work/` |
| Calendar | `40 Calendar/` |
| Journal (daily, weekly, monthly, reflect) | `50 Journal/` |
| Problems, problem-solving method | `60 Mind/` |
| Academics (courses, resources) | `70 Knowledge/` |
| Templates, Ambience, Activity log | `90 System/` |
| Inbox (tasks) | `Inbox.md` |
| Inbox (notes) | `Inbox/` |

Every one of these is a plain Markdown file or folder you can open, read and edit outside Sutra. Nothing is in a database or a hidden binary format except `data.json` itself.

Every meaningful write (a task added, a milestone signed off, a block contract closed) appends one line to that day's Activity log at `90 System/Activity/<day>.md`, and copies into the ## Log of each linked Goal or Project note. Typed terminal commands inside Devspace are the one exception — see page 11.
