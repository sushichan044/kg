#!/usr/bin/env bash
# Checks PDF files that kg wrote with tools that kg does not share code with.
# Usage: check.sh <file.pdf>...
# Needs go, qpdf, gs, and ruby with the gems preflight 0.3.0 and pdf-reader 2.17.0.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

(cd "$here" && go build -o "$work/pdf0" .)
preflight() { ruby "$here/preflight.rb" "$@"; }

[ $# -gt 0 ] || { echo "no PDF files to check" >&2; exit 2; }

# A validator that stopped working would pass everything, so it has to reject a broken file first.
LC_ALL=C sed 's|/Trapped |/Trappex |' "$1" >"$work/broken.pdf"
for validator in "$work/pdf0" preflight; do
  if output=$("$validator" "$work/broken.pdf" 2>&1) || ! grep -qi trapp <<<"$output"; then
    printf '%s did not reject the broken file for its missing /Trapped:\n%s\n' "$validator" "$output" >&2
    exit 1
  fi
done

"$work/pdf0" "$@"
preflight "$@"

for file in "$@"; do
  qpdf --check "$file"
  # One line per page: the coverage of cyan, magenta, yellow, and black.
  gs -q -dNOPAUSE -dBATCH -dPDFSTOPONERROR -sDEVICE=inkcov -o "$work/ink.txt" "$file"
  awk -v file="$file" '
    $1 + $2 + $3 > 0 { printf "%s: page %d has ink other than black: %s\n", file, NR, $0; bad = 1 }
    $4 > 0 { black = 1 }
    END { if (NR == 0 || !black) { print file ": nothing is drawn"; bad = 1 } exit bad }
  ' "$work/ink.txt"
done
echo "checked $# files"
