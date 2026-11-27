#!/usr/bin/env bash
# Screenshot per la pagina itch (960x720, audio muto): titolo + due momenti di gioco.
# Usa agent-browser sulla build locale. Uscita: itch/out/screenshots/*.png
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/itch/out/screenshots"
mkdir -p "$OUT"
bun run build >/dev/null
bunx serve dist -l 5181 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; agent-browser close >/dev/null 2>&1 || true' EXIT
until curl -s -o /dev/null localhost:5181/; do sleep 0.5; done

ab() { agent-browser "$@" >/dev/null; }
ab set viewport 960 720
ab open http://localhost:5181/
ab eval 'localStorage.clear(); 1'
ab open http://localhost:5181/
sleep 1.5
ab eval 'document.activeElement.blur(); 1'
ab screenshot "$OUT/01-titolo.png"
# si parte senza nick, audio spento, salto + destra tenuti premuti
ab click '#skip'
ab press m
ab eval 'for (const key of [" ", "ArrowRight"]) window.dispatchEvent(new KeyboardEvent("keydown", { key })); 1'
sleep 2.2
ab screenshot "$OUT/02-salto.png"
ab eval 'window.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight" })); window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" })); 1'
sleep 2.6
ab screenshot "$OUT/03-combo.png"
ls "$OUT"
