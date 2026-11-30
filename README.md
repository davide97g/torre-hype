# La Torre dell'Hype

Giorno 1/31 di "Videogiochi della mia infanzia". Platform verticale a tema AI: sali i piani (bolle di chat),
più corri più salti, combo saltando 2+ piani di fila, rimbalzo sui muri. Ogni 100 piani un livello di hype
(PROMPT, CHATBOT, COPILOT, AGENTI, AGI (FORSE), OLTRE L'HYPE). Power-up GPU, piattaforme "allucinazione" che
spariscono dal piano 150. Grafica "art toy" piatta e matta (riferimento in
`art/raw/ref`): eroe-Davide, monete, GPU, campanella, casse e mostriciattoli generati con Codex image_gen
(`art/raw/gen.sh`, prompt nello script), scontornati in `public/art` da `tools/art.sh`; bolle-piattaforme, muri e
sfondi disegnati nel codice. Il canvas è a piena risoluzione con lo smussamento (tetto ~2,2 Mpx, `src/art.ts`).
Font Lilita One e Permanent Marker (Google). Musica ed effetti generati con Web Audio.

```sh
bun run build   # dist/
bun run dev     # build + http://localhost:5180 (serve dist/)
bun run zip     # torre-hype.zip per itch.io (tipo HTML, viewport 480x720)
```

Copertina itch.io (630x500): `src/cover.ts` + `cover.html`, `bun run cover`, risultato in `itch/cover.png`.
