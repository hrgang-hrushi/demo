# Same Sparks

Write one word you are leaving in 2026 and one you are keeping for 2027. A rocket goes up at 11:59:57, bursts, and time stops.

The firework hanging there spells the first word. Walk a quarter of the way around it and it falls apart into noise, then becomes the second word. Nothing moved. It was both words all along.

![Walking from DOUBT to NERVE around one stopped firework](docs/walk.gif)

## Run it

```sh
npm start        # then open http://localhost:2027
npm test
```

There is nothing to install or build. Any static host works, including GitHub Pages.

## What you can do

- **Strike the match.** Drag along the side of the box, or just press it.
- **Walk.** Drag, use the arrow keys, or tap a dot on the small plan.
- **Listen.** A chord hangs in the air out of tune. It slides into tune as you get close to somewhere a word can be read.
- **Wind time back** and watch the sparks fold up into the shell.
- **Send it.** Both words travel in the link after the `#`, which never reaches a server. Whoever opens it has to find them.
- There is a third thing hidden in every firework. Get above it.

## How it works

Put camera A in front of the burst and camera B a quarter turn to the right. Choose any point on A's picture and any horizontal position on B's. The two lines of sight meet over exactly one spot on the ground, and that fixes the spark's height too. If that height lands on ink in word B, the spark belongs to both words, so it stays. If not, try another position.

Repeat about 6,000 times, favouring patches that are still empty, and both words fill in. When several positions would do, the one whose ground spot falls inside a heart wins, so the view from overhead is not random either.

This is solved for real perspective cameras, which is why each word only comes together from one place. The tests check that every spark sits inside both words.

Two things do change as you walk: colour, and the loose sparks and trails around the edge, which dim near a word so you can read it. From overhead, the few sparks that could not fit the heart dim too.

| File | Does |
| --- | --- |
| `src/sparks.js` | Finds the positions |
| `src/letters.js` | Turns words (or emoji) into ink |
| `src/render.js` | Draws the sky, water and sparks in WebGL 2 |
| `src/sound.js` | Synthesises every sound |
| `src/link.js` | Packs two words into a link |
| `src/main.js` | Runs the story |

Fonts are [Shrikhand](https://github.com/jonpinhorn/shrikhand) and [Anek Latin](https://github.com/EkType/Anek), both under the SIL Open Font License, with their licences in `fonts/`.
