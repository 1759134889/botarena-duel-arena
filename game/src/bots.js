// BotArena bot interface and the built-in deterministic bots.
//
// A bot is a plain object: { id, name, version, tagline, color, bid(visibleState) }.
// bid() receives only what a bidder may see — order size, price ceiling, its own
// remaining capacity, plus progress (orderIndex, ordersRemaining, leg, seat, myScore)
// and a seeded rng() for reproducible randomness — and returns one hidden integer bid
// in cents, or null / 'pass' to pass. To add your own bot, write such an object and
// call registerBot(myBot); it then appears in every screen. Bots must be deterministic:
// use visibleState.rng, never Math.random() or the clock.
(function (global) {
  'use strict';

  var registry = [];
  function registerBot(bot) {
    if (!bot || !bot.id || typeof bot.bid !== 'function') throw new Error('A bot needs an id and a bid(visibleState) function.');
    registry = registry.filter(function (b) { return b.id !== bot.id; });
    registry.push(bot);
    return bot;
  }
  function botById(id) {
    for (var i = 0; i < registry.length; i++) if (registry[i].id === id) return registry[i];
    return null;
  }
  function clampBid(state, bid) {
    var cost = state.order.cost, ceiling = state.order.ceiling;
    if (state.myCapacity < state.order.size || ceiling <= cost) return null;
    return Math.max(cost + 1, Math.min(ceiling, Math.round(bid)));
  }

  // Sprint: grabs volume at the lowest legal price, cost + 1, almost never passes.
  registerBot({
    id: 'sprint', name: 'Sprint', version: '2.0', color: '#ffb02e',
    tagline: 'Low-price volume hunter — bids cost+2 and fills its van first.',
    bid: function sprintBid(state) {
      if (state.order.size > 3 && state.ordersRemaining > 6) return null; // stay light, stay fast
      return clampBid(state, state.order.cost + 2);
    }
  });

  // Marge: only plays when the margin is fat, and keeps most of it.
  registerBot({
    id: 'marge', name: 'Marge', version: '2.0', color: '#2ee6a8',
    tagline: 'Margin keeper — passes thin orders, bids high on rich ones.',
    bid: function margeBid(state) {
      var room = state.order.ceiling - state.order.cost;
      if (room < 6) return null;
      return clampBid(state, state.order.cost + Math.ceil(room * 0.48));
    }
  });

  // Taktik v2: adaptive — prices capacity by scarcity (capacity left vs orders left).
  registerBot({
    id: 'taktik', name: 'Taktik', version: '2.0', color: '#4da3ff',
    tagline: 'Adaptive pricer — values scarce capacity, dumps it late.',
    bid: function taktikBid(state) {
      var room = state.order.ceiling - state.order.cost;
      if (room < 1) return null;
      var pressure = state.myCapacity / Math.max(1, state.ordersRemaining); // capacity per remaining order
      var share = pressure > 1.1 ? 0.35 : pressure > 0.65 ? 0.55 : pressure > 0.4 ? 0.68 : 0.8;
      if (state.ordersRemaining <= 4 && state.myCapacity >= state.order.size) share = 0.3;
      if (room < 3 && pressure < 0.5) return null; // save scarce capacity for richer orders
      return clampBid(state, state.order.cost + Math.max(1, Math.round(room * share)));
    }
  });

  // Zufall-fix: seeded pseudo-random bids — same seed, same "random" choices, every time.
  registerBot({
    id: 'zufall-fix', name: 'Zufall-fix', version: '1.0', color: '#c792ff',
    tagline: 'Seeded chaos — reproducible random bids from the duel seed.',
    bid: function zufallBid(state) {
      var room = state.order.ceiling - state.order.cost;
      if (room < 1 || state.rng() < 0.22) return null;
      return clampBid(state, state.order.cost + 1 + Math.floor(state.rng() * room));
    }
  });

  // Kapitän: small parcels only, steady small profit, never risks the van on bulk.
  registerBot({
    id: 'kapitaen', name: 'Kapitän', version: '1.0', color: '#ff7a59',
    tagline: 'Small-parcel captain — size ≤ 2 only, calm cost+3 bids.',
    bid: function kapitaenBid(state) {
      if (state.order.size > 2) return null;
      return clampBid(state, state.order.cost + 3);
    }
  });

  // Jäger: snipes only the richest orders at a low price, ignores the rest.
  registerBot({
    id: 'jaeger', name: 'Jäger', version: '1.0', color: '#ffd94d',
    tagline: 'Rich-order sniper — waits for big ceilings, strikes at cost+4.',
    bid: function jaegerBid(state) {
      var room = state.order.ceiling - state.order.cost;
      if (room >= 9) return clampBid(state, state.order.cost + 4);
      if (state.ordersRemaining <= 5 && room >= 2) return clampBid(state, state.order.cost + 1);
      return null;
    }
  });

  // Legacy versions, kept for the Version comparison screen (not in the league).
  var legacyVersions = [
    {
      id: 'taktik-v1', name: 'Taktik', version: '1.0', color: '#7fb8ff', legacy: true,
      tagline: 'Old Taktik — flat half-margin bids, no scarcity sense.',
      bid: function taktikV1Bid(state) {
        var room = state.order.ceiling - state.order.cost;
        if (room < 2) return null;
        return clampBid(state, state.order.cost + Math.ceil(room * 0.5));
      }
    },
    {
      id: 'sprint-v1', name: 'Sprint', version: '1.0', color: '#ffcf7a', legacy: true,
      tagline: 'Old Sprint — cost+3, skipped the biggest parcels.',
      bid: function sprintV1Bid(state) {
        if (state.order.size >= 5) return null;
        return clampBid(state, state.order.cost + 3);
      }
    },
    {
      id: 'marge-v1', name: 'Marge', version: '1.0', color: '#8ff0cd', legacy: true,
      tagline: 'Old Marge — played thinner orders, kept 80% of the room.',
      bid: function margeV1Bid(state) {
        var room = state.order.ceiling - state.order.cost;
        if (room < 4) return null;
        return clampBid(state, state.order.cost + Math.ceil(room * 0.8));
      }
    }
  ];

  global.BotArenaBots = {
    registerBot: registerBot, botById: botById,
    builtInBots: function () { return registry.slice(); },
    legacyVersions: legacyVersions,
    allVersions: function () { return registry.concat(legacyVersions); },
    versionById: function (id) {
      var all = registry.concat(legacyVersions);
      for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
      return null;
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.BotArenaBots;
})(typeof window !== 'undefined' ? window : globalThis);
