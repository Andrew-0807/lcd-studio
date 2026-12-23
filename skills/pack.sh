#!/bin/sh
# Packs the skill with the app files it needs into dist/lcd-face-skill.zip.
set -e
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -r skills/lcd-face "$tmp/"
rm "$tmp/lcd-face/face.test.mjs"
mkdir "$tmp/lcd-face/app"
cp ui/elements.js ui/app.css ui/lucide.svg ui/lucide.LICENSE ui/package.json "$tmp/lcd-face/app/"
mkdir -p dist
rm -f dist/lcd-face-skill.zip
out="$PWD/dist/lcd-face-skill.zip"
(cd "$tmp" && zip -qr "$out" lcd-face)
echo "$out"
