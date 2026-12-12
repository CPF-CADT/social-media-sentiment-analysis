#!/usr/bin/env python3
"""Fast keyboard tool for filling in review and agreement sheets.

Usage (from the repo folder):
    python3 review_tool.py annotation/review/review_1.csv          # fills final_label
    python3 review_tool.py annotation/agreement/annotator_A.csv    # fills label

Keys:  1 = Negative   2 = Neutral   3 = Positive
       b = back (change the previous answer)   s = skip for now   q = save and quit

- Starts at the first empty row, so you can stop and continue any time.
- Saves after EVERY answer. A one-time backup is kept as <file>.bak.
- Keeps every other column exactly as it is.
"""
import csv
import os
import shutil
import sys
import textwrap

LABELS = {"1": "Negative", "2": "Neutral", "3": "Positive"}


def getch():
    """Read one key without Enter when possible; fall back to input()."""
    if sys.stdin.isatty():
        try:
            import termios
            import tty
            fd = sys.stdin.fileno()
            old = termios.tcgetattr(fd)
            # Throw away anything typed or pasted before this question, so pasted text
            # (e.g. a command containing the digits 1-3) can never become labels.
            termios.tcflush(fd, termios.TCIFLUSH)
            try:
                tty.setraw(fd)
                ch = sys.stdin.read(1)
            finally:
                termios.tcsetattr(fd, termios.TCSADRAIN, old)
            if ch == "\x03":
                raise KeyboardInterrupt
            return ch.lower()
        except (ImportError, termios.error):
            pass
    line = sys.stdin.readline()
    if not line:
        return "q"
    return line.strip()[:1].lower()


def load(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        return reader.fieldnames, list(reader)


def save(path, fields, rows):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    os.replace(tmp, path)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    path = sys.argv[1]
    fields, rows = load(path)
    column = "final_label" if "final_label" in fields else "label" if "label" in fields else None
    if column is None or "comment" not in fields:
        sys.exit(f"{path} needs a 'comment' column and a 'final_label' or 'label' column. Found: {fields}")
    if not os.path.exists(path + ".bak"):
        shutil.copy2(path, path + ".bak")
    options = [c for c in fields if c.startswith("label_option")]

    history, skipped, force = [], set(), None
    width = min(shutil.get_terminal_size((100, 20)).columns, 110)
    while True:
        todo = [i for i, r in enumerate(rows) if not r[column].strip() and i not in skipped]
        blank_total = sum(1 for r in rows if not r[column].strip())
        if force is None and not todo:
            if blank_total:
                print(f"\nOnly skipped rows are left ({blank_total}). Run the tool again to do them.")
            else:
                print(f"\nDone: every row in {path} has a label.")
            break
        i = force if force is not None else todo[0]
        force = None
        row = rows[i]
        done = len(rows) - blank_total
        print("\n" + "=" * width)
        print(f"{os.path.basename(path)}   row {i + 1}/{len(rows)}   done {done}/{len(rows)} "
              f"({done / len(rows):.0%})   id {row.get('comment_id', row.get('label_id', ''))}")
        print("-" * width)
        for para in row["comment"].splitlines() or [""]:
            print(textwrap.fill(para, width) if para.strip() else "")
        print("-" * width)
        if options:
            print("   ".join(f"option {n + 1}: {row[c]}" for n, c in enumerate(options))
                  + "   (pick the CORRECT label; it can also be the third one)")
        print("[1] Negative  [2] Neutral  [3] Positive   [b] back  [s] skip  [q] quit  > ",
              end="", flush=True)
        key = getch()
        if key in LABELS:
            row[column] = LABELS[key]
            save(path, fields, rows)
            history.append(i)
            print(LABELS[key])
        elif key == "b" and history:
            force = history.pop()
            rows[force][column] = ""
            save(path, fields, rows)
            print("back: choose again for the previous comment")
        elif key == "s":
            skipped.add(i)
            print("skipped")
        elif key == "q":
            print("\nSaved. Run the same command to continue.")
            break
        else:
            if key == "b":
                print("nothing to go back to")
            else:
                print("use 1, 2, 3, b, s or q")
            force = i


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped. Everything answered so far is saved.")
