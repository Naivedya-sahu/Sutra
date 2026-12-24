"""Make a vault with invented notes, dated around today, to try Sutra without touching your own.

  python example_vault.py <new folder> [--plugin <unpacked sutra folder>]     -> EXAMPLE_OK

Copies ../example-vault and moves every date by the same number of days. Needs Python 3.10 or newer."""
import argparse, datetime as dt, re, shutil, sys
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "example-vault"
DAY = re.compile(r"(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)")
WEEK = re.compile(r"(?<!\d)(20\d\d)-W(\d\d)(?!\d)")
LONG = re.compile(r"(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, (\d{1,2}) (\w+) (20\d\d)")
MONTH = re.compile(r"# (\w+) (20\d\d)$", re.M)


def shifted(text, days):
    move = dt.timedelta(days=days)
    text = DAY.sub(lambda m: (dt.date(*map(int, m.groups())) + move).isoformat(), text)
    text = WEEK.sub(lambda m: "{0}-W{1:02}".format(*(dt.date.fromisocalendar(int(m[1]), int(m[2]), 4) + move).isocalendar()), text)

    def long(m):
        d = dt.datetime.strptime(f"{m[1]} {m[2]} {m[3]}", "%d %B %Y") + move
        return f"{d:%A}, {d.day} {d:%B %Y}"
    return LONG.sub(long, text)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("out", type=Path)
    a.add_argument("--plugin", type=Path, help="folder with main.js and manifest.json")
    a.add_argument("--today", type=dt.date.fromisoformat, default=dt.date.today(), help=argparse.SUPPRESS)
    a = a.parse_args()
    if a.out.exists() and any(a.out.iterdir()):
        sys.exit(f"Choose a new or empty folder: {a.out}")
    if a.plugin and not (a.plugin / "manifest.json").is_file():
        sys.exit(f"No Sutra plugin in {a.plugin}")
    made = dt.date.fromisoformat((SOURCE / "made-on.txt").read_text().strip())
    days = (a.today - made).days
    for p in sorted(SOURCE.rglob("*")):
        name = p.relative_to(SOURCE).as_posix()
        if not p.is_file() or name == "made-on.txt":
            continue
        month = re.fullmatch(r"(.*/)(20\d\d)-(\d\d)\.md", name)  # a monthly note keeps to its own month
        if month:
            name = f"{month[1]}{a.today:%Y-%m}.md"
        else:
            name = shifted(name, days)
        to = a.out / name
        to.parent.mkdir(parents=True, exist_ok=True)
        if p.suffix in (".md", ".json", ".base"):
            text = shifted(p.read_text(encoding="utf-8"), days)
            to.write_text(MONTH.sub(f"# {a.today:%B %Y}", text) if month else text, encoding="utf-8", newline="\n")
        else:
            shutil.copyfile(p, to)
    if a.plugin:
        shutil.copytree(a.plugin, a.out / ".obsidian/plugins/sutra")
    print(f"EXAMPLE_OK {a.out.resolve()}")


if __name__ == "__main__":
    main()
