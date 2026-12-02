# ★ Nova Streak

A push-your-luck card game for **2–5 players** that runs in the browser. Flip star cards to build your score, but if you flip a number you already have, you bust and score nothing for the round.

It has animated card deals and flips, particle effects, synthesized sound, and computer opponents. Play in one of two ways:

- **On one device:** any mix of humans (passing the device around) and bots.
- **Over a network:** everyone plays on their own phone or laptop over the same Wi-Fi or mobile hotspot. Bots can fill empty seats.

![Nova Streak gameplay](docs/screenshot.png)

## Running it

There is no build step and nothing to install.

### Playing together over Wi-Fi or a mobile hotspot

One computer runs the game server. Everyone else, and that computer too, plays in a web browser.

1. **Connect every device to the same network**, for example one phone's mobile hotspot.
2. **On a laptop that has [Node.js](https://nodejs.org) 18 or newer**, open a terminal in this folder and run:

   ```bash
   npm start
   ```

   It prints the address to share:

   ```
     ★ Nova Streak server is running
     On this computer:   http://localhost:8080
     Friends on the same Wi-Fi / hotspot open:
        http://192.168.43.20:8080
   ```

3. **Everyone opens that address** in a browser (phones work fine), picks **Network**, enters a name and taps **Join table**. The laptop player can use `http://localhost:8080`.
4. **The first person to join is the host.** The host can add bots, remove seats, choose the target score and press **Start game**. After a game, the host chooses **Rematch** or **Back to lobby**.

How it works at the table:

- **Up to 5 seats**, humans and bots mixed. The host can remove bots to make room. People who arrive after the table is full, or during a game, can watch.
- **Your turn:** only your screen shows Hit / Stay. Everyone else sees *Waiting for …*. Bust odds are shown only to you.
- **Between rounds:** everyone taps **Ready**, and the next round starts once all connected players are ready.
- **Disconnects:** if a phone locks or Wi-Fi drops, the page reconnects and catches up by itself, and reloading the page works too. If a player is disconnected on their turn for 60 seconds, a bot plays that move. If they choose **Leave**, a bot takes over their seat for the rest of the game.

**If friends can't connect:**

- Allow Node.js through the firewall when the computer asks (Windows shows a prompt the first time). On macOS, allow incoming connections for `node`.
- Make sure the laptop is on the hotspot, not on wired Ethernet or another Wi-Fi network. Use the `192.168…` / `172.20…` / `10.…` address the server prints, not `localhost`.
- Some routers have "client isolation" or "AP isolation" turned on, which stops devices from talking to each other. Phone hotspots usually don't. A different hotspot or router setting fixes it.
- If port 8080 is busy, use another port: `node server.js 3000`.

### Single device

**Option 1: open the file**

1. `git clone` the repo, or download the ZIP and extract it.
2. Double-click `index.html`, or drag it into any modern browser (Chrome, Edge, Firefox or Safari).

**Option 2: local server** (if your browser restricts `file://` pages)

```bash
npm start            # zero-dependency Node server → http://localhost:8080
# or, without Node (single-device play only)
python3 -m http.server 8080
```

**Option 3: GitHub Pages.** Under *Settings → Pages*, deploy from the branch root. Single-device play works there; network play needs `npm start`.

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
| `Enter` | Continue / Ready (round results) |
| `Esc` | Close the rules panel |

Everything can also be clicked or tapped. The layout adapts to phone screens.

## Features

- 2–5 seats, each set to **Human** or **Bot**, with editable names.
- **Network play** over Wi-Fi or a hotspot with a lobby, host controls, spectators, automatic reconnect and catch-up, and a bot autopilot for players who drop out.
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
js/main.js        setup screen, network lobby, settings, app wiring
js/net.js         network client: event stream, state mirror, sending moves
server.js         zero-dependency server: static files + network API (npm start)
server/room.js    network table: lobby, seats, runs js/game.js as the authority
```

The scripts are plain (non-module) scripts loaded in order, so the game works from `file://` without a server.

**Network design.** The server runs the same rules engine (`js/game.js`), so there is one authoritative game state and no client can cheat. Each step the engine takes becomes an event that is streamed to every browser over Server-Sent Events. Each event includes a snapshot of the table, so every device replays the same animations through the same UI code used for single-device play. Moves and Ready taps are sent back as small `POST` requests. Snapshots contain the remaining deck's *composition*, which is public through card counting, but never its order. The server uses no packages beyond Node's standard library.

**Debug tip:** add `?speed=0.05` to the URL to run animations at 5% duration. This is useful for watching an all-bot game play out quickly.
