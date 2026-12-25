#!/bin/sh
# Prints the CHANGELOG.md section for a version. A small release has none of its own: what it changed waits under "Next".
section() { awk -v v="$1" '/^## /{on=($2==v);next} on' CHANGELOG.md | grep . -A 999999; }
section "$1" || section Next || echo "Small fixes and improvements."
