#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
java -m jdk.compiler/com.sun.tools.javac.Main -source 21 -target 21 -encoding UTF-8 -d build backend/*.java
exec java -Xmx768m -cp 'build:lib/*' AtlasServer "${1:-8080}"
