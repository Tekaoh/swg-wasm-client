#!/bin/bash
set -eu
cd "$(dirname "$0")"/..
b=$(cat cache/build-dir)
tools/run.sh ninja -j7 -k0 compat.pch obj/sharedFoundation_Crc.o obj/sharedMath_Vector.o obj/clientGame_Game.o obj/sharedFile_TreeFile.o obj/SwgClient_ClientMain.o obj/port_platform.o obj/port_application.o obj/port_webdraw.o obj/port_files.o obj/swgClientUserInterface_SwgCuiAvatarCreation.o "$@" > "$b/smoke" 2>&1 || { grep -E 'error:|^FAILED|^ninja:' "$b/smoke" |sed -E 's|[^ :]+/([^/ :]+\.[a-z]+):|\1:|g'|sort -u|head -45; exit 1; }
tail -4 "$b/smoke"
