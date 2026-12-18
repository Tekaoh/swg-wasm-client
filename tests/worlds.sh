#!/bin/bash
# Load offline ground, tutorial, orbit or flight fixtures without opening
# a network connection or touching a saved character.
set -euo pipefail
cd "$(dirname "$0")"/..
umask 077
b=$(cat cache/build-dir)
mkdir -p logs
failed=0
tested=0
case ${SAMPLE:-cities} in
  cities|outdoor|instances|orbits|flight) ;;
  *) echo "Unknown sample set: $SAMPLE" >&2; exit 2;;
esac
subdir=""
if [[ ${SAMPLE:-} == outdoor || ${SAMPLE:-} == flight ]];then subdir=$SAMPLE/;fi
mkdir -p "logs/$subdir"
while read -r planet x z y view;do
  if (( $# )) && [[ " $* " != *" $planet "* ]];then continue;fi
  tested=$((tested+1))
  log="logs/${subdir}scene-$planet.log"
  echo "Loading $planet"
  if ! CAMERA=${CAMERA:-$view} RECORD=1 FRAMES=12 timeout 150 node tests/terrain.cjs "$planet" "$x" "$z" "$y" >"$log" 2>&1;then
    tail -7 "$log" |cut -c1-205
    failed=1
    continue
  fi
  grep '^RESULT' "$log"
  if ! timeout 150 node tests/render-terrain.mjs "$planet" >"logs/${subdir}render-$planet.log" 2>&1;then
    tail -12 "logs/${subdir}render-$planet.log" |cut -c1-205
    failed=1
    continue
  fi
  head -1 "logs/${subdir}render-$planet.log"
  if [[ -z "${KEEP_RECORDINGS:-}" ]];then rm -f "$b/terrain/${subdir}$planet.frames";fi
done <"tests/${SAMPLE:-cities}.txt"
if (( !tested ));then echo 'No matching scenes' >&2; exit 2;fi
exit "$failed"
