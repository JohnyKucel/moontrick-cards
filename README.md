# Moontrick — bid, trump, outwit the Cartographer

[![make.fun bounty](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/JohnyKucel/moontrick-cards/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/JohnyKucel/moontrick-cards/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000)

An original trick-taking card game set at a moonlit night market, built for
the [make.fun best card game bounty](https://make.fun/bounty/best-card-game-20261218-0000).
Across the felt sits the Cartographer, who charts every trick before it is
played. Each round you call exactly how many tricks you will take — then you
have to land on that number, no more, no less.

## Play

Serve the game folder with any static server, or use the bundled one:

```sh
node serve.ts
# open http://localhost:8080
```

The game is plain static files under `game/` — no build step, no network
requests, no external assets. Every card, suit pip and lantern is drawn with
SVG/CSS code and every sound is synthesised with WebAudio.

## How a night goes

- Four suits — **Crescent, Comet, Tide, Bloom** — values 2 to Ace, plus
  special cards. Trump is turned up from the deck each round.
- **Bid first**: call 0 to your whole hand. An exact bid pays +25 plus 4 per
  trick; every trick you miss by costs 6. Tricks themselves pay 8 each, so
  overshooting your bid hurts as much as falling short.
- **Follow suit** when you can; the highest card of the led suit takes the
  trick, trump beats any plain suit, and the winner leads next. Hands grow
  from 5 cards to 9 as rounds pass, and the Cartographer bids and plays more
  sharply every round — he wins as cheaply as possible, ducks once his bid
  is made, and hoards trump and specials for the trick that flips his number.
- **Focus** is earned by winning tricks cheaply (a 7 or lower), landing an
  exact bid, or dropping an Anchor. Spend it on **Peek** (2, reveal one of
  his cards), **Swap** (2, trade a card with the deck) and **Double** (3,
  the next trick pays its winner +10).
- Specials bend the chart: **Eclipse** rewrites trump mid-trick and counts
  as trump 10, **Wild Star** is trump 16, **Mirror** copies the led card one
  higher, and **Anchor** loses on purpose for +3 Focus.
- First to **120** at a round's end wins the night.

## Controls

- **Click** a card to play it · **1–9** select a card · **Enter** play it
- **P / Esc** pause · **M** mute · **R** restart · **H** how to play

## Layout

- `game/index.html` — the page and table skeleton
- `game/src/cards.js` — suits, specials, deck, legal plays, trick judging, scoring
- `game/src/ai.js` — the Cartographer's bidding and trick decisions
- `game/src/render.js` — SVG suit pips, parchment cards, portrait, panels
- `game/src/main.js` — match flow, bidding, Focus actions, input, staging
- `game/src/audio.js` — synthesised card swishes, bells and stingers
- `game/src/style.css` — the night-market table
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
