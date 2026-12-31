import hashlib
import re

HUNK_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def hash_code_line(raw_line):
    text = raw_line[1:] if raw_line[:1] in ("+", "-", " ") else raw_line
    return hashlib.sha1(text.strip().encode("utf-8", "replace")).hexdigest()


def parse_unified_patch(patch_text):
    hunks = []
    hunk = None
    old_no = new_no = old_left = new_left = 0
    for raw in (patch_text or "").split("\n"):
        raw = raw.rstrip("\r")
        match = HUNK_RE.match(raw)
        if match:
            old_no, new_no = int(match[1]), int(match[3])
            old_left = int(match[2] if match[2] is not None else 1)
            new_left = int(match[4] if match[4] is not None else 1)
            hunk = {"header": raw, "old_start": old_no, "new_start": new_no, "lines": []}
            hunks.append(hunk)
            continue
        if hunk is None or raw.startswith("\\") or (old_left <= 0 and new_left <= 0):
            continue
        prefix = raw[:1] or " "
        line = {"old_line": None, "new_line": None, "content": raw[1:],
                "line_hash": hash_code_line(raw)}
        if prefix == "+":
            line.update(kind="add", side="RIGHT", new_line=new_no)
            new_no, new_left = new_no + 1, new_left - 1
        elif prefix == "-":
            line.update(kind="del", side="LEFT", old_line=old_no)
            old_no, old_left = old_no + 1, old_left - 1
        else:
            line.update(kind="context", side="RIGHT", old_line=old_no, new_line=new_no)
            old_no, old_left = old_no + 1, old_left - 1
            new_no, new_left = new_no + 1, new_left - 1
        hunk["lines"].append(line)
    return hunks


def reconcile_threads_on_commit(existing_threads, parsed_files):
    """parsed_files is the FULL current PR diff: [{file_path, hunks}]."""
    index = {}
    for f in parsed_files:
        for hunk in f["hunks"]:
            for line in hunk["lines"]:
                for side, number in (("LEFT", line["old_line"]), ("RIGHT", line["new_line"])):
                    if number is not None:
                        key = (f["file_path"], side, line["line_hash"])
                        index.setdefault(key, []).append(number)

    changed = []
    for thread in existing_threads:
        if thread["status"] != "open":
            continue
        key = (thread["file_path"], thread["side"], thread["line_content_hash"])
        candidates = index.get(key)
        if not candidates:
            changed.append({**thread, "status": "outdated"})
            continue
        closest = min(candidates, key=lambda n: abs(n - thread["line_number"]))
        if closest != thread["line_number"]:
            changed.append({**thread, "line_number": closest})
    return changed
