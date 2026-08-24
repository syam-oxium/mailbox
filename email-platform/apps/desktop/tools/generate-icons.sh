#!/usr/bin/env bash
# Rasterize the brand SVGs in `build/` into the PNGs the packager and the tray need.
#
# macOS-only: it uses QuickLook (`qlmanage`) as the SVG rasterizer so the repo needs no image
# toolchain. The PNGs it produces ARE COMMITTED, so Windows and CI builds never run this script —
# re-run it only when the artwork changes, on a Mac, and commit the result.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

render() { # <source.svg> <size> <destination.png>
  qlmanage -t -s "$2" -o "$work" "$1" >/dev/null 2>&1
  local produced="$work/$(basename "$1").png"
  [ -f "$produced" ] || { echo "failed to rasterize $1" >&2; exit 1; }
  # QuickLook fits the artwork into a square of the requested size; force the exact pixel grid so
  # electron-builder's icon validation (which demands >=256x256, square) always passes.
  sips -z "$2" "$2" "$produced" --out "$3" >/dev/null
  rm -f "$produced"
}

render "$here/build/icon.svg" 1024 "$here/build/icon.png"

# Tray icons: 32px for the standard DPI slot and a @2x for Retina / 200% scaling.
render "$here/build/tray.svg" 32 "$here/resources/tray.png"
render "$here/build/tray.svg" 64 "$here/resources/tray@2x.png"
render "$here/build/trayTemplate.svg" 32 "$here/resources/trayTemplate.png"
render "$here/build/trayTemplate.svg" 64 "$here/resources/trayTemplate@2x.png"

echo "icons written to build/icon.png and resources/tray*.png"
