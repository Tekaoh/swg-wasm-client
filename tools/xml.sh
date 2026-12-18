#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"/..
b=$(cat cache/build-dir)
src=local/client-tools/src/external/3rd/library/libxml
mkdir -p "$b"/{xml,dx/libxml}
cp "$src"/*.{c,h} "$b/xml/"
cp "$src"/include/libxml/*.h "$b/dx/libxml/"
sed -i -E '/^#define LIBXML_(FTP|HTTP|CATALOG|ICONV|THREAD|DEBUG|XINCLUDE|HTML|DOCB|C14N|XPTR|XPATH)_ENABLED/d' "$b/dx/libxml/xmlversion.h"
sed -i -E '/^#define HAVE_(ZLIB_H|SYS_TIMEB_H|ANSIDECL_H)/d' "$b/xml/config.h"
tools/run.sh bash -ec '
cd xml
for f in SAX encoding entities error globals hash list parser parserInternals threads tree uri valid xmlIO xmlmemory xmlregexp xmlunicode;do echo "$f";done |
    xargs -P3 -n1 sh -ec "emcc -std=gnu89 -fno-strict-aliasing -O2 -I/b/dx -I. -Wno-everything -c \"\$0.c\""
emar rcs /b/libxml.a ./*.o
'
