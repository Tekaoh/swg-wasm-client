#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
docker build -t swg-wasm-shaders:local build/wine
b=$(cat cache/build-dir)
dir=$b/shader
mkdir -p "$dir"
python3 tools/shaders.py inputs
cp local/client-tools/src/external/3rd/library/directx9/lib/d3dx9d.dll "$dir/"
if [[ ! -e $dir/shaderc.exe || tools/shaderc.cpp -nt $dir/shaderc.exe ]];then
    docker run --rm --network none -v "$PWD/tools:/tools:ro" -v "$dir:/out" swg-wasm-headers:local \
        i686-w64-mingw32-g++ -O2 -static -s -std=c++17 /tools/shaderc.cpp -o /out/shaderc.exe
fi
docker run --rm --network none --init -v "$dir:/sh" -w /sh -e WINEPREFIX=/tmp/pfx -e WINEARCH=win32 -e WINEDEBUG=-all \
    -e HOME=/tmp -e WINEDLLOVERRIDES="mscoree,mshtml=;d3dx9d=n" -e DISPLAY=:71 swg-wasm-shaders:local bash -ec '
    Xvfb :71 -screen 0 800x600x24 -nolisten tcp >/tmp/x.log 2>&1 &
    timeout 150 wine ./shaderc.exe'
python3 tools/shaders.py outputs
