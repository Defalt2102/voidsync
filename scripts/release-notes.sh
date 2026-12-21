#!/bin/sh
# Prints the CHANGELOG.md section for a version. Fails if there is none.
awk -v v="$1" '/^## /{on=($2==v);next} on' CHANGELOG.md | grep . -A 999999 || {
  echo "CHANGELOG.md has no section \"## $1\"." >&2; exit 1; }
