# Markdown recovery

Read this page before turning recovery on, when a restore point is missing, or when Sutra refuses to save something because of a "changed" error.

## What it covers

Markdown recovery (command **Markdown recovery**, or Settings) is optional and off by default. When on, it keeps up to **20 previous versions per note path** in a hidden `.sutra-recovery` folder inside the vault, in plain text, every time Sutra itself changes a note's text or frontmatter properties through its own editing functions (tasks, milestones, Engineering log entries, journal edits, and so on).

## What it does not cover

- Creating a new note, or trashing/deleting one — recovery only captures edits to a note that already existed.
- PDF edits (page 08 has its own separate `.sutra-revisions` backup mechanism, per PDF, independent of this setting).
- Plugin settings (`data.json`) — alarms, paths, paper bindings, etc. are never versioned here.
- Images, or any binary file.
- Edits made in a native editor outside Sutra, or by another program — only writes that went through Sutra's own change path are recorded.

Because the backups are plain text inside the vault, turning recovery on means private note text is duplicated on disk; if the vault is synced anywhere, that sync may copy `.sutra-recovery` along with everything else. Turning recovery off stops recording new copies — it does not erase ones already saved; delete `.sutra-recovery` yourself if you want them gone.

## Restoring a version

**Find restore points** on a chosen note path lists saved checkpoints by time, plus a count of any that failed to read back cleanly ("unreadable" — corrupt, not silently skipped). Restoring asks you to confirm, requires recovery to currently be enabled, and refuses if the note has been edited again since the restore point was listed ("Restore points changed" / stale), rather than overwriting a newer edit with an older one.

## Conflicts

Whether or not recovery is on, every Sutra edit to a note first checks that the file has not moved or been replaced, and — if recovery is on — that nothing else wrote to the note between reading it and saving. Any mismatch refuses the whole edit with a message to the effect of "Source changed. Reopen before editing." rather than silently overwriting or merging the two versions. This is deliberate: Sutra will lose your pending edit screen before it will risk corrupting the note.

If a note changes again in the moment between Sutra confirming the recovery checkpoint and actually committing the edit, Sutra still completes the save (your edit is not lost) but warns "Note saved but recovery history is incomplete. Do not repeat the edit." — treat that note's recovery history as having a gap until its next clean edit.

## Text that could not be saved

- **The note changed somewhere else while you typed.** Sutra keeps the other version and saves yours as a new note in `90 System/Recovered drafts`, named with the time and the original title. That folder is outside the task folders, so checkboxes in the draft are not counted twice.
- **The save itself failed** (disk full, file locked). Sutra keeps the text on this device. The next time the pane opens, a message offers to save it as a new note. Select the message to do so.

Each unsaved text is kept separately and goes away only when that same text is in a note.

## Disabling the plugin

Disabling Sutra (Settings → Community plugins) does not touch your notes, links or attachments — they are plain Markdown and stay exactly as they are; nothing in the vault depends on Sutra running to stay readable. Re-enabling should not create duplicate tasks or a second UI; if it does, that is a bug, not expected behaviour.

## Going back to an older build

Sutra ships as a plugin folder you replace wholesale (`main.js`, `styles.css`, `manifest.json` inside `.obsidian/plugins/sutra/`). Restoring an older build is a plain file replacement — it is not a data rollback: your vault notes, `data.json` settings and `.sutra-recovery` checkpoints are untouched by swapping the plugin files themselves. If you need to go back to notes as they were at an older point, use Markdown recovery (above) or your own backup of the vault, not an older plugin build.
