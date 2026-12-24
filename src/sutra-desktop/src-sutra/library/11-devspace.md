# Devspace

Read this page before linking a real code folder, or when Save & run, Live, a sheet or the terminal does something unexpected. Devspace is Work → Projects → the code icon beside a project's title, or Work → Devspace directly.

## Linking a code folder

Choose **New space…** or connect an existing folder. Sutra refuses to link:

- a folder that does not exist, or is not actually a directory, on this computer;
- the vault itself, or any folder containing the vault;
- your home folder, or an entire drive;
- a hidden folder inside the vault (a path segment starting with `.`).

A folder path saved in a project's frontmatter is only ever read as vault-relative when it arrives from a synced note (an absolute path, or one starting with a drive letter or slash, is rejected outright) — a path recorded on one machine cannot silently resolve to a different real folder on another.

## Approval

The first time you run anything in a linked folder, Sutra asks **"Allow this folder to run programs?"**. Once you allow it, it is a trusted folder. This choice is stored on this computer only (Obsidian's local storage, not `data.json`, so it is not synced to another device) and applies per linked folder. **⋮ → Stop allowing this folder to run** revokes it; running there again will ask again. Approving a folder you trust means programs in it run with your own user permissions — Devspace does not sandbox or sanitize what they do.

If a program is installed but Sutra does not find it, add its folder under Settings → Sutra → Devspace → **Extra tool folders**.

## Run

**Save & run** (`Ctrl+Enter`/`⌘Enter`) saves the open file, then launches the right tool for it (see the table below). A project command (`⋮ → Project command`, e.g. `make test`) overrides what a single file would normally run. The target shown beside the button, and `⋮ → Tools on this computer`, tell you what Sutra found and what is missing — a path being present is not proof of a working licence, compiler, package or SDK. Output streams into the result panel live, capped at 400 KB (older output is dropped, not the run). **Stop** kills the whole process tree, not just the top process. Starting a long run, switching projects, and switching back leaves it running and its output in place.

| File kind | What runs |
|---|---|
| Python | The script, or `pytest` if it is a recognised test file; prefers the project's own `.venv`/`venv` |
| C / C++ | Single translation unit, compiled and run, on this computer — not a firmware flash |
| JavaScript / Bash | Node.js or Bash; not a persistent shell |
| Java | JDK 11+, source mode |
| Rust | Single-file `rustc`, 2021 edition (needs a linker) |
| Lean | Lean 4, checks one file; a `sorry` is reported as a placeholder proof, not a pass |
| MATLAB | Licensed MATLAB with `-batch`; not Octave or `.mlx` |
| LaTeX / TikZ / CircuitikZ | `pdflatex` or Tectonic; follows `% !TEX root =` or the file with `\documentclass` |
| SPICE (`.cir`/`.net`) | `ngspice` batch mode |
| ManimCE | A Python file that imports `manim` and defines a `Scene` class |

A missing package import in a Python run is detected from the error and offered as copy-pasteable setup commands (venv + `pip install`/`uv pip install`) — Sutra never installs anything itself.

## Live

Live (opt-in per project, the **Live** toggle) waits about one second after you stop typing, then saves and runs — only for Python, C, C++ or JavaScript files or sheet cells, and only files with no project command and no `.sh` extension, in an already-approved folder. It pauses for every other target (SPICE, Bash, TeX, Manim, Java, Lean, Rust, MATLAB, project commands). Live is code execution on save, not a sandbox.

## Sheets

A sheet is a Markdown note inside the linked folder, read and run inside Devspace rather than as a plain project note. Python cells in one sheet share a single running process, in cell order; C, C++, JavaScript, Bash and SPICE cells each run separately. Standalone language support (the table above) does not automatically mean a cell of that language runs inside a sheet — check what actually executed in the result. `Ctrl/Cmd+click` on a `[[link]]` inside a sheet's prose opens that note.

Each sheet run works in a new folder of its own under `.sutra-build/sheet`. Sutra never deletes these run folders. Remove old ones yourself when they take space.

## Terminal

`Ctrl+\`` toggles the terminal; drag its edge to resize, or dock it on the right instead of the bottom. It accepts one program and its arguments per line — not a persistent shell, and not interactive input (no prompts waiting for a keypress mid-program). Arrow-up recalls the previous command. Typed terminal commands are never added to the project's Engineering log (page 07) — only Sutra's own Save & run / Live results are.

## Library

`Ctrl+I`/`⌘I`, or the **Insert** button, opens Examples (complete runnable files), Templates (starters, including a Blank file), Snippets (insertable code fragments; `Ctrl+Z`/`⌘Z` undoes one insertion), Mine (your own saved snippets and file templates), and Reference (offline cards, no code execution). Browsing Examples creates nothing by itself — only **Create file** does. Full behaviour and the exact snippet/example counts are in `Devspace library.md`, inside this plugin's source folder.

## What Devspace is not

- Not a sandbox: an approved folder's programs run with your real user permissions, and Live runs code automatically on save.
- Not a firmware flasher, PCB tool, CAD app or slicer: `.kicad_pcb`/`.kicad_sch` open KiCad, `.step`/`.stp`/`.stl` open your CAD app, `.3mf` your slicer — Devspace only opens them, it does not run or edit them.
- Not Maven/Gradle/Cargo/CMake project builds, not a shared/interactive MATLAB session, not LTspice as a second SPICE engine, not an automatic Lake setup for Lean.
- A path being found by `⋮ → Tools on this computer` is not a licence check, and a zero exit code is not treated as a passed test by itself (Sutra parses `pytest` counts, a `sorry` in Lean output, and a failed `.meas` in SPICE output specifically, rather than trusting the exit code alone).
