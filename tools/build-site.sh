#!/usr/bin/env bash
# Cloudflare Pages build (Dec 2026). Copies ONLY what the browser needs into dist/,
# so notes, SQL, Edge Function source and this brief are never published.
# Cloudflare settings: Build command `bash tools/build-site.sh`, output directory `dist`.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir dist
cp ./*.html dist/
cp -r css js img fonts dist/
rm -f dist/*.old.html
echo "built dist/: $(find dist -type f | wc -l) files"
