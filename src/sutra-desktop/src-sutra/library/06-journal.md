# Journal

Read this page when you need a daily/weekly/monthly note that Sutra cannot find, or when a Problem or Reflect entry looks wrong.

## Journal tabs

Journal has five tabs: Me (your landing page, named after its note: purpose first, then read-everyday sections in note order), Daily, Data drop (Reflect), Mind, Problems. Switch with the segmented control, or jump straight to Journal with the **Journal** command, or keys `1`-`5` for the four main roots (Journal itself has no number shortcut of its own inside that scheme — see page 13).

## Daily, weekly and monthly notes

File name formats are moment.js patterns (Settings → Journal), with built-in defaults:

| Cadence | Format | Example |
|---|---|---|
| Daily | `YYYY-MM-DD` | `2026-12-24.md` |
| Weekly | `GGGG-[W]WW` | `2026-W52.md` |
| Monthly | `YYYY-MM` | `2026-12.md` |

Each lives under its own folder (`50 Journal/Daily`, `/Weekly`, `/Monthly` by default). Opening "Today", "Week" or "Month" from the Daily tab creates the note if it is missing — weekly/monthly notes are created with `## Habits` and `## Review` headings; a daily note uses whatever daily template is configured (blank by default). If two notes exist for the same day (for example after you changed the format), the one at the exact current-format path wins; the other is not deleted, just not treated as "today's" note.

A day's identity for habit/log purposes always matches its file name read back through the format — a daily note falls back to its filename if the name cannot be parsed, but weekly/monthly cannot, so keep those file names in the configured format.

## Problems

Journal → Problems is a list of Problem notes (default folder `60 Mind/Problems`). Create one by typing a title and Enter, or with the **New problem** command. Each problem note's title comes from its first `# ` heading (falling back to the file name); any line of the form `- **Label** value` throughout the note is read as a question/answer pair and shown in the problem detail view — this is how the note stays a normal, readable Markdown file instead of needing a special block format. A problem's `status` frontmatter (e.g. `solved`) marks it done in the Problems list.

## Reflect (Data drop)

**New quick note**'s sibling for feelings/events rather than tasks: command **Journal: new data drop**, or the **+ Data drop** button in the Reflect tab. Creates a timestamped note under `50 Journal/Reflect` with this skeleton:

```
# Data drop · <day, date, time>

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

The cursor lands under "## Data drop" so you can start typing immediately. Nothing else is written automatically — a thought-record row you leave blank stays blank; Sutra does not require you to fill every field.

## Mind

The Mind tab opens your problem-solving method note and the "I messed up" script note (default `60 Mind/Problem Solving.md` and `60 Mind/Scripts.md`) — plain reference pages you write yourself; Sutra only ensures they exist and opens them.

## Review period and monthly recap

Routine → Continuity (page 02) has **Review period** (Week/Month/Quarter/Year coverage against visible daily notes, saved as a new Reflect note if you write something) and **Monthly review** (a read-only count of covered days, reviewed days and focus minutes for a chosen past month, optionally saved as a Markdown snapshot). Both only count days whose note is visible — a note marked `private` or with `visibility: private` in frontmatter is excluded from the coverage count, not just hidden from view.
