#!/usr/bin/env bash
set -euo pipefail

# Package the extension into a zip for the Chrome Web Store and for dev testing.
# Only the files the extension needs go in; dev files (git, scripts, CI) do not.

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

version="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json | head -1)"
out="dist/tab-group-reset-${version}.zip"

files=(manifest.json background.js lib.js manage.html manage.css manage.js icons)

rm -rf dist
mkdir -p dist
zip -rq "$out" "${files[@]}" -x '*.DS_Store'

echo "built $out"
unzip -l "$out"
