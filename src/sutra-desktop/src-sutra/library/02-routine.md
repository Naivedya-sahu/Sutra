# Routine

Read this page when Today, Priority, Inbox or Continuity are not showing what you expect.

## Today

Routine → Today has three parts:

1. **The top.** The date, a week thread (one bead per day, filled by how much of that day's routine was done; select a bead to open that day), and one **next thing** with the reason it was chosen. **Done** ticks it, **Focus** starts the timer on it, **Not now** shows the next one without changing or logging anything.
2. **Tasks** due or overdue today, by Priority rank, then time, then due date. Finished ones move under **Done**.
3. **Routine**: habits and chores, daily ones first, then what is still open this week and this month. The small beads show the last seven days.

The next thing is not repeated in the lists below it. The line under the date opens the tracker; **Expenses** and **Updates** open there and close again. What Today shows can be changed: see page 17.

Add a task from the foot of the task list with the same syntax as quick capture (`+ task   #area @fri @18:00 !`); typing no date leaves it undated. The sliders button beside **Routine** opens the habits and chores to edit.

## Habits and chores

Habits and chores both live in one frontmatter list (`habits:` in `20 Rhythm/Habits.md` by default) with a `cadence` (daily/weekly/monthly) and an `area`. An item whose area is in `choreAreas` (default `chore`, `home`) is shown as a chore instead of a habit; everything else in that list is a habit. Habit cadence keys never collide across daily/weekly/monthly because each cadence's log key uses a different prefix (plain date for daily, `w:`/`m:` + formatted period name for weekly/monthly).

A Track line (page 03) whose kind looks like it names an existing habit (for example `workout` → a habit called "Workout") offers once to link that Track kind to the habit, so logging it also ticks the habit for the day. Declining is remembered per kind.

Ticking or unticking a habit changes only that habit's own row. After the edit, Sutra refreshes `habits` and `habits_total` in today's note properties (frontmatter), so Bases and Dataview can read today's count without opening the habits list; a failed refresh shows a notice but never hides the row you just saved. If you use `habits` or `habits_total` in a daily note for something of your own, such as a list or text, Sutra leaves both alone. A plain number or an empty value under these names is taken as Sutra's own counter and is overwritten.

A habit that a Track line has ticked has no row of its own to clear. Change the Track line instead.

## Priority list

The Priority list is the ordered subset of open tasks that carry a `[rank:: N]` field; smaller N sorts higher, in rank order inside each urgency group. Press `p` on a selected task to add it to Priority (assigns the next free rank, at the bottom) or remove it. `Alt+↑` / `Alt+↓` reorder a task inside Priority. Every task created anywhere through Sutra (quick capture, Today's add box) automatically joins the bottom of Priority.

Open the Priority list directly with `Ctrl+Shift+D`, or command **Open Sutra, focus Priority list**.

## Inbox

Inbox has three lanes, switchable from one selector: **Tasks** (tasks with no `#area`, filed in `Inbox.md`), **Notes** (untitled quick notes created via the **+** button, filed under the Inbox notes folder), and **Proposals** (notes a lane classifier recognizes as proposals rather than tasks or notes). Opening and accepting a proposal never executes it — it only records a decision (Accepted / Deferred / Declined, or back to Pending) keyed to that exact file content; if the file changes after you opened it, Sutra refuses to record the decision until you reopen it.

## Continuity

Routine → Continuity is the "where was I" screen. It shows, in order:

1. **Review day** button — appends a dated line to today's daily note recording what changed and where to resume; it does not move or create any task.
2. **Plan week**, **Review period**, **Monthly review** — the weekly/period planner and the monthly recap (counts of covered days, reviews and focus minutes; a month review can be saved as a Markdown snapshot under Reflect).
3. **Pick up where you left off** — the last three days that had a Day review, each showing its latest review line, linking to that daily note.
4. **Projects** — every non-archived project that has at least one Engineering log entry, showing its current blocker (if the latest relevant entry is `Blocked`) or its recorded next action, falling back to the first open milestone.
5. **Today** — the same open tasks as the Today list.

## Day review

"Review day" is a short two-field form (What changed? / Where to resume) that appends one line under a `## Day review` heading in today's daily note: `- **Review** · HH:MM · <what changed> → <where to resume>`. It refuses if the day has rolled over since you opened the form (you'd be writing into the wrong date). Multiline text in either field is flattened to one line.
