#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
b=$(cat cache/build-dir)
log="$b/link"
if ! tools/run.sh bash -ec '
    set -eu
    rm -f libswg.a
    grep -v "^obj/port_" objects.rsp >archive.rsp
    grep "^obj/port_" objects.rsp >web.rsp
    llvm-ar-19 rcs libswg.a @archive.rsp
    em++ @web.rsp libswg.a libxml.a -std=c++14 -fwasm-exceptions -Wl,--error-limit=0 \
      -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=201326592 -sMAXIMUM_MEMORY=2147483648 \
      -sSTACK_SIZE=8388608 -sENVIRONMENT=worker,node -sMODULARIZE=1 -sEXPORT_NAME=buildSwg \
      -sEXPORTED_RUNTIME_METHODS=FS,UTF8ToString,ENV,HEAPU8,HEAPF32 -sFORCE_FILESYSTEM=1 -sASSERTIONS=0 -O2 \
      -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 --no-entry -g2 -o /b/swg.js
    ls -lh /b/swg.{js,wasm}
' >"$log" 2>&1;then
    head -9 "$log"|cut -c1-185
    grep -c 'undefined symbol' "$log" || true
    exit 1
fi
tail -5 "$log" |cut -c1-200
mkdir -p "${SWG_WASM_OUTPUT:-cache/candidate}"
cp "$b"/swg.{js,wasm} "${SWG_WASM_OUTPUT:-cache/candidate}/"
