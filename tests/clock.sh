#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
tools/run.sh bash -ec '
    /work/tools/compile.sh cpp -include-pch compat.pch -c /work/tests/clock.cpp -o clock.o
    em++ clock.o obj/udplibrary_UdpLibrary.o obj/port_network.o obj/sharedFoundation_ByteOrder.o -std=c++14 -fwasm-exceptions \
        -Wl,--wrap=emscripten_get_now -g2 -sSTACK_SIZE=8388608 -sMODULARIZE=1 -sENVIRONMENT=node -sINVOKE_RUN=0 --no-entry -o clock.js
'
node tests/clock.cjs
