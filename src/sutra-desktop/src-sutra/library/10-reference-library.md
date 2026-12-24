# Reference library

Read this page when Shelves, Atlas, a filter, or the offline tool shelf is not finding what you expect.

## What is listed

Academics → Reference Library lists every Markdown note under `70 Knowledge/` or your Resources folder, plus a read-only offline wiki index if one is configured. A note marked `private: true` or `visibility: private` is left out.

One exception: on a note with `type: repository`, `visibility: private` describes the repository, not your note, so the note is listed. To hide such a note, use `private: true`.

Nothing is downloaded. The list is built from the properties of the notes on this device.

## Properties it reads

| Shown as | Read from | If missing |
|---|---|---|
| Title | `title` | File name |
| Domain | `domain`, then `domains` (one or several) | Unclassified |
| Category | `category` | Unclassified |
| Type | `type` | Unclassified |
| Source | `source`, then `site` | Local references |
| Link | `url`, then `source_url` | No **Open source** button |
| Description | `description` | Not shown |
| Date | The note's own date properties, then `pushed_at` (last push), then `checked` | Unknown |

## Shelves and Atlas

- **Shelves** group references by category. A shelf with more than 20 entries starts closed; open it to see its entries.
- **Atlas** is one list, newest first. Open a row for its date and what that date means, its description, a button to open the source, the notes it links to and from, and any **Possible match**: another note with the same link or identifier.

Typing in the search box or choosing a filter shows the Atlas list.

## Search and filters

Search looks in the title, path, description, domain, category, type, source, link, DOI, topics and tags. Every word must appear, in any order.

The Domain, Category, Type and Source filters list the values found in your notes. A reference with several domains appears under each of them. Filters and search work together.

## Tool shelf

To read this guide and the tool references in one window, run **Offline library: guide and tool references**. The tool shelf below is where you add manuals of your own.

The offline tool shelf (command **Offline tool library**, or the "Tool docs" ribbon inside Devspace and Reference Library) is a fixed set of short, copyable syntax cards for LaTeX, TikZ, CircuitikZ, ManimCE, Python, C, C++, JavaScript, MATLAB, Verilog, KiCad CLI, LTspice/ngspice and basic electronics, plus one card per entry in a built-in reference list — all offline, no compiler or network call involved. **Copy syntax** copies just the code block to your clipboard.

## Offline books

Fifteen openly licensed manuals and textbooks can be added in one go: LaTeX, TikZ, CircuiTikZ, KiCad, ngspice, electric circuits (three volumes), VHDL, C, Python, JavaScript, Bash, Git and Markdown. They are not part of the plugin.

1. Run the script `tools/offline_books.py` from Sutra's repository. It downloads the books from their publishers into a new folder.
2. Copy the contents of that folder into your vault.

Each book then appears in two places: in the tool shelf under its tool, and in Reference Library under the category **Offline books**, with its author and licence. `Sutra Docs/LICENCES.md` lists all licences.

## Adding your own PDF or Markdown manual

**Add PDF or MD** copies a trusted local file into the vault, under `Sutra Docs/<Tool>/`, without overwriting anything:

- Accepted: non-empty `.md` or `.pdf` files up to 32 MiB, with a plain filename (no reserved Windows device names like `CON`/`PRN`/`AUX`/`NUL`).
- A PDF must start with the real `%PDF-` header; a Markdown file must decode as valid UTF-8. Anything else is rejected before it is written.
- If a file already exists at that destination, or another import to the same path is still in flight, the add refuses with "Already exists or importing" rather than silently overwriting or racing two writes.
- Once added, your file is searched by title (filename) for PDFs, or by filename and indexed text content for Markdown (large notes beyond a per-tool indexing budget are matched by filename only, flagged "Some notes by name only").

Selecting a result that is a local manual opens it in a new tab; if the file moved or was deleted since the list was built, Sutra tells you to reopen the library to refresh rather than opening nothing.
