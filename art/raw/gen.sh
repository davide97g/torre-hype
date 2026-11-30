#!/usr/bin/env bash
# Asset dipinti con Codex image_gen nello stile del riferimento art toy (ref/mandrake.png), ma piatto 2D.
# Uso: ./gen.sh <nome> "<prompt>"
set -uo pipefail
cd "$(dirname "$0")"
NAME="$1"; P="$2"
STYLE="Graphic style from the attached reference (designer art toys 'Mandrake'), but FLAT 2D cartoon illustration, NOT 3D: bold clean shapes, thick dark outlines, flat saturated colours with one simple cel-shade and a glossy white highlight stroke, tiny pattern details (little X marks, dots, dashes). Characters are 'crazy' chibi art toys: round blobby bodies, huge round googly eyes with black pupils looking different ways, wide open mouth with red inside and white zig-zag shark teeth, leaf sprouts on top, stubby legs and nubby arms. Palette: bright orange, leaf green, cobalt blue, tomato red, white, lemon yellow, hot pink. Small, mad, cute. No text, no letters, no logos, no drop shadows."
codex exec -s workspace-write --skip-git-repo-check \
  "Use your image generation tool to create ONE image and save it as $NAME.png in the current directory. $P $STYLE Do not write code, only generate and save the image." -i ref/mandrake.png < /dev/null > "log-$NAME.txt" 2>&1
[ -f "$NAME.png" ] && echo "ok $NAME" || echo "FAIL $NAME"
