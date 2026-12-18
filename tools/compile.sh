#!/bin/bash
set -euo pipefail
lang=$1
shift
if [[ $lang == cpp ]]; then driver=clang++-19; eh=-wasm-enable-sjlj; else driver=clang-19; eh=-enable-emscripten-sjlj; fi
exec "$driver" -target wasm32-unknown-emscripten -mllvm -combiner-global-alias-analysis=false -mllvm "$eh" -mllvm -disable-lsr --sysroot=/usr/share/emscripten/cache/sysroot -DEMSCRIPTEN -Xclang -iwithsysroot/include/fakesdl -Xclang -iwithsysroot/include/compat "@${lang}flags.rsp" "$@"
