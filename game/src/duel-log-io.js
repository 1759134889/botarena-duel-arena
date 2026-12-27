// BotArena duel log export/import and league computation.
// exportDuelLogJSON(log) returns the complete duel log as JSON text;
// importDuelLogJSON(text) parses and validates it (including its hash) so the
// Replay screen can step through an imported duel exactly as it was played.
(function (global) {
  'use strict';
  var engine = global.BotArenaEngine;

  function exportDuelLogJSON(log) { return JSON.stringify(log, null, 2); }

  function importDuelLogJSON(text) {
    var log = JSON.parse(text);
    if (!log || log.app !== 'botarena' || !Array.isArray(log.legs) || log.legs.length !== 2) {
      throw new Error('Not a BotArena duel log (expected app:"botarena" with two legs).');
    }
    log.legs.forEach(function (leg) {
      if (!Array.isArray(leg.entries) || leg.entries.length !== engine.ORDERS_PER_LEG) {
        throw new Error('Duel log leg ' + leg.leg + ' does not hold 30 orders.');
      }
    });
    var recomputed = engine.hashDuelLog(log);
    if (log.hash && log.hash !== recomputed) {
      throw new Error('Log hash mismatch: file says ' + log.hash + ', content hashes to ' + recomputed + '.');
    }
    log.hash = recomputed;
    return log;
  }

  // Round-robin league: every pair meets on several seeds; each duel already plays
  // both seatings. League points: win 3, draw 1. Returns rows sorted by points.
  function computeLeaderboard(bots, seeds) {
    var rows = {};
    bots.forEach(function (b) { rows[b.id] = { bot: b, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0, scoreAgainst: 0 }; });
    var matrix = {};
    for (var i = 0; i < bots.length; i++) for (var j = i + 1; j < bots.length; j++) {
      var a = bots[i], b = bots[j], cell = { aWins: 0, draws: 0, bWins: 0 };
      seeds.forEach(function (seed) {
        var log = engine.playDuel(a, b, seed);
        rows[a.id].played++; rows[b.id].played++;
        rows[a.id].scoreFor += log.totals.a; rows[a.id].scoreAgainst += log.totals.b;
        rows[b.id].scoreFor += log.totals.b; rows[b.id].scoreAgainst += log.totals.a;
        if (log.result === 'A') { rows[a.id].won++; rows[b.id].lost++; rows[a.id].points += 3; cell.aWins++; }
        else if (log.result === 'B') { rows[b.id].won++; rows[a.id].lost++; rows[b.id].points += 3; cell.bWins++; }
        else { rows[a.id].drawn++; rows[b.id].drawn++; rows[a.id].points++; rows[b.id].points++; cell.draws++; }
      });
      matrix[a.id + '|' + b.id] = cell;
    }
    var table = Object.keys(rows).map(function (k) {
      var r = rows[k];
      r.avgScore = r.played ? r.scoreFor / r.played : 0;
      r.diff = r.scoreFor - r.scoreAgainst;
      return r;
    }).sort(function (x, y) { return y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore; });
    return { table: table, matrix: matrix, seeds: seeds };
  }

  // Version comparison: bot X and bot Y each face the same opponents on the same seeds;
  // returns per-opponent totals plus every order whose outcome changed between X and Y.
  function compareBotVersions(botX, botY, opponents, seeds) {
    var perOpponent = [], changedOrders = [];
    opponents.forEach(function (opp) {
      var sumX = 0, sumY = 0, oppVsX = 0, oppVsY = 0;
      seeds.forEach(function (seed) {
        var logX = engine.playDuel(botX, opp, seed);
        var logY = engine.playDuel(botY, opp, seed);
        sumX += logX.totals.a; sumY += logY.totals.a;
        oppVsX += logX.totals.b; oppVsY += logY.totals.b;
        logX.legs.forEach(function (legX, li) {
          legX.entries.forEach(function (ex, oi) {
            var ey = logY.legs[li].entries[oi];
            var outX = outcomeOf(ex, botX.id), outY = outcomeOf(ey, botY.id);
            if (outX.key !== outY.key) {
              changedOrders.push({
                opponent: opp.name, seed: seed, leg: li + 1, orderIndex: oi,
                size: ex.size, ceiling: ex.ceiling,
                xBid: bidOf(ex, botX.id), yBid: bidOf(ey, botY.id), oppBid: bidOf(ex, opp.id),
                xOutcome: outX.label, yOutcome: outY.label
              });
            }
          });
        });
      });
      perOpponent.push({ opponent: opp, xScore: sumX, yScore: sumY, oppVsX: oppVsX, oppVsY: oppVsY });
    });
    return { perOpponent: perOpponent, changedOrders: changedOrders, seeds: seeds };
  }
  function bidOf(entry, botId) {
    if (entry.seat1.botId === botId) return entry.seat1.bid;
    if (entry.seat2.botId === botId) return entry.seat2.bid;
    return null;
  }
  function outcomeOf(entry, botId) {
    if (entry.winnerBotId === botId) return { key: 'won:' + entry.profit, label: 'won +' + entry.profit + '¢' };
    if (entry.winnerBotId === null) return { key: 'nobody', label: 'nobody' };
    return { key: 'lost', label: 'lost' };
  }

  global.BotArenaLogIO = {
    exportDuelLogJSON: exportDuelLogJSON, importDuelLogJSON: importDuelLogJSON,
    computeLeaderboard: computeLeaderboard, compareBotVersions: compareBotVersions
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.BotArenaLogIO;
})(typeof window !== 'undefined' ? window : globalThis);
