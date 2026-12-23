#!/usr/bin/env bash
# ChronoLayer CEP Installer (macOS)
set -euo pipefail

EXT_ID="com.chronolayer.timelapse"
TARGET_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_ID"
SOURCE_DIR="$(cd "$(dirname "$0")/../dist/cep" && pwd)"

for v in 5 6 7 8 9 10 11 12; do
  defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 || true
done

rm -rf "$TARGET_DIR"
mkdir -p "$(dirname "$TARGET_DIR")"
cp -R "$SOURCE_DIR" "$TARGET_DIR"

echo "ChronoLayer CEP installed to: $TARGET_DIR"
echo "Restart Photoshop and open Window > Extensions (legacy) > ChronoLayer Timelapse."
