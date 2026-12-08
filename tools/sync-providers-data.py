#!/usr/bin/env python3
"""Sync providers.json -> providers-data.js (the copy the browser UI loads).

providers.json is the ONE source of truth for provider/model definitions.
The browser UI cannot fetch a local JSON file when opened as file://, so it
loads providers-data.js via a <script> tag instead.

Usage:
  python3 tools/sync-providers-data.py          # regenerate providers-data.js
  python3 tools/sync-providers-data.py --check  # exit 1 if providers-data.js is stale

Run this after every edit to providers.json.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "providers.json"
DST = ROOT / "providers-data.js"

HEADER = """// GENERATED — do not edit by hand. Edit providers.json, then run:
//   python3 tools/sync-providers-data.py
// This file is the browser copy of providers.json (file:// pages cannot
// fetch a local JSON file). The CLI reads providers.json directly.
const PROVIDERS = """


def build() -> str:
    data = json.loads(SRC.read_text())
    return HEADER + json.dumps(data, ensure_ascii=False, indent=2) + ";\n"


def main() -> int:
    text = build()
    if "--check" in sys.argv:
        if not DST.exists() or DST.read_text() != text:
            print(f"STALE: {DST.name} does not match providers.json — run tools/sync-providers-data.py")
            return 1
        print("OK: providers-data.js matches providers.json")
        return 0
    DST.write_text(text)
    print(f"wrote {DST} ({len(text)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
