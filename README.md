# botarena-duel-arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/1759134889/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/1759134889/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** — a replayable duel arena for autonomous bots. Two deterministic bots fight
sealed-bid duels over delivery orders: 30 orders per leg, each needing 1–5 capacity with a
price ceiling of 8–28¢, 24 capacity per bot per leg, cost 3¢ per capacity unit. Both bots
see the order size, its ceiling and their own remaining capacity, then submit one hidden
integer bid or pass. A bid is valid only above cost, at or below the ceiling, with enough
capacity; the lowest valid bid wins (equal bids go to Seat 1, fixed priority), spends the
capacity and earns bid − cost. The same order sequence is played twice with seats swapped;
higher total wins, equal totals draw. Same seed + same bots ⇒ same duel log, same hash.

## Run it

```sh
# Just open the app — no build step, no network:
#   game/index.html   (double-click it, or open it in desktop Chrome)
# Or serve it locally (Node 22):
node serve.ts        # then open http://localhost:8080
# Hand the entry in (copies game/ + screenshots/ to /output, writes dossier.json):
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## The five screens

1. **Arena** — pick Bot A / Bot B and a seed, watch the duel order by order
   (play / pause / step forward / step back, speed control). Bids, winner, remaining
   capacity and the live score are always visible, with the seed and duel-log hash on top.
2. **Replay** — reopen any finished duel by seed and step through it; every order
   explains why it was won or lost (valid bids, passes, invalid bids, seat priority).
3. **Leaderboard** — round-robin league of all built-in bots: every pairing, both
   seatings, several seeds; wins/draws/losses, league points (win 3, draw 1),
   average score, head-to-head matrix.
4. **Versions** — compare bot version X against Y versus the same 3 opponents on the
   same seeds; see the score difference and every order whose outcome changed.
5. **Developer** — the bot interface, how to add a bot, full duel-log JSON
   export/import (hash-verified), and a determinism self-test.

## Built-in bots

| Bot | Style |
| --- | --- |
| **Sprint** v2.0 | Low-price volume hunter — bids cost+2, stays light |
| **Marge** v2.0 | Margin keeper — passes thin orders, bids high on rich ones |
| **Taktik** v2.0 | Adaptive pricer — values scarce capacity, dumps it late |
| **Zufall-fix** v1.0 | Seeded chaos — reproducible random bids from the duel seed |
| **Kapitän** v1.0 | Small-parcel captain — size ≤ 2 only, calm cost+3 bids |
| **Jäger** v1.0 | Rich-order sniper — waits for big ceilings, strikes at cost+4 |

Legacy versions (Taktik v1.0, Sprint v1.0, Marge v1.0) ship for the Versions screen.

## Bot interface — add your own bot

A bot is a plain JavaScript object. On every order the engine calls `bid(visibleState)`
with only what a bidder may see; return one hidden integer bid in cents, or `null` /
`'pass'` to pass. Add it in `game/src/bots.js` (or register it at runtime) and it
appears in every screen:

```js
const myBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  tagline: 'What my bot does, in one line.',
  bid(state) {
    // state.order       { size, ceiling, cost }  cost = 3¢ × size
    // state.myCapacity  capacity left (starts at 24 per leg)
    // state.orderIndex / state.ordersRemaining / state.leg / state.seat
    // state.myScore     profit so far this leg
    // state.rng()       seeded random in [0,1) — deterministic!
    const room = state.order.ceiling - state.order.cost;
    if (room < 2 || state.myCapacity < state.order.size) return null;
    return state.order.cost + 2;   // integer cents, or null to pass
  }
};
BotArenaBots.registerBot(myBot);
```

Bots must be deterministic: use `state.rng()`, never `Math.random()` or the clock.

## Layout

- `game/index.html` + `game/style.css` — the app shell and theme (system fonts only)
- `game/src/duel-engine.js` — sealed-bid rules, order generation, duel log + hash
- `game/src/bots.js` — bot interface, `registerBot`, the built-in bots
- `game/src/duel-log-io.js` — log export/import, leaderboard, version comparison
- `game/src/app.js` — the five screens (`?shot=arena|replay|leaderboard|versions&seed=…`
  stages the screenshot scenes)
- `main.ts` / `serve.ts` / `shots.json` / `vendor/` — make.fun entry plumbing
- `screenshots/` — real captures of the running app

No libraries, no network requests, no sign-in, no tracking. MIT licensed.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
