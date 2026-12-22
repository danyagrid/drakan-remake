#!/usr/bin/env python3
"""Documentation inventory: list every file, class, function, method and top-level variable in a source tree, and
whether each one has a doc comment.

Purpose: the first step of the "document every file, function, variable and class" goal (see
pipeline/handbook/CODE_DOCUMENTATION_PLAN.txt). It only reads files and writes one report; it never changes source.

What counts as documented:
  TypeScript / JavaScript  a /** ... */ block (JSDoc) directly above the declaration (blank lines and decorators
                           allowed in between); a file is documented when it starts with a // or /* comment block.
  Python                   a docstring (ast.get_docstring) for modules, classes and functions; a top-level variable
                           is documented when a # comment sits directly above it or on its line.

The TypeScript scan is line-based (no compiler): it finds `class`, `interface`, `type`, `enum`, `function`,
top-level `const` / `let` / `var`, and class methods and fields at one indentation level below a class line. It is an
inventory, not a parser: odd formatting can hide or double an entry; the counts are meant for planning.

Usage (all paths are flags; nothing is hardcoded):
  python pipeline/tools/docinventory.py --root engine/src/world --root pipeline/exporter --out pipeline/tmp/docinv.md
  python pipeline/tools/docinventory.py --root engine/src --json pipeline/tmp/docinv.json
Options:
  --root DIR      folder to scan (repeatable).
  --exclude PART  skip any path containing PART (repeatable; node_modules, dist and tmp are always skipped).
  --out FILE      Markdown report (summary table, then every undocumented item per file).
  --json FILE     the full inventory as JSON (every item with kind, name, line, documented).
Both outputs must be inside the project folder; the script refuses other paths (pipeline/SAFEGUARDS.md).
"""
from __future__ import annotations

import argparse
import ast
import json
import os
import re
import sys
from dataclasses import asdict, dataclass, field

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ALWAYS_SKIP = ("node_modules", os.sep + "dist" + os.sep, os.sep + "tmp" + os.sep, "__pycache__")
TS_EXT = (".ts", ".tsx", ".js", ".mjs")
PY_EXT = (".py",)


@dataclass
class Item:
    """One declaration found in a file."""
    kind: str          # file, class, interface, type, enum, function, method, field, variable
    name: str
    line: int          # 1-based line of the declaration (0 for the file itself)
    documented: bool
    parent: str = ""   # enclosing class, if any


@dataclass
class FileReport:
    """All declarations of one source file."""
    path: str          # project-relative, with "/"
    language: str
    lines: int
    items: list[Item] = field(default_factory=list)


# ---------------------------------------------------------------- TypeScript / JavaScript

TS_TOP = re.compile(
    r"^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?"
    r"(?P<kind>class|interface|type|enum|function\*?|async\s+function|const|let|var)\s+(?P<name>[A-Za-z_$][\w$]*)")
TS_MEMBER = re.compile(
    r"^(?:(?:public|private|protected|static|readonly|abstract|override|async|get|set|declare)\s+)*"
    r"(?P<name>#?[A-Za-z_$][\w$]*)\s*(?P<sig>[(<]|[?!]?\s*[:=;])")
TS_KEYWORDS = {"if", "for", "while", "switch", "return", "catch", "else", "do", "try", "new", "throw",
               "super", "this", "await", "yield", "case", "default", "break", "continue", "delete", "typeof", "void"}


def _jsdoc_above(lines: list[str], idx: int) -> bool:
    """True when the nearest non-blank, non-decorator line above lines[idx] closes a /** ... */ block."""
    j = idx - 1
    while j >= 0 and (not lines[j].strip() or lines[j].strip().startswith("@")):
        j -= 1
    if j < 0 or not lines[j].strip().endswith("*/"):
        return False
    while j >= 0 and "/*" not in lines[j]:
        j -= 1
    return j >= 0 and "/**" in lines[j]


def _file_header(lines: list[str]) -> bool:
    for ln in lines:
        s = ln.strip()
        if not s:
            continue
        return s.startswith("//") or s.startswith("/*")
    return False


