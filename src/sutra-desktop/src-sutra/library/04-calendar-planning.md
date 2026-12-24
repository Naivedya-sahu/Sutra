# Calendar and planning

Read this page when a date on a task looks wrong, when scheduling did something unexpected, or when a week plan does not add up.

## Schedule versus deadline

A task can carry a deadline (`📅`, written by quick capture or by typing it in source) and, separately, a schedule (`⏳`, written only from the week planner's **Set schedule** button). They are independent:

- Setting a schedule leaves the deadline untouched.
- Scheduling a task after its own deadline is allowed, but is flagged as "Scheduled after deadline" in the planner — nothing is moved automatically.
- Sutra refuses to set a schedule on a task whose line is ambiguous: a repeating task, a line that already has more than one `📅`/`⏳` marker, a line that does not exactly match the version just indexed, or a line it cannot find uniquely in the file. In every refusal case the advice is the same: edit in source.

A single calendar day (month grid, day list) can therefore show a task under both its scheduled and its deadline date if they differ; the planner's rows are keyed by file + line, so the same occurrence is never counted twice.

## Week planning

Routine → Continuity → **Plan week** opens a dialog covering today through the coming Sunday.

1. Enter available minutes through Sunday (0–10080) to see a balance; this is remembered for today only (**Remember for today**), not saved permanently.
2. Each task with a schedule or deadline inside the window is counted once, by file and line, using `[minutes:: N]` in its line as its estimate; a line with zero or more than one `[minutes::]` field is treated as unknown duration.
3. Rows are grouped: **Check timing** (an actual clock overlap with another task or a calendar event, or a task scheduled after its own deadline), **This week**, **Past schedule or deadline** (overdue). A task appears in only the first group it matches.
4. A missing time estimate occupies only its start minute for conflict checking — it is never assumed to be a work block.
5. A repeating task shows its next indexed occurrence with **Skip once** (advances to the next occurrence, leaves a `- Skipped · date → date` note line) or **Move once** (moves just that occurrence to a chosen date, written as `- Moved · date → date`). Either exception can be restored with **Restore last exception**, once, as long as nothing else changed underneath it. A repeating task that has both a deadline and a schedule, or whose source is also tracked by the community Tasks plugin, instead says "Edit series in source" — Sutra will not touch it.
6. Invalid dates or invalid/overlapping times in the source are called out by count rather than silently dropped.

## Reminders and alarms

Settings → General has two independent toggles:

| Setting | Effect |
|---|---|
| ⏰ reminders | Pops an in-app Notice at the exact `⏰ HH:MM` minute on today's tasks, only while Obsidian is open. Each task fires once per day (tracked in memory, not written to the vault). |
| System notification too | Also sends an OS-level notification for the same reminder. |

Alarms (set from the clock, page 05) repeat daily from the day they are created forward and show on the month calendar as a separate ⏰ marker distinct from timed tasks and timed calendar events. The exact mix of what counts as a "reminder" on a given day — timed tasks, timed events, alarms — is still being settled in the code; treat the reminder dot count on crowded days as approximate.

## Calendar

- Month view shows one dot per kind present on a day (event, deadline, task, reminder) in compact mode, or up to five items plus a "+N more" in the expanded centre month.
- A day showing daily-note progress draws a "dailies" ring/fraction only for days that have, or could have, a daily note — not for every day.
- Click any day to open its day list (events, deadlines, open tasks, reminders in time order, and completed-task count).
- Events and deadlines live in separate folders (`40 Calendar` and `30 Work/Deadlines` by default) and are read independently of tasks; a deadline note's own `due`/`done` frontmatter is what the calendar reads, not a task line.
