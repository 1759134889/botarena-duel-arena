// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Rules (first discipline): exactly 30 orders per leg, each needs 1-5 capacity and has a
// price ceiling of 8-28 cents. Each bot starts each leg with 24 capacity. Both bots see the
// order size, its ceiling and their own remaining capacity, then submit one hidden integer
// bid or pass. A bid is valid only if it is above cost (3 cents per capacity unit), at or
// below the ceiling, and the bot still has enough capacity. The lowest valid bid wins;
// equal bids go to Seat 1 (fixed seat priority, shown in the UI). The winner spends the
// capacity and earns bid minus cost. The same order sequence is played twice with seats
// swapped; the higher total score wins the duel, equal totals are a draw. An order with no
// valid bid goes to nobody. Same seed + same two bots always produce the same duel log.
(function (global) {
  'use strict';

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  // Deterministic PRNG (mulberry32) seeded from any string/number seed.
  function hashSeed(seed) {
    var s = String(seed), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function makeRng(seed) {
    var a = hashSeed(seed);
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // The 30 delivery orders of a seed: size 1-5 capacity, ceiling 8-28 cents.
  function generateOrders(seed) {
    var rng = makeRng('orders:' + seed), orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      orders.push({ index: i, size: 1 + Math.floor(rng() * 5), ceiling: 8 + Math.floor(rng() * 21) });
    }
    return orders;
  }

  // Why a bid counts or not. Returns {valid, reason} with a human-readable reason.
  function judgeBid(bid, order, capacity) {
    var cost = COST_PER_UNIT * order.size;
    if (bid === null || bid === undefined || bid === 'pass') return { valid: false, reason: 'passed' };
    if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
    if (capacity < order.size) return { valid: false, reason: 'not enough capacity (' + capacity + ' < ' + order.size + ')' };
    if (bid <= cost) return { valid: false, reason: 'bid ' + bid + '¢ is not above cost ' + cost + '¢' };
    if (bid > order.ceiling) return { valid: false, reason: 'bid ' + bid + '¢ is above the ceiling ' + order.ceiling + '¢' };
    return { valid: true, reason: 'valid bid' };
  }

  // One leg: seat1Bot and seat2Bot bid on every order in sequence.
  function playLeg(seat1Bot, seat2Bot, orders, seed, leg) {
    var bots = [seat1Bot, seat2Bot];
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0], won = [0, 0];
    var rngs = [makeRng(seed + ':leg' + leg + ':' + seat1Bot.id), makeRng(seed + ':leg' + leg + ':' + seat2Bot.id)];
    var entries = [];
    orders.forEach(function (order, i) {
      var cost = COST_PER_UNIT * order.size;
      var bids = bots.map(function (bot, seat) {
        // The visible state: order size, ceiling, own remaining capacity (plus progress).
        var visibleState = {
          seed: seed, leg: leg, seat: seat + 1,
          orderIndex: i, ordersRemaining: ORDERS_PER_LEG - i,
          order: { size: order.size, ceiling: order.ceiling, cost: cost },
          myCapacity: capacity[seat], myScore: score[seat],
          rng: rngs[seat]
        };
        var bid;
        try { bid = bot.bid(visibleState); } catch (e) { bid = null; }
        return (bid === 'pass' || bid === undefined) ? null : bid;
      });
      var judged = bids.map(function (bid, seat) { return judgeBid(bid, order, capacity[seat]); });
      var winnerSeat = null, explanation;
      if (judged[0].valid && judged[1].valid) {
        if (bids[0] === bids[1]) { winnerSeat = 0; explanation = 'Equal bids at ' + bids[0] + '¢ — Seat 1 has fixed priority and takes the order.'; }
        else {
          winnerSeat = bids[0] < bids[1] ? 0 : 1;
          explanation = bots[winnerSeat].name + ' wins with the lower valid bid (' + bids[winnerSeat] + '¢ vs ' + bids[1 - winnerSeat] + '¢).';
        }
      } else if (judged[0].valid || judged[1].valid) {
        winnerSeat = judged[0].valid ? 0 : 1;
        explanation = bots[winnerSeat].name + ' is the only valid bidder (' + bids[winnerSeat] + '¢); ' +
          bots[1 - winnerSeat].name + ' ' + judged[1 - winnerSeat].reason + '.';
      } else {
        explanation = 'No valid bid — the order goes to nobody. ' + bots[0].name + ' ' + judged[0].reason +
          '; ' + bots[1].name + ' ' + judged[1].reason + '.';
      }
      var profit = 0;
      if (winnerSeat !== null) {
        profit = bids[winnerSeat] - cost;
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += profit;
        won[winnerSeat] += 1;
      }
      entries.push({
        leg: leg, orderIndex: i, size: order.size, ceiling: order.ceiling, cost: cost,
        seat1: { botId: seat1Bot.id, bid: bids[0], valid: judged[0].valid, reason: judged[0].reason },
        seat2: { botId: seat2Bot.id, bid: bids[1], valid: judged[1].valid, reason: judged[1].reason },
        winnerSeat: winnerSeat === null ? null : winnerSeat + 1,
        winnerBotId: winnerSeat === null ? null : bots[winnerSeat].id,
        profit: profit,
        capacityAfter: capacity.slice(), scoreAfter: score.slice(),
        explanation: explanation
      });
    });
    return { leg: leg, seat1BotId: seat1Bot.id, seat2BotId: seat2Bot.id, entries: entries, score: score, capacityLeft: capacity, ordersWon: won };
  }

  // A full duel: the same order sequence twice, seats swapped in leg 2.
  function playDuel(botA, botB, seed) {
    var orders = generateOrders(seed);
    var leg1 = playLeg(botA, botB, orders, seed, 1);
    var leg2 = playLeg(botB, botA, orders, seed, 2);
    var totalA = leg1.score[0] + leg2.score[1];
    var totalB = leg1.score[1] + leg2.score[0];
    var log = {
      app: 'botarena', logVersion: 1, seed: String(seed),
      botA: botA.id, botB: botB.id,
      rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tiePriority: 'seat1' },
      orders: orders, legs: [leg1, leg2],
      totals: { a: totalA, b: totalB },
      result: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw'
    };
    log.hash = hashDuelLog(log);
    return log;
  }

  // Short stable hash of the canonical duel log (FNV-1a over its JSON, hash field excluded).
  function hashDuelLog(log) {
    var copy = {};
    Object.keys(log).forEach(function (k) { if (k !== 'hash') copy[k] = log[k]; });
    var s = JSON.stringify(copy), h1 = 2166136261, h2 = 42424242;
    for (var i = 0; i < s.length; i++) {
      h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619);
      h2 = Math.imul(h2 ^ s.charCodeAt(i), 1597334677);
    }
    function hex(h) { return ('0000000' + (h >>> 0).toString(16)).slice(-8); }
    return hex(h1) + hex(h2);
  }

  global.BotArenaEngine = {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    makeRng: makeRng, generateOrders: generateOrders, judgeBid: judgeBid,
    playLeg: playLeg, playDuel: playDuel, hashDuelLog: hashDuelLog
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.BotArenaEngine;
})(typeof window !== 'undefined' ? window : globalThis);