def scan_ts(text: str) -> list[Item]:
    lines = text.splitlines()
    items = [Item("file", "", 0, _file_header(lines))]
    class_name, class_indent, member_indent = "", -1, -1
    depth = 0  # brace depth at the start of each line (strings and comments are not parsed: approximate)
    for i, raw in enumerate(lines):
        stripped = raw.strip()
        indent = len(raw) - len(raw.lstrip())
        if class_name and depth <= class_indent:
            class_name, member_indent = "", -1
        if stripped and not stripped.startswith(("//", "*", "/*")):
            m = TS_TOP.match(stripped)
            if m and depth == 0:
                kind = m.group("kind").replace("async ", "").replace("*", "").strip()
                kind = {"const": "variable", "let": "variable", "var": "variable"}.get(kind, kind)
                items.append(Item(kind, m.group("name"), i + 1, _jsdoc_above(lines, i)))
                if kind == "class":
                    class_name, class_indent = m.group("name"), depth
            elif class_name and depth == class_indent + 1:
                if member_indent < 0:
                    member_indent = indent
                mm = TS_MEMBER.match(stripped)
                if indent == member_indent and mm and mm.group("name") not in TS_KEYWORDS:
                    kind = "method" if mm.group("sig").startswith(("(", "<")) else "field"
                    items.append(Item(kind, mm.group("name"), i + 1, _jsdoc_above(lines, i), class_name))
        code = re.sub(r"'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"|`(?:\\.|[^`\\])*`|//.*$", "", raw)
        depth += code.count("{") - code.count("}")
        depth = max(depth, 0)
    return items


# ---------------------------------------------------------------- Python

def scan_py(text: str) -> list[Item]:
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return [Item("file", "(syntax error: not scanned)", 0, False)]
    lines = text.splitlines()
    items = [Item("file", "", 0, ast.get_docstring(tree) is not None)]

    def commented(node: ast.AST) -> bool:
        ln = node.lineno - 1
        return "#" in lines[ln] or (ln > 0 and lines[ln - 1].strip().startswith("#"))

    for node in tree.body:
        if isinstance(node, ast.ClassDef):
            items.append(Item("class", node.name, node.lineno, ast.get_docstring(node) is not None))
            for sub in node.body:
                if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    items.append(Item("method", sub.name, sub.lineno, ast.get_docstring(sub) is not None, node.name))
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            items.append(Item("function", node.name, node.lineno, ast.get_docstring(node) is not None))
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for t in targets:
                if isinstance(t, ast.Name):
                    items.append(Item("variable", t.id, node.lineno, commented(node)))
    return items


# ---------------------------------------------------------------- driver

def inside_project(path: str) -> bool:
    full = os.path.abspath(path)
    return os.path.commonpath([full, PROJECT_ROOT]) == PROJECT_ROOT


def collect(roots: list[str], excludes: list[str]) -> list[FileReport]:
    reports: list[FileReport] = []
    for root in roots:
        walk = [(os.path.dirname(root), [], [os.path.basename(root)])] if os.path.isfile(root) else os.walk(root)
        for dirpath, dirnames, filenames in walk:
            dirnames.sort()
            for fn in sorted(filenames):
                full = os.path.join(dirpath, fn)
                probe = os.sep + os.path.relpath(full, PROJECT_ROOT) + os.sep
                if any(s in probe for s in ALWAYS_SKIP) or any(e in full.replace(os.sep, "/") for e in excludes):
                    continue
                if fn.endswith(TS_EXT) and not fn.endswith(".d.ts"):
                    lang, scan = "ts", scan_ts
                elif fn.endswith(PY_EXT):
                    lang, scan = "py", scan_py
                else:
                    continue
                with open(full, encoding="utf-8", errors="replace") as fh:
                    text = fh.read()
                rel = os.path.relpath(full, PROJECT_ROOT).replace(os.sep, "/")
                reports.append(FileReport(rel, lang, text.count("\n") + 1, scan(text)))
    return reports


def markdown(reports: list[FileReport]) -> str:
    out = ["# Documentation inventory", "",
           "Generated by `pipeline/tools/docinventory.py`. Documented = has a doc comment (see the script's header).", "",
           "| File | Lines | Items | Documented | Share |", "|---|---:|---:|---:|---:|"]
    tot_items = tot_doc = 0
    for r in reports:
        n = len(r.items)
        d = sum(1 for it in r.items if it.documented)
        tot_items += n
        tot_doc += d
        out.append(f"| `{r.path}` | {r.lines} | {n} | {d} | {round(100 * d / n) if n else 100} % |")
    share = round(100 * tot_doc / tot_items) if tot_items else 100
    out += ["", f"**Total:** {len(reports)} files, {tot_items} items, {tot_doc} documented ({share} %).", "",
            "## Undocumented items per file", ""]
    for r in reports:
        missing = [it for it in r.items if not it.documented]
        if not missing:
            continue
        out.append(f"### `{r.path}`")
        for it in missing:
            where = f"{it.parent}." if it.parent else ""
            label = "(file header)" if it.kind == "file" else f"{it.kind} `{where}{it.name}` (line {it.line})"
            out.append(f"- {label}")
        out.append("")
    return "\n".join(out) + "\n"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--root", action="append", required=True)
    ap.add_argument("--exclude", action="append", default=[])
    ap.add_argument("--out")
    ap.add_argument("--json")
    a = ap.parse_args(argv)
    for p in a.root + [x for x in (a.out, a.json) if x]:
        if not inside_project(p):
            print(f"refused: {p} is outside the project folder", file=sys.stderr)
            return 2
    reports = collect(a.root, a.exclude)
    md = markdown(reports)
    if a.out:
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        with open(a.out, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(md)
    if a.json:
        os.makedirs(os.path.dirname(os.path.abspath(a.json)), exist_ok=True)
        with open(a.json, "w", encoding="utf-8", newline="\n") as fh:
            json.dump([{**asdict(r), "items": [asdict(i) for i in r.items]} for r in reports], fh, indent=1)
    total = sum(len(r.items) for r in reports)
    doc = sum(1 for r in reports for i in r.items if i.documented)
    print(f"{len(reports)} files, {total} items, {doc} documented ({round(100 * doc / total) if total else 100} %)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
