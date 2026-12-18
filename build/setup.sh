#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
umask 077
mkdir -p cache logs
if [[ ! -s cache/build-dir || ${FRESH_BUILD:-0} == 1 ]] || [[ ! -d $(cat cache/build-dir) ]]; then
  mktemp -d /tmp/swg-wasm.XXXXXXXX >cache/build-dir
fi
b=$(cat cache/build-dir)
[[ $b =~ ^/tmp/swg-wasm\.[[:alnum:]]+$ && -O $b && ! -L $b ]]
builder="swg-wasm-${b##*.}"
printf '%s\n' "$builder" >cache/builder
docker build -t swg-wasm-emcc:local build
docker build -t swg-wasm-headers:local build/d3d
mkdir -p "$b/dx" "$b/obj"
docker run --rm --network none -v "$b/dx:/headers" -v "$PWD/build/d3d:/stub:ro" swg-wasm-headers:local sh -ec '
cd /usr/i686-w64-mingw32/include
for name in d3d9.h d3d9types.h d3d9caps.h; do cmp -s "$name" "/headers/$name" || cp "$name" /headers/; done
python3 /stub/stubs.py > /headers/g.new
cmp -s /headers/generated.h /headers/g.new || mv /headers/g.new /headers/generated.h'
if ! docker inspect "$builder" >/dev/null 2>&1; then
  cpus=$(docker info --format '{{.NCPU}}')
  if (( cpus > 9 )); then cpus=9; fi
  docker run --name "$builder" --rm --network none -v "$PWD:/work:ro" \
    -v "$b:/b" -w /b --init --memory=7g --cpus="$cpus" --pids-limit=512 -d swg-wasm-emcc:local sleep infinity
else
  docker start "$builder" >/dev/null
fi
python3 tools/dinput.py
python3 tools/prepare.py
tools/run.sh emcc --version | sed -n '1p'
