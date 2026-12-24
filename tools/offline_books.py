"""Fetch the offline books: openly licensed manuals and textbooks for Sutra's tool shelf and Reference Library.

  python offline_books.py <new folder>          download, check, write the add-on folder  -> BOOKS_OK
  python offline_books.py <folder> --check      check an existing add-on folder           -> BOOKS_OK

Copy the contents of the folder into your vault. Nothing in a vault is touched by this script.
Needs Python 3.10 or newer, nothing else. Each book comes from its own publisher; offline_books.json holds
the address, the licence and the SHA-256 of the edition that was checked. A publisher may replace a file: the script
then keeps the new edition, says so, and records its hash in SHA256SUMS."""
import datetime as dt, hashlib, io, json, sys, tarfile, urllib.request, zipfile
from pathlib import Path

LIST = Path(__file__).with_name("offline_books.json")
CARDS = "70 Knowledge/Offline books"
sha = lambda b: hashlib.sha256(b).hexdigest()


def fetch(book):
    # some publishers refuse Python's default name
    with urllib.request.urlopen(urllib.request.Request(book["url"], headers={"User-Agent": "sutra-offline-books/1.0"}), timeout=120) as r:
        data = r.read()
    if "member" in book:
        box = zipfile.ZipFile(io.BytesIO(data)) if book["url"].endswith(".zip") else tarfile.open(fileobj=io.BytesIO(data))
        names = box.namelist() if isinstance(box, zipfile.ZipFile) else box.getnames()
        name, = [n for n in names if n.split("/")[-1] == book["member"]]
        data = box.read(name) if isinstance(box, zipfile.ZipFile) else box.extractfile(name).read()
    good = data.startswith(b"%PDF-") if book["file"].endswith(".pdf") else b"\0" not in data and data.decode("utf-8")
    if not good or len(data) < 50_000:
        raise ValueError("the address did not return the book")
    return data


def place(book):
    return f"Sutra Docs/{book['tool']}/{book['file']}"


def card(book, size):
    title = book["file"].rsplit(".", 1)[0]
    rows = {"title": title, "type": "link", "category": "Offline books", "domains": book["domains"], "description": book["about"],
            "source_url": book["terms"], "site": book["by"], "licence": book["licence"], "checked": dt.date.today().isoformat()}
    head = "\n".join(f"{k}: {json.dumps(v, ensure_ascii=False)}" for k, v in rows.items())
    return f"---\n{head}\n---\n{book['about']}\n\nOpen: [[{place(book)}|{title}]] · {size / 1e6:.1f} MB\n\nBy {book['by']}. Licence: {book['licence']} ([terms]({book['terms']})). Unchanged copy.\n"


def check(out, books):
    """the folder holds exactly what SHA256SUMS says, and every book has its licence line"""
    sums = dict(reversed(x.split("  ", 1)) for x in (out / "SHA256SUMS").read_text(encoding="utf-8").splitlines())
    have = {p.relative_to(out).as_posix(): sha(p.read_bytes()) for p in out.rglob("*") if p.is_file() and p.name != "SHA256SUMS"}
    text = (out / "Sutra Docs/LICENCES.md").read_text(encoding="utf-8")
    bad = sorted(n for n in have.keys() | sums.keys() if have.get(n) != sums.get(n))
    bad += [b["file"] for b in books if place(b) not in have or b["file"] not in text or b["licence"] not in text]
    if bad:
        sys.exit(f"BOOKS_BAD {bad}")
    print(f"BOOKS_OK {len(books)} books, {sum(p.stat().st_size for p in out.rglob('*') if p.is_file()) / 1e6:.0f} MB")


def main(argv):
    books = json.loads(LIST.read_text(encoding="utf-8"))
    out = Path(argv[0])
    if "--check" in argv:
        return check(out, books)
    if out.exists() and any(out.iterdir()):
        sys.exit(f"Choose a new or empty folder: {out}")
    files, failed = {}, []
    for b in books:
        try:
            data = fetch(b)
        except Exception as e:  # one publisher being offline must not lose the others
            failed.append(b["file"]); print("FAILED ", b["file"], e); continue
        print("NEWER  " if b.get("sha256") not in (None, sha(data)) else "OK     ", b["file"], f"{len(data) / 1e6:.1f} MB", flush=True)
        files[place(b)] = data
        files[f"{CARDS}/{b['file'].rsplit('.', 1)[0]}.md"] = card(b, len(data)).encode()
    if failed:
        sys.exit(f"Nothing was written. Try again later: {failed}")
    rows = "\n".join(f"| {b['file']} | {b['by']} | {b['licence']} | [terms]({b['terms']}) |" for b in books)
    files["Sutra Docs/LICENCES.md"] = f"# Licences of the offline books\n\nEvery file is an unchanged copy from its publisher. NC in a licence means: not for commercial use.\n\n| File | By | Licence | |\n|---|---|---|---|\n{rows}\n".encode()
    for name, data in files.items():
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        (out / name).write_bytes(data)
    (out / "SHA256SUMS").write_text("".join(f"{sha(d)}  {n}\n" for n, d in files.items()), encoding="utf-8", newline="\n")
    check(out, books)


if __name__ == "__main__":
    if not sys.argv[1:] or sys.argv[1].startswith("-"):
        sys.exit(__doc__)
    main(sys.argv[1:])
