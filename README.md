# Sutra

A desktop workspace inside Obsidian for planning, study, research and engineering work. Your notes stay plain Markdown: every task, course, project and journal entry is a file you can read and edit without Sutra.

![Today](docs/today.png)

Version **1.0.2** · desktop only · needs Obsidian **1.9.0** or newer · tested on Obsidian 1.13.7, Windows 11. macOS and Linux are untested.

## What it does

| Area | You get |
|---|---|
| **Routine** | One next thing with its reason, today's tasks and habits, an inbox, a day and week plan with capacity warnings, a day review |
| **Journal** | Daily, weekly and monthly notes, a landing page of your own, problems worked through step by step |
| **Work** | Projects with phases, milestones, evidence and sign-off; PDF papers with page-linked notes and comments; Devspace, an editor and runner for code, LaTeX and SPICE |
| **Academics** | Courses, syllabus topics, closed-book attempts, reviews, marks, and a searchable Reference Library |
| **Everywhere** | Clock with focus timer, calendar, expenses, notifications, graph, music panel, dictation and read aloud |

- **Adapts with permission.** Everyone starts with the same layout. Sutra proposes one change at a time from how you use it. Nothing changes until you accept, and every change can be undone.
- **Works offline.** A searchable guide and syntax cards for about 60 tools are built in.
- **Voice on your computer.** English dictation and read aloud run on the device.

| | |
|---|---|
| ![Projects](docs/projects.png) | ![Course](docs/course.png) |
| ![Research](docs/research.png) | ![Reference Library](docs/reference.png) |

## Install

Sutra is not in Obsidian's community list. That list delivers three files per plugin, and Sutra has more.

1. Download one of these from the latest release:
   - `sutra-1.0.2.zip`: everything, with the voice files (about 190 MB unpacked).
   - `sutra-1.0.2-no-voice.zip`: the same without dictation and read aloud (about 3 MB).
2. Unpack it into `<your vault>/.obsidian/plugins/`. The `.obsidian` folder is hidden: show hidden files first. You should then have `.obsidian/plugins/sutra/manifest.json`.
3. Restart Obsidian. Settings → Community plugins → enable **Sutra**.
4. Run the command **Sutra: Open Sutra**.

`SHA256SUMS` in the release lists the hash of each download. To update, close Obsidian and copy the new files over the old ones; your settings are in `data.json`, which no download contains. To remove Sutra, uninstall it in Settings. Your notes stay.

### Try it on made-up notes first

```
python tools/example_vault.py "Sutra Example" --plugin <unpacked sutra folder>
```

This makes a separate vault with invented data dated around today. Open the new folder as a vault in Obsidian. Needs Python 3.10 or newer.

### Offline books (optional)

```
python tools/offline_books.py "Sutra books"
```

This downloads 15 openly licensed manuals and textbooks (58 MB) from their publishers: LaTeX, TikZ, KiCad, ngspice, circuits, C, Python, Git and others. Copy the contents of the new folder into your vault. They then appear in the tool shelf and the Reference Library. Each licence is listed in `Sutra Docs/LICENCES.md`; two books may not be used commercially.

## What it reads, writes and connects to

Sutra has no telemetry, no ads, no account of its own, and does not update itself.

**Your vault.** Sutra writes to the notes you act on, to the folders set in Settings → Vault paths, and to its own `data.json`. Meaningful changes are logged as plain text in `90 System/Activity/`. For the adaptive layout it keeps daily counts of what was opened for six weeks, and your answers to its proposals until you press **Forget what Sutra learned**: no titles and no text. You can switch that off in **Shape Sutra**.

**Network.** Only after you use the feature:

| Feature | Connects to | Account |
|---|---|---|
| Music panel | `music.youtube.com`, shown in a web view inside Obsidian | Optional Google account |
| Extra voices (Settings → Voice → Download) | `huggingface.co`; every file is checked against a fixed SHA-256 | None |
| **Open source** and DOI buttons | The address on the button, in your browser | None |

**YouTube Music sign-in (Windows).** Google blocks sign-in inside Obsidian. Sutra can open a separate Microsoft Edge window with a temporary profile. After you sign in there, it copies the `youtube.com` cookies, and no other Google cookies, into the web view of this vault, closes the window and deletes the temporary profile. If the profile cannot be deleted, Sutra tells you which folder to remove. Settings → Music shows which cookies are stored, without their values, and can remove them.

**Files outside the vault.** Only what you choose: a code folder linked to a project in Devspace, a KiCad report, a PDF or audio file you pick, your music folders, and the sound files a playlist names. Sound files on the network are opened only from a network folder you added yourself.

**Programs.** Devspace runs compilers and scripts that are already installed on your computer, in the folder you linked, with your user rights. **It is not a sandbox.** It asks before the first run in each folder. Do not allow folders you do not trust.

**Microphone.** Used only while the dictation bar is showing. Sound and text are not sent anywhere, and recordings are not kept. A voice you copy is stored in the plugin folder.

## Known limits

- After saving a comment on a PDF, Obsidian's console can show `Worker was destroyed`. The comment is saved.
- Dictation was tested with recorded speech, not yet with many microphones and accents.
- The engineering log's CSV comparison and the iPhone hand-over are unfinished. They stay hidden unless you switch on **Show experiments**.

## Build from source

Needs Node.js 22 or newer (made with 26).

```
cd src/sutra-desktop
npm --prefix src-sutra ci --ignore-scripts
node src-sutra/build.cjs
node --test *.test.cjs stabilize/mobile.test.cjs
```

The result is in `src-sutra/dist/`. Copy `main.js`, `manifest.json`, `styles.css`, `library.json` and `parts/` into the plugin folder, always together: `main.js` holds the hashes of the parts. The `voice/` folder comes from the release download. Tests that need a compiler you do not have are skipped.

The packer also refuses guide pages with certain personal names. That list is private, so in your copy this one check is off.

`build-guard.cjs` lists the reviewed helper files by hash. After changing one, the build stops until its hash is updated there.

## Licence

Sutra is released under the [MIT licence](LICENSE). Bundled libraries and voice models keep their own licences: see [THIRD-PARTY.md](THIRD-PARTY.md). One of them, the Supertonic voice model, limits what it may be used for.

Sutra is an independent plugin and is not made by Obsidian.
