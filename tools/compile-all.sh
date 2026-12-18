#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
b=$(cat cache/build-dir)
log=$b/${OUTCOME:-all}
jobs=${BUILD_JOBS:-6}
[[ $jobs =~ ^[1-9][0-9]*$ ]] || { echo 'BUILD_JOBS must be a positive integer.' >&2; exit 2; }
echo "Compiling with $jobs jobs. Full output in $log"
if ! tools/run.sh ninja -k0 -j"$jobs" "$@" 2>&1 | tee "$log" | awk '
  /^\[[0-9]+\/[0-9]+\]/ {
    split(substr($1,2,length($1)-2),counts,"/")
    if (counts[1]==1 || counts[1]%100==0 || counts[1]==counts[2]) { print; fflush() }
  }
  /^ninja:|^FAILED:|: error:/ { print substr($0,1,200); fflush() }
'; then
  tail -n 5 "$log" | cut -c1-200 >&2
  exit 1
fi
