#!/bin/bash
# Rebuild the native macOS Hydrogen.app bundle from app/HydrogenApp.swift.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
CACHE="$ROOT/.tmp/swift-module-cache"
mkdir -p "$CACHE" "$ROOT/Hydrogen.app/Contents/MacOS"
TMPDIR="$ROOT/.tmp" swiftc -module-cache-path "$CACHE" -O \
  -framework AppKit -framework WebKit \
  app/HydrogenApp.swift -o Hydrogen.app/Contents/MacOS/Hydrogen
chmod +x Hydrogen.app/Contents/MacOS/Hydrogen
/usr/bin/codesign --force --deep --sign - Hydrogen.app >/dev/null 2>&1 || true
echo "Built Hydrogen.app"
