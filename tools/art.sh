#!/usr/bin/env bash
# Prepara public/art dai fogli grezzi di art/raw (generati con art/raw/gen.sh). Rifallo dopo aver rigenerato un foglio.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf art/cut public/art && mkdir -p art/cut public/art
for s in hero items critters; do uv run -q tools/cutout.py "art/raw/$s.png" art/cut "$s" --scale 0.5 --merge 4 --min 6000 >/dev/null; done
c() { cp "art/cut/$1.png" "public/art/$2.png"; }
c hero-0 idle; c hero-1 run1; c hero-2 run2; c hero-3 jump; c hero-4 fall
c items-0 coin; c items-1 gpu; c items-2 sign; c items-3 bell; c items-4 sparkle; c items-5 speaker
# i primi due mostriciattoli (carota e ravanello) somigliano troppo al riferimento: non si usano
for k in 2 3 4 5 6 7; do c critters-$k critter-$((k - 2)); done
