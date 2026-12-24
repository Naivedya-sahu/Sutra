# Fix it

Read this page when something refused to save, a date did not change, or a run did not do what you expected. Find the message or symptom closest to yours.

## Tasks, dates and reminders

| Symptom or message | Cause | Action |
|---|---|---|
| "Ambiguous task. Edit in source." | The task line has more than one copy of the field you tried to edit, or the exact text could not be found uniquely in the file | Open the note and edit the line directly |
| "Source changed or ambiguous. Refresh before editing." / "...before scheduling." | The note changed (by you, sync, or another editor) since Sutra last indexed it, or the line is inside a code fence/comment/YAML block | Close and reopen the item, or edit in source |
| "Two due dates in one task. Keep one." (also: scheduled dates, start dates, times, repeats, priority marks) | The task you typed holds the same kind of mark twice | Your text is back in the box. Remove one and press Enter again |
| "Two completion dates on this line. Edit in source." | The task line holds two `✅` dates | Open the note and remove one |
| "… has no ticked row to clear" | The habit was ticked by a Track line | Change that Track line |
| "Close the open code block or frontmatter before editing." | The note you are writing into (a new task, a moved task, a log line) ends while a code block or frontmatter block is still open | Close the fence or the frontmatter block at the end of that note, then retry |
| A repeating task shows "Edit series in source" instead of Skip/Move | It has both a deadline and a schedule, or its file is also tracked by the community Tasks plugin | Edit the line by hand for that occurrence |
| Scheduling shows "Scheduled after deadline" | You scheduled work after the task's own deadline | Not an error — move the deadline or the schedule yourself if that is wrong |
| "Enter 0–10080 whole minutes." | Week planner capacity field got a non-integer, negative, or over-a-week value | Enter whole minutes, 0 to 10080 |
| "Choose today or later." | You tried to schedule or move a task to a past date | Pick today or a future date |
| "Unsupported repeat. Check the rule in source." | The `🔁` text does not match a rule Sutra's recurrence engine understands | Rewrite the repeat phrase, or edit in source |
| Reminder never pops | ⏰ reminders is off in Settings, Obsidian was closed at that minute, or the task has no `⏰` time | Turn reminders on in Settings; reminders only fire while Obsidian is open |

## Capture, notes and everything else

| Symptom or message | Cause | Action |
|---|---|---|
| "Amount must be greater than zero." / amount with too many decimals | Expense amount is zero, negative, or has more than two decimal places | Enter a positive amount with up to two decimals |
| "Start with one of: sleep, cook, ..." | A Track capture did not begin with a recognised kind | Use one of the listed kinds as the first word |
| "Microsoft Edge not found" / "Edge sign-in is already open." | YouTube Music sign-in needs Microsoft Edge installed, and only one sign-in window at a time | Install Edge, or close the existing sign-in window first |
| Tool shelf: "Already exists or importing." | A file with that name is already in `Sutra Docs/<Tool>/`, or an import to that path is still running | Rename the file you are adding |
| Markdown recovery: "Restore points changed." | The note was edited again after you opened the restore-points list | Reopen **Find restore points** and try again |
| A quick note vanished | It was empty when you closed it — empty quick notes are deleted automatically, by design | Type something before closing if you want to keep it |

## Voice

| Symptom or message | Cause | Action |
|---|---|---|
| "Click into a text field or note first, then dictate." | No field was in use | Click where the words should go, then press the key |
| "No microphone is connected." / "The microphone is not available: …" | Windows has no microphone, or does not let Obsidian use it | Windows Settings → Privacy & security → Microphone, allow desktop apps |
| "No speech heard. Check the microphone and its level." | The recording was silent | Pick the right microphone in Windows Sound settings, then try again |
| "The voice files are missing. …" | The `voice` folder is not beside the plugin | Copy it from the Sutra release |
| "… is not installed. Open Settings → Sutra → Voice." | The chosen voice needs a download | Press **Download** there, or choose another voice |
| "this voice reads English only. …" | A Pocket voice met Hindi text | Choose a Supertonic voice |

## Papers and PDFs

| Symptom or message | Cause | Action |
|---|---|---|
| "PDF changed. Reopen it before annotating." / "...before saving." | The PDF's bytes changed on disk since you opened it in Sutra | Reopen the PDF and redo the annotation or citation |
| "Unsupported PDF path, shared link or size above 64 MiB" / "Signed, protected, form or unsupported PDF" / "Read-only PDF" | Annotation only accepts a plain, unencrypted, non-form, writable PDF under 64 MiB on local disk | Use a local, unprotected copy; annotate that instead |
| "No recorded previous revision for this PDF" | You tried to restore a PDF revision that was never backed up (first edit, or `.sutra-revisions` was cleared) | There is nothing to restore to; keep going forward |
| "Close other views of this PDF before saving." | The same PDF is open in another tab, which could race the write | Close the other tab, then retry |
| "Linked paper note missing or identity changed." | The paper's note was deleted, or its `sutra_id` frontmatter was edited/removed | Recreate the link by opening the PDF again from Research |

## Devspace, projects and evidence

| Symptom or message | Cause | Action |
|---|---|---|
| Devspace: "Choose a project folder, not the whole vault or a folder containing it." / "...not your home folder or a drive." / "Hidden vault folders cannot be linked." | The chosen folder is the vault, an ancestor of it, your home folder, a drive root, or a dot-folder inside the vault | Pick the actual project folder, one level in |
| Devspace: "Folder not found on this computer" | The linked folder was moved, renamed or is on a machine/drive not currently available | Relink the project to the folder's current location |
| Save & run does nothing / target shows a missing tool | The required compiler/interpreter is not on PATH (or not in the project's own `.venv`) | `⋮ → Tools on this computer`; install the listed tool, or add it to PATH |
| `Program not found: <name>` | A project command names a program Sutra cannot find | Check the command, or that the tool is installed and on PATH |
| "One program and its arguments only. Put pipes or && inside a script." | A project/terminal command used `\|`, `&&`, `;`, `<`, `>` or `` ` `` directly | Put the pipeline in a script file and run that instead |
| "Allow this folder to run programs?" keeps asking | The folder's approval is stored per device (not synced); or you chose "Stop allowing this folder to run" | Approve again on this device; it is a one-time choice per machine, not per vault |
| "This file changed on disk." (Devspace save) | The file was edited outside Sutra while you had unsaved text open | Sutra will ask which version to keep — do not assume your in-editor text wins by default |
| "No module named '...'" after a Python run | A required package is not installed in the active environment | Copy the shown venv + install commands into a terminal, then Save & run again |
| KiCad/STL preview is blank | WebGL is unavailable in this Obsidian window, or the file is invalid/too large | Check WebGL availability; try a smaller or valid file |
| "Files over 1 MiB are not opened here." / "Not a UTF-8 text file." / "Not a text file." | Devspace's editor only opens small, valid UTF-8 text files | Open large or binary files in their native app instead |
| "Pass evidence required. Record unsuccessful runs under Evidence." | You tried to sign off a milestone with a Fail (or Not tested) outcome | Record the failing run as Evidence, fix the issue, then sign off with a Pass |
| A sign-off shows `stale` or `missing` | The signed-off artifact's bytes changed, or the file is gone | Re-check the file and re-sign if the new bytes are correct, or restore the original artifact |

## If nothing here matches

Search this library for one word of the message. If that does not help, open the note and edit it directly: everything Sutra stores for you is plain Markdown.
