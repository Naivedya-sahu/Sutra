# Clock and music

Read this page when a timer, alarm or the music panel is not doing what you expect.

## Pomodoro and work contract

The clock's pomodoro is treated as activity evidence, not a game score: completed and interrupted runs are both logged.

- **Start** (`Ctrl+Shift+P`, or the clock's play button): if "Work block contract" is on in Settings and this is a fresh start (not a resume from pause), a **Work block contract** form opens first — Object, Source, Destination, First physical action, Proof, Hard stop, Excluded. Every field is optional; **Skip** starts the timer without recording one, **Esc** cancels the start entirely.
- **Pause** records the run so far (`pomodoro.pause`, minutes run) and keeps the remaining time.
- **Resume** continues without asking for a new contract.
- **Reset/Stop** before completion logs `pomodoro.stop` with minutes run out of the planned duration, and — if a contract was on — opens a **Stop state** form (State, Evidence, Blocker, Next physical action, Resume condition). Whatever you enter here becomes the "last stop" shown as a hint the next time you start a block.
- **Completion** (timer reaches zero) shows a Notice, logs `pomodoro.complete` with full minutes, optionally tagged `[for:: <project/goal>]` if the pomodoro was started with a plan in context, then also opens a Stop state form.

A logged interruption and a logged completion both end in a Stop state entry; only the wording of the Notice differs. Pomodoro presets are configurable (default 25 / 50 / 60 minutes); the running duration is `focusMin` minutes.

## Stopwatch

Independent of the pomodoro. Start/stop accumulates elapsed time (`acc` + live delta); Lap records up to the last 5 lap times; Reset zeroes everything including laps. The stopwatch is not logged anywhere — it leaves no record in the vault.

## Countdown

A separate timer (default 5 minutes) you can set to any whole number of minutes. Toggling start/stop preserves remaining time. When it reaches zero it rings (a three-beep tone plus a Notice, and an OS notification if "System notification too" is on) and resets to its configured duration — it does not log anything to the vault.

## Alarms

Alarms are plugin settings (`alarms: [{ at, label, on, rep, days, date }]`), not vault files — they exist only while Obsidian is open and are checked once per minute. Repeat kinds: daily, weekdays, weekends, specific days, or once (a once-alarm turns itself off after ringing). Alarms appear on the month calendar as a distinct marker (page 04) and contribute to the clock's "next alarm" readout.

## Music panel

Open with the ♪ ribbon icon, the status-bar item, or command **Music: Open music panel**. The panel has two engines:

- **Local** — plays files from the folders listed in Settings → Music → Local folders (default `90 System/Ambience`); supports shuffle and repeat-all.
- **YouTube Music** — an embedded player inside Obsidian (Electron). Hidden by default; toggle with **Music: Show / hide the YouTube Music player**, or paste a YouTube Music link and use **Music: Play YouTube Music link from clipboard**.

| Command | Does |
|---|---|
| Play / pause | `Ctrl+Shift+Space` |
| Next / previous track | `Ctrl+Shift+→` / `Ctrl+Shift+←` |
| Play a saved playlist… | Picks from playlists recorded in `Playlists.md` |
| Sign in to YouTube Music via Edge (one time) | Opens a separate Microsoft Edge window to log in; cookies are copied into Obsidian's own browsing partition once sign-in succeeds, then the Edge window closes itself |
| Sign out of YouTube Music | Removes the YouTube/Google cookies from Obsidian's partition only; does not sign you out everywhere |
| Restrict login to YouTube only | Drops the account-wide `.google.com` cookies (Gmail, Drive) while keeping the YouTube Music sign-in |
| Login check (what is stored) | Lists cookie domains and which ones are sign-in cookies, without showing their values |
| Save diagnostics report | Writes a new `Music diagnostics` note, with date and time in its name, beside your playlists note. Only when you ask, and it never replaces a note |

Sign-in needs Microsoft Edge installed; if Sutra cannot find it, sign-in refuses with a Notice rather than failing silently. All of this plays inside Obsidian's own browsing session for this vault — it is separate from any browser profile you use normally.
