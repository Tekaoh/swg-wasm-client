#!/bin/bash
# Separate offline test module. This enables the source tree's own
# single-player scene loader only in scratch space, never in a LAN build.
set -euo pipefail
cd "$(dirname "$0")"/..
umask 077
b=$(cat cache/build-dir)
target=terrain
if [[ ${SAMPLE:-} == flight ]];then target=terrain/flight;fi
mkdir -p "$b/$target"
python3 - "$b" "$target" <<'PY'
from pathlib import Path
import sys
base=Path(sys.argv[1])
source=base/'s/engine/client/library/clientGame/src/shared/core/Game.cpp'
s=source.read_text(encoding='latin1')
# The release sources disable the editor, menu viewer and single player as
# one block. Restore only the existing ground-scene branch for this fixture.
start=s.index('else if (ConfigClientGame::getGroundScene () && ConfigClientGame::getAvatarSelection ())')
end=s.index('#endif',start)
block=s[start+5:end]
s=s[:start]+'\n#endif\n                '+block+s[end+6:]
(base/sys.argv[2]/'Game.cpp').write_text(s,encoding='latin1')
PY
tools/run.sh bash -ec '
    dir=$1
    /work/tools/compile.sh cpp -include-pch compat.pch -c "$dir/Game.cpp" -o "$dir/Game.o"
    objects=("$dir/Game.o")
    if [[ "$dir" == terrain/flight ]];then
        /work/tools/compile.sh cpp -include-pch compat.pch -c /work/tests/flight.cpp -o "$dir/flight.o"
        objects+=("$dir/flight.o")
    fi
    em++ @web.rsp "${objects[@]}" libswg.a libxml.a -std=c++14 -fwasm-exceptions \
      -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=201326592 -sMAXIMUM_MEMORY=2147483648 \
      -sSTACK_SIZE=8388608 -sENVIRONMENT=worker,node -sMODULARIZE=1 -sEXPORT_NAME=buildSwg \
      -sEXPORTED_RUNTIME_METHODS=FS,UTF8ToString,ENV,HEAPU8,HEAPF32 -sFORCE_FILESYSTEM=1 -sASSERTIONS=1 \
      -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 --no-entry -g2 -o "/b/$dir/swg.js"
' offline-test "$target"
ls -lh "$b/$target"/swg.{js,wasm}
