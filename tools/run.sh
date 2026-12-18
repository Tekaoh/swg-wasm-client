#!/bin/bash
set -eu
cd "$(dirname "$0")"/..
exec docker exec -i "$(cat cache/builder)" "$@"
