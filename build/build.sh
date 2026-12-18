#!/bin/bash
# Build and test in an isolated candidate directory. No changes to the live client.
set -euo pipefail
cd "$(dirname "$0")"/..
umask 077
mkdir -p cache logs
exec 9>cache/build.lock
flock -n 9 || { echo 'Another port build is active.' >&2; exit 2; }
export SWG_WASM_OUTPUT="$PWD/cache/candidate" PYTHONDONTWRITEBYTECODE=1
export BUILD_JOBS=${BUILD_JOBS:-6}
python3 -B tools/configure.py --check
mkdir -p "$SWG_WASM_OUTPUT"
if ! node -e "require.resolve('ws');require.resolve('playwright-core')" 2>/dev/null;then
  npm ci --ignore-scripts --no-audit --no-fund
fi
build/setup.sh
b=$(cat cache/build-dir)
echo "Building in $b"
tools/xml.sh
OUTCOME=full tools/compile-all.sh
tests/clock.sh
tools/link.sh
tools/shaders.sh
DEBUG_ROOT="$b" node tests/boot.cjs >"$b/offline-boot.log" 2>&1 || {
  tail -24 "$b/offline-boot.log" |cut -c1-215; exit 1;
}
python3 tools/movies.py
node tools/bundle.cjs "$@"
npm run test:built
node tests/shaders.mjs
node tests/materials.mjs
echo "Candidate passed. Run npm start to preview it on this machine."
