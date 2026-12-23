"""Build the reverse-engineering-only log from the full chronological guide.

The full guide (pipeline/handbook/REVERSE_ENGINEERING_GUIDE_CHRONOLOGICAL.txt) keeps everything, including commits
that have nothing to do with reverse engineering (appendix A copies every commit). This tool writes a second file
that keeps ONLY what is about reading the original game: narrative sections that derive facts from the original,
commits that touch the reverse-engineering sources or say so, the binary / format / recon notes in full, the
problems and session-log lines about that work, and Claude's RE diary. Nothing is removed from the full guide.

Usage: python build_re_log.py --guide <full guide> --out <re-only log> [--report <list of dropped items>]
Standard library only. Reads and writes only the paths given.
"""
import argparse
import re

# What counts as reverse engineering (LOGGING_METHODS.txt L1): reading the original game's files or binaries,
# the tools and notes for it, and decisions taken from that evidence.
RE_FILE = re.compile(r"(pipeline/(FORMAT_NOTES|ORIGINAL_ENGINE_NOTES)\.md|contracts/RECON\.md|reverse-engineering/"
                     r"|pipeline/tools/re/|pipeline/exporter/(?!pack_bundle\.py)[\w./-]+"
                     r"|pipeline/handbook/(REVERSE_ENGINEERING|LOGGING_METHODS|EXTERNAL_REFERENCE))")
RE_SUBJECT = re.compile(r"(?i)binary|dragon\.rfl|drakan\.exe|format|srsc|decod|original|class field|disassembl"
                        r"|reverse|recon|\bRE\b|exporter|probe|ghidra|retrokit")
NOT_RE = re.compile(r"(?i)pancake")
RE_TEXT = re.compile(r"(?i)binary|dragon\.rfl|drakan\.exe|disassembl|decompil|ghidra|retrokit|capstone|pefile"
                     r"|format|srsc|\.odb|\.sdb|class (record|field|id|librar)|probe|decod|original|opendrakan"
                     r"|drakan2pc|recon|\brfl\b|0x[0-9a-f]{4,}|\[(binary|measured|docs|video)\]|exporter|game file"
                     r"|postmortem|clean-room|\bslot|\bfields?\b|skeleton|model list|\bclips?\b|video|frames|traced"
                     r"|from the data|by the data|in the data"
                     r"|\brecord\b|properties|millibel|unit cube|\bLU\b|tracing|\bmusic\b|\bsounds?\b|\bclass\b|synth")

MARK = "8. THE COMPLETE RECORD"


def split_blocks(text, head_re):
    """Split text into (header line, block text) at lines matching head_re; the part before the first is index 0."""
    out, cur_head, cur = [], None, []
    for line in text.split("\n"):
        if head_re.match(line):
            out.append((cur_head, "\n".join(cur)))
            cur_head, cur = line, [line]
        else:
            cur.append(line)
    out.append((cur_head, "\n".join(cur)))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--guide", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--report")
    a = ap.parse_args()
    s = open(a.guide, encoding="utf-8").read()
    i = s.index("\n" + MARK)
    narrative, record = s[:i], s[i + 1:]
    dropped = []

    # Narrative: keep the front matter and section 0 whole; keep a numbered subsection only if it is about the original.
    parts = split_blocks(narrative, re.compile(r"^\d+\.\d+ "))
    kept_n = [parts[0][1]]
    for head, block in parts[1:]:
        if head.startswith("0.") or RE_TEXT.search(block):
            kept_n.append(block)
        else:
            dropped.append("narrative: " + head)

    # Record: appendices A-G.
    apps = split_blocks(record, re.compile(r"^APPENDIX [A-Z] - "))
    out_apps = [apps[0][1]]
    for head, block in apps[1:]:
        letter = head.split()[1]
        if letter == "A":
            ents = split_blocks(block, re.compile(r"^A\d+\. "))
            keep = [ents[0][1].replace("EVERY COMMIT IN TIME ORDER", "EVERY REVERSE-ENGINEERING COMMIT IN TIME ORDER")
                    + "Only commits that change a reverse-engineering source (format and binary notes, recon, exporter,\n"
                    "RE tools, RE handbook files, reverse-engineering/) or whose message says so. Numbers are those of\n"
                    "the full guide, so gaps are the commits left out. Lines about unrelated work are cut from messages.\n"]
            for eh, eb in ents[1:]:
                files = re.search(r"files: (.*)", eb)
                files = files.group(1) if files else ""
                if NOT_RE.search(eh) or not (RE_SUBJECT.search(eh) or RE_FILE.search(files)):
                    dropped.append("commit: " + eh.strip())
                else:
                    # an RE commit's message can mention unrelated work in passing: those lines are left out
                    keep.append("\n".join(l for l in eb.split("\n") if not NOT_RE.search(l)))
            out_apps.append("\n".join(keep))
        elif letter in ("E", "F"):
            lines, keep, skip_cont = block.split("\n"), [], False
            for ln in lines:
                st = ln.strip()
                new_item = st.startswith("- ") or st.startswith("== ") or st.startswith("#") or not st
                if st.startswith("== ") or st.startswith("APPENDIX") or set(st) <= {"-"} or st.startswith("#"):
                    keep.append(ln); skip_cont = False
                elif new_item:
                    skip_cont = not RE_TEXT.search(ln)
                    if skip_cont and st:
                        dropped.append("%s: %s" % (letter, st[:100]))
                    else:
                        keep.append(ln)
                elif not skip_cont:
                    keep.append(ln)
            out_apps.append("\n".join(keep))
        else:
            out_apps.append(block)

    title = ("DRAKAN REMAKE - THE REVERSE ENGINEERING LOG (only reverse engineering, complete and chronological)\n"
             "Generated by pipeline/tools/re/build_re_log.py from REVERSE_ENGINEERING_GUIDE_CHRONOLOGICAL.txt, which\n"
             "keeps everything. Same text, same order; anything not about reading the original game is left out.\n"
             "How the log is kept: LOGGING_METHODS.txt.\n\n")
    body = "\n".join(kept_n).rstrip() + "\n\n" + "\n".join(out_apps)
    # last pass: no line about unrelated work survives anywhere (for example a status message in the diary)
    body = "\n".join(l for l in body.split("\n") if not NOT_RE.search(l))
    open(a.out, "w", encoding="utf-8").write(title + body)
    if a.report:
        open(a.report, "w", encoding="utf-8").write("\n".join(dropped) + "\n")
    print("lines:", (title + body).count("\n"), "dropped items:", len(dropped))


if __name__ == "__main__":
    main()
