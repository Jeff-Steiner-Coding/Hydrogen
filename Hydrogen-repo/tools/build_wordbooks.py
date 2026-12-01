#!/usr/bin/env python3
"""Build Hydrogen's bundled English wordbooks from open word lists.

Source: qwerty-learner dictionaries (MIT), mirrored through jsDelivr.
The generated JSON is intentionally tiny: [term, phonetic, meaning] per row.

Usage:
    python3 tools/build_wordbooks.py
    python3 tools/build_wordbooks.py --only toefl
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "data" / "wordbooks"

CDN = "https://cdn.jsdelivr.net/gh/RealKai42/qwerty-learner@master/public/dicts"
RAW = "https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts"

# id: (source file, output file, display name)
SOURCES = {
    "gaokao": ("GaoKao_3500.json", "gaokao.json"),
    "cet4": ("CET4_T.json", "cet4.json"),
    "cet6": ("CET6_T.json", "cet6.json"),
    "toefl": ("TOEFL_ZhangHongYan.json", "toefl.json"),
    "general": ("coca20000.json", "general.json"),
}

TERM_RE = re.compile(r"^[A-Za-z][A-Za-z' .-]*$")
NUMBER_RE = re.compile(r"^\d+(?:\.\d+)*$")


def fetch(name: str) -> bytes:
    last = None
    for base in (CDN, RAW):
        url = f"{base}/{name}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Hydrogen-wordbook-builder/1.0"})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return resp.read()
        except Exception as exc:  # try the mirror next
            last = exc
    raise RuntimeError(f"cannot download {name}: {last}")


def clean_lines(trans) -> str:
    if isinstance(trans, str):
        trans = [trans]
    if not isinstance(trans, list):
        return ""
    seen = set()
    out = []
    for raw in trans:
        line = html.unescape(re.sub(r"\s+", " ", str(raw or ""))).strip()
        if not line or NUMBER_RE.fullmatch(line):
            continue
        # Drop mnemonic / bookkeeping lines such as 【记】 or [词根].
        if line[0] in "【[":
            continue
        line = line.strip(" ;；")
        if line and line not in seen:
            seen.add(line)
            out.append(line)
    return "；".join(out)


def build(book_id: str, source: str) -> int:
    data = json.loads(fetch(source).decode("utf-8"))
    seen = set()
    rows = []
    for item in data:
        term = re.sub(r"\s+", " ", str(item.get("name") or "")).strip()
        if not term or len(term) > 80 or not TERM_RE.match(term):
            continue
        key = term.lower()
        if key in seen:
            continue
        meaning = clean_lines(item.get("trans"))
        if not meaning:
            continue
        if len(meaning) > 620:
            meaning = meaning[:600].rsplit("；", 1)[0] + "…"
        phone = str(item.get("usphone") or item.get("ukphone") or "").strip()
        phone = phone.strip("/[] ")
        if phone:
            phone = f"/{phone}/"
        seen.add(key)
        rows.append([term, phone, meaning])
    rows.sort(key=lambda r: r[0].lower())
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / SOURCES[book_id][1]
    path.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{book_id:7} {len(rows):5} words -> {path.relative_to(ROOT)} ({path.stat().st_size // 1024} KB)")
    return len(rows)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=sorted(SOURCES), help="build one book only")
    args = parser.parse_args()
    ids = [args.only] if args.only else list(SOURCES)
    for book_id in ids:
        build(book_id, SOURCES[book_id][0])
    return 0


if __name__ == "__main__":
    sys.exit(main())
