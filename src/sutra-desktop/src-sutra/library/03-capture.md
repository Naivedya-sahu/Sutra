# Quick capture

Read this when you are not sure what a quick-add shortcut will type into your vault, or when a captured line looks wrong.

## Opening quick capture

Quick capture is one input box with three modes: Task, Expense, Track. Switch modes with the buttons above the box.

| Action | Shortcut / place |
|---|---|
| Quick add task | `Ctrl+Shift+A` |
| Add expense | `Ctrl+Shift+E` |
| Track… (sleep, chores, workout, med, reading) | `Ctrl+Alt+T` |
| New quick note | round **+** button at the lower right, or command **New quick note** |
| Inbox: everything captured and not yet sorted | round tray button on top of the same stack |
| Speak instead of typing | the microphone inside the box, or `Ctrl+Alt+D` |

Enter submits. Escape closes without writing anything. A cancelled or empty quick note is deleted, not saved as a blank file.

## Task syntax

Type plain text, then add tokens in any order. Each token is removed from the visible text and written as its own field.

| Token | Meaning | Field written |
|---|---|---|
| `#area` | File the task under that area's note (falls back to Inbox) | `#area` tag |
| `@today`, `@tomorrow` | Due date | `📅 YYYY-MM-DD` |
| `@mon` … `@sun` | Due the next occurrence of that weekday | `📅 YYYY-MM-DD` |
| `@YYYY-MM-DD` | Due an exact date | `📅 YYYY-MM-DD` |
| `@HH:MM` | Time of day | `⏰ HH:MM` |
| `!` at the end | Urgent | `[sort:: urgent]` |
| `every day` / `every week` / `every month` / `every year` / `every weekday` / `every N days\|weeks\|months\|years` / `every <weekday>day` (optionally `on the Nth`) | Repeat rule, only when typed | `🔁 <rule>` |

Quick capture only ever sets the deadline emoji (`📅`). It does not set a schedule (`⏳`); schedule a task from the calendar instead (page 04).

A task added through quick capture always joins the bottom of the Priority list (gets the next `[rank:: N]`) and is stamped with `➕` today's date.

## What each input writes

Example input strings and the Markdown line Sutra appends (a fresh `[rank:: N]` and `➕` date are added each time; shown here as a stand-in).

| You type | Line written |
|---|---|
| `Buy filter caps` | `- [ ] Buy filter caps [rank:: N] ➕ 2026-12-24` (goes to Inbox: no `#area`) |
| `Call bank #errand @fri @11:00 ! every week` | `- [ ] Call bank #errand ⏰ 11:00 [rank:: N] 🔁 every week 📅 2026-12-26 ➕ 2026-12-24` (goes into the errand area's note) |
| `Review datasheet @today` | `- [ ] Review datasheet [rank:: N] 📅 2026-12-24 ➕ 2026-12-24` |
| `Submit report #work @2026-12-31` | `- [ ] Submit report #work [rank:: N] 📅 2026-12-31 ➕ 2026-12-24` |

The field order in the written line always follows: text, tags, `⏰` time, `[sort::]`, `[rank::]`, repeat, `📅` due, `⏳` schedule, `🛫` start, `➕` created, `✅` done. This order matches the community Tasks plugin's own emoji fields, so Tasks can still read Sutra's lines, and Sutra's own parser only reads a trailing run of its own fields — do not put other text after them.

Editing a task afterward (set date, set time, edit text, change tags) touches only the one field you changed. A `🛫` start date or a legacy priority mark (`🔺`/`⏫`/`🔼`/`🔽`/`⏬`) already on the line, from the Tasks plugin or typed by hand, is left exactly as it was.

Anything inside `[[links]]` or code marks is text. A date, tag or mark in there is never read as a field and never changed.

## Quick note

New quick note creates an untitled file in the Inbox notes folder (`Untitled <timestamp>.md`) and opens it in the centre editor. If you close it without typing anything, Sutra deletes the empty file; nothing is left behind. Attaching a file from this note places the link at the note's cursor; if no note is open, it goes into a fresh quick note.

## Track

Track lines are written under a `## Track` heading in today's daily note only. They are never copied to the Activity log — they are private, not evidence.

| Kind | Syntax | Line written |
|---|---|---|
| `sleep` | `sleep <hours> [quality 1-5]` | `- sleep [h:: 7.5] [q:: 4] 14:32` |
| `workout` | `workout <label> <minutes>` | `- workout calisthenics [min:: 30] 14:32` |
| `read` | `read <title> <minutes>` | `- read Paper [min:: 25] 14:32` |
| `study` | `study <title> <minutes>` | `- study Signals [min:: 50] 14:32` |
| `med` | `med <name>` (no minutes) | `- med vitamin-d 14:32` |
| `cook`, `clean`, `laundry`, `organize` | `<kind> <label> <minutes>` | `- clean kitchen [min:: 20] 14:32` |

Sleep hours must be 0–24; quality, if given, is a whole number 1–5. Other kinds need whole minutes from 1 to 1440. Typing a kind not in this list, or putting `[` or `]` in the text, refuses with an error instead of writing a bad line.

If a tracked kind looks like it matches an existing habit by name (for example `workout` and a habit called "Workout"), Sutra offers once to link that kind so it also ticks the habit for the day. Declining is remembered; it will not ask again for that kind.

## Expense

Expense lines go under `## Track` in today's daily note, and separately mirror into the day's Activity log.

| You type | Line written |
|---|---|
| `250 food lunch` | `- ₹250 Food #lunch 14:32` |
| `1500 bills` (payment: card) | `- ₹1500 Bills [pay:: card] 14:32` |

The amount must have at most two decimals and be greater than zero. The first word after the amount is matched against the configured categories (default: Food, Transport, Lab/Study, Bills, Shopping, Health, Fun, Other), case-insensitive; anything left becomes a one-word note tag, or free text if it has spaces. You cannot type a `[pay::...]` field or a trailing time yourself — those are written only by Sutra.
