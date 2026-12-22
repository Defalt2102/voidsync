#!/bin/sh
# Prints the CHANGELOG.md section for a version. A release without one is allowed, but says so.
awk -v v="$1" '/^## /{on=($2==v);next} on' CHANGELOG.md | grep . -A 999999 || echo "No release notes for this version."
