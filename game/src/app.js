// BotArena app: the five screens, all driven by the real duel engine.
// Arena (live duel), Replay (step a finished duel by seed), Leaderboard
// (round-robin league), Versions (bot version comparison), Developer
// (bot interface + duel log export/import). Screenshot scenes: ?shot=arena|
// replay|leaderboard|versions&seed=... stage a fixed, real duel state.
(function () {
  'use strict';
  var engine = window.BotArenaEngine, botsApi = window.BotArenaBots, io = window.BotArenaLogIO;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var botOf = function (id) { return botsApi.versionById(id) || { id: id, name: id, version: '?', color: '#9fb0d8', tagline: '' }; };
  var bidText = function (bid) { return bid === null || bid === undefined ? 'PASS' : bid + '¢'; };

  // ---- shared duel state -------------------------------------------------
  function makeDuelState(botAId, botBId, seed) {
    return { log: engine.playDuel(botOf(botAId), botOf(botBId), seed), cursor: 0, timer: null };
  }
  var arena = makeDuelState('taktik', 'sprint', 'arena-42');
  var replay = makeDuelState('taktik', 'sprint', 'arena-42');

  // Flattened entries with the bot (not seat) perspective resolved.
  function flatEntries(log) {
    var out = [];
    log.legs.forEach(function (leg) { leg.entries.forEach(function (e) { out.push(e); }); });
    return out;
  }
  // Score/capacity snapshot after `cursor` revealed orders.
  function snapshot(log, cursor) {
    var entries = flatEntries(log);
    var total = { a: 0, b: 0 }, legScore = { a: 0, b: 0 };
    var cap = { a: engine.START_CAPACITY, b: engine.START_CAPACITY };
    var currentLeg = cursor === 0 ? 1 : entries[Math.min(cursor, 60) - 1].leg;
    for (var i = 0; i < cursor; i++) {
      var e = entries[i];
      if (e.leg !== currentLeg) continue;
      var aSeat = e.leg === 1 ? 'seat1' : 'seat2';
      if (e.winnerBotId === log.botA) { total.a += e.profit; legScore.a += e.profit; }
      if (e.winnerBotId === log.botB) { total.b += e.profit; legScore.b += e.profit; }
      cap.a = e.capacityAfter[aSeat === 'seat1' ? 0 : 1];
      cap.b = e.capacityAfter[aSeat === 'seat1' ? 1 : 0];
    }
    // Totals must include the finished leg 1 once leg 2 starts.
    if (currentLeg === 2) {
      total.a += log.legs[0].score[0]; total.b += log.legs[0].score[1];
      if (cursor === 30) { cap = { a: engine.START_CAPACITY, b: engine.START_CAPACITY }; legScore = { a: 0, b: 0 }; }
    }
    return { total: total, legScore: legScore, cap: cap, leg: currentLeg, entry: cursor > 0 ? entries[cursor - 1] : null, next: cursor < 60 ? entries[cursor] : null };
  }

  function seedBanner(log, cursor) {
    var a = botOf(log.botA), b = botOf(log.botB);
    var result;
    if (cursor >= 60) {
      result = log.result === 'draw'
        ? 'DRAW ' + log.totals.a + '¢ : ' + log.totals.b + '¢'
        : '🏆 ' + (log.result === 'A' ? a.name : b.name) + ' wins ' + log.totals.a + '¢ : ' + log.totals.b + '¢';
    } else {
      result = 'Order ' + Math.min(cursor + 1, 60) + ' / 60<small>leg ' + (cursor < 30 ? '1' : '2 · seats swapped') + ' · Seat 1 wins ties</small>';
    }
    return '<div class="seed-banner">' +
      '<div><span class="lbl">SEED</span><span class="val">' + esc(log.seed) + '</span></div>' +
      '<div><span class="lbl">DUEL LOG HASH</span><span class="val hash">#' + log.hash.slice(0, 12) + '</span></div>' +
      '<div class="result">' + result + '</div></div>';
  }

  function botCard(log, side, snap) {
    var bot = botOf(side === 'a' ? log.botA : log.botB);
    var e = snap.entry;
    var seat = snap.leg === 1 ? (side === 'a' ? 1 : 2) : (side === 'a' ? 2 : 1);
    var bidHtml = '<span class="bid-lbl">SEALED BID</span><span class="bid-val">—</span><span class="bid-note pass">waiting…</span>';
    var isWinner = false;
    if (e) {
      var mine = (side === 'a') === (e.leg === 1) ? e.seat1 : e.seat2;
      isWinner = e.winnerBotId === bot.id;
      var note = isWinner ? '<span class="bid-note win">🏆 wins +' + e.profit + '¢</span>'
        : mine.bid === null ? '<span class="bid-note pass">passed</span>'
        : !mine.valid ? '<span class="bid-note lose">invalid: ' + esc(mine.reason) + '</span>'
        : '<span class="bid-note lose">outbid</span>';
      bidHtml = '<span class="bid-lbl">BID · ORDER ' + (e.orderIndex + 1) + '</span><span class="bid-val">' + bidText(mine.bid) + '</span>' + note;
    }
    var cap = snap.cap[side];
    return '<div class="bot-card' + (isWinner ? ' winner' : '') + '" style="--bot-color:' + bot.color + '">' +
      '<div class="bot-head"><span class="bot-dot"></span><span class="bot-name">' + esc(bot.name) + '</span>' +
      '<span class="bot-ver">v' + esc(bot.version) + '</span>' +
      '<span class="seat-tag' + (seat === 1 ? ' priority' : '') + '">SEAT ' + seat + (seat === 1 ? ' · TIE PRIORITY' : '') + '</span></div>' +
      '<p class="bot-tagline">' + esc(bot.tagline) + '</p>' +
      '<div class="bot-score"><span class="num">' + snap.total[side] + '¢</span><span class="unit">total profit</span>' +
      '<span class="leg-score">this leg<b>' + snap.legScore[side] + '¢</b></span></div>' +
      '<div class="cap-row"><div class="cap-label"><span>🚚 CAPACITY LEFT</span><b>' + cap + ' / 24</b></div>' +
      '<div class="cap-bar"><div class="cap-fill" style="width:' + (cap / 24 * 100) + '%"></div></div></div>' +
      '<div class="bid-box">' + bidHtml + '</div></div>';
  }

  function orderCard(log, snap, cursor) {
    var e = snap.entry, next = snap.next;
    if (!e) {
      return '<div class="order-card"><div class="kicker">NEXT ORDER · LEG 1</div><div class="parcel">📦</div>' +
        '<div class="order-title">Order 1 of 30</div><div class="order-facts">' +
        fact('SIZE', next.size) + fact('CEILING', next.ceiling + '¢') + fact('COST', next.cost + '¢') + '</div>' +
        '<div class="verdict">Both bots bid in secret.<br>Lowest valid bid wins.</div></div>';
    }
    var winner = e.winnerBotId ? botOf(e.winnerBotId) : null;
    var verdict = winner
      ? '🏆 ' + esc(winner.name) + ' takes it<br><span class="profit">+' + e.profit + '¢ profit</span> · −' + e.size + ' capacity'
      : '🚫 Nobody takes this order';
    return '<div class="order-card"><div class="kicker">LEG ' + e.leg + ' · ORDER ' + (e.orderIndex + 1) + ' / 30</div>' +
      '<div class="parcel">' + '📦'.repeat(Math.min(e.size, 3)) + '</div>' +
      '<div class="order-title">Delivery order #' + (e.orderIndex + 1) + '</div><div class="order-facts">' +
      fact('SIZE', e.size) + fact('CEILING', e.ceiling + '¢') + fact('COST', e.cost + '¢') + '</div>' +
      '<div class="verdict">' + verdict + '</div></div>';
    function fact(lbl, val) { return '<div class="fact"><div class="f-lbl">' + lbl + '</div><div class="f-val">' + val + '</div></div>'; }
  }

  function orderStrip(log, cursor) {
    var a = botOf(log.botA), b = botOf(log.botB);
    var rows = log.legs.map(function (leg, li) {
      var chips = leg.entries.map(function (e, oi) {
        var idx = li * 30 + oi, cls = 'chip';
        if (idx < cursor) cls += e.winnerBotId === log.botA ? ' done-a' : e.winnerBotId === log.botB ? ' done-b' : ' done-none';
        if (idx === cursor - 1) cls += ' now';
        return '<span class="' + cls + '" title="Leg ' + e.leg + ' order ' + (oi + 1) + ': size ' + e.size + ', ceiling ' + e.ceiling + '¢">' + e.size + '</span>';
      }).join('');
      return '<span class="leg-lbl">LEG ' + (li + 1) + (li === 1 ? ' ⇄' : '') + '</span><div class="chips">' + chips + '</div>';
    }).join('');
    return '<div class="card"><div class="strip" style="--chip-a:' + a.color + ';--chip-b:' + b.color + '">' + rows + '</div>' +
      '<div class="legend"><span><i style="background:' + a.color + '"></i>' + esc(a.name) + ' won</span>' +
      '<span><i style="background:' + b.color + '"></i>' + esc(b.name) + ' won</span>' +
      '<span>chip number = order size (capacity) · leg 2 replays the same 30 orders with seats swapped</span></div></div>';
  }

  // Full duel view used by Arena and Replay.
  function renderDuel(el, state, mode) {
    var log = state.log, cursor = state.cursor;
    var snap = snapshot(log, cursor);
    var explain = snap.entry
      ? '<div class="card explain">💡 <b>Why:</b> ' + esc(snap.entry.explanation) +
        (mode === 'replay' ? ' <span class="hint">(Seat 1: ' + esc(botOf(snap.entry.seat1.botId).name) + ' bid ' + bidText(snap.entry.seat1.bid) +
          ' — ' + esc(snap.entry.seat1.reason) + '; Seat 2: ' + esc(botOf(snap.entry.seat2.botId).name) + ' bid ' +
          bidText(snap.entry.seat2.bid) + ' — ' + esc(snap.entry.seat2.reason) + '.)</span>' : '') + '</div>'
      : '<div class="card explain">💡 <b>How it works:</b> each order, both bots secretly bid an integer price or pass. ' +
        'A bid must beat cost (3¢ per capacity unit), stay at or under the ceiling, and fit the remaining capacity. ' +
        'Lowest valid bid wins and earns bid − cost. Press Play.</div>';
    el.innerHTML = seedBanner(log, cursor) +
      '<div class="stage">' + botCard(log, 'a', snap) + orderCard(log, snap, cursor) + botCard(log, 'b', snap) + '</div>' +
      explain + orderStrip(log, cursor);
  }

  // ---- controls ----------------------------------------------------------
  function fillBotSelect(sel, bots, value) {
    sel.innerHTML = bots.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === value ? ' selected' : '') + '>' + esc(b.name) + ' v' + esc(b.version) + '</option>';
    }).join('');
  }
  var leagueBots = botsApi.builtInBots();
  fillBotSelect($('arena-bot-a'), leagueBots, 'taktik');
  fillBotSelect($('arena-bot-b'), leagueBots, 'sprint');
  fillBotSelect($('replay-bot-a'), leagueBots, 'taktik');
  fillBotSelect($('replay-bot-b'), leagueBots, 'sprint');
  fillBotSelect($('version-x'), botsApi.allVersions(), 'taktik-v1');
  fillBotSelect($('version-y'), botsApi.allVersions(), 'taktik');

  function stopTimer(state, btn) {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    if (btn) btn.textContent = '▶ Play';
  }
  function renderArena() { renderDuel($('arena-view'), arena, 'arena'); }
  function renderReplay() {
    renderDuel($('replay-view'), replay, 'replay');
    $('replay-slider').value = replay.cursor;
    $('replay-position').textContent = 'Order ' + replay.cursor + ' / 60 revealed';
  }
  $('arena-new').addEventListener('click', function () {
    stopTimer(arena, $('arena-play'));
    arena = makeDuelState($('arena-bot-a').value, $('arena-bot-b').value, $('arena-seed').value.trim() || 'arena-42');
    arena.cursor = 0; renderArena();
  });
  $('arena-step').addEventListener('click', function () { arena.cursor = Math.min(60, arena.cursor + 1); renderArena(); });
  $('arena-back').addEventListener('click', function () { stopTimer(arena, $('arena-play')); arena.cursor = Math.max(0, arena.cursor - 1); renderArena(); });
  $('arena-play').addEventListener('click', function () {
    if (arena.timer) { stopTimer(arena, $('arena-play')); return; }
    if (arena.cursor >= 60) arena.cursor = 0;
    $('arena-play').textContent = '⏸ Pause';
    arena.timer = setInterval(function () {
      arena.cursor = Math.min(60, arena.cursor + 1); renderArena();
      if (arena.cursor >= 60) stopTimer(arena, $('arena-play'));
    }, Number($('arena-speed').value));
  });
  $('arena-speed').addEventListener('change', function () {
    if (arena.timer) { stopTimer(arena, null); $('arena-play').click(); }
  });
  $('replay-load').addEventListener('click', function () {
    replay = makeDuelState($('replay-bot-a').value, $('replay-bot-b').value, $('replay-seed').value.trim() || 'arena-42');
    replay.cursor = 60; renderReplay();
  });
  $('replay-step').addEventListener('click', function () { replay.cursor = Math.min(60, replay.cursor + 1); renderReplay(); });
  $('replay-back').addEventListener('click', function () { replay.cursor = Math.max(0, replay.cursor - 1); renderReplay(); });
  $('replay-slider').addEventListener('input', function () { replay.cursor = Number(this.value); renderReplay(); });

  // ---- leaderboard ---------------------------------------------------------
  function renderLeaderboard() {
    var n = Number($('league-seeds').value);
    var seeds = []; for (var i = 0; i < n; i++) seeds.push('league-' + (i + 1));
    var res = io.computeLeaderboard(leagueBots, seeds);
    $('league-note').textContent = leagueBots.length + ' bots · every pairing · ' + n + ' seeds · each duel plays both seatings (30 orders × 2 legs) · win 3 pts, draw 1';
    var medals = ['🥇', '🥈', '🥉'];
    var rows = res.table.map(function (r, i) {
      return '<tr' + (i === 0 ? ' class="champion"' : '') + '><td class="rank">' + (medals[i] || (i + 1)) + '</td>' +
        '<td><span class="bot-dot" style="display:inline-block;background:' + r.bot.color + '"></span> <b>' + esc(r.bot.name) + '</b> <span class="hint">v' + esc(r.bot.version) + '</span></td>' +
        '<td class="num">' + r.played + '</td><td class="wdl"><span class="w">' + r.won + 'W</span> ' + r.drawn + 'D <span class="l">' + r.lost + 'L</span></td>' +
        '<td class="num"><b>' + r.points + '</b></td><td class="num">' + r.avgScore.toFixed(1) + '¢</td>' +
        '<td class="num">' + (r.diff >= 0 ? '+' : '') + r.diff + '¢</td></tr>';
    }).join('');
    var head = '<tr><th></th>' + leagueBots.map(function (b) { return '<th>' + esc(b.name) + '</th>'; }).join('') + '</tr>';
    var matrix = leagueBots.map(function (rowBot) {
      var cells = leagueBots.map(function (colBot) {
        if (rowBot.id === colBot.id) return '<td>·</td>';
        var key = rowBot.id + '|' + colBot.id, cell = res.matrix[key], flip = false;
        if (!cell) { cell = res.matrix[colBot.id + '|' + rowBot.id]; flip = true; }
        var w = flip ? cell.bWins : cell.aWins, l = flip ? cell.aWins : cell.bWins;
        return '<td>' + w + '–' + cell.draws + '–' + l + '</td>';
      }).join('');
      return '<tr><td>' + esc(rowBot.name) + '</td>' + cells + '</tr>';
    }).join('');
    $('league-view').innerHTML = '<div class="two-col"><div class="card"><h2>🏆 League table</h2><table>' +
      '<tr><th>#</th><th>BOT</th><th class="num">PLAYED</th><th>W–D–L</th><th class="num">POINTS</th><th class="num">AVG SCORE</th><th class="num">DIFF</th></tr>' +
      rows + '</table></div>' +
      '<div class="card"><h2>Head-to-head</h2><h3>WINS–DRAWS–LOSSES, ROW VS COLUMN</h3><table class="matrix">' + head + matrix + '</table>' +
      '<p class="hint">Deterministic: re-running the league always reproduces this table, seed for seed.</p></div></div>';
  }
  $('league-run').addEventListener('click', renderLeaderboard);
  $('league-seeds').addEventListener('change', renderLeaderboard);

  // ---- version comparison --------------------------------------------------
  function renderVersions() {
    var x = botOf($('version-x').value), y = botOf($('version-y').value);
    var opponents = ['sprint', 'marge', 'jaeger'].map(botOf).filter(function (o) { return o.id !== x.id && o.id !== y.id; });
    while (opponents.length < 3) opponents.push(botOf(['kapitaen', 'zufall-fix'][opponents.length - 2] || 'kapitaen'));
    var seeds = [101, 202, 303];
    var cmp = io.compareBotVersions(x, y, opponents, seeds);
    var totX = cmp.perOpponent.reduce(function (s, p) { return s + p.xScore; }, 0);
    var totY = cmp.perOpponent.reduce(function (s, p) { return s + p.yScore; }, 0);
    var delta = totY - totX;
    var bars = cmp.perOpponent.map(function (p) {
      var max = Math.max(p.xScore, p.yScore, 1);
      return '<div class="bar-row"><span>vs ' + esc(p.opponent.name) + '</span><div>' +
        '<div class="bar-track"><div class="bar-x" style="width:' + (p.xScore / max * 100) + '%"></div></div>' +
        '<div class="bar-track" style="margin-top:3px"><div class="bar-y" style="width:' + (p.yScore / max * 100) + '%"></div></div></div>' +
        '<span class="mono">' + p.xScore + '¢ → ' + p.yScore + '¢</span></div>';
    }).join('');
    var pill = function (label) {
      var cls = label.indexOf('won') === 0 ? 'win' : label === 'nobody' ? 'none' : 'lose';
      return '<span class="pill ' + cls + '">' + esc(label) + '</span>';
    };
    var changed = cmp.changedOrders.slice(0, 9).map(function (c) {
      return '<tr><td>vs ' + esc(c.opponent) + '</td><td class="num">' + c.seed + '</td><td class="num">L' + c.leg + ' #' + (c.orderIndex + 1) + '</td>' +
        '<td class="num">' + c.size + ' / ' + c.ceiling + '¢</td><td class="num">' + bidText(c.xBid) + ' → ' + bidText(c.yBid) + '</td>' +
        '<td class="num">' + bidText(c.oppBid) + '</td><td>' + pill(c.xOutcome) + ' → ' + pill(c.yOutcome) + '</td></tr>';
    }).join('');
    $('version-view').innerHTML =
      '<div class="versus-summary">' +
      '<div class="card version-card" style="border-top:6px solid ' + x.color + '"><div class="v-name">' + esc(x.name) + ' v' + esc(x.version) + ' <span class="hint">(X)</span></div>' +
      '<div class="v-score">' + totX + '¢</div><div class="v-sub">' + esc(x.tagline) + '</div></div>' +
      '<div class="delta-badge"><small>Y − X</small>' + (delta >= 0 ? '+' : '') + delta + '¢<small>' + cmp.changedOrders.length + ' ORDERS CHANGED</small></div>' +
      '<div class="card version-card" style="border-top:6px solid ' + y.color + '"><div class="v-name">' + esc(y.name) + ' v' + esc(y.version) + ' <span class="hint">(Y)</span></div>' +
      '<div class="v-score">' + totY + '¢</div><div class="v-sub">' + esc(y.tagline) + '</div></div></div>' +
      '<div class="two-col"><div class="card"><h2>Orders whose outcome changed</h2>' +
      '<table class="changed"><tr><th>OPPONENT</th><th class="num">SEED</th><th class="num">ORDER</th><th class="num">SIZE/CEIL</th><th class="num">X BID → Y BID</th><th class="num">OPP BID</th><th>OUTCOME X → Y</th></tr>' +
      changed + '</table><p class="hint">Showing 9 of ' + cmp.changedOrders.length + ' changed orders (of ' + (opponents.length * seeds.length * 60) + ' played). Same orders, same opponents, same seeds — only the bot version differs.</p></div>' +
      '<div class="card"><h2>Score by opponent</h2><h3><span style="color:#7fb8ff">■</span> X &nbsp; <span style="color:var(--accent)">■</span> Y · 3 SEEDS EACH</h3>' + bars + '</div></div>';
  }
  $('version-run').addEventListener('click', renderVersions);
  $('version-x').addEventListener('change', renderVersions);
  $('version-y').addEventListener('change', renderVersions);

  // ---- developer -------------------------------------------------------------
  $('dev-bots').innerHTML = botsApi.allVersions().map(function (b) {
    return '<li><b>' + esc(b.name) + ' v' + esc(b.version) + '</b>' + (b.legacy ? ' <span class="hint">(legacy, for version comparison)</span>' : '') + ' — ' + esc(b.tagline) + '</li>';
  }).join('');
  $('dev-export').addEventListener('click', function () {
    $('dev-log').value = io.exportDuelLogJSON(arena.log);
    $('dev-log-status').textContent = 'Exported ' + arena.log.botA + ' vs ' + arena.log.botB + ', seed ' + arena.log.seed + ', hash #' + arena.log.hash;
  });
  $('dev-download').addEventListener('click', function () {
    if (!$('dev-log').value) $('dev-export').click();
    var blob = new Blob([$('dev-log').value], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-' + arena.log.seed + '-' + arena.log.hash.slice(0, 8) + '.json';
    a.click(); URL.revokeObjectURL(a.href);
  });
  function importLog(text) {
    try {
      var log = io.importDuelLogJSON(text);
      replay = { log: log, cursor: 60, timer: null };
      $('dev-log-status').textContent = 'Imported ✓ hash verified #' + log.hash + ' — opening in Replay.';
      switchScreen('replay'); renderReplay();
    } catch (err) {
      $('dev-log-status').textContent = 'Import failed: ' + err.message;
    }
  }
  $('dev-import').addEventListener('click', function () { importLog($('dev-log').value); });
  $('dev-file').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (t) { $('dev-log').value = t; importLog(t); });
  });
  $('dev-selftest').addEventListener('click', function () {
    var a = botOf('taktik'), b = botOf('zufall-fix');
    var h1 = engine.playDuel(a, b, 'self-test').hash;
    var h2 = engine.playDuel(a, b, 'self-test').hash;
    $('dev-selftest-result').textContent = h1 === h2 ? '✓ same seed ⇒ same log #' + h1.slice(0, 12) : '✗ MISMATCH';
  });

  // ---- tabs + screenshot scenes ----------------------------------------------
  function switchScreen(name) {
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.screen === name); });
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === 'screen-' + name); });
  }
  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () { switchScreen(t.dataset.screen); });
  });

  var params = new URLSearchParams(location.search);
  var shot = params.get('shot'), seed = params.get('seed') || 'arena-42';
  if (shot) {
    arena = makeDuelState('taktik', 'sprint', seed);
    replay = makeDuelState('taktik', 'sprint', seed);
    $('arena-seed').value = seed; $('replay-seed').value = seed;
    if (shot === 'arena') { arena.cursor = 37; switchScreen('arena'); }
    else if (shot === 'replay') { replay.cursor = 41; switchScreen('replay'); }
    else if (shot === 'leaderboard') switchScreen('leaderboard');
    else if (shot === 'versions') switchScreen('versions');
    else if (shot === 'developer') switchScreen('developer');
  }
  renderArena(); renderReplay(); renderLeaderboard(); renderVersions();
})();
