# La Torre dell'Hype

Giorno 1/31 di "Videogiochi della mia infanzia". Platform verticale a tema AI: sali i piani (bolle di chat),
più corri più salti, combo saltando 2+ piani di fila, rimbalzo sui muri. Ogni 100 piani un livello di hype
(PROMPT, CHATBOT, COPILOT, AGENTI, AGI (FORSE), OLTRE L'HYPE). Power-up GPU, piattaforme "allucinazione" che
spariscono dal piano 150. Pixel art: tile CC0 di Kenney (Pixel Platformer + Industrial Expansion, `public/kenney`, licenza inclusa), personaggio di Davide 16x24 disegnato in `src/sprite.ts`. Musica ed effetti generati con Web Audio, nessun asset esterno tranne le tile
e i font Google.

```sh
bun run build   # dist/
bun run dev     # build + http://localhost:5180 (serve dist/)
bun run zip     # torre-hype.zip per itch.io (tipo HTML, viewport 480x720)
```

Copertina itch.io (630x500): `src/cover.ts` + `cover.html`, `bun run cover`, risultato in `itch/cover.png`.
