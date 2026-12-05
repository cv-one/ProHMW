#!/bin/sh
# Runs the unit tests and a syntax/link check of every module.
# Uses Node.js if installed, otherwise macOS' built-in JavaScriptCore.
set -e
cd "$(dirname "$0")/.."

# Collect every literal translation key used in the code (t('some.key')).
KEYS=$(grep -rohE "[^a-zA-Z_]t\('[a-zA-Z][a-zA-Z0-9_.]*'[,)]" js --include=*.js | sed -E "s/.*t\('([^']*)'.*/\1/" | sort -u | sed "s/.*/'&'/" | paste -sd, -)
TMP=$(mktemp -d)
trap 'rm -r "$TMP"' EXIT
echo "globalThis.__usedKeys = [$KEYS];" > "$TMP/keys.js"

if command -v node >/dev/null 2>&1; then
  # One process per file, like jsc below: the files share module state (the store).
  node --input-type=module -e "$(cat "$TMP/keys.js"); await import('$(pwd)/tests/unit.test.js');"
  node --input-type=module -e "await import('$(pwd)/tests/load-all.test.js');"
  node --input-type=module -e "await import('$(pwd)/tests/sync.test.js');"
else
  JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
  "$JSC" "$TMP/keys.js" --module-file=tests/unit.test.js
  "$JSC" --module-file=tests/load-all.test.js
  "$JSC" --module-file=tests/sync.test.js
fi
