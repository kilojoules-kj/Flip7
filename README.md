# ★ Nova Streak

A push-your-luck card game for **2–5 players** that runs in the browser. Flip star cards to build your score, but if you flip a number you already have, you bust and score nothing for the round.

It has animated card deals and flips, particle effects, synthesized sound, and computer opponents. Players can be any mix of humans (taking turns on one screen) and bots.

![Nova Streak gameplay](docs/screenshot.png)

## Running it

There is no build step and nothing to install.

**Option 1: open the file**

1. `git clone` the repo, or download the ZIP and extract it.
2. Double-click `index.html`, or drag it into any modern browser (Chrome, Edge, Firefox or Safari).

**Option 2: local server** (if your browser restricts `file://` pages)

```bash
npm start            # zero-dependency Node server → http://localhost:8080
# or
node server.js 3000  # pick a port
# or, without Node
python3 -m http.server 8080
```

**Option 3: GitHub Pages.** Under *Settings → Pages*, deploy from the branch root. The game is fully static.

## How to play

**Goal:** be the first player at or above the target score (100 / 200 / 300, default 200) at the end of a round. If the lead is tied, another round is played.

**A round**

1. The dealer gives everyone one card.
2. Going around the table, each player still in play chooses:
   - **Hit**: flip another card.
   - **Stay**: bank this round's points and sit out the rest of the round.
3. The round ends when nobody is left in play, or immediately when someone completes a **seven-star streak**.

**Bust:** flipping a number you already hold gives you 0 points for the round.

**Seven-star streak:** 7 *different* numbers earn **+15**, and the round ends for everyone. Everyone who hasn't busted still scores their cards.

**Scoring:** add up your number cards. **×2** doubles that sum (numbers only). Then add any **+2 … +10** modifiers and the streak bonus.

### Action cards

| Card | Effect |
| --- | --- |
| **Stasis** | Choose any player still in play (you included). They bank their points now and are out for the round. |
| **Meteor Shower** | Choose any player still in play (you included). They must flip 3 cards in a row, stopping early on a bust or a streak. Stasis or Meteor cards flipped during the shower are played afterwards. |
| **Shield** | Keep it. Your next duplicate is discarded together with the Shield instead of busting you. You can hold only one. A spare goes to another player in play, or is discarded if nobody can take it. |

Action cards flipped during the opening deal are played immediately.

### The deck (94 cards)

- **Numbers 0–12 (79 cards):** each number appears as many times as its value (twelve 12s, eleven 11s, … one 1), plus a single 0.
- **Modifiers (6):** +2, +4, +6, +8, +10, ×2.
- **Actions (9):** 3 × Stasis, 3 × Meteor Shower, 3 × Shield.

The deck is **not** reshuffled between rounds. The discard pile becomes the new deck only when the deck runs out, so keeping track of what has been played helps.

### Controls

| Key | Action |
| --- | --- |
| `H` / `Space` | Hit |
| `S` | Stay |
| `1`–`5` | Choose a target player for an action card |
| `Enter` | Continue (round results) |
| `Esc` | Close the rules panel |

Everything can also be clicked or tapped. The layout adapts to phone screens.

## Features

- 2–5 seats, each set to **Human** or **Bot**, with editable names.
- Bots count cards: they work out the remaining deck from what has been played, weigh the expected value of another hit against what they would lose by busting, and adjust for the scoreboard. Each bot also has a small random risk preference.
- Optional **bust-odds readout** on human turns.
- Animations: cards fly from the deck and flip over, bust shake and sparks, a frost overlay for Stasis, a meteor burst, confetti for a streak, a count-up scoreboard, and an animated starfield background.
- Sound is synthesized with the Web Audio API, so there are no audio files. Toggle it from the top bar.
- Three animation speeds. Settings are saved in `localStorage`.
- Respects `prefers-reduced-motion`.

## Project layout

```
index.html        page shell (setup screen, game table, modals)
css/style.css     all styling: cards, panels, animations, responsive layout
js/game.js        rules engine and async turn flow (no DOM access)
js/ai.js          bot decision-making (hit/stay, action targeting)
js/ui.js          rendering, card-flight animations, player input
js/fx.js          canvas starfield and particle bursts
js/audio.js       Web Audio sound effects
js/main.js        setup screen, settings, app wiring
server.js         optional zero-dependency static server (npm start)
```

The scripts are plain (non-module) scripts loaded in order, so the game works from `file://` without a server.

**Debug tip:** add `?speed=0.05` to the URL to run animations at 5% duration. This is useful for watching an all-bot game play out quickly.
