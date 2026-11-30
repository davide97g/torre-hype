# La Torre dell'Hype su itch.io

Pagina: https://davide97g.itch.io/torre-hype · build con `../tools/itch-push.sh torre-hype` · screenshot con `itch/shots.sh`.

## Creare la pagina (una volta, ~2 minuti)

1. itch.io → **Upload new project**.
2. **Title** `La Torre dell'Hype` · **Project URL** `torre-hype` (deve combaciare con `itch/itch.json`).
3. **Short description**: sotto.
4. **Kind of project**: `HTML`. **Classification**: Games. **Pricing**: `No payments`.
5. **Uploads**: niente, salva come **Draft**. Poi da qui: `tools/itch-push.sh torre-hype`.
6. Ricarica la pagina di edit: sul file `html5` spunta **This file will be played in the browser**.
7. **Embed options**: viewport `960 x 720`, spunta **Mobile friendly** (Portrait) e **Fullscreen button**, lascia spento *Automatically start on page load* (il click sul riquadro dà il focus alla tastiera).
8. **Details**: Genre `Platformer`, Tags (sotto), Description (sotto), copertina `itch/cover.png`, screenshot `itch/out/screenshots/*.png`.
9. **Visibility**: prova in Draft, poi `Public`.

## Tema (Edit theme)

- **Color**: BG `#14141c` · BG 2 `#1e1630` · Text `#e6e0ff` · Link `#ff2bd6`
- **Font**: header `Permanent Marker` se c'è, testo Lato

## Testi

**Short description**
> Sali più in alto dell'hype dell'AI: più corri, più salti. Giorno 1 di "Videogiochi della mia infanzia".

**Tags**: platformer, arcade, cartoon, colorful, cute, high-score, endless, singleplayer, short, italian

**Description**

```
Giorno 1 di "Videogiochi della mia infanzia": per tutto dicembre rifaccio un gioco a cui giocavo da piccolo, uno al giorno, fino a capodanno. Tutti i giochi: https://videogiochi.davideghiotto.it

LA TORRE DELL'HYPE
Una torre infinita, l'hype dell'AI che sale e tu che devi stare sopra. Più corri, più salti in alto. Salta due piani o più di fila e parte la combo. Rimbalza sui muri per volare.

Ogni 30 secondi suona la campanella: è un nuovo giorno e la torre accelera. Al terzo giorno la campanella si rompe.

CLASSIFICA
Prima di giocare scegli un nick (o salta). Il miglior punteggio va in classifica: quella pubblica è anonima, il nick lo vedo solo io. Dopo ogni video annuncio chi ha fatto il record del gioco del giorno prima.

COMANDI
Frecce (o A/D) corri, Spazio salta (tienilo premuto per saltare appena tocchi), M audio, P pausa.
Da telefono: il terzo sinistro dello schermo va a sinistra, quello centrale a destra, quello destro salta.

Ispirato a Icy Tower (2001, Free Lunch Design). Grafica art toy generata e disegnata nel codice, musica e suoni generati nel browser. Codice: https://github.com/davide97g/torre-hype

---

Day 1 of "Videogames of my childhood": one remake a day through December. Climb the endless tower of AI hype: the faster you run, the higher you jump. Arrows to run, Space to jump.
```
