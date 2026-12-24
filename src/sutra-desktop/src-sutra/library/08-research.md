# Research

Read this page when reading a PDF, saving a citation or annotating a paper did something you did not expect.

## Reading PDFs

Work → Research opens PDFs as native Obsidian PDF tabs. Opening and reading a PDF — changing page or zoom, switching sections and back — creates no note by itself. A note (the paper's notes file) is only created the first time you actively write something: capture a claim, or open the notebook icon.

Each PDF is identified by its exact file path. Two PDFs with the same filename in different folders are tracked as separate papers with separate notes, editions and reading positions — Sutra never merges them by name.

## Paper notes

The first time you save a claim or open the notebook for a PDF, Sutra creates a paper note next to your other research notes, with this skeleton:

```
---
sutra_id: <uuid>
title: "<pdf filename>"
authors: []
year:
doi:
edition:
work_id:
citekey:
project:
domain:
question:
---
# <pdf filename>

Source: <link to the PDF>

## Summary

## Inference

## Limitations

## Cited claims and pages
```

The link between a PDF and its note is recorded once in Sutra's settings (`paperBindings`) and checked both ways: by exact file path, and by a `sutra_id` the note must still carry in its frontmatter. If either side changes unexpectedly — the note loses its id, or is open in another editor — Sutra refuses rather than risk writing to the wrong file. Renaming the PDF or the note updates the recorded binding automatically; the link label, heading and page survive a rename.

## Citations

**Capture claim** on an open PDF takes the current page, any text you have selected in the PDF viewer, and a short form (Claim, Supporting passage, Your interpretation, Limitations). Saving appends a block to the paper's notes under `## Cited claims and pages`:

```
### <claim>
[[<pdf>#page=<n>|<pdf>, p. <n>]] · revision <sha256>

> <passage, quoted>

Interpretation: <your interpretation>

Limitations: <your limitations>
```

The PDF's exact content hash (`revision`) is recorded with the citation and re-checked before saving — if the PDF changed underneath you since you opened the claim form, saving refuses with "PDF changed. Recheck the passage before saving." instead of citing a passage that may no longer exist at that page.

**Export BibTeX** builds a `@misc{...}` entry per paper from its note's frontmatter (title, authors, year, doi, edition as `note`, a configured `citekey`, falling back to the filename with non-alphanumerics stripped). Missing fields are simply omitted, never guessed. Duplicate citekeys across the papers you are exporting refuse the whole export rather than silently dropping one. Export writes a timestamped `.bib` file under `30 Work/Research`.

## Annotations

**Comment directly on PDF** writes a small sticky-note annotation onto the actual PDF page (not into the paper's Markdown notes). Desktop only. Before writing, Sutra:

- re-reads the file and checks it is a plain, unencrypted, unsigned, non-form PDF under 64 MiB, with exactly one hard link, that is not read-only;
- checks the PDF's content hash still matches what you opened ("The paper changed. Reopen it before annotating.");
- refuses if another tab has the same PDF open (close other views first).

The original bytes are copied once into a hidden `.sutra-revisions` folder beside the PDF before the first edit, and every change is logged by hash. **Recover previous PDF revision** restores the most recent backup for the exact revision you are currently looking at; restoring when there is no recorded previous revision for that exact hash refuses cleanly rather than guessing which backup to use. A protected, form-bearing or already-encrypted PDF fails annotation with a clear message — Sutra never tries to force it.

## Literature review

**Literature review** places one or two papers' notes side by side (Summary, Inference, Limitations, Cited claims — cited claims sort first), and can export a combined BibTeX preview for both. It only reads existing notes; nothing is written until you choose Export BibTeX.
