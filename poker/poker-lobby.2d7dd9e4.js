/* 三国斗地主 poker-lobby 0.3.500（toolbox 插件市场包，改造后供 3.1 按需加载） */
;(function(){
var __pkg=(function(){
/* ===== XC 斗地主接管 AI (L1.5) BEGIN ===== */
var XC_AI=(function(){
var XCPokerEngine=(function () {
  'use strict';

  var RJ = 16;      // 小王
  var RB = 17;      // 大王
  var MAX_STRAIGHT_RANK = 14;   // 顺子/连对/飞机主体上限为 A，2 与王不入顺

  var TYPE = {
    SINGLE: 'single',      // 单张
    PAIR: 'pair',          // 对子
    TRIPLE: 'triple',      // 三张
    TRIPLE1: 'triple1',    // 三带一
    TRIPLE2: 'triple2',    // 三带二
    STRAIGHT: 'straight',  // 顺子 (>=5)
    SP: 'sp',              // 连对 (>=3 对)
    PLANE: 'plane',        // 飞机不带
    PLANE1: 'plane1',      // 飞机带单
    PLANE2: 'plane2',      // 飞机带对
    FOUR2: 'four2',        // 四带二（两张单牌）
    FOUR2P: 'four2p',      // 四带两对
    BOMB: 'bomb',          // 炸弹
    ROCKET: 'rocket'       // 王炸
  };

  var TYPE_CN = {
    single: '单张', pair: '对子', triple: '三张', triple1: '三带一', triple2: '三带二',
    straight: '顺子', sp: '连对', plane: '飞机', plane1: '飞机带单', plane2: '飞机带对',
    four2: '四带二', four2p: '四带两对', bomb: '炸弹', rocket: '王炸'
  };

  function consecutive(arr) {
    for (var i = 1; i < arr.length; i++) if (arr[i] !== arr[i - 1] + 1) return false;
    return true;
  }

  /* 从 cnt 里扣除 body 各 3 张，看剩余能否正好凑 wing 张牌 */
  function tryPlane(cnt, body, n, wing) {
    var need = body.length * 3 + body.length * wing;
    if (need !== n) return null;
    var c = {};
    for (var k in cnt) c[k] = cnt[k];
    for (var i = 0; i < body.length; i++) {
      c[body[i]] -= 3;
      if (c[body[i]] < 0) return null;
    }
    var total = 0;
    for (var k2 in c) {
      var v = c[k2];
      if (v <= 0) continue;
      if (wing === 2 && v !== 2) return null;   // 带对必须整对
      if (wing === 1 && v > 3) return null;     // 带单不允许残留三张以上
      total += v;
    }
    if (total !== body.length * wing) return null;
    return {
      t: wing === 0 ? TYPE.PLANE : (wing === 1 ? TYPE.PLANE1 : TYPE.PLANE2),
      main: body[body.length - 1],
      len: n,
      k: body.length
    };
  }

  /* 枚举所有连续的“三张段”，返回命中的飞机牌型 */
  function planeCheck(cnt, keys, n) {
    var tri = [];
    for (var i = 0; i < keys.length; i++) {
      var r = keys[i];
      if (cnt[r] >= 3 && r <= MAX_STRAIGHT_RANK) tri.push(r);
    }
    if (tri.length < 2) return null;
    for (var a = 0; a < tri.length; a++) {
      for (var b = a + 1; b < tri.length; b++) {
        if (tri[b] !== tri[b - 1] + 1) break;
        var body = tri.slice(a, b + 1);
        for (var w = 0; w <= 2; w++) {
          var hit = tryPlane(cnt, body, n, w);
          if (hit) return hit;
        }
      }
    }
    return null;
  }

  /* classify(ranks) -> {t, main, len, k?} | null
   * ranks 是“生效点数”数组，wild 牌请先把点数替换成 wild_num */
  function classify(ranks) {
    var n = ranks.length;
    if (!n) return null;
    var cnt = {};
    for (var i = 0; i < n; i++) {
      var r = ranks[i];
      if (!(r >= 3 && r <= 17)) return null;
      cnt[r] = (cnt[r] || 0) + 1;
    }
    var keys = [];
    for (var k in cnt) keys.push(+k);
    keys.sort(function (x, y) { return x - y; });

    var maxc = 0, fours = 0, twos = 0;
    for (var j = 0; j < keys.length; j++) {
      var c = cnt[keys[j]];
      if (c > maxc) maxc = c;
      if (c === 4) fours++;
      if (c === 2) twos++;
    }

    if (n === 2 && cnt[RJ] === 1 && cnt[RB] === 1) return { t: TYPE.ROCKET, main: RB, len: 2 };
    if (n === 4 && maxc === 4) return { t: TYPE.BOMB, main: keys[0], len: 4 };
    if (n === 1) return { t: TYPE.SINGLE, main: keys[0], len: 1 };
    if (n === 2 && maxc === 2 && keys[0] <= 15) return { t: TYPE.PAIR, main: keys[0], len: 2 };
    if (n === 3 && maxc === 3) return { t: TYPE.TRIPLE, main: keys[0], len: 3 };
    if (n === 4 && maxc === 3) return { t: TYPE.TRIPLE1, main: pickCount(cnt, keys, 3), len: 4 };
    if (n === 5 && maxc === 3 && twos === 1) return { t: TYPE.TRIPLE2, main: pickCount(cnt, keys, 3), len: 5 };

    // 顺子：全单张、连续、不含 2/王
    if (n >= 5 && maxc === 1 && keys[keys.length - 1] <= MAX_STRAIGHT_RANK && consecutive(keys)) {
      return { t: TYPE.STRAIGHT, main: keys[keys.length - 1], len: n };
    }
    // 连对：>=3 对、连续、不含 2/王
    if (n >= 6 && n % 2 === 0 && maxc === 2 && keys.length === n / 2 &&
      keys[keys.length - 1] <= MAX_STRAIGHT_RANK && consecutive(keys)) {
      return { t: TYPE.SP, main: keys[keys.length - 1], len: n };
    }
    // 四带二 / 四带两对
    if (n === 6 && fours === 1 && maxc === 4) {
      return { t: TYPE.FOUR2, main: pickCount(cnt, keys, 4), len: 6 };
    }
    if (n === 8 && fours === 1 && twos === 2 && keys.length === 3) {
      return { t: TYPE.FOUR2P, main: pickCount(cnt, keys, 4), len: 8 };
    }
    // 飞机
    var plane = planeCheck(cnt, keys, n);
    if (plane) return plane;

    return null;
  }

  function pickCount(cnt, keys, want) {
    for (var i = 0; i < keys.length; i++) if (cnt[keys[i]] === want) return keys[i];
    return keys[0];
  }

  /* a 能否压过 b；b 为空表示自由出牌 */
  function beats(a, b) {
    if (!a) return false;
    if (!b) return true;
    if (a.t === TYPE.ROCKET) return b.t !== TYPE.ROCKET;
    if (b.t === TYPE.ROCKET) return false;
    if (a.t === TYPE.BOMB && b.t === TYPE.BOMB) return a.main > b.main;
    if (a.t === TYPE.BOMB) return true;
    if (b.t === TYPE.BOMB) return false;
    return a.t === b.t && a.len === b.len && a.main > b.main;
  }

  /* 该牌型是否爆型（炸弹/王炸） */
  function isBomb(info) {
    return !!info && (info.t === TYPE.BOMB || info.t === TYPE.ROCKET);
  }

  /* ---------- 手牌拆解（贪心，用于估算“还要几手出完”） ---------- */

  /* 返回 [{type, ranks:[rank...]}]，牌数少的局面用来做残局评估 */
  function splitHand(ranks, opts) {
    var opt = opts || {};
    var pool = ranks.slice().sort(function (a, b) { return a - b; });
    var groups = [];
    var protectBomb = opt.protectBomb !== false;  // 默认不拆炸弹

    /* 按 rank 精确取指定张数，取不满则整体放弃（不改 pool） */
    function takeRanks(map) {
      var want = {}, k;
      for (k in map) want[+k] = map[k];
      var picked = [], rest = [], i, r;
      for (i = 0; i < pool.length; i++) {
        r = pool[i];
        if (want[r] > 0) { picked.push(r); want[r]--; } else rest.push(r);
      }
      for (k in want) if (want[k] > 0) return null;
      pool = rest;
      return picked;
    }

    // 1. 炸弹 / 王炸先摘出来（保护）
    if (protectBomb) {
      var cnt0 = countMap(pool);
      for (var r0 in cnt0) {
        if (cnt0[r0] === 4) {
          var b = takeRanks(withN(+r0, 4));
          if (b) groups.push({ type: TYPE.BOMB, ranks: b });
        }
      }
      var rk = takeRanks(withN(RJ, 1, RB, 1));
      if (rk) groups.push({ type: TYPE.ROCKET, ranks: rk });
    }

    // 2. 顺子（只从单张里取，避免拆对子）
    var guard = 0;
    while (guard++ < 40) {
      var cnt1 = countMap(pool);
      var singles = [];
      for (var r1 in cnt1) if (cnt1[r1] === 1 && +r1 <= MAX_STRAIGHT_RANK) singles.push(+r1);
      singles.sort(function (a, b) { return a - b; });
      var run = longestRun(singles);
      if (!run || run.length < 5) break;
      var want = {};
      for (var i2 = 0; i2 < run.length; i2++) want[run[i2]] = 1;
      var s = takeRanks(want);
      if (!s) break;
      groups.push({ type: TYPE.STRAIGHT, ranks: s });
    }

    // 3. 连对
    guard = 0;
    while (guard++ < 20) {
      var cnt2 = countMap(pool);
      var pairs = [];
      for (var r2 in cnt2) if (cnt2[r2] === 2 && +r2 <= MAX_STRAIGHT_RANK) pairs.push(+r2);
      pairs.sort(function (a, b) { return a - b; });
      var prun = longestRun(pairs);
      if (!prun || prun.length < 3) break;
      var pwant = {};
      for (var i3 = 0; i3 < prun.length; i3++) pwant[prun[i3]] = 2;
      var sp = takeRanks(pwant);
      if (!sp) break;
      groups.push({ type: TYPE.SP, ranks: sp });
    }

    // 4. 三张（带一张最小的单牌）
    guard = 0;
    while (guard++ < 20) {
      var cnt4 = countMap(pool);
      var tri = -1;
      for (var r4 in cnt4) if (cnt4[r4] >= 3 && +r4 !== RJ && +r4 !== RB) { tri = +r4; break; }
      if (tri < 0) break;
      var got = takeRanks(withN(tri, 3));
      if (!got) break;
      var wing = [];
      if (pool.length) {
        var low = Math.min.apply(null, pool);
        var w = takeRanks(withN(low, 1));
        if (w) wing = w;
      }
      groups.push({ type: wing.length ? TYPE.TRIPLE1 : TYPE.TRIPLE, ranks: got.concat(wing) });
    }

    // 5. 对子
    guard = 0;
    while (guard++ < 30) {
      var cnt5 = countMap(pool);
      var pr = -1;
      for (var r5 in cnt5) if (cnt5[r5] === 2) { pr = +r5; break; }
      if (pr < 0) break;
      var p = takeRanks(withN(pr, 2));
      if (!p) break;
      groups.push({ type: TYPE.PAIR, ranks: p });
    }

    // 6. 剩下的单张
    pool.sort(function (a, b) { return a - b; });
    for (var i6 = 0; i6 < pool.length; i6++) groups.push({ type: TYPE.SINGLE, ranks: [pool[i6]] });

    return groups;
  }

  function countMap(arr) {
    var m = {};
    for (var i = 0; i < arr.length; i++) m[arr[i]] = (m[arr[i]] || 0) + 1;
    return m;
  }

  /* withN(3,4) -> {3:4} ; withN(16,1,17,1) -> {16:1,17:1} */
  function withN(a, na, b, nb) {
    var m = {};
    m[a] = na;
    if (b !== undefined) m[b] = nb;
    return m;
  }

  function longestRun(sorted) {
    var best = null, cur = null;
    for (var i = 0; i < sorted.length; i++) {
      if (!cur || sorted[i] !== sorted[i - 1] + 1) cur = [sorted[i]];
      else cur = cur.concat([sorted[i]]);
      if (!best || cur.length > best.length) best = cur;
    }
    return best;
  }

  return {
    RJ: RJ, RB: RB, MAX_STRAIGHT_RANK: MAX_STRAIGHT_RANK,
    TYPE: TYPE, TYPE_CN: TYPE_CN,
    classify: classify, beats: beats, isBomb: isBomb,
    splitHand: splitHand, countMap: countMap, longestRun: longestRun,
    cardRank: function (id) { return Math.floor((id % 10000) / 100); }
  };
})();
var XCPokerMoves=(function (E) {
  'use strict';

  var TYPE = E.TYPE;

  /* 24 奇谋：能用「点数相同或更小」的牌压单张/对子/三张/三带（一/二）
   * 只比对同型同长，不含炸弹/王炸。 */
  function qimouOk(info, last) {
    if (!info || !last) return false;
    var t = info.t;
    if (t !== TYPE.SINGLE && t !== TYPE.PAIR && t !== TYPE.TRIPLE &&
      t !== TYPE.TRIPLE1 && t !== TYPE.TRIPLE2) return false;
    return info.t === last.t && info.len === last.len && info.main <= last.main;
  }

  /* opts（可选，老调用不传时逐位不变）：
   *   lianying: true → 生成 13 连营 的「5 张顺子缺一张」候选（4 张牌，按 5 张顺子定级）
   *   qimou:    true → 压牌时生成 24 奇谋 的「同型点数 ≤ 上家」候选（m.via = 24）
   * 特殊候选带 via 字段，info 是技能生效后的牌型（不能再用 E.classify(ranks) 重算）。 */
  function genMoves(hand, lastInfo, opts) {
    opts = opts || {};
    var cnt = E.countMap(hand);
    var out = [];
    var seen = {};

    function add(ranks, opt) {
      var info = (opt && opt.info) || E.classify(ranks);
      if (!info) return;
      var via = (opt && opt.via) || 0;
      if (lastInfo) {
        if (E.beats(info, lastInfo)) via = (opt && opt.via) || via;
        else if (!via && opts.qimou && qimouOk(info, lastInfo)) via = 24;
        else return;
      }
      var sorted = ranks.slice().sort(function (a, b) { return a - b; }).join(',');
      var key = via ? ('v' + via + '|' + info.t + '|' + info.main + '|' + sorted) : sorted;
      if (seen[key]) return;
      seen[key] = 1;
      var m = { ranks: ranks, info: info };
      if (via) m.via = via;
      out.push(m);
    }

    var keys = [];
    for (var k in cnt) keys.push(+k);
    keys.sort(function (a, b) { return a - b; });

    var i, r;

    // 单 / 对 / 三 / 炸
    for (i = 0; i < keys.length; i++) {
      r = keys[i];
      add([r]);
      if (cnt[r] >= 2) add([r, r]);
      if (cnt[r] >= 3) add([r, r, r]);
      if (cnt[r] === 4) add([r, r, r, r]);
    }
    // 王炸
    if (cnt[16] && cnt[17]) add([16, 17]);

    // 三带一 / 三带二：只带最小的可用牌
    for (i = 0; i < keys.length; i++) {
      r = keys[i];
      if (cnt[r] < 3 || r === 16 || r === 17) continue;
      var single = pickLowest(cnt, [r], 1, 1);
      if (single) add([r, r, r].concat(single));
      var pair = pickLowestPair(cnt, [r]);
      if (pair) add([r, r, r].concat(pair));
    }

    // 顺子
    for (var lo = 3; lo <= 10; lo++) {
      for (var len = 5; lo + len - 1 <= E.MAX_STRAIGHT_RANK; len++) {
        var ok = true, run = [];
        for (var a = 0; a < len; a++) {
          if (!cnt[lo + a]) { ok = false; break; }
          run.push(lo + a);
        }
        if (!ok) break;
        add(run);
      }
    }

    // 连对
    for (var lo2 = 3; lo2 <= 12; lo2++) {
      for (var k2 = 3; lo2 + k2 - 1 <= E.MAX_STRAIGHT_RANK; k2++) {
        var ok2 = true, sp = [];
        for (var b = 0; b < k2; b++) {
          if (!cnt[lo2 + b] || cnt[lo2 + b] < 2) { ok2 = false; break; }
          sp.push(lo2 + b, lo2 + b);
        }
        if (!ok2) break;
        add(sp);
      }
    }

    // 飞机（光板 / 带最小单 / 带最小对）
    for (var lo3 = 3; lo3 <= 13; lo3++) {
      for (var k3 = 2; lo3 + k3 - 1 <= E.MAX_STRAIGHT_RANK; k3++) {
        var ok3 = true, plane = [], body = [];
        for (var c = 0; c < k3; c++) {
          var rr = lo3 + c;
          if (!cnt[rr] || cnt[rr] < 3) { ok3 = false; break; }
          plane.push(rr, rr, rr);
          body.push(rr);
        }
        if (!ok3) break;
        add(plane);
        var wings1 = pickLowest(cnt, body, k3, 1);
        if (wings1) add(plane.concat(wings1));
        var wings2 = [];
        for (var w = 0; w < k3; w++) {
          var p = pickLowestPair(cnt, body.concat(wings2.filter(function (x, idx) { return idx % 2 === 0; })));
          if (!p) { wings2 = null; break; }
          wings2 = wings2.concat(p);
        }
        if (wings2 && wings2.length) add(plane.concat(wings2));
      }
    }

    // 四带二 / 四带两对
    for (i = 0; i < keys.length; i++) {
      r = keys[i];
      if (cnt[r] !== 4) continue;
      var two = pickLowest(cnt, [r], 2, 1);
      if (two) add([r, r, r, r].concat(two));
      var twoP = [];
      for (var q = 0; q < 2; q++) {
        var pp = pickLowestPair(cnt, [r].concat(twoP.filter(function (x, idx) { return idx % 2 === 0; })));
        if (!pp) { twoP = null; break; }
        twoP = twoP.concat(pp);
      }
      if (twoP && twoP.length === 4) add([r, r, r, r].concat(twoP));
    }

    /* 13 连营：5 张顺子缺任意一张 → 只出 4 张，按 5 张顺子定级（len 5，main = 窗口最高点）。
     * 窗口内 4 张或 5 张齐都能出（5 张齐时省略其中一张）；同一组 4 张能落进多个窗口时
     * 取 main 最大的窗口（声明成更高顺子严格不亏）。 */
    if (opts.lianying) {
      var lyMap = {};
      for (var loL = 3; loL <= E.MAX_STRAIGHT_RANK - 4; loL++) {
        var win = [loL, loL + 1, loL + 2, loL + 3, loL + 4];
        var have = [];
        for (var w = 0; w < 5; w++) if (cnt[win[w]]) have.push(win[w]);
        if (have.length === 4) {
          var k4 = have.join(',');
          if (!lyMap[k4] || loL + 4 > lyMap[k4].main) lyMap[k4] = { ranks: have.slice(), main: loL + 4 };
        } else if (have.length === 5) {
          for (var om = 0; om < 5; om++) {
            var r4 = win.slice();
            r4.splice(om, 1);
            var k4b = r4.join(',');
            if (!lyMap[k4b] || loL + 4 > lyMap[k4b].main) lyMap[k4b] = { ranks: r4, main: loL + 4 };
          }
        }
      }
      for (var lk in lyMap) {
        var item = lyMap[lk];
        add(item.ranks, { info: { t: TYPE.STRAIGHT, main: item.main, len: 5 }, via: 13 });
      }
    }

    return out;
  }

  /* 从 hand 里挑 n 张最小的、不在 exclude 里的牌 */
  function pickLowest(cnt, exclude, n, copies) {
    var out = [], ex = {};
    for (var i = 0; i < exclude.length; i++) ex[exclude[i]] = 1;
    var keys = [];
    for (var k in cnt) if (!ex[+k]) keys.push(+k);
    keys.sort(function (a, b) { return a - b; });
    for (var j = 0; j < keys.length && out.length < n; j++) {
      var take = Math.min(cnt[keys[j]], n - out.length, copies);
      for (var t = 0; t < take; t++) out.push(keys[j]);
    }
    return out.length === n ? out : null;
  }

  /* 挑一对最小的、不在 exclude 里的 */
  function pickLowestPair(cnt, exclude) {
    var ex = {};
    for (var i = 0; i < exclude.length; i++) ex[exclude[i]] = 1;
    var keys = [];
    for (var k in cnt) if (!ex[+k] && cnt[k] >= 2) keys.push(+k);
    keys.sort(function (a, b) { return a - b; });
    return keys.length ? [keys[0], keys[0]] : null;
  }

  return { genMoves: genMoves, qimouOk: qimouOk };
})(XCPokerEngine);
var XCPokerTrace=(function () {
  'use strict';

  var MAX_REC = 800;
  // 与服务端 hint 上限（values(data.reqs,128)）对齐：
  // 这样 tn 才精确表示「服务端候选触顶」，而不是「我们自己没存完」
  var MAX_CAND = 128;

  var buf = [];
  var round = 0, sequence200=0, session200=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
  var roundStart = 0;   // 当前局在 buf 里的起始下标，用于回填结果
  var dropped = 0;
  var enabled = true;
  var pending = 0;      // 本局已记但还没回填结果的条数

  function reset() {
    buf = [];
    round = 0;
    roundStart = 0;
    dropped = 0;
    pending = 0;
    return 0;
  }

  function setEnabled(v) { enabled = v !== false; return enabled; }

  /* 离线自对弈一次要记几千手，线上只留最近 800 手 */
  function setMax(n) {
    var v = parseInt(n, 10);
    if (v > 0) MAX_REC = v;
    return MAX_REC;
  }

  /* 新一局。注意宿主会在每次 start 事件里调一次，而 start 可能重复下发，
   * 所以用 pending 去重：上一局还没收到结果就来了新的 start，当作重复通知。 */
  function beginRound(force) {
    if(force)pending=0;
    if (pending > 0) return round;
    round++;sequence200++;
    roundStart = buf.length;
    return round;
  }

  function mark(rec) {
    if (!enabled || !rec) return null;
    if(rec.k==='gen'){
      for(var i=buf.length-1;i>=roundStart;i--){
        var prev=buf[i];
        if(prev.state120||prev.k==='bid144')break;
        if(prev.k==='gen'&&prev.pick===rec.pick&&JSON.stringify(prev.opt)===JSON.stringify(rec.opt)){
          prev.retries200=(prev.retries200||0)+1;return prev;
        }
      }
    }
    rec.r = round;rec.gameId=session200+'-'+sequence200;
    buf.push(rec);
    pending++;
    while (buf.length > MAX_REC) {
      buf.shift();
      dropped++;
      // 整局被挤掉时 roundStart 会落到 0，回填就会错位；
      // 单局 800 手不可能发生，这里只做兜底，不让它变负数。
      if (roundStart > 0) roundStart--;
    }
    return rec;
  }

  /* 回填本局结果：'L' 地主胜 / 'F' 农民胜 */
  function outcome(who) {
    var n = 0;
    for (var i = roundStart; i < buf.length; i++) {
      buf[i].out = who;
      n++;
    }
    roundStart = buf.length;
    pending = 0;
    return n;
  }

  /* 组一条出牌决策记录；调用方负责把 state 塞进来 */
  function playRec(st, cands, res, ms, fallback) {
    var top = [];
    var rk = (res && res.ranking) || [];
    for (var i = 0; i < rk.length && i < 3; i++) {
      top.push({ sc: rk[i].score, d: rk[i].desc, rs: rk[i].reason || '' });
    }
    var cs = [];
    var n = cands ? cands.length : 0;
    for (var j = 0; j < n && j < MAX_CAND; j++) {
      var c = cands[j];
      cs.push(c && c.ranks ? c.ranks.join(',') : '');
    }
    var cnt = st.counts || {};
    return {
      ld: st.landlordSeat,
      s: st.selfSeat,
      h: (st.hand || []).slice(),
      lp: (st.lastPlay || []).slice(),
      ls: st.lastSeat,
      cn: [cnt[0] || 0, cnt[1] || 0, cnt[2] || 0],
      nc: n,
      tn: n > MAX_CAND ? 1 : 0,
      cs: cs,
      top: top,
      act: res ? res.act : 'pass',
      pick: res && res.cand
        ? { sc: res.score, d: res.desc, rs: res.cand.ranks.join(',') }
        : null,
      mem: st.mem ? {
        e: st.mem.exact ? 1 : 0,
        ut: st.mem.unseenTotal || 0,
        hd: st.mem.hidden || 0,
        mis: st.mem.miss || 0
      } : null,
      src: (res && res.src) ? res.src : '',
      ms: ms || 0,
      fb: fallback ? 1 : 0,
      out: null
    };
  }

  /* 非出牌类事件（叫分/选将/技能），保留一个通用入口，别为了统一而扭曲结构 */
  function event(rec) {
    if (!enabled || !rec) return null;
    if(rec.k==='gen'){
      for(var i=buf.length-1;i>=roundStart;i--){
        var prev=buf[i];
        if(prev.state120||prev.k==='bid144')break;
        if(prev.k==='gen'&&prev.pick===rec.pick&&JSON.stringify(prev.opt)===JSON.stringify(rec.opt)){
          prev.retries200=(prev.retries200||0)+1;return prev;
        }
      }
    }
    rec.r = round;rec.gameId=session200+'-'+sequence200;
    rec.out = null;
    return mark(rec);
  }

  function dump() {
    var out = [];
    for (var i = 0; i < buf.length; i++) {
      try { out.push(JSON.stringify(buf[i])); } catch (e) {}
    }
    return out.join('\n');
  }

  function all() { return buf.slice(); }

  /* 全局统计：候选截断率、兜底率、决策耗时——这三项以前完全看不到 */
  function stats() {
    var s = {
      rounds: round, recs: buf.length, dropped: dropped,
      candMax: 0, trunc: 0, fallback: 0, exactMem: 0,
      msSum: 0, msMax: 0, msN: 0, searchRec: 0,
      acts: { play: 0, pass: 0 },
      hands: []
    };
    for (var i = 0; i < buf.length; i++) {
      var r = buf[i];
      if (r.act === undefined) continue;              // 非出牌事件
      s.acts[r.act === 'play' ? 'play' : 'pass']++;
      if (r.nc > s.candMax) s.candMax = r.nc;
      if (r.tn) s.trunc++;
      if (r.fb) s.fallback++;
      if (r.mem && r.mem.e) s.exactMem++;
      if (r.src === 'search') s.searchRec++;
      if (typeof r.ms === 'number') {
        s.msSum += r.ms; s.msN++;
        if (r.ms > s.msMax) s.msMax = r.ms;
      }
    }
    s.msAvg = s.msN ? s.msSum / s.msN : 0;
    return s;
  }

  return {
    MAX_REC: MAX_REC, MAX_CAND: MAX_CAND,
    reset: reset, setEnabled: setEnabled, setMax: setMax, beginRound: beginRound,
    mark: mark, outcome: outcome, playRec: playRec, event: event,
    dump: dump, all: all, stats: stats,
    round: function () { return round; }
  };
})();
var XCPokerSearch=(function (E, M) {
  'use strict';

  var DEFAULTS = {
    samples: 4,         // PIMC 抽样局数下限（实际值按总张数分档放大）
    maxNodes: 60000,    // 单次求解节点上限
    maxDepth: 10,       // 搜索深度下限（实际值按总张数分档放大）
    budgetMs: 600,      // 单次 decide 的总预算，只作保险丝（0.3.84：350→600，配合门槛 22→28）
    candLimit: 64,      // 候选超过这个数才丢弃（正常残局远小于此）
    prefilter: 8,       // 粗筛后留下几个候选做精算——成本几乎全在这里
    branch: 8           // 每层最多展开多少个走法（按「出得多、点数小」排序后取前 N）
  };

  /* 为什么 branch 18→8、maxDepth 26→分档：
   * 实测（bench_sweep.js，6 个局面取中位）——
   *   b18 d26 s6：12 张 113ms、16 张 807ms、22 张 1747ms → 16 张以上几乎必然撞预算，
   *              撞了就整手作废退回线性，等于白烧 200ms 还更慢。
   *   b8  d10 s4：12 张 39ms、16 张 44ms、22 张 87ms、最慢 132ms → 全规模都在预算内。
   * 代价是深局只展开 10 层（≈3 个回合），拿leafValue 兜底；
   * 但残局真正要回答的是「我出完这手，对手能不能接上」，10 层已经覆盖得到。
   * 张数越少越敢加深加样本，所以下面按 totalLeft 分档。 */

  function asc(a, b) { return a - b; }

  function minus(hand, cards) {
    var p = hand.slice();
    for (var i = 0; i < cards.length; i++) {
      var ix = p.indexOf(cards[i]);
      if (ix >= 0) p.splice(ix, 1);
    }
    return p;
  }

  function rankKeys(cnt) {
    var k = [];
    for (var r in cnt) k.push(+r);
    k.sort(asc);
    return k;
  }

  /* ---------------- 全枚举走法 ---------------- */

  /* 从 avail（rank -> 可用张数）里挑 k 张的所有点数组合，按点数升序 */
  function combos(avail, k, cap) {
    var res = [];
    var rs = rankKeys(avail);
    var cur = [];
    function go(i, left) {
      if (res.length >= (cap || 200)) return;
      if (left === 0) { res.push(cur.slice()); return; }
      if (i >= rs.length) return;
      var r = rs[i];
      var max = Math.min(avail[r], left);
      for (var t = 0; t <= max; t++) {
        for (var q = 0; q < t; q++) cur.push(r);
        go(i + 1, left - t);
        for (var q2 = 0; q2 < t; q2++) cur.pop();
      }
    }
    go(0, k);
    return res;
  }

  function genAll(hand, lastInfo, cap) {
    cap = cap || 1200;
    var cnt = E.countMap(hand), out = [], seen = {};
    var keys = rankKeys(cnt);

    function add(ranks) {
      if (out.length >= cap) return;
      var info = E.classify(ranks);
      if (!info) return;
      if (lastInfo && !E.beats(info, lastInfo)) return;
      var key = ranks.slice().sort(asc).join(',');
      if (seen[key]) return;
      seen[key] = 1;
      out.push(ranks);
    }

    var i, r, k;

    // 单 / 对 / 三 / 炸 / 王炸
    for (i = 0; i < keys.length; i++) {
      r = keys[i];
      add([r]);
      if (cnt[r] >= 2) add([r, r]);
      if (cnt[r] >= 3) add([r, r, r]);
      if (cnt[r] === 4) add([r, r, r, r]);
    }
    if (cnt[16] && cnt[17]) add([16, 17]);

    // 顺子
    for (var lo = 3; lo <= E.MAX_STRAIGHT_RANK - 4; lo++) {
      for (var len = 5; lo + len - 1 <= E.MAX_STRAIGHT_RANK; len++) {
        var ok = true, run = [];
        for (var a = 0; a < len; a++) {
          if (!cnt[lo + a]) { ok = false; break; }
          run.push(lo + a);
        }
        if (!ok) break;
        add(run);
      }
    }

    // 连对
    for (var lo2 = 3; lo2 <= E.MAX_STRAIGHT_RANK - 2; lo2++) {
      for (var k2 = 3; lo2 + k2 - 1 <= E.MAX_STRAIGHT_RANK; k2++) {
        var ok2 = true, sp = [];
        for (var b = 0; b < k2; b++) {
          if (!cnt[lo2 + b] || cnt[lo2 + b] < 2) { ok2 = false; break; }
          sp.push(lo2 + b, lo2 + b);
        }
        if (!ok2) break;
        add(sp);
      }
    }

    // 三带一 / 三带二（主体 = 单张三点数；带牌全枚举）
    for (i = 0; i < keys.length; i++) {
      r = keys[i];
      if (cnt[r] < 3) continue;
      var rest1 = {};
      for (var q1 in cnt) if (+q1 !== r) rest1[q1] = cnt[q1];
      var bodies = [[r, r, r]];
      if (cnt[r] === 4) bodies.push([r, r, r, r]);

      // 三带一：带上任意 1 张
      var w1 = combos(rest1, 1);
      for (var v1 = 0; v1 < w1.length; v1++) add([r, r, r].concat(w1[v1]));

      // 三带二：带一个对子
      var rk1 = rankKeys(rest1);
      for (var p1 = 0; p1 < rk1.length; p1++) {
        if (rest1[rk1[p1]] >= 2) add([r, r, r, rk1[p1], rk1[p1]]);
      }

      // 四带二 / 四带两对
      if (cnt[r] === 4) {
        var w2 = combos(rest1, 2);
        for (var v2 = 0; v2 < w2.length; v2++) add([r, r, r, r].concat(w2[v2]));
        // 四带两对
        var pairs = [];
        for (var p2 = 0; p2 < rk1.length; p2++) if (rest1[rk1[p2]] >= 2) pairs.push(rk1[p2]);
        for (var x = 0; x < pairs.length; x++) {
          for (var y = x + 1; y < pairs.length; y++) {
            add([r, r, r, r, pairs[x], pairs[x], pairs[y], pairs[y]]);
          }
        }
      }
    }

    // 飞机（两连三张起）带单 / 带对
    for (var lo3 = 3; lo3 <= E.MAX_STRAIGHT_RANK - 1; lo3++) {
      for (var k3 = 2; lo3 + k3 - 1 <= E.MAX_STRAIGHT_RANK; k3++) {
        var ok3 = true, plane = [], body = [];
        for (var c = 0; c < k3; c++) {
          var rr = lo3 + c;
          if (!cnt[rr] || cnt[rr] < 3) { ok3 = false; break; }
          plane.push(rr, rr, rr);
          body.push(rr);
        }
        if (!ok3) break;
        add(plane);

        var rest3 = {};
        for (var q3 in cnt) if (body.indexOf(+q3) < 0) rest3[q3] = cnt[q3];
        // 带单：k3 张
        var wingsS = combos(rest3, k3, 60);
        for (var ws = 0; ws < wingsS.length; ws++) add(plane.concat(wingsS[ws]));
        // 带对：k3 个对子
        var pr3 = [];
        for (var p3 in rest3) if (rest3[p3] >= 2) pr3.push(+p3);
        pr3.sort(asc);
        (function pickPairs(start, left, acc) {
          if (left === 0) { add(plane.concat(acc)); return; }
          for (var m = start; m <= pr3.length - left; m++) {
            acc.push(pr3[m], pr3[m]);
            pickPairs(m + 1, left - 1, acc);
            acc.pop(); acc.pop();
          }
        })(0, k3, []);
      }
    }

    return out;
  }

  /* 走法生成入口：手牌多就用简化版，避免组合爆炸 */
  function gen(hand, lastInfo) {
    if (hand.length > 12) return M.genMoves(hand, lastInfo).map(function (m) { return m.ranks; });
    return genAll(hand, lastInfo);
  }

  /* ---------------- 静态估值（搜到深度上限时用） ---------------- */

  function leafValue(hs, landlord) {
    var lh = E.splitHand(hs[landlord]).length;
    var fh = 99, i;
    for (i = 0; i < 3; i++) {
      if (i === landlord) continue;
      var h = E.splitHand(hs[i]).length;
      if (hs[i].length && h < fh) fh = h;
    }
    if (fh === 99) return 1;
    var d = fh - lh;
    if (d > 4) d = 4;
    if (d < -4) d = -4;
    return d / 5;          // ±0.8 以内，保证不会盖过真实的 ±1
  }

  /* ---------------- 走法缓存 ----------------
   * 搜索里同一副手牌会被反复问到（不同出牌顺序到达同一局面），
   * 没有缓存时 genAll 的枚举成本比搜索本身还高。
   * 缓存跨样本共享：PIMC 的 20 局牌型高度相似，命中率很高。
   */
  var gcache = {};
  var gcacheN = 0;
  var GCACHE_MAX = 6000;

  function handKey(hand) {
    var cnt = E.countMap(hand), out = '', r;
    for (r = 3; r <= 17; r++) out += (cnt[r] || 0);
    return out;
  }

  function moveOrder(moves) {
    return moves.slice().sort(function (a, b) {
      if (a.length !== b.length) return b.length - a.length;   // 出得多先搜，容易走完
      var ma = a[0], mb = b[0], i;
      for (i = 0; i < a.length; i++) if (a[i] < ma) ma = a[i];
      for (i = 0; i < b.length; i++) if (b[i] < mb) mb = b[i];
      return mb - ma;                                          // 点数小先搜，留大牌
    });
  }

  function genCached(hand, lastInfo) {
    var k = handKey(hand) + '|' +
      (lastInfo ? (lastInfo.t + ',' + lastInfo.main + ',' + lastInfo.len) : '-');
    var hit = gcache[k];
    if (hit) return hit;
    var out = moveOrder(gen(hand, lastInfo));
    if (gcacheN >= GCACHE_MAX) { gcache = {}; gcacheN = 0; }
    gcache[k] = out;
    gcacheN++;
    return out;
  }

  /* ---------------- 完全信息 α-β ----------------
   * o: { hands:[h0,h1,h2], landlord, turn, lastPlay, lastSeat, maxNodes, maxDepth, deadline }
   * 返回地主视角：+1 地主赢，-1 农民赢
   *
   * 三个关键剪枝，缺一个都会在 12 张残局里跑满预算还没结果：
   *   1. 能一手走完 → 直接返回，不用展开
   *   2. 走法排序（出得多、点数小优先）+ 每层分支上限
   *   3. 置换表：同一局面只解一次
   */
  function solve(o) {
    var hs = [o.hands[0].slice(), o.hands[1].slice(), o.hands[2].slice()];
    var landlord = o.landlord;
    var nodes = 0;
    var maxNodes = o.maxNodes || DEFAULTS.maxNodes;
    var maxDepth = o.maxDepth || DEFAULTS.maxDepth;
    var branch = o.branch || DEFAULTS.branch;
    var deadline = o.deadline || 0;
    var aborted = false;
    var tt = {};

    function dfs(turn, lp, ls, depth, alpha, beta) {
      if (++nodes > maxNodes) { aborted = true; return 0; }
      if (deadline && (nodes & 63) === 0 && Date.now() > deadline) { aborted = true; return 0; }
      if (depth > maxDepth) return leafValue(hs, landlord);

      var free = (ls === null || ls === turn);
      var lastInfo = free ? null : E.classify(lp);
      var isMax = (turn === landlord);

      /* 置换表：只在「完全确定」时命中，避免把剪枝边界当成真值 */
      var key = handKey(hs[0]) + handKey(hs[1]) + handKey(hs[2]) + '|' + turn + '|' +
        (free ? '-' : (lastInfo ? lastInfo.t + ',' + lastInfo.main + ',' + lastInfo.len : '?'));
      var hit = tt[key];
      if (hit !== undefined) return hit;

      var moves = genCached(hs[turn], lastInfo);
      if (!moves.length) {
        if (!hs[turn].length) return isMax ? 1 : -1;
        if (free) return leafValue(hs, landlord);
        return dfs((turn + 1) % 3, lp, ls, depth + 1, alpha, beta);
      }

      /* 能一手走完就别展开 */
      for (var z = 0; z < moves.length; z++) {
        if (moves[z].length === hs[turn].length) {
          return isMax ? 1 : -1;
        }
      }

      var best = isMax ? -2 : 2;
      var lim = moves.length < branch ? moves.length : branch;
      var i, h, v, ranks;

      if (isMax) {
        for (i = 0; i < lim; i++) {
          ranks = moves[i];
          h = hs[turn];
          hs[turn] = minus(h, ranks);
          v = hs[turn].length ? dfs((turn + 1) % 3, ranks, turn, depth + 1, alpha, beta)
            : (turn === landlord ? 1 : -1);
          hs[turn] = h;
          if (aborted) return best;
          if (v > best) best = v;
          if (best > alpha) alpha = best;
          if (alpha >= beta) break;
        }
        if (!free && alpha < beta) {
          v = dfs((turn + 1) % 3, lp, ls, depth + 1, alpha, beta);
          if (!aborted && v > best) best = v;
        }
      } else {
        for (i = 0; i < lim; i++) {
          ranks = moves[i];
          h = hs[turn];
          hs[turn] = minus(h, ranks);
          v = hs[turn].length ? dfs((turn + 1) % 3, ranks, turn, depth + 1, alpha, beta)
            : (turn === landlord ? 1 : -1);
          hs[turn] = h;
          if (aborted) return best;
          if (v < best) best = v;
          if (best < beta) beta = best;
          if (alpha >= beta) break;
        }
        if (!free && alpha < beta) {
          v = dfs((turn + 1) % 3, lp, ls, depth + 1, alpha, beta);
          if (!aborted && v < best) best = v;
        }
      }

      /* 完全搜完才写表：被剪枝的节点值只是边界，不是真值 */
      if (!aborted && best > alpha && best < beta) tt[key] = best;
      return best;
    }

    var val = dfs(o.turn, o.lastPlay || [], o.lastSeat === undefined ? null : o.lastSeat, 0, -2, 2);
    return { value: val, nodes: nodes, aborted: aborted };
  }

  /* ---------------- PIMC 抽样 ---------------- */

  /* 抽样用的随机源。离线 A/B 要拿同一批牌对比两种策略，
   * 所以随机必须可注入；线上不注入就是 Math.random。 */
  var rnd = Math.random;
  function setRandom(f) { rnd = (typeof f === 'function') ? f : Math.random; return rnd; }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* 按未见池 + 座位余量，把未知牌随机分给两个对手。
   * known 是「已全明的对手手牌」{seat:[rank...]}（明牌/乱朝/突袭/剩一张明牌）——
   * 必须先落座再从池子里扣掉。否则地主只剩一张小王也会被抽成随便一张小牌，
   * 精算就会得出「过牌也能赢」，实战里过牌等于送地主走完。 */
  function dealOnce(unseen, counts, selfSeat, selfHand, known) {
    var pool = [], r, i;
    for (r in unseen) {
      for (i = 0; i < unseen[r]; i++) pool.push(+r);
    }
    shuffle(pool);

    var hands = [[], [], []], s, k;
    hands[selfSeat] = selfHand.slice();
    if (known) {
      for (s = 0; s < 3; s++) {
        if (s === selfSeat) continue;
        var kn = known[s];
        if (!kn || !kn.length) continue;
        if (kn.length > (counts[s] || 0)) continue;   // 明牌张数比余量还多 → 账本不可信，整段丢掉
        for (k = 0; k < kn.length; k++) {
          var idx = pool.indexOf(kn[k]);
          if (idx < 0) continue;              // 记牌对不上就跳过，绝不硬塞
          pool.splice(idx, 1);
          hands[s].push(kn[k]);
        }
      }
    }
    var cur = 0;
    for (s = 0; s < 3; s++) {
      if (s === selfSeat) continue;
      var want = (counts[s] || 0) - hands[s].length;
      for (k = 0; k < want && cur < pool.length; k++) hands[s].push(pool[cur++]);
    }
    return hands;
  }

  /* 粗筛：只算「这手能把手数压多少」，比完整的 PIMC 便宜两个数量级 */
  function quickScore(hand, ranks) {
    var after = minus(hand, ranks);
    if (!after.length) return 1e6;
    var hc = E.splitHand(hand).length, ha = E.splitHand(after).length;
    var info = E.classify(ranks);
    return (hc - ha) * 100 + ranks.length * 4 - (info ? info.main : 0) * 2;
  }

  /* ---------------- 给候选打分 ---------------- */

  /* state：policy 的入参（hand/lastPlay/lastSeat/counts/candidates/canPass/mem）
   * 返回 { ok, best, ranking:[{index, win, nodes}], nodes, aborted, ms }
   *   win = 我所在阵营的期望收益（-1..1），换算成 0..100 的百分比更好读
   */
  function rankCandidates(state, opts) {
    var t0 = Date.now();
    var o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    if (opts) for (k in opts) o[k] = opts[k];

    var mem = state.mem;
    if (!mem || !mem.unseen || !mem.exact) return { ok: false, reason: 'no-exact-mem' };

    var selfSeat = state.selfSeat;
    var landlord = state.landlordSeat;
    if (landlord == null) return { ok: false, reason: 'no-landlord' };

    var sign = (selfSeat === landlord) ? 1 : -1;   // 地主视角 -> 我方视角
    var deadline = t0 + o.budgetMs;

    /* 候选：过牌 + 每个出牌选项 */
    var cands = (state.candidates || []).filter(function (c) { return c && c.ranks && c.ranks.length; });
    if (cands.length > o.candLimit) cands = cands.slice(0, o.candLimit);

    var free = !(state.lastPlay && state.lastPlay.length);
    var optsList = [], passOpt = null, i;
    for (i = 0; i < cands.length; i++) {
      optsList.push({ index: i, pass: false, ranks: cands[i].ranks, q: quickScore(state.hand, cands[i].ranks) });
    }
    if (!free && state.canPass) {
      passOpt = { index: -1, pass: true, ranks: [], q: 0 };
      optsList.push(passOpt);
    }
    if (!optsList.length) return { ok: false, reason: 'no-candidates' };

    /* 粗筛：搜索成本 = 候选数 × 样本数，候选不筛会在 12 张残局里跑满预算。
     * 过牌必须保留 —— “故意不压”经常才是最优，粗筛的启发式看不出来。 */
    /* 规模分档：张数越多，候选也要一起砍 —— 总成本 ≈ 候选数 × 样本数 × 单棵树 */
    var totalLeft0 = (state.counts[0] || 0) + (state.counts[1] || 0) + (state.counts[2] || 0);
    var prefilter = o.prefilter;
    if (o.autoSamples !== false) {
      if (totalLeft0 <= 9) prefilter = 8;
      else if (totalLeft0 <= 13) prefilter = 6;
      else if (totalLeft0 <= 18) prefilter = 5;
      else prefilter = 4;
    }

    var dropped = 0;
    if (optsList.length > prefilter) {
      var room = prefilter - (passOpt ? 1 : 0);
      var keep = optsList.filter(function (x) { return !x.pass; })
        .sort(function (a, b) { return b.q - a.q; })
        .slice(0, room);
      if (passOpt) keep.push(passOpt);
      dropped = optsList.length - keep.length;
      optsList = keep;
    }

    /* 样本数 / 深度 / 分支按局面规模自适应：张数越少越敢多抽。
     * 实测：9 张 4 候选 × 20 样本 ≈ 20ms；12 张每次 solve 的节点数翻五倍，
     * 只能抽 6 局（≈40ms）。宁可少抽几次也不要撞预算——撞了整手就得放弃，
     * 退回线性评分，等于白算一遍。
     *
     * 19 张以上这一档**单轮本来就贵**：4 候选 × 分支 8 × 深度 10 一轮 300ms+，
     * 一轮跑不完 = 一次结论都拿不到（doneRounds<2 直接作废），白烧整份预算。
     * 所以宽局面换的是「能出结论」而不是「搜得更深」。
     *
     * 这一档调过两轮，数据都在（每格 60 局面，bench_newgates.js）：
     *   3 样本 / depth9 / branch6 / nodes20k → p90 221ms、max 490ms、撞预算 5%、出结论 95%
     *   2 样本 / depth8 / branch5 / nodes15k → p90  82ms、max 288ms、撞预算 0、出结论 100%
     * 2 样本是「至少两轮」的下限，方差大但胜过整手作废。A/B 上降样本没有代价
     * （seed1+4：地主 84.25% 对基线 84.79%，z=-0.38），耗时反而从 276.7ms 降到 163.7ms。
     *
     * 注意门槛退回 22 之后，<=24 这一档实际只服务 19-22 张；再宽的档位留着给
     * 以后放宽门槛时用（现在被 shouldSearch 挡在外面，不会走到）。 */
    var nSamples = o.samples, depth = o.maxDepth, branch = o.branch;
    var maxNodes = o.maxNodes;
    var totalLeft = totalLeft0;
    if (o.autoSamples !== false) {          // 扫描脚本用 autoSamples:false 关掉自适应
      if (totalLeft <= 9) { nSamples = Math.max(o.samples, 12); depth = 20; }
      else if (totalLeft <= 13) { nSamples = Math.max(o.samples, 6); depth = 14; }
      else if (totalLeft <= 18) { nSamples = Math.max(o.samples, 4); depth = 12; }
      else if (totalLeft <= 24) { nSamples = Math.min(o.samples, 2); depth = 8; branch = 5; maxNodes = 15000; }
      else { nSamples = Math.min(o.samples, 3); depth = 8; branch = 5; maxNodes = 15000; }
    }

    /* 同一批抽样复用于所有候选，否则比的是噪声 */
    var deals = [];
    for (var d = 0; d < nSamples; d++) {
      deals.push(dealOnce(mem.unseen, state.counts, selfSeat, state.hand, state.known));
    }

    /* 主循环按「轮」推进，一轮 = 同一副抽样下把所有候选各解一次。
     *
     * 旧写法把 deadline 当全局闸：第一个候选若把 350ms 吃光，后面全 abort，
     * 整手作废退回线性 —— 等于白烧 350ms 还慢过不搜。实测 22 张不均匀局面
     * 有 40% 撞这个坑。
     * 现在改成「按轮估时」：一轮跑完知道这轮多贵，下一轮跑不完就收手。
     * 任何时刻手里都是一份**轮数一致**的样本集，少抽几轮只是精度低一点，
     * 不会出现「候选 A 抽了 4 次、候选 B 抽了 2 次」这种不可比的排序。
     * 硬要求是至少 2 轮（1 轮方差太大，靠它排序跟掷骰子差不多）。 */
    var totalNodes = 0, aborted = false;
    var sums = [], doneRounds = 0, roundMs = 0;
    for (var j = 0; j < optsList.length; j++) sums.push(0);

    for (var si = 0; si < deals.length; si++) {
      // 已有至少一轮的结果时，先估下一轮跑不跑得完
      if (doneRounds > 0 && Date.now() + roundMs > deadline) break;

      var base = deals[si];
      var roundSums = [], roundOk = true;
      for (var q0 = 0; q0 < optsList.length; q0++) roundSums.push(0);
      var tRound = Date.now();

      for (var ci = 0; ci < optsList.length; ci++) {
        var op = optsList[ci];
        var hs, turn, lp, ls;
        if (op.pass) {
          hs = [base[0].slice(), base[1].slice(), base[2].slice()];
          turn = (selfSeat + 1) % 3;
          lp = state.lastPlay;
          ls = state.lastSeat;
        } else {
          var after = minus(base[selfSeat], op.ranks);
          hs = [base[0].slice(), base[1].slice(), base[2].slice()];
          hs[selfSeat] = after;
          // 直接走完：这是「我方赢」，跟 sign 无关。sign 只用于把
          // solve 返回的地主视角换算成我方视角，这里根本没经过 solve。
          if (!after.length) { roundSums[ci] += 1; continue; }
          turn = (selfSeat + 1) % 3;
          lp = op.ranks;
          ls = selfSeat;
        }

        var res = solve({
          hands: hs, landlord: landlord, turn: turn,
          lastPlay: lp, lastSeat: ls,
          maxNodes: maxNodes, maxDepth: depth, branch: branch, deadline: deadline
        });
        totalNodes += res.nodes;
        if (res.aborted) { roundOk = false; aborted = true; break; }
        roundSums[ci] += sign * res.value;
      }

      if (!roundOk) break;                  // 半截轮不进账，前面几轮仍然有效
      for (var q1 = 0; q1 < optsList.length; q1++) sums[q1] += roundSums[q1];
      doneRounds++;
      roundMs = Date.now() - tRound;
    }

    /* 连 2 轮都跑不完才放弃。此时给不出任何一致样本，退回线性比乱排强。 */
    if (doneRounds < 2 && nSamples >= 2) {
      return {
        ok: false, reason: 'budget', nodes: totalNodes, samples: doneRounds,
        ms: Date.now() - t0, aborted: aborted
      };
    }
    if (doneRounds < 1) doneRounds = Math.max(1, doneRounds);

    var ranking = [];
    for (var q = 0; q < optsList.length; q++) {
      ranking.push({
        index: optsList[q].index,
        pass: !!optsList[q].pass,
        ranks: optsList[q].ranks,
        value: sums[q] / doneRounds,
        win: (sums[q] / doneRounds + 1) / 2
      });
    }
    ranking.sort(function (a, b) { return b.value - a.value; });

    return {
      ok: true, best: ranking[0], ranking: ranking,
      nodes: totalNodes, samples: doneRounds, sampled: doneRounds, plan: nSamples,
      dropped: dropped, ms: Date.now() - t0, deadlineHit: Date.now() >= deadline
    };
  }

  return {
    DEFAULTS: DEFAULTS,
    genAll: genAll, solve: solve, dealOnce: dealOnce, setRandom: setRandom,
    rankCandidates: rankCandidates, leafValue: leafValue
  };
})(XCPokerEngine,XCPokerMoves);
var XCPokerPolicy=(function (E, S) {
  'use strict';

  var TYPE = E.TYPE;

  /* ---------------- NN 接管（0.3.99 MVP） ----------------
   *
   * 只在 node 下可选加载：浏览器里 `require` / `process` 都不存在，
   * 这一整块直接跳过，油猴脚本行为逐位不变。
   *
   * 开关（环境变量）：
   *   NN=1              加载网络并接管决策
   *   NN_TRAIN=1        训练模式（ε 探索 + 收样本），隐含 NN=1
   *   NN_WEIGHT=path    读权重（缺省用固定种子随机初始化）
   *   NN_SEED=n         初始种子
   *
   * 为什么要一个「接管」而不是一个新 policy 文件：sim.js / 线上 autoplay 都只认
   * policy.decide 这一个入口。注入在这里，所有口径（mirror / greedy / 技能层 /
   * 统计）一行都不用改，A/B 的两侧才可比。 */
  var NN = null;
  try {
    if (typeof require === 'function' && typeof module === 'object' && typeof process !== 'undefined') {
      if (process.env.NN === '1' || process.env.NN_TRAIN === '1') {
        NN = require('./nn');
        NN.initWeights(parseInt(process.env.NN_SEED || '7', 10));
        if (process.env.NN_WEIGHT) NN.load(process.env.NN_WEIGHT);
        NN.model.on = true;
        NN.model.train = process.env.NN_TRAIN === '1';
        NN.model.distill = process.env.NN_DISTILL === '1';
        /* 训练强度三项都能从环境变量压：v2 用默认值（每 4 局 2 batch）
         * 跑 20 万局只有 10 万次更新，482 万样本只过 5.3 遍，明显欠训。 */
        if (process.env.NN_TRAIN_EVERY) NN.model.trainEvery = Math.max(1, parseInt(process.env.NN_TRAIN_EVERY, 10) || 4);
        if (process.env.NN_BATCHES) NN.model.batchesPerStep = Math.max(1, parseInt(process.env.NN_BATCHES, 10) || 2);
        if (process.env.NN_LR) NN.model.lr = parseFloat(process.env.NN_LR) || NN.model.lr;
        if (process.env.NN_BATCH) NN.model.batch = Math.max(8, parseInt(process.env.NN_BATCH, 10) || 256);
        if (process.env.NN_SEAT != null && process.env.NN_SEAT !== '') NN.setSeat(process.env.NN_SEAT);
      }
    }
  } catch (e) { NN = null; }

  var W = {
    perHand: 120,      // 每压掉一手（与过牌 0 分基准相比）
    playMore: 4,       // 一次多出几张的小奖励
    /* 临时牌（苦肉式「摸 2 张，本手没出就弃」）打出去一张的价值。
     * 不打也是弃掉，所以是白赚；但不能给太大 —— 为了用掉它去拆真牌型仍然不划算，
     * 那份损失由 perHand / worseHand 照常计。 */
    tempPlay: 40,
    finish: 100000,    // 出完（这手打完手里一张不剩）
    /* 下一手就出完（0.3.93）。
     *
     * 旧版只有 finish 认「这一手出完」，打完还剩一手的一律按普通出牌算 ——
     * 于是「炸弹 + 一组牌」跟牌时，炸弹被 bombUse(-450) 罚成 −354 分，直接 pass。
     * 实测（hand=2222+33，地主出单 9、剩 3 张）：出炸 −354 → pass，然后地主二连带完。
     * 用户反馈「手里剩炸弹和一组牌，明显能出完的残局也是 pass」就是这一条。
     *
     * 炸弹版给到接近 finish：出炸之后对手压不住（除非更大的炸弹/王炸），
     * 牌权必然还在我手上，下一手出完即赢 —— 这不是「有进展」，是「已经赢了」。
     * 非炸弹版只给 600：下一手还得重新抢牌权，不能当胜势。 */
    finishNext: 90000,          // 炸完剩一手（牌权必然还在）
    finishNextSoft: 600,        // 出普通牌后剩一手（还要再抢一次牌权）
    highKeep: 30,      // 大牌保留的增量价值（王3 2×2 A×1）
    bombDanger: 300,   // 危险局面（对手<=2张）用炸
    bombUse: -450,     // 非危险用炸
    breakBomb: -500,   // 拆炸弹
    takeLead: 230,     // 跟对手牌、抢回出牌权
    blockOne: 380,     // 拦住仅剩 1 张的对手
    feedTeam: -900,    // 压队友（「让」的代价）
    /* 0.3.99：**地主在我下家**时单独一套价 —— 这个座次下我过牌，
     * 队友刚出的牌原样摊到地主面前，他能便宜顺牌。
     * null = 跟随 feedTeam（行为不变）；设成更大的数就是「下家是地主时更敢接」。
     * 为什么不能直接放松 feedTeam：实测两个口径严格反向 ——
     * 对贪心队友，feedTeam=0 让农民 +4.7pp；对 policy 队友，同样改成 0 掉 3.8pp。
     * 说明「该不该压队友」取决于队友强度，一个常数无解；
     * 但「下家是地主」是座次事实，跟队友强弱无关，可以单独定价。 */
    feedTeamNext: null,
    /* 0.3.91：让 / 接管从常量改成状态函数（见 teamDefer）。
     * feedTake 是「我手更短、该我来跑」时的正收益 —— 不是压队友的奖励，
     * 而是抵消 feedTeam 的同一笔钱：接管只是从 −900 回到 0 附近还太保守，
     * 因为「我把牌权从不会喂牌的队友手里拿回来」本身就值一点分。
     * 消融：POKER_W='{"feedTake":0}' 退回「只取消惩罚」。 */
    feedTake: 120,
    /* 唯一该压队友的场景：地主就坐在我下家，且他一手就能走完。
     * 这时过牌等于把队友的牌直接摊到地主面前（顺序：上家队友 → 我 → 地主），
     * 必须自己接过来。score 要压过 feedTeam(-900) 和拆炸弹(-500) 的余量。 */
    giftBlock: 2400,   // 卡住下家地主的正收益
    giftDump: -1400,   // 明知下家地主能一手走完，还把牌让过去
    giftGate: 0.2,     // 触发门槛：地主一手走完的概率
    /* 0.3.94：地主报单（lc===1）时，「我这手比队友那手安全多少」的触发门槛。
     * 0.2 ≈ 未见池里两个点数档的差距（4/34 ≈ 0.12/档）—— 只压高一档不算“更安全”，
     * 压到 A/2/王 这一档才算。低于它就别为了“稍微安全点”去消耗自己的大牌。 */
    giftCut: 0.2,
    oppOne: -380,      // 自由出牌时给报单对手送单张
    oppMulti: 140,     // 对手剩 2 张内时出多张更安全
    lowFirst: 2,       // 主点数每点扣分（越小越优先出）
    worseHand: -90,    // 每拆散一手
    // 记牌 2.0：同牌型里大于 main 的点数对手已凑不出能压的组合，牌权基本稳住。
    // 60 是实测甜点：低于“省一张大牌”的边际价值(highKeep 30/张)，只微调不诱导乱出大牌；
    // 调到 150 地主直接掉 8 个点，45 以下则被其他项淹没，等于没开。
    unbeatable: 60,
    passBase: 0        // 过牌基准分
  };

  /* 全牌池：3..15 各 4 张，16/17 各 1 张 */
  function fullDeck() {
    var d = [];
    for (var r = 3; r <= 15; r++) for (var i = 0; i < 4; i++) d.push(r);
    d.push(16); d.push(17);
    return d;
  }

  /* 未见牌 = 全牌池 - 自己手牌 - 已出 - 明底牌
   * 注意：这里是 1.0 的简化版（只看调用方传入的 played，通常是桌面当前这一手），
   * 已被 memory.js 的 unseen 取代，保留仅供旧用例与离线脚本调用。
   * 语义也不同：这里把底牌当“已知”扣掉，而底牌其实在地主手里，是能压我的牌。 */
  function unseen(state) {
    var pool = fullDeck();
    var sub = function (arr) {
      if (!arr) return;
      for (var i = 0; i < arr.length; i++) {
        var idx = pool.indexOf(arr[i]);
        if (idx >= 0) pool.splice(idx, 1);
      }
    };
    sub(state.hand);
    sub(state.played);
    if (state.bottom && state.bottom.length) sub(state.bottom.slice(0, 3));
    return pool;
  }

  function handMinus(hand, cards) {
    var pool = hand.slice();
    for (var i = 0; i < cards.length; i++) {
      var idx = pool.indexOf(cards[i]);
      if (idx >= 0) pool.splice(idx, 1);
    }
    return pool;
  }

  function highValue(ranks) {
    var v = 0;
    for (var i = 0; i < ranks.length; i++) {
      var r = ranks[i];
      if (r === 17 || r === 16) v += 3;
      else if (r === 15) v += 2;
      else if (r === 14) v += 1;
    }
    return v;
  }

  /* 出牌是否拆了自己的炸弹/王炸（四张只出 1~3 张，或单出王） */
  function breaksBomb(hand, cards) {
    var hc = E.countMap(hand), cc = E.countMap(cards), hit = 0;
    for (var r in cc) {
      if (hc[r] === 4 && cc[r] < 4) hit++;
    }
    // 单出大小王（拆王炸）
    var usedSJ = (cc[16] || 0) > 0, usedBJ = (cc[17] || 0) > 0;
    if (usedSJ !== usedBJ && hc[16] && hc[17]) hit++;
    return hit;
  }

  /* 这手牌是否把「手里成型的炸弹」整副当带牌用掉了（四带二 / 四带两对）。
   * 跟 breaksBomb 是互补的两个盲区：breaksBomb 只管「出 1~3 张」，
   * 这里管「四张全出但牌型不是炸」。两边都漏掉的话，炸弹就等于免费蒸发。 */
  function consumesQuad(hand, ranks, info) {
    if (!info || (info.t !== TYPE.FOUR2 && info.t !== TYPE.FOUR2P)) return 0;
    var hc = E.countMap(hand), cc = E.countMap(ranks), hit = 0;
    for (var r in cc) if (hc[r] === 4 && cc[r] === 4) hit++;
    return hit;
  }

  function isLandlord(state, seat) {
    return seat === state.landlordSeat;
  }

  function isTeammate(state, seat) {
    if (seat == null || seat === state.selfSeat) return false;
    return !isLandlord(state, state.selfSeat) && !isLandlord(state, seat);
  }

  /* 对手里剩牌最少的那家 */
  function minOpponentCount(state) {
    var best = 99;
    for (var s in state.counts) {
      if (+s === state.selfSeat) continue;
      if (isTeammate(state, +s)) continue;
      var c = state.counts[s];
      if (c > 0 && c < best) best = c;
    }
    return best;
  }

  /* 队友还剩几张（农民视角；地主视角恒为 0，走不到 teamDefer） */
  function teammateCount(state) {
    for (var s in state.counts) {
      if (!isTeammate(state, +s)) continue;
      var c = state.counts[s];
      if (c > 0) return c;
    }
    return 0;
  }

  /* 队友正在冲刺（≤2 张）且此刻牌权在他手上 —— 这种局面农民该让，不该抢着自己跑。
   * 「下一手就出完」的加分要按这条排除，否则会把队友的必胜局抢回来重打。 */
  function teamClosing(state) {
    if (!state.lastPlay || !state.lastPlay.length) return false;
    if (!isTeammate(state, state.lastSeat)) return false;
    var tc = teammateCount(state);
    return tc > 0 && tc <= 2;
  }

  /* ---------- 队友的牌：让 / 接管（0.3.91） ----------
   *
   * 旧行为是一律 `feedTeam = -900`，等于「队友一出牌我就让」。trace
   * （400 局 / 6711 决策）里「队友刚出过」占农民决策的 41.4%，其中 98.6% 一律 pass
   * —— 不管队友还剩 12 张，也不管我自己只剩 4 张还握着大牌。
   * `mixed + farmer`（我 policy、地主 policy、队友贪心）只有 27.5%/23.3%，
   * 换成两个农民都是 policy（mirror）就回到 43.2%：**一个贪心队友 ≈ −18pp**。
   *
   * 农民的胜负规则是「任一农民走完即赢」，所以牌权该给**手更短的那个**：
   *   tc <= 2          队友在冲刺            → 让（打断等于自己拆胜局）
   *   mc <  tc         我手更短              → 接管（队友不会喂我，等他的牌权没有意义）
   *   其余（我更长/一样长）→ 让
   * 接管的硬门槛：这手不能把牌型拆散（hcAfter > hcBefore 就不接管）——
   * 为抢牌权先拆自己的顺子，是拿确定损失换不确定的节奏。
   *
   * MODE 只给离线 A/B 用（sim 的 POKER_TEAM），线上恒为默认值：
   *   0 老行为（常量让）  1 我短就接管  2 只在残局（我 ≤4 张）接管
   * 实测（NO_SEARCH 大样本，2 万局 × 2 种子，同一批牌）：
   *   mixed/farmer 24.39% → 26.62%（+2.23pp, z=7.24，逐种子 +2.33/+2.14）
   *   mirror/farmer 40.70% → 43.01%（+2.31pp, z=6.63，逐种子 +2.34/+2.28）
   * 两种队友强度同幅度提升 —— 说明这不是「弱队友专用」的补丁，而是把牌权错配修掉了。
   * 但触发率很低（0.78% 的决策），别指望它解决 18pp 的队友质量差：
   * 那 18pp 是「policy 队友会喂牌/会挡牌」的结构性差异，单条本地规则追不回来。
   * mode 2（只在 ≤4 张时接管）实测等于没开（20000 局与基线逐局一致），已弃用。
   */
  /* 接管之后我还控不控得住牌权：手里还有 2/王或炸弹才算。
   * 只看「手更短」不够 —— 手牌 [3, A] 这种残局，拿 A 压掉队友的 K 之后
   * 只剩一张 3，牌权必然立刻还回去，等于白送一张 A（实测这条把「过队友的 K」
   * 从 pass 改成了 play，打出 186 分，是纯亏）。 */
  function hasControl(hand) {
    var cm = E.countMap(hand);
    for (var r in cm) {
      if (+r >= 15) return true;      // 2 / 小王 / 大王
      if (cm[r] === 4) return true;   // 炸弹
    }
    return false;
  }

  var TEAM_MODE = 1;

  function teamDefer(state, hcBefore, hcAfter, after) {
    /* 下家是地主 → 走 feedTeamNext 那套价；队友报单那两条保持原值（队友快赢必须让） */
    var nextLd = (W.feedTeamNext != null) && landlordNext(state);
    var base = nextLd ? W.feedTeamNext : W.feedTeam;
    if (TEAM_MODE === 0) return { s: base, why: '让队友走' };
    var tc = teammateCount(state);
    var mc = state.hand ? state.hand.length : 0;
    if (tc <= 0) return { s: base, why: '让队友走' };
    if (tc <= 2) return { s: W.feedTeam, why: '队友报单·让' };
    var canTake = mc < tc && hcAfter <= hcBefore && hasControl(after || []);
    if (canTake && TEAM_MODE === 2) canTake = mc <= 4;
    if (canTake) return { s: W.feedTake, why: '我手更短·接管' };
    return { s: base, why: nextLd ? '让队友走（下家是地主，已折价）' : '让队友走' };
  }

  /* 是否处在“必须压”的危险局面 */
  function danger(state) {
    return minOpponentCount(state) <= 2;
  }

  /* ---------- 下家地主卡牌 ----------
   *
   * 出牌顺序是 (seat + 1) % 3，所以「上家队友」必然等价于「地主在我下家」。
   * 这种座次下我过牌，等于把队友刚出的小牌原样摊到地主面前：他只要压得动
   * 并且压完就走完，一局就没了 —— 我手里明明有大王也轮不到出。
   * 实战两例（都是这个座次）：
   *   队友出对 3，我过牌，地主对 A 一手走完；
   *   地主剩一张明牌小王，队友打单张，我过牌、手里大王没出，地主小王走完。
   *
   * 所以给「压队友」开一个精确的例外：不是「队友的牌不能压」，而是
   * 「不能让下家地主一手走完」。判据是概率不是规则 —— 地主余牌未知时
   * 用未见池估算「他这手能压过并出完」的概率，超过门槛才动手。
   */

  /* 地主是不是紧挨着我的下家 */
  function landlordNext(state) {
    if (state.landlordSeat == null || state.selfSeat == null) return false;
    return ((state.selfSeat + 1) % 3) === state.landlordSeat;
  }

  /* 该座位全明的牌（服务端 visibleHand：明牌/乱朝/突袭）。
   * 只有明牌张数 == 余量时才算确定信息，否则只当参考，不能拿去算概率。 */
  function knownHand(state, seat) {
    var kn = state.known && state.known[seat];
    var c = state.counts && state.counts[seat];
    if (!kn || !kn.length || typeof c !== 'number' || !c) return null;
    if (kn.length !== c) return null;
    return kn.slice();
  }

  /* 这手牌能否一手压过 info 并出完 */
  function canFinishOver(hand, info) {
    if (!hand || !hand.length) return false;
    var hi = E.classify(hand);
    return !!(hi && E.beats(hi, info || null));
  }

  /* 下家地主「一手走完」的概率。全明 → 0/1；未知 → 按未见池估。
   * 只考虑一手就能出完的牌型：1 张只能单张、2 张只能对子/王炸、3 张只能三张。
   * 更长的牌型（顺子/飞机）留给残局精算，线性层不猜。 */
  function finishOdds(state, info) {
    var seat = state.landlordSeat;
    if (seat == null || !state.counts) return 0;
    var lc = state.counts[seat] || 0;
    if (!lc || lc > 3) return 0;
    if (!info) return 1;                       // 自由出牌，出完即赢
    var known = knownHand(state, seat);
    if (known) return canFinishOver(known, info) ? 1 : 0;
    var u = state.mem && state.mem.unseen, r, i;
    if (!u) {
      /* 没记牌器就退回 1.0 的现场估算（全牌池 - 我的手牌 - 桌面已出），
       * 会把队友的牌也算进对手池，偏保守 —— 宁可多卡一手，也别放跑地主。 */
      u = {};
      var pool = unseen(state);
      for (i = 0; i < pool.length; i++) u[pool[i]] = (u[pool[i]] || 0) + 1;
    }
    var U = 0;
    for (r = 3; r <= 17; r++) U += (u[r] || 0);
    if (U <= 1) return 0;
    var sum = 0, k;
    if (lc === 1) {
      if (info.t !== TYPE.SINGLE) return 0;
      for (r = info.main + 1; r <= 17; r++) sum += (u[r] || 0);
      return sum / U;
    }
    if (lc === 2) {
      if (info.t !== TYPE.PAIR) return 0;
      for (r = info.main + 1; r <= 15; r++) { k = u[r] || 0; sum += k * (k - 1); }
      if (u[16] && u[17]) sum += 2;             // 王炸也是一手走完
      return Math.min(1, sum / (U * (U - 1)));
    }
    /* lc === 3：只有三张能一手走完 */
    if (info.t !== TYPE.TRIPLE) return 0;
    for (r = info.main + 1; r <= 15; r++) {
      k = u[r] || 0;
      sum += k * (k - 1) * (k - 2);
    }
    return Math.min(1, sum / (U * (U - 1) * (U - 2)));
  }

  /* 是否进入「不能让下家地主过手」的警戒：只有跟队友的牌时才用 */
  function giftWatch(state) {
    if (!landlordNext(state)) return false;
    var lc = state.counts ? (state.counts[state.landlordSeat] || 0) : 0;
    return lc > 0 && lc <= 3;
  }

  /* 报单对手手里那一张「压得住 rank」的概率。
   * 有记牌器时用未见池（精确），没有就退回全牌池减我的手牌（偏保守）。
   * 只给「自由出牌出单张」定价用，不进概率模型。 */
  function singleRisk(state, rank) {
    var r, U = 0, over = 0, u = state.mem && state.mem.unseen;
    if (u) {
      for (r = 3; r <= 17; r++) { U += (u[r] || 0); if (r > rank) over += (u[r] || 0); }
    } else {
      var pool = unseen(state);
      for (var i = 0; i < pool.length; i++) { U++; if (pool[i] > rank) over++; }
    }
    return U > 0 ? over / U : 0;
  }

  function describe(cand) {
    var info = cand.info || E.classify(cand.ranks);
    if (!info) return cand.ranks.join(',');
    return (E.TYPE_CN[info.t] || info.t) + '(' + info.main + ')×' + info.len;
  }

  /* ---------- 记牌 2.0 ---------- */

  /* 对手是否还藏得住炸弹（四张同点全未见，或双王都在） */
  function bombRiskMem(mem) {
    var u = mem.unseen;
    if (u[16] > 0 && u[17] > 0) return true;
    for (var r = 3; r <= 15; r++) if (u[r] === 4) return true;
    return false;
  }

  /* 同牌型里，比 main 大的点数对手凑不出能压的张数组合
   * 只处理单/对/三这三类：顺子、连对、飞机的组合可行性判断成本高且容易误判 */
  function unbeatableByMem(mem, info) {
    if (!info || E.isBomb(info)) return false;
    var need;
    if (info.t === TYPE.SINGLE) need = 1;
    else if (info.t === TYPE.PAIR) need = 2;
    else if (info.t === TYPE.TRIPLE || info.t === TYPE.TRIPLE1 || info.t === TYPE.TRIPLE2) need = 3;
    else return false;
    if (info.main >= 17) return true;
    var u = mem.unseen;
    for (var r = info.main + 1; r <= 17; r++) {
      if ((u[r] || 0) >= need) return false;
    }
    return !bombRiskMem(mem);
  }

  /* 把「临时牌」从手牌副本里扣掉：这些牌本手不出就会离开手牌，不能拿来当
   * 下一手的结构。「弃空手牌不算赢」是既有规则，这里最多扣到剩 1 张。 */
  function dropTemps(hand, ranks) {
    var h = hand.slice();
    for (var i = 0; i < ranks.length; i++) {
      if (h.length <= 1) break;
      var ix = h.indexOf(ranks[i]);
      if (ix >= 0) h.splice(ix, 1);
    }
    return h;
  }

  function evaluate(state, cand) {
    var after = handMinus(state.hand, cand.ranks);
    /* 13 连营 的候选是 4 张牌按 5 张顺子定级、24 奇谋 是更小点数，info 由候选自带 */
    var info = cand.info || E.classify(cand.ranks);
    var reason = [];
    var s = 0;

    // 1. 出完就是最终目标
    if (!after.length) return { score: W.finish, reason: '一手走完' };

    /* 1b. 临时牌（苦肉式「摸 2 张，本手没出就弃」）。
     *
     * state.temp 由调用方给：模拟器拿得到，线上目前拿不到，所以这是**可选**信息。
     * 缺省时 baseHand/evalAfter 逐位等于 state.hand/after，行为与加这段之前完全一致。
     *
     * 为什么必须扣掉：临时牌会进 splitHand 的牌型结构，于是 policy 以为「这手压掉了
     * 2 手」，实际弃掉临时牌之后一手都没压掉。实测（_ab/mono_probe.js，2000 样本）：
     *   30.1% 的决策「自估手数 < 真实手数」，平均乐观 0.19 手；
     *   40.0% 的决策把真实手牌打得更碎（平均 +0.32 手）；
     *   65.2% 的决策直接把临时牌打出去撑牌型。
     * 苦肉在 A/B 里 −11.8pp 主要就是这笔账，不是技能本身弱。
     *
     * 反过来说：线上 12-14 有 4.2% 的决策手牌超过初始张数（农民最高 21、地主 22），
     * 那些是真牌，不受这条影响；只有「摸完要弃」的技能才需要 temp。 */
    var baseHand = state.hand, evalAfter = after, tempUsed = 0;
    if (state.temp && state.temp.length) {
      var tmp = state.temp.slice();
      for (var ti = 0; ti < cand.ranks.length; ti++) {
        var tx = tmp.indexOf(cand.ranks[ti]);
        if (tx >= 0) { tmp.splice(tx, 1); tempUsed++; }
      }
      evalAfter = dropTemps(after, tmp);
      baseHand = dropTemps(state.hand, state.temp);
      if (tempUsed) { s += tempUsed * W.tempPlay; reason.push('用掉临时牌×' + tempUsed); }
    }

    // 2. 相对增量：这手把剩余手数压下去多少
    //    以“过牌 = 0 分”为基准，绝不能用绝对手数，否则牌多时任何出法都是负分
    var hcBefore = E.splitHand(baseHand).length;
    var hcAfter = E.splitHand(evalAfter).length;
    s += (hcBefore - hcAfter) * W.perHand;
    s += cand.ranks.length * W.playMore;

    /* 2b. 打完只剩一手 = 下一手出完就赢（0.3.93）。
     *     炸弹这一手对手压不住，牌权必然还在我手上 → 等价于已经赢了；
     *     普通牌还得重新抢一次牌权，只算进展。
     *     队友报单（≤2 张）时不抢：他出完农民同样赢，没必要替他跑。 */
    if (hcAfter === 1) {
      var closingTeam = teamClosing(state);
      if (info && E.isBomb(info) && !closingTeam) {
        s += W.finishNext;
        reason.push('炸完剩一手·必胜');
      } else if (!closingTeam) {
        s += W.finishNextSoft;
        reason.push('剩一手');
      }
    }

    // 3. 主点数越小越优先（省大牌）
    if (info) s -= info.main * W.lowFirst;

    // 4. 保留大牌（只看增量）
    s += (highValue(evalAfter) - highValue(baseHand)) * W.highKeep;

    // 5. 炸弹：守住 / 该炸才炸
    //    hcAfter===1 时炸完就剩一手，这炸是「必胜手」，不该按「浪费控制牌」罚。
    var wasteBomb = false;
    if (info && E.isBomb(info)) {
      /* 0.3.99：危险局面用炸要看「炸完还剩几手」，不能只看对手余几张。
       *
       * 线上反馈（用户实测）：对方报单（剩 1 张），我手里还有三四张单牌明显打不完，
       * 却直接出炸 —— 纯送分。旧判据 `danger(state) || hcAfter <= 1` 里
       * danger 是「对手 ≤2 张」，跟「我这手出去能不能兑现」完全无关：
       * 炸完剩 2 手以上散牌 = 把牌权还给他一张就能走完，这一炸等于替对手清路。
       *
       * 分档依据是「炸完之后我还能不能主动」：
       *   hcAfter <= 1  炸完一手就走完 —— 必胜手，全额加分（同 finishNext 口径）
       *   hcAfter == 2  还剩两手：对手是单张/对子时仍有机会，给部分分
       *   其余          炸完 ≥3 手散牌，牌权交回去必被反杀，按非危险用炸罚 */
      var lcB = minOpponentCount(state);
      if (hcAfter <= 1) {
        s += W.bombDanger; reason.push('炸完剩一手·必胜');
      } else if (lcB <= 2 && hcAfter === 2) {
        s += Math.round(W.bombDanger * 0.6); reason.push('危险局面用炸（还剩两手）');
      } else {
        s += W.bombUse;
        /* 0.3.99 的 −450 会被第 6 段的 +takeLead(230) +blockOne(380) = +610 抵消，
         * 线上实测（12-15 回放 2081，地主报单 1 张、手 19 张）：炸完剩 8 手仍得 +148
         * 压过三带二 132 → 还是出炸翻倍送分。标 wasteBomb，第 6 段不再给「抢回出牌权/
         * 拦住报单」的加分：这颗炸既守不住也不是必胜手，不能靠那两笔加分洗白。 */
        wasteBomb = true;
        reason.push(lcB <= 2 ? '危险但炸完打不完·留着' : '非危险用炸');
      }
    }
    /* 5b. 把成型的炸弹当带牌用掉（四带二 / 四带两对）—— 这同样是「用炸」，
     * 而且比直接炸更亏：炸是压不动的控制牌，四带二能被更大的四带二反压。
     *
     * 原来这里什么都没扣，是因为想当然地认为 breaksBomb 会兜住 —— 它只判断
     * 「四张只出了 1~3 张」，四带二正好四张全出，在它眼里是「没拆炸弹」。
     * 实测后果（手牌 2222+3+5+77+99+JJ，自由出牌）：
     *   四带二 2222+3+5  = 114 分（= 单出一张 3 的 114 分）
     *   炸弹 2222        = -584 分（非危险用炸 -450）
     * 于是 AI 把「四带二」和「出张垃圾」看成等价，四张 2 就这么被带出去了。 */
    var qb = consumesQuad(state.hand, cand.ranks, info);
    if (qb) {
      if (danger(state)) { s += W.bombDanger; reason.push('危险局面炸弹当带牌'); }
      else { s += W.bombUse; reason.push('把炸弹当带牌用'); }
    }

    var bb = breaksBomb(state.hand, cand.ranks);
    if (bb) { s += W.breakBomb * bb; reason.push('拆炸弹'); }

    // 6. 角色与控场
    var following = !!(state.lastPlay && state.lastPlay.length);
    var mo = minOpponentCount(state);

    if (following) {
      if (isTeammate(state, state.lastSeat)) {
        /* 队友的牌一般让过去：压了等于替地主消耗自己，还抢走队友的牌权。
         * 例外只看一件事 —— 我过牌时下家地主能不能一手走完。 */
        var passOdds = giftWatch(state) ? finishOdds(state, E.classify(state.lastPlay)) : 0;
        if (passOdds >= W.giftGate) {
          var myOdds = finishOdds(state, info);
          /* 地主剩两三张时允许两成以内的风险 —— 那时让过牌的代价是整局，
           * 卡错一手只是多花一对牌。只剩 1 张的走另一套判据（见下）。 */
          var lc = state.counts[state.landlordSeat];
          if (lc === 1) {
            /* 地主报单：任何非单张牌他都压不动（myOdds=0），单张则要算「他那一张
             * 比我这手大」的概率。判据是**我这手把「他立刻走完」的概率降了多少**，
             * 所以这里给连续分而不是二元门槛：
             *   队友出 8、我出 9 → gain≈0.28，出 2 → gain≈0.82；
             *   两者都过线，但 2 该赢 —— 二元 +2400 会让「最便宜那张」胜出（实测出 9）。
             * 0.3.94 之前是「必须压得死死的（myOdds=0）才顶」，于是手里有 2 也不出。 */
            var gain = passOdds - myOdds;
            if (gain >= W.giftCut) {
              s += Math.round(W.giftBlock * Math.min(1, gain));
              reason.push('卡住下家地主');
            } else {
              s += W.giftDump;
              reason.push('让下家地主过手');
            }
          } else if (myOdds <= W.giftGate) {
            s += W.giftBlock;
            reason.push('卡住下家地主');
          } else {
            s += W.giftDump;
            reason.push('让下家地主过手');
          }
        } else {
          /* 让还是接管：由「谁手更短 + 接管后控不控得住」决定，不再无条件 −900（0.3.91） */
          var td = teamDefer(state, hcBefore, hcAfter, after);
          s += td.s;
          reason.push(td.why);
        }
      } else if (!wasteBomb) {
        s += W.takeLead;
        reason.push('抢回出牌权');
        if (mo === 1) { s += W.blockOne; reason.push('拦住报单'); }
      }
    } else {
      /* 自由出牌：别给报单的对手送牌。
       *
       * 旧版是 `mo===1 && 单张 → -380`，对所有单张一视同仁，再叠加 lowFirst
       * （点数越小越优先），于是「我剩 [3, 2]、对手报单」时反而先出 3 ——
       * 实测 3 得 −262、2 得 −346，AI 挑了 3，对手一张 4 直接走完。
       * 用户反馈的「我剩一张 2 一张小牌，牌权先出小牌送对方赢」就是这条。
       *
       * 改成按「他这张压不压得住」定价：能压住 = 送他走，罚满；压不住 = 他不服，
       * 我还能续牌权，不罚。判据用记牌器的未见池估概率，没有记牌器就按全池。 */
      if (mo === 1 && cand.ranks.length === 1) {
        var risk = singleRisk(state, cand.ranks[0]);
        s += Math.round(W.oppOne * risk);
        reason.push(risk >= 0.5 ? '对手报单出小单' : '对手报单·顶大单');
      }
      if (mo <= 2 && cand.ranks.length >= 2) s += W.oppMulti;
    }

    // 7. 把原本的牌型拆散了（手数反而变多）
    if (hcAfter > hcBefore) { s += W.worseHand * (hcAfter - hcBefore); reason.push('拆散牌型'); }

    // 8. 记牌 2.0：只在“同牌型里确实没人压得住”时加分
    //    注意别用“本手点数已绝张”当安全判据 —— 能压我的永远是更大的点数，
    //    跟同点数在不在场上没关系（早期这么写会诱导乱出大牌，实测掉 12 个点）。
    //    只在不拆牌的前提下给分，避免为了安全把对子拆成单张。
    if (state.mem && state.mem.unseen && state.mem.exact && hcAfter <= hcBefore) {
      if (unbeatableByMem(state.mem, info)) {
        s += W.unbeatable;
        reason.push('无人能压');
      }
    }

    return { score: s, reason: reason.join('、') };
  }

  /* ---------- 残局切换 ---------- */

  /* 残局精算的触发门。
   *
   * 原来只有一条「三家合计 ≤ 12」。线上 trace（68 手决策）里最残的一局是
   * cn=[5,1,16] = 22 张，合计 12 这道门槛在实战中几乎永不成立 —— 整套 C1 等于没上线。
   * 但直接把门槛抬到 22 也不行：老搜索参数（branch18/depth26/6 样本）在 16 张就要
   * 800ms，撞预算后整手作废。所以门槛和搜索参数是一起改的（见 search.js DEFAULTS）：
   * branch 8 + 深度按张数分档后，22 张也只要 ~90ms，全规模都在预算内。
   *
   * 三道门，各管一个成本维度：
   *   SEARCH_TOTAL    三家合计 —— 总节点规模
   *   SEARCH_OPP_MAX  单个对手上限 —— 树深主要由他剩多少张决定（他 18 张能再打 9 手）
   *   SEARCH_SELF_MAX 自己上限 —— genAll 全枚举的数量，12 张已是设计上限
   *
   * 0.3.84 第一版：22→28、16→18、budget 350→600。
   * 体检数据（trace 400 局 / 6711 决策）显示覆盖只有 5.2%、最慢决策 201ms，
   * 预算还剩 150ms 没用上 —— 看着像"不是算不动，是门槛挡住了"。
   *
   * **但 A/B 打脸了（种子 1/4，各 2000 局）**：
   *   base              覆盖 14.99%  地主 84.79%  农民 75.23%  整体 78.33%  276.7ms/局
   *   T22 + budget600   覆盖 16.32%  地主 84.09%  农民 76.01%  整体 78.63%  185.8ms/局
   *   T28 + budget600   覆盖 22.20%  地主 82.39%  农民 76.52%  整体 78.45%  254ms/局
   * 结论三条：
   *   1. 放宽张数（22→28）把覆盖拉高 48%，但地主赔 2.4pp、整体归零 —— 净负收益。
   *      原因是大局面树太深，为了塞进预算必须降分支/降深（branch 5-6、depth 8-9），
   *      这种"半截搜索"比原来的线性评分更差。地主受害最重（他要的是全局规划）。
   *   2. 单个对手上限 16→18 逐局无差别：T28/OPP16 与 T28/OPP18 在 seed4 上完全一致
   *      （525/640、1037/1360、22.1%），seed1 只差 1 局。留着无害，但不指望它提覆盖。
   *   3. **真正的收益在分档**：单轮成本压下来后，撞预算的局面大幅减少，
   *      耗时从 276.7ms 降到 185.8ms（-33%），且胜率微正。这才是该保留的东西。
   *
   * 所以 TOTAL 退回 22：撞预算只是表象，瓶颈是搜索质量。想让 22-28 张也进精算，
   * 得先做出对大局面有效的评估（或按角色分档：地主深搜、农民浅搜），
   * 而不是把门槛抬上去让半截搜索去替线性评分。 */
  var SEARCH_TOTAL = 22;
  /* 单个对手上限取 18：实测对结果无影响（见上），保留是因为它只覆盖
   * cn=[x,1,17] 这类极少数局面，多两档没有成本。 */
  var SEARCH_OPP_MAX = 18;
  var SEARCH_SELF_MAX = 12;
  var lastSearch = null;
  var searchOn = true;      // 离线 A/B 用，线上恒为 true    // 诊断：最近一次搜索的耗时/节点/是否放弃

  function shouldSearch(state) {
    if (!searchOn || !S || !S.rankCandidates) return false;   // 没注入 search 时自动降级
    /* 13 连营 / 24 奇谋 的特殊候选在 search 里过不了 E.classify/beats 校验：
     * 带 via 的候选清一色退回线性层（只有持有这两个技能且局面命中时才会走到），
     * 上一手是连营 4 张顺子时 lastPlay 同样分类不出合法牌型。 */
    if (state.candidates) {
      for (var vi = 0; vi < state.candidates.length; vi++) {
        if (state.candidates[vi] && state.candidates[vi].via) return false;
      }
    }
    if (state.lastPlay && state.lastPlay.length && !E.classify(state.lastPlay)) return false;
    if (!state.mem || state.mem.exact !== true) return false;
    if (state.landlordSeat == null) return false;
    var c = state.counts || {};
    var total = (c[0] || 0) + (c[1] || 0) + (c[2] || 0);
    if (total > SEARCH_TOTAL || total < 2) return false;
    var self = state.selfSeat;
    var selfCnt = c[self] || 0;
    if (selfCnt > SEARCH_SELF_MAX) return false;
    for (var i = 0; i < 3; i++) {
      if (i === self) continue;
      if ((c[i] || 0) > SEARCH_OPP_MAX) return false;
    }
    if (!state.candidates || !state.candidates.length) return false;
    if (!state.hand || !state.hand.length) return false;
    return true;
  }

  /* 把搜索结论翻译成 decide 的返回结构。
   * score 换成胜率百分数：跟线性分不是一个量纲，所以 reason 里标「精算」。 */
  function fromSearch(state, sr) {
    var ranking = [];
    for (var i = 0; i < sr.ranking.length; i++) {
      var x = sr.ranking[i];
      ranking.push({
        index: x.index,
        score: Math.round(x.win * 100),
        desc: x.pass ? '过牌' : describe({ ranks: x.ranks }),
        reason: '胜率' + (x.win * 100).toFixed(0) + '%'
      });
    }
    var b = sr.best;
    var meta = { ms: sr.ms, nodes: sr.nodes, samples: sr.samples, dropped: sr.dropped || 0 };
    if (b.pass) {
      return {
        act: 'pass', score: Math.round(b.win * 100), desc: '过牌',
        reason: '残局精算 ' + (b.win * 100).toFixed(0) + '%', ranking: ranking,
        src: 'search', search: meta
      };
    }
    var cand = state.candidates[b.index];
    if (!cand) return null;              // 索引对不上就交给线性层，别硬用
    return {
      act: 'play', index: b.index, cand: cand,
      score: Math.round(b.win * 100), desc: describe(cand),
      reason: '残局精算 ' + (b.win * 100).toFixed(0) + '%', ranking: ranking,
      src: 'search', search: meta
    };
  }

  /* decide(state) -> {act:'play'|'pass', index, cand, score, desc, reason, ranking, src} */
  function decide(state) {
    if (NN && NN.model.on) {
      /* 蒸馏模式：还是线性在打，但每一手都让 NN 抄下来。
       * 目的是给自我对弈一个「不比自己差」的起点 —— v1 从随机权重开始跑 20 万局
       * 只到 72.1%，低于线性 75.0%，说明「从零学」在这个样本量下学不出手数直觉。 */
      if (NN.model.distill) {
        var lr = linearDecide(state);
        try { NN.observe(state, lr); } catch (e) {}
        return lr;
      }
      /* NN 挂了不能把线上拖死：任何异常都静默退回线性层。
       * 宁可打回旧策略，也不能因为一个数组越界就「不出牌」被判超时。 */
      var nr = null;
      try { nr = NN.decide(state); } catch (e) { nr = null; }
      if (nr) {
        if (nr.act === 'play' && nr.cand) nr.desc = describe(nr.cand);
        return nr;
      }
    }
    return linearDecide(state);
  }

  function linearDecide(state) {
    if (shouldSearch(state)) {
      var sr = null;
      try { sr = S.rankCandidates(state); } catch (e) { sr = null; }
      lastSearch = sr;
      if (sr && sr.ok) {
        var res = fromSearch(state, sr);
        if (res) return res;
      }
      // 搜索放弃（撞预算/记牌对不上）→ 静默退回线性，不让残局变成“不出牌”
    }

    var cands = state.candidates || [];
    var ranking = [];
    var best = null;

    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (!c || !c.ranks || !c.ranks.length) continue;
      var ev = evaluate(state, c);
      ranking.push({ index: i, score: Math.round(ev.score), desc: describe(c), reason: ev.reason });
      if (!best || ev.score > best.score) {
        best = { index: i, score: ev.score, cand: c, reason: ev.reason };
      }
    }

    ranking.sort(function (a, b) { return b.score - a.score; });

    var free = !state.lastPlay || state.lastPlay.length === 0;
    if (best && (free || best.score >= W.passBase || !state.canPass)) {
      return {
        act: 'play', index: best.index, cand: best.cand,
        score: Math.round(best.score), desc: describe(best.cand),
        reason: best.reason || '常规最优', ranking: ranking, src: 'linear'
      };
    }
    return { act: 'pass', score: W.passBase, desc: '过牌', reason: '没有正收益的出法', ranking: ranking, src: 'linear' };
  }

  return {
    W: W, fullDeck: fullDeck, unseen: unseen, handMinus: handMinus,
    evaluate: evaluate, decide: decide, describe: describe,
    isTeammate: isTeammate, minOpponentCount: minOpponentCount, danger: danger,
    landlordNext: landlordNext, knownHand: knownHand, canFinishOver: canFinishOver,
    finishOdds: finishOdds, giftWatch: giftWatch, singleRisk: singleRisk,
    teammateCount: teammateCount, teamDefer: teamDefer, teamClosing: teamClosing,
    setTeamMode: function (n) { var v = parseInt(n, 10); if (v >= 0 && v <= 2) TEAM_MODE = v; return TEAM_MODE; },
    TEAM_MODE: function () { return TEAM_MODE; },
    unbeatableByMem: unbeatableByMem, bombRiskMem: bombRiskMem,
    shouldSearch: shouldSearch, fromSearch: fromSearch,
    setSearch: function (v) { searchOn = (v !== false); return searchOn; },
    setSearchTotal: function (n) { var v = parseInt(n, 10); if (v > 0) SEARCH_TOTAL = v; return SEARCH_TOTAL; },
    setSearchOpp: function (n) { var v = parseInt(n, 10); if (v > 0) SEARCH_OPP_MAX = v; return SEARCH_OPP_MAX; },
    lastSearch: function () { return lastSearch; },
    SEARCH_TOTAL: SEARCH_TOTAL, SEARCH_OPP_MAX: SEARCH_OPP_MAX, SEARCH: S
  };
})(XCPokerEngine,XCPokerSearch);
var XCPokerMemory=(function (E) {
  'use strict';

  var TOTAL = {};
  (function () {
    for (var r = 3; r <= 15; r++) TOTAL[r] = 4;
    TOTAL[16] = 1;
    TOTAL[17] = 1;
  })();

  var ALL_RANKS = (function () {
    var a = [];
    for (var r = 3; r <= 17; r++) a.push(r);
    return a;
  })();

  function create() { return fresh(); }

  function fresh() {
    return {
      extra132:0, added132:{}, hidden132:0,out126:{},uncertain126:false,seen: {},          // 指纹 -> 1，已消费过的 history 条目
      playedKnown: {},   // rank -> 已明出张数（三家合计）
      playedBySeat: {},  // seat -> {rank: 张数}
      hiddenBySeat: {},  // seat -> 暗牌张数（点数未知）
      hidden: 0,         // 暗牌合计
      unseen: {},        // rank -> 对手可能持有张数
      unseenTotal: 0,
      exact: false,      // 绝张判断是否可信
      miss: 0,           // 交叉校验差值：对手实际余量 - 本器推断张数
      voidRanks: [],
      bombThreat: {},
      scanned: 0,        // 已扫描的 history 长度（诊断）
      consumed: 0        // 真正计入的 action 数（诊断）
    };
  }

  function reset(mem) {
    var f = fresh();
    for (var k in f) mem[k] = f[k];
    return mem;
  }

  /* 统一取点数：数字 / 牌对象(rank) / 牌对象(id) 三种来源都吃 */
  function rankOf(c) {
    if (c == null) return null;
    if (typeof c === 'number') return (c >= 3 && c <= 17) ? c : null;
    var r = c.rank;
    if (typeof r === 'number' && r >= 3 && r <= 17) return r;
    if (c.id != null) {
      r = E.cardRank(c.id);
      if (r >= 3 && r <= 17) return r;
    }
    return null;
  }

  /* 去重指纹：座位 + 出牌后余量 + 张数 + 牌型 + 点数序列
   * remaining 单调递减，是最强的区分位；技能给牌让余量回弹时再靠点数序列兜底。 */
  function fpOf(a) {
    var parts = [a.seat, a.remaining, a.count, a.combination || 0];
    var cs = a.cards || [];
    for (var i = 0; i < cs.length; i++) {
      var r = rankOf(cs[i]);
      parts.push(r == null ? '?' : r);
    }
    return parts.join('|');
  }

  function consumePlay(mem, a) {
    var cs = a.cards || [], known = 0, i, r;
    var seat = a.seat;
    for (i = 0; i < cs.length; i++) {
      r = rankOf(cs[i]);
      if (r == null) continue;
      known++;
      mem.playedKnown[r] = (mem.playedKnown[r] || 0) + 1;
      var per = mem.playedBySeat[seat] || (mem.playedBySeat[seat] = {});
      per[r] = (per[r] || 0) + 1;
    }
    var cnt = typeof a.count === 'number' ? a.count : cs.length;
    if (cnt > known) {
      var h = cnt - known;        // 暗牌：张数确定、点数未知
      mem.hidden += h;
      mem.hiddenBySeat[seat] = (mem.hiddenBySeat[seat] || 0) + h;
    }
    mem.consumed++;
  }

  /* 消费 view.history，然后重算派生量 */
  function observe(mem, view) {
    if (!mem || !view) return mem;
    var hist = view.history || [];
    for (var i = 0; i < hist.length; i++) {
      var a = hist[i];
      if (!a) continue;
      var live126=Number.isSafeInteger(a.seq126);
      var isPlay=a.type==='play';
      var leave=a.type==='discard'||(a.type==='stash'&&a.origin==='hand');
      var back=a.type==='gain'&&['played','discard','outside'].includes(a.origin);
      var added=live126&&a.type==='gain'&&(a.origin==='skill'||a.origin==='deck'&&a.count!==17);
      if (!isPlay&&!(live126&&(leave||back||added)))continue;
      var fp=live126?'event'+a.seq126:fpOf(a);
      if(mem.seen[fp])continue;
      mem.seen[fp]=1;
      if(added){
        var count132=a.count||0,seen132=0
        mem.extra132+=count132
        for(var card132 of a.cards||[]){
          var v132=rankOf(card132)
          if(v132!=null&&seen132<count132){mem.added132[v132]=(mem.added132[v132]||0)+1;seen132++}
        }
        mem.hidden132+=count132-seen132
        continue
      }
      if(isPlay)consumePlay(mem,a);
      if(!live126)continue;
      var cards=a.cards||[],missing=Math.max(0,(a.count||0)-cards.length);
      if(!isPlay&&missing)mem.uncertain126=true;
      for(var c of cards){
        var rank=rankOf(c),id=c&&c.id
        if(rank==null||id==null){mem.uncertain126=true;continue}
        var prev=mem.out126[id]
        if(back){
          if(prev){mem.playedKnown[prev]=Math.max(0,(mem.playedKnown[prev]||0)-1);delete mem.out126[id]}
          else mem.uncertain126=true
        }else{
          if(prev){
            if(isPlay)mem.playedKnown[prev]=Math.max(0,(mem.playedKnown[prev]||0)-1)
            mem.uncertain126=true
          }else if(leave)mem.playedKnown[rank]=(mem.playedKnown[rank]||0)+1
          mem.out126[id]=rank
        }
      }
    }
    mem.scanned = hist.length;
    recompute(mem, view);
    return mem;
  }

  function recompute(mem, view) {
    var my = {}, i, r;
    var hand = view.hand || [];
    for (i = 0; i < hand.length; i++) {
      r = rankOf(hand[i]);
      if (r != null) my[r] = (my[r] || 0) + 1;
    }

    var unseen = {}, sum = 0;
    for (i = 0; i < ALL_RANKS.length; i++) {
      r = ALL_RANKS[i];
      var u = TOTAL[r] + (mem.added132[r]||0) - (my[r] || 0) - (mem.playedKnown[r] || 0);
      if (u < 0) {u=0;mem.uncertain126=true;}                 // 记重了也不会算出负数
      unseen[r] = u;
      sum += u;
    }
    mem.unseen = unseen;
    mem.unseenTotal = sum;

    /* 交叉校验：对手手里真实张数 vs 本器推断张数（推断值要减掉暗牌占位） */
    var other = 0, seats = view.seats || [];
    for (i = 0; i < seats.length; i++) {
      if (!seats[i]) continue;
      if (seats[i].id === view.selfSeat) continue;
      other += (typeof seats[i].count === 'number' ? seats[i].count : 0);
    }
    mem.miss = other - (sum - mem.hidden);
    mem.exact = (mem.hidden === 0 && mem.hidden132===0 && mem.miss === 0 && !mem.uncertain126);

    mem.voidRanks = [];
    for (i = 0; i < ALL_RANKS.length; i++) {
      r = ALL_RANKS[i];
      if (unseen[r] === 0) mem.voidRanks.push(r);
    }

    /* 炸弹威胁：对手余量 >=4 且该点数 4 张全在未见池 */
    var threat = {};
    for (i = 0; i < seats.length; i++) {
      var s = seats[i];
      if (!s || s.id === view.selfSeat) continue;
      if ((s.count || 0) < 4) continue;
      var arr = [];
      for (var r2 = 3; r2 <= 15; r2++) if (unseen[r2] === 4) arr.push(r2);
      if (unseen[16] === 1 && unseen[17] === 1) arr.push(0);   // 0 = 王炸风险
      if (arr.length) threat[s.id] = arr;
    }
    mem.bombThreat = threat;
    return mem;
  }

  /* 给策略层用的只读快照 */
  function snapshot(mem) {
    if (!mem) return null;
    return {
      unseen: mem.unseen,extra132:mem.extra132,hidden132:mem.hidden132,added132:mem.added132,
      exact: mem.exact,
      voidRanks: mem.voidRanks,
      hidden: mem.hidden,
      miss: mem.miss,
      bombThreat: mem.bombThreat,
      unseenTotal: mem.unseenTotal
    };
  }

  /* 是否存在炸弹风险（任一对手有余量且有 4 张同点未见，或双王都未见） */
  function bombRisk(mem) {
    if (!mem || !mem.unseen) return 0.005;   // 无记牌时给一个极小基准
    var u = mem.unseen;
    if (u[16] > 0 && u[17] > 0) return 1;
    for (var r = 3; r <= 15; r++) if (u[r] === 4) return 1;
    return 0;
  }

  /* 诊断：一眼看出记牌有没有跑偏 */
  function summary(mem) {
    if (!mem) return null;
    var voidTxt = mem.voidRanks.map(function (r) {
      return r === 16 ? '小王' : r === 17 ? '大王' : r === 15 ? '2' : r === 14 ? 'A' :
        r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r);
    }).join('');
    return '记牌 ' + (mem.exact ? '精确' : '模糊(h' + mem.hidden + ',miss' + mem.miss + ')') +
      ' 未见' + mem.unseenTotal + ' 绝张[' + voidTxt + ']';
  }

  return {
    TOTAL: TOTAL, ALL_RANKS: ALL_RANKS,
    create: create, reset: reset, fresh: fresh,
    observe: observe, recompute: recompute, snapshot: snapshot,
    rankOf: rankOf, bombRisk: bombRisk, summary: summary,
    _fp: fpOf
  };
})(XCPokerEngine);
var XCPokerSkills=(function () {
  'use strict';

  var LIST = [
    {"id": 1, "name": "仁德", "cls": "RenDePoker", "limit": "3", "n": 3, "desc": "（主动）你拥有牌权时，你可将一张左半边的牌交给其他角色(不能是最后一张牌)，每局限3次", "active": true, "when": "lead", "act": "give", "v": 60, "role": "", "note": "牌权在手时把一张左半边废牌交出去：农民喂队友，地主塞给手牌多的农民；拆牌型/送A以上就不发"},
    {"id": 2, "name": "武圣", "cls": "WuShengPoker", "limit": "3", "n": 3, "desc": "（被动）你一次性打出至少两张红牌时，可以弃一张牌(不能是最后一张牌)，每局限3次", "active": false, "when": "play", "act": "discard", "v": 60, "role": "", "note": "一次出≥2张红牌时多甩一张废牌，等于白送一次减手"},
    {"id": 3, "name": "观星", "cls": "GuanXingPoker", "limit": "6", "n": 6, "desc": "（主动）轮到你行动时，你可以观看一名其他角色随机连续6张牌，获得其中一张的复制（王除外），每名角色限一次", "active": true, "when": "lead", "act": "copy", "v": 70, "role": "", "note": "看对手6张拿1张复制，优先复制2/王/能补牌型的牌"},
    {"id": 4, "name": "冲阵", "cls": "ChongZhenPoker", "limit": "2", "n": 2, "desc": "（被动）你压牌后或被压后，你可获得对方一张牌(不能是最后一张牌)，每局各限2次", "active": false, "when": "press", "act": "take", "v": 82, "role": "", "note": "压牌/被压各抢一张，抢大牌，各限2次"},
    {"id": 5, "name": "铁骑", "cls": "TieJiPoker", "limit": "2", "n": 2, "desc": "（主动）你打出牌时可令其他角色不能压你的牌，每局限2次", "active": true, "when": "play", "act": "lock", "v": 85, "role": "", "note": "打出后对手不能压，等于强行续牌权，留到关键手"},
    {"id": 6, "name": "奇才", "cls": "QiCaiPoker", "limit": "", "n": 0, "desc": "（被动）游戏开始时，你一定拥有炸弹；你打出炸弹时，倍率额外×2", "active": false, "when": "start", "act": "none", "v": 95, "role": "", "note": "开局保送炸弹且炸弹倍率×2，纯白给的强度"},
    {"id": 7, "name": "制衡", "cls": "ZhiHengPoker", "limit": "3", "n": 3, "desc": "（主动）你拥有牌权时，可弃1张牌(不能是最后一张牌)，摸1张牌，每局限3次", "active": true, "when": "lead", "act": "discard", "v": 60, "role": "", "note": "弃1摸1换牌，把孤张换成能成型的牌"},
    {"id": 8, "name": "奇袭", "cls": "QiXiPoker", "limit": "3", "n": 3, "desc": "（主动）你行动时，可弃一张左半边的牌，并随机弃置指定其他角色的一张牌(均不能是最后一张牌)，每局限3次", "active": true, "when": "lead", "act": "discard", "v": 85, "role": "", "note": "自选左半区手牌和目标座位，对方弃牌随机"},
    {"id": 9, "name": "克己", "cls": "KeJiPoker", "limit": "3", "n": 3, "desc": "（被动）你不压牌后，获得一张手中有的牌（王除外），每局限3次", "active": false, "when": "pass", "act": "draw", "v": 55, "role": "", "note": "不压牌后拿一张手里已有的牌，过牌换牌"},
    {"id": 10, "name": "苦肉", "cls": "KuRouPoker", "limit": "2,4", "n": 4, "desc": "（主动）轮到你行动时，你可以摸2张牌，然后若你本次没出这些牌，弃置之(不能弃最后一张牌)，每局限4次", "active": true, "when": "lead", "act": "draw", "v": 65, "role": "", "note": "摸2张，没出掉的要弃，等于筛2张"},
    {"id": 11, "name": "英姿", "cls": "YingZiPoker", "limit": "5,2", "n": 2, "desc": "（被动）游戏开始时，你观看随机5张牌并获得2张", "active": false, "when": "start", "act": "draw", "v": 90, "role": "", "note": "开局看5拿2，直接改手牌质量"},
    {"id": 12, "name": "国色", "cls": "GuoSePoker", "limit": "3", "n": 3, "desc": "（被动）你打出方片牌时，可令一名角色跳过下一次压牌，每局限3次", "active": false, "when": "play", "act": "lock", "v": 70, "role": "", "note": "出方片让人跳过下次压牌，控节奏"},
    {"id": 13, "name": "连营", "cls": "LianYingPoker", "limit": "4", "n": 4, "desc": "（主动）你打出5张牌的顺子可以少任意一张牌，每局限4次", "active": true, "when": "play", "act": "buff", "v": 60, "role": "", "note": "5张顺子可少一张，缺口的顺手牌才用"},
    {"id": 14, "name": "奸雄", "cls": "JianXiongPoker", "limit": "13", "n": 13, "desc": "（被动）你被压后，若你最小的牌小于4张，其点数加1，至多加到K", "active": false, "when": "pressed", "act": "buff", "v": 55, "role": "", "note": "被压后最小牌点数+1（至K），慢速改良"},
    {"id": 15, "name": "反馈", "cls": "FanKuiPoker", "limit": "1,2,2", "n": 2, "desc": "（被动）你被压后，你可获得压你的牌中1-2张，每局限2次", "active": false, "when": "pressed", "act": "take", "v": 80, "role": "", "note": "被压后抢对方打出的1-2张，反打核心"},
    {"id": 16, "name": "刚烈", "cls": "GangLiePoker", "limit": "1,3,2", "n": 2, "desc": "（被动）你被压后，你可选择压你的牌中1-3张，返回打出者手中，每局限2次", "active": false, "when": "pressed", "act": "take", "v": 70, "role": "", "note": "被压后把对方1-3张塞回他手里，纯拖延"},
    {"id": 17, "name": "突袭", "cls": "TuXiPoker", "limit": "3", "n": 3, "desc": "（被动）上家出牌后，你可以展示两张牌，获得其打出牌中的一张（三张牌须点数连续或相同），每局限3次", "active": false, "when": "press", "act": "take", "v": 75, "role": "", "note": "上家出牌后亮2张换他一张，需点数连续/相同"},
    {"id": 18, "name": "遗计", "cls": "YiJiPoker", "limit": "2", "n": 2, "desc": "（主动）轮到你行动时，你可以令你打出的一手牌返回手中（同一张牌只能返回一次），每局限2次", "active": true, "when": "lead", "act": "take", "v": 80, "role": "", "note": "把打出的牌收回手里，救回大牌/炸"},
    {"id": 19, "name": "洛神", "cls": "LuoShenPoker", "limit": "", "n": 0, "desc": "（被动）游戏开始时，你可以摸一张牌并展示，若为黑牌则你可重复此流程", "active": false, "when": "start", "act": "draw", "v": 70, "role": "", "note": "开局摸1张，黑牌可重复（赌运气）"},
    {"id": 20, "name": "急救", "cls": "JiJiuPoker", "limit": "2", "n": 2, "desc": "（主动）你行动时，可以摸一张牌（此牌可与其他牌组成牌型），每局限2次", "active": true, "when": "lead", "act": "draw", "v": 70, "role": "", "note": "摸一张且可与手牌组牌型，补顺子/连对"},
    {"id": 21, "name": "无双", "cls": "WuShuangPoker", "limit": "8,6", "n": 6, "desc": "（主动）你可令打出的单张牌点数加8（至多加至A），每局限6次", "active": true, "when": "play", "act": "buff", "v": 85, "role": "", "note": "单张点数+8（至A），6次，抢牌权神器"},
    {"id": 22, "name": "闭月", "cls": "HuanHuoPoker", "limit": "2", "n": 2, "desc": "（主动）你行动时，可选择一名角色，其下次拥有牌权时强制选中一张牌且无法使用主动技能，每局限2次", "active": true, "when": "lead", "act": "lock", "v": 70, "role": "", "note": "指定一人下次有牌权必被强制选牌且禁主动技"},
    {"id": 23, "name": "烈弓", "cls": "LieGongPoker", "limit": "5,4", "n": 4, "desc": "（被动）你压牌后，可弃被压牌角色最大的5张牌中随机一张(不能是最后一张牌)，每局限4次", "active": false, "when": "press", "act": "discard", "v": 80, "role": "", "note": "压牌后弃被压者最大5张之一，专削大牌"},
    {"id": 24, "name": "奇谋", "cls": "QiMouPoker", "limit": "2", "n": 2, "desc": "（主动）你可以用点数相同或更小的牌压单张、对子、三张或三带，每局限2次", "active": true, "when": "press", "act": "buff", "v": 85, "role": "", "note": "同点或更小点数也能压单/对/三/三带，2次，反制利器"},
    {"id": 25, "name": "严整", "cls": "YanZhengPoker", "limit": "2", "n": 2, "desc": "（主动）你行动时，可将随机的单张补成对子（王除外），或将随机对子补成三张，每局限2次", "active": true, "when": "lead", "act": "buff", "v": 65, "role": "", "note": "单张补成对/对补成三，缺一张成型时用"},
    {"id": 26, "name": "红颜", "cls": "HongYanPoker", "limit": "1,4", "n": 4, "desc": "（被动）其他角色打出红桃牌后，你可以获得1张，每局限4次", "active": false, "when": "play", "act": "take", "v": 75, "role": "", "note": "别人出红桃就能拿1张，4次"},
    {"id": 27, "name": "不屈", "cls": "BuQuPoker", "limit": "5", "n": 5, "desc": "（被动）你不压牌后，可弃置1张最小单牌(不能是最后一张牌)，每局限5次", "active": false, "when": "pass", "act": "discard", "v": 60, "role": "", "note": "不压后弃一张最小单牌，5次，稳定减手"},
    {"id": 28, "name": "鬼道", "cls": "GuiDaoPoker", "limit": "2", "n": 2, "desc": "（被动）你被压2次后，获得一张癞子", "active": false, "when": "pressed", "act": "draw", "v": 85, "role": "", "note": "被压2次得癞子，癞子能救牌型"},
    {"id": 29, "name": "蛊惑", "cls": "GuHuoPoker", "limit": "2", "n": 2, "desc": "（主动）轮到你压牌时，你可扣置压牌（不能压你所有的牌，不能压炸弹），其他玩家可质疑并展示之。若为假，你收回牌且下次不能压牌。若为真，质疑者下次不能压你的牌。每局限2次", "active": true, "when": "press", "act": "none", "v": 45, "role": "", "note": "扣置压牌会被质疑，假的要收回牌还禁一次压牌；先验压到阈值55以下，自动阶段一律不发"},
    {"id": 30, "name": "伪帝", "cls": "WeiDiPoker", "limit": "3", "n": 3, "desc": "（被动）农民技，游戏开始时，你可获得地主随机3张牌并与其交换身份", "active": false, "when": "start", "act": "swap", "v": 75, "role": "F", "note": "农民技：抢地主3张并换身份，翻盘牌"},
    {"id": 31, "name": "妄尊", "cls": "WangZunPoker", "limit": "2,11", "n": 11, "desc": "（被动）地主技，游戏开始时，你可弃置至多2张J以下的牌，获得等量点数更大的牌", "active": false, "when": "start", "act": "buff", "v": 80, "role": "L", "note": "地主技：弃J以下换更大牌"},
    {"id": 32, "name": "天义", "cls": "TianYiPoker", "limit": "5", "n": 5, "desc": "（被动）你出牌后摸一张J、Q或K，每局限5次", "active": false, "when": "play", "act": "draw", "v": 70, "role": "", "note": "出牌后摸J/Q/K，5次，补大牌"},
    {"id": 33, "name": "猛进", "cls": "MengJinPoker", "limit": "3,4", "n": 4, "desc": "（被动）你一次打出至少3张牌后，可弃一张与打出牌点数相同或相邻的牌，每局限4次", "active": false, "when": "play", "act": "discard", "v": 65, "role": "", "note": "一次出≥3张后弃一张同点/相邻牌，4次"},
    {"id": 34, "name": "双雄", "cls": "ShuangXiongPoker", "limit": "6,5", "n": 5, "desc": "（主动）你可令打出的对子点数加6（至多加至A），每局限5次", "active": true, "when": "play", "act": "buff", "v": 80, "role": "", "note": "对子点数+6（至A），5次"},
    {"id": 35, "name": "血裔", "cls": "XueYiPoker", "limit": "", "n": 0, "desc": "（被动）游戏开始时，你一定拥有王和一对2", "active": false, "when": "start", "act": "none", "v": 95, "role": "", "note": "开局必给王+一对2，纯强度"},
    {"id": 36, "name": "断粮", "cls": "DuanLiangPoker", "limit": "5,2,1", "n": 1, "desc": "（被动）游戏开始时，敌方角色从最大的5张牌中随机弃置2张，你获得弃置牌中随机1张", "active": false, "when": "start", "act": "take", "v": 85, "role": "", "note": "开局让敌人弃最大5张中2张，自己拿1张"},
    {"id": 37, "name": "暴虐", "cls": "BaoNuePoker", "limit": "2,1,1", "n": 1, "desc": "（主动） 你抢地主后，直接成为地主。轮到你行动时，可摸2张牌，弃1张牌，本局倍率×2，每局限1次", "active": true, "when": "lead", "act": "draw", "v": 85, "role": "L", "note": "地主技：抢地主直接成地主；摸2弃1且倍率×2"},
    {"id": 38, "name": "缔盟", "cls": "DiMengPoker", "limit": "2,1", "n": 1, "desc": "（主动）你行动时，可摸2张牌并与一名角色交换位置，交换后依然由你行动，每局限1次", "active": true, "when": "lead", "act": "swap", "v": 65, "role": "", "note": "摸2张并与人换座，换完还归你行动"},
    {"id": 39, "name": "享乐", "cls": "XiangLePoker", "limit": "7,4", "n": 4, "desc": "（被动）你可令压你的角色摸一张7以下的牌，每局限4次", "active": false, "when": "pressed", "act": "none", "v": 60, "role": "", "note": "让压你的人摸一张7以下，4次"},
    {"id": 40, "name": "激昂", "cls": "JiAngPoker", "limit": "10", "n": 1, "desc": "（被动）其他角色出牌或压牌后手牌小于等于10张，你获得一张癞子，每局限1次", "active": false, "when": "any", "act": "draw", "v": 80, "role": "", "note": "他人出牌后你手牌≤10 得癞子，1次"},
    {"id": 41, "name": "化身", "cls": "HuaShenPoker", "limit": "", "n": 0, "desc": "（被动）游戏开始时，你选择一张牌（王除外），每次到你行动时此牌变为随机点数。你打出此牌后再指定一张牌(打出此牌后不再指定)。", "active": false, "when": "start", "act": "none", "v": 85, "role": "", "note": "开局选一张牌，每次行动变成随机点数，无限次"},
    {"id": 42, "name": "丰姿", "cls": "FengZiPoker", "limit": "1", "n": 1, "desc": "（主动）你可以复制你一张你最左边，最右边，最中间的牌（王除外），每项各限1次。", "active": true, "when": "lead", "act": "copy", "v": 80, "role": "", "note": "复制最左/最右/最中一张（王除外），各1次"},
    {"id": 43, "name": "伏骑", "cls": "FuJiPoker", "limit": "", "n": 0, "desc": "（被动）若你（出牌后）的牌全场最多，其他人不能压你的牌", "active": false, "when": "play", "act": "lock", "v": 90, "role": "", "note": "出牌后若你手牌全场最多，别人不能压，纯锁"},
    {"id": 44, "name": "节命", "cls": "JieMingPoker", "limit": "10,5,2", "n": 2, "desc": "（主动）轮到你行动时或你被压后，你可令一名牌数小于等于10的角色摸或弃随机牌至5张，每局限2次", "active": true, "when": "lead", "act": "draw", "v": 80, "role": "", "note": "令一名≤10张角色摸或弃至5张，2次，削对手"},
    {"id": 45, "name": "挑衅", "cls": "TiaoXinPoker", "limit": "3,2", "n": 2, "desc": "（被动）你出牌后可选择一名角色，若其跳过下次压牌，你观看其随机3张连续牌并选择1张弃置，每局限2次", "active": false, "when": "play", "act": "reveal", "v": 65, "role": "", "note": "出牌后选人看3张弃1，2次"},
    {"id": 46, "name": "破军", "cls": "PoJunPoker", "limit": "3,2", "n": 2, "desc": "（被动）你压牌后，可将被压者随机3张牌置于其武将牌上（不能扣最后的手牌，其每次出牌后获得一张），每局限2次", "active": false, "when": "press", "act": "take", "v": 85, "role": "", "note": "压牌后扣对方3张到武将牌，2次，削手最狠"},
    {"id": 47, "name": "权计", "cls": "QuanJiPoker", "limit": "5", "n": 5, "desc": "（主动）每有一种新牌型被打出后，将随机一张牌置于你武将牌上，称为“权”；轮到你行动时，你可用一张牌交换一张“权”，每局限5次", "active": true, "when": "lead", "act": "swap", "v": 70, "role": "", "note": "存「权」换牌，5次"},
    {"id": 48, "name": "灼魂", "cls": "ZhuoHunPoker", "limit": "5", "n": 5, "desc": "（被动）你每出牌两次，获得一张手中有的随机牌（大小王除外），每局限5次", "active": false, "when": "play", "act": "draw", "v": 80, "role": "", "note": "每出2次得一张手里有的牌，5次"},
    {"id": 49, "name": "乱朝", "cls": "LuanChaoPoker", "limit": "2,3,2", "n": 2, "desc": "（被动）游戏开始时你选择一名角色，你每次出牌后明置其随机2张牌。其所有牌均明置后，你获得3张2。", "active": false, "when": "start", "act": "reveal", "v": 75, "role": "", "note": "开局指定一人，出牌后明置其2张，全明得3张2"},
    {"id": 100, "name": "强易", "cls": "QiangYiPoker", "limit": "", "n": 0, "desc": "（被动）游戏开始时，你获得一名角色随机一张牌，再交给其一张牌", "active": false, "when": "start", "act": "swap", "v": 60, "role": "", "note": "开局换对手一张牌（拿一张还一张）"}
  ];

  var byIdMap = {}, byClsMap = {}, byNameMap = {};
  for (var i = 0; i < LIST.length; i++) {
    var s = LIST[i];
    byIdMap[s.id] = s;
    byClsMap[s.cls] = s;
    byNameMap[s.name] = s;
  }

  function byId(id) { return byIdMap[id] || null; }
  function byCls(c) { return byClsMap[c] || null; }
  function byName(n) { return byNameMap[n] || null; }

  /* 服务端给来的技能标识不一定是 spellPuKe 的 a（数字 id）：
   * 也可能是类名 TieJiPoker 或中文名 铁骑。以前只认数字，
   * 解析不出来就当「没带技能信息」，选将于是退回「取第一个候选」。
   * 三种形式都收，解析失败才返回 null。
   *
   * 注意：这一段以前是**手工加在生成的 skills.js 里**、没写回本模板，
   * 结果重新生成一次就静默消失，test_general 的「类名与中文名/数字 id 同分」
   * 直接变红。以后改生成物里的任何逻辑，都必须同步写回这里。 */
  function resolve(x) {
    if (x == null) return null;
    if (typeof x === 'number') return byIdMap[x] || null;
    var s = String(x);
    return byIdMap[s] || byClsMap[s] || byNameMap[s] || null;
  }

  /* 从「张数上限」推每局可用次数；配置里没写就按 1 次算，避免无限高估 */
  function uses(id) { var s = resolve(id); return s && s.n > 0 ? s.n : 1; }

  /* 选将：给一组技能 id，返回强度分。
   * roleCtx = { role: 'L'|'F' }，与本技能 role 不符时打 0.55 折 —— 地主拿农民技不是没用，
   * 只是泛用性差（伪帝换身份、血裔这类纯强度技仍然值钱）。 */
  function scoreIds(ids, roleCtx) {
    if (!ids || !ids.length) return 0;
    var role = (roleCtx && roleCtx.role) || '';
    var best = 0, total = 0;
    for (var i = 0; i < ids.length; i++) {
      var s = resolve(ids[i]);   // 数字 id / 类名 / 中文名都要认
      if (!s) continue;
      var v = s.v;
      if (s.role && role && s.role !== role) v *= 0.55;
      total += v;
      if (v > best) best = v;
    }
    // 主技能定基调，副技能只做小幅加成：10 个技能也不该比 1 个神技强
    return best + Math.min(20, (total - best) * 0.25);
  }

  return {
    LIST: LIST, byId: byId, byCls: byCls, byName: byName, uses: uses, resolve: resolve,
    scoreIds: scoreIds, count: function () { return LIST.length; }
  };
})();
var XCPokerGeneral=(function (E, SK) {
  'use strict';

  /* ---------------- 武将表：名字 → 技能 / 档位（0.3.93 新增） ----------------
   *
   * 为什么需要它：
   *   general-options 的候选只保证 id + label，`skills` 字段由服务端带；
   *   一旦没带（或带的是别的 id 空间），旧逻辑 `anySkill=false` → 直接取第一个候选，
   *   等于每局随机吃一个技能。用户反馈「选将应该优先选强将」就是看到这个。
   *   这张表从客户端 cha_spell.json 的 `l` 字段反推生成 —— 该字段是
   *   「武将拼音 + 技能拼音 + poker」，如 machaotieqipoker = 马超·铁骑，权威且随配置更新。
   *
   * t 档位：按技能先验 v 分档（S≥85 / A≥75 / B≥60 / C<60）；
   *   马超、曹操、荀彧 按用户口径固定 S —— 曹操的奸雄先验只有 55，
   *   但它每局 13 次、每次被压都把手里的最小牌顶上去，属于「越打越顺」的武将，
   *   先验偏低；用户实际体感是强将，这里以用户口径为准。
   * 加成 TIER_BONUS 只做「同档次内的取舍」，不盖过技能档次差。
   *
   * 没进表的武将（伪帝/妄尊/强易 —— 配置里 l 为空）仍走服务端 skills，不硬猜。
   */
  var GEN = {
    '袁绍': { s: [35], v: 95, t: 'S' },
    '黄月英': { s: [6], v: 95, t: 'S' },
    '周瑜': { s: [11], v: 90, t: 'S' },
    '麹义': { s: [43], v: 90, t: 'S' },
    '吕布': { s: [21], v: 85, t: 'S' },
    '左慈': { s: [41], v: 85, t: 'S' },
    '张角': { s: [28], v: 85, t: 'S' },
    '徐晃': { s: [36], v: 85, t: 'S' },
    '甘宁': { s: [8], v: 85, t: 'S' },
    '界徐盛': { s: [46], v: 85, t: 'S' },
    '董卓': { s: [37], v: 85, t: 'S' },
    '马超': { s: [5], v: 85, t: 'S' },
    '魏延': { s: [24], v: 85, t: 'S' },
    '赵云': { s: [4], v: 82, t: 'A' },
    '司马懿': { s: [15], v: 80, t: 'A' },
    '孙策': { s: [40], v: 80, t: 'A' },
    '魔张飞': { s: [48], v: 80, t: 'A' },
    '张飞': { s: [48], v: 80, t: 'A' },
    '王荣': { s: [42], v: 80, t: 'A' },
    '荀彧': { s: [44], v: 80, t: 'S' },
    '郭嘉': { s: [18], v: 80, t: 'A' },
    '颜良文丑': { s: [34], v: 80, t: 'A' },
    '黄忠': { s: [23], v: 80, t: 'A' },
    '小乔': { s: [26], v: 75, t: 'A' },
    '张辽': { s: [17], v: 75, t: 'A' },
    '谋贾诩': { s: [49], v: 75, t: 'A' },
    '华佗': { s: [20], v: 70, t: 'B' },
    '夏侯惇': { s: [16], v: 70, t: 'B' },
    '大乔': { s: [12], v: 70, t: 'B' },
    '太史慈': { s: [32], v: 70, t: 'B' },
    '甄姬': { s: [19], v: 70, t: 'B' },
    '诸葛亮': { s: [3], v: 70, t: 'B' },
    '貂蝉': { s: [22], v: 70, t: 'B' },
    '钟会': { s: [47], v: 70, t: 'B' },
    '姜维': { s: [45], v: 65, t: 'B' },
    '庞德': { s: [33], v: 65, t: 'B' },
    '曹仁': { s: [25], v: 65, t: 'B' },
    '鲁肃': { s: [38], v: 65, t: 'B' },
    '黄盖': { s: [10], v: 65, t: 'B' },
    '关羽': { s: [2], v: 60, t: 'B' },
    '刘备': { s: [1], v: 60, t: 'B' },
    '刘禅': { s: [39], v: 60, t: 'B' },
    '周泰': { s: [27], v: 60, t: 'B' },
    '孙权': { s: [7], v: 60, t: 'B' },
    '陆逊': { s: [13], v: 60, t: 'B' },
    '吕蒙': { s: [9], v: 55, t: 'C' },
    '曹操': { s: [14], v: 55, t: 'S' },
    '于吉': { s: [29], v: 45, t: 'C' }
  };
  var TIER_BONUS = { S: 14, A: 9, B: 3, C: 0 };


  /* 手牌画像：手数越少越成型；对子/三张越多，+点数类技能越值钱 */
  function shape(hand) {
    var ranks = (hand || []).slice(), cnt = E.countMap(ranks), pairs = 0, trips = 0, high = 0;
    for (var r in cnt) {
      if (cnt[r] === 2) pairs++;
      else if (cnt[r] >= 3) trips++;
    }
    for (var i = 0; i < ranks.length; i++) if (ranks[i] >= 14) high++;
    return {
      n: ranks.length,
      hands: ranks.length ? E.splitHand(ranks).length : 0,
      pairs: pairs + trips,
      high: high
    };
  }

  /* 技能与手牌的协同：只在该技能真的能吃到这份手牌时才加分 */
  function synergy(s, sh) {
    var v = 0;
    switch (s.act) {
      case 'buff':                 // 点数+X / 补牌型：对子多、大牌多更值
        v += Math.min(4, sh.pairs * 2) + Math.min(3, sh.high);
        break;
      case 'draw':                 // 摸牌换牌：手越散越需要
        v += Math.min(5, Math.max(0, sh.hands - 4));
        break;
      case 'copy':                 // 复制/观星：成型手牌更赚（复制关键张）
        v += Math.min(4, sh.high);
        break;
      case 'take':                 // 抢牌：手牌少时更急需补给
        v += sh.n <= 8 ? 3 : 0;
        break;
      case 'discard':              // 弃牌减手：手越散越赚
        v += Math.min(4, Math.max(0, sh.hands - 5));
        break;
      case 'lock':                 // 锁压制：有大牌才锁得住
        v += Math.min(4, Math.round(sh.high / 2));
        break;
      default:
        break;
    }
    return v;
  }

  /* 名字归一：服务端 label 可能是「界马超」「谋贾诩」「SP赵云」，
   * 本地表按基础名建，所以去掉这些前缀再查一次。 */
  function localOf(name) {
    if (!name) return null;
    if (GEN[name]) return GEN[name];
    var base = String(name).replace(/^(界|谋|SP|神|☆|新|标)/, '');
    return GEN[base] || null;
  }

  /* 候选实际带什么技能：优先用服务端给的（可能是 id / 类名 / 中文名），
   * 一个都解析不出来就退回本地武将表（按 label 查）。
   * 这一步是「选将不选强将」的根 —— 旧版 skills 缺失时 anySkill=false，
   * pickGeneral 直接取第一个候选，打分层根本没参与。 */
  var stats144={"base":[[98,269],[83,191],[82,232]],"enemyBase":[21,70],"own":{"1":[[0,0],[0,0],[0,0]],"2":[[0,0],[0,0],[0,1]],"3":[[2,3],[0,1],[1,2]],"4":[[2,9],[1,2],[1,6]],"5":[[0,4],[1,4],[1,3]],"6":[[4,14],[5,14],[7,15]],"7":[[1,1],[0,0],[0,0]],"8":[[5,20],[4,10],[5,16]],"9":[[0,0],[0,0],[0,0]],"10":[[0,0],[0,0],[0,0]],"11":[[7,19],[6,14],[3,16]],"12":[[4,5],[0,2],[1,2]],"13":[[0,0],[0,0],[0,0]],"14":[[0,0],[0,0],[0,0]],"15":[[1,5],[2,4],[3,8]],"16":[[2,5],[0,1],[0,4]],"17":[[0,2],[3,4],[1,4]],"18":[[3,12],[4,11],[1,7]],"19":[[0,0],[0,0],[0,0]],"20":[[0,2],[4,5],[0,2]],"21":[[4,6],[4,9],[6,12]],"22":[[0,1],[0,0],[0,1]],"23":[[1,5],[3,4],[1,2]],"24":[[2,5],[7,13],[2,6]],"25":[[0,1],[0,0],[0,2]],"26":[[0,2],[2,5],[4,9]],"27":[[0,0],[0,0],[0,0]],"28":[[6,17],[6,10],[6,11]],"29":[[0,0],[0,0],[0,0]],"30":[[0,0],[0,0],[0,0]],"31":[[0,0],[0,0],[0,0]],"32":[[0,1],[0,0],[0,2]],"33":[[1,1],[0,2],[0,1]],"34":[[4,7],[2,2],[3,6]],"35":[[6,18],[8,16],[1,6]],"36":[[4,15],[5,10],[7,13]],"37":[[6,16],[1,4],[3,11]],"38":[[1,1],[1,1],[0,1]],"39":[[0,0],[0,0],[0,1]],"40":[[5,10],[2,5],[3,6]],"41":[[2,16],[1,6],[3,9]],"42":[[3,5],[2,4],[1,4]],"43":[[7,18],[5,15],[7,17]],"44":[[0,1],[0,0],[1,2]],"45":[[0,1],[0,0],[1,2]],"46":[[11,16],[2,9],[6,13]],"47":[[2,2],[0,1],[1,2]],"48":[[2,3],[1,2],[1,4]],"49":[[0,0],[1,1],[1,3]]},"enemy":{"1":[0,1],"2":[0,0],"3":[0,0],"4":[1,4],"5":[1,2],"6":[1,5],"7":[0,1],"8":[1,7],"9":[4,9],"10":[0,1],"11":[3,12],"12":[0,1],"13":[0,0],"14":[3,4],"15":[3,4],"16":[0,0],"17":[1,1],"18":[1,2],"19":[0,0],"20":[1,2],"21":[1,3],"22":[0,0],"23":[1,6],"24":[0,4],"25":[0,3],"26":[2,2],"27":[2,3],"28":[1,3],"29":[0,0],"30":[0,0],"31":[0,0],"32":[1,3],"33":[0,0],"34":[0,0],"35":[4,9],"36":[4,11],"37":[1,3],"38":[0,3],"39":[0,0],"40":[0,6],"41":[0,0],"42":[0,3],"43":[1,5],"44":[0,2],"45":[0,0],"46":[2,5],"47":[0,4],"48":[0,3],"49":[2,3]},"verified":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,20,21,22,23,24,25,26,27,28,29,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49]}
  function observed144(label){
    var m=/^武将\s*(80\d\d)$/.exec(label||'')
    if(!m)return 0
    var id=Number(m[1])-7999
    return stats144.verified.includes(id)?id:0
  }
  function evidence144(id,ctx,sh){
    var row=stats144.own[id]
    if(!row)return {bonus:0,why:''}
    var weights=[.4,.3,.3],p=ctx.pos120
    if(ctx.role==='L'||p===0)weights=[1,0,0]
    else if(p===1||p===2)weights=[0,+(p===1),+(p===2)]
    else if(ctx.role==='F')weights=[0,.5,.5]
    var residual=0,n=0,change=0
    for(var k=0;k<3;k++){
      var base=stats144.base[k],r=row[k],d=r[0]-r[1]*base[0]/base[1]
      residual+=d;n+=r[1]
      change+=weights[k]*d/(r[1]+14)
    }
    var hist=Math.max(-3,Math.min(3,32*(.6*change+.4*residual/(n+20))))
    var role=weights[0],skill=SK.byId(id),tactic=0
    var prior=0
    for(var j=0;j<3;j++)prior+=weights[j]*(sim120[j+'-'+id]||0)
    // 既有模拟优势按角色混合，限制增量，避免模拟器误差压过实战。
    var sim=Math.max(-9,Math.min(9,prior*5))
    if(skill.role&&!ctx.role&&!Number.isInteger(p))tactic-=skill.role==='L'?9*(1-role):9*role
    if([8,36,4,23,46,45].includes(id))tactic+=(1-role)*4+role*1.5
    if([35,5,6,43].includes(id))tactic+=role*4
    if(sh.n&&sh.hands>=9&&[7,11,31,35,41].includes(id))tactic+=2
    if(sh.n&&sh.pairs>=4&&[25,34].includes(id))tactic+=2
    var opp=(ctx.visible144||[]).flat()
    if(role===1&&opp.some(function(i){return [4,8,23,36,46].includes(i)})&&[5,7,11,25,28,31,41,43].includes(id))tactic+=3
    return {bonus:hist+tactic+sim,why:' 位置模拟'+sim.toFixed(1)+' 实绩'+hist.toFixed(1)+' 适配'+tactic.toFixed(1),data:{skill:id,records:row,sim:+sim.toFixed(2),hist:+hist.toFixed(2),fit:+tactic.toFixed(2)}}
  }

  function resolveIds(o) {
    var out = [], src = (o && o.skills) || [], i, s;
    for (i = 0; i < src.length; i++) {
      s = SK && SK.resolve ? SK.resolve(src[i]) : (SK ? SK.byId(src[i]) : null);
      if (s) out.push(s.id);
    }
    if (!out.length) {
      var local = localOf(o && o.label);
      if (local) out = local.s.slice();
    }
    if(!out.length&&observed144(o&&o.label))out.push(observed144(o.label))
    return out;
  }

  function tierOf(name, ids) {
    var g = localOf(name);
    if (g && g.t) return g.t;                    // 用户在意的强将口径优先
    var v = 0;
    for (var i = 0; i < ids.length; i++) {
      var s = SK ? SK.byId(ids[i]) : null;
      if (s && s.v > v) v = s.v;
    }
    return v >= 85 ? 'S' : (v >= 75 ? 'A' : (v >= 60 ? 'B' : 'C'));
  }

  var sim120={"1-36":1.37,"2-14":-0.85,"0-11":-0.32,"1-100":-0.9,"2-13":0.64,"0-39":0.72,"1-38":-1.37,"2-24":1.01,"0-33":0.29,"1-33":-0.35,"2-2":0.61,"1-29":-0.74,"2-46":1.27,"0-37":0.27,"1-18":-0.62,"2-6":-0.08,"1-22":-0.12,"2-27":0.97,"1-11":-0.48,"2-9":0.19,"0-30":-1.7,"1-1":1.78,"0-29":-1.07,"1-2":0.74,"2-12":-0.24,"0-40":-1.41,"1-27":1.51,"2-38":-0.28,"0-12":0.04,"2-43":0.53,"0-15":0.68,"1-8":0.87,"2-40":-1.33,"0-28":-1.82,"1-5":0.72,"2-35":0.23,"0-3":0.1,"2-47":0.23,"0-31":1.77,"1-17":-1.21,"2-31":-0.27,"0-16":-1.6,"2-11":0.02,"1-32":-0.95,"2-42":0.29,"2-26":-1.26,"1-46":2.98,"0-45":0.32,"2-37":-0.63,"1-37":-0.48,"2-36":1.0,"0-46":1.21,"1-26":-1.52,"2-34":-0.37,"0-8":0.4,"2-3":-0.76,"0-10":0.34,"0-14":-0.41,"2-23":-0.54,"0-20":-0.7,"1-3":-0.66,"2-18":-0.46,"0-32":-0.88,"2-22":0.71,"0-36":0.28,"1-49":0.57,"1-40":-1.77,"1-28":-1.51,"0-42":0.93,"1-45":0.96,"2-5":-0.06,"0-5":2.17,"0-26":-0.97,"1-14":-0.18,"2-39":1.97,"0-49":0.49,"1-39":3,"2-7":-0.32,"0-2":1.97,"2-4":0.64,"0-44":-1.51,"1-48":0.72,"0-34":-0.46,"1-44":-1.25,"0-27":1.84,"1-7":-0.97,"0-43":-0.83,"2-8":-0.24,"1-25":-0.32,"2-41":-0.6,"0-25":0.55,"1-4":0.31,"2-10":-0.33,"2-45":-0.25,"0-17":-1.47,"1-12":1.17,"2-32":-0.57,"0-6":1.13,"2-1":1.64,"2-100":-0.61,"1-41":-1.5,"2-28":-1.15,"1-24":0.4,"0-22":-0.1,"1-35":0.38,"1-47":-0.85,"2-21":0.72,"1-9":-0.04,"1-19":-0.03,"1-43":-0.53,"0-48":1.0,"0-9":1.4,"2-48":1.75,"2-44":0.01,"1-6":-0.26,"0-4":-1.9,"1-31":-0.48,"2-49":-0.17,"0-35":1.16,"1-21":1.85,"0-13":0.5,"1-20":-1.19,"1-15":-0.76,"0-38":0.22,"2-20":-0.74,"0-18":0.28,"2-15":-0.99,"1-10":0.71,"1-42":0.4,"2-25":0.81,"0-41":-0.94,"1-34":-1.08,"0-23":-0.02,"1-23":0.75,"0-24":1.2,"1-16":-0.3,"0-19":0.66,"0-7":-0.09,"0-21":0.77,"2-19":-0.08,"0-1":-0.76,"2-33":-0.32,"2-16":-0.21,"1-13":0.11,"0-100":-0.44,"0-47":-1.41,"2-29":-0.76,"2-17":-0.95};
  var board159={"44":{"rank":1,"name":"荀彧","w":793,"n":1186,"rate":66.9},"8":{"rank":2,"name":"甘宁","w":1433,"n":2390,"rate":60.0},"14":{"rank":3,"name":"曹操","w":745,"n":1259,"rate":59.2},"5":{"rank":4,"name":"马超","w":505,"n":872,"rate":57.9},"42":{"rank":5,"name":"王荣","w":989,"n":1713,"rate":57.7},"46":{"rank":6,"name":"界徐盛","w":959,"n":1715,"rate":55.9},"9":{"rank":7,"name":"吕蒙","w":1733,"n":3158,"rate":54.9},"24":{"rank":8,"name":"魏延","w":1162,"n":2130,"rate":54.6},"47":{"rank":9,"name":"钟会","w":1200,"n":2245,"rate":53.5},"36":{"rank":10,"name":"徐晃","w":1308,"n":2450,"rate":53.4},"4":{"rank":11,"name":"赵云","w":848,"n":1598,"rate":53.1},"23":{"rank":12,"name":"黄忠","w":849,"n":1646,"rate":51.6},"48":{"rank":13,"name":"魔张飞","w":674,"n":1332,"rate":50.6},"40":{"rank":14,"name":"孙策","w":614,"n":1228,"rate":50.0},"11":{"rank":15,"name":"周瑜","w":1200,"n":2453,"rate":48.9},"12":{"rank":16,"name":"大乔","w":473,"n":1023,"rate":46.2},"25":{"rank":17,"name":"曹仁","w":414,"n":898,"rate":46.1},"3":{"rank":18,"name":"诸葛亮","w":690,"n":1515,"rate":45.5},"43":{"rank":19,"name":"麹义","w":441,"n":975,"rate":45.2},"15":{"rank":20,"name":"司马懿","w":706,"n":1564,"rate":45.1},"28":{"rank":21,"name":"张角","w":295,"n":657,"rate":44.9},"7":{"rank":22,"name":"孙权","w":314,"n":703,"rate":44.7},"39":{"rank":23,"name":"刘禅","w":243,"n":548,"rate":44.3},"32":{"rank":24,"name":"太史慈","w":915,"n":2071,"rate":44.2},"2":{"rank":25,"name":"关羽","w":167,"n":378,"rate":44.2},"10":{"rank":26,"name":"黄盖","w":327,"n":764,"rate":42.8},"1":{"rank":27,"name":"刘备","w":160,"n":374,"rate":42.8},"18":{"rank":28,"name":"郭嘉","w":480,"n":1123,"rate":42.7},"35":{"rank":29,"name":"袁绍","w":688,"n":1635,"rate":42.1},"49":{"rank":30,"name":"谋贾诩","w":134,"n":325,"rate":41.2},"26":{"rank":31,"name":"小乔","w":211,"n":513,"rate":41.1},"27":{"rank":32,"name":"周泰","w":197,"n":479,"rate":41.1},"29":{"rank":33,"name":"于吉","w":75,"n":189,"rate":39.7},"22":{"rank":34,"name":"貂蝉","w":132,"n":333,"rate":39.6},"20":{"rank":35,"name":"华佗","w":152,"n":386,"rate":39.4},"16":{"rank":36,"name":"夏侯惇","w":71,"n":181,"rate":39.2},"41":{"rank":37,"name":"左慈","w":127,"n":326,"rate":39.0},"21":{"rank":38,"name":"吕布","w":166,"n":436,"rate":38.1},"13":{"rank":39,"name":"陆逊","w":72,"n":190,"rate":37.9},"37":{"rank":40,"name":"董卓","w":358,"n":949,"rate":37.7},"6":{"rank":41,"name":"黄月英","w":359,"n":968,"rate":37.1},"38":{"rank":42,"name":"鲁肃","w":91,"n":251,"rate":36.3},"17":{"rank":43,"name":"张辽","w":141,"n":397,"rate":35.5},"45":{"rank":44,"name":"姜维","w":55,"n":164,"rate":33.5},"34":{"rank":45,"name":"颜良文丑","w":62,"n":185,"rate":33.5},"33":{"rank":46,"name":"庞德","w":50,"n":155,"rate":32.3}}
  function scoreOption(o, ctx, sh) {
    var ids = resolveIds(o);
    var name = (o && o.label) || '';
    var base = SK && SK.scoreIds ? SK.scoreIds(ids, { role: ctx.role || '' }) : 0;
    var syn = 0, best = null, bestV = -1;
    for (var i = 0; i < ids.length; i++) {
      var s = SK ? SK.byId(ids[i]) : null;
      if (!s) continue;
      if (s.v > bestV) { bestV = s.v; best = s; }
      syn += synergy(s, sh);
    }
    /* 服务端没带技能、本地表也没有 → 只能给档位分，不能用 0 分当「都一样」 */
    var local = localOf(name);
    if (!ids.length && local) base = local.v;
    var tier = tierOf(name, ids);
    var adjust120=0
    if(ids.length===1){
      var pick120=ids[0]
      if(Number.isInteger(ctx.pos120))adjust120=sim120[ctx.pos120+'-'+pick120]||0
      else if(ctx.pos120===null)adjust120=((sim120['0-'+pick120]||0)+(sim120['1-'+pick120]||0)+(sim120['2-'+pick120]||0))/3
    }
    var ev=ids.length===1&&ctx.v144?evidence144(ids[0],ctx,sh):{bonus:0,why:''}
    const ref=ctx.v144&&ids.length===1&&board159[ids[0]]
    if(ref){
      const pct=(ref.w+90)/(ref.n+180)*100
      const refWeight=Number.isInteger(ctx.pos120)?.35:.50
      const neutral=base+(TIER_BONUS[tier]||0)+adjust120
      const shift=Math.max(-21,Math.min(25,refWeight*(93+2.35*(pct-50)-neutral)))
      ev.bonus+=shift
      ev.why+=' 榜单'+ref.rate+'% ('+ref.n+') '+shift.toFixed(1)
      if(ev.data)ev.data.board159={...ref,adjust:+shift.toFixed(2)}
    }
    if(ref&&ids[0]===6){
      ev.bonus-=18
      ev.why+=' 奇才低胜率校正-18'
      if(ev.data)ev.data.correction160=-18
    }
    base+=adjust120+ev.bonus
    // 协同最多加 10：手牌是辅助项，不能盖过技能本身档次
    return {
      score: base + (TIER_BONUS[tier] || 0) + Math.min(10, syn),
      reason: (adjust120?'模拟修正'+adjust120.toFixed(1)+' ':'')+(best ? best.name : (local ? '本地武将表' : '无技能信息')) +
        '·' + tier + (syn > 0 ? '+协同' : '')+ev.why, evidence144:ev.data,
      tier: tier,
      skill: best
    };
  }

  /* 主入口：pick(options, ctx) -> {option, score, reason, ranked} */
  function official244(o){
    const ids=resolveIds(o).filter(k=>k!==100)
    const ref=ids.length===1&&board159[ids[0]]
    return ref&&ref.rank<=10?ref:null
  }
  function pick(options, ctx) {
    var list = options || [];
    var sh = shape(ctx && ctx.hand);
    var best = null, ranked = [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o || o.id == null || o.enabled === false) continue;
      var r = scoreOption(o, ctx || {}, sh);
      const ref244=ctx?.v144&&official244(o)
      const sid335=resolveIds(o).filter(k=>k!==100)
      const gan335=sid335.length===1&&sid335[0]===8&&ctx?.role!=='L'
      const order244=ref244?gan335?(ctx?.role==='F'?11:10.5):ref244.rank:99
      if(gan335&&ref244)r.reason=(ctx?.role==='F'?'农民禁用自动奇袭 ':'身份未定，降低随机误伤风险 ')+r.reason
      if(ref244)r.reason='官方第'+ref244.rank+'名 '+ref244.name+' '+ref244.rate+'% '+r.reason
      ranked.push({ order244, id: o.id, label: o.label, score: Math.round(r.score), tier: r.tier, evidence144:r.evidence144, reason: r.reason });
      if (!best || order244<best.order244 || order244===best.order244&&r.score > best.score) {
        best = { order244,option: o, score: r.score, reason: r.reason, skill: r.skill, tier: r.tier };
      }
    }
    ranked.sort(function (a, b) { return a.order244-b.order244||b.score - a.score; });
    if (!best) return { option: null, score: 0, reason: '无可用候选', ranked: ranked };
    return {
      option: best.option, score: Math.round(best.score),
      reason: best.reason, tier: best.tier, skill: best.skill, ranked: ranked
    };
  }

  return {
    official244,observed144:observed144, pick: pick, shape: shape, synergy: synergy, scoreOption: scoreOption,
    resolveIds: resolveIds, tierOf: tierOf, GEN: GEN, TIER_BONUS: TIER_BONUS
  };
})(XCPokerEngine,XCPokerSkills);
var XCPokerBid=(function (E) {
  'use strict';

  var T = E.TYPE;    // 牌型枚举（不是阈值！阈值见 THRESH）

  /* 阈值：v2 分数量纲下的门槛。注意别叫 T —— 上面 T 已经是牌型枚举了，
   * 曾经用 T 当阈值，结果 `score >= TYPE对象` 恒为 false，一次也不叫。 */
  var THRESH = 17;

  /* v2 权重。改这里必须重跑 BID=1 的 A/B —— 单独调某一项在这个量纲下很容易被别的项吃掉。 */
  var W = {
    bj: 9,          // 大王
    sj: 7,          // 小王
    two: 5,         // 2
    ace: 2.5,       // A
    bomb: 7,        // 每个炸弹
    rocket: 11,     // 双王（在单王基础上再补，凑成王炸的价值）
    hand: 4.2,      // 每少一手（相对 handBase=10 手基准）
    handBase: 10,   // 17 张随机手牌的实测中位手数（4000 组抽样）；按张数等比缩放
    run: 2,         // 每个连型（顺子/连对/飞机）额外加一点：这些牌型别人不好压
    bottomBig: 3,   // 底牌里的王/2
    bottomAce: 1.5, // 底牌里的 A
    bottomPair: 2.5 // 底牌与手牌同点（补成对子）
  };

  function cntOf(ranks) {
    var c = {};
    for (var i = 0; i < ranks.length; i++) c[ranks[i]] = (c[ranks[i]] || 0) + 1;
    return c;
  }

  /* ---------------- 敌将威胁表（0.3.102） ----------------
   * 键是 skills.js 的技能 id；值是「对手（农民）带这个技能时，我的叫分要扣多少分」。
   * 量纲与 v2 相同：THRESH=17；离线实测 1 分 ≈ 0.9pp 地主胜率。
   *
   * 标定（2026-12-15，greedy/NO_SEARCH，policy 坐 1 号位）：
   *   单对手带技能（BID=0 随机地主 6000 局）测「地主胜率跌幅」：
   *     39 享乐(刘禅) -36.6pp → 40（封顶，只剩 score≥57 的怪物牌会叫）
   *     21 无双(吕布) -27.9pp → 24   1 仁德(刘备) -19.6pp → 18
   *     36 断粮(徐晃) -14.3pp → 20   27 不屈(周泰) -10.5pp → 9
   *     22 闭月(貂蝉) -10.1pp → 9    43 伏骑(麹义)  -6.1pp → 6
   *     12 国色(大乔)  -5.7pp → 6    24 奇谋(魏延)  -3.3pp → 4
   *     46 破军(界徐盛) +0.5pp → 1（单对手不痛；双农民各带才 -9pp）
   *   权重取「跌幅 ÷ 0.9 ≈ 折合分数」（离线 1 分 ≈ 0.9pp 地主胜率），并参照
   *   「同一手牌当地主 vs 当农民」平滑胜率差：39/36/1/21 同分下当农民更优，
   *   才给到 18~40；27/22/12/24 等差值接近 0 的只做小幅下调，避免过度不叫。
   *   其余技能未单独跑，按「两对手各带一份」的地主胜率跌幅 ÷2 折算（BID=1，1500 局）。
   * 44 节命 sim 只模拟了「自己 6~10 张剪到 5 张」且被门槛 k=6 压住，测不出真实威胁
   *   （被压也能发动、能拆掉成型手牌），按用户实感（荀彧）手工给 12。
   * 30 伪帝：农民开局直接抢地主 3 张并换身份，手工给 14。
   * 没列/为 0 的技能 = 对地主没有可测的额外伤害（纯自用、或只在自己当地主时强）。
   */
  var THREAT = {
    1: 18,    // 仁德（刘备）：牌权在手把废牌塞给地主，3 次（实测很伤）
    2: 3,     // 武圣（关羽）：一次出 ≥2 张红牌多甩一张废牌
    3: 2,     // 观星（诸葛亮）：看 6 拿 1 复制
    4: 3,     // 冲阵（赵云）：压牌/被压各抢 1 张
    5: 2,     // 铁骑（马超）：打出后别人不能压，2 次
    6: 3,     // 奇才（黄月英）：开局保送炸弹、炸弹 ×2
    7: 3,     // 制衡（孙权）：弃 1 摸 1，3 次
    8: 4,     // 奇袭（甘宁）：弃地主一张随机牌，3 次
    9: 2,     // 克己（吕蒙）：不压摸一张手里有的
    11: 2,    // 英姿（周瑜）：开局看 5 拿 2
    12: 6,    // 国色（大乔）：方片令地主跳过下次压牌，3 次
    14: 2,    // 奸雄（曹操）：被压最小牌点数 +1
    15: 3,    // 反馈（司马懿）：被压拿走压牌 1-2 张，2 次
    16: 1,    // 刚烈（夏侯惇）：被压把 1-3 张塞回地主手里
    17: 1,    // 突袭（张辽）：上家出牌后换走 1 张
    18: 5,    // 遗计（郭嘉）：打出的牌收回手里，2 次
    19: 1,    // 洛神（甄姬）：开局摸牌赌连黑
    20: 1,    // 急救（华佗）：摸一张能组牌型的牌，2 次
    21: 24,   // 无双（吕布）：单张点数 +8（至 A），6 次
    22: 9,    // 闭月（貂蝉）：地主有牌权时强制选牌 + 禁主动技，2 次
    23: 5,    // 烈弓（黄忠）：压牌后弃地主最大 5 张里的 1 张，4 次
    24: 4,    // 奇谋（魏延）：同点或更小也能压单/对/三/三带，2 次
    26: 2,    // 红颜（小乔）：拿走地主打出的红桃牌，4 次
    27: 9,    // 不屈（周泰）：不压就弃最小单张，5 次
    28: 1,    // 鬼道（张角）：被压 2 次得癞子
    29: 1,    // 蛊惑（于吉）：扣置压牌
    30: 14,   // 伪帝：农民开局抢地主 3 张并换身份
    32: 2,    // 天义（太史慈）：出牌后摸 J/Q/K，5 次
    33: 2,    // 猛进（庞德）：出 ≥3 张后弃一张相邻牌，4 次
    34: 1,    // 双雄（颜良文丑）：对子点数 +6（至 A），5 次
    35: 2,    // 血裔（袁绍）：开局白给王 + 一对 2
    36: 20,   // 断粮（徐晃）：开局削地主最大 5 张里的 2 张并摸走 1 张
    37: 3,    // 暴虐（董卓）：抢地主可直接成为地主 + 摸 2 弃 1
    38: 2,    // 缔盟（鲁肃）：摸 2 与人换座
    39: 40,   // 享乐（刘禅）：压他一次塞地主一张 <7 废牌，4 次（最凶，实测 -37pp）
    40: 1,    // 激昂（孙策）：他人出牌后手牌 ≤10 得癞子，1 次
    42: 1,    // 丰姿（王荣）：复制自己最左/最右/最中一张
    43: 6,    // 伏骑（麹义）：手牌最多者不能压（对面手牌最多时拖节奏）
    44: 12,   // 节命（荀彧）：把 ≤10 张角色随机弃到 5 张，专拆成型牌型
    45: 5,    // 挑衅（姜维）：地主不压就看 3 弃 1，2 次
    46: 1,    // 破军（界徐盛）：被压后扣地主 3 张（逐次归还），单对手不痛
    47: 2,    // 权计（钟会）：存权换牌，5 次
    48: 3,    // 灼魂（张飞）：每出 2 次牌拿一张手里有的
    49: 2,    // 乱朝（谋贾诩）：明置地主牌，全明得 3 张 2
    100: 2    // 强易：开局换对手一张牌（拿一张还一张）
  };
  /* 两个对手各带一份就按两份线性扣（同一技能每人最多算 1 份）；封顶防止扣穿 */
  var THREAT_CAP = 40;
  /* A/B 扫描用全局倍率：1 = 表值（POKER_BID_K 覆盖） */
  var THREAT_SCALE = 1;

  /* oppSkills 支持两种形状：
   *   [[skillId,...], [skillId,...]]   每个对手一个列表（autoplay / sim 用这种）
   *   [skillId, ...]                   单列表（单测/简写）
   * 返回 { pen: 要扣的正分, hits: [{id, n, w}] 按 w 降序 } */
  // 只用可见的敌将和手牌。对高五张精确枚举，对全手随机移除估计单张边际损失。
  function damage144(ranks,skills){
    if(!ranks.length||ranks.length>32||!skills||!skills.length)return {pen:0,hits:[]}
    var rows=Array.isArray(skills[0])?skills:[skills],a=ranks.slice().sort(function(x,y){return y-x})
    var baseline=E.splitHand(a).length,counts=cntOf(a),cache={}
    function cost(i,j){
      var k=a[i]+'-'+a[j]
      if(cache[k]!=null)return cache[k]
      var left=a.filter(function(_,idx){return idx!==i&&idx!==j}),after=cntOf(left)
      var loss=Math.max(0,E.splitHand(left).length-baseline)*2.1
      for(var r in counts){
        var n=counts[r]-(after[r]||0)
        if(n<=0)continue
        if(counts[r]===4)loss+=5
        else if(counts[r]>=2&&after[r]===1)loss+=.8
        if(+r>=15)loss+=n*1.3
      }
      if(counts[16]&&counts[17]&&(!after[16]||!after[17]))loss+=6
      return cache[k]=loss
    }
    function expected(n,two){
      var m=Math.min(n,a.length),sum=0,num=0
      for(var i=0;i<m;i++){
        if(two&&m>=2){for(var j=i+1;j<m;j++){sum+=cost(i,j);num++}}
        else {sum+=cost(i,-1);num++}
      }
      return sum/Math.max(1,num)
    }
    var hits=[],total=0,seats=0
    rows.slice(0,2).forEach(function(row){
      var hit=false
      Array.from(new Set(row.map(Number))).forEach(function(id){
        var v=0
        if(id===36)v=expected(5,true)
        else if(id===23)v=expected(5,false)*1.25
        else if([4,8,45,46].includes(id))v=expected(a.length,false)*({4:1.25,8:1.7,45:1.5,46:1.8}[id])
        else return
        hit=true
        hits.push({id:id,cost:+v.toFixed(2)});total+=v
      })
      if(hit)seats++
    })
    if(seats===2)total*=1.15
    return {pen:Math.min(10,Math.round(total*10)/10),hits:hits}
  }

  function threatOf(oppSkills) {
    var lists = [], i, j, k;
    if (oppSkills && oppSkills.length) {
      if (oppSkills[0] != null && typeof oppSkills[0] === 'object') {
        for (i = 0; i < oppSkills.length; i++) lists.push(oppSkills[i] || []);
      } else {
        lists.push(oppSkills);
      }
    }
    var cnt = {}, hits = [], total = 0, id;
    for (i = 0; i < lists.length; i++) {
      for (j = 0; j < lists[i].length; j++) {
        id = Number(lists[i][j]);
        if (!isFinite(id) || THREAT[id] == null) continue;
        cnt[id] = (cnt[id] || 0) + 1;
      }
    }
    for (k in cnt) {
      var n = Math.min(2, cnt[k]);          // 只有两个对手，多给不叠加
      if (n <= 0) continue;
      var w = THREAT[k] * n * THREAT_SCALE;
      total += w;
      hits.push({ id: +k, n: n, w: Math.round(w * 100) / 100 });
    }
    hits.sort(function (a, b) { return b.w - a.w || a.id - b.id; });
    if (total > THREAT_CAP) total = THREAT_CAP;
    if (total < 0) total = 0;
    total = Math.round(total * 100) / 100;
    return { pen: total, hits: hits };
  }

  /* 原来的 10 行判据，原样保留：A/B 的对照组必须是「一点没改」的版本，
   * 否则测出来的差异说不清是新模型好还是阈值松。 */
  function legacy(ranks) {
    var s = 0, cnt = cntOf(ranks), k;
    for (k in cnt) {
      var r = +k, n = cnt[k];
      if (r === 17) s += 8 * n;
      else if (r === 16) s += 6 * n;
      else if (r === 15) s += 4 * n;
      else if (r === 14) s += 2 * n;
    }
    for (k in cnt) if (cnt[k] === 4) s += 6;
    return s;
  }

  /* 底牌协同：叫分阶段底牌通常是暗的（明牌局才可见），传进来才算。
   * 有底牌时它一定会进我的手 —— 所以是「确定收益」，不是概率。 */
  function bottomBonus(cnt, bottom) {
    var s = 0;
    if (!bottom || !bottom.length) return s;
    for (var i = 0; i < bottom.length; i++) {
      var r = bottom[i];
      if (r === 16 || r === 17) s += W.bottomBig;
      else if (r === 15) s += W.bottomBig;
      else if (r === 14) s += W.bottomAce;
      if ((cnt[r] || 0) >= 1) s += W.bottomPair;      // 补成对子/三张/炸弹
      if ((cnt[r] || 0) === 1) s += W.bottomPair;     // 再补一张就是三张，额外算一次
    }
    return s;
  }

  /* ranks: 17 张手牌的 rank 数字（3..17） */
  function bid150(ranks,score){
    function hist(h){const c=Array(18).fill(0);for(const x of h)c[x]++;return c}
function hand(h){
 const c=hist(h);let run=0,long=0,pair=0,pl=0
 for(let v=3;v<=14;v++){
  run=c[v]?run+1:0;long=Math.max(long,run);pair=c[v]>=2?pair+1:0;pl=Math.max(pl,pair)
 }
 return [h.length/16,...[1,2,3,4].map(n=>c.filter(k=>k===n).length/5),c[14]/3,c[15]/3,c[16],c[17],long/8,pl/5]
}

    const net=[[0.14120490738651503,0.10682135968635617,-0.056252376214010726,0.016724889151913065,0.12228657104193412,-0.12328920273564134,0.04979711235471441,-0.09896675401372879,0.13821202137829575,0.09237572064393886,0.36796947926635676,-0.34360323364805506,-0.032002891570077394,0.1703805477988682],[-0.1828561827817017,0.10049183603933423,-0.1269148880152958,0.0279608454272191,0.06304507854943049,0.08927128369393238,0.13758244169052164,-0.2044723629766303,-0.2327943576607501,0.03146786174359203,-0.2862848022985945,0.20620944984792744,0.1954252479757909,-0.14488188351996434],[0.15354028037033535,0.09854337748605155,0.036383709628098726,-0.01047891786620737,0.1039665905074039,-0.04600343996049472,-0.15670503799373256,-0.010219095737821265,-0.07647739399120028,0.05889852078840263,-0.005000677266123937,-0.2673751328900246,-0.03269422770646945,0.061604518596927],[-0.16388187609608457,-0.2283447509497648,-0.1544395183107753,0.04739562365725049,0.11870450436486801,-0.09134561550669115,0.10950418891362243,0.022769368182272976,-0.16838502978151165,0.02379951651548661,-0.08290575537899977,0.23321279849067827,0.23458548590421033,-0.09701360316931247],[-0.07092918531144857,0.04612771177164424,0.1390295816649746,-0.08137896081943391,0.035068069791644244,-0.0732412370127912,0.07750329456978602,-0.18535249178600374,0.017775617164809392,0.019707355456293735,-0.13473365598807593,0.030343429913910286,0.007499380677499367,-0.03963616356339553],[-0.11158007877634599,0.05054589898664727,0.17585152889802255,-0.021395285692442614,0.12227908791544848,0.049167512357006,0.02922037506226253,0.09188439735127568,0.16252027111709197,-0.10810346889401751,-0.09152466694308384,-0.2515879225115177,0.05841392045137012,0.023987100778807006],[0.12847556380317338,-0.0799298819135906,-0.014936046628484894,-0.01691073128403886,-0.11201394293178774,-0.22034886472290496,-0.07607133131028995,0.03443039261967745,0.09414989107884071,0.17048358050848691,0.23724610737508212,-0.15908789599019107,0.16410948248269977,0.09419829972410544],[-0.17815748662704461,0.17047155197170977,-0.12464180973784793,-0.01957253830459491,0.17796744207782866,-0.19313296291147192,0.08889996408102721,0.09399964848115931,0.010365065954042314,-0.15714143665915054,0.11897242370169342,0.05489145592060076,0.14366401977938137,-0.011686549697930051]]
    const x=[1,score/30,...hand(ranks)]
    let z=0
    for(const w of net){
      let a=0
      for(let j=0;j<x.length;j++)a+=w[j]*x[j]
      z+=Math.tanh(a)*w[x.length]
    }
    return Math.min(5,Math.max(-5,(1/(1+Math.exp(-z))-.5)*50))
  }
  function strength(ranks, opts) {
    var o = opts || {};
    var cnt = cntOf(ranks), r, k;
    var parts = { big: 0, bomb: 0, hands: 0, run: 0, bottom: 0 };

    for (k in cnt) {
      r = +k;
      var n = cnt[k];
      if (r === 17) parts.big += W.bj * n;
      else if (r === 16) parts.big += W.sj * n;
      else if (r === 15) parts.big += W.two * n;
      else if (r === 14) parts.big += W.ace * n;
      if (n === 4) parts.bomb += W.bomb;
    }
    if (cnt[16] && cnt[17]) parts.bomb += W.rocket;

    /* 手数：用 engine 的拆牌结果，跟实际出牌时的拆法一致（不拆炸弹）。
     * 基准必须按张数缩放：17 张中位 10 手，3 张的「中位」是 2 手，
     * 拿 10 去减 3 张牌的手数会平白多给 30 分（线上叫分永远 17 张，
     * 但测试和离线脚本会喂短手牌，不能让它崩）。 */
    var groups = [];
    try { groups = E.splitHand(ranks) || []; } catch (e) { groups = []; }
    var base = Math.max(1, Math.min(W.handBase, W.handBase * ranks.length / 17));
    parts.hands = (base - groups.length) * W.hand;

    for (var i = 0; i < groups.length; i++) {
      var t = groups[i] && groups[i].type;
      if (t === T.STRAIGHT || t === T.SP || t === T.PLANE ||
          t === T.PLANE1 || t === T.PLANE2) parts.run += W.run;
    }

    parts.bottom = bottomBonus(cnt, o.bottom);

    // 叫分阶段不公开对手武将，旧回放携带的技能也不能进入评估。
    var threat=0;
    var score = parts.big + parts.bomb + parts.hands + parts.run + parts.bottom + (parts.threat || 0);
    if(o.v150&&ranks.length===17&&!(o.bottom&&o.bottom.length)){
      const delta=bid150(ranks,Math.round((score+threat)*10)/10)
      parts.delta150=threat>0?Math.min(0,delta):delta
      score+=parts.delta150
    }
    return { score: Math.round(score * 10) / 10, parts: parts, hands: groups.length, threat: threat };
  }

  /* 叫 / 不叫。model: 'legacy' | 'v2' */
  function grab(ranks, opts) {
    var o = opts || {};
    if (o.model === 'legacy') {
      return legacy(ranks) >= (o.t != null ? o.t : 13);
    }
    return strength(ranks, o).score >= (o.t != null ? o.t : THRESH);
  }

  return {
    damage144:damage144, W: W, THREAT: THREAT, THREAT_CAP: THREAT_CAP,
    strength: strength, legacy: legacy, grab: grab, threatOf: threatOf,
    THRESH: THRESH,
    setThreshold: function (v) { var n = Number(v); if (isFinite(n)) THRESH = n; return THRESH; },
    setThreatScale: function (v) {
      var n = Number(v);
      if (isFinite(n) && n >= 0) THREAT_SCALE = n;
      return THREAT_SCALE;
    },
    threatScale: function () { return THREAT_SCALE; }
  };
})(XCPokerEngine);
var XCPokerAuto=(function (E, P, M, MEM, TR, SK, G, BID) {
  'use strict';
function boost188(E,v){
 const me=v.selfSeat,ld=v.seats?.find(t=>t.role===1)?.id,h=v.hand||[],lp=v.lastPlay?.cards||[]
 if(ld==null||v.turnSeat!==me||!h.length||v.pending||v.decision||v.trustee||v.ended||v.leaving||v.trusteePending||h.some(c=>c.locked||c.disabled||c.wild||c.wildSkill||c.id==null))return
 const last=E.classify(lp.map(c=>c.rank)),r=h.map(c=>c.rank)
 if(lp.length&&(!last||me!==ld&&v.lastPlay.seat!==ld&&h.length!==lp.length))return
 const whole=E.classify(r)
 if(whole&&(!last||E.beats(whole,last)))return
 let best
 for(const sk of v.skills||[]){
  const id=sk.id
  if(![21,34].includes(id)||!sk.enabled||sk.remaining===0)continue
  const width=id===21?1:2
  if(last&&(lp.length!==width||new Set(lp.map(c=>c.rank)).size!==1))continue
  for(let k=3;k<14;k++){
   const cards=h.filter(c=>c.rank===k)
   if(cards.length!==width)continue
   const power=Math.min(14,k+(id===21?8:6))
   if(last&&power<=last.main)continue
   const rest=r.filter(a=>a!==k),out=!rest.length,one=!!E.classify(rest)
   const press336=id===21&&last&&last.main>=10&&power===14&&k<=last.main&&
     (me===ld||v.lastPlay.seat===ld)&&v.seats.some(t=>t.id===v.lastPlay.seat&&t.count>0&&t.count<=3)&&
     E.splitHand(rest).length===E.splitHand(r).length&&!E.splitHand(r).some(t=>t.ranks?.length>=5&&t.ranks.includes(k))
   if(!out&&!one&&!press336&&(!last||k>last.main||E.splitHand(rest).length>=E.splitHand(r).length))continue
   if(!last&&(!one||power<13||E.isBomb(E.classify(rest))))continue
   const score=(out?1000:one?100:0)+power*.5-k
   if(!best||score>best.score)best={id,score,phase:'before',cards:cards.map(c=>c.id),ranks:cards.map(c=>c.rank),route180:out?'boost-out':one?'boost-close':'boost-cover',power}
  }
 }
 return best
}
  let refresh253=null
  let attempts358=0,sent200='',at200=0,gen200='',exchange200=''
  function hand200(v){return (v.hand||[]).map(c=>c.id+'_'+c.rank).join(',')}
  function key200(v){return JSON.stringify([v.selfSeat,hand200(v),v.lastPlay?.seat,hand200({hand:v.lastPlay?.cards}),v.history?.length,v.history?.slice(-1)[0]?.step])}
  let stop294=false
  const refused289=new Set()
  function state289(v){return JSON.stringify([v.selfSeat,motion230(v),(v.hand||[]).map(c=>c.id+'_'+c.rank).sort(),v.lastPlay?.seat,(v.lastPlay?.cards||[]).map(c=>c.rank).sort()])}
  const stamp289=(state,r)=>state+'|'+r.slice().sort((a,b)=>a-b).join()
  function reject289(ticket){
    if(!ticket?.ranks?.length||!ticket.state289)return
    if(refused289.size>=128)refused289.delete(refused289.values().next().value)
    refused289.add(stamp289(ticket.state289,ticket.ranks))
  }
  function filter289(v,list){
    if(!refused289.size)return list
    const state=state289(v)
    return list.filter(c=>!refused289.has(stamp289(state,c.ranks)))
  }
  let pending230=null,menu230=new Set(),qixiWait230=null
  // Automatic follow-ups only. Native manual commands never enter this gate.
  let permit460=null,settle431=null
  function native460(){
    try{return host.getTransport()?.window460?.()||null}catch{return null}
  }
  function wait431(v){
    const q=settle431
    if(!q)return false
    if(v.ended||v.leaving||motion230(v)!==q.motion||v.turnSeat!==v.selfSeat){settle431=null;return false}
    const k=v.skills?.find(t=>t.id===8),ts=now(),elapsed=ts-q.at
    const close=why=>{
      const w=native460()
      permit460=why==='ready'&&w?{key:w.key,motion:q.motion,hand:hand200(v),left:q.left,at:ts}:null
      if(!permit460)qixiWait230=q.motion
      try{TR?.event?.({k:'chain431',pkg:'0.3.500',why,elapsed,left:q.left,motion:q.motion,prior460:q.key,option460:w?.key,clock460:w?.ms,stable460:q.since==null?0:ts-q.since})}catch(_){}
      settle431=null;fresh159=true;empty159=0;return false
    }
    if(elapsed>2900)return close('not-ready')
    const w=native460()
    if(w&&w.ms<4900)return close('deadline')
    if(v.trustee||v.trusteePending||v.phase==='ended')return close('unavailable')
    if(k?.remaining===0||v.hand?.length<2)return close('exhausted')
    let allowed=false
    try{allowed=host.getTransport()?.ready431?.()===true}catch(_){}
    if(!w||!w.ready||w.code!==0||w.card!==q.card||v.pending||v.decision||!v.canHint||!k?.enabled||k.remaining!==q.left||pending188.has(8)||!allowed){
      q.since=null;return true
    }
    const stamp=w.key+"|"+hand200(v)+'|'+(v.seats||[]).map(s=>s.count).join()+'|'+v.history?.at(-1)?.seq126
    if(q.since==null||stamp!==q.stamp){q.stamp=stamp;q.since=ts;return true}
    if(elapsed<(w.key===q.key?2050:1100)||ts-q.since<800)return true
    return close('ready')
  }

  function motion230(v){
    const rows=(v.history||[]).filter(x=>x.type==='play'||x.type==='pass')
    return [rows.length,rows.at(-1)?.seq126,rows.at(-1)?.seat].join('/')
  }
  function hidden230(v){
    if(v.canPass&&!v.lastPlay?.cards?.length&&v.lastPlay?.seat==null){
      const hist=v.history||[]
      for(let i=hist.length-1;i>=0;i--){
        const p=hist[i]
        if(p.type!=='play')continue
        const tail=hist.slice(i+1)
        return p.seat!==v.selfSeat&&tail.filter(x=>x.type==='pass').length<2&&tail.some(x=>x.type==='gain'&&x.origin==='played'&&x.from===p.seat)
      }
    }
    return [0,1,2].includes(v.lastPlay?.seat)&&v.lastPlay.seat!==v.selfSeat&&!v.lastPlay.cards?.length
  }
  function ticket230(v,entry,ranks){
    return {state289:state289(v),me:v.selfSeat,entry,hand:hand200(v),action:motion230(v),start:now(),ranks:ranks?.slice()||[],n:v.history?.length||0,seq:v.history?.at(-1)?.seq126}
  }
  function arm230(p){
    pending230=p
    if(p.entry)p.entry.ack230='waiting'
  }
  function reconcile230(v){
    const p=pending230
    if(!p)return false
    const finish=(code,row)=>{
      if(pending500&&code==='confirmed'&&row?.type===pending500.act&&handRanks(row.cards||[]).sort().join()===pending500.r)count500++
      pending500=null
      if(p.entry){
        p.entry.ack230=code
        p.entry.wait230=Math.max(0,now()-p.start)
        if(row)p.entry.actual230={type:row.type,ranks:handRanks(row.cards||[]),seq:row.seq126}
      }
      pending230=null
      if(code!=='confirmed'){fresh159=true;empty159=0}
      return false
    }
    if(v.selfSeat!==p.me)return finish('seat-change')
    const h=v.history||[]
    const row=h.find((x,i)=>(Number.isInteger(p.seq)&&Number.isInteger(x.seq126)?x.seq126>p.seq:i>=p.n)&&x.seat===p.me&&(x.type==='play'||x.type==='pass'))
    if(row){
      const key=r=>r.slice().sort((a,b)=>a-b).join()
      const same=p.ranks.length?row.type==='play'&&key(handRanks(row.cards||[]))===key(p.ranks):row.type==='pass'
      return finish(same?'confirmed':'different',row)
    }
    if(v.ended)return finish('end-unverified')
    if(v.trustee||v.trusteePending)return finish('trustee')
    if(now()-p.start<1800)return true
    if(now()-p.start<3000&&(motion230(v)!==p.action||p.hand!==hand200(v)||v.turnSeat!==p.me))return true
    if(motion230(v)!==p.action||p.hand!==hand200(v)||v.turnSeat!==p.me)return finish('advanced')
    if(!p.refresh&&v.canHint&&!v.decision){
      p.refresh=true;if(p.entry)p.entry.refresh253=true
      try{host.getTransport()?.requestHint(true)}catch(_){}
    }
    if(!v.decision&&now()-p.start>=(v.pending?5000:4200)){
      finish('timeout')
      fail('出牌等待牌史确认超时')
    }
    return true
  }
  const seen3=new Set()
  const observed188=new Map(),pending188=new Map()
  function uses188(v,id){
    const me=v.seats?.find(t=>t.id===v.selfSeat)
    const n=me?.skillUses?.[id]
    if(Number.isInteger(n))return n
    const left=v.skills?.find(k=>k.id===id)?.remaining,limit=SK.byId(id)?.n
    if(Number.isInteger(left)&&limit>=left)return limit-left
    return me?.skillUses?0:null
  }
  function reconcile188(v){
    for(const [id,p] of pending188){
      const n=uses188(v,id)
      if(n!=null&&p.start!=null&&n>p.start)p.row.booked=true
      const changed=hand200(v)!==p.hand
      if(id===8&&p.card230!=null){
        const tail=(v.history||[]).filter((x,i)=>Number.isInteger(p.seq249)&&Number.isInteger(x.seq126)?x.seq126>p.seq249:i>=p.history210)
        const discarded=seat=>tail.find(x=>x.type==='discard'&&x.seat===seat&&(seat!==v.selfSeat||x.cards?.some(c=>c.id===p.card230||c.rank===p.rank230)))
        const own=discarded(v.selfSeat)
        const foe=tail.find(x=>x.type==='discard'&&[0,1,2].includes(x.seat)&&x.seat!==v.selfSeat)
        if(foe){
          p.row.observedSeat249=foe.seat
          p.row.hit249=enemy160(v,foe.seat)?'enemy':'ally'
        }
        const gone=!v.hand.some(c=>c.id===p.card230)
        p.row.discard230=!!(gone&&own)
        const step=motion230(v)===p.motion249
        const ack=host?.getTransport?.()?.ack288?.()
        const match=ack?.card===p.card230&&ack.target351===p.target230&&ticket281?.native288&&p.motion249===ticket281.motion
        if(match&&ack.code!=null)p.row.reply288=ack.code
        if(match&&ack.used&&gone)p.row.booked=true
        const rejected288=match&&Number.isInteger(ack.code)&&ack.code!==0
        const left=v.skills?.find(k=>k.id===8)?.remaining
        if(Number.isInteger(p.left249)&&p.left249>0&&left===p.left249-1)p.row.booked=true
        p.row.confirm249=p.row.booked&&gone?'counter-hand':gone&&own&&foe?'paired-events':foe?'enemy-only':'pending'
        if(step&&gone&&own&&foe&&now()-p.time>=500)p.row.paired249=true
        p.row.foeDiscard230=!!foe&&p.row.hit249==='enemy'
        // Never start another activation on the strength of an early counter alone.
        const settled358=!!(gone&&own&&foe&&foe.seat===p.target230&&p.row.booked&&(!Number.isInteger(p.left249)||left===p.left249-1))
        const delayed358=!!(foe&&foe.seat!==p.target230)
        if(!rejected288&&!delayed358&&!settled358&&step&&now()-p.time<3200)continue
        if(!p.report281){
          p.report281=true
          const wrong351=!!foe&&foe.seat!==p.target230
          if(wrong351){stop294=true;p.row.booked=false;p.row.paired249=false}
          const ok=!!(!wrong351&&!rejected288&&gone&&(p.row.booked||p.row.paired249))
          p.row.settled450=!!(ok&&settled358)
          p.row.elapsed450=now()-p.time
          if(ok)qixi180.add(p.rid303??p.motion249+'|'+p.card230)
          // No chaining on a missing target event or stale use counter.
          if(!settled358||!ok||!step||!Number.isInteger(left)||left<=0)qixiWait230=p.motion249
          else if(!match||ack?.code!==0||!Number.isInteger(own?.seq126)||!Number.isInteger(foe?.seq126)||own.seq126<=p.seq249||foe.seq126<=p.seq249)qixiWait230=p.motion249
          else settle431={at:now(),motion:p.motion249,left,since:null,card:p.card230,key:p.option358}
          try{TR?.event?.({k:'effect288',option358:p.option358,motion358:p.motion249,ownSeq358:own?.seq126??null,foeSeq358:foe?.seq126??null,left358:left,result358:wrong351?'wrong-target':rejected288?'rejected':settled358?'settled':ok?'partial':step?'timeout':'advanced',pkg:'0.3.500',rid:p.rid303,sid:8,card:p.card230,target351:p.target230,observed351:foe?.seat??null,wrong351,ok,min294:match?ack.min294:null,max294:match?ack.max294:null,n294:match?ack.n294:null,code:p.row.reply288??null,gone,used:!!(match&&ack.used),paired:!!p.row.paired249,elapsed:now()-p.time})}catch{}
          if(rejected288){if(ack.code===1003)stop294=true;p.row.effect200='rejected';pending188.delete(8);qixiWait230=p.motion249;fresh159=true;continue}
          try{TR?.event?.({k:'effect281',sid:8,card:p.card230,gone,booked:!!p.row.booked,paired:!!p.row.paired249,confirm:p.row.confirm249})}catch{}
        }
        if(p.row.paired249&&!p.row.booked){
          p.row.effect200='paired-events';fresh159=true;empty159=0;pending188.delete(id);continue
        }
        if(!gone||!p.row.booked)qixiWait230=p.motion249
      }
      if(p.row.booked&&(![8,10].includes(id)||changed)&&(![21,34].includes(id)||v.turnSeat!==v.selfSeat||v.history?.some((x,i)=>i>=p.history210&&x.type==='play'&&x.seat===v.selfSeat))||now()-p.time>=1650){
        p.row.effect200=p.row.booked?(changed?'hand-changed':'counter-only'):'unconfirmed'
        if(!p.row.booked||id===8&&!changed){fresh159=true;empty159=0}
        if(id===8&&!p.row.booked)p.row.effect200=changed?'changed-unverified':'unconfirmed'
        if(id!==8)receipt303(id,p,p.row.booked?"booked":"unknown")
        pending188.delete(id)
      }
    }
  }
  let confirmed480=null
  function confirm480(bd,accepted){
    const tag=bd.audit144?.plan240?.study480
    if(!accepted||confirmed480||bd.audit144.disabled||tag?.version!==480||tag.key!=='first'||!tag.diff||typeof tag.receipt!=='string'||!['canary','control'].includes(tag.group))return
    if(bd.grab!==(tag.group==='canary')||bd.grab!==tag.changed)return
    confirmed480={version:480,receipt:tag.receipt,id:tag.id,group:tag.group,grab:bd.grab,accepted:true}
  }
  function track470(z){
    if(z?.version!==470||!z.observe||!['first','skill','partner','block','tail'].includes(z.key))return
    exposure470??={version:470}
    exposure470[z.key]=true
    if(z.diff)exposure470[z.key+'Diff']=true
  }
  function track460(z){
    exposure460??={version:460}
    if(!z||z.version!==460)return
    if(z.changed&&['reserve','block','pair','relay','keji'].includes(z.key))exposure460[z.key]=true
    if(z.key==='first')exposure460[z.advice!==z.base?'firstDiff':'firstMatched']=true
    if(z.key==='skill'&&z.signal==='hold')exposure460.skillHold=true
  }
  function track450(t){
    if(t?.version!==450||!['canary','control','shadow'].includes(t.group))return
    if(!exposure450)exposure450={version:450,group:t.group,changed:false}
    if(t.group!==exposure450.group)exposure450.group='mixed'
    if(t.changed===true)exposure450.changed=true
  }
  function context450(v){
    const seats=v.seats||[],ld=seats.find(t=>t.role===1)?.id
    const h=handRanks(v.hand||[])
    return {j:v.selfSeat,ld,h,counts:[0,1,2].map(i=>seats.find(s=>s.id===i)?.count),
      lp:handRanks(v.lastPlay?.cards||[]),rate:Number.isFinite(v.rate)&&v.rate>0?v.rate:1,
      clean:h.length===v.hand?.length&&!v.hand.some(c=>c.locked||c.wild||c.disabled||c.temp||c.wildSkill||c.hidden)}
  }
  function see188(v){
    if(!TR||roundOver)return
    for(const sk of v.skills||[]){
      if(!sk.enabled||sk.remaining===0)continue
      const key=key180(v,sk.id)
      if(observed188.has(key))continue
      const row={k:'op188',sid:sk.id,remaining:sk.remaining,advised:false,submitted:false,booked:false}
      try{row.ctx450=context450(v)}catch(_){}
      observed188.set(key,row)
      try{TR.event(row)}catch(_){}
    }
  }
  function visible440(v){
    return (v.seats||[]).map(t=>({seat:t.id,skills:(t.skillIds||t.skills||[]).map(k=>SK.resolve(k)?.id).filter(k=>Number.isInteger(k)&&k>0&&k<50)}))
  }
  function public188(v){
    return (v.seats||[]).map(t=>{
      const ids=(t.skillIds||t.skills||[]).map(k=>SK.resolve(k)?.id).filter(k=>[5,8,9,14,18,21,22,23,24,29,34,36,42,44,46,47].includes(k))
      return {seat:t.id,skills:ids.map(id=>{
        const used=t.skillUses?.[id],max=SK.byId(id)?.n
        return [id,Number.isInteger(used)&&max?Math.max(0,max-used):null]
      })}
    })
  }

// Random discard can hit either other player. Never automate it with a teammate.
// A free lead with exactly two intact bombs. Don't trade a safe immediate win for an uncertain extra turn.
'use strict'
// All decisions are restricted to supplied natural candidates. No hidden hand input.
function revise340(E,s,a){
 const h=s?.hand,me=s?.selfSeat,ld=s?.landlordSeat,p=s?.lastSeat,L=s?.lastPlay,c=s?.counts
 if(!a||!Array.isArray(h)||!Array.isArray(L)||!Array.isArray(s.candidates)||!c||
  ![0,1,2].includes(me)||![0,1,2].includes(ld)||s.hidden230||s.special132||s.held145?.length||s.restored231||
  s.guose242||s.temp?.length||h.length>24||h.length<3||a.cand?.via||
  ['lock159','proof159','rocket321','threat246','team241','cover160','hidden230'].includes(a.stage))return a
 const f=E.countMap(h),mine=me===ld,rate=s.rate250||s.rate||1
 const pool=s.candidates.slice(0,s.original138||s.candidates.length).filter(m=>!m.via&&!m.wildRanks?.size&&m.ranks?.length)
 if(pool.some(m=>m.ranks.length===h.length))return a
 const play=(m,stage,reason,extra)=>({...a,act:'play',cand:m,index:s.candidates.indexOf(m),src:stage,stage,reason,score:undefined,advice:undefined,desc:m.ranks.join(),review180:{...a.review180,[stage]:{pick:m.ranks,base:a.cand?.ranks||[],...extra}}})
 const groups=x=>E.splitHand(x.slice()).length
 const left=m=>{const b=h.slice();for(const k of m.ranks){const i=b.indexOf(k);if(i<0)return [];b.splice(i,1)}return b}
 const linked=(k,n,width)=>{for(let i=Math.max(k-n+1,3);i<=Math.min(k,15-n);i++)if(Array.from({length:n},(_,j)=>f[i+j]>=width).every(Boolean))return true;return false}
 const ally=!mine&&p!==me&&p!==ld
 const natural=m=>m.ranks.length===2&&m.ranks[0]===m.ranks[1]&&f[m.ranks[0]]===2
 if(ally&&s.canPass&&(me+1)%3===ld&&p===(ld+1)%3&&a.act==='pass'&&L.length===2&&L[0]===L[1]&&L[0]<=12&&
    c[p]>3&&c[ld]>=2&&h.length>=5&&rate<=16){
  const threshold=c[ld]<=4?10:L[0]<=7?9:10
  const base=groups(h),known=s.known?.[ld]||[]
  const opts=[]
  for(const m of pool.filter(natural)){
   const k=m.ranks[0],rest=left(m)
   if(!rest.length||k<=L[0]||k>14||k<threshold||linked(k,3,2)||linked(k,5,1))continue
   const finish=!!E.classify(rest),steps=groups(rest)
   if(!finish&&(steps>=base||k===14&&c[ld]>5||rate>=8&&k>12&&c[ld]>5))continue
   if(c[ld]===2&&known.length===2&&known[0]===known[1]&&known[0]>k)continue
   const deny=Array.from({length:k-L[0]},(_,i)=>L[0]+i+1).filter(r=>4-(f[r]||0)-(s.played||[]).filter(q=>q===r).length>=2).length
   if(!finish&&!deny)continue
   opts.push({m,k,steps,score:(finish?30:0)+Math.min(deny,4)*.8-steps*3-(k-threshold)*.55-(k>12?1.1:0)})
  }
  opts.sort((x,y)=>y.score-x.score||x.k-y.k)
  if(opts.length)return play(opts[0].m,'pair333','地主上家跟完整对子，保留顺子和连对',{steps:opts[0].steps})
 }
 const own35=s.own244?.some(x=>x.id===35)||s.heroes?.[me]===35
 if(own35&&a.act==='play'&&a.cand?.ranks?.length===1&&a.cand.ranks[0]===15&&f[15]===2&&
   !s.canPass&&!L.length&&h.length>=6&&[0,1,2].every(i=>i===me||!mine&&i!==ld||c[i]>2)){
  const alt=pool.filter(m=>m.ranks.length===1&&m.ranks[0]<14&&f[m.ranks[0]]===1&&!linked(m.ranks[0],5,1)&&groups(left(m))<=groups(left(a.cand))).sort((x,y)=>x.ranks[0]-y.ranks[0])[0]
  if(alt)return play(alt,'xueyi336','保留血裔对 2，先出独立散张',{})
 }
 if(a.act!=='pass'||!s.canPass||!L.length||ally||p===me||![0,1,2].includes(p)||!c[p]||c[p]>6)return a
 const last=E.classify(L)
 if(!last||!mine&&p!==ld||pool.some(m=>!E.isBomb(E.classify(m.ranks))))return a
 const bombs=pool.filter(m=>{const b=E.classify(m.ranks);return b&&E.isBomb(b)&&E.beats(b,last)&&
  (b.t==='rocket'||m.ranks.length===4&&f[m.ranks[0]]===4)})
 if(!bombs.length)return a
 const foes=[0,1,2].filter(k=>k!==me&&(mine||k===ld))
 const danger=s.public188?.some(t=>foes.includes(t.seat)&&t.skills?.some(v=>[4,8,16,23,39,44,46].includes(v[0])&&v[1]!==0))
 const options=[]
 for(const m of bombs){
  const rest=left(m),k=m.ranks[0],rocket=m.ranks.length===2
  if(!rest.length)continue
  const one=!!E.classify(rest),lock=rest.includes(16)&&rest.includes(17)&&!!E.classify(rest.filter(x=>x<16))
  if(!one&&!lock)continue
  const cnt=E.countMap((s.played||[]).concat(h))
  const exact=s.mem?.exact&&s.mem.unseen
  const unseen=k=>exact?(exact[k]||0):Math.max(0,(k>=16?1:4)-(cnt[k]||0))
  const counter=!rocket&&foes.some(i=>c[i]>=2&&unseen(16)&&unseen(17)||c[i]>=4&&Array.from({length:15-k},(_,i)=>i+k+1).some(r=>unseen(r)>=4))
  if(danger||counter&&(rate>=4||c[p]>2||!one)||!rocket&&rate>=8&&!exact)continue
  if(rocket&&c[p]>3&&!one)continue
  options.push({m,counter,one,lock,priority:counter?100:lock?0:rocket?1:k+2})
 }
 const best=options.sort((x,y)=>x.priority-y.priority)[0]
 if(!best)return a
 return play(best.m,'route334','对手临近出完，炸回后按余牌收尾',{counter:!!best.counter,lock:best.lock,one:best.one})
}

'use strict'
function revise350(E,s,a){
 const h=s?.hand,c=s?.counts,j=s?.selfSeat,d=s?.landlordSeat,p=s?.lastSeat,L=s?.lastPlay
 if(!a||!c||!Array.isArray(h)||!Array.isArray(L)||!Array.isArray(s.candidates)||![0,1,2].includes(j)||![0,1,2].includes(d)||
  h.length<3||h.length>24||s.hidden230||s.special132||s.held145?.length||s.restored231||s.guose242||s.temp?.length||s.returned295||
  a.cand?.via||['lock159','proof159','rocket321','threat246','cover160','route334','hidden230','qimou230','save298'].includes(a.stage))return a
 const pool=s.candidates.slice(0,s.original138||s.candidates.length).filter(m=>m.ranks?.length&&!m.via&&!m.wildRanks?.size)
 const r=a.cand?.ranks||[],rate=s.rate250||s.rate||1,b=E.classify(r),last=E.classify(L),f=E.countMap(h)
 if(!pool.length||pool.some(m=>m.ranks.length===h.length)||r.length===h.length||a.act==='play'&&!b)return a
 const left=m=>{const t=h.slice();for(const v of m.ranks){const i=t.indexOf(v);if(i<0)return [];t.splice(i,1)}return t}
 const groups=t=>E.splitHand(t.slice()).length
 const protectedRun=k=>{for(let i=Math.max(3,k-4);i<=Math.min(10,k);i++)if(Array.from({length:5},(_,q)=>f[i+q]).every(Boolean))return true;return false}
 const make=(m,stage,reason)=>({...a,act:m?'play':'pass',index:m?s.candidates.indexOf(m):-1,cand:m||null,desc:m?m.ranks.join():'过牌',stage,src:stage,reason,score:undefined,advice:undefined,review180:{...a.review180,[stage]:{rate,base:r,pick:m?.ranks||[]}}})
 const foes=[0,1,2].filter(i=>i!==j&&(d===j||i===d))
 const danger=Array.isArray(s.public188)&&s.public188.some(t=>foes.includes(t.seat)&&Array.isArray(t.skills)&&t.skills.some(k=>[4,8,16,23,39,44,46].includes(k?.[0]??k?.id)&&(k?.[1]??k?.on)!==0))
 const urgent=foes.some(i=>c[i]<=3)
 const close=t=>!!E.classify(t)||t.includes(16)&&t.includes(17)&&!!E.classify(t.filter(k=>k<16))
 if(!s.canPass&&!L.length&&!danger&&!urgent&&f[16]&&f[17]&&h.length>=12&&a.act==='play'&&!E.isBomb(b)&&!close(left(a.cand))){
  const long=pool.filter(m=>{
   if(m.ranks.length<8||m.ranks.length<r.length||m.ranks.some(k=>k>15))return false
   const u=E.classify(m.ranks)
   if(!u||!['plane1','plane2'].includes(u.t))return false
   const t=left(m)
   return t.length>2&&t.includes(16)&&t.includes(17)&&!!E.classify(t.filter(k=>k<16))&&!m.ranks.some(k=>f[k]>=4&&t.includes(k))
  }).sort((x,y)=>y.ranks.length-x.ranks.length)
  if(long.length)return make(long[0],'wings344','长飞机保留王炸，收回牌权后余牌可一次出完')
 }
 if(a.act==='play'&&r.length>=4&&r.includes(16)&&r.includes(17)&&!E.isBomb(b)&&!danger){
  const opts=pool.filter(m=>{
   if(m.ranks.length!==r.length||m.ranks.some(k=>k>15))return false
   const u=E.classify(m.ranks),t=left(m)
   return u?.t===b.t&&u.main===b.main&&t.length>2&&close(t)&&t.includes(16)&&t.includes(17)&&!m.ranks.some(k=>f[k]>=4&&t.includes(k))
  })
  if(opts.length)return make(opts[0],'wings344','同型附件保留王炸，余牌可接一手收尾')
 }
 if((j-d+3)%3===1&&!urgent&&!danger&&a.act==='play'&&!E.isBomb(b)&&!close(left(a.cand))){
  const mate=(j+1)%3,n=c[mate]
  if(!s.canPass&&!L.length&&[1,2].includes(n)&&h.length>=5&&!E.classify(h)&&r.length<=2){
   const known=s.known?.[mate]||[]
   const opts=pool.filter(m=>{
    const k=m.ranks[0]
    return m.ranks.length===n&&m.ranks.every(q=>q===k)&&k<=9&&f[k]===n&&!protectedRun(k)&&
     (known.length<n||known.every(q=>q===known[0]&&q>k))&&groups(left(m))<=groups(left(a.cand))
   }).sort((x,y)=>x.ranks[0]-y.ranks[0])
   if(opts.length&&(r.length!==n||opts[0].ranks[0]<r[0]))return make(opts[0],'feed342','队友下手报单或报双，优先送独立小牌')
  }
  if(p===d&&s.canPass&&L.length===1&&L[0]<=11&&c[d]>=7&&r.length===1&&r[0]>=14&&n>3&&h.length>=6){
   const alt=pool.filter(m=>{
    const k=m.ranks[0]
    return m.ranks.length===1&&k>L[0]&&k>=10&&k<=13&&f[k]===1&&!protectedRun(k)&&groups(left(m))<=groups(left(a.cand))
   }).sort((x,y)=>x.ranks[0]-y.ranks[0])[0]
   if(alt)return make(alt,'cover342','地主仍有多手，先用独立中高单压制，保留控制张')
  }
 }
 if(!s.canPass||!last||!E.isBomb(b)||!foes.includes(p)||urgent||danger||a.act!=='play'||close(left(a.cand)))return a
 const alt=pool.filter(m=>{
  const u=E.classify(m.ranks)
  return u&&!E.isBomb(u)&&E.beats(u,last)&&!m.ranks.some(k=>k>=16||f[k]>=4)&&groups(left(m))<=groups(left(a.cand))
 }).sort((x,y)=>groups(left(x))-groups(left(y))||E.classify(x.ranks).main-E.classify(y.ranks).main)[0]
 if(alt&&c[p]>=6&&rate>=2)return make(alt,'save344','普通牌可压且不增加余牌手数，保留炸弹')
 if(rate>=8&&foes.every(i=>c[i]>=7)&&!alt&&h.length>=10&&groups(left(a.cand))>=3&&E.isBomb(last)&&
    (d===j||c[3-j-d]>2)&&!pool.some(m=>!E.isBomb(E.classify(m.ranks))||close(left(m)))){
  return make(null,'risk344','高倍反炸后仍有多手，对手未临近出完，暂缓加倍')
 }
 return a
}

function rocket321(s,a){
 const h=s.hand,me=s.selfSeat,ld=s.landlordSeat,rows=s.line321
 if(a?.act!=='play'||a.cand?.ranks?.length!==6||h.length!==6||!h.includes(16)||!h.includes(17)||
    s.canPass!==false||s.lastPlay?.length!==0||s.special132||s.hidden230||s.restored231||s.held145?.length||
    s.temp?.length||s.guose242||a.cand.via||!Array.isArray(rows)||rows.length!==3||
    ![0,1,2].includes(me)||![0,1,2].includes(ld))return a
 const k=h.find(x=>x<16)
 if(!Number.isInteger(k)||k<3||h.filter(x=>x===k).length!==4||
    a.cand.ranks.filter(x=>x===k).length!==4||!a.cand.ranks.includes(16)||!a.cand.ranks.includes(17))return a
 for(const seat of [0,1,2]){
  const row=rows.find(x=>x?.seat===seat)
  if(row?.role!==(seat===ld?1:3)||!Array.isArray(row.skills)||!row.skills.length||
     row.skills.some(id=>!Number.isInteger(id)||!(id>=1&&id<=49||id===100)))return a
  // A teammate can also change our hand through a random discard or a gift.
  const risk=seat===me?[32,41,48]:[1,4,8,16,22,23,38,39,44,45,46]
  if(row.skills.some(id=>risk.includes(id)))return a
 }
 const pool=s.candidates.concat(s.extraMoves138||[])
 const plain=c=>!c.via&&!c.wildRanks?.size
 const rocket=pool.find(c=>plain(c)&&c.ranks.length===2&&c.ranks.includes(16)&&c.ranks.includes(17))
 if(!rocket||!pool.some(c=>plain(c)&&c.ranks.length===4&&c.ranks.every(x=>x===k)))return a
 if(!s.candidates.includes(rocket))s.candidates.push(rocket)
 return {...a,cand:rocket,index:s.candidates.indexOf(rocket),stage:'rocket321',src:'rocket321',
   desc:'王炸',score:undefined,reason:'先王炸锁权，再用四张炸弹收尾',advice:undefined,
   review180:{...a.review180,rocket321:{base:a.cand.ranks,pick:rocket.ranks,last:k}}}
}
'use strict'
// Return only the first action. Recompute the legal half and targets after each receipt.
function side351(v){
 const me=v?.selfSeat,t=v?.seats
 if(![0,1,2].includes(me)||v.turnSeat!==me||!Array.isArray(t)||t.length!==3||!t.every(x=>[0,1,2].includes(x?.id)&&[1,3].includes(x.role))||new Set(t.map(x=>x.id)).size!==3||t.filter(x=>x.role===1).length!==1)return
 const ld=t.find(x=>x.role===1).id
 if(v.landlordSeat!=null&&v.landlordSeat!==ld)return
 return {me,ld,foes:t.filter(x=>x.id!==me&&(ld===me||x.id===ld)&&Number.isInteger(x.count)&&x.count>=2)}
}
function qixi351(E,v){
 const side=side351(v),h=v?.hand,sk=v?.skills?.find(t=>t.id===8&&t.enabled&&t.remaining!==0)
 if(!side||!side.foes.length||!sk||v.pending||v.decision||v.leaving||v.ended||v.trustee||v.trusteePending||
    !Array.isArray(h)||h.length<2||h.length>24||new Set(h.map(c=>c.id)).size!==h.length||
    h.some(c=>c.id==null||c.disabled||c.locked||c.hidden||c.wild||c.wildSkill||!Number.isInteger(c.rank)||c.rank<3||c.rank>17))return
 const ranks=a=>a.map(c=>c.rank),r=ranks(h),lp=v.lastPlay?.cards||[],free=!lp.length
 const last=free?null:E.classify(ranks(lp)),prior=v.lastPlay?.seat
 if(!free&&(!last||![0,1,2].includes(prior)||prior===side.me))return
 const canEnd=a=>{const u=E.classify(ranks(a));return !!u&&(free||E.beats(u,last))}
 if(canEnd(h))return
 const owner=side.foes.find(x=>x.id===prior)
 const big=!!(owner&&last&&(E.isBomb(last)||last.main>=14||last.main>=13&&lp.length>=2||lp.length>=6))
 const foes=side.foes.slice().sort((a,b)=>a.count-b.count||a.id-b.id)
 const target=big?owner:foes[0]
 const remaining=Math.min(3,Number.isInteger(sk.remaining)?sk.remaining:1,h.length-1,foes.reduce((n,x)=>n+x.count-1,0))
 if(remaining<1)return
 const plan=(c,kind,steps=1)=>({id:8,phase:'before',name:'奇袭',cards:[c.id],ranks:[c.rank],target:target.id,route180:kind,steps180:steps,directed351:true})
 const left=a=>a.slice(0,Math.ceil(a.length/2))
 const count=E.countMap(r)
 let visited=0
 function search(a,n){
  if(n===0)return canEnd(a)?[]:null
  if(++visited>650)return null
  const f=E.countMap(ranks(a)),seen=new Set()
  for(const c of left(a).sort((x,y)=>f[x.rank]-f[y.rank]||x.rank-y.rank)){
   if(seen.has(c.rank))continue
   seen.add(c.rank)
   if(n>1&&(f[c.rank]>=4||c.rank>=16&&f[16]&&f[17]))continue
   const path=search(a.filter(x=>x!==c),n-1)
   if(path)return [c,...path]
  }
 }
 for(let n=1;n<=remaining;n++){
  const line=search(h,n)
  if(line)return plan(line[0],free?'qixi-finish':'qixi-follow-out',n)
 }
 if(!free&&!big||target.count<=2||free&&count[16]&&count[17]&&E.classify(r.filter(k=>k<16)))return
 const parts=E.splitHand(r.slice()),base=parts.length
 if(base<=2)return
 const opts=[]
 for(const c of left(h)){
  const k=c.rank,n=count[k]
  if(k>=15||n>=3||n===2&&(!big||k>=12)||!big&&k>=13)continue
  if(parts.some(t=>t.ranks.length>=5&&t.ranks.includes(k)))continue
  const rest=h.filter(x=>x!==c),steps=E.splitHand(ranks(rest)).length
  if(steps>base||!big&&steps>=base)continue
  if(target.count===3&&steps>2&&!r.some(v=>v>=15)&&!Object.values(count).some(v=>v>=4))continue
  opts.push({c,value:(base-steps)*5-(n-1)*3-k*.15})
 }
 opts.sort((x,y)=>y.value-x.value)
 if(opts.length)return plan(opts[0].c,big?'qixi-pressure':'qixi-trim')
}

function landlord321(v){
 const me=v?.selfSeat
 return [0,1,2].includes(me)&&v.turnSeat===me&&(v.landlordSeat===undefined||v.landlordSeat===me)&&
  Array.isArray(v.seats)&&v.seats.length===3&&[0,1,2].every(id=>v.seats.some(t=>t?.id===id&&t.role===(id===me?1:3)))
}
function skill180(E,v,phase,res){
 if(phase==='before'&&v.skills?.some(t=>t.id===8&&t.enabled&&t.remaining!==0))return qixi351(E,v)
 if(phase==="before"&&!landlord321(v))return
 if(phase==='before'){
   const b=boost188(E,v)
   if(b)return b
 }
 const hand=v.hand||[],r=hand.map(c=>c.rank),me=v.selfSeat,ld=v.seats?.find(t=>t.role===1)?.id
 if(hand.length<2||v.turnSeat!==me||ld==null||v.pending||v.decision||v.trustee||v.trusteePending||v.leaving||v.ended)return
 if(hand.some(c=>c.disabled||c.locked||c.wild||c.wildSkill||c.id==null||!Number.isInteger(c.rank)))return
 const id=phase==='before'?8:phase==='after'?18:0
 const sk=v.skills?.find(x=>x.id===id&&x.enabled&&x.remaining!==0)
 if(!sk||!id)return
 const lp=(v.lastPlay?.cards||[]).map(c=>c.rank),free=lp.length===0
 const foe=t=>t!==me&&(me===ld||t===ld)
 const base={id,phase,name:id===8?'奇袭':'遗计'}
 if(id===8){return }else{
  const m=res?.act==='play'&&res.cand
  if(!m||!m.ranks||m.ids?.length!==m.ranks.length||m.ids.length>=hand.length||!E.isBomb(E.classify(m.ranks)))return
  if(!free&&(!foe(v.lastPlay.seat)||!E.beats(E.classify(m.ranks),E.classify(lp))))return
  const cards=m.ids.map(i=>hand.find(c=>c.id===i))
  if(new Set(m.ids).size!==m.ids.length||cards.some(c=>!c||c.returned180))return
  const key=a=>a.slice().sort((x,y)=>x-y).join()
  if(key(cards.map(c=>c.rank))!==key(m.ranks))return
  const rest=hand.filter(c=>!m.ids.includes(c.id)).map(c=>c.rank)
  if(E.classify(rest)||free&&E.classify(r))return
  return {...base,cards:m.ids.slice(),ranks:m.ranks.slice(),route180:'yiji-bomb'}
 }
}

  const returned180=new Set(),qixi180=new Set()
function draw242(E,v,repeat){
 const h=v.hand.map(c=>c.rank),prev=(v.lastPlay?.cards||[]).map(c=>c.rank)
 const ld=v.seats.find(t=>t.role===1)?.id,me=v.selfSeat
 if(!Number.isInteger(ld)||h.length<5||h.length>30||v.turnSeat!==me||v.pending||v.decision||v.ended||v.trustee||v.trusteePending||v.leaving)return false
 if(prev.length&&me!==ld&&v.lastPlay.seat!==ld)return false
 const last=prev.length?E.classify(prev):null
 if(prev.length&&!last)return false
 const legal=t=>t&&(!last||E.beats(t,last))
 if(legal(E.classify(h))||!last&&h.includes(16)&&h.includes(17)&&E.classify(h.filter(k=>k<16)))return false
 if(!repeat)return h.length>=6
 // A single split can miss a straight threaded through pairs.
 const len=last?prev.length:5
 if(len>=5&&len<=12){
  for(let start=3;start+len-1<=14;start++){
   const run=Array.from({length:len},(_,i)=>start+i)
   if(run.every(k=>h.includes(k))&&legal(E.classify(run)))return false
  }
 }
 const parts=E.splitHand(h),loose=parts.filter(p=>p.ranks.length===1&&p.ranks[0]<=13).length
 if(parts.length<=2||loose<3)return false
 const singles=parts.filter(p=>p.ranks.length===1&&p.ranks[0]<=13).map(p=>p.ranks[0])
 if(parts.some(p=>p.type==='bomb'&&p.ranks.length===4&&legal(E.classify(p.ranks.concat(singles.slice(0,2))))))return false
 if(parts.some(p=>p.ranks.length>=3&&legal(E.classify(p.ranks))&&!E.isBomb(E.classify(p.ranks))))return false
 return true
}
function end242(E,s,a){
 if(!s.guose242||s.canPass||s.lastPlay?.length||s.hand.length<2||s.hand.length>8||a?.act!=='play'||a.cand?.ranks?.length===s.hand.length||s.candidates.some(c=>c.ranks.length===s.hand.length))return a
 if(s.selfSeat===s.landlordSeat&&['lock159','proof159'].includes(a.stage))return a
 let best=null,score=-Infinity
 for(const c of s.candidates){
  if(c.d242!==true||c.ranks.length>=s.hand.length)continue
  const t=E.classify(c.ranks)
  if(!t||E.isBomb(t))continue
  const left=s.hand.slice()
  let valid=true
  for(const k of c.ranks){
   const i=left.indexOf(k)
   if(i<0){valid=false;break}
   left.splice(i,1)
  }
  if(!valid||!E.classify(left))continue
  if(c===a.cand)return a
  if(c.ranks.some(k=>s.hand.filter(r=>r===k).length>=4))continue
  const value=c.ranks.length*20-t.main
  if(value>score){best=c;score=value}
 }
 return best?{...a,cand:best,index:s.candidates.indexOf(best),stage:'guose242',src:'guose242',reason:'方片触发国色，余牌一手可出',desc:best.ranks.join(),score:undefined}:a
}
let ku242=null
function again242(v){
 if(!ku242||ku242.step!==key180(v,0))return 0
 const left=v.skills?.find(k=>k.id===10)?.remaining
 if(!Number.isInteger(left)||left<=0||left!==ku242.left-1||v.hand.length!==ku242.size+2||ku242.n>=4)return -1
 const tail=(v.history||[]).slice(ku242.hist)
 return tail.some(x=>x.seat===v.selfSeat&&x.type==='gain'&&x.origin==='skill'&&x.cards?.length===2)?ku242.n:-1
}
function mark242(v,st,all){
 const sk=v.skills?.find(k=>k.id===12)
 if(!sk||!(sk.remaining>0)||v.canPass||st.lastPlay.length||v.hand.length>8||v.hand.some(c=>c.wild||c.wildSkill||c.locked||c.disabled||c.virtual))return
 const ds=v.hand.filter(c=>c.suit===4)
 if(!ds.length)return
 st.guose242=true
 st.diamonds242=ds.map(c=>c.rank)
 for(const c of all){
  if(!c.ids||c.wildRanks?.size)continue
  const d=ds.find(x=>c.ranks.includes(x.rank))
  if(!d)continue
  if(!c.ids.includes(d.id)){
   const i=c.ids.findIndex(id=>v.hand.some(x=>x.id===id&&x.rank===d.rank))
   if(i<0)continue
   c.ids=c.ids.slice();c.ids[i]=d.id
  }
  c.d242=true
 }
}

  function key180(v,id){
    let step=(v.history||[]).filter(x=>x.type==='play'||x.type==='pass').length
    return id+'|'+step+(id===8||id===10?'|'+v.hand.length:'')
  }
  function special180(v,phase,res){
    const vv={...v,hand:v.hand.map(c=>({...c,returned180:returned180.has(c.id)}))}
    const p=skill180(E,vv,phase,res)
    if(p){p.key=key180(v,p.id);if(!used151.has(p.key))return p}
  }
const orders500={"A1":[8047,8013,8008,8031,8039,8042,8005,8041,8017,8027,8014,8003,8004,8035,8026,8010,8002,8024,8011,8023,8048,8046,8007,8001,8016,8034,8022,8045,8006,8012,8044,8009,8038,8000,8020,8028,8037,8033,8025,8036,8032,8021,8019,8015,8043,8040],"A2":[8013,8047,8008,8031,8005,8039,8042,8035,8017,8034,8003,8027,8023,8041,8014,8010,8004,8048,8002,8045,8011,8022,8046,8016,8001,8038,8007,8026,8024,8028,8006,8044,8009,8033,8020,8012,8032,8000,8025,8037,8021,8015,8019,8036,8043,8040],"A3":[8047,8013,8008,8031,8039,8005,8042,8041,8034,8003,8035,8027,8014,8023,8046,8002,8045,8011,8017,8048,8022,8004,8010,8024,8007,8016,8038,8001,8026,8009,8044,8025,8006,8020,8032,8012,8000,8028,8033,8019,8037,8015,8021,8036,8043,8040],"B1":[8047,8013,8008,8031,8039,8042,8041,8017,8005,8027,8014,8026,8002,8003,8024,8035,8004,8011,8010,8046,8001,8034,8048,8007,8016,8022,8023,8045,8006,8012,8038,8009,8020,8044,8000,8025,8037,8021,8036,8033,8032,8028,8019,8015,8043,8040],"B2":[8047,8013,8008,8031,8005,8042,8039,8027,8017,8034,8041,8035,8004,8014,8010,8048,8002,8023,8003,8046,8045,8011,8022,8001,8016,8026,8038,8024,8007,8028,8006,8009,8033,8020,8012,8044,8032,8037,8025,8021,8000,8015,8019,8036,8040,8043],"B3":[8047,8013,8008,8031,8034,8041,8005,8042,8039,8002,8027,8017,8046,8035,8014,8011,8003,8022,8045,8004,8023,8048,8024,8007,8026,8001,8016,8010,8038,8009,8006,8025,8032,8020,8044,8012,8033,8037,8015,8000,8021,8019,8028,8036,8043,8040]}
let preference500='own',current500=null,count500=0,pending500=null,fallback500=0
try{if(localStorage.getItem('xcPoker.mode500')==='A')preference500='A'}catch{}
function setMode500(value){
 if(value!=='A'&&value!=='own')return
 preference500=value
 try{localStorage.setItem('xcPoker.mode500',value)}catch{}
}
function info500(){return {current:current500||preference500,next:preference500,fallback:fallback500}}
function lock500(){if(!current500)current500=preference500;return current500}
function start500(){current500=null;count500=fallback500=0;pending500=null}
function history500(v){
 const h=(v.history||[]).filter(x=>x.type==='play'||x.type==='pass').slice(-96)
 return h.flatMap(x=>{
  const a=x.type==='pass'?[]:handRanks(x.cards||[])
  return (x.type==='pass'||a.length&&a.every(k=>k>=3&&k<=17))?[[x.seat,a]]:[]
 })
}
function cards500(h){
 return h.map(c=>[c.id,c.suit>=1&&c.suit<=5?c.suit:Math.floor(c.id/10000),c.rank])
}
function left500(v,visible){
 return [0,1,2].map(i=>{
  const id=visible.find(o=>o.seat===i)?.skills?.[0]
  if(!id)return null
  const sk=SK.byId(id)
  if([14,49].includes(id)||!sk?.n)return -1
  const own=i===v.selfSeat?(v.skills||[]).find(t=>t.id===id)?.remaining:null
  if(Number.isInteger(own)&&own>=0)return own
  const used=v.seats?.find(t=>t.id===i)?.skillUses?.[id]
  return Number.isInteger(used)&&used>=0?Math.max(0,sk.n-used):null
 })
}
function bid500(v){
 const log=(v.history||[]).filter(t=>t.type==='bid')
 const p=log.findIndex(t=>t.seat===v.selfSeat)
 return {seat:p<0?log.length:p,grabTimes:log.filter(t=>t.bid===true||t.bid===1).length,later:p>=0}
}
function order500(v){return [1,2,3].includes(v.bidOrder)?v.bidOrder:1}
function generalId500(o){
 const n=Number(o.id)
 if(n>=8000&&n<=8048)return n
 const k=G.resolveIds(o).find(id=>id>=1&&id<=49)
 return k?7999+k:0
}
function pick500(opts,v){
 const ranks=orders500[(lock500()==='A'?'A':'B')+order500(v)]
 const ids=opts.map(generalId500)
 if(ids.length!==3||ids.some(id=>!ranks.includes(id)))return
 let id=ranks.find(k=>ids.includes(k))
 if(ids.includes(8043)&&ranks.indexOf(id)>=5)id=8043
 return opts.find(o=>generalId500(o)===id&&o.enabled!==false)
}

  var answer166=null, pending166=false, seq166=0, aux166=0, fall166=0
  const session166=Math.random().toString(36).slice(2,14)+Date.now().toString(36)
  function gm166(){
    return (typeof window!=='undefined'&&window.__XC_GM__)||(typeof GM_xmlhttpRequest==='function'&&GM_xmlhttpRequest)
  }
function compact173(records){
 const moves=records.filter(x=>x.state120&&(!x.ack230||x.ack230==='confirmed')&&x.sent==='accepted'&&['pass','play'].includes(x.act))
 if(!moves.length)return
 const s=moves[0].state120,me=s.selfSeat,ld=s.landlordSeat
 const seats=[0,1,2].map(i=>s.seats?.find(t=>t.seat===i)?.skills?.find(k=>Number.isInteger(k)&&k>0&&k<100)||0)
 if(!seats[me])seats[me]=s.skills151?.[0]?.id||0
 const bid=records.find(x=>x.k==='bid144'&&x.sent==='accepted')
 const general=records.find(x=>x.k==='gen'&&x.selection210!=='mismatch'&&x.selection210!=='rejected')
 const decisions=moves.slice(0,64).map(x=>{
  const t=x.state120,c=t.candidates||[],r=x.pick?.rs?.split(',').map(Number)||[]
  const singles=c.filter(o=>o.ranks?.length===1).map(o=>o.ranks[0])
  return [x.h,x.lp||[],x.ls,x.cn,r,singles.slice(0,20),x.engine==='V8'?8:x.engine==='V3'?3:x.engine==='V2'?2:1,x.ms||0,c.length,Math.round(1000*(x.v4?.real150??-1)),(x.stage112||'').slice(0,32)]
 })
 const skills=[]
 for(let i=0;i<records.length&&skills.length<32;i++){
  const x=records[i],prev=records[i-1]
  if(x.k!=='sk'&&x.k!=='active151')continue
  const pressed=x.sid===46&&x.act==='only-option'&&prev?.act==='play'&&prev?.sent==='accepted'&&prev.lp?.length
  skills.push([x.sid||0,pressed?prev.ls:x.ch?.t??x.target??null,pressed||x.act==='submitted'||x.act==='target'?1:0])
 }
 const opportunities=records.filter(x=>x.k==='op188').slice(0,80).map(x=>[x.sid,+x.advised,+x.submitted,+x.booked])
 const windows220=records.filter(x=>x.k==='sk'&&x.sid===44&&['target','skip'].includes(x.act)).slice(0,32).map(x=>[+(x.act==='target'),+!!x.submitted220,+!!x.booked])
 const acks230=records.filter(x=>x.state120&&x.ack230).slice(0,128).map(x=>x.ack230==='confirmed'?0:x.ack230==='different'?1:x.ack230==='timeout'?2:3)
 return {build248:248,shadow247:moves[0].v4?.review180?.shadow247?.p,me,ld,seats,decisions,skills,opportunities,windows220,acks230,meta240:bid?.plan240?[+!!bid.disabled,bid.beans240??null,bid.rate240??null]:null,grab:bid?+bid.grab:null,options:(general?.opt||[]).map(o=>+o.s).filter(Number.isInteger).slice(0,16)}
}
  function report166(who,role,mask){
    if((mask&8)&&['L','F'].includes(who)&&[1,3].includes(role))try{
      let review,bid274,event279
      if(reportOn&&TR)try{
        const a=TR.all().filter(x=>x.r===TR.round()&&x.out==null)
        const b=a.filter(x=>x.k==='bid144'&&x.sent==='accepted').pop(),c=b?.plan240?.champ272
        if(c?.key==='bid'&&c.gen===430&&c.status==='used'&&c.grab===b.grab&&!b.disabled)
          bid274={gen:430,grab:b.grab,rate:b.rate240??null}
        const t=compact173(a)
        const paired310={}
        for(const row of a){
          const key=row.k==='route166'?(row.champ272?.trial310?.key||'skill0_44'):(row.v4?.review180?.rank310?.key||'play2')
          const d=key.startsWith('play')?row.v4?.review180?.rank310:row.champ272?.trial310
          if(!d||!['shadow','control','canary'].includes(d.group))continue
          const entry=paired310[key]??={gen:d.gen,group:d.group,n:0,changes:0,ticket329:d.ticket329}
          if(entry.group!==d.group||entry.gen!==d.gen){entry.group='mixed';continue}
          entry.n++;entry.changes+=+!!d.changed
        }
        const bid420=a.filter(d=>d.k==='bid144'&&d.sent==='accepted'&&!d.disabled&&typeof d.grab==='boolean'&&d.plan240?.study420).slice(0,4).map(d=>({key:d.plan240.study420.key,actual:d.grab,advice:d.plan240.study420.advice,covered:d.plan240.study420.covered}))
        const raise430=a.find(d=>d.k==='bid144'&&d.sent==='accepted'&&!d.disabled&&d.grab===false&&d.plan240?.study430?.key==='raise')
        const last440=a.find(d=>d.state120)?.state120
        const picks440=a.map(t=>t.cloud?.study440||t.cloud161?.study440||t.study440||t.plan240?.study440).filter(Boolean)
        event279={version:420,v30:confirmed480,v29:exposure470,v27:exposure460,v26:exposure450,v25:{version:440,tag:exposure440||picks440.find(t=>t.group),me:last440?.selfSeat,ld:last440?.landlordSeat,
          seats:last440?.seats?.map(t=>[t.seat,t.skills?.find(i=>i>0&&i<50)||0]),q:a.filter(t=>t.k==='effect288').map(t=>t.result358).slice(0,6),
          chain:a.filter(t=>t.k==='chain431').map(t=>t.why).slice(0,6),jm:a.filter(t=>t.k==='active151'&&t.sid===44&&t.act==='submitted').length,
          gap:a.some(t=>t.k==='bid144'&&t.sent==='accepted'&&t.grab&&t.plan240?.champ272?.status==='unsupported')},v24:{version:430,jm:exposure430,raise:raise430?.plan240?.study430?.shape},bid420,paired310,swaps:a.filter(x=>x.k==='swap275'&&x.act==='refreshed').length,
          skills:a.filter(x=>x.k==='sk'&&[4,15].includes(x.sid)).length,
          match:typeof c?.binary279==='boolean'&&c.status==='used'&&c.grab===b?.grab?c.binary279===b.grab:null}
        if(t&&JSON.stringify(t).length<48000)review=t
      }catch(_){}
      gm166()({method:'POST',url:'http://112.91.108.176:8002/v8/result',anonymous:true,redirect:'error',timeout:1500,headers:{'Content-Type':'application/json'},data:JSON.stringify({session:session166,review,bid274,event279,round:++seq166,role,win:(role===1)===(who==='L'),mixed:mask!==8,aux:aux166,fallback:fall166})})
    }catch(_){}
    aux166=fall166=0
  }
  function stage166(v,kind,res,run){
    if(ai104.mode()!=='V8'||!kind)return run(v)
    if(pending166)return
    const token=attachToken,id=++seq166
    function input(z){
      let d=z.decision||{},h=z.hand||[],me=z.selfSeat,ld=z.seats?.find(s=>s.role===1)?.id
      const card=(c,i)=>({rank:c.rank,id:i+1,returned180:returned180.has(c.id),disabled:!!c.disabled,wild:!!c.wild,wildSkill:!!c.wildSkill,locked:!!c.locked})
      const opts=(d.options||[]).filter(o=>o?.id!=null&&o.enabled!==false)
      const state={client500:true,mode500:lock500(),client490:true,client480:true,client470:true,client460:true,client450:true,client440:true,client430:true,client420:true,client410:true,client400:true,client370:true,client351:true,client350:true,cohort310,champ272:1,selfSeat:me,turnSeat:z.turnSeat,hand:h.map(card),seats:(z.seats||[]).map(s=>({id:s.id,count:s.count,role:s.role})),bottom:handRanks(z.bottom||[]),opp:kind==='bid'?[]:oppSkillLists(z),public188:kind==='bid'?[]:public188(z),own188:(z.skills||[]).map(a=>a.id),noGrab:!!noGrab}
      if((kind==='before'&&(z.skills||[]).some(k=>k.id===44))||(kind==='target'&&skillMeta(d)?.id===44)){
        state.press220=pressure220(z)
        for(const t of state.seats)if(t.id!==me)t.visibleHand=(z.seats.find(o=>o.id===t.id)?.visibleHand||[]).map(c=>({rank:c.rank}))
      }
      if(kind==='general')state.order500=order500(z)
      if(kind==='bid'){state.bid500=bid500(z);if(state.mode500==='A')state.cards500=cards500(h);state.report480=!!reportOn;state.called434=called434;state.rate400=Number.isFinite(z.rate)&&z.rate>0?z.rate:1;state.grab272=typeof z.bidding?.grab==='boolean'?z.bidding.grab:null;state.seats=[];delete state.opp;delete state.public188}
      if(kind==='general')state.options=opts.map(o=>({id:o.id,label:String(o.label||'').slice(0,32),skills:(o.skills||[]).map(s=>SK.resolve(s)?.id).filter(Boolean)}))
      if(kind==='target'){state.skills=(z.skills||[]).map(k=>({id:k.id,remaining:k.remaining}));state.options=opts.map(o=>({id:o.id}));state.skill=skillMeta(d)?.id}
      if(kind==='before'||kind==='after'){
        state.rate272=Number.isFinite(z.rate)?z.rate:1
        state.visible440=visible440(z);if(kind==='before'){state.prior430=prior430;state.rateKnown430=Number.isFinite(z.rate)&&z.rate>=1}
        state.played272=(z.history||[]).filter(x=>x.type==='play').flatMap(x=>(x.cards||[]).map(c=>c.rank)).filter(k=>Number.isInteger(k)&&k>=3&&k<=17).slice(-128)
        state.repeat242=again242(z);state.seen3=[...seen3];state.skills=(z.skills||[]).filter(k=>k.id!==8||side351(z)?.foes.length).filter(k=>!used151.has(key180(z,k.id))).map(s=>({id:s.id,enabled:s.enabled===true,remaining:s.remaining}))
        state.lastPlay=z.lastPlay?{seat:z.lastPlay.seat,cards:(z.lastPlay.cards||[]).map(card)}:null
        state.turn=(z.history||[]).filter(x=>['play','pass'].includes(x.type)).length
        if(res)state.move={act:res.act,cand:res.cand?{ids:res.cand.ids.map(i=>h.findIndex(c=>c.id===i)+1),ranks:res.cand.ranks}:null}
      }
      return state
    }
    const sig=z=>JSON.stringify([input(z),z.decision?decKey(z):null,z.bidding?.seat,z.bidding?.decision,z.canHint,z.canPass,(z.hand||[]).map(c=>c.id),z.history?.length])
    let state,key,gm
    try{gm=gm166();state=input(v);key=sig(v)}catch(_){return run(v)}
    if(!gm)return run(v)
    let ended=false
    pending166=true
    const timer=setTimeout(()=>finish(null),700)
    function finish(a){
      if(ended)return
      ended=true;clearTimeout(timer);pending166=false
      if(token!==attachToken||!active||roundOver)return
      let live
      try{live=host.getView();if(!live||live.trustee||live.trusteePending||live.pending||live.ended||live.leaving||sig(live)!==key)return}catch(_){return}
      let ok=a?.id===id&&a.protocol===8&&a.kind===kind&&a.engine==='V8'&&ai104.mode()==='V8'
      if(ok&&kind==='general')ok=Number.isInteger(a.index)&&!!state.options[a.index]
      if(ok&&kind==='bid')ok=typeof a.grab==='boolean'
      if(ok&&kind==='target')ok=a.target===null||state.options.some(o=>o.id===a.target)
      if(ok&&(kind==='before'||kind==='after')&&a.plan!==null){
        const p=a.plan
        ok=p&&state.skills.some(s=>s.enabled&&s.id===p.id)&&Array.isArray(p.cards)&&p.cards.every(i=>Number.isInteger(i)&&i>=1&&i<=live.hand.length)
        if(ok){
          p.cards=p.cards.map(i=>live.hand[i-1].id);p.key=key180(live,p.id);p.name=SK.byId(p.id)?.name
          if(p.target!=null&&p.target!==live.selfSeat&&!enemy160(live,p.target))ok=false
        }
      }
      if(ok)aux166++;else fall166++
      if(ok){track450(a.study450);track460(a.study460);track470(a.study470)}
      const note430=ok?a.study430:null
      if(ok&&a.study440?.group&&!exposure440)exposure440=a.study440
      if(kind==='before'&&note430?.key==='jm'&&note430.turn===state.turn&&[1,2].includes(note430.step)&&[0,1,2,3].includes(note430.arm)&&['canary','control','shadow'].includes(note430.group)){
        prior430={turn:state.turn,step:note430.step,arm:note430.arm,left:state.skills.find(k=>k.id===44)?.remaining}
        if(!exposure430)exposure430={group:note430.group,arm:note430.arm,changed:false}
        exposure430.changed=exposure430.changed||note430.changed===true
      }
      if(state.mode500==='A'&&['general','bid'].includes(kind)&&(!ok||a.style500?.used!=='A')&&!(kind==='bid'&&noGrab))fallback500++
      answer166=ok?a:null
      try{TR?.event?.({k:'route166',mode500:state.mode500,style500:ok?a.style500:null,study500:ok?a.study500:null,study490:ok?a.study490:null,study480:ok?a.study480:null,study470:ok?a.study470:null,study460:ok?a.study460:null,study450:ok?a.study450:null,study440:ok?a.study440:null,study430:note430,study370:ok?a.study370:null,phase:kind,champ272:ok?a.champ272:null,engine:ok?'V8':'local',pkg:'0.3.500'});run(live)}finally{answer166=null}
    }
    try{gm({method:'POST',url:'http://112.91.108.176:8002/v8/poker-decision',anonymous:true,redirect:'error',timeout:700,headers:{'Content-Type':'application/json'},data:JSON.stringify({protocol:8,id,kind,state}),onload:r=>{
      let a=null;try{if(r.status===200&&r.responseText.length<8192)a=JSON.parse(r.responseText)}catch(_){}
      finish(a)
    },onerror:()=>finish(null),ontimeout:()=>finish(null)})}catch(_){finish(null)}
  }
  function active166(v,phase,res,run){
    if(!(v.skills||[]).some(s=>s.enabled&&s.remaining!==0&&[1,3,5,7,8,10,13,18,20,21,22,24,25,34,42,44,47].includes(s.id)))return run(v)
    return stage166(v,phase,res,run)
  }

var ai104=(function(){
  var mode='V8',worker=null,serial=0,roundMask=0,block=false,last='',key='xc.ddz.104.';
  function blank(){return {V8:{t:0,w:0},V1:{t:0,w:0},V2:{t:0,w:0},V3:{t:0,w:0},mixed:{t:0,w:0},fallback:0}}
  var rec=blank()
  try{
    var stored=JSON.parse(localStorage.getItem(key+'results'))
    if(stored && ['V1','V2','mixed'].every(function(k){return stored[k]&&Number.isSafeInteger(stored[k].t)&&Number.isSafeInteger(stored[k].w)})&&Number.isSafeInteger(stored.fallback)){rec=stored;if(!rec.V8)rec.V8={t:0,w:0};if(!rec.V3)rec.V3={t:0,w:0}}
  }catch(_){}
  function save(){try{localStorage.setItem(key+'results',JSON.stringify(rec))}catch(_){}}
  var ms189=null
  function set(){return 'V8'}
  function settle(who,role){
    var used=roundMask;roundMask=0;report166(who,role,used)
    if(!used||!['L','F'].includes(who)||![1,3].includes(role))return
    var row=rec[used===8?'V8':used===1?'V1':used===2?'V2':used===4?'V3':'mixed']
    row.t++;if((role===1)===(who==='L'))row.w++
    save()
  }
  function accepted(v){
    if(v==='V1'||v==='V2'){rec.used189=(rec.used189||0)+1;save()}
    if(v==='V8')roundMask|=8;else if(v==='V3')roundMask|=4;else if(v==='V1'||v==='V2')roundMask|=v==='V1'?1:2}
  function summary(){
    return '延时 '+(ms189==null?'—':ms189+' ms')+' · 回退 '+(rec.used189||0)+' 手'
  }
  function request(st,done){
    var id=++serial, selected=mode, finished=false,timer,started=Date.now(),w
    function finish(r,used,reason){
      if(finished||id!==serial)return
      finished=true;clearTimeout(timer)
      if(w){w.onmessage=null;w.onerror=null;w.onmessageerror=null}
      last=reason?'V1 回退 '+reason:used
      done(r,{selected:selected,used:used,why:reason||''})
    }
    function legacy(reason){
      if(finished||id!==serial)return
      if(reason){
        if(selected!=='V3'&&selected!=='V8'){rec.fallback++;save()}
        if(w){try{w.terminate()}catch(_){}worker=null}
        if(reason==='unavailable'||reason==='worker-error')block=true
      }
      var r
      try{r=P.decide(st)}catch(_){r=null}
      finish(r,'V1',reason)
    }
    if(selected==='V1')return legacy('')
    if(block)return legacy('disabled')
    try{
      if(!worker){
        var url=URL.createObjectURL(new Blob(["(function(root){\nconst modules={\"engine\": function(module,require,process){\n/* \u4e09\u56fd\u6597\u5730\u4e3b L1.5 \u51b3\u7b56\u5f15\u64ce \u2014\u2014 \u7b2c\u4e00\u90e8\u5206\uff1a\u724c\u578b\u8bc6\u522b\u4e0e\u6bd4\u8f83\n *\n * \u7f16\u7801\u4e0e\u5ba2\u6237\u7aef\u4e00\u81f4\uff08_poker_0381.js cardFace\uff09\uff1a\n *   rank 3..13 = 3..K, 14 = A, 15 = 2, 16 = \u5c0f\u738b, 17 = \u5927\u738b\n *   \u724c id = suit*10000 + rank*100 + \u5e8f\u53f7\uff0crank \u7528 floor(id%10000/100)\n *   wild \u724c\uff08wild_num 3..15\uff09\u5728\u5224\u5b9a\u65f6\u6309\u201c\u5df2\u58f0\u660e\u7684\u70b9\u6570\u201d\u5904\u7406\uff0c\u4e0d\u80fd\u626e\u738b\n *\n * \u53ea\u5403 rank \u6570\u5b57\uff0c\u4e0d\u4f9d\u8d56\u4efb\u4f55\u5ba2\u6237\u7aef\u5bf9\u8c61\uff0cNode / \u6d4f\u89c8\u5668\u901a\u7528\u3002\n */\n(function (root, factory) {\n  if (typeof module === 'object' && module.exports) module.exports = factory();\n  else root.XCPokerEngine = factory();\n})(typeof self !== 'undefined' ? self : this, function () {\n  'use strict';\n\n  var RJ = 16;      // \u5c0f\u738b\n  var RB = 17;      // \u5927\u738b\n  var MAX_STRAIGHT_RANK = 14;   // \u987a\u5b50/\u8fde\u5bf9/\u98de\u673a\u4e3b\u4f53\u4e0a\u9650\u4e3a A\uff0c2 \u4e0e\u738b\u4e0d\u5165\u987a\n\n  var TYPE = {\n    SINGLE: 'single',      // \u5355\u5f20\n    PAIR: 'pair',          // \u5bf9\u5b50\n    TRIPLE: 'triple',      // \u4e09\u5f20\n    TRIPLE1: 'triple1',    // \u4e09\u5e26\u4e00\n    TRIPLE2: 'triple2',    // \u4e09\u5e26\u4e8c\n    STRAIGHT: 'straight',  // \u987a\u5b50 (>=5)\n    SP: 'sp',              // \u8fde\u5bf9 (>=3 \u5bf9)\n    PLANE: 'plane',        // \u98de\u673a\u4e0d\u5e26\n    PLANE1: 'plane1',      // \u98de\u673a\u5e26\u5355\n    PLANE2: 'plane2',      // \u98de\u673a\u5e26\u5bf9\n    FOUR2: 'four2',        // \u56db\u5e26\u4e8c\uff08\u4e24\u5f20\u5355\u724c\uff09\n    FOUR2P: 'four2p',      // \u56db\u5e26\u4e24\u5bf9\n    BOMB: 'bomb',          // \u70b8\u5f39\n    ROCKET: 'rocket'       // \u738b\u70b8\n  };\n\n  var TYPE_CN = {\n    single: '\u5355\u5f20', pair: '\u5bf9\u5b50', triple: '\u4e09\u5f20', triple1: '\u4e09\u5e26\u4e00', triple2: '\u4e09\u5e26\u4e8c',\n    straight: '\u987a\u5b50', sp: '\u8fde\u5bf9', plane: '\u98de\u673a', plane1: '\u98de\u673a\u5e26\u5355', plane2: '\u98de\u673a\u5e26\u5bf9',\n    four2: '\u56db\u5e26\u4e8c', four2p: '\u56db\u5e26\u4e24\u5bf9', bomb: '\u70b8\u5f39', rocket: '\u738b\u70b8'\n  };\n\n  function consecutive(arr) {\n    for (var i = 1; i < arr.length; i++) if (arr[i] !== arr[i - 1] + 1) return false;\n    return true;\n  }\n\n  /* \u4ece cnt \u91cc\u6263\u9664 body \u5404 3 \u5f20\uff0c\u770b\u5269\u4f59\u80fd\u5426\u6b63\u597d\u51d1 wing \u5f20\u724c */\n  function tryPlane(cnt, body, n, wing) {\n    var need = body.length * 3 + body.length * wing;\n    if (need !== n) return null;\n    var c = {};\n    for (var k in cnt) c[k] = cnt[k];\n    for (var i = 0; i < body.length; i++) {\n      c[body[i]] -= 3;\n      if (c[body[i]] < 0) return null;\n    }\n    var total = 0;\n    for (var k2 in c) {\n      var v = c[k2];\n      if (v <= 0) continue;\n      if (wing === 2 && v !== 2) return null;   // \u5e26\u5bf9\u5fc5\u987b\u6574\u5bf9\n      if (wing === 1 && v > 3) return null;     // \u5e26\u5355\u4e0d\u5141\u8bb8\u6b8b\u7559\u4e09\u5f20\u4ee5\u4e0a\n      total += v;\n    }\n    if (total !== body.length * wing) return null;\n    return {\n      t: wing === 0 ? TYPE.PLANE : (wing === 1 ? TYPE.PLANE1 : TYPE.PLANE2),\n      main: body[body.length - 1],\n      len: n,\n      k: body.length\n    };\n  }\n\n  /* \u679a\u4e3e\u6240\u6709\u8fde\u7eed\u7684\u201c\u4e09\u5f20\u6bb5\u201d\uff0c\u8fd4\u56de\u547d\u4e2d\u7684\u98de\u673a\u724c\u578b */\n  function planeCheck(cnt, keys, n) {\n    var tri = [];\n    for (var i = 0; i < keys.length; i++) {\n      var r = keys[i];\n      if (cnt[r] >= 3 && r <= MAX_STRAIGHT_RANK) tri.push(r);\n    }\n    if (tri.length < 2) return null;\n    for (var a = 0; a < tri.length; a++) {\n      for (var b = a + 1; b < tri.length; b++) {\n        if (tri[b] !== tri[b - 1] + 1) break;\n        var body = tri.slice(a, b + 1);\n        for (var w = 0; w <= 2; w++) {\n          var hit = tryPlane(cnt, body, n, w);\n          if (hit) return hit;\n        }\n      }\n    }\n    return null;\n  }\n\n  /* classify(ranks) -> {t, main, len, k?} | null\n   * ranks \u662f\u201c\u751f\u6548\u70b9\u6570\u201d\u6570\u7ec4\uff0cwild \u724c\u8bf7\u5148\u628a\u70b9\u6570\u66ff\u6362\u6210 wild_num */\n  function classify(ranks) {\n    var n = ranks.length;\n    if (!n) return null;\n    var cnt = {};\n    for (var i = 0; i < n; i++) {\n      var r = ranks[i];\n      if (!(r >= 3 && r <= 17)) return null;\n      cnt[r] = (cnt[r] || 0) + 1;\n    }\n    var keys = [];\n    for (var k in cnt) keys.push(+k);\n    keys.sort(function (x, y) { return x - y; });\n\n    var maxc = 0, fours = 0, twos = 0;\n    for (var j = 0; j < keys.length; j++) {\n      var c = cnt[keys[j]];\n      if (c > maxc) maxc = c;\n      if (c === 4) fours++;\n      if (c === 2) twos++;\n    }\n\n    if (n === 2 && cnt[RJ] === 1 && cnt[RB] === 1) return { t: TYPE.ROCKET, main: RB, len: 2 };\n    if (n === 4 && maxc === 4) return { t: TYPE.BOMB, main: keys[0], len: 4 };\n    if (n === 1) return { t: TYPE.SINGLE, main: keys[0], len: 1 };\n    if (n === 2 && maxc === 2 && keys[0] <= 15) return { t: TYPE.PAIR, main: keys[0], len: 2 };\n    if (n === 3 && maxc === 3) return { t: TYPE.TRIPLE, main: keys[0], len: 3 };\n    if (n === 4 && maxc === 3) return { t: TYPE.TRIPLE1, main: pickCount(cnt, keys, 3), len: 4 };\n    if (n === 5 && maxc === 3 && twos === 1) return { t: TYPE.TRIPLE2, main: pickCount(cnt, keys, 3), len: 5 };\n\n    // \u987a\u5b50\uff1a\u5168\u5355\u5f20\u3001\u8fde\u7eed\u3001\u4e0d\u542b 2/\u738b\n    if (n >= 5 && maxc === 1 && keys[keys.length - 1] <= MAX_STRAIGHT_RANK && consecutive(keys)) {\n      return { t: TYPE.STRAIGHT, main: keys[keys.length - 1], len: n };\n    }\n    // \u8fde\u5bf9\uff1a>=3 \u5bf9\u3001\u8fde\u7eed\u3001\u4e0d\u542b 2/\u738b\n    if (n >= 6 && n % 2 === 0 && maxc === 2 && keys.length === n / 2 &&\n      keys[keys.length - 1] <= MAX_STRAIGHT_RANK && consecutive(keys)) {\n      return { t: TYPE.SP, main: keys[keys.length - 1], len: n };\n    }\n    // \u56db\u5e26\u4e8c / \u56db\u5e26\u4e24\u5bf9\n    if (n === 6 && fours === 1 && maxc === 4) {\n      return { t: TYPE.FOUR2, main: pickCount(cnt, keys, 4), len: 6 };\n    }\n    if (n === 8 && fours === 1 && twos === 2 && keys.length === 3) {\n      return { t: TYPE.FOUR2P, main: pickCount(cnt, keys, 4), len: 8 };\n    }\n    // \u98de\u673a\n    var plane = planeCheck(cnt, keys, n);\n    if (plane) return plane;\n\n    return null;\n  }\n\n  function pickCount(cnt, keys, want) {\n    for (var i = 0; i < keys.length; i++) if (cnt[keys[i]] === want) return keys[i];\n    return keys[0];\n  }\n\n  /* a \u80fd\u5426\u538b\u8fc7 b\uff1bb \u4e3a\u7a7a\u8868\u793a\u81ea\u7531\u51fa\u724c */\n  function beats(a, b) {\n    if (!a) return false;\n    if (!b) return true;\n    if (a.t === TYPE.ROCKET) return b.t !== TYPE.ROCKET;\n    if (b.t === TYPE.ROCKET) return false;\n    if (a.t === TYPE.BOMB && b.t === TYPE.BOMB) return a.main > b.main;\n    if (a.t === TYPE.BOMB) return true;\n    if (b.t === TYPE.BOMB) return false;\n    return a.t === b.t && a.len === b.len && a.main > b.main;\n  }\n\n  /* \u8be5\u724c\u578b\u662f\u5426\u7206\u578b\uff08\u70b8\u5f39/\u738b\u70b8\uff09 */\n  function isBomb(info) {\n    return !!info && (info.t === TYPE.BOMB || info.t === TYPE.ROCKET);\n  }\n\n  /* ---------- \u624b\u724c\u62c6\u89e3\uff08\u8d2a\u5fc3\uff0c\u7528\u4e8e\u4f30\u7b97\u201c\u8fd8\u8981\u51e0\u624b\u51fa\u5b8c\u201d\uff09 ---------- */\n\n  /* \u8fd4\u56de [{type, ranks:[rank...]}]\uff0c\u724c\u6570\u5c11\u7684\u5c40\u9762\u7528\u6765\u505a\u6b8b\u5c40\u8bc4\u4f30 */\n  function splitHand(ranks, opts) {\n    var opt = opts || {};\n    var pool = ranks.slice().sort(function (a, b) { return a - b; });\n    var groups = [];\n    var protectBomb = opt.protectBomb !== false;  // \u9ed8\u8ba4\u4e0d\u62c6\u70b8\u5f39\n\n    /* \u6309 rank \u7cbe\u786e\u53d6\u6307\u5b9a\u5f20\u6570\uff0c\u53d6\u4e0d\u6ee1\u5219\u6574\u4f53\u653e\u5f03\uff08\u4e0d\u6539 pool\uff09 */\n    function takeRanks(map) {\n      var want = {}, k;\n      for (k in map) want[+k] = map[k];\n      var picked = [], rest = [], i, r;\n      for (i = 0; i < pool.length; i++) {\n        r = pool[i];\n        if (want[r] > 0) { picked.push(r); want[r]--; } else rest.push(r);\n      }\n      for (k in want) if (want[k] > 0) return null;\n      pool = rest;\n      return picked;\n    }\n\n    // 1. \u70b8\u5f39 / \u738b\u70b8\u5148\u6458\u51fa\u6765\uff08\u4fdd\u62a4\uff09\n    if (protectBomb) {\n      var cnt0 = countMap(pool);\n      for (var r0 in cnt0) {\n        if (cnt0[r0] === 4) {\n          var b = takeRanks(withN(+r0, 4));\n          if (b) groups.push({ type: TYPE.BOMB, ranks: b });\n        }\n      }\n      var rk = takeRanks(withN(RJ, 1, RB, 1));\n      if (rk) groups.push({ type: TYPE.ROCKET, ranks: rk });\n    }\n\n    // 2. \u987a\u5b50\uff08\u53ea\u4ece\u5355\u5f20\u91cc\u53d6\uff0c\u907f\u514d\u62c6\u5bf9\u5b50\uff09\n    var guard = 0;\n    while (guard++ < 40) {\n      var cnt1 = countMap(pool);\n      var singles = [];\n      for (var r1 in cnt1) if (cnt1[r1] === 1 && +r1 <= MAX_STRAIGHT_RANK) singles.push(+r1);\n      singles.sort(function (a, b) { return a - b; });\n      var run = longestRun(singles);\n      if (!run || run.length < 5) break;\n      var want = {};\n      for (var i2 = 0; i2 < run.length; i2++) want[run[i2]] = 1;\n      var s = takeRanks(want);\n      if (!s) break;\n      groups.push({ type: TYPE.STRAIGHT, ranks: s });\n    }\n\n    // 3. \u8fde\u5bf9\n    guard = 0;\n    while (guard++ < 20) {\n      var cnt2 = countMap(pool);\n      var pairs = [];\n      for (var r2 in cnt2) if (cnt2[r2] === 2 && +r2 <= MAX_STRAIGHT_RANK) pairs.push(+r2);\n      pairs.sort(function (a, b) { return a - b; });\n      var prun = longestRun(pairs);\n      if (!prun || prun.length < 3) break;\n      var pwant = {};\n      for (var i3 = 0; i3 < prun.length; i3++) pwant[prun[i3]] = 2;\n      var sp = takeRanks(pwant);\n      if (!sp) break;\n      groups.push({ type: TYPE.SP, ranks: sp });\n    }\n\n    // 4. \u4e09\u5f20\uff08\u5e26\u4e00\u5f20\u6700\u5c0f\u7684\u5355\u724c\uff09\n    guard = 0;\n    while (guard++ < 20) {\n      var cnt4 = countMap(pool);\n      var tri = -1;\n      for (var r4 in cnt4) if (cnt4[r4] >= 3 && +r4 !== RJ && +r4 !== RB) { tri = +r4; break; }\n      if (tri < 0) break;\n      var got = takeRanks(withN(tri, 3));\n      if (!got) break;\n      var wing = [];\n      if (pool.length) {\n        var low = Math.min.apply(null, pool);\n        var w = takeRanks(withN(low, 1));\n        if (w) wing = w;\n      }\n      groups.push({ type: wing.length ? TYPE.TRIPLE1 : TYPE.TRIPLE, ranks: got.concat(wing) });\n    }\n\n    // 5. \u5bf9\u5b50\n    guard = 0;\n    while (guard++ < 30) {\n      var cnt5 = countMap(pool);\n      var pr = -1;\n      for (var r5 in cnt5) if (cnt5[r5] === 2) { pr = +r5; break; }\n      if (pr < 0) break;\n      var p = takeRanks(withN(pr, 2));\n      if (!p) break;\n      groups.push({ type: TYPE.PAIR, ranks: p });\n    }\n\n    // 6. \u5269\u4e0b\u7684\u5355\u5f20\n    pool.sort(function (a, b) { return a - b; });\n    for (var i6 = 0; i6 < pool.length; i6++) groups.push({ type: TYPE.SINGLE, ranks: [pool[i6]] });\n\n    return groups;\n  }\n\n  function countMap(arr) {\n    var m = {};\n    for (var i = 0; i < arr.length; i++) m[arr[i]] = (m[arr[i]] || 0) + 1;\n    return m;\n  }\n\n  /* withN(3,4) -> {3:4} ; withN(16,1,17,1) -> {16:1,17:1} */\n  function withN(a, na, b, nb) {\n    var m = {};\n    m[a] = na;\n    if (b !== undefined) m[b] = nb;\n    return m;\n  }\n\n  function longestRun(sorted) {\n    var best = null, cur = null;\n    for (var i = 0; i < sorted.length; i++) {\n      if (!cur || sorted[i] !== sorted[i - 1] + 1) cur = [sorted[i]];\n      else cur = cur.concat([sorted[i]]);\n      if (!best || cur.length > best.length) best = cur;\n    }\n    return best;\n  }\n\n  return {\n    RJ: RJ, RB: RB, MAX_STRAIGHT_RANK: MAX_STRAIGHT_RANK,\n    TYPE: TYPE, TYPE_CN: TYPE_CN,\n    classify: classify, beats: beats, isBomb: isBomb,\n    splitHand: splitHand, countMap: countMap, longestRun: longestRun,\n    cardRank: function (id) { return Math.floor((id % 10000) / 100); }\n  };\n});\n\n},\n\"moves\": function(module,require,process){\n/* \u8d70\u6cd5\u751f\u6210\u5668\uff1a\u7ed9\u5b9a\u624b\u724c\u548c\u4e0a\u4e00\u624b\uff0c\u5217\u51fa\u6240\u6709\u5408\u6cd5\u51fa\u6cd5\n * \u7528\u9014\uff1a\u6b8b\u5c40\u641c\u7d22\u3001\u79bb\u7ebf\u81ea\u5bf9\u5f08\u9a8c\u8bc1\n * \u6ce8\u610f\uff1a\u5e26\u724c\uff08\u4e09\u5e26\u4e00/\u98de\u673a\u7fc5\u8180\uff09\u53ea\u751f\u6210\u201c\u5e26\u6700\u5c0f\u724c\u201d\u7684\u5c11\u91cf\u53d8\u4f53\uff0c\n *       \u4e0d\u505a\u5168\u7ec4\u5408\u679a\u4e3e\u2014\u2014L1.5 \u51fa\u724c\u4ecd\u4ee5\u670d\u52a1\u7aef hint \u5019\u9009\u4e3a\u51c6\u3002\n */\n(function (root, factory) {\n  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'));\n  else root.XCPokerMoves = factory(root.XCPokerEngine);\n})(typeof self !== 'undefined' ? self : this, function (E) {\n  'use strict';\n\n  var TYPE = E.TYPE;\n\n  /* 24 \u5947\u8c0b\uff1a\u80fd\u7528\u300c\u70b9\u6570\u76f8\u540c\u6216\u66f4\u5c0f\u300d\u7684\u724c\u538b\u5355\u5f20/\u5bf9\u5b50/\u4e09\u5f20/\u4e09\u5e26\uff08\u4e00/\u4e8c\uff09\n   * \u53ea\u6bd4\u5bf9\u540c\u578b\u540c\u957f\uff0c\u4e0d\u542b\u70b8\u5f39/\u738b\u70b8\u3002 */\n  function qimouOk(info, last) {\n    if (!info || !last) return false;\n    var t = info.t;\n    if (t !== TYPE.SINGLE && t !== TYPE.PAIR && t !== TYPE.TRIPLE &&\n      t !== TYPE.TRIPLE1 && t !== TYPE.TRIPLE2) return false;\n    return info.t === last.t && info.len === last.len && info.main <= last.main;\n  }\n\n  /* opts\uff08\u53ef\u9009\uff0c\u8001\u8c03\u7528\u4e0d\u4f20\u65f6\u9010\u4f4d\u4e0d\u53d8\uff09\uff1a\n   *   lianying: true \u2192 \u751f\u6210 13 \u8fde\u8425 \u7684\u300c5 \u5f20\u987a\u5b50\u7f3a\u4e00\u5f20\u300d\u5019\u9009\uff084 \u5f20\u724c\uff0c\u6309 5 \u5f20\u987a\u5b50\u5b9a\u7ea7\uff09\n   *   qimou:    true \u2192 \u538b\u724c\u65f6\u751f\u6210 24 \u5947\u8c0b \u7684\u300c\u540c\u578b\u70b9\u6570 \u2264 \u4e0a\u5bb6\u300d\u5019\u9009\uff08m.via = 24\uff09\n   * \u7279\u6b8a\u5019\u9009\u5e26 via \u5b57\u6bb5\uff0cinfo \u662f\u6280\u80fd\u751f\u6548\u540e\u7684\u724c\u578b\uff08\u4e0d\u80fd\u518d\u7528 E.classify(ranks) \u91cd\u7b97\uff09\u3002 */\n  function genMoves(hand, lastInfo, opts) {\n    opts = opts || {};\n    var cnt = E.countMap(hand);\n    var out = [];\n    var seen = {};\n\n    function add(ranks, opt) {\n      var info = (opt && opt.info) || E.classify(ranks);\n      if (!info) return;\n      var via = (opt && opt.via) || 0;\n      if (lastInfo) {\n        if (E.beats(info, lastInfo)) via = (opt && opt.via) || via;\n        else if (!via && opts.qimou && qimouOk(info, lastInfo)) via = 24;\n        else return;\n      }\n      var sorted = ranks.slice().sort(function (a, b) { return a - b; }).join(',');\n      var key = via ? ('v' + via + '|' + info.t + '|' + info.main + '|' + sorted) : sorted;\n      if (seen[key]) return;\n      seen[key] = 1;\n      var m = { ranks: ranks, info: info };\n      if (via) m.via = via;\n      out.push(m);\n    }\n\n    var keys = [];\n    for (var k in cnt) keys.push(+k);\n    keys.sort(function (a, b) { return a - b; });\n\n    var i, r;\n\n    // \u5355 / \u5bf9 / \u4e09 / \u70b8\n    for (i = 0; i < keys.length; i++) {\n      r = keys[i];\n      add([r]);\n      if (cnt[r] >= 2) add([r, r]);\n      if (cnt[r] >= 3) add([r, r, r]);\n      if (cnt[r] === 4) add([r, r, r, r]);\n    }\n    // \u738b\u70b8\n    if (cnt[16] && cnt[17]) add([16, 17]);\n\n    // \u4e09\u5e26\u4e00 / \u4e09\u5e26\u4e8c\uff1a\u53ea\u5e26\u6700\u5c0f\u7684\u53ef\u7528\u724c\n    for (i = 0; i < keys.length; i++) {\n      r = keys[i];\n      if (cnt[r] < 3 || r === 16 || r === 17) continue;\n      var single = pickLowest(cnt, [r], 1, 1);\n      if (single) add([r, r, r].concat(single));\n      var pair = pickLowestPair(cnt, [r]);\n      if (pair) add([r, r, r].concat(pair));\n    }\n\n    // \u987a\u5b50\n    for (var lo = 3; lo <= 10; lo++) {\n      for (var len = 5; lo + len - 1 <= E.MAX_STRAIGHT_RANK; len++) {\n        var ok = true, run = [];\n        for (var a = 0; a < len; a++) {\n          if (!cnt[lo + a]) { ok = false; break; }\n          run.push(lo + a);\n        }\n        if (!ok) break;\n        add(run);\n      }\n    }\n\n    // \u8fde\u5bf9\n    for (var lo2 = 3; lo2 <= 12; lo2++) {\n      for (var k2 = 3; lo2 + k2 - 1 <= E.MAX_STRAIGHT_RANK; k2++) {\n        var ok2 = true, sp = [];\n        for (var b = 0; b < k2; b++) {\n          if (!cnt[lo2 + b] || cnt[lo2 + b] < 2) { ok2 = false; break; }\n          sp.push(lo2 + b, lo2 + b);\n        }\n        if (!ok2) break;\n        add(sp);\n      }\n    }\n\n    // \u98de\u673a\uff08\u5149\u677f / \u5e26\u6700\u5c0f\u5355 / \u5e26\u6700\u5c0f\u5bf9\uff09\n    for (var lo3 = 3; lo3 <= 13; lo3++) {\n      for (var k3 = 2; lo3 + k3 - 1 <= E.MAX_STRAIGHT_RANK; k3++) {\n        var ok3 = true, plane = [], body = [];\n        for (var c = 0; c < k3; c++) {\n          var rr = lo3 + c;\n          if (!cnt[rr] || cnt[rr] < 3) { ok3 = false; break; }\n          plane.push(rr, rr, rr);\n          body.push(rr);\n        }\n        if (!ok3) break;\n        add(plane);\n        var wings1 = pickLowest(cnt, body, k3, 1);\n        if (wings1) add(plane.concat(wings1));\n        var wings2 = [];\n        for (var w = 0; w < k3; w++) {\n          var p = pickLowestPair(cnt, body.concat(wings2.filter(function (x, idx) { return idx % 2 === 0; })));\n          if (!p) { wings2 = null; break; }\n          wings2 = wings2.concat(p);\n        }\n        if (wings2 && wings2.length) add(plane.concat(wings2));\n      }\n    }\n\n    // \u56db\u5e26\u4e8c / \u56db\u5e26\u4e24\u5bf9\n    for (i = 0; i < keys.length; i++) {\n      r = keys[i];\n      if (cnt[r] !== 4) continue;\n      var two = pickLowest(cnt, [r], 2, 1);\n      if (two) add([r, r, r, r].concat(two));\n      var twoP = [];\n      for (var q = 0; q < 2; q++) {\n        var pp = pickLowestPair(cnt, [r].concat(twoP.filter(function (x, idx) { return idx % 2 === 0; })));\n        if (!pp) { twoP = null; break; }\n        twoP = twoP.concat(pp);\n      }\n      if (twoP && twoP.length === 4) add([r, r, r, r].concat(twoP));\n    }\n\n    /* 13 \u8fde\u8425\uff1a5 \u5f20\u987a\u5b50\u7f3a\u4efb\u610f\u4e00\u5f20 \u2192 \u53ea\u51fa 4 \u5f20\uff0c\u6309 5 \u5f20\u987a\u5b50\u5b9a\u7ea7\uff08len 5\uff0cmain = \u7a97\u53e3\u6700\u9ad8\u70b9\uff09\u3002\n     * \u7a97\u53e3\u5185 4 \u5f20\u6216 5 \u5f20\u9f50\u90fd\u80fd\u51fa\uff085 \u5f20\u9f50\u65f6\u7701\u7565\u5176\u4e2d\u4e00\u5f20\uff09\uff1b\u540c\u4e00\u7ec4 4 \u5f20\u80fd\u843d\u8fdb\u591a\u4e2a\u7a97\u53e3\u65f6\n     * \u53d6 main \u6700\u5927\u7684\u7a97\u53e3\uff08\u58f0\u660e\u6210\u66f4\u9ad8\u987a\u5b50\u4e25\u683c\u4e0d\u4e8f\uff09\u3002 */\n    if (opts.lianying) {\n      var lyMap = {};\n      for (var loL = 3; loL <= E.MAX_STRAIGHT_RANK - 4; loL++) {\n        var win = [loL, loL + 1, loL + 2, loL + 3, loL + 4];\n        var have = [];\n        for (var w = 0; w < 5; w++) if (cnt[win[w]]) have.push(win[w]);\n        if (have.length === 4) {\n          var k4 = have.join(',');\n          if (!lyMap[k4] || loL + 4 > lyMap[k4].main) lyMap[k4] = { ranks: have.slice(), main: loL + 4 };\n        } else if (have.length === 5) {\n          for (var om = 0; om < 5; om++) {\n            var r4 = win.slice();\n            r4.splice(om, 1);\n            var k4b = r4.join(',');\n            if (!lyMap[k4b] || loL + 4 > lyMap[k4b].main) lyMap[k4b] = { ranks: r4, main: loL + 4 };\n          }\n        }\n      }\n      for (var lk in lyMap) {\n        var item = lyMap[lk];\n        add(item.ranks, { info: { t: TYPE.STRAIGHT, main: item.main, len: 5 }, via: 13 });\n      }\n    }\n\n    return out;\n  }\n\n  /* \u4ece hand \u91cc\u6311 n \u5f20\u6700\u5c0f\u7684\u3001\u4e0d\u5728 exclude \u91cc\u7684\u724c */\n  function pickLowest(cnt, exclude, n, copies) {\n    var out = [], ex = {};\n    for (var i = 0; i < exclude.length; i++) ex[exclude[i]] = 1;\n    var keys = [];\n    for (var k in cnt) if (!ex[+k]) keys.push(+k);\n    keys.sort(function (a, b) { return a - b; });\n    for (var j = 0; j < keys.length && out.length < n; j++) {\n      var take = Math.min(cnt[keys[j]], n - out.length, copies);\n      for (var t = 0; t < take; t++) out.push(keys[j]);\n    }\n    return out.length === n ? out : null;\n  }\n\n  /* \u6311\u4e00\u5bf9\u6700\u5c0f\u7684\u3001\u4e0d\u5728 exclude \u91cc\u7684 */\n  function pickLowestPair(cnt, exclude) {\n    var ex = {};\n    for (var i = 0; i < exclude.length; i++) ex[exclude[i]] = 1;\n    var keys = [];\n    for (var k in cnt) if (!ex[+k] && cnt[k] >= 2) keys.push(+k);\n    keys.sort(function (a, b) { return a - b; });\n    return keys.length ? [keys[0], keys[0]] : null;\n  }\n\n  return { genMoves: genMoves, qimouOk: qimouOk };\n});\n\n},\n\"search\": function(module,require,process){\n/* \u6b8b\u5c40\u6c42\u89e3 \u2014\u2014 \u4e09\u5bb6\u4e24\u65b9\u7684 \u03b1-\u03b2 + \u672a\u89c1\u724c\u62bd\u6837\uff08PIMC\uff09\n *\n * \u4e3a\u4ec0\u4e48\u9700\u8981\u5b83\uff1a\n *   L1.5 \u7684\u7ebf\u6027\u8bc4\u5206\u5230\u4e86\u6700\u540e 5~10 \u5f20\u5c31\u660e\u663e\u4e0d\u591f\u7528\u3002\u90a3\u4e2a\u9636\u6bb5\u80dc\u8d1f\u5df2\u7ecf\u80fd\u7b97\u51fa\u6765\uff0c\n *   \u800c\u52a0\u6743\u548c\u53ea\u4f1a\u770b\u300c\u62c6\u6ca1\u62c6\u724c\u3001\u7559\u6ca1\u7559\u5927\u724c\u300d\uff0c\u770b\u4e0d\u5230\u300c\u6211\u51fa\u5b8c\u8fd9\u624b\u4e4b\u540e\u5bf9\u624b\u80fd\u4e0d\u80fd\u4e00\u628a\u8d70\u5b8c\u300d\u3002\n *\n * \u535a\u5f08\u7ed3\u6784\uff08\u5bb9\u6613\u641e\u9519\u7684\u5730\u65b9\uff09\uff1a\n *   \u6597\u5730\u4e3b\u4e0d\u662f\u4e09\u4eba\u96f6\u548c\uff0c\u662f\u300c\u5730\u4e3b 1 vs \u519c\u6c11 2\u300d\u7684\u4e24\u65b9\u5bf9\u6297\u3002\n *   \u6240\u4ee5\u641c\u7d22\u6811\u91cc\u4e0d\u662f\u4e09\u4e2a\u73a9\u5bb6\u5404\u81ea\u53d6\u6700\u4f18\uff0c\u800c\u662f\uff1a\n *     \u8f6e\u5730\u4e3b \u2192 \u53d6 max\uff08\u5730\u4e3b\u60f3 +1\uff09\n *     \u8f6e\u519c\u6c11 \u2192 \u53d6 min\uff08\u4efb\u4e00\u519c\u6c11\u8d70\u5b8c\u5c31\u662f\u519c\u6c11\u8d62\uff09\n *   \u53f6\u5b50\u8fd4\u56de\u300c\u5730\u4e3b\u89c6\u89d2\u300d\u7684 +1 / -1\uff0c\u8c03\u7528\u65b9\u518d\u6309\u81ea\u5df1\u9635\u8425\u53d6\u7b26\u53f7\u3002\n *\n * \u4fe1\u606f\u4e0d\u5b8c\u5168\uff1a\n *   \u5b9e\u6218\u53ea\u77e5\u9053\u81ea\u5df1\u7684\u624b\u724c + \u672a\u89c1\u724c\u6c60\u3002\u6bcf\u6b21\u6c42\u89e3\u524d\u4ece\u672a\u89c1\u6c60\u6309\u5ea7\u4f4d\u4f59\u91cf\u968f\u673a\u5206\u914d\uff0c\n *   \u5f97\u5230\u4e00\u5c40\u300c\u5047\u60f3\u7684\u5b8c\u5168\u4fe1\u606f\u300d\u518d\u641c\uff0c\u591a\u62bd\u51e0\u5c40\u53d6\u5e73\u5747 \u2014\u2014 \u8fd9\u5c31\u662f PIMC\u3002\n *   \u5173\u952e\u70b9\uff1a\u540c\u4e00\u6279\u62bd\u6837\u5fc5\u987b\u590d\u7528\u4e8e\u6240\u6709\u5019\u9009\uff0c\u5426\u5219\u6bd4\u8f83\u7684\u662f\u566a\u58f0\u4e0d\u662f\u51b3\u7b56\u3002\n *\n * \u8d70\u6cd5\u751f\u6210\uff1a\n *   moves.genMoves \u4e3a\u4e86\u5feb\uff0c\u5e26\u724c\u53ea\u5e26\u6700\u5c0f\u7684\u724c\u3002\u6b8b\u5c40\u91cc\u5e26\u54ea\u5f20\u6070\u6070\u5f88\u5173\u952e\n *   \uff08\u4e09\u5e26\u4e00\u662f\u5e26\u8d70\u5b64\u5f20\u8fd8\u662f\u5e26\u8d70\u5bf9\u5b50\u91cc\u7684\u4e00\u5f20\uff0c\u76f4\u63a5\u51b3\u5b9a\u8fd8\u5269\u51e0\u624b\uff09\uff0c\n *   \u6240\u4ee5\u8fd9\u91cc\u81ea\u5e26\u4e00\u4efd\u5168\u679a\u4e3e genAll\uff0c\u4ec5\u5728\u6b8b\u5c40\uff08\u624b\u724c \u2264 12\uff09\u4f7f\u7528\u3002\n */\n(function (root, factory) {\n  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'), require('./moves'));\n  else root.XCPokerSearch = factory(root.XCPokerEngine, root.XCPokerMoves);\n})(typeof self !== 'undefined' ? self : this, function (E, M) {\n  'use strict';\n\n  var DEFAULTS = {\n    samples: 4,         // PIMC \u62bd\u6837\u5c40\u6570\u4e0b\u9650\uff08\u5b9e\u9645\u503c\u6309\u603b\u5f20\u6570\u5206\u6863\u653e\u5927\uff09\n    maxNodes: 60000,    // \u5355\u6b21\u6c42\u89e3\u8282\u70b9\u4e0a\u9650\n    maxDepth: 10,       // \u641c\u7d22\u6df1\u5ea6\u4e0b\u9650\uff08\u5b9e\u9645\u503c\u6309\u603b\u5f20\u6570\u5206\u6863\u653e\u5927\uff09\n    budgetMs: 600,      // \u5355\u6b21 decide \u7684\u603b\u9884\u7b97\uff0c\u53ea\u4f5c\u4fdd\u9669\u4e1d\uff080.3.84\uff1a350\u2192600\uff0c\u914d\u5408\u95e8\u69db 22\u219228\uff09\n    candLimit: 64,      // \u5019\u9009\u8d85\u8fc7\u8fd9\u4e2a\u6570\u624d\u4e22\u5f03\uff08\u6b63\u5e38\u6b8b\u5c40\u8fdc\u5c0f\u4e8e\u6b64\uff09\n    prefilter: 8,       // \u7c97\u7b5b\u540e\u7559\u4e0b\u51e0\u4e2a\u5019\u9009\u505a\u7cbe\u7b97\u2014\u2014\u6210\u672c\u51e0\u4e4e\u5168\u5728\u8fd9\u91cc\n    branch: 8           // \u6bcf\u5c42\u6700\u591a\u5c55\u5f00\u591a\u5c11\u4e2a\u8d70\u6cd5\uff08\u6309\u300c\u51fa\u5f97\u591a\u3001\u70b9\u6570\u5c0f\u300d\u6392\u5e8f\u540e\u53d6\u524d N\uff09\n  };\n\n  /* \u4e3a\u4ec0\u4e48 branch 18\u21928\u3001maxDepth 26\u2192\u5206\u6863\uff1a\n   * \u5b9e\u6d4b\uff08bench_sweep.js\uff0c6 \u4e2a\u5c40\u9762\u53d6\u4e2d\u4f4d\uff09\u2014\u2014\n   *   b18 d26 s6\uff1a12 \u5f20 113ms\u300116 \u5f20 807ms\u300122 \u5f20 1747ms \u2192 16 \u5f20\u4ee5\u4e0a\u51e0\u4e4e\u5fc5\u7136\u649e\u9884\u7b97\uff0c\n   *              \u649e\u4e86\u5c31\u6574\u624b\u4f5c\u5e9f\u9000\u56de\u7ebf\u6027\uff0c\u7b49\u4e8e\u767d\u70e7 200ms \u8fd8\u66f4\u6162\u3002\n   *   b8  d10 s4\uff1a12 \u5f20 39ms\u300116 \u5f20 44ms\u300122 \u5f20 87ms\u3001\u6700\u6162 132ms \u2192 \u5168\u89c4\u6a21\u90fd\u5728\u9884\u7b97\u5185\u3002\n   * \u4ee3\u4ef7\u662f\u6df1\u5c40\u53ea\u5c55\u5f00 10 \u5c42\uff08\u22483 \u4e2a\u56de\u5408\uff09\uff0c\u62ffleafValue \u515c\u5e95\uff1b\n   * \u4f46\u6b8b\u5c40\u771f\u6b63\u8981\u56de\u7b54\u7684\u662f\u300c\u6211\u51fa\u5b8c\u8fd9\u624b\uff0c\u5bf9\u624b\u80fd\u4e0d\u80fd\u63a5\u4e0a\u300d\uff0c10 \u5c42\u5df2\u7ecf\u8986\u76d6\u5f97\u5230\u3002\n   * \u5f20\u6570\u8d8a\u5c11\u8d8a\u6562\u52a0\u6df1\u52a0\u6837\u672c\uff0c\u6240\u4ee5\u4e0b\u9762\u6309 totalLeft \u5206\u6863\u3002 */\n\n  function asc(a, b) { return a - b; }\n\n  function minus(hand, cards) {\n    var p = hand.slice();\n    for (var i = 0; i < cards.length; i++) {\n      var ix = p.indexOf(cards[i]);\n      if (ix >= 0) p.splice(ix, 1);\n    }\n    return p;\n  }\n\n  function rankKeys(cnt) {\n    var k = [];\n    for (var r in cnt) k.push(+r);\n    k.sort(asc);\n    return k;\n  }\n\n  /* ---------------- \u5168\u679a\u4e3e\u8d70\u6cd5 ---------------- */\n\n  /* \u4ece avail\uff08rank -> \u53ef\u7528\u5f20\u6570\uff09\u91cc\u6311 k \u5f20\u7684\u6240\u6709\u70b9\u6570\u7ec4\u5408\uff0c\u6309\u70b9\u6570\u5347\u5e8f */\n  function combos(avail, k, cap) {\n    var res = [];\n    var rs = rankKeys(avail);\n    var cur = [];\n    function go(i, left) {\n      if (res.length >= (cap || 200)) return;\n      if (left === 0) { res.push(cur.slice()); return; }\n      if (i >= rs.length) return;\n      var r = rs[i];\n      var max = Math.min(avail[r], left);\n      for (var t = 0; t <= max; t++) {\n        for (var q = 0; q < t; q++) cur.push(r);\n        go(i + 1, left - t);\n        for (var q2 = 0; q2 < t; q2++) cur.pop();\n      }\n    }\n    go(0, k);\n    return res;\n  }\n\n  function genAll(hand, lastInfo, cap) {\n    cap = cap || 1200;\n    var cnt = E.countMap(hand), out = [], seen = {};\n    var keys = rankKeys(cnt);\n\n    function add(ranks) {\n      if (out.length >= cap) return;\n      var info = E.classify(ranks);\n      if (!info) return;\n      if (lastInfo && !E.beats(info, lastInfo)) return;\n      var key = ranks.slice().sort(asc).join(',');\n      if (seen[key]) return;\n      seen[key] = 1;\n      out.push(ranks);\n    }\n\n    var i, r, k;\n\n    // \u5355 / \u5bf9 / \u4e09 / \u70b8 / \u738b\u70b8\n    for (i = 0; i < keys.length; i++) {\n      r = keys[i];\n      add([r]);\n      if (cnt[r] >= 2) add([r, r]);\n      if (cnt[r] >= 3) add([r, r, r]);\n      if (cnt[r] === 4) add([r, r, r, r]);\n    }\n    if (cnt[16] && cnt[17]) add([16, 17]);\n\n    // \u987a\u5b50\n    for (var lo = 3; lo <= E.MAX_STRAIGHT_RANK - 4; lo++) {\n      for (var len = 5; lo + len - 1 <= E.MAX_STRAIGHT_RANK; len++) {\n        var ok = true, run = [];\n        for (var a = 0; a < len; a++) {\n          if (!cnt[lo + a]) { ok = false; break; }\n          run.push(lo + a);\n        }\n        if (!ok) break;\n        add(run);\n      }\n    }\n\n    // \u8fde\u5bf9\n    for (var lo2 = 3; lo2 <= E.MAX_STRAIGHT_RANK - 2; lo2++) {\n      for (var k2 = 3; lo2 + k2 - 1 <= E.MAX_STRAIGHT_RANK; k2++) {\n        var ok2 = true, sp = [];\n        for (var b = 0; b < k2; b++) {\n          if (!cnt[lo2 + b] || cnt[lo2 + b] < 2) { ok2 = false; break; }\n          sp.push(lo2 + b, lo2 + b);\n        }\n        if (!ok2) break;\n        add(sp);\n      }\n    }\n\n    // \u4e09\u5e26\u4e00 / \u4e09\u5e26\u4e8c\uff08\u4e3b\u4f53 = \u5355\u5f20\u4e09\u70b9\u6570\uff1b\u5e26\u724c\u5168\u679a\u4e3e\uff09\n    for (i = 0; i < keys.length; i++) {\n      r = keys[i];\n      if (cnt[r] < 3) continue;\n      var rest1 = {};\n      for (var q1 in cnt) if (+q1 !== r) rest1[q1] = cnt[q1];\n      var bodies = [[r, r, r]];\n      if (cnt[r] === 4) bodies.push([r, r, r, r]);\n\n      // \u4e09\u5e26\u4e00\uff1a\u5e26\u4e0a\u4efb\u610f 1 \u5f20\n      var w1 = combos(rest1, 1);\n      for (var v1 = 0; v1 < w1.length; v1++) add([r, r, r].concat(w1[v1]));\n\n      // \u4e09\u5e26\u4e8c\uff1a\u5e26\u4e00\u4e2a\u5bf9\u5b50\n      var rk1 = rankKeys(rest1);\n      for (var p1 = 0; p1 < rk1.length; p1++) {\n        if (rest1[rk1[p1]] >= 2) add([r, r, r, rk1[p1], rk1[p1]]);\n      }\n\n      // \u56db\u5e26\u4e8c / \u56db\u5e26\u4e24\u5bf9\n      if (cnt[r] === 4) {\n        var w2 = combos(rest1, 2);\n        for (var v2 = 0; v2 < w2.length; v2++) add([r, r, r, r].concat(w2[v2]));\n        // \u56db\u5e26\u4e24\u5bf9\n        var pairs = [];\n        for (var p2 = 0; p2 < rk1.length; p2++) if (rest1[rk1[p2]] >= 2) pairs.push(rk1[p2]);\n        for (var x = 0; x < pairs.length; x++) {\n          for (var y = x + 1; y < pairs.length; y++) {\n            add([r, r, r, r, pairs[x], pairs[x], pairs[y], pairs[y]]);\n          }\n        }\n      }\n    }\n\n    // \u98de\u673a\uff08\u4e24\u8fde\u4e09\u5f20\u8d77\uff09\u5e26\u5355 / \u5e26\u5bf9\n    for (var lo3 = 3; lo3 <= E.MAX_STRAIGHT_RANK - 1; lo3++) {\n      for (var k3 = 2; lo3 + k3 - 1 <= E.MAX_STRAIGHT_RANK; k3++) {\n        var ok3 = true, plane = [], body = [];\n        for (var c = 0; c < k3; c++) {\n          var rr = lo3 + c;\n          if (!cnt[rr] || cnt[rr] < 3) { ok3 = false; break; }\n          plane.push(rr, rr, rr);\n          body.push(rr);\n        }\n        if (!ok3) break;\n        add(plane);\n\n        var rest3 = {};\n        for (var q3 in cnt) if (body.indexOf(+q3) < 0) rest3[q3] = cnt[q3];\n        // \u5e26\u5355\uff1ak3 \u5f20\n        var wingsS = combos(rest3, k3, 60);\n        for (var ws = 0; ws < wingsS.length; ws++) add(plane.concat(wingsS[ws]));\n        // \u5e26\u5bf9\uff1ak3 \u4e2a\u5bf9\u5b50\n        var pr3 = [];\n        for (var p3 in rest3) if (rest3[p3] >= 2) pr3.push(+p3);\n        pr3.sort(asc);\n        (function pickPairs(start, left, acc) {\n          if (left === 0) { add(plane.concat(acc)); return; }\n          for (var m = start; m <= pr3.length - left; m++) {\n            acc.push(pr3[m], pr3[m]);\n            pickPairs(m + 1, left - 1, acc);\n            acc.pop(); acc.pop();\n          }\n        })(0, k3, []);\n      }\n    }\n\n    return out;\n  }\n\n  /* \u8d70\u6cd5\u751f\u6210\u5165\u53e3\uff1a\u624b\u724c\u591a\u5c31\u7528\u7b80\u5316\u7248\uff0c\u907f\u514d\u7ec4\u5408\u7206\u70b8 */\n  function gen(hand, lastInfo) {\n    if (hand.length > 12) return M.genMoves(hand, lastInfo).map(function (m) { return m.ranks; });\n    return genAll(hand, lastInfo);\n  }\n\n  /* ---------------- \u9759\u6001\u4f30\u503c\uff08\u641c\u5230\u6df1\u5ea6\u4e0a\u9650\u65f6\u7528\uff09 ---------------- */\n\n  function leafValue(hs, landlord) {\n    var lh = E.splitHand(hs[landlord]).length;\n    var fh = 99, i;\n    for (i = 0; i < 3; i++) {\n      if (i === landlord) continue;\n      var h = E.splitHand(hs[i]).length;\n      if (hs[i].length && h < fh) fh = h;\n    }\n    if (fh === 99) return 1;\n    var d = fh - lh;\n    if (d > 4) d = 4;\n    if (d < -4) d = -4;\n    return d / 5;          // \u00b10.8 \u4ee5\u5185\uff0c\u4fdd\u8bc1\u4e0d\u4f1a\u76d6\u8fc7\u771f\u5b9e\u7684 \u00b11\n  }\n\n  /* ---------------- \u8d70\u6cd5\u7f13\u5b58 ----------------\n   * \u641c\u7d22\u91cc\u540c\u4e00\u526f\u624b\u724c\u4f1a\u88ab\u53cd\u590d\u95ee\u5230\uff08\u4e0d\u540c\u51fa\u724c\u987a\u5e8f\u5230\u8fbe\u540c\u4e00\u5c40\u9762\uff09\uff0c\n   * \u6ca1\u6709\u7f13\u5b58\u65f6 genAll \u7684\u679a\u4e3e\u6210\u672c\u6bd4\u641c\u7d22\u672c\u8eab\u8fd8\u9ad8\u3002\n   * \u7f13\u5b58\u8de8\u6837\u672c\u5171\u4eab\uff1aPIMC \u7684 20 \u5c40\u724c\u578b\u9ad8\u5ea6\u76f8\u4f3c\uff0c\u547d\u4e2d\u7387\u5f88\u9ad8\u3002\n   */\n  var gcache = {};\n  var gcacheN = 0;\n  var GCACHE_MAX = 6000;\n\n  function handKey(hand) {\n    var cnt = E.countMap(hand), out = '', r;\n    for (r = 3; r <= 17; r++) out += (cnt[r] || 0);\n    return out;\n  }\n\n  function moveOrder(moves) {\n    return moves.slice().sort(function (a, b) {\n      if (a.length !== b.length) return b.length - a.length;   // \u51fa\u5f97\u591a\u5148\u641c\uff0c\u5bb9\u6613\u8d70\u5b8c\n      var ma = a[0], mb = b[0], i;\n      for (i = 0; i < a.length; i++) if (a[i] < ma) ma = a[i];\n      for (i = 0; i < b.length; i++) if (b[i] < mb) mb = b[i];\n      return mb - ma;                                          // \u70b9\u6570\u5c0f\u5148\u641c\uff0c\u7559\u5927\u724c\n    });\n  }\n\n  function genCached(hand, lastInfo) {\n    var k = handKey(hand) + '|' +\n      (lastInfo ? (lastInfo.t + ',' + lastInfo.main + ',' + lastInfo.len) : '-');\n    var hit = gcache[k];\n    if (hit) return hit;\n    var out = moveOrder(gen(hand, lastInfo));\n    if (gcacheN >= GCACHE_MAX) { gcache = {}; gcacheN = 0; }\n    gcache[k] = out;\n    gcacheN++;\n    return out;\n  }\n\n  /* ---------------- \u5b8c\u5168\u4fe1\u606f \u03b1-\u03b2 ----------------\n   * o: { hands:[h0,h1,h2], landlord, turn, lastPlay, lastSeat, maxNodes, maxDepth, deadline }\n   * \u8fd4\u56de\u5730\u4e3b\u89c6\u89d2\uff1a+1 \u5730\u4e3b\u8d62\uff0c-1 \u519c\u6c11\u8d62\n   *\n   * \u4e09\u4e2a\u5173\u952e\u526a\u679d\uff0c\u7f3a\u4e00\u4e2a\u90fd\u4f1a\u5728 12 \u5f20\u6b8b\u5c40\u91cc\u8dd1\u6ee1\u9884\u7b97\u8fd8\u6ca1\u7ed3\u679c\uff1a\n   *   1. \u80fd\u4e00\u624b\u8d70\u5b8c \u2192 \u76f4\u63a5\u8fd4\u56de\uff0c\u4e0d\u7528\u5c55\u5f00\n   *   2. \u8d70\u6cd5\u6392\u5e8f\uff08\u51fa\u5f97\u591a\u3001\u70b9\u6570\u5c0f\u4f18\u5148\uff09+ \u6bcf\u5c42\u5206\u652f\u4e0a\u9650\n   *   3. \u7f6e\u6362\u8868\uff1a\u540c\u4e00\u5c40\u9762\u53ea\u89e3\u4e00\u6b21\n   */\n  function solve(o) {\n    var hs = [o.hands[0].slice(), o.hands[1].slice(), o.hands[2].slice()];\n    var landlord = o.landlord;\n    var nodes = 0;\n    var maxNodes = o.maxNodes || DEFAULTS.maxNodes;\n    var maxDepth = o.maxDepth || DEFAULTS.maxDepth;\n    var branch = o.branch || DEFAULTS.branch;\n    var deadline = o.deadline || 0;\n    var aborted = false;\n    var tt = {};\n\n    function dfs(turn, lp, ls, depth, alpha, beta) {\n      if (++nodes > maxNodes) { aborted = true; return 0; }\n      if (deadline && (nodes & 63) === 0 && Date.now() > deadline) { aborted = true; return 0; }\n      if (depth > maxDepth) return leafValue(hs, landlord);\n\n      var free = (ls === null || ls === turn);\n      var lastInfo = free ? null : E.classify(lp);\n      var isMax = (turn === landlord);\n\n      /* \u7f6e\u6362\u8868\uff1a\u53ea\u5728\u300c\u5b8c\u5168\u786e\u5b9a\u300d\u65f6\u547d\u4e2d\uff0c\u907f\u514d\u628a\u526a\u679d\u8fb9\u754c\u5f53\u6210\u771f\u503c */\n      var key = handKey(hs[0]) + handKey(hs[1]) + handKey(hs[2]) + '|' + turn + '|' +\n        (free ? '-' : (lastInfo ? lastInfo.t + ',' + lastInfo.main + ',' + lastInfo.len : '?'));\n      var hit = tt[key];\n      if (hit !== undefined) return hit;\n\n      var moves = genCached(hs[turn], lastInfo);\n      if (!moves.length) {\n        if (!hs[turn].length) return isMax ? 1 : -1;\n        if (free) return leafValue(hs, landlord);\n        return dfs((turn + 1) % 3, lp, ls, depth + 1, alpha, beta);\n      }\n\n      /* \u80fd\u4e00\u624b\u8d70\u5b8c\u5c31\u522b\u5c55\u5f00 */\n      for (var z = 0; z < moves.length; z++) {\n        if (moves[z].length === hs[turn].length) {\n          return isMax ? 1 : -1;\n        }\n      }\n\n      var best = isMax ? -2 : 2;\n      var lim = moves.length < branch ? moves.length : branch;\n      var i, h, v, ranks;\n\n      if (isMax) {\n        for (i = 0; i < lim; i++) {\n          ranks = moves[i];\n          h = hs[turn];\n          hs[turn] = minus(h, ranks);\n          v = hs[turn].length ? dfs((turn + 1) % 3, ranks, turn, depth + 1, alpha, beta)\n            : (turn === landlord ? 1 : -1);\n          hs[turn] = h;\n          if (aborted) return best;\n          if (v > best) best = v;\n          if (best > alpha) alpha = best;\n          if (alpha >= beta) break;\n        }\n        if (!free && alpha < beta) {\n          v = dfs((turn + 1) % 3, lp, ls, depth + 1, alpha, beta);\n          if (!aborted && v > best) best = v;\n        }\n      } else {\n        for (i = 0; i < lim; i++) {\n          ranks = moves[i];\n          h = hs[turn];\n          hs[turn] = minus(h, ranks);\n          v = hs[turn].length ? dfs((turn + 1) % 3, ranks, turn, depth + 1, alpha, beta)\n            : (turn === landlord ? 1 : -1);\n          hs[turn] = h;\n          if (aborted) return best;\n          if (v < best) best = v;\n          if (best < beta) beta = best;\n          if (alpha >= beta) break;\n        }\n        if (!free && alpha < beta) {\n          v = dfs((turn + 1) % 3, lp, ls, depth + 1, alpha, beta);\n          if (!aborted && v < best) best = v;\n        }\n      }\n\n      /* \u5b8c\u5168\u641c\u5b8c\u624d\u5199\u8868\uff1a\u88ab\u526a\u679d\u7684\u8282\u70b9\u503c\u53ea\u662f\u8fb9\u754c\uff0c\u4e0d\u662f\u771f\u503c */\n      if (!aborted && best > alpha && best < beta) tt[key] = best;\n      return best;\n    }\n\n    var val = dfs(o.turn, o.lastPlay || [], o.lastSeat === undefined ? null : o.lastSeat, 0, -2, 2);\n    return { value: val, nodes: nodes, aborted: aborted };\n  }\n\n  /* ---------------- PIMC \u62bd\u6837 ---------------- */\n\n  /* \u62bd\u6837\u7528\u7684\u968f\u673a\u6e90\u3002\u79bb\u7ebf A/B \u8981\u62ff\u540c\u4e00\u6279\u724c\u5bf9\u6bd4\u4e24\u79cd\u7b56\u7565\uff0c\n   * \u6240\u4ee5\u968f\u673a\u5fc5\u987b\u53ef\u6ce8\u5165\uff1b\u7ebf\u4e0a\u4e0d\u6ce8\u5165\u5c31\u662f Math.random\u3002 */\n  var rnd = Math.random;\n  function setRandom(f) { rnd = (typeof f === 'function') ? f : Math.random; return rnd; }\n\n  function shuffle(a) {\n    for (var i = a.length - 1; i > 0; i--) {\n      var j = Math.floor(rnd() * (i + 1));\n      var t = a[i]; a[i] = a[j]; a[j] = t;\n    }\n    return a;\n  }\n\n  /* \u6309\u672a\u89c1\u6c60 + \u5ea7\u4f4d\u4f59\u91cf\uff0c\u628a\u672a\u77e5\u724c\u968f\u673a\u5206\u7ed9\u4e24\u4e2a\u5bf9\u624b\u3002\n   * known \u662f\u300c\u5df2\u5168\u660e\u7684\u5bf9\u624b\u624b\u724c\u300d{seat:[rank...]}\uff08\u660e\u724c/\u4e71\u671d/\u7a81\u88ad/\u5269\u4e00\u5f20\u660e\u724c\uff09\u2014\u2014\n   * \u5fc5\u987b\u5148\u843d\u5ea7\u518d\u4ece\u6c60\u5b50\u91cc\u6263\u6389\u3002\u5426\u5219\u5730\u4e3b\u53ea\u5269\u4e00\u5f20\u5c0f\u738b\u4e5f\u4f1a\u88ab\u62bd\u6210\u968f\u4fbf\u4e00\u5f20\u5c0f\u724c\uff0c\n   * \u7cbe\u7b97\u5c31\u4f1a\u5f97\u51fa\u300c\u8fc7\u724c\u4e5f\u80fd\u8d62\u300d\uff0c\u5b9e\u6218\u91cc\u8fc7\u724c\u7b49\u4e8e\u9001\u5730\u4e3b\u8d70\u5b8c\u3002 */\n  function dealOnce(unseen, counts, selfSeat, selfHand, known) {\n    var pool = [], r, i;\n    for (r in unseen) {\n      for (i = 0; i < unseen[r]; i++) pool.push(+r);\n    }\n    shuffle(pool);\n\n    var hands = [[], [], []], s, k;\n    hands[selfSeat] = selfHand.slice();\n    if (known) {\n      for (s = 0; s < 3; s++) {\n        if (s === selfSeat) continue;\n        var kn = known[s];\n        if (!kn || !kn.length) continue;\n        if (kn.length > (counts[s] || 0)) continue;   // \u660e\u724c\u5f20\u6570\u6bd4\u4f59\u91cf\u8fd8\u591a \u2192 \u8d26\u672c\u4e0d\u53ef\u4fe1\uff0c\u6574\u6bb5\u4e22\u6389\n        for (k = 0; k < kn.length; k++) {\n          var idx = pool.indexOf(kn[k]);\n          if (idx < 0) continue;              // \u8bb0\u724c\u5bf9\u4e0d\u4e0a\u5c31\u8df3\u8fc7\uff0c\u7edd\u4e0d\u786c\u585e\n          pool.splice(idx, 1);\n          hands[s].push(kn[k]);\n        }\n      }\n    }\n    var cur = 0;\n    for (s = 0; s < 3; s++) {\n      if (s === selfSeat) continue;\n      var want = (counts[s] || 0) - hands[s].length;\n      for (k = 0; k < want && cur < pool.length; k++) hands[s].push(pool[cur++]);\n    }\n    return hands;\n  }\n\n  /* \u7c97\u7b5b\uff1a\u53ea\u7b97\u300c\u8fd9\u624b\u80fd\u628a\u624b\u6570\u538b\u591a\u5c11\u300d\uff0c\u6bd4\u5b8c\u6574\u7684 PIMC \u4fbf\u5b9c\u4e24\u4e2a\u6570\u91cf\u7ea7 */\n  function quickScore(hand, ranks) {\n    var after = minus(hand, ranks);\n    if (!after.length) return 1e6;\n    var hc = E.splitHand(hand).length, ha = E.splitHand(after).length;\n    var info = E.classify(ranks);\n    return (hc - ha) * 100 + ranks.length * 4 - (info ? info.main : 0) * 2;\n  }\n\n  /* ---------------- \u7ed9\u5019\u9009\u6253\u5206 ---------------- */\n\n  /* state\uff1apolicy \u7684\u5165\u53c2\uff08hand/lastPlay/lastSeat/counts/candidates/canPass/mem\uff09\n   * \u8fd4\u56de { ok, best, ranking:[{index, win, nodes}], nodes, aborted, ms }\n   *   win = \u6211\u6240\u5728\u9635\u8425\u7684\u671f\u671b\u6536\u76ca\uff08-1..1\uff09\uff0c\u6362\u7b97\u6210 0..100 \u7684\u767e\u5206\u6bd4\u66f4\u597d\u8bfb\n   */\n  function rankCandidates(state, opts) {\n    var t0 = Date.now();\n    var o = {}, k;\n    for (k in DEFAULTS) o[k] = DEFAULTS[k];\n    if (opts) for (k in opts) o[k] = opts[k];\n\n    var mem = state.mem;\n    if (!mem || !mem.unseen || !mem.exact) return { ok: false, reason: 'no-exact-mem' };\n\n    var selfSeat = state.selfSeat;\n    var landlord = state.landlordSeat;\n    if (landlord == null) return { ok: false, reason: 'no-landlord' };\n\n    var sign = (selfSeat === landlord) ? 1 : -1;   // \u5730\u4e3b\u89c6\u89d2 -> \u6211\u65b9\u89c6\u89d2\n    var deadline = t0 + o.budgetMs;\n\n    /* \u5019\u9009\uff1a\u8fc7\u724c + \u6bcf\u4e2a\u51fa\u724c\u9009\u9879 */\n    var cands = (state.candidates || []).filter(function (c) { return c && c.ranks && c.ranks.length; });\n    if (cands.length > o.candLimit) cands = cands.slice(0, o.candLimit);\n\n    var free = !(state.lastPlay && state.lastPlay.length);\n    var optsList = [], passOpt = null, i;\n    for (i = 0; i < cands.length; i++) {\n      optsList.push({ index: i, pass: false, ranks: cands[i].ranks, q: quickScore(state.hand, cands[i].ranks) });\n    }\n    if (!free && state.canPass) {\n      passOpt = { index: -1, pass: true, ranks: [], q: 0 };\n      optsList.push(passOpt);\n    }\n    if (!optsList.length) return { ok: false, reason: 'no-candidates' };\n\n    /* \u7c97\u7b5b\uff1a\u641c\u7d22\u6210\u672c = \u5019\u9009\u6570 \u00d7 \u6837\u672c\u6570\uff0c\u5019\u9009\u4e0d\u7b5b\u4f1a\u5728 12 \u5f20\u6b8b\u5c40\u91cc\u8dd1\u6ee1\u9884\u7b97\u3002\n     * \u8fc7\u724c\u5fc5\u987b\u4fdd\u7559 \u2014\u2014 \u201c\u6545\u610f\u4e0d\u538b\u201d\u7ecf\u5e38\u624d\u662f\u6700\u4f18\uff0c\u7c97\u7b5b\u7684\u542f\u53d1\u5f0f\u770b\u4e0d\u51fa\u6765\u3002 */\n    /* \u89c4\u6a21\u5206\u6863\uff1a\u5f20\u6570\u8d8a\u591a\uff0c\u5019\u9009\u4e5f\u8981\u4e00\u8d77\u780d \u2014\u2014 \u603b\u6210\u672c \u2248 \u5019\u9009\u6570 \u00d7 \u6837\u672c\u6570 \u00d7 \u5355\u68f5\u6811 */\n    var totalLeft0 = (state.counts[0] || 0) + (state.counts[1] || 0) + (state.counts[2] || 0);\n    var prefilter = o.prefilter;\n    if (o.autoSamples !== false) {\n      if (totalLeft0 <= 9) prefilter = 8;\n      else if (totalLeft0 <= 13) prefilter = 6;\n      else if (totalLeft0 <= 18) prefilter = 5;\n      else prefilter = 4;\n    }\n\n    var dropped = 0;\n    if (optsList.length > prefilter) {\n      var room = prefilter - (passOpt ? 1 : 0);\n      var keep = optsList.filter(function (x) { return !x.pass; })\n        .sort(function (a, b) { return b.q - a.q; })\n        .slice(0, room);\n      if (passOpt) keep.push(passOpt);\n      dropped = optsList.length - keep.length;\n      optsList = keep;\n    }\n\n    /* \u6837\u672c\u6570 / \u6df1\u5ea6 / \u5206\u652f\u6309\u5c40\u9762\u89c4\u6a21\u81ea\u9002\u5e94\uff1a\u5f20\u6570\u8d8a\u5c11\u8d8a\u6562\u591a\u62bd\u3002\n     * \u5b9e\u6d4b\uff1a9 \u5f20 4 \u5019\u9009 \u00d7 20 \u6837\u672c \u2248 20ms\uff1b12 \u5f20\u6bcf\u6b21 solve \u7684\u8282\u70b9\u6570\u7ffb\u4e94\u500d\uff0c\n     * \u53ea\u80fd\u62bd 6 \u5c40\uff08\u224840ms\uff09\u3002\u5b81\u53ef\u5c11\u62bd\u51e0\u6b21\u4e5f\u4e0d\u8981\u649e\u9884\u7b97\u2014\u2014\u649e\u4e86\u6574\u624b\u5c31\u5f97\u653e\u5f03\uff0c\n     * \u9000\u56de\u7ebf\u6027\u8bc4\u5206\uff0c\u7b49\u4e8e\u767d\u7b97\u4e00\u904d\u3002\n     *\n     * 19 \u5f20\u4ee5\u4e0a\u8fd9\u4e00\u6863**\u5355\u8f6e\u672c\u6765\u5c31\u8d35**\uff1a4 \u5019\u9009 \u00d7 \u5206\u652f 8 \u00d7 \u6df1\u5ea6 10 \u4e00\u8f6e 300ms+\uff0c\n     * \u4e00\u8f6e\u8dd1\u4e0d\u5b8c = \u4e00\u6b21\u7ed3\u8bba\u90fd\u62ff\u4e0d\u5230\uff08doneRounds<2 \u76f4\u63a5\u4f5c\u5e9f\uff09\uff0c\u767d\u70e7\u6574\u4efd\u9884\u7b97\u3002\n     * \u6240\u4ee5\u5bbd\u5c40\u9762\u6362\u7684\u662f\u300c\u80fd\u51fa\u7ed3\u8bba\u300d\u800c\u4e0d\u662f\u300c\u641c\u5f97\u66f4\u6df1\u300d\u3002\n     *\n     * \u8fd9\u4e00\u6863\u8c03\u8fc7\u4e24\u8f6e\uff0c\u6570\u636e\u90fd\u5728\uff08\u6bcf\u683c 60 \u5c40\u9762\uff0cbench_newgates.js\uff09\uff1a\n     *   3 \u6837\u672c / depth9 / branch6 / nodes20k \u2192 p90 221ms\u3001max 490ms\u3001\u649e\u9884\u7b97 5%\u3001\u51fa\u7ed3\u8bba 95%\n     *   2 \u6837\u672c / depth8 / branch5 / nodes15k \u2192 p90  82ms\u3001max 288ms\u3001\u649e\u9884\u7b97 0\u3001\u51fa\u7ed3\u8bba 100%\n     * 2 \u6837\u672c\u662f\u300c\u81f3\u5c11\u4e24\u8f6e\u300d\u7684\u4e0b\u9650\uff0c\u65b9\u5dee\u5927\u4f46\u80dc\u8fc7\u6574\u624b\u4f5c\u5e9f\u3002A/B \u4e0a\u964d\u6837\u672c\u6ca1\u6709\u4ee3\u4ef7\n     * \uff08seed1+4\uff1a\u5730\u4e3b 84.25% \u5bf9\u57fa\u7ebf 84.79%\uff0cz=-0.38\uff09\uff0c\u8017\u65f6\u53cd\u800c\u4ece 276.7ms \u964d\u5230 163.7ms\u3002\n     *\n     * \u6ce8\u610f\u95e8\u69db\u9000\u56de 22 \u4e4b\u540e\uff0c<=24 \u8fd9\u4e00\u6863\u5b9e\u9645\u53ea\u670d\u52a1 19-22 \u5f20\uff1b\u518d\u5bbd\u7684\u6863\u4f4d\u7559\u7740\u7ed9\n     * \u4ee5\u540e\u653e\u5bbd\u95e8\u69db\u65f6\u7528\uff08\u73b0\u5728\u88ab shouldSearch \u6321\u5728\u5916\u9762\uff0c\u4e0d\u4f1a\u8d70\u5230\uff09\u3002 */\n    var nSamples = o.samples, depth = o.maxDepth, branch = o.branch;\n    var maxNodes = o.maxNodes;\n    var totalLeft = totalLeft0;\n    if (o.autoSamples !== false) {          // \u626b\u63cf\u811a\u672c\u7528 autoSamples:false \u5173\u6389\u81ea\u9002\u5e94\n      if (totalLeft <= 9) { nSamples = Math.max(o.samples, 12); depth = 20; }\n      else if (totalLeft <= 13) { nSamples = Math.max(o.samples, 6); depth = 14; }\n      else if (totalLeft <= 18) { nSamples = Math.max(o.samples, 4); depth = 12; }\n      else if (totalLeft <= 24) { nSamples = Math.min(o.samples, 2); depth = 8; branch = 5; maxNodes = 15000; }\n      else { nSamples = Math.min(o.samples, 3); depth = 8; branch = 5; maxNodes = 15000; }\n    }\n\n    /* \u540c\u4e00\u6279\u62bd\u6837\u590d\u7528\u4e8e\u6240\u6709\u5019\u9009\uff0c\u5426\u5219\u6bd4\u7684\u662f\u566a\u58f0 */\n    var deals = [];\n    for (var d = 0; d < nSamples; d++) {\n      deals.push(dealOnce(mem.unseen, state.counts, selfSeat, state.hand, state.known));\n    }\n\n    /* \u4e3b\u5faa\u73af\u6309\u300c\u8f6e\u300d\u63a8\u8fdb\uff0c\u4e00\u8f6e = \u540c\u4e00\u526f\u62bd\u6837\u4e0b\u628a\u6240\u6709\u5019\u9009\u5404\u89e3\u4e00\u6b21\u3002\n     *\n     * \u65e7\u5199\u6cd5\u628a deadline \u5f53\u5168\u5c40\u95f8\uff1a\u7b2c\u4e00\u4e2a\u5019\u9009\u82e5\u628a 350ms \u5403\u5149\uff0c\u540e\u9762\u5168 abort\uff0c\n     * \u6574\u624b\u4f5c\u5e9f\u9000\u56de\u7ebf\u6027 \u2014\u2014 \u7b49\u4e8e\u767d\u70e7 350ms \u8fd8\u6162\u8fc7\u4e0d\u641c\u3002\u5b9e\u6d4b 22 \u5f20\u4e0d\u5747\u5300\u5c40\u9762\n     * \u6709 40% \u649e\u8fd9\u4e2a\u5751\u3002\n     * \u73b0\u5728\u6539\u6210\u300c\u6309\u8f6e\u4f30\u65f6\u300d\uff1a\u4e00\u8f6e\u8dd1\u5b8c\u77e5\u9053\u8fd9\u8f6e\u591a\u8d35\uff0c\u4e0b\u4e00\u8f6e\u8dd1\u4e0d\u5b8c\u5c31\u6536\u624b\u3002\n     * \u4efb\u4f55\u65f6\u523b\u624b\u91cc\u90fd\u662f\u4e00\u4efd**\u8f6e\u6570\u4e00\u81f4**\u7684\u6837\u672c\u96c6\uff0c\u5c11\u62bd\u51e0\u8f6e\u53ea\u662f\u7cbe\u5ea6\u4f4e\u4e00\u70b9\uff0c\n     * \u4e0d\u4f1a\u51fa\u73b0\u300c\u5019\u9009 A \u62bd\u4e86 4 \u6b21\u3001\u5019\u9009 B \u62bd\u4e86 2 \u6b21\u300d\u8fd9\u79cd\u4e0d\u53ef\u6bd4\u7684\u6392\u5e8f\u3002\n     * \u786c\u8981\u6c42\u662f\u81f3\u5c11 2 \u8f6e\uff081 \u8f6e\u65b9\u5dee\u592a\u5927\uff0c\u9760\u5b83\u6392\u5e8f\u8ddf\u63b7\u9ab0\u5b50\u5dee\u4e0d\u591a\uff09\u3002 */\n    var totalNodes = 0, aborted = false;\n    var sums = [], doneRounds = 0, roundMs = 0;\n    for (var j = 0; j < optsList.length; j++) sums.push(0);\n\n    for (var si = 0; si < deals.length; si++) {\n      // \u5df2\u6709\u81f3\u5c11\u4e00\u8f6e\u7684\u7ed3\u679c\u65f6\uff0c\u5148\u4f30\u4e0b\u4e00\u8f6e\u8dd1\u4e0d\u8dd1\u5f97\u5b8c\n      if (doneRounds > 0 && Date.now() + roundMs > deadline) break;\n\n      var base = deals[si];\n      var roundSums = [], roundOk = true;\n      for (var q0 = 0; q0 < optsList.length; q0++) roundSums.push(0);\n      var tRound = Date.now();\n\n      for (var ci = 0; ci < optsList.length; ci++) {\n        var op = optsList[ci];\n        var hs, turn, lp, ls;\n        if (op.pass) {\n          hs = [base[0].slice(), base[1].slice(), base[2].slice()];\n          turn = (selfSeat + 1) % 3;\n          lp = state.lastPlay;\n          ls = state.lastSeat;\n        } else {\n          var after = minus(base[selfSeat], op.ranks);\n          hs = [base[0].slice(), base[1].slice(), base[2].slice()];\n          hs[selfSeat] = after;\n          // \u76f4\u63a5\u8d70\u5b8c\uff1a\u8fd9\u662f\u300c\u6211\u65b9\u8d62\u300d\uff0c\u8ddf sign \u65e0\u5173\u3002sign \u53ea\u7528\u4e8e\u628a\n          // solve \u8fd4\u56de\u7684\u5730\u4e3b\u89c6\u89d2\u6362\u7b97\u6210\u6211\u65b9\u89c6\u89d2\uff0c\u8fd9\u91cc\u6839\u672c\u6ca1\u7ecf\u8fc7 solve\u3002\n          if (!after.length) { roundSums[ci] += 1; continue; }\n          turn = (selfSeat + 1) % 3;\n          lp = op.ranks;\n          ls = selfSeat;\n        }\n\n        var res = solve({\n          hands: hs, landlord: landlord, turn: turn,\n          lastPlay: lp, lastSeat: ls,\n          maxNodes: maxNodes, maxDepth: depth, branch: branch, deadline: deadline\n        });\n        totalNodes += res.nodes;\n        if (res.aborted) { roundOk = false; aborted = true; break; }\n        roundSums[ci] += sign * res.value;\n      }\n\n      if (!roundOk) break;                  // \u534a\u622a\u8f6e\u4e0d\u8fdb\u8d26\uff0c\u524d\u9762\u51e0\u8f6e\u4ecd\u7136\u6709\u6548\n      for (var q1 = 0; q1 < optsList.length; q1++) sums[q1] += roundSums[q1];\n      doneRounds++;\n      roundMs = Date.now() - tRound;\n    }\n\n    /* \u8fde 2 \u8f6e\u90fd\u8dd1\u4e0d\u5b8c\u624d\u653e\u5f03\u3002\u6b64\u65f6\u7ed9\u4e0d\u51fa\u4efb\u4f55\u4e00\u81f4\u6837\u672c\uff0c\u9000\u56de\u7ebf\u6027\u6bd4\u4e71\u6392\u5f3a\u3002 */\n    if (doneRounds < 2 && nSamples >= 2) {\n      return {\n        ok: false, reason: 'budget', nodes: totalNodes, samples: doneRounds,\n        ms: Date.now() - t0, aborted: aborted\n      };\n    }\n    if (doneRounds < 1) doneRounds = Math.max(1, doneRounds);\n\n    var ranking = [];\n    for (var q = 0; q < optsList.length; q++) {\n      ranking.push({\n        index: optsList[q].index,\n        pass: !!optsList[q].pass,\n        ranks: optsList[q].ranks,\n        value: sums[q] / doneRounds,\n        win: (sums[q] / doneRounds + 1) / 2\n      });\n    }\n    ranking.sort(function (a, b) { return b.value - a.value; });\n\n    return {\n      ok: true, best: ranking[0], ranking: ranking,\n      nodes: totalNodes, samples: doneRounds, sampled: doneRounds, plan: nSamples,\n      dropped: dropped, ms: Date.now() - t0, deadlineHit: Date.now() >= deadline\n    };\n  }\n\n  return {\n    DEFAULTS: DEFAULTS,\n    genAll: genAll, solve: solve, dealOnce: dealOnce, setRandom: setRandom,\n    rankCandidates: rankCandidates, leafValue: leafValue\n  };\n});\n\n},\n\"policy\": function(module,require,process){\n/* \u4e09\u56fd\u6597\u5730\u4e3b L1.5 \u51b3\u7b56\u5c42 \u2014\u2014 \u8bb0\u724c + \u8d70\u6cd5\u8bc4\u5206 + \u9009\u724c\n *\n * \u8bbe\u8ba1\u524d\u63d0\uff08\u91cd\u8981\uff09\uff1a\n *   L1.5 \u4e0d\u81ea\u5df1\u751f\u6210\u8d70\u6cd5\uff0c\u53ea\u5728\u670d\u52a1\u7aef hint \u8fd4\u56de\u7684\u5019\u9009\u96c6\u91cc\u6311\u3002\n *   \u6240\u4ee5\u5408\u6cd5\u6027 100% \u7531\u670d\u52a1\u7aef\u80cc\u4e66\uff0c\u672c\u5c42\u53ea\u8d1f\u8d23\u201c\u9009\u54ea\u4e00\u4e2a\u201d\u3002\n *\n * \u8f93\u5165 state\uff08\u5168\u90e8\u7528 rank \u6570\u5b57\uff0c\u8c03\u7528\u65b9\u8d1f\u8d23\u4ece card_id \u89e3\u6790\uff09\uff1a\n *   selfSeat   \u81ea\u5df1\u7684\u5ea7\u4f4d\u53f7\n *   landlordSeat  \u5730\u4e3b\u5ea7\u4f4d\u53f7\n *   hand       \u81ea\u5df1\u624b\u724c [rank...]\n *   lastPlay   \u4e0a\u4e00\u624b\u724c [rank...]\uff0c\u81ea\u7531\u51fa\u724c\u65f6\u4e3a\u7a7a\u6570\u7ec4\n *   lastSeat   \u4e0a\u4e00\u624b\u662f\u8c01\u51fa\u7684\n *   counts     {seat: \u5269\u4f59\u5f20\u6570} \u4e09\u5bb6\n *   played     \u5df2\u7ecf\u51fa\u73b0\u8fc7\u7684\u724c [rank...]\uff08\u8bb0\u724c\u7528\uff0c\u53ef\u9009\uff09\n *   bottom     \u660e\u5e95\u724c [rank...]\uff08\u53ef\u9009\uff09\n *   candidates [{ids:[cardId...], ranks:[rank...]}]  \u6765\u81ea hint reqs\n *   canPass    \u662f\u5426\u5141\u8bb8\u8fc7\u724c\n *   mem        \u8bb0\u724c\u5668\u5feb\u7167\uff08memory.snapshot\uff09\uff0c\u53ef\u9009\uff1b\u6709\u5219\u542f\u7528\u7edd\u5f20/\u65e0\u4eba\u80fd\u538b\u5224\u65ad\n *\n * \u4e24\u5957\u8bc4\u5206\uff08\u6b8b\u5c40\u5207\u6362\uff09\uff1a\n *   \u4e2d\u5c40 \u2014\u2014 \u4e0b\u9762\u7684\u7ebf\u6027\u52a0\u6743\u6c42\u548c\uff0c\u516b\u6761\u89c4\u5219\u5404\u81ea\u52a0\u5206\uff0c\u6bd4\u603b\u5206\u3002\n *   \u6b8b\u5c40 \u2014\u2014 \u4e09\u5bb6\u603b\u5f20\u6570 \u2264 12 \u4e14\u8bb0\u724c\u7cbe\u786e\u65f6\uff0c\u6539\u8d70 search.js \u7684 PIMC\uff1a\n *            \u5bf9\u6bcf\u4e2a\u5019\u9009\u62bd\u6837\u5bf9\u624b\u624b\u724c\u518d \u03b1-\u03b2 \u6c42\u89e3\uff0c\u7528\u300c\u6211\u65b9\u80dc\u7387\u300d\u6392\u5e8f\u3002\n *            \u8fd9\u4e00\u5c42\u6bd4\u7ebf\u6027\u8bc4\u5206\u51c6\u5f97\u591a\uff0c\u4f46\u6210\u672c\u9ad8\uff08\u51e0\u5341\u6beb\u79d2\uff09\uff0c\u53ea\u5728\u80fd\u7b97\u6e05\u7684\u5c40\u9762\u5f00\u3002\n *   \u5207\u6362\u6761\u4ef6\u5199\u6b7b\u5728 shouldSearch \u91cc\uff0c\u4e0d\u9760\u5f00\u5173\u2014\u2014\u4e24\u5957\u8bc4\u5206\u7684\u5206\u6570\u91cf\u7eb2\u5b8c\u5168\u4e0d\u540c\uff0c\n *   \u6df7\u7528\u4f1a\u4e92\u76f8\u6df9\u6ca1\u3002\n */\n(function (root, factory) {\n  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'), require('./search'));\n  else root.XCPokerPolicy = factory(root.XCPokerEngine, root.XCPokerSearch);\n})(typeof self !== 'undefined' ? self : this, function (E, S) {\n  'use strict';\n\n  var TYPE = E.TYPE;\n\n  /* ---------------- NN \u63a5\u7ba1\uff080.3.99 MVP\uff09 ----------------\n   *\n   * \u53ea\u5728 node \u4e0b\u53ef\u9009\u52a0\u8f7d\uff1a\u6d4f\u89c8\u5668\u91cc `require` / `process` \u90fd\u4e0d\u5b58\u5728\uff0c\n   * \u8fd9\u4e00\u6574\u5757\u76f4\u63a5\u8df3\u8fc7\uff0c\u6cb9\u7334\u811a\u672c\u884c\u4e3a\u9010\u4f4d\u4e0d\u53d8\u3002\n   *\n   * \u5f00\u5173\uff08\u73af\u5883\u53d8\u91cf\uff09\uff1a\n   *   NN=1              \u52a0\u8f7d\u7f51\u7edc\u5e76\u63a5\u7ba1\u51b3\u7b56\n   *   NN_TRAIN=1        \u8bad\u7ec3\u6a21\u5f0f\uff08\u03b5 \u63a2\u7d22 + \u6536\u6837\u672c\uff09\uff0c\u9690\u542b NN=1\n   *   NN_WEIGHT=path    \u8bfb\u6743\u91cd\uff08\u7f3a\u7701\u7528\u56fa\u5b9a\u79cd\u5b50\u968f\u673a\u521d\u59cb\u5316\uff09\n   *   NN_SEED=n         \u521d\u59cb\u79cd\u5b50\n   *\n   * \u4e3a\u4ec0\u4e48\u8981\u4e00\u4e2a\u300c\u63a5\u7ba1\u300d\u800c\u4e0d\u662f\u4e00\u4e2a\u65b0 policy \u6587\u4ef6\uff1asim.js / \u7ebf\u4e0a autoplay \u90fd\u53ea\u8ba4\n   * policy.decide \u8fd9\u4e00\u4e2a\u5165\u53e3\u3002\u6ce8\u5165\u5728\u8fd9\u91cc\uff0c\u6240\u6709\u53e3\u5f84\uff08mirror / greedy / \u6280\u80fd\u5c42 /\n   * \u7edf\u8ba1\uff09\u4e00\u884c\u90fd\u4e0d\u7528\u6539\uff0cA/B \u7684\u4e24\u4fa7\u624d\u53ef\u6bd4\u3002 */\n  var NN = null;\n  try {\n    if (typeof require === 'function' && typeof module === 'object' && typeof process !== 'undefined') {\n      if (process.env.NN === '1' || process.env.NN_TRAIN === '1') {\n        NN = require('./nn');\n        NN.initWeights(parseInt(process.env.NN_SEED || '7', 10));\n        if (process.env.NN_WEIGHT) NN.load(process.env.NN_WEIGHT);\n        NN.model.on = true;\n        NN.model.train = process.env.NN_TRAIN === '1';\n        NN.model.distill = process.env.NN_DISTILL === '1';\n        /* \u8bad\u7ec3\u5f3a\u5ea6\u4e09\u9879\u90fd\u80fd\u4ece\u73af\u5883\u53d8\u91cf\u538b\uff1av2 \u7528\u9ed8\u8ba4\u503c\uff08\u6bcf 4 \u5c40 2 batch\uff09\n         * \u8dd1 20 \u4e07\u5c40\u53ea\u6709 10 \u4e07\u6b21\u66f4\u65b0\uff0c482 \u4e07\u6837\u672c\u53ea\u8fc7 5.3 \u904d\uff0c\u660e\u663e\u6b20\u8bad\u3002 */\n        if (process.env.NN_TRAIN_EVERY) NN.model.trainEvery = Math.max(1, parseInt(process.env.NN_TRAIN_EVERY, 10) || 4);\n        if (process.env.NN_BATCHES) NN.model.batchesPerStep = Math.max(1, parseInt(process.env.NN_BATCHES, 10) || 2);\n        if (process.env.NN_LR) NN.model.lr = parseFloat(process.env.NN_LR) || NN.model.lr;\n        if (process.env.NN_BATCH) NN.model.batch = Math.max(8, parseInt(process.env.NN_BATCH, 10) || 256);\n        if (process.env.NN_SEAT != null && process.env.NN_SEAT !== '') NN.setSeat(process.env.NN_SEAT);\n      }\n    }\n  } catch (e) { NN = null; }\n\n  var W = {\n    perHand: 120,      // \u6bcf\u538b\u6389\u4e00\u624b\uff08\u4e0e\u8fc7\u724c 0 \u5206\u57fa\u51c6\u76f8\u6bd4\uff09\n    playMore: 4,       // \u4e00\u6b21\u591a\u51fa\u51e0\u5f20\u7684\u5c0f\u5956\u52b1\n    /* \u4e34\u65f6\u724c\uff08\u82e6\u8089\u5f0f\u300c\u6478 2 \u5f20\uff0c\u672c\u624b\u6ca1\u51fa\u5c31\u5f03\u300d\uff09\u6253\u51fa\u53bb\u4e00\u5f20\u7684\u4ef7\u503c\u3002\n     * \u4e0d\u6253\u4e5f\u662f\u5f03\u6389\uff0c\u6240\u4ee5\u662f\u767d\u8d5a\uff1b\u4f46\u4e0d\u80fd\u7ed9\u592a\u5927 \u2014\u2014 \u4e3a\u4e86\u7528\u6389\u5b83\u53bb\u62c6\u771f\u724c\u578b\u4ecd\u7136\u4e0d\u5212\u7b97\uff0c\n     * \u90a3\u4efd\u635f\u5931\u7531 perHand / worseHand \u7167\u5e38\u8ba1\u3002 */\n    tempPlay: 40,\n    finish: 100000,    // \u51fa\u5b8c\uff08\u8fd9\u624b\u6253\u5b8c\u624b\u91cc\u4e00\u5f20\u4e0d\u5269\uff09\n    /* \u4e0b\u4e00\u624b\u5c31\u51fa\u5b8c\uff080.3.93\uff09\u3002\n     *\n     * \u65e7\u7248\u53ea\u6709 finish \u8ba4\u300c\u8fd9\u4e00\u624b\u51fa\u5b8c\u300d\uff0c\u6253\u5b8c\u8fd8\u5269\u4e00\u624b\u7684\u4e00\u5f8b\u6309\u666e\u901a\u51fa\u724c\u7b97 \u2014\u2014\n     * \u4e8e\u662f\u300c\u70b8\u5f39 + \u4e00\u7ec4\u724c\u300d\u8ddf\u724c\u65f6\uff0c\u70b8\u5f39\u88ab bombUse(-450) \u7f5a\u6210 \u2212354 \u5206\uff0c\u76f4\u63a5 pass\u3002\n     * \u5b9e\u6d4b\uff08hand=2222+33\uff0c\u5730\u4e3b\u51fa\u5355 9\u3001\u5269 3 \u5f20\uff09\uff1a\u51fa\u70b8 \u2212354 \u2192 pass\uff0c\u7136\u540e\u5730\u4e3b\u4e8c\u8fde\u5e26\u5b8c\u3002\n     * \u7528\u6237\u53cd\u9988\u300c\u624b\u91cc\u5269\u70b8\u5f39\u548c\u4e00\u7ec4\u724c\uff0c\u660e\u663e\u80fd\u51fa\u5b8c\u7684\u6b8b\u5c40\u4e5f\u662f pass\u300d\u5c31\u662f\u8fd9\u4e00\u6761\u3002\n     *\n     * \u70b8\u5f39\u7248\u7ed9\u5230\u63a5\u8fd1 finish\uff1a\u51fa\u70b8\u4e4b\u540e\u5bf9\u624b\u538b\u4e0d\u4f4f\uff08\u9664\u975e\u66f4\u5927\u7684\u70b8\u5f39/\u738b\u70b8\uff09\uff0c\n     * \u724c\u6743\u5fc5\u7136\u8fd8\u5728\u6211\u624b\u4e0a\uff0c\u4e0b\u4e00\u624b\u51fa\u5b8c\u5373\u8d62 \u2014\u2014 \u8fd9\u4e0d\u662f\u300c\u6709\u8fdb\u5c55\u300d\uff0c\u662f\u300c\u5df2\u7ecf\u8d62\u4e86\u300d\u3002\n     * \u975e\u70b8\u5f39\u7248\u53ea\u7ed9 600\uff1a\u4e0b\u4e00\u624b\u8fd8\u5f97\u91cd\u65b0\u62a2\u724c\u6743\uff0c\u4e0d\u80fd\u5f53\u80dc\u52bf\u3002 */\n    finishNext: 90000,          // \u70b8\u5b8c\u5269\u4e00\u624b\uff08\u724c\u6743\u5fc5\u7136\u8fd8\u5728\uff09\n    finishNextSoft: 600,        // \u51fa\u666e\u901a\u724c\u540e\u5269\u4e00\u624b\uff08\u8fd8\u8981\u518d\u62a2\u4e00\u6b21\u724c\u6743\uff09\n    highKeep: 30,      // \u5927\u724c\u4fdd\u7559\u7684\u589e\u91cf\u4ef7\u503c\uff08\u738b3 2\u00d72 A\u00d71\uff09\n    bombDanger: 300,   // \u5371\u9669\u5c40\u9762\uff08\u5bf9\u624b<=2\u5f20\uff09\u7528\u70b8\n    bombUse: -450,     // \u975e\u5371\u9669\u7528\u70b8\n    breakBomb: -500,   // \u62c6\u70b8\u5f39\n    takeLead: 230,     // \u8ddf\u5bf9\u624b\u724c\u3001\u62a2\u56de\u51fa\u724c\u6743\n    blockOne: 380,     // \u62e6\u4f4f\u4ec5\u5269 1 \u5f20\u7684\u5bf9\u624b\n    feedTeam: -900,    // \u538b\u961f\u53cb\uff08\u300c\u8ba9\u300d\u7684\u4ee3\u4ef7\uff09\n    /* 0.3.99\uff1a**\u5730\u4e3b\u5728\u6211\u4e0b\u5bb6**\u65f6\u5355\u72ec\u4e00\u5957\u4ef7 \u2014\u2014 \u8fd9\u4e2a\u5ea7\u6b21\u4e0b\u6211\u8fc7\u724c\uff0c\n     * \u961f\u53cb\u521a\u51fa\u7684\u724c\u539f\u6837\u644a\u5230\u5730\u4e3b\u9762\u524d\uff0c\u4ed6\u80fd\u4fbf\u5b9c\u987a\u724c\u3002\n     * null = \u8ddf\u968f feedTeam\uff08\u884c\u4e3a\u4e0d\u53d8\uff09\uff1b\u8bbe\u6210\u66f4\u5927\u7684\u6570\u5c31\u662f\u300c\u4e0b\u5bb6\u662f\u5730\u4e3b\u65f6\u66f4\u6562\u63a5\u300d\u3002\n     * \u4e3a\u4ec0\u4e48\u4e0d\u80fd\u76f4\u63a5\u653e\u677e feedTeam\uff1a\u5b9e\u6d4b\u4e24\u4e2a\u53e3\u5f84\u4e25\u683c\u53cd\u5411 \u2014\u2014\n     * \u5bf9\u8d2a\u5fc3\u961f\u53cb\uff0cfeedTeam=0 \u8ba9\u519c\u6c11 +4.7pp\uff1b\u5bf9 policy \u961f\u53cb\uff0c\u540c\u6837\u6539\u6210 0 \u6389 3.8pp\u3002\n     * \u8bf4\u660e\u300c\u8be5\u4e0d\u8be5\u538b\u961f\u53cb\u300d\u53d6\u51b3\u4e8e\u961f\u53cb\u5f3a\u5ea6\uff0c\u4e00\u4e2a\u5e38\u6570\u65e0\u89e3\uff1b\n     * \u4f46\u300c\u4e0b\u5bb6\u662f\u5730\u4e3b\u300d\u662f\u5ea7\u6b21\u4e8b\u5b9e\uff0c\u8ddf\u961f\u53cb\u5f3a\u5f31\u65e0\u5173\uff0c\u53ef\u4ee5\u5355\u72ec\u5b9a\u4ef7\u3002 */\n    feedTeamNext: null,\n    /* 0.3.91\uff1a\u8ba9 / \u63a5\u7ba1\u4ece\u5e38\u91cf\u6539\u6210\u72b6\u6001\u51fd\u6570\uff08\u89c1 teamDefer\uff09\u3002\n     * feedTake \u662f\u300c\u6211\u624b\u66f4\u77ed\u3001\u8be5\u6211\u6765\u8dd1\u300d\u65f6\u7684\u6b63\u6536\u76ca \u2014\u2014 \u4e0d\u662f\u538b\u961f\u53cb\u7684\u5956\u52b1\uff0c\n     * \u800c\u662f\u62b5\u6d88 feedTeam \u7684\u540c\u4e00\u7b14\u94b1\uff1a\u63a5\u7ba1\u53ea\u662f\u4ece \u2212900 \u56de\u5230 0 \u9644\u8fd1\u8fd8\u592a\u4fdd\u5b88\uff0c\n     * \u56e0\u4e3a\u300c\u6211\u628a\u724c\u6743\u4ece\u4e0d\u4f1a\u5582\u724c\u7684\u961f\u53cb\u624b\u91cc\u62ff\u56de\u6765\u300d\u672c\u8eab\u5c31\u503c\u4e00\u70b9\u5206\u3002\n     * \u6d88\u878d\uff1aPOKER_W='{\"feedTake\":0}' \u9000\u56de\u300c\u53ea\u53d6\u6d88\u60e9\u7f5a\u300d\u3002 */\n    feedTake: 120,\n    /* \u552f\u4e00\u8be5\u538b\u961f\u53cb\u7684\u573a\u666f\uff1a\u5730\u4e3b\u5c31\u5750\u5728\u6211\u4e0b\u5bb6\uff0c\u4e14\u4ed6\u4e00\u624b\u5c31\u80fd\u8d70\u5b8c\u3002\n     * \u8fd9\u65f6\u8fc7\u724c\u7b49\u4e8e\u628a\u961f\u53cb\u7684\u724c\u76f4\u63a5\u644a\u5230\u5730\u4e3b\u9762\u524d\uff08\u987a\u5e8f\uff1a\u4e0a\u5bb6\u961f\u53cb \u2192 \u6211 \u2192 \u5730\u4e3b\uff09\uff0c\n     * \u5fc5\u987b\u81ea\u5df1\u63a5\u8fc7\u6765\u3002score \u8981\u538b\u8fc7 feedTeam(-900) \u548c\u62c6\u70b8\u5f39(-500) \u7684\u4f59\u91cf\u3002 */\n    giftBlock: 2400,   // \u5361\u4f4f\u4e0b\u5bb6\u5730\u4e3b\u7684\u6b63\u6536\u76ca\n    giftDump: -1400,   // \u660e\u77e5\u4e0b\u5bb6\u5730\u4e3b\u80fd\u4e00\u624b\u8d70\u5b8c\uff0c\u8fd8\u628a\u724c\u8ba9\u8fc7\u53bb\n    giftGate: 0.2,     // \u89e6\u53d1\u95e8\u69db\uff1a\u5730\u4e3b\u4e00\u624b\u8d70\u5b8c\u7684\u6982\u7387\n    /* 0.3.94\uff1a\u5730\u4e3b\u62a5\u5355\uff08lc===1\uff09\u65f6\uff0c\u300c\u6211\u8fd9\u624b\u6bd4\u961f\u53cb\u90a3\u624b\u5b89\u5168\u591a\u5c11\u300d\u7684\u89e6\u53d1\u95e8\u69db\u3002\n     * 0.2 \u2248 \u672a\u89c1\u6c60\u91cc\u4e24\u4e2a\u70b9\u6570\u6863\u7684\u5dee\u8ddd\uff084/34 \u2248 0.12/\u6863\uff09\u2014\u2014 \u53ea\u538b\u9ad8\u4e00\u6863\u4e0d\u7b97\u201c\u66f4\u5b89\u5168\u201d\uff0c\n     * \u538b\u5230 A/2/\u738b \u8fd9\u4e00\u6863\u624d\u7b97\u3002\u4f4e\u4e8e\u5b83\u5c31\u522b\u4e3a\u4e86\u201c\u7a0d\u5fae\u5b89\u5168\u70b9\u201d\u53bb\u6d88\u8017\u81ea\u5df1\u7684\u5927\u724c\u3002 */\n    giftCut: 0.2,\n    oppOne: -380,      // \u81ea\u7531\u51fa\u724c\u65f6\u7ed9\u62a5\u5355\u5bf9\u624b\u9001\u5355\u5f20\n    oppMulti: 140,     // \u5bf9\u624b\u5269 2 \u5f20\u5185\u65f6\u51fa\u591a\u5f20\u66f4\u5b89\u5168\n    lowFirst: 2,       // \u4e3b\u70b9\u6570\u6bcf\u70b9\u6263\u5206\uff08\u8d8a\u5c0f\u8d8a\u4f18\u5148\u51fa\uff09\n    worseHand: -90,    // \u6bcf\u62c6\u6563\u4e00\u624b\n    // \u8bb0\u724c 2.0\uff1a\u540c\u724c\u578b\u91cc\u5927\u4e8e main \u7684\u70b9\u6570\u5bf9\u624b\u5df2\u51d1\u4e0d\u51fa\u80fd\u538b\u7684\u7ec4\u5408\uff0c\u724c\u6743\u57fa\u672c\u7a33\u4f4f\u3002\n    // 60 \u662f\u5b9e\u6d4b\u751c\u70b9\uff1a\u4f4e\u4e8e\u201c\u7701\u4e00\u5f20\u5927\u724c\u201d\u7684\u8fb9\u9645\u4ef7\u503c(highKeep 30/\u5f20)\uff0c\u53ea\u5fae\u8c03\u4e0d\u8bf1\u5bfc\u4e71\u51fa\u5927\u724c\uff1b\n    // \u8c03\u5230 150 \u5730\u4e3b\u76f4\u63a5\u6389 8 \u4e2a\u70b9\uff0c45 \u4ee5\u4e0b\u5219\u88ab\u5176\u4ed6\u9879\u6df9\u6ca1\uff0c\u7b49\u4e8e\u6ca1\u5f00\u3002\n    unbeatable: 60,\n    passBase: 0        // \u8fc7\u724c\u57fa\u51c6\u5206\n  };\n\n  /* \u5168\u724c\u6c60\uff1a3..15 \u5404 4 \u5f20\uff0c16/17 \u5404 1 \u5f20 */\n  function fullDeck() {\n    var d = [];\n    for (var r = 3; r <= 15; r++) for (var i = 0; i < 4; i++) d.push(r);\n    d.push(16); d.push(17);\n    return d;\n  }\n\n  /* \u672a\u89c1\u724c = \u5168\u724c\u6c60 - \u81ea\u5df1\u624b\u724c - \u5df2\u51fa - \u660e\u5e95\u724c\n   * \u6ce8\u610f\uff1a\u8fd9\u91cc\u662f 1.0 \u7684\u7b80\u5316\u7248\uff08\u53ea\u770b\u8c03\u7528\u65b9\u4f20\u5165\u7684 played\uff0c\u901a\u5e38\u662f\u684c\u9762\u5f53\u524d\u8fd9\u4e00\u624b\uff09\uff0c\n   * \u5df2\u88ab memory.js \u7684 unseen \u53d6\u4ee3\uff0c\u4fdd\u7559\u4ec5\u4f9b\u65e7\u7528\u4f8b\u4e0e\u79bb\u7ebf\u811a\u672c\u8c03\u7528\u3002\n   * \u8bed\u4e49\u4e5f\u4e0d\u540c\uff1a\u8fd9\u91cc\u628a\u5e95\u724c\u5f53\u201c\u5df2\u77e5\u201d\u6263\u6389\uff0c\u800c\u5e95\u724c\u5176\u5b9e\u5728\u5730\u4e3b\u624b\u91cc\uff0c\u662f\u80fd\u538b\u6211\u7684\u724c\u3002 */\n  function unseen(state) {\n    var pool = fullDeck();\n    var sub = function (arr) {\n      if (!arr) return;\n      for (var i = 0; i < arr.length; i++) {\n        var idx = pool.indexOf(arr[i]);\n        if (idx >= 0) pool.splice(idx, 1);\n      }\n    };\n    sub(state.hand);\n    sub(state.played);\n    if (state.bottom && state.bottom.length) sub(state.bottom.slice(0, 3));\n    return pool;\n  }\n\n  function handMinus(hand, cards) {\n    var pool = hand.slice();\n    for (var i = 0; i < cards.length; i++) {\n      var idx = pool.indexOf(cards[i]);\n      if (idx >= 0) pool.splice(idx, 1);\n    }\n    return pool;\n  }\n\n  function highValue(ranks) {\n    var v = 0;\n    for (var i = 0; i < ranks.length; i++) {\n      var r = ranks[i];\n      if (r === 17 || r === 16) v += 3;\n      else if (r === 15) v += 2;\n      else if (r === 14) v += 1;\n    }\n    return v;\n  }\n\n  /* \u51fa\u724c\u662f\u5426\u62c6\u4e86\u81ea\u5df1\u7684\u70b8\u5f39/\u738b\u70b8\uff08\u56db\u5f20\u53ea\u51fa 1~3 \u5f20\uff0c\u6216\u5355\u51fa\u738b\uff09 */\n  function breaksBomb(hand, cards) {\n    var hc = E.countMap(hand), cc = E.countMap(cards), hit = 0;\n    for (var r in cc) {\n      if (hc[r] === 4 && cc[r] < 4) hit++;\n    }\n    // \u5355\u51fa\u5927\u5c0f\u738b\uff08\u62c6\u738b\u70b8\uff09\n    var usedSJ = (cc[16] || 0) > 0, usedBJ = (cc[17] || 0) > 0;\n    if (usedSJ !== usedBJ && hc[16] && hc[17]) hit++;\n    return hit;\n  }\n\n  /* \u8fd9\u624b\u724c\u662f\u5426\u628a\u300c\u624b\u91cc\u6210\u578b\u7684\u70b8\u5f39\u300d\u6574\u526f\u5f53\u5e26\u724c\u7528\u6389\u4e86\uff08\u56db\u5e26\u4e8c / \u56db\u5e26\u4e24\u5bf9\uff09\u3002\n   * \u8ddf breaksBomb \u662f\u4e92\u8865\u7684\u4e24\u4e2a\u76f2\u533a\uff1abreaksBomb \u53ea\u7ba1\u300c\u51fa 1~3 \u5f20\u300d\uff0c\n   * \u8fd9\u91cc\u7ba1\u300c\u56db\u5f20\u5168\u51fa\u4f46\u724c\u578b\u4e0d\u662f\u70b8\u300d\u3002\u4e24\u8fb9\u90fd\u6f0f\u6389\u7684\u8bdd\uff0c\u70b8\u5f39\u5c31\u7b49\u4e8e\u514d\u8d39\u84b8\u53d1\u3002 */\n  function consumesQuad(hand, ranks, info) {\n    if (!info || (info.t !== TYPE.FOUR2 && info.t !== TYPE.FOUR2P)) return 0;\n    var hc = E.countMap(hand), cc = E.countMap(ranks), hit = 0;\n    for (var r in cc) if (hc[r] === 4 && cc[r] === 4) hit++;\n    return hit;\n  }\n\n  function isLandlord(state, seat) {\n    return seat === state.landlordSeat;\n  }\n\n  function isTeammate(state, seat) {\n    if (seat == null || seat === state.selfSeat) return false;\n    return !isLandlord(state, state.selfSeat) && !isLandlord(state, seat);\n  }\n\n  /* \u5bf9\u624b\u91cc\u5269\u724c\u6700\u5c11\u7684\u90a3\u5bb6 */\n  function minOpponentCount(state) {\n    var best = 99;\n    for (var s in state.counts) {\n      if (+s === state.selfSeat) continue;\n      if (isTeammate(state, +s)) continue;\n      var c = state.counts[s];\n      if (c > 0 && c < best) best = c;\n    }\n    return best;\n  }\n\n  /* \u961f\u53cb\u8fd8\u5269\u51e0\u5f20\uff08\u519c\u6c11\u89c6\u89d2\uff1b\u5730\u4e3b\u89c6\u89d2\u6052\u4e3a 0\uff0c\u8d70\u4e0d\u5230 teamDefer\uff09 */\n  function teammateCount(state) {\n    for (var s in state.counts) {\n      if (!isTeammate(state, +s)) continue;\n      var c = state.counts[s];\n      if (c > 0) return c;\n    }\n    return 0;\n  }\n\n  /* \u961f\u53cb\u6b63\u5728\u51b2\u523a\uff08\u22642 \u5f20\uff09\u4e14\u6b64\u523b\u724c\u6743\u5728\u4ed6\u624b\u4e0a \u2014\u2014 \u8fd9\u79cd\u5c40\u9762\u519c\u6c11\u8be5\u8ba9\uff0c\u4e0d\u8be5\u62a2\u7740\u81ea\u5df1\u8dd1\u3002\n   * \u300c\u4e0b\u4e00\u624b\u5c31\u51fa\u5b8c\u300d\u7684\u52a0\u5206\u8981\u6309\u8fd9\u6761\u6392\u9664\uff0c\u5426\u5219\u4f1a\u628a\u961f\u53cb\u7684\u5fc5\u80dc\u5c40\u62a2\u56de\u6765\u91cd\u6253\u3002 */\n  function teamClosing(state) {\n    if (!state.lastPlay || !state.lastPlay.length) return false;\n    if (!isTeammate(state, state.lastSeat)) return false;\n    var tc = teammateCount(state);\n    return tc > 0 && tc <= 2;\n  }\n\n  /* ---------- \u961f\u53cb\u7684\u724c\uff1a\u8ba9 / \u63a5\u7ba1\uff080.3.91\uff09 ----------\n   *\n   * \u65e7\u884c\u4e3a\u662f\u4e00\u5f8b `feedTeam = -900`\uff0c\u7b49\u4e8e\u300c\u961f\u53cb\u4e00\u51fa\u724c\u6211\u5c31\u8ba9\u300d\u3002trace\n   * \uff08400 \u5c40 / 6711 \u51b3\u7b56\uff09\u91cc\u300c\u961f\u53cb\u521a\u51fa\u8fc7\u300d\u5360\u519c\u6c11\u51b3\u7b56\u7684 41.4%\uff0c\u5176\u4e2d 98.6% \u4e00\u5f8b pass\n   * \u2014\u2014 \u4e0d\u7ba1\u961f\u53cb\u8fd8\u5269 12 \u5f20\uff0c\u4e5f\u4e0d\u7ba1\u6211\u81ea\u5df1\u53ea\u5269 4 \u5f20\u8fd8\u63e1\u7740\u5927\u724c\u3002\n   * `mixed + farmer`\uff08\u6211 policy\u3001\u5730\u4e3b policy\u3001\u961f\u53cb\u8d2a\u5fc3\uff09\u53ea\u6709 27.5%/23.3%\uff0c\n   * \u6362\u6210\u4e24\u4e2a\u519c\u6c11\u90fd\u662f policy\uff08mirror\uff09\u5c31\u56de\u5230 43.2%\uff1a**\u4e00\u4e2a\u8d2a\u5fc3\u961f\u53cb \u2248 \u221218pp**\u3002\n   *\n   * \u519c\u6c11\u7684\u80dc\u8d1f\u89c4\u5219\u662f\u300c\u4efb\u4e00\u519c\u6c11\u8d70\u5b8c\u5373\u8d62\u300d\uff0c\u6240\u4ee5\u724c\u6743\u8be5\u7ed9**\u624b\u66f4\u77ed\u7684\u90a3\u4e2a**\uff1a\n   *   tc <= 2          \u961f\u53cb\u5728\u51b2\u523a            \u2192 \u8ba9\uff08\u6253\u65ad\u7b49\u4e8e\u81ea\u5df1\u62c6\u80dc\u5c40\uff09\n   *   mc <  tc         \u6211\u624b\u66f4\u77ed              \u2192 \u63a5\u7ba1\uff08\u961f\u53cb\u4e0d\u4f1a\u5582\u6211\uff0c\u7b49\u4ed6\u7684\u724c\u6743\u6ca1\u6709\u610f\u4e49\uff09\n   *   \u5176\u4f59\uff08\u6211\u66f4\u957f/\u4e00\u6837\u957f\uff09\u2192 \u8ba9\n   * \u63a5\u7ba1\u7684\u786c\u95e8\u69db\uff1a\u8fd9\u624b\u4e0d\u80fd\u628a\u724c\u578b\u62c6\u6563\uff08hcAfter > hcBefore \u5c31\u4e0d\u63a5\u7ba1\uff09\u2014\u2014\n   * \u4e3a\u62a2\u724c\u6743\u5148\u62c6\u81ea\u5df1\u7684\u987a\u5b50\uff0c\u662f\u62ff\u786e\u5b9a\u635f\u5931\u6362\u4e0d\u786e\u5b9a\u7684\u8282\u594f\u3002\n   *\n   * MODE \u53ea\u7ed9\u79bb\u7ebf A/B \u7528\uff08sim \u7684 POKER_TEAM\uff09\uff0c\u7ebf\u4e0a\u6052\u4e3a\u9ed8\u8ba4\u503c\uff1a\n   *   0 \u8001\u884c\u4e3a\uff08\u5e38\u91cf\u8ba9\uff09  1 \u6211\u77ed\u5c31\u63a5\u7ba1  2 \u53ea\u5728\u6b8b\u5c40\uff08\u6211 \u22644 \u5f20\uff09\u63a5\u7ba1\n   * \u5b9e\u6d4b\uff08NO_SEARCH \u5927\u6837\u672c\uff0c2 \u4e07\u5c40 \u00d7 2 \u79cd\u5b50\uff0c\u540c\u4e00\u6279\u724c\uff09\uff1a\n   *   mixed/farmer 24.39% \u2192 26.62%\uff08+2.23pp, z=7.24\uff0c\u9010\u79cd\u5b50 +2.33/+2.14\uff09\n   *   mirror/farmer 40.70% \u2192 43.01%\uff08+2.31pp, z=6.63\uff0c\u9010\u79cd\u5b50 +2.34/+2.28\uff09\n   * \u4e24\u79cd\u961f\u53cb\u5f3a\u5ea6\u540c\u5e45\u5ea6\u63d0\u5347 \u2014\u2014 \u8bf4\u660e\u8fd9\u4e0d\u662f\u300c\u5f31\u961f\u53cb\u4e13\u7528\u300d\u7684\u8865\u4e01\uff0c\u800c\u662f\u628a\u724c\u6743\u9519\u914d\u4fee\u6389\u4e86\u3002\n   * \u4f46\u89e6\u53d1\u7387\u5f88\u4f4e\uff080.78% \u7684\u51b3\u7b56\uff09\uff0c\u522b\u6307\u671b\u5b83\u89e3\u51b3 18pp \u7684\u961f\u53cb\u8d28\u91cf\u5dee\uff1a\n   * \u90a3 18pp \u662f\u300cpolicy \u961f\u53cb\u4f1a\u5582\u724c/\u4f1a\u6321\u724c\u300d\u7684\u7ed3\u6784\u6027\u5dee\u5f02\uff0c\u5355\u6761\u672c\u5730\u89c4\u5219\u8ffd\u4e0d\u56de\u6765\u3002\n   * mode 2\uff08\u53ea\u5728 \u22644 \u5f20\u65f6\u63a5\u7ba1\uff09\u5b9e\u6d4b\u7b49\u4e8e\u6ca1\u5f00\uff0820000 \u5c40\u4e0e\u57fa\u7ebf\u9010\u5c40\u4e00\u81f4\uff09\uff0c\u5df2\u5f03\u7528\u3002\n   */\n  /* \u63a5\u7ba1\u4e4b\u540e\u6211\u8fd8\u63a7\u4e0d\u63a7\u5f97\u4f4f\u724c\u6743\uff1a\u624b\u91cc\u8fd8\u6709 2/\u738b\u6216\u70b8\u5f39\u624d\u7b97\u3002\n   * \u53ea\u770b\u300c\u624b\u66f4\u77ed\u300d\u4e0d\u591f \u2014\u2014 \u624b\u724c [3, A] \u8fd9\u79cd\u6b8b\u5c40\uff0c\u62ff A \u538b\u6389\u961f\u53cb\u7684 K \u4e4b\u540e\n   * \u53ea\u5269\u4e00\u5f20 3\uff0c\u724c\u6743\u5fc5\u7136\u7acb\u523b\u8fd8\u56de\u53bb\uff0c\u7b49\u4e8e\u767d\u9001\u4e00\u5f20 A\uff08\u5b9e\u6d4b\u8fd9\u6761\u628a\u300c\u8fc7\u961f\u53cb\u7684 K\u300d\n   * \u4ece pass \u6539\u6210\u4e86 play\uff0c\u6253\u51fa 186 \u5206\uff0c\u662f\u7eaf\u4e8f\uff09\u3002 */\n  function hasControl(hand) {\n    var cm = E.countMap(hand);\n    for (var r in cm) {\n      if (+r >= 15) return true;      // 2 / \u5c0f\u738b / \u5927\u738b\n      if (cm[r] === 4) return true;   // \u70b8\u5f39\n    }\n    return false;\n  }\n\n  var TEAM_MODE = 1;\n\n  function teamDefer(state, hcBefore, hcAfter, after) {\n    /* \u4e0b\u5bb6\u662f\u5730\u4e3b \u2192 \u8d70 feedTeamNext \u90a3\u5957\u4ef7\uff1b\u961f\u53cb\u62a5\u5355\u90a3\u4e24\u6761\u4fdd\u6301\u539f\u503c\uff08\u961f\u53cb\u5feb\u8d62\u5fc5\u987b\u8ba9\uff09 */\n    var nextLd = (W.feedTeamNext != null) && landlordNext(state);\n    var base = nextLd ? W.feedTeamNext : W.feedTeam;\n    if (TEAM_MODE === 0) return { s: base, why: '\u8ba9\u961f\u53cb\u8d70' };\n    var tc = teammateCount(state);\n    var mc = state.hand ? state.hand.length : 0;\n    if (tc <= 0) return { s: base, why: '\u8ba9\u961f\u53cb\u8d70' };\n    if (tc <= 2) return { s: W.feedTeam, why: '\u961f\u53cb\u62a5\u5355\u00b7\u8ba9' };\n    var canTake = mc < tc && hcAfter <= hcBefore && hasControl(after || []);\n    if (canTake && TEAM_MODE === 2) canTake = mc <= 4;\n    if (canTake) return { s: W.feedTake, why: '\u6211\u624b\u66f4\u77ed\u00b7\u63a5\u7ba1' };\n    return { s: base, why: nextLd ? '\u8ba9\u961f\u53cb\u8d70\uff08\u4e0b\u5bb6\u662f\u5730\u4e3b\uff0c\u5df2\u6298\u4ef7\uff09' : '\u8ba9\u961f\u53cb\u8d70' };\n  }\n\n  /* \u662f\u5426\u5904\u5728\u201c\u5fc5\u987b\u538b\u201d\u7684\u5371\u9669\u5c40\u9762 */\n  function danger(state) {\n    return minOpponentCount(state) <= 2;\n  }\n\n  /* ---------- \u4e0b\u5bb6\u5730\u4e3b\u5361\u724c ----------\n   *\n   * \u51fa\u724c\u987a\u5e8f\u662f (seat + 1) % 3\uff0c\u6240\u4ee5\u300c\u4e0a\u5bb6\u961f\u53cb\u300d\u5fc5\u7136\u7b49\u4ef7\u4e8e\u300c\u5730\u4e3b\u5728\u6211\u4e0b\u5bb6\u300d\u3002\n   * \u8fd9\u79cd\u5ea7\u6b21\u4e0b\u6211\u8fc7\u724c\uff0c\u7b49\u4e8e\u628a\u961f\u53cb\u521a\u51fa\u7684\u5c0f\u724c\u539f\u6837\u644a\u5230\u5730\u4e3b\u9762\u524d\uff1a\u4ed6\u53ea\u8981\u538b\u5f97\u52a8\n   * \u5e76\u4e14\u538b\u5b8c\u5c31\u8d70\u5b8c\uff0c\u4e00\u5c40\u5c31\u6ca1\u4e86 \u2014\u2014 \u6211\u624b\u91cc\u660e\u660e\u6709\u5927\u738b\u4e5f\u8f6e\u4e0d\u5230\u51fa\u3002\n   * \u5b9e\u6218\u4e24\u4f8b\uff08\u90fd\u662f\u8fd9\u4e2a\u5ea7\u6b21\uff09\uff1a\n   *   \u961f\u53cb\u51fa\u5bf9 3\uff0c\u6211\u8fc7\u724c\uff0c\u5730\u4e3b\u5bf9 A \u4e00\u624b\u8d70\u5b8c\uff1b\n   *   \u5730\u4e3b\u5269\u4e00\u5f20\u660e\u724c\u5c0f\u738b\uff0c\u961f\u53cb\u6253\u5355\u5f20\uff0c\u6211\u8fc7\u724c\u3001\u624b\u91cc\u5927\u738b\u6ca1\u51fa\uff0c\u5730\u4e3b\u5c0f\u738b\u8d70\u5b8c\u3002\n   *\n   * \u6240\u4ee5\u7ed9\u300c\u538b\u961f\u53cb\u300d\u5f00\u4e00\u4e2a\u7cbe\u786e\u7684\u4f8b\u5916\uff1a\u4e0d\u662f\u300c\u961f\u53cb\u7684\u724c\u4e0d\u80fd\u538b\u300d\uff0c\u800c\u662f\n   * \u300c\u4e0d\u80fd\u8ba9\u4e0b\u5bb6\u5730\u4e3b\u4e00\u624b\u8d70\u5b8c\u300d\u3002\u5224\u636e\u662f\u6982\u7387\u4e0d\u662f\u89c4\u5219 \u2014\u2014 \u5730\u4e3b\u4f59\u724c\u672a\u77e5\u65f6\n   * \u7528\u672a\u89c1\u6c60\u4f30\u7b97\u300c\u4ed6\u8fd9\u624b\u80fd\u538b\u8fc7\u5e76\u51fa\u5b8c\u300d\u7684\u6982\u7387\uff0c\u8d85\u8fc7\u95e8\u69db\u624d\u52a8\u624b\u3002\n   */\n\n  /* \u5730\u4e3b\u662f\u4e0d\u662f\u7d27\u6328\u7740\u6211\u7684\u4e0b\u5bb6 */\n  function landlordNext(state) {\n    if (state.landlordSeat == null || state.selfSeat == null) return false;\n    return ((state.selfSeat + 1) % 3) === state.landlordSeat;\n  }\n\n  /* \u8be5\u5ea7\u4f4d\u5168\u660e\u7684\u724c\uff08\u670d\u52a1\u7aef visibleHand\uff1a\u660e\u724c/\u4e71\u671d/\u7a81\u88ad\uff09\u3002\n   * \u53ea\u6709\u660e\u724c\u5f20\u6570 == \u4f59\u91cf\u65f6\u624d\u7b97\u786e\u5b9a\u4fe1\u606f\uff0c\u5426\u5219\u53ea\u5f53\u53c2\u8003\uff0c\u4e0d\u80fd\u62ff\u53bb\u7b97\u6982\u7387\u3002 */\n  function knownHand(state, seat) {\n    var kn = state.known && state.known[seat];\n    var c = state.counts && state.counts[seat];\n    if (!kn || !kn.length || typeof c !== 'number' || !c) return null;\n    if (kn.length !== c) return null;\n    return kn.slice();\n  }\n\n  /* \u8fd9\u624b\u724c\u80fd\u5426\u4e00\u624b\u538b\u8fc7 info \u5e76\u51fa\u5b8c */\n  function canFinishOver(hand, info) {\n    if (!hand || !hand.length) return false;\n    var hi = E.classify(hand);\n    return !!(hi && E.beats(hi, info || null));\n  }\n\n  /* \u4e0b\u5bb6\u5730\u4e3b\u300c\u4e00\u624b\u8d70\u5b8c\u300d\u7684\u6982\u7387\u3002\u5168\u660e \u2192 0/1\uff1b\u672a\u77e5 \u2192 \u6309\u672a\u89c1\u6c60\u4f30\u3002\n   * \u53ea\u8003\u8651\u4e00\u624b\u5c31\u80fd\u51fa\u5b8c\u7684\u724c\u578b\uff1a1 \u5f20\u53ea\u80fd\u5355\u5f20\u30012 \u5f20\u53ea\u80fd\u5bf9\u5b50/\u738b\u70b8\u30013 \u5f20\u53ea\u80fd\u4e09\u5f20\u3002\n   * \u66f4\u957f\u7684\u724c\u578b\uff08\u987a\u5b50/\u98de\u673a\uff09\u7559\u7ed9\u6b8b\u5c40\u7cbe\u7b97\uff0c\u7ebf\u6027\u5c42\u4e0d\u731c\u3002 */\n  function finishOdds(state, info) {\n    var seat = state.landlordSeat;\n    if (seat == null || !state.counts) return 0;\n    var lc = state.counts[seat] || 0;\n    if (!lc || lc > 3) return 0;\n    if (!info) return 1;                       // \u81ea\u7531\u51fa\u724c\uff0c\u51fa\u5b8c\u5373\u8d62\n    var known = knownHand(state, seat);\n    if (known) return canFinishOver(known, info) ? 1 : 0;\n    var u = state.mem && state.mem.unseen, r, i;\n    if (!u) {\n      /* \u6ca1\u8bb0\u724c\u5668\u5c31\u9000\u56de 1.0 \u7684\u73b0\u573a\u4f30\u7b97\uff08\u5168\u724c\u6c60 - \u6211\u7684\u624b\u724c - \u684c\u9762\u5df2\u51fa\uff09\uff0c\n       * \u4f1a\u628a\u961f\u53cb\u7684\u724c\u4e5f\u7b97\u8fdb\u5bf9\u624b\u6c60\uff0c\u504f\u4fdd\u5b88 \u2014\u2014 \u5b81\u53ef\u591a\u5361\u4e00\u624b\uff0c\u4e5f\u522b\u653e\u8dd1\u5730\u4e3b\u3002 */\n      u = {};\n      var pool = unseen(state);\n      for (i = 0; i < pool.length; i++) u[pool[i]] = (u[pool[i]] || 0) + 1;\n    }\n    var U = 0;\n    for (r = 3; r <= 17; r++) U += (u[r] || 0);\n    if (U <= 1) return 0;\n    var sum = 0, k;\n    if (lc === 1) {\n      if (info.t !== TYPE.SINGLE) return 0;\n      for (r = info.main + 1; r <= 17; r++) sum += (u[r] || 0);\n      return sum / U;\n    }\n    if (lc === 2) {\n      if (info.t !== TYPE.PAIR) return 0;\n      for (r = info.main + 1; r <= 15; r++) { k = u[r] || 0; sum += k * (k - 1); }\n      if (u[16] && u[17]) sum += 2;             // \u738b\u70b8\u4e5f\u662f\u4e00\u624b\u8d70\u5b8c\n      return Math.min(1, sum / (U * (U - 1)));\n    }\n    /* lc === 3\uff1a\u53ea\u6709\u4e09\u5f20\u80fd\u4e00\u624b\u8d70\u5b8c */\n    if (info.t !== TYPE.TRIPLE) return 0;\n    for (r = info.main + 1; r <= 15; r++) {\n      k = u[r] || 0;\n      sum += k * (k - 1) * (k - 2);\n    }\n    return Math.min(1, sum / (U * (U - 1) * (U - 2)));\n  }\n\n  /* \u662f\u5426\u8fdb\u5165\u300c\u4e0d\u80fd\u8ba9\u4e0b\u5bb6\u5730\u4e3b\u8fc7\u624b\u300d\u7684\u8b66\u6212\uff1a\u53ea\u6709\u8ddf\u961f\u53cb\u7684\u724c\u65f6\u624d\u7528 */\n  function giftWatch(state) {\n    if (!landlordNext(state)) return false;\n    var lc = state.counts ? (state.counts[state.landlordSeat] || 0) : 0;\n    return lc > 0 && lc <= 3;\n  }\n\n  /* \u62a5\u5355\u5bf9\u624b\u624b\u91cc\u90a3\u4e00\u5f20\u300c\u538b\u5f97\u4f4f rank\u300d\u7684\u6982\u7387\u3002\n   * \u6709\u8bb0\u724c\u5668\u65f6\u7528\u672a\u89c1\u6c60\uff08\u7cbe\u786e\uff09\uff0c\u6ca1\u6709\u5c31\u9000\u56de\u5168\u724c\u6c60\u51cf\u6211\u7684\u624b\u724c\uff08\u504f\u4fdd\u5b88\uff09\u3002\n   * \u53ea\u7ed9\u300c\u81ea\u7531\u51fa\u724c\u51fa\u5355\u5f20\u300d\u5b9a\u4ef7\u7528\uff0c\u4e0d\u8fdb\u6982\u7387\u6a21\u578b\u3002 */\n  var End=require('../end.cjs'), calib=require('../cal.json');\n  var estimate=require('../risk.cjs'), weights=require('../weights.json');\n  function singleRisk(state, rank) {\n    if(state.caps && state.mem && state.mem.unseen){\n      var enemies=[0,1,2].filter(t=>t!==state.selfSeat && state.counts[t]===1 &&\n        (state.landlordSeat===t || state.selfSeat===state.landlordSeat));\n      if(enemies.length===1){\n        var poolCounts=weights.map((_,j)=>state.mem.unseen[j+3]||0);\n        var prob=estimate(poolCounts,state.mem.exact,state.caps[enemies[0]],weights);\n        if(prob)return prob.slice(rank-2).reduce((a,b)=>a+b,0);\n      }\n    }\n    var r, U = 0, over = 0, u = state.mem && state.mem.unseen;\n    if (u) {\n      for (r = 3; r <= 17; r++) { U += (u[r] || 0); if (r > rank) over += (u[r] || 0); }\n    } else {\n      var pool = unseen(state);\n      for (var i = 0; i < pool.length; i++) { U++; if (pool[i] > rank) over++; }\n    }\n    return U > 0 ? over / U : 0;\n  }\n\n  function describe(cand) {\n    var info = cand.info || E.classify(cand.ranks);\n    if (!info) return cand.ranks.join(',');\n    return (E.TYPE_CN[info.t] || info.t) + '(' + info.main + ')\u00d7' + info.len;\n  }\n\n  /* ---------- \u8bb0\u724c 2.0 ---------- */\n\n  /* \u5bf9\u624b\u662f\u5426\u8fd8\u85cf\u5f97\u4f4f\u70b8\u5f39\uff08\u56db\u5f20\u540c\u70b9\u5168\u672a\u89c1\uff0c\u6216\u53cc\u738b\u90fd\u5728\uff09 */\n  function bombRiskMem(mem) {\n    var u = mem.unseen;\n    if (u[16] > 0 && u[17] > 0) return true;\n    for (var r = 3; r <= 15; r++) if (u[r] === 4) return true;\n    return false;\n  }\n\n  /* \u540c\u724c\u578b\u91cc\uff0c\u6bd4 main \u5927\u7684\u70b9\u6570\u5bf9\u624b\u51d1\u4e0d\u51fa\u80fd\u538b\u7684\u5f20\u6570\u7ec4\u5408\n   * \u53ea\u5904\u7406\u5355/\u5bf9/\u4e09\u8fd9\u4e09\u7c7b\uff1a\u987a\u5b50\u3001\u8fde\u5bf9\u3001\u98de\u673a\u7684\u7ec4\u5408\u53ef\u884c\u6027\u5224\u65ad\u6210\u672c\u9ad8\u4e14\u5bb9\u6613\u8bef\u5224 */\n  function unbeatableByMem(mem, info) {\n    if (!info || E.isBomb(info)) return false;\n    var need;\n    if (info.t === TYPE.SINGLE) need = 1;\n    else if (info.t === TYPE.PAIR) need = 2;\n    else if (info.t === TYPE.TRIPLE || info.t === TYPE.TRIPLE1 || info.t === TYPE.TRIPLE2) need = 3;\n    else return false;\n    if (info.main >= 17) return true;\n    var u = mem.unseen;\n    for (var r = info.main + 1; r <= 17; r++) {\n      if ((u[r] || 0) >= need) return false;\n    }\n    return !bombRiskMem(mem);\n  }\n\n  /* \u628a\u300c\u4e34\u65f6\u724c\u300d\u4ece\u624b\u724c\u526f\u672c\u91cc\u6263\u6389\uff1a\u8fd9\u4e9b\u724c\u672c\u624b\u4e0d\u51fa\u5c31\u4f1a\u79bb\u5f00\u624b\u724c\uff0c\u4e0d\u80fd\u62ff\u6765\u5f53\n   * \u4e0b\u4e00\u624b\u7684\u7ed3\u6784\u3002\u300c\u5f03\u7a7a\u624b\u724c\u4e0d\u7b97\u8d62\u300d\u662f\u65e2\u6709\u89c4\u5219\uff0c\u8fd9\u91cc\u6700\u591a\u6263\u5230\u5269 1 \u5f20\u3002 */\n  function dropTemps(hand, ranks) {\n    var h = hand.slice();\n    for (var i = 0; i < ranks.length; i++) {\n      if (h.length <= 1) break;\n      var ix = h.indexOf(ranks[i]);\n      if (ix >= 0) h.splice(ix, 1);\n    }\n    return h;\n  }\n\n  function evaluate(state, cand) {\n    var after = handMinus(state.hand, cand.ranks);\n    /* 13 \u8fde\u8425 \u7684\u5019\u9009\u662f 4 \u5f20\u724c\u6309 5 \u5f20\u987a\u5b50\u5b9a\u7ea7\u300124 \u5947\u8c0b \u662f\u66f4\u5c0f\u70b9\u6570\uff0cinfo \u7531\u5019\u9009\u81ea\u5e26 */\n    var info = cand.info || E.classify(cand.ranks);\n    var reason = [];\n    var s = 0;\n\n    // 1. \u51fa\u5b8c\u5c31\u662f\u6700\u7ec8\u76ee\u6807\n    if (!after.length) return { score: W.finish, reason: '\u4e00\u624b\u8d70\u5b8c' };\n\n    /* 1b. \u4e34\u65f6\u724c\uff08\u82e6\u8089\u5f0f\u300c\u6478 2 \u5f20\uff0c\u672c\u624b\u6ca1\u51fa\u5c31\u5f03\u300d\uff09\u3002\n     *\n     * state.temp \u7531\u8c03\u7528\u65b9\u7ed9\uff1a\u6a21\u62df\u5668\u62ff\u5f97\u5230\uff0c\u7ebf\u4e0a\u76ee\u524d\u62ff\u4e0d\u5230\uff0c\u6240\u4ee5\u8fd9\u662f**\u53ef\u9009**\u4fe1\u606f\u3002\n     * \u7f3a\u7701\u65f6 baseHand/evalAfter \u9010\u4f4d\u7b49\u4e8e state.hand/after\uff0c\u884c\u4e3a\u4e0e\u52a0\u8fd9\u6bb5\u4e4b\u524d\u5b8c\u5168\u4e00\u81f4\u3002\n     *\n     * \u4e3a\u4ec0\u4e48\u5fc5\u987b\u6263\u6389\uff1a\u4e34\u65f6\u724c\u4f1a\u8fdb splitHand \u7684\u724c\u578b\u7ed3\u6784\uff0c\u4e8e\u662f policy \u4ee5\u4e3a\u300c\u8fd9\u624b\u538b\u6389\u4e86\n     * 2 \u624b\u300d\uff0c\u5b9e\u9645\u5f03\u6389\u4e34\u65f6\u724c\u4e4b\u540e\u4e00\u624b\u90fd\u6ca1\u538b\u6389\u3002\u5b9e\u6d4b\uff08_ab/mono_probe.js\uff0c2000 \u6837\u672c\uff09\uff1a\n     *   30.1% \u7684\u51b3\u7b56\u300c\u81ea\u4f30\u624b\u6570 < \u771f\u5b9e\u624b\u6570\u300d\uff0c\u5e73\u5747\u4e50\u89c2 0.19 \u624b\uff1b\n     *   40.0% \u7684\u51b3\u7b56\u628a\u771f\u5b9e\u624b\u724c\u6253\u5f97\u66f4\u788e\uff08\u5e73\u5747 +0.32 \u624b\uff09\uff1b\n     *   65.2% \u7684\u51b3\u7b56\u76f4\u63a5\u628a\u4e34\u65f6\u724c\u6253\u51fa\u53bb\u6491\u724c\u578b\u3002\n     * \u82e6\u8089\u5728 A/B \u91cc \u221211.8pp \u4e3b\u8981\u5c31\u662f\u8fd9\u7b14\u8d26\uff0c\u4e0d\u662f\u6280\u80fd\u672c\u8eab\u5f31\u3002\n     *\n     * \u53cd\u8fc7\u6765\u8bf4\uff1a\u7ebf\u4e0a 12-14 \u6709 4.2% \u7684\u51b3\u7b56\u624b\u724c\u8d85\u8fc7\u521d\u59cb\u5f20\u6570\uff08\u519c\u6c11\u6700\u9ad8 21\u3001\u5730\u4e3b 22\uff09\uff0c\n     * \u90a3\u4e9b\u662f\u771f\u724c\uff0c\u4e0d\u53d7\u8fd9\u6761\u5f71\u54cd\uff1b\u53ea\u6709\u300c\u6478\u5b8c\u8981\u5f03\u300d\u7684\u6280\u80fd\u624d\u9700\u8981 temp\u3002 */\n    var baseHand = state.hand, evalAfter = after, tempUsed = 0;\n    if (state.temp && state.temp.length) {\n      var tmp = state.temp.slice();\n      for (var ti = 0; ti < cand.ranks.length; ti++) {\n        var tx = tmp.indexOf(cand.ranks[ti]);\n        if (tx >= 0) { tmp.splice(tx, 1); tempUsed++; }\n      }\n      evalAfter = dropTemps(after, tmp);\n      baseHand = dropTemps(state.hand, state.temp);\n      if (tempUsed) { s += tempUsed * W.tempPlay; reason.push('\u7528\u6389\u4e34\u65f6\u724c\u00d7' + tempUsed); }\n    }\n\n    // 2. \u76f8\u5bf9\u589e\u91cf\uff1a\u8fd9\u624b\u628a\u5269\u4f59\u624b\u6570\u538b\u4e0b\u53bb\u591a\u5c11\n    //    \u4ee5\u201c\u8fc7\u724c = 0 \u5206\u201d\u4e3a\u57fa\u51c6\uff0c\u7edd\u4e0d\u80fd\u7528\u7edd\u5bf9\u624b\u6570\uff0c\u5426\u5219\u724c\u591a\u65f6\u4efb\u4f55\u51fa\u6cd5\u90fd\u662f\u8d1f\u5206\n    var hcBefore = E.splitHand(baseHand).length;\n    var hcAfter = E.splitHand(evalAfter).length;\n    s += (hcBefore - hcAfter) * W.perHand;\n    s += cand.ranks.length * W.playMore;\n\n    /* 2b. \u6253\u5b8c\u53ea\u5269\u4e00\u624b = \u4e0b\u4e00\u624b\u51fa\u5b8c\u5c31\u8d62\uff080.3.93\uff09\u3002\n     *     \u70b8\u5f39\u8fd9\u4e00\u624b\u5bf9\u624b\u538b\u4e0d\u4f4f\uff0c\u724c\u6743\u5fc5\u7136\u8fd8\u5728\u6211\u624b\u4e0a \u2192 \u7b49\u4ef7\u4e8e\u5df2\u7ecf\u8d62\u4e86\uff1b\n     *     \u666e\u901a\u724c\u8fd8\u5f97\u91cd\u65b0\u62a2\u4e00\u6b21\u724c\u6743\uff0c\u53ea\u7b97\u8fdb\u5c55\u3002\n     *     \u961f\u53cb\u62a5\u5355\uff08\u22642 \u5f20\uff09\u65f6\u4e0d\u62a2\uff1a\u4ed6\u51fa\u5b8c\u519c\u6c11\u540c\u6837\u8d62\uff0c\u6ca1\u5fc5\u8981\u66ff\u4ed6\u8dd1\u3002 */\n    if (hcAfter === 1) {\n      var closingTeam = teamClosing(state);\n      if (info && E.isBomb(info) && !closingTeam) {\n        s += W.finishNext;\n        reason.push('\u70b8\u5b8c\u5269\u4e00\u624b\u00b7\u5fc5\u80dc');\n      } else if (!closingTeam) {\n        s += W.finishNextSoft;\n        reason.push('\u5269\u4e00\u624b');\n      }\n    }\n\n    // 3. \u4e3b\u70b9\u6570\u8d8a\u5c0f\u8d8a\u4f18\u5148\uff08\u7701\u5927\u724c\uff09\n    if (info) s -= info.main * W.lowFirst;\n\n    // 4. \u4fdd\u7559\u5927\u724c\uff08\u53ea\u770b\u589e\u91cf\uff09\n    s += (highValue(evalAfter) - highValue(baseHand)) * W.highKeep;\n\n    // 5. \u70b8\u5f39\uff1a\u5b88\u4f4f / \u8be5\u70b8\u624d\u70b8\n    //    hcAfter===1 \u65f6\u70b8\u5b8c\u5c31\u5269\u4e00\u624b\uff0c\u8fd9\u70b8\u662f\u300c\u5fc5\u80dc\u624b\u300d\uff0c\u4e0d\u8be5\u6309\u300c\u6d6a\u8d39\u63a7\u5236\u724c\u300d\u7f5a\u3002\n    var wasteBomb = false;\n    if (info && E.isBomb(info)) {\n      /* 0.3.99\uff1a\u5371\u9669\u5c40\u9762\u7528\u70b8\u8981\u770b\u300c\u70b8\u5b8c\u8fd8\u5269\u51e0\u624b\u300d\uff0c\u4e0d\u80fd\u53ea\u770b\u5bf9\u624b\u4f59\u51e0\u5f20\u3002\n       *\n       * \u7ebf\u4e0a\u53cd\u9988\uff08\u7528\u6237\u5b9e\u6d4b\uff09\uff1a\u5bf9\u65b9\u62a5\u5355\uff08\u5269 1 \u5f20\uff09\uff0c\u6211\u624b\u91cc\u8fd8\u6709\u4e09\u56db\u5f20\u5355\u724c\u660e\u663e\u6253\u4e0d\u5b8c\uff0c\n       * \u5374\u76f4\u63a5\u51fa\u70b8 \u2014\u2014 \u7eaf\u9001\u5206\u3002\u65e7\u5224\u636e `danger(state) || hcAfter <= 1` \u91cc\n       * danger \u662f\u300c\u5bf9\u624b \u22642 \u5f20\u300d\uff0c\u8ddf\u300c\u6211\u8fd9\u624b\u51fa\u53bb\u80fd\u4e0d\u80fd\u5151\u73b0\u300d\u5b8c\u5168\u65e0\u5173\uff1a\n       * \u70b8\u5b8c\u5269 2 \u624b\u4ee5\u4e0a\u6563\u724c = \u628a\u724c\u6743\u8fd8\u7ed9\u4ed6\u4e00\u5f20\u5c31\u80fd\u8d70\u5b8c\uff0c\u8fd9\u4e00\u70b8\u7b49\u4e8e\u66ff\u5bf9\u624b\u6e05\u8def\u3002\n       *\n       * \u5206\u6863\u4f9d\u636e\u662f\u300c\u70b8\u5b8c\u4e4b\u540e\u6211\u8fd8\u80fd\u4e0d\u80fd\u4e3b\u52a8\u300d\uff1a\n       *   hcAfter <= 1  \u70b8\u5b8c\u4e00\u624b\u5c31\u8d70\u5b8c \u2014\u2014 \u5fc5\u80dc\u624b\uff0c\u5168\u989d\u52a0\u5206\uff08\u540c finishNext \u53e3\u5f84\uff09\n       *   hcAfter == 2  \u8fd8\u5269\u4e24\u624b\uff1a\u5bf9\u624b\u662f\u5355\u5f20/\u5bf9\u5b50\u65f6\u4ecd\u6709\u673a\u4f1a\uff0c\u7ed9\u90e8\u5206\u5206\n       *   \u5176\u4f59          \u70b8\u5b8c \u22653 \u624b\u6563\u724c\uff0c\u724c\u6743\u4ea4\u56de\u53bb\u5fc5\u88ab\u53cd\u6740\uff0c\u6309\u975e\u5371\u9669\u7528\u70b8\u7f5a */\n      var lcB = minOpponentCount(state);\n      if (hcAfter <= 1) {\n        s += W.bombDanger; reason.push('\u70b8\u5b8c\u5269\u4e00\u624b\u00b7\u5fc5\u80dc');\n      } else if (lcB <= 2 && hcAfter === 2) {\n        s += Math.round(W.bombDanger * 0.6); reason.push('\u5371\u9669\u5c40\u9762\u7528\u70b8\uff08\u8fd8\u5269\u4e24\u624b\uff09');\n      } else {\n        s += W.bombUse;\n        /* 0.3.99 \u7684 \u2212450 \u4f1a\u88ab\u7b2c 6 \u6bb5\u7684 +takeLead(230) +blockOne(380) = +610 \u62b5\u6d88\uff0c\n         * \u7ebf\u4e0a\u5b9e\u6d4b\uff0812-15 \u56de\u653e 2081\uff0c\u5730\u4e3b\u62a5\u5355 1 \u5f20\u3001\u624b 19 \u5f20\uff09\uff1a\u70b8\u5b8c\u5269 8 \u624b\u4ecd\u5f97 +148\n         * \u538b\u8fc7\u4e09\u5e26\u4e8c 132 \u2192 \u8fd8\u662f\u51fa\u70b8\u7ffb\u500d\u9001\u5206\u3002\u6807 wasteBomb\uff0c\u7b2c 6 \u6bb5\u4e0d\u518d\u7ed9\u300c\u62a2\u56de\u51fa\u724c\u6743/\n         * \u62e6\u4f4f\u62a5\u5355\u300d\u7684\u52a0\u5206\uff1a\u8fd9\u9897\u70b8\u65e2\u5b88\u4e0d\u4f4f\u4e5f\u4e0d\u662f\u5fc5\u80dc\u624b\uff0c\u4e0d\u80fd\u9760\u90a3\u4e24\u7b14\u52a0\u5206\u6d17\u767d\u3002 */\n        wasteBomb = true;\n        reason.push(lcB <= 2 ? '\u5371\u9669\u4f46\u70b8\u5b8c\u6253\u4e0d\u5b8c\u00b7\u7559\u7740' : '\u975e\u5371\u9669\u7528\u70b8');\n      }\n    }\n    /* 5b. \u628a\u6210\u578b\u7684\u70b8\u5f39\u5f53\u5e26\u724c\u7528\u6389\uff08\u56db\u5e26\u4e8c / \u56db\u5e26\u4e24\u5bf9\uff09\u2014\u2014 \u8fd9\u540c\u6837\u662f\u300c\u7528\u70b8\u300d\uff0c\n     * \u800c\u4e14\u6bd4\u76f4\u63a5\u70b8\u66f4\u4e8f\uff1a\u70b8\u662f\u538b\u4e0d\u52a8\u7684\u63a7\u5236\u724c\uff0c\u56db\u5e26\u4e8c\u80fd\u88ab\u66f4\u5927\u7684\u56db\u5e26\u4e8c\u53cd\u538b\u3002\n     *\n     * \u539f\u6765\u8fd9\u91cc\u4ec0\u4e48\u90fd\u6ca1\u6263\uff0c\u662f\u56e0\u4e3a\u60f3\u5f53\u7136\u5730\u8ba4\u4e3a breaksBomb \u4f1a\u515c\u4f4f \u2014\u2014 \u5b83\u53ea\u5224\u65ad\n     * \u300c\u56db\u5f20\u53ea\u51fa\u4e86 1~3 \u5f20\u300d\uff0c\u56db\u5e26\u4e8c\u6b63\u597d\u56db\u5f20\u5168\u51fa\uff0c\u5728\u5b83\u773c\u91cc\u662f\u300c\u6ca1\u62c6\u70b8\u5f39\u300d\u3002\n     * \u5b9e\u6d4b\u540e\u679c\uff08\u624b\u724c 2222+3+5+77+99+JJ\uff0c\u81ea\u7531\u51fa\u724c\uff09\uff1a\n     *   \u56db\u5e26\u4e8c 2222+3+5  = 114 \u5206\uff08= \u5355\u51fa\u4e00\u5f20 3 \u7684 114 \u5206\uff09\n     *   \u70b8\u5f39 2222        = -584 \u5206\uff08\u975e\u5371\u9669\u7528\u70b8 -450\uff09\n     * \u4e8e\u662f AI \u628a\u300c\u56db\u5e26\u4e8c\u300d\u548c\u300c\u51fa\u5f20\u5783\u573e\u300d\u770b\u6210\u7b49\u4ef7\uff0c\u56db\u5f20 2 \u5c31\u8fd9\u4e48\u88ab\u5e26\u51fa\u53bb\u4e86\u3002 */\n    var qb = consumesQuad(state.hand, cand.ranks, info);\n    if (qb) {\n      if (danger(state)) { s += W.bombDanger; reason.push('\u5371\u9669\u5c40\u9762\u70b8\u5f39\u5f53\u5e26\u724c'); }\n      else { s += W.bombUse; reason.push('\u628a\u70b8\u5f39\u5f53\u5e26\u724c\u7528'); }\n    }\n\n    var bb = breaksBomb(state.hand, cand.ranks);\n    if (bb) { s += W.breakBomb * bb; reason.push('\u62c6\u70b8\u5f39'); }\n\n    // 6. \u89d2\u8272\u4e0e\u63a7\u573a\n    var following = !!(state.lastPlay && state.lastPlay.length);\n    var mo = minOpponentCount(state);\n\n    if (following) {\n      if (isTeammate(state, state.lastSeat)) {\n        /* \u961f\u53cb\u7684\u724c\u4e00\u822c\u8ba9\u8fc7\u53bb\uff1a\u538b\u4e86\u7b49\u4e8e\u66ff\u5730\u4e3b\u6d88\u8017\u81ea\u5df1\uff0c\u8fd8\u62a2\u8d70\u961f\u53cb\u7684\u724c\u6743\u3002\n         * \u4f8b\u5916\u53ea\u770b\u4e00\u4ef6\u4e8b \u2014\u2014 \u6211\u8fc7\u724c\u65f6\u4e0b\u5bb6\u5730\u4e3b\u80fd\u4e0d\u80fd\u4e00\u624b\u8d70\u5b8c\u3002 */\n        var passOdds = giftWatch(state) ? finishOdds(state, E.classify(state.lastPlay)) : 0;\n        if (passOdds >= W.giftGate) {\n          var myOdds = finishOdds(state, info);\n          /* \u5730\u4e3b\u5269\u4e24\u4e09\u5f20\u65f6\u5141\u8bb8\u4e24\u6210\u4ee5\u5185\u7684\u98ce\u9669 \u2014\u2014 \u90a3\u65f6\u8ba9\u8fc7\u724c\u7684\u4ee3\u4ef7\u662f\u6574\u5c40\uff0c\n           * \u5361\u9519\u4e00\u624b\u53ea\u662f\u591a\u82b1\u4e00\u5bf9\u724c\u3002\u53ea\u5269 1 \u5f20\u7684\u8d70\u53e6\u4e00\u5957\u5224\u636e\uff08\u89c1\u4e0b\uff09\u3002 */\n          var lc = state.counts[state.landlordSeat];\n          if (lc === 1) {\n            /* \u5730\u4e3b\u62a5\u5355\uff1a\u4efb\u4f55\u975e\u5355\u5f20\u724c\u4ed6\u90fd\u538b\u4e0d\u52a8\uff08myOdds=0\uff09\uff0c\u5355\u5f20\u5219\u8981\u7b97\u300c\u4ed6\u90a3\u4e00\u5f20\n             * \u6bd4\u6211\u8fd9\u624b\u5927\u300d\u7684\u6982\u7387\u3002\u5224\u636e\u662f**\u6211\u8fd9\u624b\u628a\u300c\u4ed6\u7acb\u523b\u8d70\u5b8c\u300d\u7684\u6982\u7387\u964d\u4e86\u591a\u5c11**\uff0c\n             * \u6240\u4ee5\u8fd9\u91cc\u7ed9\u8fde\u7eed\u5206\u800c\u4e0d\u662f\u4e8c\u5143\u95e8\u69db\uff1a\n             *   \u961f\u53cb\u51fa 8\u3001\u6211\u51fa 9 \u2192 gain\u22480.28\uff0c\u51fa 2 \u2192 gain\u22480.82\uff1b\n             *   \u4e24\u8005\u90fd\u8fc7\u7ebf\uff0c\u4f46 2 \u8be5\u8d62 \u2014\u2014 \u4e8c\u5143 +2400 \u4f1a\u8ba9\u300c\u6700\u4fbf\u5b9c\u90a3\u5f20\u300d\u80dc\u51fa\uff08\u5b9e\u6d4b\u51fa 9\uff09\u3002\n             * 0.3.94 \u4e4b\u524d\u662f\u300c\u5fc5\u987b\u538b\u5f97\u6b7b\u6b7b\u7684\uff08myOdds=0\uff09\u624d\u9876\u300d\uff0c\u4e8e\u662f\u624b\u91cc\u6709 2 \u4e5f\u4e0d\u51fa\u3002 */\n            var gain = passOdds - myOdds;\n            if (gain >= W.giftCut) {\n              s += Math.round(W.giftBlock * Math.min(1, gain));\n              reason.push('\u5361\u4f4f\u4e0b\u5bb6\u5730\u4e3b');\n            } else {\n              s += W.giftDump;\n              reason.push('\u8ba9\u4e0b\u5bb6\u5730\u4e3b\u8fc7\u624b');\n            }\n          } else if (myOdds <= W.giftGate) {\n            s += W.giftBlock;\n            reason.push('\u5361\u4f4f\u4e0b\u5bb6\u5730\u4e3b');\n          } else {\n            s += W.giftDump;\n            reason.push('\u8ba9\u4e0b\u5bb6\u5730\u4e3b\u8fc7\u624b');\n          }\n        } else {\n          /* \u8ba9\u8fd8\u662f\u63a5\u7ba1\uff1a\u7531\u300c\u8c01\u624b\u66f4\u77ed + \u63a5\u7ba1\u540e\u63a7\u4e0d\u63a7\u5f97\u4f4f\u300d\u51b3\u5b9a\uff0c\u4e0d\u518d\u65e0\u6761\u4ef6 \u2212900\uff080.3.91\uff09 */\n          var td = teamDefer(state, hcBefore, hcAfter, after);\n          s += td.s;\n          reason.push(td.why);\n        }\n      } else if (!wasteBomb) {\n        s += W.takeLead;\n        reason.push('\u62a2\u56de\u51fa\u724c\u6743');\n        if (mo === 1) { s += W.blockOne; reason.push('\u62e6\u4f4f\u62a5\u5355'); }\n      }\n    } else {\n      /* \u81ea\u7531\u51fa\u724c\uff1a\u522b\u7ed9\u62a5\u5355\u7684\u5bf9\u624b\u9001\u724c\u3002\n       *\n       * \u65e7\u7248\u662f `mo===1 && \u5355\u5f20 \u2192 -380`\uff0c\u5bf9\u6240\u6709\u5355\u5f20\u4e00\u89c6\u540c\u4ec1\uff0c\u518d\u53e0\u52a0 lowFirst\n       * \uff08\u70b9\u6570\u8d8a\u5c0f\u8d8a\u4f18\u5148\uff09\uff0c\u4e8e\u662f\u300c\u6211\u5269 [3, 2]\u3001\u5bf9\u624b\u62a5\u5355\u300d\u65f6\u53cd\u800c\u5148\u51fa 3 \u2014\u2014\n       * \u5b9e\u6d4b 3 \u5f97 \u2212262\u30012 \u5f97 \u2212346\uff0cAI \u6311\u4e86 3\uff0c\u5bf9\u624b\u4e00\u5f20 4 \u76f4\u63a5\u8d70\u5b8c\u3002\n       * \u7528\u6237\u53cd\u9988\u7684\u300c\u6211\u5269\u4e00\u5f20 2 \u4e00\u5f20\u5c0f\u724c\uff0c\u724c\u6743\u5148\u51fa\u5c0f\u724c\u9001\u5bf9\u65b9\u8d62\u300d\u5c31\u662f\u8fd9\u6761\u3002\n       *\n       * \u6539\u6210\u6309\u300c\u4ed6\u8fd9\u5f20\u538b\u4e0d\u538b\u5f97\u4f4f\u300d\u5b9a\u4ef7\uff1a\u80fd\u538b\u4f4f = \u9001\u4ed6\u8d70\uff0c\u7f5a\u6ee1\uff1b\u538b\u4e0d\u4f4f = \u4ed6\u4e0d\u670d\uff0c\n       * \u6211\u8fd8\u80fd\u7eed\u724c\u6743\uff0c\u4e0d\u7f5a\u3002\u5224\u636e\u7528\u8bb0\u724c\u5668\u7684\u672a\u89c1\u6c60\u4f30\u6982\u7387\uff0c\u6ca1\u6709\u8bb0\u724c\u5668\u5c31\u6309\u5168\u6c60\u3002 */\n      if (mo === 1 && cand.ranks.length === 1) {\n        var risk = singleRisk(state, cand.ranks[0]);\n        s += Math.round(W.oppOne * risk);\n        reason.push(risk >= 0.5 ? '\u5bf9\u624b\u62a5\u5355\u51fa\u5c0f\u5355' : '\u5bf9\u624b\u62a5\u5355\u00b7\u9876\u5927\u5355');\n      }\n      var nextSeat=(state.selfSeat+1)%3, remaining=state.counts[nextSeat];\n      if(state.mem && state.mem.unseen && remaining>=2 && remaining<=5 &&\n         remaining===cand.ranks.length && !cand.via && info && after.length &&\n         (state.selfSeat===state.landlordSeat || nextSeat===state.landlordSeat)){\n        var unseenCounts=Array.from({length:15},(_,j)=>state.mem.unseen[j+3]||0);\n        var raw=End.pool(unseenCounts,remaining).beat(info);\n        var dangerP=End.predict(calib,'beat',remaining,state.mem.exact,raw);\n        s-=Math.round(380*dangerP);\n      }\n      if (mo <= 2 && cand.ranks.length >= 2) s += W.oppMulti;\n    }\n\n    // 7. \u628a\u539f\u672c\u7684\u724c\u578b\u62c6\u6563\u4e86\uff08\u624b\u6570\u53cd\u800c\u53d8\u591a\uff09\n    if (hcAfter > hcBefore) { s += W.worseHand * (hcAfter - hcBefore); reason.push('\u62c6\u6563\u724c\u578b'); }\n\n    // 8. \u8bb0\u724c 2.0\uff1a\u53ea\u5728\u201c\u540c\u724c\u578b\u91cc\u786e\u5b9e\u6ca1\u4eba\u538b\u5f97\u4f4f\u201d\u65f6\u52a0\u5206\n    //    \u6ce8\u610f\u522b\u7528\u201c\u672c\u624b\u70b9\u6570\u5df2\u7edd\u5f20\u201d\u5f53\u5b89\u5168\u5224\u636e \u2014\u2014 \u80fd\u538b\u6211\u7684\u6c38\u8fdc\u662f\u66f4\u5927\u7684\u70b9\u6570\uff0c\n    //    \u8ddf\u540c\u70b9\u6570\u5728\u4e0d\u5728\u573a\u4e0a\u6ca1\u5173\u7cfb\uff08\u65e9\u671f\u8fd9\u4e48\u5199\u4f1a\u8bf1\u5bfc\u4e71\u51fa\u5927\u724c\uff0c\u5b9e\u6d4b\u6389 12 \u4e2a\u70b9\uff09\u3002\n    //    \u53ea\u5728\u4e0d\u62c6\u724c\u7684\u524d\u63d0\u4e0b\u7ed9\u5206\uff0c\u907f\u514d\u4e3a\u4e86\u5b89\u5168\u628a\u5bf9\u5b50\u62c6\u6210\u5355\u5f20\u3002\n    if (state.mem && state.mem.unseen && state.mem.exact && hcAfter <= hcBefore) {\n      if (unbeatableByMem(state.mem, info)) {\n        s += W.unbeatable;\n        reason.push('\u65e0\u4eba\u80fd\u538b');\n      }\n    }\n\n    if(state.selfSeat!==state.landlordSeat && landlordNext(state) &&\n       state.lastSeat===3-state.selfSeat-state.landlordSeat &&\n       state.lastPlay?.length===1 && state.lastPlay[0]<=10 &&\n       state.counts[state.landlordSeat]>3 && teammateCount(state)>2 &&\n       !cand.via && !state.temp?.length && info.t===TYPE.SINGLE &&\n       info.main>=13 && info.main<=15 && !bb && hcAfter<hcBefore){\n       if(td && td.s<0){\n         s-=td.s;\n         s+=W.takeLead;\n         reason.push('\u5730\u4e3b\u4e0a\u5bb6\u62e6\u5c0f\u5355');\n       }\n    }\n    if(info && !cand.via && !state.temp?.length && !bb && hcAfter===1 && !following &&\n       !E.isBomb(info) && E.classify(after) && !E.isBomb(E.classify(after)) &&\n       (state.selfSeat===state.landlordSeat || (state.landlordSeat+1)%3===state.selfSeat)){\n       if(info.main>=14 || cand.ranks.length>=4){\n          s+= (info.main>=14 ? 165+(info.main-14)*55:0) + (cand.ranks.length>=4?155:0);\n          reason.push('\u4e24\u624b\u6536\u5c3e\u62a2\u724c\u6743');\n       }\n    }\n    return { score: s, reason: reason.join('\u3001') };\n  }\n\n  /* ---------- \u6b8b\u5c40\u5207\u6362 ---------- */\n\n  /* \u6b8b\u5c40\u7cbe\u7b97\u7684\u89e6\u53d1\u95e8\u3002\n   *\n   * \u539f\u6765\u53ea\u6709\u4e00\u6761\u300c\u4e09\u5bb6\u5408\u8ba1 \u2264 12\u300d\u3002\u7ebf\u4e0a trace\uff0868 \u624b\u51b3\u7b56\uff09\u91cc\u6700\u6b8b\u7684\u4e00\u5c40\u662f\n   * cn=[5,1,16] = 22 \u5f20\uff0c\u5408\u8ba1 12 \u8fd9\u9053\u95e8\u69db\u5728\u5b9e\u6218\u4e2d\u51e0\u4e4e\u6c38\u4e0d\u6210\u7acb \u2014\u2014 \u6574\u5957 C1 \u7b49\u4e8e\u6ca1\u4e0a\u7ebf\u3002\n   * \u4f46\u76f4\u63a5\u628a\u95e8\u69db\u62ac\u5230 22 \u4e5f\u4e0d\u884c\uff1a\u8001\u641c\u7d22\u53c2\u6570\uff08branch18/depth26/6 \u6837\u672c\uff09\u5728 16 \u5f20\u5c31\u8981\n   * 800ms\uff0c\u649e\u9884\u7b97\u540e\u6574\u624b\u4f5c\u5e9f\u3002\u6240\u4ee5\u95e8\u69db\u548c\u641c\u7d22\u53c2\u6570\u662f\u4e00\u8d77\u6539\u7684\uff08\u89c1 search.js DEFAULTS\uff09\uff1a\n   * branch 8 + \u6df1\u5ea6\u6309\u5f20\u6570\u5206\u6863\u540e\uff0c22 \u5f20\u4e5f\u53ea\u8981 ~90ms\uff0c\u5168\u89c4\u6a21\u90fd\u5728\u9884\u7b97\u5185\u3002\n   *\n   * \u4e09\u9053\u95e8\uff0c\u5404\u7ba1\u4e00\u4e2a\u6210\u672c\u7ef4\u5ea6\uff1a\n   *   SEARCH_TOTAL    \u4e09\u5bb6\u5408\u8ba1 \u2014\u2014 \u603b\u8282\u70b9\u89c4\u6a21\n   *   SEARCH_OPP_MAX  \u5355\u4e2a\u5bf9\u624b\u4e0a\u9650 \u2014\u2014 \u6811\u6df1\u4e3b\u8981\u7531\u4ed6\u5269\u591a\u5c11\u5f20\u51b3\u5b9a\uff08\u4ed6 18 \u5f20\u80fd\u518d\u6253 9 \u624b\uff09\n   *   SEARCH_SELF_MAX \u81ea\u5df1\u4e0a\u9650 \u2014\u2014 genAll \u5168\u679a\u4e3e\u7684\u6570\u91cf\uff0c12 \u5f20\u5df2\u662f\u8bbe\u8ba1\u4e0a\u9650\n   *\n   * 0.3.84 \u7b2c\u4e00\u7248\uff1a22\u219228\u300116\u219218\u3001budget 350\u2192600\u3002\n   * \u4f53\u68c0\u6570\u636e\uff08trace 400 \u5c40 / 6711 \u51b3\u7b56\uff09\u663e\u793a\u8986\u76d6\u53ea\u6709 5.2%\u3001\u6700\u6162\u51b3\u7b56 201ms\uff0c\n   * \u9884\u7b97\u8fd8\u5269 150ms \u6ca1\u7528\u4e0a \u2014\u2014 \u770b\u7740\u50cf\"\u4e0d\u662f\u7b97\u4e0d\u52a8\uff0c\u662f\u95e8\u69db\u6321\u4f4f\u4e86\"\u3002\n   *\n   * **\u4f46 A/B \u6253\u8138\u4e86\uff08\u79cd\u5b50 1/4\uff0c\u5404 2000 \u5c40\uff09**\uff1a\n   *   base              \u8986\u76d6 14.99%  \u5730\u4e3b 84.79%  \u519c\u6c11 75.23%  \u6574\u4f53 78.33%  276.7ms/\u5c40\n   *   T22 + budget600   \u8986\u76d6 16.32%  \u5730\u4e3b 84.09%  \u519c\u6c11 76.01%  \u6574\u4f53 78.63%  185.8ms/\u5c40\n   *   T28 + budget600   \u8986\u76d6 22.20%  \u5730\u4e3b 82.39%  \u519c\u6c11 76.52%  \u6574\u4f53 78.45%  254ms/\u5c40\n   * \u7ed3\u8bba\u4e09\u6761\uff1a\n   *   1. \u653e\u5bbd\u5f20\u6570\uff0822\u219228\uff09\u628a\u8986\u76d6\u62c9\u9ad8 48%\uff0c\u4f46\u5730\u4e3b\u8d54 2.4pp\u3001\u6574\u4f53\u5f52\u96f6 \u2014\u2014 \u51c0\u8d1f\u6536\u76ca\u3002\n   *      \u539f\u56e0\u662f\u5927\u5c40\u9762\u6811\u592a\u6df1\uff0c\u4e3a\u4e86\u585e\u8fdb\u9884\u7b97\u5fc5\u987b\u964d\u5206\u652f/\u964d\u6df1\uff08branch 5-6\u3001depth 8-9\uff09\uff0c\n   *      \u8fd9\u79cd\"\u534a\u622a\u641c\u7d22\"\u6bd4\u539f\u6765\u7684\u7ebf\u6027\u8bc4\u5206\u66f4\u5dee\u3002\u5730\u4e3b\u53d7\u5bb3\u6700\u91cd\uff08\u4ed6\u8981\u7684\u662f\u5168\u5c40\u89c4\u5212\uff09\u3002\n   *   2. \u5355\u4e2a\u5bf9\u624b\u4e0a\u9650 16\u219218 \u9010\u5c40\u65e0\u5dee\u522b\uff1aT28/OPP16 \u4e0e T28/OPP18 \u5728 seed4 \u4e0a\u5b8c\u5168\u4e00\u81f4\n   *      \uff08525/640\u30011037/1360\u300122.1%\uff09\uff0cseed1 \u53ea\u5dee 1 \u5c40\u3002\u7559\u7740\u65e0\u5bb3\uff0c\u4f46\u4e0d\u6307\u671b\u5b83\u63d0\u8986\u76d6\u3002\n   *   3. **\u771f\u6b63\u7684\u6536\u76ca\u5728\u5206\u6863**\uff1a\u5355\u8f6e\u6210\u672c\u538b\u4e0b\u6765\u540e\uff0c\u649e\u9884\u7b97\u7684\u5c40\u9762\u5927\u5e45\u51cf\u5c11\uff0c\n   *      \u8017\u65f6\u4ece 276.7ms \u964d\u5230 185.8ms\uff08-33%\uff09\uff0c\u4e14\u80dc\u7387\u5fae\u6b63\u3002\u8fd9\u624d\u662f\u8be5\u4fdd\u7559\u7684\u4e1c\u897f\u3002\n   *\n   * \u6240\u4ee5 TOTAL \u9000\u56de 22\uff1a\u649e\u9884\u7b97\u53ea\u662f\u8868\u8c61\uff0c\u74f6\u9888\u662f\u641c\u7d22\u8d28\u91cf\u3002\u60f3\u8ba9 22-28 \u5f20\u4e5f\u8fdb\u7cbe\u7b97\uff0c\n   * \u5f97\u5148\u505a\u51fa\u5bf9\u5927\u5c40\u9762\u6709\u6548\u7684\u8bc4\u4f30\uff08\u6216\u6309\u89d2\u8272\u5206\u6863\uff1a\u5730\u4e3b\u6df1\u641c\u3001\u519c\u6c11\u6d45\u641c\uff09\uff0c\n   * \u800c\u4e0d\u662f\u628a\u95e8\u69db\u62ac\u4e0a\u53bb\u8ba9\u534a\u622a\u641c\u7d22\u53bb\u66ff\u7ebf\u6027\u8bc4\u5206\u3002 */\n  var SEARCH_TOTAL = 22;\n  /* \u5355\u4e2a\u5bf9\u624b\u4e0a\u9650\u53d6 18\uff1a\u5b9e\u6d4b\u5bf9\u7ed3\u679c\u65e0\u5f71\u54cd\uff08\u89c1\u4e0a\uff09\uff0c\u4fdd\u7559\u662f\u56e0\u4e3a\u5b83\u53ea\u8986\u76d6\n   * cn=[x,1,17] \u8fd9\u7c7b\u6781\u5c11\u6570\u5c40\u9762\uff0c\u591a\u4e24\u6863\u6ca1\u6709\u6210\u672c\u3002 */\n  var SEARCH_OPP_MAX = 18;\n  var SEARCH_SELF_MAX = 12;\n  var lastSearch = null;\n  var searchOn = true;      // \u79bb\u7ebf A/B \u7528\uff0c\u7ebf\u4e0a\u6052\u4e3a true    // \u8bca\u65ad\uff1a\u6700\u8fd1\u4e00\u6b21\u641c\u7d22\u7684\u8017\u65f6/\u8282\u70b9/\u662f\u5426\u653e\u5f03\n\n  function shouldSearch(state) {\n    if (!searchOn || !S || !S.rankCandidates) return false;   // \u6ca1\u6ce8\u5165 search \u65f6\u81ea\u52a8\u964d\u7ea7\n    /* 13 \u8fde\u8425 / 24 \u5947\u8c0b \u7684\u7279\u6b8a\u5019\u9009\u5728 search \u91cc\u8fc7\u4e0d\u4e86 E.classify/beats \u6821\u9a8c\uff1a\n     * \u5e26 via \u7684\u5019\u9009\u6e05\u4e00\u8272\u9000\u56de\u7ebf\u6027\u5c42\uff08\u53ea\u6709\u6301\u6709\u8fd9\u4e24\u4e2a\u6280\u80fd\u4e14\u5c40\u9762\u547d\u4e2d\u65f6\u624d\u4f1a\u8d70\u5230\uff09\uff0c\n     * \u4e0a\u4e00\u624b\u662f\u8fde\u8425 4 \u5f20\u987a\u5b50\u65f6 lastPlay \u540c\u6837\u5206\u7c7b\u4e0d\u51fa\u5408\u6cd5\u724c\u578b\u3002 */\n    if (state.candidates) {\n      for (var vi = 0; vi < state.candidates.length; vi++) {\n        if (state.candidates[vi] && state.candidates[vi].via) return false;\n      }\n    }\n    if (state.lastPlay && state.lastPlay.length && !E.classify(state.lastPlay)) return false;\n    if (!state.mem || state.mem.exact !== true) return false;\n    if (state.landlordSeat == null) return false;\n    var c = state.counts || {};\n    var total = (c[0] || 0) + (c[1] || 0) + (c[2] || 0);\n    if (total > SEARCH_TOTAL || total < 2) return false;\n    var self = state.selfSeat;\n    var selfCnt = c[self] || 0;\n    if (selfCnt > SEARCH_SELF_MAX) return false;\n    for (var i = 0; i < 3; i++) {\n      if (i === self) continue;\n      if ((c[i] || 0) > SEARCH_OPP_MAX) return false;\n    }\n    if (!state.candidates || !state.candidates.length) return false;\n    if (!state.hand || !state.hand.length) return false;\n    return true;\n  }\n\n  /* \u628a\u641c\u7d22\u7ed3\u8bba\u7ffb\u8bd1\u6210 decide \u7684\u8fd4\u56de\u7ed3\u6784\u3002\n   * score \u6362\u6210\u80dc\u7387\u767e\u5206\u6570\uff1a\u8ddf\u7ebf\u6027\u5206\u4e0d\u662f\u4e00\u4e2a\u91cf\u7eb2\uff0c\u6240\u4ee5 reason \u91cc\u6807\u300c\u7cbe\u7b97\u300d\u3002 */\n  function fromSearch(state, sr) {\n    var ranking = [];\n    for (var i = 0; i < sr.ranking.length; i++) {\n      var x = sr.ranking[i];\n      ranking.push({\n        index: x.index,\n        score: Math.round(x.win * 100),\n        desc: x.pass ? '\u8fc7\u724c' : describe({ ranks: x.ranks }),\n        reason: '\u80dc\u7387' + (x.win * 100).toFixed(0) + '%'\n      });\n    }\n    var b = sr.best;\n    var meta = { ms: sr.ms, nodes: sr.nodes, samples: sr.samples, dropped: sr.dropped || 0 };\n    if (b.pass) {\n      return {\n        act: 'pass', score: Math.round(b.win * 100), desc: '\u8fc7\u724c',\n        reason: '\u6b8b\u5c40\u7cbe\u7b97 ' + (b.win * 100).toFixed(0) + '%', ranking: ranking,\n        src: 'search', search: meta\n      };\n    }\n    var cand = state.candidates[b.index];\n    if (!cand) return null;              // \u7d22\u5f15\u5bf9\u4e0d\u4e0a\u5c31\u4ea4\u7ed9\u7ebf\u6027\u5c42\uff0c\u522b\u786c\u7528\n    return {\n      act: 'play', index: b.index, cand: cand,\n      score: Math.round(b.win * 100), desc: describe(cand),\n      reason: '\u6b8b\u5c40\u7cbe\u7b97 ' + (b.win * 100).toFixed(0) + '%', ranking: ranking,\n      src: 'search', search: meta\n    };\n  }\n\n  /* decide(state) -> {act:'play'|'pass', index, cand, score, desc, reason, ranking, src} */\n  function decide(state) {\n    if (NN && NN.model.on) {\n      /* \u84b8\u998f\u6a21\u5f0f\uff1a\u8fd8\u662f\u7ebf\u6027\u5728\u6253\uff0c\u4f46\u6bcf\u4e00\u624b\u90fd\u8ba9 NN \u6284\u4e0b\u6765\u3002\n       * \u76ee\u7684\u662f\u7ed9\u81ea\u6211\u5bf9\u5f08\u4e00\u4e2a\u300c\u4e0d\u6bd4\u81ea\u5df1\u5dee\u300d\u7684\u8d77\u70b9 \u2014\u2014 v1 \u4ece\u968f\u673a\u6743\u91cd\u5f00\u59cb\u8dd1 20 \u4e07\u5c40\n       * \u53ea\u5230 72.1%\uff0c\u4f4e\u4e8e\u7ebf\u6027 75.0%\uff0c\u8bf4\u660e\u300c\u4ece\u96f6\u5b66\u300d\u5728\u8fd9\u4e2a\u6837\u672c\u91cf\u4e0b\u5b66\u4e0d\u51fa\u624b\u6570\u76f4\u89c9\u3002 */\n      if (NN.model.distill) {\n        var lr = linearDecide(state);\n        try { NN.observe(state, lr); } catch (e) {}\n        return lr;\n      }\n      /* NN \u6302\u4e86\u4e0d\u80fd\u628a\u7ebf\u4e0a\u62d6\u6b7b\uff1a\u4efb\u4f55\u5f02\u5e38\u90fd\u9759\u9ed8\u9000\u56de\u7ebf\u6027\u5c42\u3002\n       * \u5b81\u53ef\u6253\u56de\u65e7\u7b56\u7565\uff0c\u4e5f\u4e0d\u80fd\u56e0\u4e3a\u4e00\u4e2a\u6570\u7ec4\u8d8a\u754c\u5c31\u300c\u4e0d\u51fa\u724c\u300d\u88ab\u5224\u8d85\u65f6\u3002 */\n      var nr = null;\n      try { nr = NN.decide(state); } catch (e) { nr = null; }\n      if (nr) {\n        if (nr.act === 'play' && nr.cand) nr.desc = describe(nr.cand);\n        return nr;\n      }\n    }\n    return linearDecide(state);\n  }\n\n  function linearDecide(state) {\n    if (shouldSearch(state)) {\n      var sr = null;\n      try { sr = S.rankCandidates(state); } catch (e) { sr = null; }\n      lastSearch = sr;\n      if (sr && sr.ok) {\n        var res = fromSearch(state, sr);\n        if (res) return res;\n      }\n      // \u641c\u7d22\u653e\u5f03\uff08\u649e\u9884\u7b97/\u8bb0\u724c\u5bf9\u4e0d\u4e0a\uff09\u2192 \u9759\u9ed8\u9000\u56de\u7ebf\u6027\uff0c\u4e0d\u8ba9\u6b8b\u5c40\u53d8\u6210\u201c\u4e0d\u51fa\u724c\u201d\n    }\n\n    var cands = state.candidates || [];\n    var ranking = [];\n    var best = null;\n\n    for (var i = 0; i < cands.length; i++) {\n      var c = cands[i];\n      if (!c || !c.ranks || !c.ranks.length) continue;\n      var ev = evaluate(state, c);\n      ranking.push({ index: i, score: Math.round(ev.score), desc: describe(c), reason: ev.reason });\n      if (!best || ev.score > best.score) {\n        best = { index: i, score: ev.score, cand: c, reason: ev.reason };\n      }\n    }\n\n    ranking.sort(function (a, b) { return b.score - a.score; });\n\n    var free = !state.lastPlay || state.lastPlay.length === 0;\n    if (best && (free || best.score >= W.passBase || !state.canPass)) {\n      return {\n        act: 'play', index: best.index, cand: best.cand,\n        score: Math.round(best.score), desc: describe(best.cand),\n        reason: best.reason || '\u5e38\u89c4\u6700\u4f18', ranking: ranking, src: 'linear'\n      };\n    }\n    return { act: 'pass', score: W.passBase, desc: '\u8fc7\u724c', reason: '\u6ca1\u6709\u6b63\u6536\u76ca\u7684\u51fa\u6cd5', ranking: ranking, src: 'linear' };\n  }\n\n  return {\n    W: W, fullDeck: fullDeck, unseen: unseen, handMinus: handMinus,\n    evaluate: evaluate, decide: decide, describe: describe,\n    isTeammate: isTeammate, minOpponentCount: minOpponentCount, danger: danger,\n    landlordNext: landlordNext, knownHand: knownHand, canFinishOver: canFinishOver,\n    finishOdds: finishOdds, giftWatch: giftWatch, singleRisk: singleRisk,\n    teammateCount: teammateCount, teamDefer: teamDefer, teamClosing: teamClosing,\n    setTeamMode: function (n) { var v = parseInt(n, 10); if (v >= 0 && v <= 2) TEAM_MODE = v; return TEAM_MODE; },\n    TEAM_MODE: function () { return TEAM_MODE; },\n    unbeatableByMem: unbeatableByMem, bombRiskMem: bombRiskMem,\n    shouldSearch: shouldSearch, fromSearch: fromSearch,\n    setSearch: function (v) { searchOn = (v !== false); return searchOn; },\n    setSearchTotal: function (n) { var v = parseInt(n, 10); if (v > 0) SEARCH_TOTAL = v; return SEARCH_TOTAL; },\n    setSearchOpp: function (n) { var v = parseInt(n, 10); if (v > 0) SEARCH_OPP_MAX = v; return SEARCH_OPP_MAX; },\n    lastSearch: function () { return lastSearch; },\n    SEARCH_TOTAL: SEARCH_TOTAL, SEARCH_OPP_MAX: SEARCH_OPP_MAX, SEARCH: S\n  };\n});\n\n\n\n\n\n\n},\n\"plan\": function(module,require,process){\nconst repair=require('../repair.cjs'),prior=require('../prior.json')\nfunction gap(s){return Object.values(s.counts).reduce((a,b)=>a+b,0)-s.hand.length-Object.values(s.mem.unseen).reduce((a,b)=>a+b,0)}\nconst fuzzy={calls:0,changed:0,aborted:0,add:0,drop:0}\nconst P=require('./policy'),S=require('./search'),E=require('./engine'),w=require('../weights.json')\nP.setSearch(false)\nconst times=[],stats={calls:0,changed:0,aborted:0,nodes:0,passes:0}\nconst M106=require('./moves')\nfunction plan106(s,old){\n const me=s.selfSeat,ld=s.landlordSeat,c=s.candidates\n if(me!==ld||s.temp?.length||!c.length||c.some(x=>x.via||x.ranks.length===s.hand.length))return\n function play(i,src,reason){\n   return {act:'play',index:i,cand:c[i],src,reason,desc:P.describe(c[i]),score:old.ranking.find(x=>x.index===i)?.score,ranking:old.ranking}\n }\n if(s.lastPlay.length){\n   if(old.act!=='pass'||!s.canPass||s.lastSeat==null||s.lastSeat===me||s.counts[s.lastSeat]!==1)return\n   const bomb=old.ranking.find(x=>{\n     const a=c[x.index].ranks\n     return a.length===4&&a.every(r=>r===a[0])||a.length===2&&a.includes(16)&&a.includes(17)\n   })\n   if(bomb&&c.every(x=>x.ranks.length===4&&x.ranks.every(r=>r===x.ranks[0])||x.ranks.length===2&&x.ranks.includes(16)&&x.ranks.includes(17)))\n     return play(bomb.index,'guard','\u5bf9\u624b\u62a5\u5355\u4e14\u4ec5\u80fd\u7528\u70b8\u5f39\u593a\u56de\u724c\u6743')\n   return\n }\n if(old.act!=='play'||s.hand.length>24)return\n for(const {index} of old.ranking){\n   const a=c[index].ranks.slice().sort((x,y)=>x-y)\n   if(a.length<10||a.length%2||a.length<old.cand.ranks.length+4||a.at(-1)>14||\n      !a.every((v,i)=>v===a[0]+Math.floor(i/2))||a.some(v=>s.hand.filter(r=>r===v).length!==2))continue\n   const rest=P.handMinus(s.hand,a)\n   if(rest.length>10)continue\n   // Verify a concrete path with at most four further leads, retaining high controls.\n   if(rest.filter(v=>v>=15).length<2)continue\n   let h=rest\n   for(let n=0;n<4&&h.length;n++){\n     if(E.classify(h)){h=[];break}\n     const moves=M106.genMoves(h,null)\n     if(!moves.length)break\n     h=P.handMinus(h,moves.reduce((b,x)=>x.ranks.length>b.ranks.length?x:b).ranks)\n   }\n   if(!h.length)return play(index,'lead','\u957f\u8fde\u5bf9\u4e0d\u62c6\u724c\uff0c\u4fdd\u7559\u9ad8\u724c\u4e14\u4f59\u724c\u53ef\u5728\u56db\u624b\u5185\u51fa\u5b8c')\n }\n}\n\nfunction eligible(s){\n const c=s.candidates\n return !(\n\n !s.mem?.unseen||(!s.mem.exact && (Object.values(s.known||{}).some(h=>h?.length)||!gap(s)||Math.abs(gap(s))>3))||s.temp?.length||!c.length||c.length+Number(s.canPass)<2||\n Object.values(s.counts).reduce((a,b)=>a+b,0)>14||c.some(x=>x.via||x.ranks.length===s.hand.length||!E.classify(x.ranks))||\n (s.lastPlay.length&&!E.classify(s.lastPlay)))\n}\nfunction decide(s){\n const old=P.decide(s),c=s.candidates,me=s.selfSeat,ld=s.landlordSeat\n const override=plan106(s,old)\n if(override)return override\n if(!eligible(s))return old\n const start=performance.now(),deadline=Date.now()+45\n stats.calls++\n const blur=!s.mem.exact,diff=blur?gap(s):0\n if(blur){fuzzy.calls++;fuzzy[diff>0?\"add\":\"drop\"]++}\n try{\n const indices=[old.act==='pass'?-1:old.index,...old.ranking.slice(0,3).map(x=>x.index)]\n if(s.canPass&&s.lastPlay.length)indices.push(-1)\n const opts=[...new Set(indices)],values=opts.map(()=>0)\n let seed=1234567\n for(const v of [...s.hand,...s.lastPlay,me,ld,...Object.values(s.counts),...Object.values(s.mem.unseen)])seed=Math.imul(seed^v,16777619)\n const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)\n S.setRandom(rng)\n let mass=0\n for(let d=0;d<5;d++){\n let u=s.mem.unseen\n if(blur){\n const adjusted=repair(Array.from({length:15},(_,j)=>u[j+3]||0),diff,prior,rng)\n if(!adjusted)return old\n u=Object.fromEntries(adjusted.map((v,j)=>[j+3,v]))\n }\n const deal=S.dealOnce(u,s.counts,me,s.hand,s.known)\n if(deal.some((h,t)=>h.length!==s.counts[t]))return old\n let weight=1\n for(let t=0;t<3;t++)if(t!==me&&deal[t].length===1&&(t===ld||me===ld)){\n const r=deal[t][0];weight*=w[r-3]*(r>(s.caps?.[t]??18)?.04:1)\n }\n mass+=weight\n for(let j=0;j<opts.length;j++){\n if(Date.now()>=deadline){stats.aborted++;if(blur)fuzzy.aborted++;return old}\n const idx=opts[j],pass=idx<0,lp=pass?s.lastPlay:c[idx].ranks\n const hands=deal.map(h=>h.slice())\n if(!pass)hands[me]=P.handMinus(hands[me],lp)\n const res=S.solve({hands,landlord:ld,turn:(me+1)%3,lastPlay:lp,lastSeat:pass?s.lastSeat:me,maxNodes:900,maxDepth:10,branch:4,deadline})\n stats.nodes+=res.nodes\n if(res.aborted||Date.now()>=deadline){stats.aborted++;if(blur)fuzzy.aborted++;return old}\n values[j]+=weight*(ld===me?1:-1)*res.value\n }\n }\n const best=values.indexOf(Math.max(...values))\n if(values[best]-values[0]<(.4+.1*Math.abs(diff))*mass)return old\n const idx=opts[best]\n stats.changed++;if(blur)fuzzy.changed++\n if(idx<0)stats.passes++\n return {act:idx<0?'pass':'play',index:idx,cand:idx<0?undefined:c[idx],src:'search',reason:'\u591a\u6b65\u8bc4\u4f30',ranking:old.ranking,desc:idx<0?'\u8fc7\u724c':P.describe(c[idx])}\n }finally{times.push(performance.now()-start)}\n}\nfunction metrics(){\n times.sort((a,b)=>a-b)\n return {...stats,fuzzy,p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],max:times.at(-1)}\n}\nmodule.exports={eligible,decide,metrics,setSearch:P.setSearch}\n\n\n\n\n\n\n\n\n\n\n},\n\"risk\": function(module,require,process){\n\nfunction dist(u,exact,cap,w){\n const a=u.map((n,j)=>(n+(exact?0:0.15)*(j<13?4:1))*w[j]*(j+3>cap?0.04:1))\n const z=a.reduce((x,y)=>x+y,0)\n return z?a.map(x=>x/z):null\n}\nmodule.exports=dist\n\n},\n\"repair\": function(module,require,process){\n\nfunction repair(u,d,w,rnd){\n const a=u.slice(),add=d>0\n for(let i=0;i<Math.abs(d);i++){\n const p=a.map((n,j)=>add?(n<(j<13?4:1)?w.add[j]:0):n*w.drop[j])\n const z=p.reduce((s,x)=>s+x,0)\n if(!z)return null\n let r=rnd()*z,j=0\n while(j<14 && r>=p[j])r-=p[j++]\n a[j]+=add?1:-1\n }\n return a\n}\nmodule.exports=repair\n\n},\n\"end\": function(module,require,process){\nconst E=require('./base/engine')\nfunction C(n,k){if(n<k||k<0)return 0;let v=1;for(let i=1;i<=k;i++)v=v*(n-i+1)/i;return v}\nfunction pool(u,n){\n const size=u.reduce((s,x)=>s+x,0),z=C(size,n),ways=[]\n function add(t,main,v){if(v)ways.push([{t,main,len:n},v/z])}\n const rocket=z?u[13]*u[14]*C(size-2,n-2)/z:0\n let bomb=0\n if(z){\n if(n===2)add('rocket',17,u[13]*u[14])\n for(let j=0;j<13;j++){\n const v=u[j],r=j+3\n if(n>=4)bomb+=C(v,4)*C(size-4,n-4)/z\n if(n<=3)add(n===2?'pair':'triple',r,C(v,n))\n if(n===4){add('bomb',r,C(v,4));add('triple1',r,C(v,3)*(size-v))}\n if(n===5){\n if(v>=3)for(let k=0;k<13;k++)if(k!==j)add('triple2',r,C(v,3)*C(u[k],2))\n if(j<=7)add('straight',r+4,u.slice(j,j+5).reduce((s,x)=>s*x,1))\n }\n }\n }\n return {rocket,bomb,finish:ways.reduce((s,x)=>s+x[1],0),beat:info=>ways.reduce((s,[h,p])=>s+(E.beats(h,info)?p:0),0)}\n}\nfunction key(task,n,e,p){return [task,n,+e,p===0?0:p<.03?1:p<.12?2:p<.35?3:p<.7?4:p<.999999?5:6].join('_')}\nfunction predict(table,task,n,e,p){\n if(e&&(p===0||p>=.999999))return Math.min(1,p)\n const [w,k]=table[key(task,n,e,p)]||[0,0]\n return (w+20*p)/(k+20)\n}\nmodule.exports={pool,key,predict}\n\n},\n\"weights\": function(module,require,process){\nmodule.exports=[0.27180899412329157,0.24496022421648792,0.36753238164714497,0.46752565135067886,0.5101153088499298,0.4944347369662043,0.5307728634346842,0.5114413976449407,0.7110434721116045,0.9986169496507606,1.183595246002573,1.548384053068969,3.5082162944845448,3.6085132130154056,2.024576647255417]\n},\n\"prior\": function(module,require,process){\nmodule.exports={\"add\":[46,36,41,53,26,54,33,34,62,56,78,115,160,17,13],\"drop\":[0.6448979591836734,0.4260355029585799,0.336734693877551,0.3082191780821918,0.19133574007220217,0.19306930693069307,0.22077922077922077,0.23236514522821577,0.24489795918367346,0.20666666666666667,0.390625,0.29549902152641877,0.2648401826484018,0.41333333333333333,0.28169014084507044]}\n},\n\"cal\": function(module,require,process){\nmodule.exports={\"finish_5_1_1\":[182,2831],\"rocket_5_1_0\":[0,2649],\"bomb_5_1_0\":[1,2459],\"finish_3_1_1\":[180,1844],\"rocket_3_1_0\":[0,2213],\"finish_4_1_2\":[166,514],\"rocket_4_1_0\":[0,2410],\"bomb_4_1_1\":[5,796],\"finish_5_0_0\":[29,298],\"rocket_5_0_0\":[16,1357],\"bomb_5_0_0\":[15,1272],\"beat_5_0_0\":[2,251],\"finish_4_0_0\":[51,437],\"rocket_4_0_0\":[10,1461],\"bomb_4_0_0\":[8,1380],\"finish_3_0_0\":[26,491],\"rocket_3_0_0\":[6,1337],\"finish_5_0_1\":[153,1510],\"finish_4_0_1\":[197,1060],\"beat_4_0_1\":[26,199],\"finish_4_0_2\":[103,331],\"finish_3_0_1\":[108,1105],\"finish_2_0_2\":[473,1303],\"rocket_2_0_0\":[1,1486],\"beat_2_0_2\":[206,436],\"beat_2_0_0\":[36,714],\"finish_4_1_1\":[358,1873],\"bomb_4_1_0\":[0,2400],\"beat_3_0_1\":[11,66],\"finish_3_0_2\":[15,47],\"rocket_5_1_2\":[194,666],\"rocket_4_0_2\":[70,241],\"beat_4_0_0\":[4,414],\"rocket_3_0_2\":[24,102],\"rocket_2_0_1\":[2,211],\"finish_4_0_3\":[13,33],\"bomb_4_0_1\":[1,496],\"finish_2_0_3\":[117,225],\"beat_2_0_3\":[41,69],\"beat_5_1_1\":[14,301],\"beat_5_1_0\":[0,327],\"rocket_5_0_3\":[58,103],\"rocket_5_0_2\":[113,386],\"rocket_4_0_3\":[33,61],\"bomb_5_1_1\":[50,1056],\"finish_2_1_2\":[592,1950],\"rocket_2_1_0\":[0,2493],\"beat_2_0_1\":[69,265],\"beat_2_1_2\":[271,684],\"finish_5_0_2\":[6,57],\"rocket_5_1_3\":[87,181],\"finish_3_1_2\":[36,102],\"finish_3_1_0\":[5,778],\"finish_2_0_0\":[18,160],\"rocket_3_0_1\":[32,202],\"beat_5_0_1\":[6,178],\"rocket_3_1_1\":[64,330],\"beat_2_1_0\":[0,1015],\"bomb_5_0_1\":[30,579],\"beat_4_0_2\":[9,21],\"finish_2_0_6\":[7,11],\"beat_3_0_0\":[4,103],\"rocket_3_0_3\":[4,10],\"finish_2_1_3\":[256,527],\"rocket_2_1_1\":[4,286],\"beat_2_1_1\":[78,477],\"finish_2_0_1\":[1,24],\"beat_2_1_3\":[101,220],\"rocket_4_1_2\":[92,302],\"rocket_4_0_1\":[18,100],\"beat_4_1_1\":[36,260],\"bomb_5_0_2\":[5,14],\"finish_4_1_4\":[32,42],\"finish_5_1_0\":[1,551],\"finish_4_1_0\":[8,695],\"beat_4_1_0\":[0,542],\"beat_3_1_1\":[15,119],\"finish_5_1_2\":[46,146],\"rocket_5_0_6\":[0,1],\"finish_2_1_0\":[1,286],\"beat_3_1_0\":[0,122],\"rocket_4_1_1\":[109,343],\"finish_4_1_3\":[48,80],\"bomb_5_0_3\":[0,3],\"finish_4_0_6\":[6,6],\"rocket_4_0_4\":[10,13],\"rocket_3_1_2\":[41,151],\"rocket_2_0_2\":[1,31],\"rocket_5_0_4\":[11,18],\"finish_5_0_3\":[0,3],\"finish_2_1_4\":[23,29],\"rocket_4_0_6\":[2,3],\"rocket_3_1_4\":[3,9],\"rocket_5_0_1\":[2,3],\"rocket_4_1_3\":[68,123],\"finish_3_0_4\":[1,2],\"finish_2_0_4\":[1,6],\"beat_2_0_4\":[0,3],\"rocket_2_1_2\":[1,49],\"rocket_2_0_3\":[0,1],\"rocket_3_0_4\":[1,1],\"finish_3_1_3\":[13,19],\"rocket_4_1_4\":[25,27],\"rocket_5_1_4\":[43,58],\"beat_3_0_2\":[1,4],\"beat_2_1_4\":[11,18],\"finish_5_1_3\":[12,26],\"bomb_5_1_2\":[8,33],\"finish_4_0_4\":[11,12],\"beat_4_1_2\":[11,29],\"beat_5_0_2\":[0,3],\"beat_2_0_6\":[2,3],\"finish_3_0_3\":[4,6],\"finish_2_1_1\":[5,34],\"rocket_3_1_3\":[23,40],\"beat_4_0_3\":[0,1],\"bomb_4_0_2\":[0,1],\"beat_3_1_2\":[1,4],\"finish_3_0_6\":[1,1],\"bomb_4_1_2\":[0,8],\"bomb_4_0_3\":[0,2],\"finish_4_1_6\":[1,1],\"bomb_4_1_3\":[0,1],\"beat_5_1_3\":[1,1],\"beat_4_1_3\":[0,7],\"bomb_5_1_3\":[1,6],\"finish_2_1_6\":[4,4],\"rocket_2_1_3\":[1,2],\"beat_2_1_6\":[2,2],\"beat_5_1_2\":[0,6],\"beat_4_1_4\":[1,2],\"beat_3_1_3\":[0,3]}\n}},cache=Object.create(null);\nfunction load(path){\nconst id=path.split('/').pop().split('.')[0]\nif(cache[id])return cache[id].exports\nif(!Object.hasOwn(modules,id))throw Error(id)\nconst mod=cache[id]={exports:{}}\nmodules[id](mod,load,undefined)\nreturn mod.exports\n}\nconst plan=load('plan')\nroot.PokerV2={decide:plan.decide,eligible:plan.eligible,metrics:plan.metrics}\n})(globalThis)\nself.onmessage=function(e){\n const {id,state}=e.data\n try{\n   const a=self.PokerV2.decide(state)\n   const index=a.act==='play'?state.candidates.indexOf(a.cand):-1\n   if(a.act==='pass'?!state.canPass:a.act!=='play'||index<0)throw Error('invalid')\n   self.postMessage({id,act:a.act,index,score:a.score,reason:a.reason,desc:a.desc,\n      ranking:(a.ranking||[]).slice(0,3),src:a.src||'linear'})\n }catch(err){self.postMessage({id,error:err.message==='invalid'?'invalid':'exception'})}\n}\n"],{type:'text/javascript'}))
        try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
      }
      w=worker
      w.onerror=w.onmessageerror=function(){legacy('worker-error')}
      w.onmessage=function(e){
        if(finished||id!==serial)return
        var m=e.data
        if(!m||m.id!==id)return
        if(Date.now()-started>=300)return legacy('timeout')
        if(m.error)return legacy(m.error)
        if(m.act==='pass'&&st.canPass&&st.lastPlay.length&&m.index===-1)return finish(m,'V2')
        if(m.act!=='play'||!Number.isInteger(m.index)||m.index<0||m.index>=st.candidates.length)return legacy('invalid')
        m.cand=st.candidates[m.index]
        finish(m,'V2')
      }
      timer=setTimeout(function(){legacy('timeout')},300)
      w.postMessage({id:id,state:Object.assign({},st,{extraMoves138:undefined,candidates:st.candidates.map(function(c){return {ranks:c.ranks,via:c.via,info:c.info}})})})
    }catch(_){legacy('unavailable')}
  }
    var pending107=null
  function stop107(){
    if(pending107)pending107()
    pending107=null
  }
  function cloud(st,done){
    const id=++serial,start=Date.now(),url='http://112.91.108.176:8002/v8/poker-decision'
    let ended=false,wire,timer,retry358=0,retryTimer358,cause358
    function stop(){ended=true;clearTimeout(timer);clearTimeout(retryTimer358);try{wire?.abort?.()}catch(_){}}
    pending107=stop
    function miss(why){
      if(ended||serial!==id)return
      stop()
      const latency=Date.now()-start
      request(st,function(r,m){
        rec.fallback++;fall166++;save()
        ms189=null;last=why
        done(r,{used:m.used,selected:'V8',why:why+(m.why?'/'+m.why:''),cloud:{ms:latency,error:why,retry358,cause358}})
      })
    }
    try{
      var pool138=st.candidates.concat(st.extraMoves138||[])
      var s={client500:true,mode500:lock500(),cards500:st.cards500,left500:st.left500,base500:st.base500,forced500:st.forced500,history500:st.history500,changes500:count500,ids500:pool138.map(t=>t.ids||[]),client490:true,client480:true,client470:true,client460:true,client450:true,client440:true,client430:true,client420:true,client410:true,client400:true,client370:true,client358:true,client350:true,cohort310,visible440:st.visible440,line321:st.line321,restored231:!!st.restored231,returned295:!!st.returned295,rate250:st.rate250,first247:st.first247,own244:st.own244,guose242:st.guose242,hidden230:!!st.hidden230,ldPassed210:st.ldPassed210,public188:st.public188,skill180:st.skill180,held145:st.held145||[],original138:st.candidates.length,keji460:st.keji460,afterRocket460:st.afterRocket460,extra132:st.mem?.extra132||0,special132:!!st.special132,selfSeat:st.selfSeat,landlordSeat:st.landlordSeat,hand:st.hand,lastPlay:st.lastPlay,lastSeat:st.lastSeat,
        counts:st.counts,caps:st.passCaps112||[18,18,18],known:st.known||{},played:st.played||[],bottom:st.bottom||[],canPass:st.canPass,
        mem:st.mem?{exact:st.mem.exact,unseen:st.mem.unseen}:null,via490:pool138.map(c=>c.via||0),candidates:pool138.map(function(c){return {ranks:c.ranks,d242:c.d242,plain296:c.plain296}})}

      const gm=(typeof window!=='undefined'&&window.__XC_GM__)||(typeof GM_xmlhttpRequest==='function'&&GM_xmlhttpRequest)
      if(typeof gm!=='function')return miss('no-gm')
      if(s.mode500!=='A'){delete s.cards500;delete s.ids500}
      if(JSON.stringify(s).length>62000){delete s.ids500;s.history500=s.history500?.slice(-24)}
      const data=JSON.stringify({protocol:8,id,state:s})
      timer=setTimeout(()=>miss('timeout'),900)
      function issue358(){
      if(ended||serial!==id)return
      const remaining=900-(Date.now()-start)
      if(remaining<=0)return miss('timeout')
      const attempt=retry358
      try{wire=gm({method:'POST',url,data,anonymous:true,redirect:'error',timeout:remaining,headers:{'Content-Type':'application/json'},
        ontimeout:()=>attempt===retry358&&miss('timeout'),onerror:()=>attempt===retry358&&miss('offline'),onabort:()=>attempt===retry358&&miss('abort'),
        onload:function(r){
          if(ended||serial!==id)return
          if(Date.now()-start>=900)return miss('timeout')
          if(attempt!==retry358)return
          if(r.status===503&&(!r.finalUrl||r.finalUrl===url)){
            try{const c=JSON.parse(r.responseText.slice(0,96)).cause358
              if(['capacity','offline','compute','queue'].includes(c))cause358=c
            }catch{}
            // Only a queued decision explicitly dropped before processing. Never replay a game action.
            if(!retry358&&cause358==='queue'&&Date.now()-start<350){
              retry358++;retryTimer358=setTimeout(issue358,55+Math.floor(Math.random()*40));return
            }
          }
          if(r.status!==200)return miss('http-'+r.status)
          if(r.finalUrl&&r.finalUrl!==url)return miss('redirect')
          let a
          try{if(r.responseText.length>4096)throw Error();a=JSON.parse(r.responseText)}catch(_){return miss('json')}
          if(a?.protocol!==8||a.engine!=='V8'||a.id!==id||!/^[-.0-9a-zA-Z]{1,32}$/.test(a.revision||''))return miss('protocol')
          if(a.act==='pass'){if(a.index!==-1||!st.canPass||!st.lastPlay.length&&!(st.hidden230&&a.stage==='hidden230'))return miss('pass')}
          else if(a.act!=='play'||!Number.isInteger(a.index)||a.index<0||a.index>=pool138.length)return miss('index')
          const ms=Date.now()-start
          ended=true;clearTimeout(timer)
          if(st.extraMoves138?.length){
            st.candidates.push(...st.extraMoves138)
            st.review120=st.review120||{}
            st.review120.expanded138=st.extraMoves138.length
            st.review120.localPick138=a.index>=s.original138
          }
          if(s.mode500==='A'&&a.style500?.used!=='A')fallback500++
          pending500=a.style500?.used==='A'&&a.style500.reason?{act:a.act,r:a.act==='play'?pool138[a.index].ranks.slice().sort().join():''}:null
          ms189=ms;last='';track450(a.study450);track460(a.study460);track470(a.study470)
          const result={act:a.act,index:a.index,cand:a.act==='play'?st.candidates[a.index]:undefined,
            stage:String(a.stage||'base').slice(0,48),src:'cloud',score:Number.isFinite(a.score)?a.score:0,
            reason:'[V8] '+String(a.reason||'').slice(0,180),advice:{real150:Number.isFinite(a.value)?a.value:null,review180:a.review180||null}}
          done(result,{selected:'V8',used:'V8',why:'',cloud:{revision:a.revision,mode500:s.mode500,style500:a.style500,study500:a.study500,study490:a.study490,study480:a.study480,study470:a.study470,study460:a.study460,study450:a.study450,study440:a.study440,study430:a.study430,study420:a.study420,study370:a.study370,ms,retry358,cause358,budget358:a.stage==='budget358'}})
        }})}catch(_){miss('transport')}
      }
      issue358()
    }catch(_){miss('transport')}
  }

  function dispatch(st,done){
    stop107()
    return cloud(st,done)
  }
  return {request:dispatch,mode:function(){return mode},set:set,summary:summary,accepted:accepted,settle:settle,
    clear:function(){rec=blank();ms189=null;save()},reset:function(){stop107();serial++;roundMask=0},cancel:function(){stop107();serial++},
    results:function(){return JSON.parse(JSON.stringify(rec))}}
})();



  var HINT_WAIT = 2600;     // hint 往返上限（服务端 2.5s 超时，留 100ms 余量）
  var THINK_MIN = 420;      // 拟人思考延迟下限
  var THINK_MAX = 1150;     // 上限
  var RETRY_MAX = 8;        // 连续“条件未就绪”重试上限，超过才判失败

  var host = null;
  var active = false;       // 当前是否接管
  /* 用户是否点了「AI 托管」。默认 false —— 手动匹配进牌桌、自己打，绝不能被接管。
   * 这是唯一的开关源：start() 置真，stop() 置假，newRound() 只在它为真时才续管。 */
  var enabled = false;
  var busyUntil = 0;
  var hintWait = null;
  var fails = 0;
  var stats = { plays: 0, passes: 0, fails: 0, hints: 0, fallback: 0, decisions: 0 };

  /* ---------------- 「不抢地主」偏好（0.3.89） ----------------
   *
   * 用户反馈：地主胜率明显低于农民。线上如此，离线 sim 也一样 —— 所以这不是 bug，
   * 是「叫分判据按牌力选人，而不是按 policy 打得好不好选人」的必然结果
   * （0.3.84 的叫分 A/B 已经实测过：判据挑出来的地主牌更强，但胜率反而更低）。
   * 与其再赌一次阈值，不如把选择权交给用户：只当农民。
   *
   * 两条约束：
   *   1. 判据照算。日志里仍然打印强度，只是不叫 —— 用户能看到「这手牌本该叫」，
   *      而不是被静默改写。所以拦的是 grab 结果，不动 strength。
   *   2. 落 localStorage。这是偏好不是本局状态：刷新页面、换桌、重进大厅都该保持。
   *      存储被禁（隐私模式）时降级成「只在内存里记」，绝不抛错。
   */
  var NOGRAB_KEY = 'xcPokerNoGrab.v1';
  var noGrab = loadNoGrab();

  function loadNoGrab() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return false;
      return localStorage.getItem(NOGRAB_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function saveNoGrab() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return false;
      localStorage.setItem(NOGRAB_KEY, noGrab ? '1' : '0');
      return true;
    } catch (e) {
      return false;
    }
  }

  function setNoGrab(v) {
    noGrab = !!v;
    saveNoGrab();
    return noGrab;
  }

  /* ---------------- 本机战绩（落 localStorage） ----------------
   *
   * 在此之前，线上表现只有「离线 sim 胜率」一个 ground truth ——
   * 调参只能靠 2000 局模拟，真实对局打得好不好完全看不见。
   * 这里只记能直接指导优化的四项，别贪多：
   *   局数 / 胜负（分地主、农民）、技能选牌没勾全的次数、卡住次数
   *
   * 三条约束：
   *   1. 绝不抛错。localStorage 可能被隐私模式禁用、被配额写满，任何异常都必须
   *      降级成「只在内存里记」，不能让战绩统计把接管搞挂。
   *   2. 记「这台机器打的局」：AI 接管过（stats.decisions > 0）或者服务端托管在打
   *      （本局见过 v.trustee）。纯手动局仍然不记 —— 手打的胜率混进来会污染 AI 战绩。
   *      0.3.88 之前只认 stats.decisions，于是「只开托管、没开 AI 接管」一局都没统计。
   *   3. 键名带版本（v1），以后结构变了直接换键，不做迁移。
   */
  var REC_KEY = 'xcPokerRecord.v1';
  var rec = loadRec();

  function blankRec() {
    return {
      v: 1, rounds: 0,
      landlord: { w: 0, t: 0 }, farmer: { w: 0, t: 0 },
      byAi: 0, byTrustee: 0,
      /* 分来源的胜负：托管明显弱于我们的 AI，混在一个胜率里会让人以为 AI 退步了。
       * byAi/byTrustee 是来源局数（0.3.88 就在），ai/tr 是各自的胜负。 */
      ai: { w: 0, t: 0 }, tr: { w: 0, t: 0 },
      skillFail: 0, stuck: 0, fails: 0,
      since: now(), at: 0
    };
  }

  /* 外部数据一律当不可信：字段缺、类型错、负数全按 0 处理 */
  function num(o) { var n = Number(o); return isFinite(n) && n > 0 ? Math.floor(n) : 0; }

  function normalize(raw) {
    var o = blankRec();
    if (!raw || typeof raw !== 'object') return o;
    o.rounds = num(raw.rounds);
    o.landlord = { w: num(raw.landlord && raw.landlord.w), t: num(raw.landlord && raw.landlord.t) };
    o.farmer = { w: num(raw.farmer && raw.farmer.w), t: num(raw.farmer && raw.farmer.t) };
    o.skillFail = num(raw.skillFail);
    o.stuck = num(raw.stuck);
    o.fails = num(raw.fails);
    o.byAi = num(raw.byAi);
    o.byTrustee = num(raw.byTrustee);
    /* 老数据没有这两个子结构（0.3.89 及以前只存了 byAi/byTrustee 局数）：
     * 缺就按 0 处理 —— 分来源胜率会从这一版开始重新累计，累计局数不受影响。 */
    o.ai = { w: num(raw.ai && raw.ai.w), t: num(raw.ai && raw.ai.t) };
    o.tr = { w: num(raw.tr && raw.tr.w), t: num(raw.tr && raw.tr.t) };
    o.since = num(raw.since) || now();
    o.at = num(raw.at);
    // 胜局不可能多于总局，脏数据夹回来
    if (o.landlord.w > o.landlord.t) o.landlord.w = o.landlord.t;
    if (o.farmer.w > o.farmer.t) o.farmer.w = o.farmer.t;
    if (o.ai.w > o.ai.t) o.ai.w = o.ai.t;
    if (o.tr.w > o.tr.t) o.tr.w = o.tr.t;
    return o;
  }

  function loadRec() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return blankRec();
      var raw = localStorage.getItem(REC_KEY);
      if (!raw) return blankRec();
      return normalize(JSON.parse(raw));
    } catch (e) {
      return blankRec();            // 存储被禁 / JSON 坏了：从头记，不报错
    }
  }

  function saveRec() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return false;
      rec.at = now();
      localStorage.setItem(REC_KEY, JSON.stringify(rec));
      return true;
    } catch (e) {
      return false;                 // 写满/被禁：内存里还有，面板照样能看
    }
  }

  /* side: 'landlord' | 'farmer'；src: 'ai' | 'trustee'（谁打的这局，只做诊断分组）
   * 这里不再判「有没有接管过」—— 该不该记由 settle 统一把关（AI 看 decisions、托管看 sawTrustee）。 */
  function recordRound(side, won, src) {
    if (side !== 'landlord' && side !== 'farmer') return false;
    var bin = src === 'trustee' ? rec.tr : rec.ai;
    rec.rounds++;
    rec[side].t++;
    bin.t++;
    if (won) { rec[side].w++; bin.w++; }
    if (src === 'trustee') rec.byTrustee++; else rec.byAi++;
    saveRec();
    return true;
  }

  function recordSkillFail() { rec.skillFail++; saveRec(); }
  function recordStuck() { rec.stuck++; saveRec(); }
  function clearRec() { ai104.clear(); rec = blankRec(); saveRec(); return true; }

  /* 面板直接消费这个结构，格式化交给 UI 层（免得这里依赖 Intl 可用性） */
  function recordView() {
    var l = rec.landlord, f = rec.farmer;
    function rt(b) { return b.t ? b.w / b.t : null; }
    return {
      rounds: rec.rounds, landlord: l, farmer: f,
      byAi: rec.byAi, byTrustee: rec.byTrustee,
      ai: rec.ai, tr: rec.tr,
      skillFail: rec.skillFail, stuck: rec.stuck, fails: rec.fails,
      since: rec.since, at: rec.at,
      rate: {
        landlord: l.t ? l.w / l.t : null,
        farmer: f.t ? f.w / f.t : null,
        all: (l.t + f.t) ? (l.w + f.w) / (l.t + f.t) : null,
        ai: rt(rec.ai),
        trustee: rt(rec.tr)
      },
      persisted: !!(typeof localStorage !== 'undefined' && localStorage)
    };
  }

  var ticker = null;
  var lastActAt = 0;
  var attachToken = 0;      // 换牌桌/换实例后，旧回调必须失效
  var retry = 0;            // 条件未就绪的连续计数
  var lastDecKey = null;    // 已处理过的 decision key，避免重复提交
  var lastDecAt = 0;        // 同一 key 超过 6s 允许重试，防止一次提交失败后永久卡住
  var clearAt231=0;
  var trusteeClearTries = 0;     // 本局尝试关掉服务端托管的次数（AI 要接管就得先把它关了）
  var stuckAt = 0;               // 轮到我但插件不给提示的起始时刻
  var stuckLogged = false;
  var lastDecision = '';    // 诊断用：最近一次决策记录
  var skillRetry = 0;       // 技能提交失败的重试计数（限次，避免原地刷屏）
  var mem = MEM ? MEM.create() : null;   // 记牌 2.0：跨 tick 累积的未见牌账本
  var settled = true;       // 本局结果是否已回填到 trace（防重复回填）
  let prior430=null,exposure430=null,called434=false,exposure440=null,exposure450=null,exposure460=null,exposure470=null
  let cohort310=Math.floor(Math.random()*10000),seq303=0
  function manual303(){
   try{for(const r of host?.getTransport?.()?.drain303?.()||[])TR?.event?.(r)}catch{}
  }
  function receipt303(sid,p,status){
   try{
    p.rid303??=++seq303
    TR?.event?.({k:'receipt303',pkg:'0.3.500',channel:'auto',sid,rid:p.rid303,status,elapsed:now()-p.time})
   }catch{}
  }
  var roundOver = false;    // 本局是否已结算完（结算画面上停止落回放，防脏记录）
  var live = false;         // 只观察通道：本局确实发过牌（至少一家 ≥15 张）
  var sawTrustee = false;   // 本局见过服务端托管 → 结算时算「托管打的局」
  var watchTicker = null;   // 只观察通道的定时器，与 AI 的 ticker 完全独立
  var watchDead = 0;        // 连续拿不到 view 的次数（旧 scope 的空转定时器据此自停）

  function now() { return Date.now(); }
  function log(m) { try { host && host.log && host.log('[接管] ' + m); } catch (e) {} }
  function status(m) { try { host && host.status && host.status(m); } catch (e) {} }

  var press160=null
  function pressed160(v){
    const plays=(v.history||[]).filter(x=>x.type==='play')
    const last=plays[plays.length-1], prev=plays[plays.length-2]
    if(last&&last.seat===v.selfSeat&&prev&&prev.seat!==v.selfSeat){
      const hist=v.history||[]
      if(hist.slice(hist.lastIndexOf(prev)+1,hist.lastIndexOf(last)).filter(e=>e.type==='pass').length>=2)return null
      return prev.seat
    }
    if(press160&&press160.me===v.selfSeat&&Date.now()-press160.at<10000)return press160.seat
    return null
  }
  function enemy160(v,id){
    const me=roleOf(v,v.selfSeat),r=roleOf(v,id)
    return (me===1&&r===3)||(me===3&&r===1)
  }
  function attach(h) {draft275=null;press160=null; sent200=exchange200=gen200="";pending230=null;qixiWait230=null;permit460=null;settle431=null;menu230.clear();seen3.clear();observed188.clear();pending188.clear();returned180.clear();qixi180.clear();attempts358=0;used151.clear();ku242=null;refresh253=null;fresh159=false;empty159=0;ai104.reset();
    host = h; attachToken++; active = false; hintWait = null;
    retry = 0; lastDecKey = null; lastDecAt = 0; clearAt231=0;
    stuckAt = 0; stuckLogged = false; skillRetry = 0;
    trusteeClearTries = 0;
    settled = true; live = false; sawTrustee = false;
    if (mem) MEM.reset(mem);          // 换牌桌 = 换牌局，旧账本必须清零
    /* 只观察通道：换桌时重建，旧桌的定时器必须先清掉（否则换一次桌多一个） */
    if (watchTicker) { clearInterval(watchTicker); watchTicker = null; }
    watchDead = 0;manual303();
    watchTicker = setInterval(watchTick, 1500);
    if (watchTicker && watchTicker.unref) watchTicker.unref();   // Node 单测里别让它吊住进程
    /* enabled 故意不清：用户点过 AI 托管后换桌，意图应该延续。
     * 已经预设过的，进桌就接上当前局（开局事件可能已经错过）。 */
    if (enabled && takeover()) {
      if (!ticker) ticker = setInterval(tick, 180);
      active = true;
      busyUntil = 0;
      hintWait = null;
      retry = 0;
    }
  }

  function takeover() { return enabled; }

  function start() {
    profile150()
    /* 用户点了「AI 接管」= 显式意图，先记下来。大厅里点也生效（attach 后自动接上）。
     * 同时把熔断计数清零：熔断是给「无人值守」用的保险，手动再点一次就是一次复位，
     * 否则连续两局失败之后按钮会永久点不动，用户只能刷新页面。 */
    enabled = true;
    fails = 0;
    clearAt231=0;
    if (!host) return true;            // 还没进牌桌：attach 后自动接上
    if (!ticker) ticker = setInterval(tick, 180);
    if (active) return true;           // 事件会反复调 start，不能重置防重锁
    active = true;
    busyUntil = 0;
    hintWait = null;
    retry = 0;
    log('接管启动');
    return true;
  }

  function stop() { ai104.cancel(); attachToken++;
    enabled = false;                  // 关掉才会在下一局真正放手
    active = false;
    hintWait = null;
    if (ticker) { clearInterval(ticker); ticker = null; }
    trusteeClearTries=0;clearAt231=0;pending230=null
  }

  function reset() {
    stop();
    busyUntil = 0;
    fails = 0;
    retry = 0;
    clearAt231=0;
    lastDecKey = null;
    skillRetry = 0;
    trusteeClearTries = 0;
    live = false; sawTrustee = false; settled = true;
    if (mem) MEM.reset(mem);
    stats = { plays: 0, passes: 0, fails: 0, hints: 0, fallback: 0, decisions: 0 };
  }

  let ticket281=null
  function newRound() {start500();confirmed480=null;permit460=exposure460=exposure470=settle431=null;exposure450=null;prior430=exposure430=settle431=exposure440=null;called434=false;cohort310=Math.floor(Math.random()*10000);stop294=false;refused289.clear();ticket281=null;draft275=null; ai104.reset(); attachToken++;
    // 每局开始清零防重锁；fails 不重置，靠成功出牌来消
    busyUntil = 0;
    hintWait = null;
    retry = 0;
    lastDecKey = null;
    lastDecAt = 0;
    clearAt231=0;
    stuckAt = 0;
    stuckLogged = false;
    skillRetry = 0;
    trusteeClearTries = 0;
    settled = false;
    live = false; sawTrustee = false;   // 新局重判：谁在打、发没发牌
    if (mem) MEM.reset(mem);          // 新一局重新开账
    profile150()
    sent200=exchange200=gen200="";pending230=null;qixiWait230=null;permit460=null;settle431=null;menu230.clear();seen3.clear();observed188.clear();pending188.clear();returned180.clear();qixi180.clear();attempts358=0;used151.clear();ku242=null;refresh253=null;fresh159=false;empty159=0
    if (TR) { try { TR.beginRound(); } catch (e) {} }
    roundOver = false;                 // 新局重新开始记回放
    /* 只续管已经点过 AI 托管的人。以前这里无条件 active=true，
     * 结果手动匹配自己打也会被接管。 */
    if (enabled && takeover()) active = true;
  }

  /* 局结束：按座位余量判谁走完，回填本局所有决策记录的结果。
   * view 里没有 winner 字段，只能从 seats[].count===0 反推，role===1 是地主。 */
  function settle(v) {
    if(v)reconcile230(v)
    if (settled) return;
    settled = true;
    var seats = (v && v.seats) || [], ld = null, zero = null, myRole = null, i;
    for (i = 0; i < seats.length; i++) {
      var s = seats[i];
      if (!s) continue;
      if (s.role === 1) ld = s.id;
      if (s.count === 0) zero = s.id;
      if (s.id === v.selfSeat) myRole = s.role;
    }
    var who = (zero != null && ld != null) ? (zero === ld ? 'L' : 'F') : '';
    /* 本机战绩：只看我这边的输赢。role 只认 1(地主)/3(农民)，拿不到角色就不记。
     * 两种局都算 —— AI 接管过的（stats.decisions>0）、只开托管让服务端打的（sawTrustee）。
     * 两者都没有 = 进桌时撞上上一局的收尾画面，记了就是一条空局。 */
    if (who && (myRole === 1 || myRole === 3) && (stats.decisions || sawTrustee)) {
      recordRound(myRole === 1 ? 'landlord' : 'farmer',
        myRole === 1 ? who === 'L' : who === 'F',
        stats.decisions ? 'ai' : 'trustee');
    }
    if(TR&&who)try{
      const bid=TR.all().find(x=>x.r===TR.round()&&x.k==='bid144'&&x.sent==='accepted')
      const beans=seats.find(t=>t.id===v.selfSeat)?.beans
      if(bid){bid.beans240=Number.isSafeInteger(beans)?beans:null;bid.rate240=Number.isFinite(v.rate)&&v.rate>0?v.rate:null;bid.finalRole240=myRole}
    }catch(_){}
    if(confirmed480)confirmed480.rate=Number.isInteger(v.rate)&&v.rate>0?v.rate:null
    ai104.cancel(); attachToken++; ai104.settle(who,myRole); sawTrustee = false;               // 本局结束，下局重新判是谁在打
    if (!TR) return;
    try { TR.outcome(who); } catch (e) {}
    /* 0.3.96：局结束就停记。结算画面上宿主仍会反复喂同一个决策，
     * 12-14 的 3738 条里有 89 条「领出 pass、nc=0」全是这种残留
     * （cn[s]=3 却 out='L' 自相矛盾），其中一局同状态重复 74 次。
     * 用本地开关而不是 TR.setEnabled —— 后者会被「没走 newRound 的局」永久关掉。 */
    current500=null;roundOver = true;
    /* 0.3.95：上报必须放在 outcome 之后 —— 它要把 out 字段回填给本局每一行，
     * 上报的就是这个「带结果」的版本。失败只吞在自己的定时器里，不碰 fail()。 */
    try { reportRound(who, myRole); } catch (e) {}
  }

  /* ---------------- 状态映射 ---------------- */

  /* card_id -> rank 优先查手牌表（最准），查不到才用 id 解码 */
  function rankTable(v) {
    var m = {};
    if (v && v.hand) {
      for (var i = 0; i < v.hand.length; i++) {
        var c = v.hand[i];
        if (c && c.id != null) m[c.id] = typeof c.rank === 'number' ? c.rank : E.cardRank(c.id);
      }
    }
    return m;
  }

  function ranksOf(ids, wildRanks, byId) {
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var w = 0;
      try { w = wildRanks && wildRanks.get ? wildRanks.get(id) : 0; } catch (e) {}
      if (w >= 3 && w <= 15) { out.push(w); continue; }
      if (byId && byId[id] != null) { out.push(byId[id]); continue; }
      out.push(E.cardRank(id));
    }
    return out;
  }

  function handRanks(hand) {
    var out = [];
    if (!hand) return out;
    for (var i = 0; i < hand.length; i++) {
      var c = hand[i];
      out.push(c && typeof c.rank === 'number' ? c.rank : E.cardRank(c && c.id));
    }
    return out;
  }

  function passCaps112(v){
    var caps=[18,18,18],last=0,leader=-1,passes=0,eligible=[false,false,false]
    for(var a of (v.history||[])){
      if(!a)continue
      var t=a.seat
      if(!Number.isInteger(t)||t<0||t>2)continue
      if(['gain','discard','stash'].includes(a.type)){
        caps[t]=18;eligible[t]=false
        if(a.origin==='hand'&&Number.isInteger(a.from)){caps[a.from]=18;eligible[a.from]=false}
        continue
      }
      if(a.type&&a.type!=='play'&&a.type!=='pass')continue
      if(a.type==='pass'||a.count===0){
        if(last&&leader!==t&&(a.remaining===1||a.remaining==null)){
          caps[t]=Math.min(caps[t],last);eligible[t]=true
        }else if(a.remaining!==1){caps[t]=18;eligible[t]=false}
        if(++passes>=2)last=0
      }else{
        passes=0;leader=t;caps[t]=18;eligible[t]=false
        last=a.count===1&&a.cards&&a.cards.length===1?handRanks(a.cards)[0]:0
      }
    }
    return caps.map(function(x,i){
      var seat=(v.seats||[]).find(function(o){return o.id===i})
      return eligible[i]&&(!seat||seat.count===1)&&Number.isInteger(x)&&x>=3&&x<=17?x:18
    })
  }
  function history460(v,l){
    const a=(v.history||[]).slice(-16),t=a.filter(t=>t.seat===l&&['gain','play','pass'].includes(t.type))
    const z=t.at(-1),y=t.at(-2),last=a.filter(t=>t.type==='play').at(-1)
    const k=handRanks(last?.cards||[])
    return {keji460:!!(z?.type==='gain'&&z.count===1&&y?.type==='pass'&&y.remaining===1),
      afterRocket460:!!(last?.seat===v.selfSeat&&k.length===2&&k.includes(16)&&k.includes(17))}
  }
  function buildState(v) {
    var counts = {}, landlordSeat = null, i;
    // 先记账：history 增量消费 + 与座位余量对账，然后才让策略层看
    if (mem) { try { MEM.observe(mem, v); } catch (e) {} }
    for (i = 0; i < v.seats.length; i++) {
      var s = v.seats[i];
      counts[s.id] = typeof s.count === 'number' ? s.count : 0;
      if (s.role === 1) landlordSeat = s.id;
    }
    if (landlordSeat == null) landlordSeat = v.selfSeat;   // 兜底，避免把自己当农民

    /* 明牌：服务端 visibleHand（明牌/乱朝/突袭，以及剩一张时的明牌）。
     * 政策层靠它判断「下家地主一手能不能走完」，搜索靠它固定抽样 ——
     * 没有这一项时，地主剩一张小王会被当成随便一张小牌，过牌就把局送了。 */
    var known = {};
    for (i = 0; i < v.seats.length; i++) {
      var ks = v.seats[i];
      if (!ks || ks.id === v.selfSeat) continue;
      var vh = ks.visibleHand;
      if (!vh || !vh.length) continue;
      var kr = handRanks(vh);
      if (kr.length) known[ks.id] = kr;
    }

    var played = [];
    if (v.played) {
      for (i = 0; i < v.played.length; i++) {
        var row = v.played[i];
        if (row && row.cards) for (var j = 0; j < row.cards.length; j++) played.push(handRanks([row.cards[j]])[0]);
      }
    }

    var lp = v.lastPlay && v.lastPlay.cards ? v.lastPlay.cards : null;
    const recovered=restore295(v),original231=recovered?.ranks
    return {
      selfSeat: v.selfSeat,
      landlordSeat: landlordSeat,
      ...history460(v,landlordSeat),hand: handRanks(v.hand),passCaps112:passCaps112(v),
      lastPlay: original231||(lp ? handRanks(lp) : []),restored231:!!original231,
      returned295:!!recovered?.returned,lastSeat: recovered?.seat??v.lastPlay?.seat??null,
      counts: counts,
      known: known,
      played: played,
      bottom: handRanks(v.bottom),
      candidates: [],
      canPass: v.canPass === true,
      mem: mem ? MEM.snapshot(mem) : null
    };
  }

  /* 本地兜底走法：只在 hint 完全不可用时用；有 wild 牌则不冒险 */
  function localCandidates(v, st) {
    if (!v.hand || !v.hand.length) return [];
    for (var i = 0; i < v.hand.length; i++) if (v.hand[i].wild || v.hand[i].wildSkill) return [];
    var lastInfo = st.lastPlay.length ? E.classify(st.lastPlay) : null;
    if (st.lastPlay.length && !lastInfo) return [];
    var moves = M.genMoves(st.hand, lastInfo);
    var out = [];
    for (var k = 0; k < moves.length; k++) {
      var ids = pickIds(v.hand, moves[k].ranks);
      if (!ids) continue;
      out.push({ ids: ids, ranks: moves[k].ranks, local: true });
    }
    return out;
  }

  function pickIds(hand, ranks) {
    var pool = hand.slice(), ids = [];
    for (var i = 0; i < ranks.length; i++) {
      var idx = -1;
      for (var j = 0; j < pool.length; j++) if (pool[j].rank === ranks[i]) { idx = j; break; }
      if (idx < 0) return null;
      ids.push(pool[idx].id);
      pool.splice(idx, 1);
    }
    return ids;
  }

  /* ---------------- 出牌 ---------------- */

  var fresh159=false,empty159=0,used151=new Set()
  function skillList151(v){
    return (v.skills||[]).map(s=>({id:s.id,name:s.name||s.label,on:s.enabled===true,left:s.remaining}))
  }
  function jieming220(E,v,options=null){
 const me=v.selfSeat,seats=v.seats||[],ld=seats.find(t=>t.role===1)?.id
 const h=(v.hand||[]).map(c=>c.rank),n=h.length
 const legal=i=>!options||options.some(o=>o.id===i&&o.enabled!==false)
 const foes=seats.filter(t=>t.id!==me&&(me===ld||t.id===ld)&&t.count>0).sort((x,y)=>x.count-y.count)
 if(ld==null||!foes.length||!n)return null
 const last=v.lastPlay?.cards?.map(c=>c.rank)||[]
 const whole=E.classify(h)
 if(!options&&whole&&(!last.length||E.beats(whole,E.classify(last))))return null
 const f=foes.find(t=>legal(t.id)&&t.count<5)
 const sk=v.skills?.find(t=>t.id===44)
 if(sk?.remaining===0)return null
 if(f&&f.count<=3)return {target:f.id,reason220:'敌方临近出完，补至五张'}
 if(!options&&!last.length&&h.includes(16)&&h.includes(17)&&E.classify(h.filter(k=>k<16)))return null
 // Only contest the enemy who just overtook a live trick. No speculative targets.
 const press=v.press220||pressure220(v)
 const t=foes.find(t=>t.id===press?.seat&&t.count>=6&&t.count<=10&&legal(t.id))
 if(t&&Array.isArray(press.ranks)&&press.ranks.length<=32&&press.ranks.every(k=>Number.isInteger(k)&&k>=3&&k<=17)){
  const info=E.classify(press.ranks),bomb=info&&E.isBomb(info)
  const high=info&&info.main>=14&&['single','pair','triple','triple1','triple2'].includes(info.t)
  const known=Array.isArray(t.visibleHand)?t.visibleHand.map(c=>c?.rank).filter(k=>Number.isInteger(k)&&k>=3&&k<=17):[]
  const exposed=known.some(k=>known.filter(x=>x===k).length>=3)||known.includes(16)&&known.includes(17)
  const runs=known.length>=5&&!!E.classify(known)
  const structured=exposed||runs
  const scattered=known.length===t.count&&E.splitHand(known.slice()).length>=4&&!structured
  const cap=bomb?9:info?.main>=15?(n<=3?9:8):7
  if((bomb||high)&&!scattered&&(t.count<=cap||structured)){
   return {target:t.id,reason220:bomb?'敌方炸弹夺权，破坏余牌':'敌方高牌夺权，破坏余牌',pressure220:bomb?'bomb':'high',count220:t.count}
  }
 }
 if(legal(me)&&n>=7&&n<=10&&!whole&&h.every(k=>Number.isInteger(k)&&k>=3&&k<=17)&&!v.hand.some(c=>c.wild||c.wildSkill||c.locked||c.disabled)){
  const copies=k=>h.filter(j=>j===k).length
  const before=E.splitHand(h).length
  if(before>=4&&!h.some(k=>copies(k)>=4)&&!(h.includes(16)&&h.includes(17))){
   let trials=0,total=0,loss=0
   const cache=new Map()
   function visit(i,a){
    if(a.length===5){
     const key=a.join()
     if(!cache.has(key))cache.set(key,E.splitHand(a.slice()).length)
     total+=cache.get(key);trials++
     loss+=h.filter(k=>k>=15).length-a.filter(k=>k>=15).length
     return
    }
    for(let j=i;j<=n-5+a.length;j++)visit(j+1,a.concat(h[j]))
   }
   visit(0,[])
   const delta=before-(total+.85*loss)/trials
   if(delta>=(sk?.remaining===1?1.45:1.05))return {target:me,reason220:'随机减至五张',trials220:trials,gain220:+delta.toFixed(2)}
  }
 }
 if(f&&f.count===4&&(sk?.remaining>1||n>5||options&&n<=2))return {target:f.id,reason220:'敌方四张，增加一张延缓收尾'}
 return null
}
function pressure220(v){
 const hist=(v.history||[]).filter(x=>x.type==='play'||x.type==='pass').slice(-6)
 let i=hist.length-1
 while(i>=0&&hist[i].type==='pass')i--
 if(i<1||hist.length-1-i>=2)return null
 const x=hist[i]
 let j=i-1
 while(j>=0&&hist[j].type==='pass')j--
 if(j<0||i-j>2||hist[j].seat===x.seat||x.seat===v.selfSeat)return null
 if(v.lastPlay?.cards?.length&&v.lastPlay.seat!==x.seat)return null
 const ranks=(x.cards||[]).map(c=>c.rank)
 if(!ranks.length)return null
 return {seat:x.seat,ranks}
}
  function plan151(v,phase,res){
    if(!v||v.pending||v.decision||v.leaving||v.ended||v.trustee||v.trusteePending||v.turnSeat!==v.selfSeat||!v.hand?.length)return
    
    const tactical=special180(v,phase,res);if(tactical)return tactical
    const skill=skillList151(v).find(s=>s.on&&s.left!==0&&[1,3,5,7,10,13,18,20,21,22,24,25,34,42,44,47].includes(s.id))
    if(!skill)return
    const id=skill.id,me=v.selfSeat,ld=v.seats.find(s=>s.role===1)?.id
    if(ld==null)return
    const enemy=t=>t!==me&&(me===ld||ld===t)
    const foes=v.seats.filter(t=>enemy(t.id)&&t.count>0).sort((a,b)=>a.count-b.count)
    if(!foes.length)return
    const h=v.hand,r=handRanks(h),cnt=E.countMap(r),n=r.length
    const prev=v.lastPlay?.cards||[],lp=handRanks(prev),free=!lp.length,last=free?null:E.classify(lp)
    const ally=!free&&!enemy(v.lastPlay.seat)
    const clean=c=>c&&!c.disabled&&!c.wild&&!c.wildSkill&&!c.locked&&c.id!=null
    const move=res?.act==='play'?res.cand:null
    if(move?.ids?.length===n)return
    const base={id,name:skill.name,phase,cards:[],key:key180(v,id)}
    if(used151.has(base.key))return
    function pick(cards=[],extra={}){return {...base,cards:cards.map(c=>c.id),ranks:cards.map(c=>c.rank),...extra}}
    const threat=foes[0].count<=2
    if(phase==='before'){
      if(free&&cnt[16]&&cnt[17]&&E.classify(r.filter(k=>k!==16&&k!==17)))return
      if((free||last&&E.beats(E.classify(r),last))&&E.classify(r))return
      if([1,7].includes(id)&&n>1){
        const target=foes.find(t=>id!==8||t.count>=4)
        if(!target||id===1&&!free)return
        const pool=(id===7?h:h.slice(0,Math.floor(n/2))).filter(c=>clean(c)&&c.rank<15&&cnt[c.rank]===1)
        const cost=c=>E.splitHand(h.filter(x=>x.id!==c.id).map(x=>x.rank)).length
        const c=pool.sort((a,b)=>cost(a)-cost(b)||a.rank-b.rank)[0]
        if(!c||cost(c)>E.splitHand(r).length||id!==8&&c.rank>=12)return
        if(id===7&&cost(c)>=E.splitHand(r).length)return
        return pick([c],id===7?{}:{target:target.id})
      }
      if(id===25&&n>=3){
        const values=Object.keys(cnt).map(Number).filter(k=>k<=15)
        const single=values.filter(k=>cnt[k]===1).length
        const upgrades=values.filter(k=>cnt[k]===1||cnt[k]===2)
        const gain=w=>{
          const candidates=upgrades.filter(k=>cnt[k]===w)
          if(!candidates.length)return -Infinity
          const steps=E.splitHand(r).length
          return candidates.reduce((sum,k)=>{
            const next=r.concat(k)
            return sum+(E.classify(next)?6:steps-E.splitHand(next).length)+(k>=13 ? 0.4:0)
          },0)/candidates.length
        }
        const one=gain(1),two=gain(2)
        if(Math.max(one,two)>=1)return pick([],{option:one>=two?1:2})
        if(Math.max(one,two)<0)return
        if(single>=2||single&&threat)return pick([],{option:1})
        if(values.some(k=>cnt[k]===2)&&n>=5)return pick([],{option:2})
      }
      if(id===22){
        const t=foes.filter(t=>t.count>=2).sort((a,b)=>{
          const priority=t=>t.count-(t.count<=5?6:0)-((v.public188||[]).find(x=>x.seat===t.id)?.skills?.some(k=>[5,8,18,21,24,34,44].includes(k[0])&&k[1]!==0)?3:0)
          return priority(a)-priority(b)
        })[0]
        if(t)return pick([],{target:t.id})
      }
      if(id===44){
        const plan=jieming220(E,v)
        if(plan)return pick([],plan)
      }
      if(id===42&&n>=3&&h.some(c=>clean(c)&&c.rank<16))return pick([],{menu:'copy'})
      if(id===47&&n>=4&&h.some(c=>clean(c)&&c.rank<12&&cnt[c.rank]===1))return pick([],{menu:'exchange'})
      if(id===3&&n>=7){
        const t=foes.slice().reverse().find(t=>!seen3.has(t.id))
        if(t)return pick([],{target:t.id})
      }
      if(id===10){
        const rep=again242(v)
        if(rep>=0&&draw242(E,v,rep))return pick()
        return
      }
      if(id===20&&n>=8&&E.splitHand(r).length>=5)return pick()
      return
    }
    if(ally||!free&&!last)return
    if(id===21||id===34){
      const width=id===21?1:2,boost=width===1?8:6
      if(!free&&(lp.length!==width||new Set(lp).size!==1))return
      if(free&&move?.ranks.length!==width)return
      if(move&&move.ranks.length!==width&&(!E.isBomb(E.classify(move.ranks))||free))return
      const groups=[]
      for(let rank=3;rank<14;rank++){
        const cards=h.filter(c=>clean(c)&&c.rank===rank)
        if(cards.length!==width||cnt[rank]!==width)continue
        const power=Math.min(14,rank+boost)
        if(!free&&power<=Math.max(...lp))continue
        const rest=h.filter(c=>c.rank!==rank).map(c=>c.rank)
        const shape=E.splitHand(rest).length
        if(!free&&!threat&&!move&&shape>E.splitHand(r).length)continue
        if(free&&move.ranks[0]!==rank&&!(move.ranks[0]>=14&&power===14&&shape<E.splitHand(r).length))continue
        groups.push({cards,cost:shape*20+rank-power*.55})
      }
      if(groups.length)return pick(groups.sort((a,b)=>a.cost-b.cost)[0].cards)
    }
    if(id===5&&move&&move.ranks.length>=1&&move.ranks.length<n&&!E.isBomb(E.classify(move.ranks))&&
       (threat||move.ranks.length>=3||E.classify(h.filter(c=>!move.ids.includes(c.id)).map(c=>c.rank))||free&&n<=8)&&move.ranks.every(k=>k<16)){
      let cards=move.ids.map(i=>h.find(c=>c.id===i))
      if(cards.every(clean))return pick(cards)
    }
    if(id===13||id===24){
      if(id===24&&free)return
      const alts=M.genMoves(r,last,{lianying:id===13,qimou:id===24}).filter(a=>a.via===id)
      const choices=alts.filter(a=>a.ranks.length===n||!move||E.isBomb(E.classify(move.ranks))||a.ranks.length>=move.ranks.length&&a.info.main<Math.max(...move.ranks))
      for(let a of choices.sort((x,y)=>x.info.main-y.info.main)){
        if(a.ranks.some(k=>cnt[k]>=4)||id===24&&a.ranks.some(k=>k>=16))continue
        const ids=pickIds(h,a.ranks),cards=ids?.map(i=>h.find(c=>c.id===i))
        if(cards?.every(clean))return pick(cards)
      }
    }
    if(id===18&&move&&!E.isBomb(E.classify(move.ranks))&&move.ranks.length<=2&&move.ranks.every(k=>k>=15)&&n>=6&&!free){
      const cards=move.ids.map(i=>h.find(c=>c.id===i))
      if(cards.every(clean))return pick(cards)
    }
  }
  function menu244(v){
    const cache=new Map(),stop=now()+8
    const lp=handRanks(v.lastPlay?.cards||[]),prev=lp.length?E.classify(lp):null
    return h=>{
      if(h.length>11||lp.length&&!prev)return 0
      const id=h.slice().sort((a,b)=>a-b).join()
      if(cache.has(id))return cache.get(id)
      if(now()>stop)return 0
      const whole=E.classify(h)
      if(whole&&(!prev||E.beats(whole,prev)))return 140
      let best=0
      for(const m of M.genMoves(h,prev)){
        const rest=h.slice()
        for(const k of m.ranks)rest.splice(rest.indexOf(k),1)
        if(!rest.length||!E.classify(rest))continue
        best=Math.max(best,E.isBomb(E.classify(m.ranks))?60:16)
      }
      cache.set(id,best)
      return best
    }
  }
  function liveQixi321(v,target){
    try{
      const live=host.getView()
      return !!side351(live)?.foes.some(x=>x.id===target)&&live.selfSeat===v.selfSeat&&hand200(live)===hand200(v)&&motion230(v)===motion230(live)&&live.lastPlay?.seat===v.lastPlay?.seat&&hand200({hand:v.lastPlay?.cards})===hand200({hand:live.lastPlay?.cards})&&!live.ended&&!live.leaving&&!live.trustee&&!live.trusteePending
    }catch{return false}
  }
  function trigger151(v,phase,res,entry){
    if(!host?.activateSkill||!['V3','V8'].includes(ai104.mode()))return false
    let p
    try{
      p=answer166?.kind===phase?answer166.plan:plan151(v,phase,res)
      if(phase==='before'&&v.skills?.some(t=>t.id===8&&t.enabled&&t.remaining!==0)){
        const q=special180(v,phase,res)
        if(q?.id===8)p=q
        else if(p?.id===8)return false
      }
      if(p&&used151.has(p.key))return false
    }catch(e){log('技能评估异常 '+String(e));return false}
    if(!p||!Number.isInteger(p.id))return false
    if(p.id===44){
      const actual=jieming220(E,v)
      if(actual?.target!==p.target||p.target==null)return false
    }
    if(p.id===10){
      const rep=again242(v),sk=v.skills?.find(k=>k.id===10)
      if(phase!=='before'||!sk?.enabled||sk.remaining===0||rep<0||!draw242(E,v,rep))return false
      p.rep242=rep
    }
    if(p.id===18&&p.cards.some(i=>returned180.has(i)))return false
    if(p.id===8){
      if(!p.directed351||phase!=='before'||!liveQixi321(v,p.target)||typeof host.getTransport?.()?.qixi351!=='function')return false
      const card=v.hand.find(c=>c.id===p.cards[0])
      if(!enemy160(v,p.target))return false
      const others=v.seats.filter(t=>t.id!==v.selfSeat&&t.count>1)
      if(!others.some(t=>enemy160(v,t.id)))return false
      const turn358=motion230(v)
      const chain460=permit460?.motion===turn358
      const w=chain460?native460():null
      if(chain460&&(!w?.ready||w.ms<4200||w.key!==permit460.key||permit460.hand!==hand200(v)||v.skills?.find(k=>k.id===8)?.remaining!==permit460.left||now()-permit460.at>1500)){
        qixiWait230=turn358;permit460=null
        try{TR?.event?.({k:'guard358',sid:8,pkg:'0.3.500',reason358:'changed-window',motion358:turn358})}catch{}
        return false
      }
      const reason358=settle431?'settling':pending188.has(8)?'pending':qixiWait230===turn358?'wait-next':ticket281?.motion===turn358&&ticket281.hand===hand200(v)?'duplicate':attempts358>=5?'attempt-limit':null
      if(reason358){
        if(ticket281&&ticket281.log358!==turn358+reason358){
          ticket281.log358=turn358+reason358
          try{TR?.event?.({k:'guard358',sid:8,pkg:'0.3.500',reason358,motion358:turn358,option358:ticket281.start249?.option358})}catch{}
        }
        return false
      }
      if(card?.rank>=16&&v.hand.some(c=>c!==card&&c.rank>=16)&&!E.classify(handRanks(v.hand.filter(c=>c!==card))))return false
      if(qixi180.size>=3||!card||!v.hand.slice(0,Math.ceil(v.hand.length/2)).includes(card))return false
    }
    if(p.route180){
      const local=special180(v,phase,res)
      if(!local||local.id!==p.id||local.cards.join()!==p.cards.join()||local.target!==p.target)return false
    }
    const row188=observed188.get(p.key),initial188=uses188(v,p.id)
    if(row188){row188.advised=true;row188.reason220=p.reason220;row188.gain220=p.gain220;row188.pressure220=p.pressure220;row188.count220=p.count220}
    used151.add(p.key)
    const audit={k:'active151',pkg:'0.3.500',sid:p.id,name:p.name,phase,route180:p.route180,steps180:p.steps180,target:p.target,ranks:p.ranks,option:p.option,act:'declined'}
    const before200=hand200(v),startHistory230=v.history?.length||0
    const start249={seq249:v.history?.at(-1)?.seq126,motion249:motion230(v),left249:v.skills?.find(k=>k.id===8)?.remaining}
    if(p.id===8)audit.directed351=true
    if(p.route249)audit.route249=p.route249
    const menuKey=p.id+'|'+before200+'|'+initial188
    if(p.menu==='copy'&&menu230.has(menuKey)){if(row188)row188.advised=false;return false}
    if(p.menu==='exchange'&&exchange200===key200(v)){if(row188)row188.advised=false;return false}
    let opened=false,done=false
    try{
      if(p.id===8){
        const tr=host.getTransport()
        if(stop294){audit.skip230='blocked294';return false}
        const cont=permit460?.motion===motion230(v)
        const token=cont?permit460.key:null
        permit460=null
        if(tr.qixi351(p.cards[0],p.target,token)!==true){if(cont)qixiWait230=motion230(v);audit.skip230='native-unavailable';return false}
        opened=done=true
        audit.chain460=cont;audit.motion358=start249.motion249;audit.option358=start249.option358=tr.ack288?.()?.option358; audit.card281=audit.confirm281=p.cards[0];audit.via288='native';audit.targetCount294=tr.ack288?.()?.n294??null
        ticket281={motion:motion230(v),hand:before200,at:now(),card:p.cards[0],rank:p.ranks[0],submitted:true,native288:true,target351:p.target,me:v.selfSeat,audit,start249,initial188,startHistory230,row188}
        return true
      }
      if(host.activateSkill(p.id)!==true)return false
      opened=true
      const d=host.getView()?.decision
      if([10,20].includes(p.id)&&!d){done=true;return true}
      if(d?.kind!=='skill-choice'||d.skill!==p.id)return true
      const cards=(d.cards||[]).filter(c=>!c.disabled&&!c.hidden)
      if(p.menu==='copy'){
        audit.visible370=cards.filter(c=>c.rank<16).map(c=>c.rank).slice(0,3)
        audit.before370=handRanks(v.hand).slice(0,32)
        const plan=menu244(v),initial=plan(handRanks(v.hand))
        const cnt=E.countMap(handRanks(v.hand))
        const score=c=>{
          const next=handRanks(v.hand).concat(c.rank)
          return plan(next)-initial-4*(E.splitHand(next).length-E.splitHand(handRanks(v.hand)).length)+c.rank+(cnt[c.rank]===3?22:cnt[c.rank]===1?4:0)
        }
        const c=cards.filter(c=>c.rank<16&&cnt[c.rank]<4).sort((a,b)=>score(b)-score(a))[0]
        if(!c||score(c)<11){
          audit.skip230=c?'low-gain':'no-visible-card'
          if(cards.length)menu230.add(menuKey)
          return true
        }
        p.cards=[c.id];audit.ranks=[c.rank]
      }
      if(p.menu==='exchange'){
        const plan=menu244(v),initial=plan(handRanks(v.hand))
        const cnt=E.countMap(handRanks(v.hand))
        const options=[]
        for(const a of cards.filter(c=>c.choiceGroup==='手牌'&&cnt[c.rank]===1&&c.rank<15)){
          for(const b of cards.filter(c=>c.choiceGroup==='权'&&c.rank!==a.rank)){
            const next=handRanks(v.hand).filter(k=>k!==a.rank).concat(b.rank)
            const diff=E.splitHand(handRanks(v.hand)).length-E.splitHand(next).length
            const delta=plan(next)-initial
            if(delta>=0&&(delta>0||diff>0||diff===0&&b.rank>a.rank+2))options.push({a,b,score:delta+diff*20+b.rank-a.rank})
          }
        }
        const best=options.sort((x,y)=>y.score-x.score)[0]
        if(!best){exchange200=key200(v);audit.skip200='no-upgrade';return true}
        const {a,b}=best
        p.cards=[a.id,b.id];audit.ranks=[a.rank,b.rank]
      }
      if(p.option!=null){
        if(d.options?.some(o=>o.id===p.option&&o.enabled!==false))done=host.choose(p.option)===true
        return true
      }
      if(p.cards.some(i=>!cards.some(c=>c.id===i)))return true
      if(p.target!=null){
        if(!d.targetChoices||!d.options?.some(o=>o.id===p.target&&o.enabled!==false))return true
        host.choose(p.target)
      }
      for(let i of p.cards)if(!host.choiceCard(i))return true
      const check=host.getView()?.decision
      if(check?.skill!==p.id||check.key!==d.key||!check.canConfirm||p.target!=null&&!check.selectedOptions?.has(p.target)||p.cards.some(i=>!check.selected?.has(i)))return true
      done=host.confirm()===true
      return true
    }catch(e){audit.error=String(e).slice(0,96);return opened}
    finally{
      if(opened){
        if(!done&&p.id!==8)try{let d=host.getView()?.decision;if(d?.skill===p.id&&d.canCancel)host.cancelOption()}catch(_){}
        if(done){
          if(row188){row188.submitted=true;row188.target450=p.target??null;row188.ranks450=p.ranks||[];row188.effect200="pending"}
          pending188.set(p.id,{...start249,row:row188||{},start:initial188,history210:startHistory230,card230:p.cards[0],rank230:p.ranks?.[0],target230:p.target,hand:before200,time:now()});receipt303(p.id,pending188.get(p.id),"submitted")
          if(p.id===10){
            audit.draw242=p.rep242+1
            ku242={n:audit.draw242,hist:startHistory230,size:v.hand.length,step:key180(v,0),left:v.skills.find(k=>k.id===10).remaining,rechecked:false}
          }
          if(p.id===3&&p.target!=null)seen3.add(p.target)
          if(p.id===18)for(const i of p.cards)returned180.add(i)
          if(p.id===8)attempts358++
          fresh159=true;empty159=0
        }
        audit.act=done?'submitted':audit.skip230||audit.skip200?'skipped':'not-confirmed'
        busyUntil=now()+(done?850:240)
        if(entry)entry.sent=done?'skill-submitted':'skill-recheck'
      }
      try{if(TR&&!roundOver)TR.event(audit)}catch(_){}
      log('主动技能 '+(p.name||p.id)+' '+audit.act)
    }
  }

  function act(v) {
    var t = host.getTransport();
    if (!t) return;
    busyUntil = now() + HINT_WAIT + 1500;
    lastActAt = now();

    var byId = rankTable(v);
    var st = buildState(v);
    var token = { ts: now() };
    hintWait = { cb: function (data) { onCands(v, st, byId, data); }, token: token };

    var sent = false;
    try { const force=fresh159;fresh159=false;sent = t.requestHint(force) === true;if(!sent&&force)fresh159=true } catch (e) { sent = false; }

    if (!sent) {
      // 条件未就绪（prompt 还没到 / 手牌未同步），不要判死，短等下个 tick 再来
      hintWait = null;
      retry++;
      busyUntil = now() + 260;
      if (retry >= RETRY_MAX) {
        retry = 0;
        fail('hint 请求不可用（prompt 未就绪）');
      }
      return;
    }
    retry = 0;
    var tok = attachToken;
    setTimeout(function () {
      if (tok !== attachToken || !hintWait || hintWait.token !== token) return;
      hintWait = null;
      stats.fallback++;
      log('hint 超时，改用本地走法');
      onCands(v, st, byId, null);
    }, HINT_WAIT);
  }

  function verified132(choices,v){
    var have=new Set(v.hand.map(function(c){return c.id})),keys=new Set(),result=[]
    for(var c of choices||[]){
      if(!c||!Array.isArray(c.ids)||!c.ids.length||c.ids.length>have.size||new Set(c.ids).size!==c.ids.length||!c.ids.every(function(id){return have.has(id)}))continue
      var key=c.ids.map(function(id){return id+'@'+(c.wildRanks&&c.wildRanks.get?c.wildRanks.get(id)||0:0)}).sort().join('|')
      if(!keys.has(key)){keys.add(key);result.push(c)}
    }
    return result
  }
  function passed210(v,ld){
    for(let i=(v.history||[]).length-1;i>=0;i--){
      const x=v.history[i]
      if(x.type==='play')return false
      if(x.type==='pass'&&x.seat===ld)return true
    }
    return false
  }
  function verifyGeneral210(v){
    if(!TR?.all||!TR.round)return
    const gen=TR.all().find(x=>x.r===TR.round()&&x.k==='gen'&&x.pick!=null)
    if(!gen||gen.actual210)return
    const own=v.seats?.find(t=>t.id===v.selfSeat)
    const raw=String(own?.general??own?.hero??'')
    const actual=raw.match(/(?:^|\D)(8\d{3})$/)
    const ids=(v.skills||[]).map(k=>k.id).filter(k=>k>0&&k<100)
    if(!actual&&!ids.length)return
    gen.actual210=actual?+actual[1]:ids
    const expected=gen.expected210||[]
    if(actual||expected.length)gen.selection210=(actual?+actual[1]===+gen.pick:expected.some(k=>ids.includes(k)))?'matched':'mismatch'
  }
  function snapshot120(v,st){
    var hist=(v.history||[]).map(function(a){
      return [a.seat,a.count,a.remaining,handRanks(a.cards||[]),a.type,a.origin,a.from,a.seq126]
    })
    return {restored231:!!st.restored231,returned295:!!st.returned295,rate250:st.rate250,own244:st.own244,guose242:st.guose242,diamonds242:v.skills?.some(k=>k.id===12)?v.hand.filter(c=>c.suit===4).map(c=>c.rank):undefined,skills151:skillList151(v),ldPassed210:st.ldPassed210,public188:st.public188,held145:st.held145||[],extra132:st.mem?.extra132||0,added132:st.mem?.added132||{},hidden132:st.mem?.hidden132||0,
      special132:!!st.special132,source132:st.source132,hand:st.hand,lastPlay:st.lastPlay,lastSeat:st.lastSeat,counts:st.counts,known:st.known,played:st.played,bottom:st.bottom,
      selfSeat:st.selfSeat,landlordSeat:st.landlordSeat,canPass:st.canPass,caps:st.passCaps112,history:hist,
      mem:st.mem?{exact:st.mem.exact,unseen:st.mem.unseen}:null,
      seats:(v.seats||[]).map(function(a){return {seat:a.id,role:a.role,hero:typeof a.general==='string'?a.general.slice(0,36):null,skills:(a.skillIds||a.skills||[]).map(function(k){var sk=SK&&SK.resolve(k);return sk?sk.id:null})}}),
      candidates:st.candidates.map(function(c){return {ranks:c.ranks,d242:c.d242,plain296:c.plain296}}),review:st.review120||null}
  }
  function query120(v,st,byId,data,cands){
    if(st.review120||st.lastPlay.length||cands.length!==1||!cands[0].ranks.length||cands[0].ranks.length>=st.hand.length||!['V3','V8'].includes(ai104.mode()))return false
    var local=localCandidates(v,st)
    if(local.length<2)return false
    var token={},tok=attachToken
    st.review120={local:local.length,first:cands[0].ranks,status:'pending'}
    function resume(next){
      if(tok!==attachToken||!active||roundOver)return
      var live
      try{live=host.getView()}catch(_){}
      function ids(x){return (x.hand||[]).map(function(c){return c.id}).sort().join(',')}
      if(!live||live.ended||live.decision||live.turnSeat!==v.selfSeat||live.selfSeat!==v.selfSeat||live.trustee||live.trusteePending||ids(live)!==ids(v)||live.lastPlay&&live.lastPlay.cards&&live.lastPlay.cards.length){
        busyUntil=0;return
      }
      var good=verified132(next&&next.choices,live),ok=good.length>0
      var merged=verified132(good.concat(data.choices),live)
      st.review120.reason=!next?'timeout':next.waited&&!next.choices?'incomplete':!next.choices?.length?'empty':!ok?'invalid':merged.length>1?'expanded':'same'
      st.review120.merged=merged.length
      st.review120.status=ok?'refreshed':'original'
      st.review120.returned=ok?next.choices.length:0
      onCands(v,st,byId,ok?{choices:merged}:data)
    }
    hintWait={token:token,cb:resume}
    var sent=false
    try{sent=host.getTransport().requestHint(true)===true}catch(_){}
    if(!hintWait||hintWait.token!==token)return true
    if(!sent){hintWait=null;st.review120.status='unavailable';return false}
    setTimeout(function(){if(hintWait&&hintWait.token===token){hintWait=null;resume(null)}},900)
    return true
  }


function route145(s){
 if(s.lastPlay.length||s.canPass||s.special132||s.temp?.length||s.candidates.some(c=>c.via||c.ranks.length===s.hand.length))return null
 const danger=[0,1,2].some(t=>t!==s.selfSeat&&(s.selfSeat===s.landlordSeat||t===s.landlordSeat)&&s.counts[t]===1)
 if(!danger)return null
 const groups={}
 for(let r of s.hand)(groups[r]??=[]).push(r)
 const rows=Object.values(groups),single=rows.filter(x=>x.length===1).flat().sort((x,y)=>x-y)
 const triple=rows.find(x=>x.length===3),pair=rows.find(x=>x.length===2)
 if(!pair)return null
 if(s.hand.length===3&&single.length===1)return pair
 if(s.hand.length===7&&triple&&single.length===2){
   if(single[0]===16&&single[1]===17)return null
   return triple.concat(single[0])
 }
 return null
}
function stash145(history,me){
 let pending=[]
 for(let [seat,n,,ranks,type,origin,from] of history){
   if(seat!==me||!Number.isInteger(n)||n<1||n>32)continue
   if(type==='stash'&&origin==='hand'&&from===me){
     for(let i=0;i<n;i++)pending.push(ranks?.[i]||0)
   }
   if(type==='gain'&&origin==='outside'&&from===me){
     for(let i=0;i<n&&pending.length;i++){
       let k=pending.indexOf(ranks?.[i])
       if(k<0)k=pending.indexOf(0)
       if(k>=0)pending.splice(k,1)
     }
   }
 }
 return pending.slice(-32)
}

  function prepare145(v,st,cands){
    const hist=(v.history||[]).map(a=>[a.seat,a.count,a.remaining,handRanks(a.cards||[]),a.type,a.origin,a.from])
    st.held145=stash145(hist,st.selfSeat)
    const target=route145(st)
    if(!target||st.held145.length||cands.length>=256||v.hand.some(c=>c.wild||c.wildSkill||c.temp||c.locked||c.disabled||c.id==null)||
       v.seats.some(a=>(a.skillIds||a.skills||[]).some(k=>{let sk=SK&&SK.resolve(k);return !sk||[22,24].includes(sk.id)})))return
    const key=r=>r.slice().sort((a,b)=>a-b).join(',')
    if(cands.some(c=>key(c.ranks)===key(target)))return
    const ids=pickIds(v.hand,target)
    if(!ids||new Set(ids).size!==target.length)return
    st.review120=st.review120||{status:'route145'}
    st.extraMoves138=[{ids,ranks:target,local:true}]
  }
  function expand138(v,st,cands){
    if(st.special132||st.hand.length>24||cands.length>=256||!v.seats.some(a=>a.role===1)||
       v.seats.some(a=>(a.skillIds||a.skills||[]).some(k=>{let sk=SK&&SK.resolve(k);return !sk||sk.id===22}))||
       v.hand.some(c=>c.temp||c.disabled||c.locked||c.wild||c.wildSkill||c.id==null)||new Set(v.hand.map(c=>c.id)).size!==v.hand.length)return []
    const last=st.lastPlay.length?E.classify(st.lastPlay):null
    if(st.lastPlay.length&&!last||last&&cands.some(c=>!E.beats(E.classify(c.ranks),last)))return []
    const key=a=>a.slice().sort((a,b)=>a-b).join(',')
function enumerate(hand){
 const map=new Map(),cnt=E.countMap(hand),keys=Object.keys(cnt).map(Number)
 function add(a){let k=key(a);if(!map.has(k)&&E.classify(a))map.set(k,a)}
 for(let m of M.genMoves(hand,null))add(m.ranks)
 function wings(body,n,step,plane=false){
 const rest=hand.slice()
 for(let v of body)rest.splice(rest.indexOf(v),1)
 const f=E.countMap(rest),a=body.slice()
 function rec(start,left){
 if(!left){add(a.slice());return}
 for(let j=start;j<keys.length;j++){
 let v=keys[j]
 if(f[v]<step||(!plane&&body.includes(v)))continue
 f[v]-=step
 for(let k=0;k<step;k++)a.push(v)
 rec(step===1?j:j+1,left-1);a.length-=step;f[v]+=step
 }}
 if(n*step<=rest.length)rec(0,n)
 }
 for(let r of keys){
 if(cnt[r]>=4){let q=[r,r,r,r];add(q);for(let w of [1,2])wings(q,2,w)}
 if(cnt[r]<3)continue
 let a=[r,r,r]
 for(let w of [1,2])wings(a,1,w)
 for(let j=r+1;j<=14&&cnt[j]>=3;j++){
 a.push(j,j,j);add(a.slice())
 for(let w of [1,2])wings(a,a.length/3,w,true)
 }}
 return [...map.values()]
}

    const seen=new Set(cands.map(c=>key(c.ranks)))
    const extra=[]
    for(const ranks of enumerate(st.hand)){
      if(seen.has(key(ranks)))continue
      const info=E.classify(ranks)
      if(!info||last&&!E.beats(info,last))continue
      const ids=pickIds(v.hand,ranks)
      if(!ids||new Set(ids).size!==ranks.length)continue
      seen.add(key(ranks))
      const priority=(ranks.length===st.hand.length?10000:0)+(E.isBomb(info)?1000:0)+ranks.length*8-info.main
      extra.push({ranks,ids,local:true,priority})
    }
    if(extra.length+cands.length>256)extra.sort((a,b)=>b.priority-a.priority)
    return extra.slice(0,256-cands.length)
  }
  function onCands(v, st, byId, data) {
    const live159=host.getView()
    if(!live159||live159.ended||live159.turnSeat!==v.selfSeat||live159.decision||live159.selectionContext!==v.selectionContext||
      live159.hand?.map(c=>c.id+':'+c.rank).join(',')!==v.hand.map(c=>c.id+':'+c.rank).join(',')){busyUntil=now()+180;return}
    var answered = !!data && data.choices !== undefined;   // 服务端给了明确答复（空数组 = 要不起）
    const hidden=hidden230(v)&&!st.restored231
    if(hidden&&!answered){fresh159=true;busyUntil=now()+300;if(++retry>=3){retry=0;fail('隐藏牌没有服务端提示')}return}
    st.source132=hidden?'hidden-native':answered?'reply':'local-timeout'
    st.special132=v.hand.some(function(x){return x.wild||x.wildSkill})
    if(answered)data={choices:verified132(data.choices,v)}
    var cands = [];
    if (answered && data.choices.length) {
      stats.hints++;
      for (var i = 0; i < data.choices.length; i++) {
        var c = data.choices[i];
        if (!c || !c.ids || !c.ids.length) continue;
        cands.push({ ids: c.ids, wildRanks: c.wildRanks, ranks: ranksOf(c.ids, c.wildRanks, byId) });
      }
    }
    // 只有 hint 压根没回包（超时）才自己造走法；服务端明确说“要不起”时绝不自作聪明
    if (!cands.length && !answered && !st.restored231) {
      cands = localCandidates(v, st);
      if (cands.length) log('使用本地走法 ' + cands.length + ' 个');
    }

    for(const c of cands)if(plain296(v,c))c.plain296=true
    if(st.restored231){
      const previous=E.classify(st.lastPlay)
      cands=cands.filter(c=>{const t=E.classify(c.ranks);return t&&E.beats(t,previous)})
      st.source132='restored231';st.restore289=true
    }
    cands=filter289(v,cands)
    if(cands.length)empty159=0
    if(!hidden&&st.canPass&&!cands.length&&answered&&refresh253!==key200(v)&&
       (v.skills||[]).some(k=>[8,10,21,24,34].includes(k.id)&&k.remaining!==0)){
      refresh253=key200(v);fresh159=true;busyUntil=now()+240;return
    }
    if(!hidden&&!cands.length&&ku242&&!ku242.rechecked&&ku242.step===key180(v,0)){
      ku242.rechecked=true;fresh159=true;busyUntil=now()+300;return
    }
    if(!hidden&&!cands.length&&answered&&!st.canPass&&!st.lastPlay.length&&['V3','V8'].includes(ai104.mode())){
      if(++empty159<=2){fresh159=true;busyUntil=now()+350;return}
      if(empty159===3){
        const fallback=filter289(v,expand138(v,st,[]))
        if(fallback.length){cands=fallback;answered=false;st.source132='fresh-local159'}
      }
    }
    // 服务端说“要不起”（choices 空）或 hint 超时且无本地走法 → 能过就过
    if (!cands.length) {
      let latest151=host.getView()
      if(!hidden&&latest151&&latest151.selectionContext===v.selectionContext&&latest151.hand?.map(c=>c.id).join(',')===v.hand.map(c=>c.id).join(',')&&trigger151(latest151,'empty'))return
      if (TR && !roundOver) { try { var empty=TR.playRec(st, [], {act:st.canPass?'pass':'retry'},0,!answered);empty.engine='none';empty.state120=snapshot120(v,st);empty.selected=ai104.mode();empty.pkg='0.3.500';TR.mark(empty); } catch (e) {} }
      if (st.canPass) { doPass(v,empty); return; }
      if(empty159>=4){empty159=0;fail('首出刷新后仍无候选');return}
      retry++;
      busyUntil = now() + 400;
      if (retry >= 3) { retry = 0; fail('没有可用候选且不能过牌'); }
      return;
    }

    if(!st.restored231&&!hidden&&answered&&cands.length===1&&query120(v,st,byId,data,cands))return;
    st.candidates = cands;
    st.public188=public188(v);st.visible440=visible440(v)
    st.cards500=cards500(v.hand);st.left500=left500(v,st.visible440);st.history500=history500(v)
    st.forced500=v.hand.some(c=>c.temp||c.locked||c.disabled||c.wild||c.wildSkill)
    st.base500=v.baseRate
    if(st.hand.length===6&&st.hand.includes(16)&&st.hand.includes(17)&&!v.hand.some(c=>c.temp||c.locked||c.disabled||c.wild||c.wildSkill)){
      st.line321=v.seats.map(t=>({seat:t.id,role:t.role,skills:(t.skillIds||t.skills||[]).map(k=>SK.resolve(k)?.id??null)}))
    }
    st.rate250=Number.isFinite(v.rate)&&v.rate>0?v.rate:null
    st.first247=Array.isArray(v.history)&&!v.history.some(x=>x.seat===v.selfSeat&&['play','pass'].includes(x.type))
    st.own244=skillList151(v).filter(k=>k.id!==8||landlord321(v)).filter(k=>[5,8,9,14,24,35,36,42,44,46,47].includes(k.id))
    st.ldPassed210=passed210(v,st.landlordSeat)
    try{verifyGeneral210(v)}catch(_){}
    const sk180=(v.skills||[]).find(k=>(k.id!==8||landlord321(v))&&[8,18,21,34].includes(k.id)&&k.enabled&&k.remaining!==0)
    if(sk180&&!(sk180.id===18&&v.hand.some(c=>returned180.has(c.id))))st.skill180={id:sk180.id,left:sk180.remaining??1}
    st.special132=st.special132||cands.some(function(c){return c.wildRanks&&c.wildRanks.size||!E.classify(c.ranks)})

    if(hidden){st.special132=true;st.extraMoves138=[];st.hidden230=true}
    if(!st.restored231&&!hidden&&['V3','V8'].includes(ai104.mode())&&answered){
      prepare145(v,st,cands)
      let added=expand138(v,st,cands.concat(st.extraMoves138||[]))
      if(added.length){
        st.review120=st.review120||{status:'expanded159'}
        st.extraMoves138=(st.extraMoves138||[]).concat(added)
      }
    }
    if(st.extraMoves138)st.extraMoves138=filter289(v,st.extraMoves138)
    mark242(v,st,cands.concat(st.extraMoves138||[]))
    var ct0=now(),tok=attachToken;
    var idsKey=function(view){return (view.hand||[]).map(function(c){return c.id}).sort().join(',')};
    var table107=function(view){return JSON.stringify([view.turnSeat,view.canPass,view.lastPlay&&view.lastPlay.seat,idsKey({hand:view.lastPlay&&view.lastPlay.cards})])};
    var originalTable=table107(v),originalHand=idsKey(v);
    busyUntil=ct0+2400;
    ai104.request(st,function(res,meta){
    if(tok!==attachToken||!active||roundOver)return;
    if(!res){fail('决策异常');return}
    if(meta.used!=='V3'&&meta.used!=='V8')res=follow160(st,res)
    res=rocket321(st,end242(E,st,guard241(st,res)))
    if(meta.used!=='V8')res=revise350(E,st,revise340(E,st,res))
    var decMs=now()-ct0,entry=null;
    if(TR){try{
      entry=TR.playRec(st,cands,res,decMs,!answered);
      entry.rule106=res.reason;entry.stage300=res.stage||null;
      if(st.guose242)entry.diamondPlayed242=!!res.cand?.d242
      entry.v4=res.advice||null;entry.state120=snapshot120(v,st);entry.rank120=res.ranking||[];
      entry.compare112=meta.pair||null;entry.profile112=res.profile;entry.neural112=res.neural;entry.belief112=res.belief;entry.stage112=res.stage;
      if(meta.used!=='V1'&&answered&&!st.lastPlay.length&&st.selfSeat===st.landlordSeat){
        var seen106=cands.map(function(c){return c.ranks.slice().sort(function(a,b){return a-b}).join(',')});
        entry.missingPairs=localCandidates(v,st).map(function(c){return c.ranks.slice().sort(function(a,b){return a-b})}).filter(function(a){return a.length>=10&&a.length%2===0&&a[a.length-1]<=14&&a.every(function(r,i){return r===a[0]+Math.floor(i/2)})&&seen106.indexOf(a.join(','))<0}).map(function(a){return a.join(',')}).slice(0,3);
      }
      entry.engine=meta.used;entry.cloud161=meta.cloud||null;entry.selected=meta.selected;entry.back=meta.why;
      entry.pkg='0.3.500';entry.sent='pending';TR.mark(entry);
    }catch(_){entry=null}}
    if(meta.why)log(meta.selected+' 回退 '+meta.used+' '+meta.why);
    if (res.cand) {
      lastDecision = res.act + ' ' + res.desc + ' score=' + res.score +
        ' 候选' + cands.length + (res.reason ? ' (' + res.reason + ')' : '');
    } else {
      lastDecision = 'pass 候选' + cands.length;
    }
    log(lastDecision);

    var wait = THINK_MIN + Math.floor(Math.random() * (THINK_MAX - THINK_MIN));
    busyUntil=now()+wait+500;
    setTimeout(function () {
      if(tok!==attachToken||!active||roundOver){if(entry)entry.sent='cancelled';return}
      var liveView;
      try{liveView=host.getView()}catch(_){}
      if(!liveView||liveView.ended||liveView.trustee||liveView.trusteePending||table107(liveView)!==originalTable||idsKey(liveView)!==originalHand||liveView.selfSeat!==st.selfSeat||liveView.decision){
        if(entry)entry.sent='stale';busyUntil=0;return;
      }
      if(hidden&&!st.restored231){
        if(v.canPass&&res.act!=='pass'){
          if(entry){entry.act='pass';entry.pick=null;entry.stage112='hidden230'}
          commit({act:'pass'},v,meta.used,entry)
        }else commit(res,v,meta.used,entry)
        return
      }
      if(st.restored231){commit(res,v,meta.used,entry);return}
      active166(liveView,'after',res,z=>{if(!trigger151(z,'after',res,entry))commit(res,v,meta.used,entry)});
    }, wait);
    });
  }

  function doPass(v,entry) {
    const live=host.getView()
    if(!live||live.ended||live.trustee||live.trusteePending||live.decision||!live.canPass||live.turnSeat!==live.selfSeat||key200(live)!==key200(v)||reconcile230(live))return
    const ticket=ticket230(v,entry,[])
    var t = host.getTransport();
    if (!t) return;
    var ok = false;
    try { ok = t.pass() === true; } catch (e) { ok = false; }
    if (!ok) { retry++; busyUntil = now() + 400; return; }
    retry = 0;
    stats.passes++;
    busyUntil = now() + 900;
    arm230(ticket);if(entry)entry.forced230=true
    log('过牌');
  }

function guard241(s,a){
 const me=s.selfSeat,ld=s.landlordSeat,p=s.lastSeat,h=s.hand,r=a?.cand?.ranks
 if(!s.canPass||![0,1,2].includes(me)||![0,1,2].includes(ld)||me===ld||p!==3-me-ld||!s.lastPlay?.length||a?.act!=='play'||!r?.length||r.length>=h.length||['proof159','lock159'].includes(a.stage))return a
 const pass=reason=>({...a,act:'pass',cand:undefined,index:-1,src:'team241',stage:'team241',reason,score:undefined,desc:'过'})
 const bomb=r.length>=4&&r.every(k=>k===r[0])||r.length===2&&r.includes(16)&&r.includes(17)
 if(bomb&&s.counts?.[ld]>1)return pass('队友掌权，保留炸弹')
 if(r.length!==1||s.lastPlay.length!==1||!(s.counts?.[ld]>=4)||h.length<=3)return a
 const n=k=>h.filter(t=>t===k).length
 function inRun(k){
   for(let i=Math.max(3,k-4);i<=Math.min(10,k);i++)
     if([0,1,2,3,4].every(j=>h.includes(i+j)))return true
   return false
 }
 if(n(r[0])!==1||!inRun(r[0]))return a
 const c=s.candidates.filter(t=>t.ranks.length===1&&t.ranks[0]>s.lastPlay[0]&&t.ranks[0]<=12&&n(t.ranks[0])===1&&!inRun(t.ranks[0])).sort((x,y)=>x.ranks[0]-y.ranks[0])[0]
 return c?{...a,cand:c,index:s.candidates.indexOf(c),stage:'team241',src:'team241',desc:String(c.ranks[0]),score:undefined,reason:'保顺子，跟独立散张'}:pass('队友单张，保留顺子')
}

function follow160(s,a){
 const me=s.selfSeat,ld=s.landlordSeat,p=s.lastSeat,h=s.hand,last=s.lastPlay
 if([0,1,2].includes(me)&&ld===(me+1)%3&&p===(me+2)%3&&s.canPass&&last?.length===1&&s.counts?.[ld]===1&&s.counts[p]>=3&&a.act==='pass'&&a.stage!=='lock159'){
   const single=s.candidates.filter(c=>c.ranks.length===1&&c.ranks[0]>last[0]&&h.filter(r=>r===c.ranks[0]).length===1).sort((x,y)=>y.ranks[0]-x.ranks[0])[0]
   if(single)return {...a,act:'play',cand:single,index:s.candidates.indexOf(single),stage:'cover160',reason:'地主报单，抬高单张门槛',src:'cover160',desc:String(single.ranks[0]),score:undefined}
 }
 if(![0,1,2].includes(me)||ld!==(me+1)%3||p!==(me+2)%3||!s.canPass||last?.length!==1||last[0]>10||!(s.counts?.[ld]>=5)||!(s.counts[p]>=4)||h.length<=3)return a
 if(a.stage==='lock159'||a.cand&&a.cand.ranks.length!==1)return a
 const cnt=r=>h.filter(k=>k===r).length
 const opts=s.candidates.filter(c=>c.ranks.length===1&&c.ranks[0]>last[0]&&c.ranks[0]<=12&&cnt(c.ranks[0])===1)
 const floor=s.counts[ld]<=8?10:0
 const cost=c=>{let r=c.ranks[0];return r+Math.max(0,floor-r)*2}
 opts.sort((x,y)=>cost(x)-cost(y))
 let c=opts[0]
 if(!c&&a.cand?.ranks[0]>=14&&s.counts[ld]>=9)c=s.candidates.find(t=>t.ranks.length===1&&t.ranks[0]===13&&cnt(13)===1)
 if(!c||a.cand&&a.cand.ranks[0]<=12&&cnt(a.cand.ranks[0])===1)return a
 return {...a,act:'play',cand:c,index:s.candidates.indexOf(c),stage:'follow160',reason:'队友小单，顺跟散张，保留控制牌',src:'follow160',desc:String(c.ranks[0]),score:undefined}
}
  function commit(res, v0, used, entry) {
    if(entry)entry.sent='cancelled';
    if (!active) return;
    var v;
    try { v = host.getView(); } catch (e) { return; }
    if (!v || v.ended || v.leaving) return;
    if (v.trustee || v.trusteePending || v.turnSeat !== v.selfSeat) { busyUntil = 0; return; }

    var t = host.getTransport();
    if (!t) { fail('transport 不可用'); return; }

    if(reconcile230(v)){if(entry)entry.sent='duplicate';return}
    if(v.decision||v.pending){busyUntil=now()+200;return}
    const ticket=ticket230(v,entry,res.act==='pass'?[]:res.cand?.ranks)
    const state200=key200(v)
    if(state200!==key200(v0)||state200===sent200&&now()-at200<2200){
      if(entry)entry.sent=state200===sent200?'duplicate':'stale'
      fresh159=true;empty159=0;busyUntil=now()+250;return
    }
    if (res.act === 'pass') {
      if (!v.canPass) { busyUntil = 0; return; }
      var okPass = false;
      try { okPass = t.pass() === true; } catch (e) { okPass = false; }
      if(entry)entry.sent=okPass?'accepted':'rejected';if(okPass){arm230(ticket);sent200=state200;at200=now();ai104.accepted(used)}if (!okPass) { fail('过牌被拒绝'); return; }
      stats.passes++;
      busyUntil = now() + 900;
      return;
    }

    var c = res.cand;
    if (!c) { busyUntil = 0; return; }
    if(!filter289(v,[c]).length){
      if(entry)entry.sent='blocked289'
      fresh159=true;busyUntil=now()+250;return
    }
    const full231=restore231(v)
    if(full231&&(!E.classify(c.ranks)||!E.beats(E.classify(c.ranks),E.classify(full231)))){
      if(entry)entry.sent='stale'
      if(v.canPass)doPass(v,null)
      return
    }
    if(hidden230(v)&&c.local){fresh159=true;busyUntil=now()+200;return}
    var okPlay = false;
    try {
      okPlay = c.local ? t.play(c.ids, new Map()) : t.play(c.ids, c.wildRanks);
    } catch (e) { okPlay = false; }
    if(entry)entry.sent=okPlay?'accepted':'rejected';if(okPlay){arm230(ticket);sent200=state200;at200=now();ai104.accepted(used)}if (!okPlay) { reject289(ticket);fail('出牌被拒绝'); return; }
    press160={at:Date.now(),me:v0.selfSeat,seat:v0.lastPlay?.seat};
    stats.plays++;
    fails = 0;                       // 成功一次就重置熔断计数
    retry = 0;
    busyUntil = now() + 1200;
    status('接管中 · 已出 ' + stats.plays + ' 手');
  }

  /* ---------------- 叫分 / 选将 / 技能 ---------------- */

  /* 叫分判据已搬到 poker_ai/bid.js（0.3.84）：
   * 原来这 10 行只看大牌，不看手数和连型；更关键的是 sim.js 的地主是随机指定的，
   * 这份判据从来没进过评测回路，改了也测不出来。抽成模块后两边共用一份，
   * 以后调阈值才有 A/B 可比（BID=1 的仿真会按同一判据选地主）。
   * v2 分数：大牌 + 炸弹 + 手数(相对 10 手) + 连型 + 底牌协同。 */
  function bidRanks(hand) {
    var out = [], i;
    if (!hand) return out;
    for (i = 0; i < hand.length; i++) {
      var c = hand[i];
      if (!c) continue;
      out.push(typeof c.rank === 'number' ? c.rank : E.cardRank(c.id));
    }
    return out;
  }

  function handStrength(hand) {
    var ranks = bidRanks(hand);
    if (!ranks.length || !BID) return 0;
    return BID.strength(ranks).score;
  }

  /* 叫分时能看到的对手技能（0.3.102）：v.seats 每个座位带 skillIds（协议 skill-details
   * 下发，也可能叫 skills）；取另两个座位（我抢地主后他们就是两个农民）。
   * 只认 skills.js 能解析的 id，解析不了的不猜；座位没有技能信息 → 返回空列表 → 不扣分。
   * 兜底：个别视图只有 general 名字（如回放/旧协议），按 general.js 的本地武将表查。 */
  function oppSkillLists(v) {
    var out = [], arr = (v && v.seats) || [], i, j;
    for (i = 0; i < arr.length; i++) {
      var s = arr[i];
      if (!s || s.id === v.selfSeat) continue;
      var src = (s.skillIds && s.skillIds.length) ? s.skillIds
        : (s.skills && s.skills.length ? s.skills : []);
      var one = [];
      for (j = 0; j < src.length; j++) {
        var sk = SK && SK.resolve ? SK.resolve(src[j]) : null;
        if (sk) one.push(sk.id);
      }
      if (!one.length && typeof s.general === 'string' && G && G.GEN) {
        var nm = s.general.replace(/^(界|谋|SP|神|☆|新|标)/, '');
        var g = G.GEN[s.general] || G.GEN[nm];
        if (g && g.s) one = g.s.slice();
        else if(G.observed144&&G.observed144(s.general))one=[G.observed144(s.general)];
      }
      out.push(Array.from(new Set(one)));
    }
    return out;
  }

  /* 叫不叫：判据和阈值都在 bid.js 里，autoplay 只负责把「底牌可见」「对手技能」
   * 这两个外部信息传进去；威胁明细进日志，方便回放/线上核「为什么这手不抢」 */
  var ready150=0,probe150=0
  function profile150(){
    var token=++probe150
    ready150=0
    if(ai104.mode()!=='V3'||typeof fetch!=='function'||typeof AbortController==='undefined')return
    try{
      var ctrl=new AbortController(),timer=setTimeout(function(){ctrl.abort()},900)
      fetch('http://127.0.0.1:38107/health',{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:ctrl.signal})
       .then(function(r){return r.ok?r.json():null}).then(function(r){
        if(token===probe150&&r?.version==='0.3.160'&&r.profile==='trial'&&r.revision==='V7.2')ready150=Date.now()+120000
       }).catch(function(){}).finally(function(){clearTimeout(timer)})
    }catch(e){}
  }
function conservative240(B,E,h,own=[],disabled=false){
 const st=B.strength(h,{oppSkills:[]}),base=st.score
 if(h.length!==17)return {grab:!disabled&&base>=30,score:base,threshold:30,reason240:'非标准起手',policy240:1}
 const c=Array(18).fill(0);for(const k of h)c[k]++
 const rocket=!!(c[16]&&c[17]),bomb=c.includes(4)||rocket,high=h.filter(k=>k>=15).length
 const control=bomb||high>=3
 const groups=E.splitHand(h.slice()),loose=groups.filter(g=>g.ranks.length===1&&g.ranks[0]<11).length
 const pairs=c.filter(n=>n===2).length
 const synergy=own.some(k=>[8,18,44,46].includes(k)||k===24&&pairs+c.filter(n=>n===3).length>=2||k===34&&pairs>=2||k===21&&loose>=2)
 const deck=[]
 for(let k=3;k<=17;k++)for(let j=c[k];j<(k>=16?1:4);j++)deck.push(k)
 let seed=h.slice().sort((a,b)=>a-b).reduce((s,r)=>(Math.imul(s,31)+r)>>>0,240)
 function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296)}
 let weak=0,improve=0
 for(let i=0;i<32;i++){
  const d=deck.slice(),a=h.slice()
  for(let j=0;j<3;j++)a.push(d.splice(rand(d.length),1)[0])
  const q=E.splitHand(a.slice()).length
  if(q<=groups.length)improve++
  const fragile=a.filter(k=>k>=15||c[k]>=3)
  const r=i%2&&fragile.length?fragile[rand(fragile.length)]:a[rand(a.length)]
  a.splice(a.indexOf(r),1)
  if(E.splitHand(a).length>=q+2)weak++
 }
 const rescue=improve/32,damage=weak/32
 const threshold=(bomb&&synergy?22:30)+(loose>=5?2:0)+(damage>=.25?2:0)+(rescue<.125?1:0)
 const grab=!disabled&&control&&base>=threshold
 return {grab,score:base,threshold,policy240:1,reason240:disabled?'不抢已开启':!control?'缺少控制牌':base<threshold?'基础分不足':threshold<30?'炸弹与技能协同':'强牌控场',bomb,high,loose,synergy,rescue,damage}
}
  function bidDecision(v) {
    var ranks = bidRanks(v.hand);
    if (!ranks.length || !BID) return { grab: false, score: 0, threat: 0, why: '无手牌' };
    var bottom = (v.bottom && v.bottom.length) ? bidRanks(v.bottom) : null;
    var opts = { bottom: bottom, oppSkills: [],v144:true,v150:(ai104.mode()==="V8"||ai104.mode()==="V3"&&Date.now()<ready150) };
    var st = BID.strength(ranks, opts);
    var grab = BID.grab(ranks, opts);
    var risk=st.parts.risk144||{pen:0,hits:[]}
    var base144=BID.strength(ranks,{bottom:bottom,oppSkills:opts.oppSkills})
    /* 「不抢地主」开着就一律不叫。拦在这里而不是两个 bid() 调用点，是因为叫分有
     * 两条入口（tick 里的 v.bidding、下发 decision 的 kind='bid'），漏一条就白设。 */
    const own240=(v.skills||[]).map(k=>k.id)
    const local240=conservative240(BID,E,ranks,own240,noGrab)
    const plan240=answer166?.kind==='bid'&&answer166.policy240===1?answer166:local240
    const z480=plan240.study480
    const trial480=z480?.version===480&&z480.key==='first'&&z480.changed===true&&z480.group==='canary'&&z480.base===false&&z480.advice===true&&typeof z480.receipt==='string'&&v.bidding?.grab===false&&!called434&&ranks.length===17&&own240.includes(z480.id)&&reportOn
    grab=z480?.changed?(trial480&&plan240.grab):plan240.grab&&(plan240.study450?.changed===true&&plan240.study450?.key==='first'&&plan240.study450?.group==='canary'&&plan240.study450?.version===450||plan240.champ272?.status==="used"&&plan240.champ272?.key==="bid"||local240.grab)
    if(plan240?.style500?.used==='A'&&current500==='A')grab=!!plan240.grab
    if (noGrab) grab = false;
    var th = st.threat || 0, tn = '';
    if (th && st.parts && st.parts.threatHits) {
      var names = [];
      for (var i = 0; i < st.parts.threatHits.length; i++) {
        var h = st.parts.threatHits[i];
        var sk = SK && SK.byId ? SK.byId(h.id) : null;
        names.push((sk ? sk.name : h.id) + (h.n > 1 ? '×' + h.n : ''));
      }
      tn = ' · 敌威胁 ' + names.join('/') + ' -' + th;
    }
    return {
      grab: grab, score: local240.score, threat: th,
      audit144:{k:'bid144',first480:plan240.study480||null,first470:plan240.study470||null,phase450:plan240.study450?.key||(typeof v.bidding?.grab==='boolean'?(v.bidding.grab?(called434?'again':'raise'):'first'):null),rate450:Number.isFinite(v.rate)&&v.rate>=1?v.rate:null,margin173:local240.threshold-17,own240,plan240,legacy240:st.score,pkg:'0.3.500',h144:ranks,bottom144:bottom,opponents:opts.oppSkills,base:base144.score,enabled150:!!opts.v150,delta150:st.parts.delta150||0,score:local240.score,risk:risk,threshold:local240.threshold,grab:grab,disabled:noGrab},
      why: (trial480||plan240.champ272?.status==='used'?plan240.reason240:local240.reason240)+' · 门槛 '+local240.threshold+' · 手数 '+st.hands +
        (st.parts.bomb ? ' · 炸 ' + st.parts.bomb : '') + tn +
        (risk.pen?' · 拆牌风险 '+risk.pen:'')+(noGrab ? ' · 不抢地主已开' : '')
    };
  }

  function bid(v) {
    var t = host.getTransport();
    if (!t) return;
    var bd = bidDecision(v);
    var grab = bd.grab;
    busyUntil = now() + 2000;
    var ok = false;
    try { ok = t.bid(grab) === true; } catch (e) { ok = false; }
      confirm480(bd,ok);if(ok&&grab)called434=true
      if(bd.audit144&&TR&&TR.event)try{TR.event({...bd.audit144,sent:ok?'accepted':'rejected'})}catch(_){}
    log('叫分 ' + (grab ? '叫' : '不叫') + ' 强度=' + bd.score + '（' + bd.why + '）' +
      (ok ? '' : ' 发送失败'));
    if (!ok) { retry++; busyUntil = now() + 500; }
    else retry = 0;
  }

  function decKey(v) {
    var d = v.decision;
    if (!d) return 'none:' + v.phase;
    // 技能是分段下发的：选人 → 给牌可能复用同一个 optionKey，
    // 只用 key+kind 会让第二段被当成“已处理”而永久跳过，必须带上段特征。
    if (d.kind === 'skill-choice') {
      return String(d.key) + ':skill:' + (d.mode || '') + ':' +
        (d.giveFromHand ? 'give' : d.targetChoices ? 'target' : 'opt') + ':' +
        (d.options ? d.options.length : 0) + ':' + (d.cards ? d.cards.length : 0);
    }
    return d.key != null ? String(d.key) + ':' + d.kind : d.kind + ':' + v.phase;
  }

  /* ---------------- 技能接管 ---------------- */

  function seatRow(v, seat) {
    var arr = (v && v.seats) || [];
    for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === seat) return arr[i];
    return null;
  }
  function roleOf(v, seat) { var r = seatRow(v, seat); return r ? r.role : null; }
  function countOf(v, seat) {
    var r = seatRow(v, seat);
    if (!r) return 0;
    return typeof r.count === 'number' ? r.count : 0;
  }

  /* 这张牌留在手里值多少（越大越舍不得给出去） */
  function rankKeep(rank) {
    if (rank >= 17) return 100;   // 大王
    if (rank === 16) return 90;   // 小王
    if (rank === 15) return 55;   // 2
    if (rank === 14) return 30;   // A
    if (rank === 13) return 18;   // K
    return rank * 1.5;
  }

  /* 给出这张牌的代价：拆结构的惩罚 + 大牌价值 + 癞子/炸弹一票否决 */
  function giveCost(hand, card) {
    var i, ranks = [];
    for (i = 0; i < hand.length; i++) ranks.push(hand[i].rank);

    var before = E.splitHand(ranks).length;
    var rest = [];
    for (i = 0; i < hand.length; i++) if (hand[i].id !== card.id) rest.push(hand[i].rank);
    var after = rest.length ? E.splitHand(rest).length : 0;

    // 只惩罚“拆散”，不奖励“少一手”。
    // 少一手往往是“去掉一张孤立单张”的假收益（比如把大王给出去），
    // 那不是牌型变好，只是我少了一张能压人的牌，所以 delta<0 按 0 算。
    var delta = after - before;
    var s = (delta > 0 ? delta : 0) * 120;
    s += rankKeep(card.rank);

    if (card.wild || card.wildSkill) s += 100000;   // 癞子外流是灾难

    var cnt = E.countMap(ranks);
    if (cnt[card.rank] === 4) s += 600;             // 拆炸弹
    if ((card.rank === 16 || card.rank === 17) && cnt[16] === 1 && cnt[17] === 1) s += 800;  // 拆王炸
    return s;
  }

  /* 决策里能拿到的「自己手牌」池：以服务端下发的 d.cards 为准（fromHand 时它就是
   * ownHand 全集），比 view.hand 更可信：开局同步没跟上时 view.hand 可能还不全。 */
  function givePool(v, d) {
    var raw = (d.cards && d.cards.length) ? d.cards : (v.hand || []);
    var byId = {};
    var h0 = v.hand || [];
    for (var a = 0; a < h0.length; a++) if (h0[a] && h0[a].id != null) byId[h0[a].id] = h0[a];

    var hand = [];
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (!c || c.id == null || c.disabled === true) continue;
      var src = (typeof c.rank === 'number' && !c.hidden) ? c : byId[c.id];
      if (!src || typeof src.rank !== 'number') continue;   // 拿不到点数就不选它
      hand.push({
        id: c.id, rank: src.rank,
        wild: src.wild || c.wild, wildSkill: src.wildSkill || c.wildSkill,
        face: src.face || c.face
      });
    }
    return hand;
  }

  function pickGiveCard(v, d) {
    var hand = givePool(v, d);
    if (!hand.length) return null;

    var best = null, bestCost = Infinity;
    for (var k = 0; k < hand.length; k++) {
      var cost = giveCost(hand, hand[k]);
      if (cost < bestCost) { bestCost = cost; best = hand[k]; }
    }
    return best ? { card: best, cost: bestCost } : null;
  }

  /* 给敌方一张牌 = 甩废牌：自己少一手是赚，但拆牌型、送 A 以上就是白送。
   * 以前地主一律不发动；实际上「左半边」的小牌塞给农民是该发的，代价高才收手。
   * 返回 0 表示可以给，>0 表示代价（用于日志/判断）。 */
  var GIVE_TO_ENEMY_MAX = 29;   // rankKeep: K/Q≈18、A=30、2=55、王=90；拆牌型 +120 直接超

  function giveBlockCost(v, d, meta, targetSeat, ids) {
    if (!meta || meta.act !== 'give') return 0;
    var mine = roleOf(v, v.selfSeat);
    if (targetSeat == null && mine !== 1) return 0;   // 没给到具体人、自己又是农民：按喂队友处理
    if (targetSeat != null && roleOf(v, targetSeat) === mine) return 0;   // 队友：随便喂
    var hand = givePool(v, d), total = 0, i, j;
    if (!hand.length) return 0;
    for (i = 0; i < ids.length; i++) {
      for (j = 0; j < hand.length; j++) {
        if (hand[j].id === ids[i]) { total += giveCost(hand, hand[j]); break; }
      }
    }
    return total > GIVE_TO_ENEMY_MAX ? total : 0;
  }

  /* 技能元信息：优先用 id 查表，查不到再按标题里的【技能名】兜底 */
  function skillMeta(d) {
    var s = null;
    if (d && d.skill != null && SK) s = SK.byId(d.skill);
    if (!s && d && d.title && SK) {
      var m = /【(.+?)】/.exec(d.title) || /^([^·\s]+)/.exec(d.title);
      if (m) s = SK.byName(m[1]);
    }
    return s || null;
  }

  /* 少数技能的选牌方向和动作类型不一致，按 id 单独覆盖：
   *   11 英姿 —— 「看 5 张拿 2 张」，要最大的；draw 默认选最小会专挑最废的两张拿走
   *   23 烈弓 —— 削被压者「最大的 5 张之一」，要最大的；discard 默认选最小，削不到大的 */
  var PICK_BIG = { 11: 1, 23: 1 };

  /* 选牌价值：越大越想选（不是牌越大越值钱） */
  function wantCard(d, meta, card, hand) {
    var rank = (card && typeof card.rank === 'number') ? card.rank : null;
    var act = meta ? meta.act : '';
    if (d.fromHand || d.giveFromHand) {
      if (rank == null) return 50;
      if (hand && hand.length) {
        var cost = giveCost(hand, { id: card.id, rank: rank, wild: card.wild, wildSkill: card.wildSkill });
          if(meta&&meta.id===100){
            var same112=hand.filter(function(h){return h.rank===rank}).length
            if(same112===2||same112===3)cost+=36
            var rest120=hand.filter(function(h){return h.id!==card.id}).map(function(h){return h.rank})
            if(rest120.length&&E.classify(rest120)&&rank<15&&same112<4)cost-=85
            if(rank>=15)cost+=70
          }
          return 1000 - cost;                 // 代价越小越想给
      }
      return 100 - rank;
    }
    if (rank == null) return 50;            // 暗牌，按中位处理
    if(meta&&meta.id===26&&hand&&hand.length)return cardGainValue(hand,rank)
    if (PICK_BIG[meta && meta.id]) return rank;           // 英姿/烈弓：明确要最大的
    if (act === 'take' || act === 'copy') return rank;    // 抢/复制最大的
    return 100 - rank;                      // 弃/塞回 最小的
  }

  /* 按 requiredGroups + min/max 选牌，返回 card id 数组（凑不够 min 就返回空） */

// No access to hidden hands. Evaluate a pickup followed by the best available lead.
function pickup279(E,h,offer=[],min=1,max=2,mayPass=true,random=false,M=null){
 const counts=E.countMap(h)
 const finish=a=>!!E.classify(a)||a.includes(16)&&a.includes(17)&&!!E.classify(a.filter(r=>r<16))
 if(!h.length||mayPass&&finish(h))return {take:false,why:'keep-finish',cards:[]}
 const cost=a=>{
  if(!a.length)return 0
  if(E.classify(a))return 1
  if(finish(a))return 2
  const split=E.splitHand(a.slice())
  let best=split.length
  if(M&&best>2&&a.length<=10){
   const pivot=Math.min(...a)
   for(const m of M.genMoves(a,null).filter(x=>x.ranks.includes(pivot)).slice(0,40)){
    const tail=a.slice()
    for(const r of m.ranks)tail.splice(tail.indexOf(r),1)
    best=Math.min(best,1+(E.classify(tail)?1:E.splitHand(tail).length))
    if(best===2)break
   }
  }
  return best
 }
 const baseline=cost(h)
 if(random){
  const rocket=h.includes(16)&&h.includes(17),tail=h.filter(r=>r<16)
  if(rocket&&tail.length===5&&Object.values(E.countMap(tail)).includes(4))
    return {take:true,why:'rocket-four-wing',cards:[]}
  let extra=0,improve=0,n=0
  for(let r=3;r<=17;r++){
   const w=(r>15?1:4)-(counts[r]||0)
   if(w<=0)continue
   const c=cost([...h,r]);n+=w
   if(c>baseline)extra+=w
   if(c<baseline||finish([...h,r]))improve+=w
  }
  const take=h.length>8||extra<=.68*n||improve>=.2*n
  return {take,why:take?'take-open':'avoid-extra',cards:[],extra,n}
 }
 const pool=offer.filter(c=>Number.isInteger(c.rank)&&c.rank>=3&&c.rank<=17)
 const seen=new Set()
 let value=mayPass?0:-Infinity,best={cards:[],take:false,why:'skip'}
 function evalSet(cards){
  if(cards.length<min||cards.length>max)return
  const ranks=cards.map(c=>c.rank),k=ranks.slice().sort().join()
  if(seen.has(k))return
  seen.add(k)
  const next=h.concat(ranks),freq=E.countMap(next)
  if(ranks.some(r=>freq[r]>(r>15?1:4)))return
  const whole=!!E.classify(next),lock=finish(next)
  const bomb=ranks.some(r=>freq[r]===4),rocket=next.includes(16)&&next.includes(17)&&ranks.some(r=>r>=16)
  const control=Math.max(...ranks),pair=ranks.some(r=>r>=12&&counts[r]===1)
  const delta=baseline-cost(next)
  if(mayPass&&!whole&&!lock&&!bomb&&!rocket&&(delta<0||delta===0&&(h.length<=5||control<=14||cards.length>1)))return
  let score=whole?500:lock?340:rocket?250:bomb?180:delta>0?80+delta*9:control>=15&&delta>=0?36:pair&&delta===0?12:-60
  score+=control*.1-3*cards.length
  if(score>value){value=score;best={cards:cards.map(c=>c.id),take:true,why:whole?'finish':lock?'rocket-finish':bomb?'bomb':'shape',delta}}
 }
 for(let i=0;i<pool.length;i++){
  evalSet([pool[i]])
  if(max>1)for(let j=i+1;j<pool.length;j++)if(pool[i].id!==pool[j].id)evalSet([pool[i],pool[j]])
 }
 return best
}

  function feedback231(v,d){
    const pool=(d.cards||[]).filter(c=>c&&c.id!=null&&!c.disabled&&!c.hidden)
    const result=pickup279(E,handRanks(v.hand),pool,Math.max(1,d.min||1),Math.min(2,d.max||2),d.offersCancel===true,false,M)
    return result.cards
  }
  function restore295(v){
    if(!v.canPass||v.lastPlay?.seat===v.selfSeat)return
    const hist=v.history||[]
    for(let i=hist.length-1;i>=0;i--){
      const play=hist[i]
      if(play.type!=='play')continue
      if(![0,1,2].includes(play.seat)||play.seat===v.selfSeat||v.lastPlay?.seat!=null&&play.seat!==v.lastPlay.seat)return
      const tail=hist.slice(i+1)
      if(tail.some(e=>e.type==='pass'&&e.seat===v.selfSeat)||tail.filter(e=>e.type==='pass').length>=2)return
      const full=handRanks(play.cards||[]),left=handRanks(v.lastPlay?.cards||[])
      if(!full.length||full.length<=left.length||!E.classify(full)||play.count>full.length||!full.every(r=>r>=3&&r<=17))return
      const gains=tail.filter(x=>x.type==='gain'&&[0,1,2].includes(x.seat)&&x.origin==='played'&&x.from===play.seat)
      if(gains.some(g=>!g.cards?.length||g.count>g.cards.length))return
      const gained=gains.flatMap(x=>handRanks(x.cards))
      const key=a=>a.slice().sort((a,b)=>a-b).join()
      if(gained.length&&key(left.concat(gained))===key(full))return {seat:play.seat,ranks:full,returned:!left.length&&gains.every(g=>g.seat===play.seat)}
      return
    }
  }
  function restore231(v){return restore295(v)?.ranks}
  function plain296(v,c){
    if(c.local||c.via||c.ids?.length!==1||c.ranks?.length!==1||c.wildRanks?.size||c.wildRanks&&Object.keys(c.wildRanks).length)return false
    const t=v.hand.find(t=>t.id===c.ids[0])
    return !!(t&&t.rank===c.ranks[0]&&!t.disabled&&!t.locked&&!t.hidden&&!t.wild&&!t.wildSkill&&!t.virtual)
  }
  function pickCards(v, d, meta) {
    if(meta?.id===15)return feedback231(v,d)
    var raw = d.cards || [], pool = [], i;
    for (i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (!c || c.id == null || c.disabled === true) continue;
      pool.push(c);
    }
    if (!pool.length) return [];
    var hand = v.hand || [];
    var min = d.min > 0 ? d.min : 1;
    var max = d.max > 0 ? d.max : min;
    /* 选几张要看动作语义，不能一律取 max：
     *   draw 摸牌 / copy 复制 —— 「获得固定张数」，多选了服务端直接拒（英姿 5 选 2 就卡在这）
     *   discard 弃牌 / take 抢牌 —— 削对手，越多次越好
     * 取 min 的那一侧永远能过；取 max 只在确实「多拿有收益」时才用。 */
    var act0 = meta ? meta.act : '';
    var want;
    if (act0 === 'discard' || act0 === 'take') want = max;      // 削对手，越多越好
    else if (d.min > 0) want = min;                             // 固定获得 N 张
    else want = max;                                            // 「至多 N 张」→ 拿满
    var need = Math.min(want, pool.length);
    var used = {}, out = [];
    // 1) requiredGroups 每组先占一张：漏组服务端不许 confirm
    var groups = d.requiredGroups || [];
    if(meta&&meta.id===11&&need===2&&!groups.length&&pool.length<=8&&!d.fromHand&&!d.giveFromHand&&pool.every(function(c){return Number.isInteger(c.rank)&&!c.wild&&!c.wildSkill})){
      var pair112=null,score112=-Infinity,base112=handRanks(hand)
      for(var u112=0;u112<pool.length;u112++)for(var v112=u112+1;v112<pool.length;v112++){
        var l112=pool[u112],r112=pool[v112]
        if(l112.id===r112.id)continue
        var add112=base112.concat([l112.rank,r112.rank]),cnt112=E.countMap(add112)
        var strength112=rankKeep(l112.rank)+rankKeep(r112.rank)-4*E.splitHand(add112).length
        if(cnt112[l112.rank]===4||cnt112[r112.rank]===4)strength112+=120
        if(cnt112[16]&&cnt112[17]&&(l112.rank>=16||r112.rank>=16))strength112+=150
        if(strength112>score112){score112=strength112;pair112=[l112.id,r112.id]}
      }
      if(pair112)return pair112
    }
    for (i = 0; i < groups.length; i++) {
      var g = groups[i], best = null, bestW = -1e9, j;
      for (j = 0; j < pool.length; j++) {
        var cj = pool[j];
        if (used[cj.id] || cj.choiceGroup !== g) continue;
        var w = wantCard(d, meta, cj, hand);
        if (w > bestW) { bestW = w; best = cj; }
      }
      if (best) { used[best.id] = 1; out.push(best); }
    }
    // 2) 剩下的按价值补到 need 张
    var rest = [];
    for (i = 0; i < pool.length; i++) if (!used[pool[i].id]) rest.push(pool[i]);
    rest.sort(function (a, b) { return wantCard(d, meta, b, hand) - wantCard(d, meta, a, hand); });
    while (out.length < need && rest.length) out.push(rest.shift());
    if (out.length < min) return [];
    var ids = [];
    for (i = 0; i < out.length; i++) ids.push(out[i].id);
    return ids;
  }

  /* 面板上「现在勾了哪几张」：一定重新读一次 view —— d.selected 是快照，
   * 勾选之后不会自己变。读不到就退回快照。 */
  function selectedNow(d) {
    var s = null;
    try {
      var nv = host.getView();
      var nd = nv && nv.decision;
      if (nd && nd.kind === 'skill-choice' && nd.selected && nd.selected.has) s = nd.selected;
    } catch (e) {}
    if (!s && d && d.selected && d.selected.has) s = d.selected;
    return s;
  }

  /* 把技能面板上的牌「勾」成恰好 ids 这几张。
   *
   * 这里是「技能不会自己选牌」的根因所在：包里的 begin('choose', id) 只认
   *   decision.options.some(o => o.id === id)
   * 也就是**按钮和座次**才走 choose；牌是本地集合 choiceCards，靠
   *   state.toggleChoiceCard(id) 勾选、再 confirm 时一起提交
   * 拿牌 id 去 host.choose() 时 begin 直接返回 null，submit 返回 false，
   * 屏幕上什么都不会发生 —— 于是 reconcile 永远过不去，最后等服务端超时。
   * 英姿（看 5 拿 2）、反馈（拿压你的 1-2 张）都是这种形状。
   *
   * host.choiceCard 是宿主补上的接口（包里没有现成的），没有它才退回 choose。
   * toggle 是「反选」：已勾的不能再点，多出来的（上一段留下的）要先取消，
   * 否则勾满 3 张而 max 是 2，confirm 直接不成立。 */
  function markCards(v, d, ids) {
    if (!host.choiceCard && !host.choose) return 0;
    var want = {}, i, sel = selectedNow(d), extra = [];
    for (i = 0; i < ids.length; i++) want[ids[i]] = 1;
    if (sel && sel.forEach) sel.forEach(function (id) { if (!want[id]) extra.push(id); });
    for (i = 0; i < extra.length; i++) {
      try { if (host.choiceCard) host.choiceCard(extra[i]); } catch (e) {}
    }
    for (i = 0; i < ids.length; i++) {
      if (sel && sel.has(ids[i])) continue;
      var r = false;
      if (host.choiceCard) { try { r = host.choiceCard(ids[i]) === true; } catch (e) { r = false; } }
      if (!r && host.choose) { try { r = host.choose(ids[i]) === true; } catch (e) { r = false; } }
    }
    var after = selectedNow(d), got = 0;
    if (after && after.has) for (i = 0; i < ids.length; i++) if (after.has(ids[i])) got++;
    return got;
  }

  /* 技能面板上的「确定/发动/获得」按钮。
   *
   * 为什么必须有它：服务端 canConfirmChoice() 的判定是
   *   `options.length && !targetChoices  →  直接 return false`
   * 也就是面板上一旦有选项，confirm 这条路就是死的，必须 choose 那个选项才算提交。
   * 以前 handleSkill 只会「选完牌就 confirm」，英姿这类「观看 5 张并获得 2 张」
   * 的面板（带一个「获得」按钮）就会永远提交不上去，卡到原生超时。
   *
   * 只认肯定项：取消/放弃/质疑这些一律不碰（质疑另有专门拦截）。 */
  function skillOption(d) {
    if (d.targetChoices === true) return null;          // 这时候 options 是「可给的人」，不是按钮
    var opts = (d.options || []).filter(function (o) {
      return o && o.id != null && o.enabled !== false;
    });
    if (!opts.length) return null;
    var NEG = /取消|不发|放弃|跳过|否|质疑/;
    if (opts.length === 1) {
      return NEG.test(String(opts[0].label || '')) ? null : opts[0];
    }
    for (var i = 0; i < opts.length; i++) {
      var lb = String(opts[i].label || '');
      if (NEG.test(lb)) continue;
      if (/发动|确定|确认|使用|继续|获得|是/.test(lb)) return opts[i];
    }
    return null;
  }

  /* ---------------- 逐技能策略：刀别对队友 ---------------- */
  /* act 只管「动作类型」，不管「牌从谁手里出」。同样是 take，机制差很远：
   *   hand     从对方【手牌】里抢/弃/扣 → 对方净少一张。抢队友就是拆队友的牌
   *            （冲阵拿掉队友的对子、破军扣走 3 张），一律不许打队友。
   *   pushBack 把已打出的牌塞回对方手里 → 他多一张、离出完更远，对队友也是纯拖累。
   *   lock     限制目标下一次行动（跳过压牌/强制选牌）→ 对队友等于帮他踩刹车。
   *   played   从对方【已打出的牌】里捡 → 对方手牌不减，谁出的都能捡，只看值不值。
   * 旧的 act 级打分只有在「目标里只剩队友」时才会把队友判成最优（队友 -1000 也照样被选），
   * 所以线上能看到冲阵拿队友的牌。这里补一层来源判定。
   * 表里没有的技能（copy/draw/buff/give）不拦：对自己或对队友都是正收益。 */
  var SK_SRC = {
    4: 'hand',        // 冲阵：压牌/被压后获得对方一张手牌
    8: 'hand',        // 奇袭：弃对方随机一张手牌
    12: 'lock',       // 国色：令其跳过下一次压牌
    16: 'pushBack',   // 刚烈：把压你的牌塞回打出者手里
    22: 'lock',       // 闭月：强制选中一张牌且禁主动技
    23: 'hand',       // 烈弓：弃被压者最大 5 张之一
    26: 'played',     // 红颜：捡别人打出的红桃（对方手牌不减，只看值不值）
    36: 'hand',       // 断粮：开局敌方弃 2 张
    45: 'hand',       // 挑衅：看 3 张弃 1
    46: 'hand',       // 破军：压牌后扣对方 3 张
    49: 'lock',       // 乱朝：明置目标手牌（明置是全场可见，等于把队友的牌给地主看）
    100: 'hand'       // 强易：拿一张还一张，对队友等于换走他的好牌
  };
  var SK_ENEMY = { hand: 1, lock: 1, pushBack: 1 };

  /* 队友判定：农民之间 role 相同（都是 3）；地主没有队友 */
  function isAlly(v, seat) {
    if (seat == null || seat === v.selfSeat) return false;
    var me = roleOf(v, v.selfSeat), r = roleOf(v, seat);
    return me != null && r != null && me === r;
  }

  /* 这段决策里的牌是从谁那儿来的。
   * 技能窗口紧跟在一次出牌之后，所以 lastPlay.seat 就是来源：
   *   冲阵「压牌后」→ lastPlay 是被压者；「被压后」→ 是压我的人；红颜 → 出红桃的人。
   * 牌 id 能和 lastPlay.cards 对上就更确定；对不上（服务端只发手牌副本）也认 lastPlay。 */
  function skillSrcSeat(v, d) {
    var pl = v && v.lastPlay, cards = (d && d.cards) || [], i, j;
    if (!pl || pl.seat == null) return null;
    var lp = pl.cards || [];
    for (i = 0; i < cards.length; i++) {
      if (!cards[i] || cards[i].id == null) continue;
      for (j = 0; j < lp.length; j++) {
        if (lp[j] && lp[j].id === cards[i].id) return pl.seat;
      }
    }
    return pl.seat;
  }

  function cardRankOf(d, id) {
    var arr = (d && d.cards) || [], i;
    for (i = 0; i < arr.length; i++) {
      if (arr[i] && arr[i].id === id && typeof arr[i].rank === 'number') return arr[i].rank;
    }
    return null;
  }

  /* 「白捡一张」值不值（只给 played 类用：红颜）。
   * 对方手牌不减，成本全在「这张牌会不会卡在我手里」：
   *   进手后总手数变少（补型/凑顺）→ 大赚；手里已有同点数（凑对/三/炸）→ 赚；
   *   2 和王单张能抢牌权 → 小赚；其余小散牌进手就是多一手 → 不值。 */
  function cardGainValue(hand, rank) {
    if (typeof rank !== 'number') return 0;
    var ranks = [], dup = 0, i;
    for (i = 0; i < (hand || []).length; i++) {
      if (!hand[i] || typeof hand[i].rank !== 'number') continue;
      ranks.push(hand[i].rank);
      if (hand[i].rank === rank) dup++;
    }
    var before = ranks.length ? E.splitHand(ranks).length : 0;
    var after = E.splitHand(ranks.concat([rank])).length;
    var g = (before - after) * 100;
    if (dup > 0) g += 60;
    if(dup===3)g+=130
    if((rank===16&&ranks.includes(17))||(rank===17&&ranks.includes(16)))g+=160
    if(ranks.length&&E.classify(ranks)&&!E.classify(ranks.concat([rank])))g-=180
    if (rank >= 15) g += 40;
    g += rankKeep(rank) * 0.2 - 20;
    return g;
  }

  /* 选目标：给牌优先队友（地主没有队友，就给敌人甩废牌），抢/削/锁只打敌人 */
  function pickSkillTarget(v, d) {
    if(skillMeta(d)?.id===8)return null
    var info160=skillMeta(d)
    var opts = (d.options || []).filter(function (o) {
      if(!o||o.id==null||o.enabled===false)return false
      if(info160?.id===44)return o.id===v.selfSeat||enemy160(v,o.id)
      if([23,46].includes(info160?.id))return enemy160(v,o.id)&&countOf(v,o.id)>1
      return o.id!==v.selfSeat;
    });
    if (!opts.length) return null;

    var meta = skillMeta(d);
    var giveMode = !!(meta && meta.act === 'give');
    /* 掠夺/限制类：目标里只剩队友 → 返回 null，由上层中止本次发动。
     * （以前不过滤，队友以 -1000 分成为「唯一候选」，反而被当成最优选打出去） */
    if (!giveMode && meta && SK_ENEMY[SK_SRC[meta.id]]) {
      opts = opts.filter(function (o) { return !isAlly(v, o.id); });
      if (!opts.length) return null;
    }
    if(answer166?.kind==='target'){
      const o=opts.find(x=>x.id===answer166.target)
      if(!o)return null
      if(meta?.id===44){
        const n=countOf(v,o.id)
        if(jieming220(E,v,opts)?.target!==o.id)return null
      }
      return o
    }
    var myRole = roleOf(v, v.selfSeat);
    var enemyRole = myRole === 1 ? 3 : 1;

    if(meta?.id===44){
      const plan=jieming220(E,v,opts)
      return opts.find(o=>o.id===plan?.target)||null
    }
    var best = null, bestScore = -1e9;
    for (var i = 0; i < opts.length; i++) {
      var o = opts[i];
      var isEnemy = roleOf(v, o.id) === enemyRole;
      var cnt = countOf(v, o.id);
      var s;
      if (giveMode) {
        // 给牌：农民喂队友；地主没队友，就把「左半边」废牌塞给敌人。
        // 塞给谁反过来算 —— 对手手牌越少越接近跑完，再帮他减一张更危险，
        // 所以优先塞手牌多的那个（他多一张废牌最难受）。
        s = isEnemy ? -1000 + cnt * 8 : 1000 - cnt * 8;
      } else {
        // 拿/削/锁：手牌越少越优先，拿他一张更可能拆掉成型牌
        s = (isEnemy ? 1000 : -1000) - cnt * 8;
      }
      if (s > bestScore) { bestScore = s; best = o; }
    }
    // 农民之间角色相同（都是 3），不能在这里按「同角色」把人排除掉——
    // 队友正是同角色。
    return best;
  }

  /* ---------------- 技能探针 ---------------- */
  /* 技能的真实下发形状（mode/min/max/requiredGroups/cards/options）光看描述猜不出来，
   * 先原样落一行 trace，等真打过几局再据实写策略。同一个决策只记一次。 */
  var lastProbeKey = null;

  function probeSkill(v, d, key, meta) {
    if (!TR || !TR.event || roundOver || key === lastProbeKey) return null;
    lastProbeKey = key;
    var i, opt = [], cds = [], counts = {}, ld = null;
    for (i = 0; i < (d.options || []).length && i < 6; i++) {
      var o = d.options[i];
      opt.push({ id: o && o.id, l: o && o.label, e: o && o.enabled !== false ? 1 : 0 });
    }
    for (i = 0; i < (d.cards || []).length && i < 10; i++) {
      var c = d.cards[i];
      cds.push({
        id: c && c.id, r: c && c.rank, g: c && c.choiceGroup,
        d: c && c.disabled ? 1 : 0, h: c && c.hidden ? 1 : 0
      });
    }
    for (i = 0; i < (v.seats || []).length; i++) {
      var s = v.seats[i];
      if (!s) continue;
      counts[s.id] = s.count;
      if (s.role === 1) ld = s.id;
    }
    try {
      return TR.event({
        k: 'sk', sid: d.skill, ti: d.title, md: d.mode,
        mt: meta ? { n: meta.name, a: meta.act, w: meta.when, v: meta.v } : null,
        no: (d.options || []).length, opt: opt,
        nc: (d.cards || []).length, cds: cds,
        mn: d.min, mx: d.max, rg: d.requiredGroups || null,
        gh: d.giveFromHand ? 1 : 0, fh: d.fromHand ? 1 : 0,
        tc: d.targetChoices ? 1 : 0, oc: d.offersCancel ? 1 : 0,
        cp: d.copyCard ? 1 : 0, cc: d.canConfirm ? 1 : 0,
        h: handRanks(v.hand), cn: counts, s: v.selfSeat, ld: ld, act: '?',
        /* 0.3.96：ch = 最终选了什么。0.3.95 的回放只记了 opt/cds（有哪些可选项），
         * 于是 456 条技能窗口全是黑盒 —— 「强易 换哪个对手、给哪张牌」无从评估。
         * 提交前由 noteCh() 回填：t 目标座位 / c 选中的牌 id / o 选项 id / g 发不发动。 */
        ch: null
      });
    } catch (e) { return null; }
  }

  /* 技能接管：按「选牌 → 选目标 → 选项 → 是否发动」四段走。
   * 以前只认给牌/选目标/唯一选项，其余一律取消或等原生超时 —— 用户看到的
   * 「技能都不会用」就是这么来的。 */
  // 只看当前手牌。冲阵不会预告拿到的牌，不能用事后的点数决定是否发动。
  function finishChong273(hand) {
    const h=handRanks(hand)
    if (!h.length || h.some(x=>!Number.isInteger(x)||x<3||x>17)) return null
    const one=E.classify(h)
    if (one) return {line:'finish',type:one.t,left:h.length}
    if (h.includes(16)&&h.includes(17)) {
      const tail=h.slice()
      tail.splice(tail.indexOf(16),1);tail.splice(tail.indexOf(17),1)
      const last=E.classify(tail)
      if(last) return {line:'rocket-finish',type:last.t,left:h.length}
    }
    return null
  }

  // A lingering native prompt must never go through the generic card picker again.
  function resume281(v,d){
    const t=ticket281
    if(!t||v.selfSeat!==t.me)return false
    if(motion230(v)!==t.motion){ticket281=null;return false}
    const cancel=why=>{
      if(!t.closed){
        t.closed=true
        if(d.canCancel)host.cancelOption?.()
        try{TR?.event?.({k:'verify281',sid:8,act:why,card:t.card})}catch{}
      }
      return true
    }
    if(!side351(v)?.foes.some(x=>x.id===t.target351))return cancel("role321")
    if(now()-t.at>2200||hand200(v)!==t.hand||d.targetChoices||v.turnSeat!==v.selfSeat)return cancel('stale')
    if(t.native288&&t.submitted&&!t.second288&&d.local===false&&d.cards?.some(c=>c.id===t.card)){
      t.second288=true;t.submitted=false
    }
    if(t.submitted||t.closed)return true
    const card=d.cards?.find(c=>c.id===t.card&&c.rank===t.rank&&!c.hidden&&!c.disabled)
    if(!card||!v.hand.slice(0,Math.ceil(v.hand.length/2)).some(c=>c.id===t.card))return cancel('unavailable')
    if(markCards(v,d,[t.card])!==1)return true
    const live=host.getView(),z=live?.decision
    if(!liveQixi321(v,t.target351)||live.selfSeat!==t.me)return cancel("role321")
    if(!z||z.key!==d.key||z.skill!==8||z.targetChoices||!z.canConfirm||z.selected?.size!==1||!z.selected.has(t.card)||hand200(live)!==t.hand)return true
    if(host.confirm()!==true)return cancel('declined')
    t.submitted=true
    const row=t.row188||{}
    row.submitted=true;row.effect200='pending'
    pending188.set(8,{...t.start249,row,start:t.initial188,history210:t.startHistory230,card230:t.card,rank230:t.rank,target230:t.target351,hand:t.hand,time:now()});receipt303(8,pending188.get(8),"submitted")
    if(!t.native288)attempts358++;busyUntil=now()+850;fresh159=true;empty159=0
    try{TR?.event?.({k:'verify281',sid:8,act:'submitted',card:t.card})}catch{}
    return true
  }
  function handleSkill(v, d, key) {
    var tok = attachToken;
    var meta = skillMeta(d);
    if(d.skill===8&&d.manual301===true&&!ticket281?.localAuto301)return
    if((d.skill===8||meta?.id===8)&&resume281(v,d))return
    if(d.skill===8||meta?.id===8)return
    var pr = probeSkill(v, d, key, meta);
    function note(a) { if (pr) pr.act = a; }
    function noteCh(o) { if (pr) pr.ch = o; }
    function lock() { lastDecKey = key; lastDecAt = now(); stats.decisions++; }

    /* 提交后复核。
     *
     * 为什么会卡住：技能面板的提交口不统一 —— 有的是「选牌 → 确定」，有的是
     * 「选牌 → 点『获得』按钮」，还有 giveFromHand 的 giveCard 直提。
     * 猜错的那条路调用不会报错（host.confirm() 只是点了那个 disabled 的按钮），
     * 于是 view 一直停在同一个 decision 上，handleDecision 又因为 key 没变而
     * 6 秒内不再重试 —— 用户看到的就是「卡住」，最后等服务端超时兜底。
     *
     * 所以每次提交后都回来看一眼：还是同一段 → 换另一种提交方式再试一次；
     * 两边都不行就长锁交回原生。绝不重复发包（重复 giveCard 会把牌送两次）。 */
    function verifySubmit(tok2, key2, alt, ms) {
      setTimeout(function () {
        if (tok2 !== attachToken || !active) return;
        var nv = null;
        try { nv = host.getView(); } catch (e) { return; }
        if (!nv) return;
        if (!nv.decision || nv.decision.kind !== 'skill-choice') return;   // 推进了，成功
        if (decKey(nv) !== key2) return;                                    // 换段了，成功
        if (alt) {
          log('技能提交未生效，换一种提交方式');
          try { alt(); } catch (e) {}
          verifySubmit(tok2, key2, null, 1200);
          return;
        }
        log('技能两种提交方式都无效，交回原生');
        lastDecKey = key2;
        lastDecAt = now() + 60000;      // 设成未来时间 = 长时间不再重试同一段
        busyUntil = now() + 900;
      }, ms || 1000);
    }
    /* 判定不该发（或不该按这套参数发）时收手：能取消就取消，不能取消就交回原生 */
    function abortSkill(a, msg) {
      note(a);
      if (d.offersCancel === true) {
        lock();
        busyUntil = now() + 900;
        log(msg);
        setTimeout(function () {
          if (tok !== attachToken) return;
          if (a==='skip-chong-finish') {
            const current=host.getView()
            if (!current || decKey(current)!==key || skillMeta(current.decision)?.id!==4 ||
                current.decision.offersCancel!==true || hand200(current)!==hand200(v)) return
          }
          try { host.cancelOption(); } catch (e) {}
        }, 200);
      } else {
        lastDecKey = key; lastDecAt = now();
        log(msg + '（不可取消，等原生）');
      }
    }

    var cards = d.cards || [];
    /* min=0 也要走选牌段：「至多获得 N 张」这种技能下发的是 min:0 / max:N，
     * 老条件只看 min 会漏进来，于是跳过选牌直接点「获得」按钮 —— 一张都没选，
     * 服务端不认，照样卡住。 */
    var needCards = cards.length > 0 &&
      ((d.max > 0) || (d.min > 0) || (d.requiredGroups && d.requiredGroups.length));

    if(meta&&[23,46].includes(meta.id)&&!d.targetChoices){
      const seat=pressed160(v)
      noteCh({pressed160:seat})
      if(!enemy160(v,seat)||countOf(v,seat)===1){abortSkill('protect160',meta.name+'·目标不明、友方或仅余一张，取消');return}
    }
    /* 纯「确认型」技能的队友拦截（0.3.99）。
     *
     * 段 1 里那条来源检查带了 `d.targetChoices !== true` 的前置条件，于是
     * **既没有选牌段、也没有选人段的 confirm 型技能整段绕过去了**：
     * 冲阵（id 4）压牌后只弹一个确认窗，直接在段 4 点「发动」—— 拿走了队友一张手牌。
     * 用户线上实测（`赵云·冲阵 对队友使用`）就是这条。
     *
     * 这里单独补一层：只对「纯确认型」生效，不动其他技能的行为 ——
     * 强易那种「拿一张还一张」有选牌段，仍走原来的打分（换牌可能有益）。 */
    if (!needCards && d.targetChoices !== true && !d.giveFromHand) {
      var sk0 = meta ? SK_SRC[meta.id] : '';
      if (sk0 && SK_ENEMY[sk0]) {
        var src0 = [23,46].includes(meta.id)?pressed160(v):skillSrcSeat(v, d);
        if (src0 != null && isAlly(v, src0)) {
          abortSkill('skip-ally', '技能·' + (meta.name || meta.id) + ' 来源是队友，不发动');
          return;
        }
      }
    }

    if (meta?.id===4 && !needCards && !d.targetChoices && !d.giveFromHand && d.offersCancel===true) {
      const line=finishChong273(v.hand)
      if(!line){
        const plan=pickup279(E,handRanks(v.hand),[],1,2,true,true,M)
        if(!plan.take){
          noteCh({g:0,guard273:{line:plan.why},extra279:[plan.extra,plan.n]})
          abortSkill('skip-chong-finish','冲阵·新增散牌风险偏高，取消拿牌')
          return
        }
      }
      if (line) {
        noteCh({g:0,guard273:line})
        abortSkill('skip-chong-finish','冲阵·保留'+(line.line==='finish'?'整手收尾':'王炸后收尾')+'，取消拿牌')
        return
      }
    }

    // 段 1：选牌（含「选牌 + 选目标」的组合技能）
    if (needCards) {
      var ids = pickCards(v, d, meta);
      if([15,18].includes(meta?.id))try{
        const opts=(d.cards||[]).filter(c=>!c.hidden&&!c.disabled&&Number.isInteger(c.rank))
        TR?.event?.({k:'menu370',pkg:'0.3.500',sid:meta.id,visible370:opts.map(c=>c.rank).slice(0,32),pick370:opts.filter(c=>ids.includes(c.id)).map(c=>c.rank),before370:handRanks(v.hand).slice(0,32)})
      }catch{}
      if(meta?.id===15&&!ids.length&&d.offersCancel){abortSkill('skip-feedback','反馈不改善手牌，放弃');return}
      if (!ids.length) { note('skip'); log('技能·选牌 无可用候选，等原生'); return; }
      /* 掠夺型（冲阵/破军/烈弓…）：没有「选人」这一段时，牌是直接下发对方手牌的副本，
       * 只能靠 lastPlay 认来源。来源是队友就别拿 —— 拿一张队友就少一张成型牌。 */
      var srcKind = meta ? SK_SRC[meta.id] : '';
      if (srcKind && SK_ENEMY[srcKind] && d.targetChoices !== true) {
        var srcSeat = [23,46].includes(meta.id)?pressed160(v):skillSrcSeat(v, d);
        if (srcSeat != null && isAlly(v, srcSeat)) {
          abortSkill('skip-ally', '技能·拿牌 牌来自队友，不发动（' + (meta.name || meta.id) + '）');
          return;
        }
      }
      /* 捡牌型（红颜）：对方手牌不减，成本只在卡不卡手 —— 进手只是多一手废牌就别捡 */
      if (srcKind === 'played'&&meta?.id!==15) {
        var bestGain = -1e9, gi;
        for (gi = 0; gi < ids.length; gi++) {
          var gr = cardRankOf(d, ids[gi]);
          if (gr == null) { bestGain = 1; break; }               // 暗牌看不到点数，按可捡处理
          var gv = cardGainValue(v.hand, gr);
          if (gv > bestGain) bestGain = gv;
        }
        if (bestGain < 0) {
          abortSkill('skip-waste', '技能·捡牌 进手只会多一手废牌，不发动（' + (meta.name || meta.id) + '）');
          return;
        }
      }
      var tid = null;
      if (d.targetChoices === true) {
        var tp = pickSkillTarget(v, d);
        if (!tp) { abortSkill('skip', '技能·选牌 没有该打的目标，不发动'); return; }
        tid = tp.id;
        // 给牌给敌方 = 甩废牌，代价太高（拆牌型/送 A 以上）宁可不发
        var bc1 = giveBlockCost(v, d, meta, tid, ids);
        if (bc1) { abortSkill('skip-cost', '技能·给牌 给敌方代价 ' + Math.round(bc1) + ' 偏高，不发动'); return; }
      }
      lock();
      var opt1 = skillOption(d);
      var wc = 320 + Math.floor(Math.random() * 380);
      busyUntil = now() + wc + 1700;
      note(tid != null ? 'cards+target' : (opt1 ? 'cards+opt' : 'cards'));
      noteCh({ t: tid, c: ids.join(','), o: opt1 ? opt1.id : null });
      log('技能·选牌 ' + ids.length + ' 张' +
        (tid != null ? ' + 目标 ' + tid : '') +
        (opt1 ? ' + 按钮 ' + (opt1.label || opt1.id) : '') +
        (meta ? '（' + meta.name + '）' : ''));
      setTimeout(function () {
        if (tok !== attachToken) return;
        // giveFromHand 的提交口是 give-card（choose 只是预览）；其余技能的牌走 choiceCard 勾选
        var sub = function () {
          if (tok !== attachToken) return;
          if (d.giveFromHand) {
            try { host.giveCard(ids[0]); } catch (e) {}
          } else {
            var got = markCards(v, d, ids);
            if (got < ids.length) { log('技能·选牌 只勾上 ' + got + '/' + ids.length + ' 张'); recordSkillFail(); }
          }
          setTimeout(function () {
            if (tok !== attachToken) return;
            // 面板上有「获得/确定」按钮就点按钮：这条路 confirm 恒为无效
            if (opt1) { try { host.choose(opt1.id); } catch (e) {} }
            else { try { host.confirm(); } catch (e) {} }
          }, 200);
        };
        if (tid != null) {
          try { host.choose(tid); } catch (e) {}
          setTimeout(sub, 160);
        } else {
          sub();
        }
        // 备选：按最新 view 把牌勾成该有的那几张再 confirm（toggle 是反选，重勾会把牌取消），
        // 不重发选牌/给牌（重复 giveCard 会把牌送两次）
        verifySubmit(tok, key, d.giveFromHand ? null : function () {
          var got = markCards(v, d, ids);
          if (got < ids.length) log('技能·选牌 补勾只到 ' + got + '/' + ids.length + ' 张');
          setTimeout(function () { try { host.confirm(); } catch (e) {} }, 240);
        }, 1100);
      }, wc);
      return;
    }

    // 段 2：从自己手牌给一张（giveFromHand 时 canConfirm 恒为 false，必须 giveCard 直提）
    if (d.giveFromHand === true) {
      var g = pickGiveCard(v, d);
      if (!g) { note('skip'); log('技能·给牌 无可用候选，等原生'); return; }
      var gt = null;
      if (d.targetChoices === true) {
        var gp = pickSkillTarget(v, d);
        if (!gp) { abortSkill('skip', '技能·给牌 没有该给的人，不发动'); return; }
        gt = gp.id;
      }
      // 地主把废牌塞给农民也是该发的；只有代价过高（拆牌型/送 A 以上）才收手
      var bc2 = giveBlockCost(v, d, meta, gt, [g.card.id]);
      if (bc2) { abortSkill('skip-cost', '技能·给牌 代价 ' + Math.round(bc2) + ' 偏高，不发动'); return; }
      lock();
      var opt2 = skillOption(d);
      var w2 = 350 + Math.floor(Math.random() * 400);
      busyUntil = now() + w2 + 1500;
      note(gt != null ? 'give+target' : 'give');
      noteCh({ t: gt, c: String(g.card.id), o: opt2 ? opt2.id : null, cost: Math.round(g.cost) });
      log('技能·给牌 ' + (g.card.face || g.card.rank) + '（代价 ' + Math.round(g.cost) + '）' +
        (gt != null ? ' + 目标 ' + gt : '') +
        (opt2 ? ' + 按钮 ' + (opt2.label || opt2.id) : ''));
      setTimeout(function () {
        if (tok !== attachToken) return;
        if (gt != null) { try { host.choose(gt); } catch (e) {} }
        var ok = false;
        try { ok = host.giveCard(g.card.id) === true; } catch (e) { ok = false; }
        if (ok && opt2) {
          setTimeout(function () {
            if (tok !== attachToken) return;
            try { host.choose(opt2.id); } catch (e) {}
          }, 180);
        }
        // giveFromHand 这一路的 confirm 恒为无效（canConfirmChoice 直接判 false），
        // 备选拿不出更好的动作，没生效就交回原生，别瞎重发
        if (ok) verifySubmit(tok, key, null, 1100);
        if (!ok) {
          skillRetry++;
          if (skillRetry >= 2) {
            log('技能·给牌 提交失败已达上限，交回原生');
            lastDecKey = key;           // 锁住，别再刷
            return;
          }
          log('技能·给牌 提交失败，重试一次');
          lastDecKey = null;            // 允许下个 tick 重试
          busyUntil = now() + 700;
        } else {
          skillRetry = 0;
        }
      }, w2);
      return;
    }

    // 段 3：只选目标（targets 型 choose 只是预览，必须再 confirm 才真正发包）
    if (d.targetChoices === true) {
      var pick = pickSkillTarget(v, d);
      if (!pick) { abortSkill('skip', '技能·选目标 没有该选的人，不发动'); return; }
      lock();
      var w1 = 320 + Math.floor(Math.random() * 400);
      busyUntil = now() + w1 + 1700;
      note('target');
      noteCh({ t: pick.id, n: countOf(v, pick.id) });
      if(pr&&meta?.id===44){const plan=jieming220(E,v,d.options||[]);pr.reason220=plan?.reason220;pr.pressure220=plan?.pressure220}
      const start220=uses188(v,44)
      function confirm220(){
        if(tok!==attachToken||roundOver||!active)return
        if(meta?.id===44){
          const live=host.getView(),dd=live?.decision
          if(skillMeta(dd||{})?.id!==44||!dd.targetChoices||!dd.selectedOptions?.has(pick.id)||!dd.canConfirm)return
          const t=live.seats.find(a=>a.id===pick.id)
          if(!t||jieming220(E,live,dd.options||[])?.target!==pick.id)return
          if(pr?.submitted220)return
          if(host.confirm()===true&&pr){
            pr.submitted220=true
            pending188.set(44,{row:pr,start:start220,hand:hand200(v),time:now()});receipt303(44,pending188.get(44),"submitted")
          }
        }else host.confirm()
      }
      log('技能·选目标 ' + (pick.label || pick.id) + '（其手牌 ' + countOf(v, pick.id) + ' 张）');
      setTimeout(function () {
        if (tok !== attachToken) return;
        try { host.choose(pick.id); } catch (e) {}
        setTimeout(function () {
          if (tok !== attachToken) return;
          var nv = null;
          try { nv = host.getView(); } catch (e) {}
          var nd = nv && nv.decision;
          // 只有在「还是同一段选人」时才复核选中状态；
          // 如果服务端已经推进到下一段（cards 型），直接返回，交给下个 tick 处理。
          if (!nd || nd.kind !== 'skill-choice' || nd.targetChoices !== true) return;
          var picked = !!(nd.selectedOptions && nd.selectedOptions.has && nd.selectedOptions.has(pick.id));
          if (!picked) {
            try { host.choose(pick.id); } catch (e) {}  // 没选上，补一次
            setTimeout(function () { try { confirm220(); } catch (e) {} }, 180);
            return;
          }
          try { confirm220(); } catch (e) {}
        }, 200);
      }, w1);
      verifySubmit(tok, key, function () { try { confirm220(); } catch (e) {} }, 1100);
      return;
    }

    // 段 4：有选项 —— 唯一项直接选；多项只认「发动/确定」这类肯定项
    var opts = [];
    for (var oi = 0; oi < (d.options || []).length; oi++) {
      var op = d.options[oi];
      if (op && op.id != null && op.enabled !== false) opts.push(op);
    }
    if (opts.length) {
      // 「质疑」是赌对方扣置牌的真假：猜对了只让他收回牌，猜错了罚我「下次不能压」。
      // 扣的是什么完全看不到，无从判断，所以一律不赌 —— 直接放弃质疑。
      // （蛊惑被质疑的窗口就是这种形状：opt 只有「质疑」，唯一项会被无脑选中）
      for (var qi = 0; qi < opts.length; qi++) {
        if (/质疑/.test(String(opts[qi].label || ''))) {
          abortSkill('skip-query', '技能·质疑 无依据不赌，放弃');
          return;
        }
      }
      var chosen = opts.length === 1 ? opts[0] : null;
      if (!chosen) {
        for (var k = 0; k < opts.length; k++) {
          var l = String(opts[k].label || '');
          if (/取消|不发|放弃|跳过|否/.test(l)) continue;
          if (/发动|确定|确认|使用|继续|是/.test(l)) { chosen = opts[k]; break; }
        }
      }
      if (chosen) {
        lock();
        busyUntil = now() + 1500;
        note(opts.length === 1 ? 'only-option' : 'option');
        noteCh({ o: chosen.id, l: chosen.label });
        log('技能·选项 ' + (chosen.label || chosen.id) + '（共 ' + opts.length + ' 项）');
        setTimeout(function () {
          if (tok !== attachToken) return;
          try { host.choose(chosen.id); } catch (e) {}
          setTimeout(function () {
            if (tok !== attachToken) return;
            try { host.confirm(); } catch (e) {}
          }, 180);
        }, 350);
        return;
      }
    }

    // 段 5：空决策 = 「是否发动【X】？」→ 按技能先验决定发不发
    if (d.canConfirm === true) {
      var want = meta ? meta.v : 60;
      /* 掠夺/限制型：这一次触发如果是队友造成的（被队友压、队友出的牌），连问都别问。
       * 空决策里没有目标可选，只能靠 lastPlay 判；判不出来（null）就按原先验走。 */
      if (meta && SK_ENEMY[SK_SRC[meta.id]]) {
        var src5 = skillSrcSeat(v, d);
        if (src5 != null && isAlly(v, src5)) want = 0;
      }
      // 地主手上要是一张能甩的废牌都没有（全是 A/2/王），就别浪费限次：
      // 点进去也只会被 giveBlockCost 拦回来，白白消耗一次
      if (meta && meta.act === 'give' && roleOf(v, v.selfSeat) === 1) {
        var hh = v.hand || [], hasDead = false;
        for (var di = 0; di < hh.length; di++) {
          if (!hh[di] || typeof hh[di].rank !== 'number') continue;
          var dc = giveCost(hh, {
            id: hh[di].id, rank: hh[di].rank,
            wild: hh[di].wild, wildSkill: hh[di].wildSkill
          });
          if (dc <= GIVE_TO_ENEMY_MAX) { hasDead = true; break; }
        }
        if (!hasDead) want = 0;
      }
      lock();
      if (want >= 55) {
        busyUntil = now() + 1200;
        note('trigger-yes');
        noteCh({ g: 1, v: want });
        log('发动技能 ' + (meta ? meta.name : d.title || '') + '（先验 ' + want + '）');
        setTimeout(function () {
          if (tok !== attachToken) return;
          try { host.confirm(); } catch (e) {}
        }, 300);
      } else {
        busyUntil = now() + 900;
        note('trigger-no');
        noteCh({ g: 0, v: want });
        log('不发动 ' + (meta ? meta.name : d.title || '') + '（先验 ' + want + '）');
        setTimeout(function () {
          if (tok !== attachToken) return;
          try { host.cancelOption(); } catch (e) {}
        }, 200);
      }
      return;
    }

    if (d.offersCancel === true) {          // ← view 里的字段名是 offersCancel，不是 canCancel
      lock();
      busyUntil = now() + 900;
      note('cancel');
      log('跳过技能 ' + (d.title || d.mode || ''));
      setTimeout(function () {
        if (tok !== attachToken) return;
        try { host.cancelOption(); } catch (e) {}
      }, 200);
      return;
    }

    note('wait');
    lastDecKey = key; lastDecAt = now();
    log('未接管的技能 ' + (d.mode || '') + '（' + (d.title || '无题') + '），等原生超时');
  }

  /* 选将：技能强度 + 武将档位 + 手牌协同。候选自带 skills:[id...]，见 general.js。
   * 0.3.93：不再要求「候选带技能」才打分 —— 服务端经常不带 skills，
   * 旧逻辑这时直接取第一个候选（等于随机选将，用户反馈「不选强将」就是这个）；
   * general.js 里有本地武将表兜底，所以无脑交给 G.pick，只有它给不出结果才退回首个。 */
  // Only the in-game draft is authoritative. No server action can enable this preference.
  const swapKey275='xcPokerAutoSwap.v1'
  let swapOn275=false,draft275=null
  try{swapOn275=localStorage.getItem(swapKey275)==='1'}catch(_){}
  function setSwap275(on){
    swapOn275=on===true
    if(!swapOn275&&draft275)draft275.done=true
    try{localStorage.setItem(swapKey275,swapOn275?'1':'0')}catch(_){}
    return swapOn275
  }
  function traceSwap275(state,action,extra={}){
    try{TR?.event?.({k:'swap275',pkg:'0.3.500',act:action,attempts:state.count,...extra})}catch(_){}
  }
  const BOARD284={"44": 1, "8": 2, "14": 3, "5": 4, "42": 5, "46": 6, "9": 7, "24": 8, "47": 9, "36": 10, "4": 11, "23": 12, "48": 13, "40": 14, "11": 15, "12": 16, "25": 17, "3": 18, "43": 19, "15": 20, "28": 21, "7": 22, "39": 23, "32": 24, "2": 25, "10": 26, "1": 27, "18": 28, "35": 29, "49": 30, "26": 31, "27": 32, "29": 33, "22": 34, "20": 35, "16": 36, "41": 37, "21": 38, "13": 39, "37": 40, "6": 41, "38": 42, "17": 43, "45": 44, "34": 45, "33": 46}
  function trySwap275(v){
    const d=v.decision
    if(!swapOn275&&!draft275?.pending)return false
    if(!active||!enabled||roundOver||!host?.swap275||d?.kind!=='general')return false
    const opts=d.options||[],ids=opts.map(o=>o?.id),t=now()
    const key=d.draftKey??d.key
    if(key==null||opts.length!==3||new Set(ids).size!==3||!ids.every(n=>Number.isSafeInteger(n)&&n>0))return false
    if(!draft275||draft275.key!==key||draft275.me!==v.selfSeat){
      draft275={key,me:v.selfSeat,used:new Set(),pending:null,done:false,count:0,start:t,ids}
    }
    const state=draft275
    function finish(reason,extra={}){
      state.done=true;state.pending=null;traceSwap275(state,reason,extra);return false
    }
    if(v.pending||v.trustee||v.trusteePending||v.leaving||v.ended)return true
    const tr=host.getTransport?.(),remain=host.time275?.()
    const delta=ids.map((id,i)=>id!==state.ids[i]?i:-1).filter(i=>i>=0)
    if(state.pending){
      const p=state.pending
      if(!delta.length){
        if(t-p.at<2100&&remain>1800)return true
        return finish('timeout',{slot:p.slot,from:p.from})
      }
      if(delta.length!==1||delta[0]!==p.slot)return finish('unexpected-refresh')
      state.ids=ids;state.pending=null;state.start=t
      traceSwap275(state,'refreshed',{slot:p.slot,from:p.from,to:ids[p.slot]})
    }else if(delta.length&&!state.done)return finish('manual-refresh')
    if(state.done||!swapOn275)return false
    if(d.selectedOptions?.size||d.canConfirm===true)return finish('manual-selection')
    if(opts.some(o=>o.enabled===false))return finish('unavailable')
    if(opts.some(o=>[8047,8013,8008,8031].includes(generalId500(o))))return finish('priority500')
    const top=opts.map(o=>G.official244(o)).filter(Boolean).sort((a,b)=>a.rank-b.rank)[0]
    if(top)return finish('top10',{rank:top.rank})
    if(state.count>=3)return finish('limit')
    if(!Number.isFinite(remain)||remain<4200)return finish('deadline')
    if(!tr?.canSwapGeneral||opts.some(o=>!G.resolveIds(o).length))return finish('unknown')
    const order=orders500[(lock500()==='A'?'A':'B')+order500(v)]
    const ranked=G.pick(opts,{v144:true,visible144:[],hand:handRanks(v.hand)}).ranked.slice().sort((a,b)=>order.indexOf(generalId500(opts.find(o=>o.id===a.id)||a))-order.indexOf(generalId500(opts.find(o=>o.id===b.id)||b)))
    if(ranked.length!==3)return finish('unrated')
    let row=ranked.slice().reverse().find(o=>{
      const slot=ids.indexOf(o.id)
      return slot>=0&&!state.used.has(slot)&&opts[slot].canSwap===true&&tr.canSwapGeneral(o.id)===true
    })
    if(!row)return finish('exhausted')
    let slot=ids.indexOf(row.id)
    {
      const ranks=opts.map(o=>{const a=G.resolveIds(o).filter(i=>i!==100);return a.length===1?BOARD284[a[0]]:null})
      if(ranks.every(Number.isInteger)&&ranks[slot]>=11&&ranks[slot]<=15&&ranks.filter(n=>n<=15).length===1)
        {
          const alt=ranked.slice().reverse().find(o=>{
            const j=ids.indexOf(o.id)
            return j>=0&&j!==slot&&!state.used.has(j)&&opts[j].canSwap===true&&tr.canSwapGeneral(o.id)===true
          })
          if(!alt)return finish('protect284',{slot,rank:ranks[slot]})
          row=alt;slot=ids.indexOf(row.id)
        }
    }
    const result=host.swap275(slot,row.id,ids,key)
    if(result==='loading'&&t-state.start<850)return true
    if(result!=='requested')return finish(['empty','manual','stale'].includes(result)?result:'unavailable',{slot})
    state.used.add(slot);state.count++
    state.pending={slot,from:row.id,at:t}
    traceSwap275(state,'requested',{slot,from:row.id,ids})
    log('自动换将 · 第 '+(slot+1)+' 格，等待候选刷新')
    return true
  }


  function pickGeneral(v, options) {
    if (G && G.pick) {
      try {
        var hero = roleOf(v, v.selfSeat);
          var ld120=(v.seats||[]).find(function(t){return t.role===1})
          var pos120=ld120?(v.selfSeat-ld120.id+3)%3:null
        var visible144=hero===1?oppSkillLists(v):[]
        var r = G.pick(options, {
          v144:true, visible144:visible144,
          hand: handRanks(v.hand),passCaps112:passCaps112(v),
          role: hero === 1 ? 'L' : (hero === 3 ? 'F' : ''),pos120:pos120,
          selfSeat: v.selfSeat
        });
        const board244=r.option&&G.official244(r.option)
        if((!board244||answer166?.champ272?.key==='pick'&&answer166.champ272.status==='used')&&answer166?.kind==='general'&&options[answer166.index]?.enabled!==false&&options[answer166.index]){
          r={...r,option:options[answer166.index],score:answer166.score,reason:answer166.champ272?.status==='used'?'G'+answer166.champ272.gen+' 冠军选将':'V8 云端选将 评级修正 '+(answer166.delta||0)}
        }
        const preferred500=pick500(options,v)
        if(preferred500){
          const list=orders500[(lock500()==='A'?'A':'B')+order500(v)]
          const ranked=options.map(o=>({...o,score:100-list.indexOf(generalId500(o)),reason:'选将优先级'})).sort((a,b)=>b.score-a.score)
          const choice=ranked.find(o=>o.id===preferred500.id)
          r={...r,option:preferred500,reason:'选将优先级',score:choice.score,ranked:[choice,...ranked.filter(o=>o!==choice)]}
        }
        if (r && r.option) {
          var second = (r.ranked && r.ranked.length > 1)
            ? '，次选 ' + r.ranked[1].label + '(' + r.ranked[1].score + ')'
            : '';
          log('选将 ' + (r.option.label || r.option.id) + ' score=' + r.score +
            '（' + r.reason + second + '）');
          /* 0.3.94：选将也进回放。原来回放里只有出牌决策，用户反馈「不选强将」时
           * 只能看日志、没法批量核「选的是 S 档还是兜底」。字段尽量短：
           *   opt 候选 [{l 名字, s 技能写法, o?}]，pick 最终选的 id，
           *   sc/rs 打分明细，top 前四名（含档位 t），fb=1 表示打分失败退回第一个。 */
          if (TR && TR.event) {
            try {
              TR.event({
                k: 'gen', ti: '选将', pkg:'0.3.500',pos144:pos120,role144:hero,hand144:handRanks(v.hand),visible144:visible144,pick: r.option.id, l: r.option.label,
                board244:G.official244(r.option),mode500:current500,sc: r.score, rs: r.reason, fb: 0,
                opt: options.map(function (o) {
                  return { l: o.label, s: (o.skills || []).join('|') };
                }),
                top: (r.ranked || []).slice(0, 4).map(function (x) {
                  return { l: x.label, ev144:x.evidence144, sc: x.score, t: x.tier || '', rs: x.reason || '' };
                })
              });
            } catch (e) { }
          }
          return r.option;
        }
      } catch (e) { try{const option=pick500(options,v);if(option)return option}catch{} }
    }
    if (TR && TR.event) {
      try {
        TR.event({
          k: 'gen', ti: '选将', pick: null, l: null, sc: 0, rs: '打分失败·取第一个', fb: 1,
          opt: options.map(function (o) {
            return { l: o.label, s: (o.skills || []).join('|') };
          }), top: []
        });
      } catch (e) { }
    }
    for (var k = 0; k < options.length; k++) {
      if (options[k] && options[k].id != null) return options[k];
    }
    return null;
  }

  function handleDecision(v) {
    var d = v.decision;
    if (!d) return;
    var key = decKey(v);
    if (key === lastDecKey && now() - lastDecAt < 6000) return;   // 同一决策不重复提交

    // 技能不经过 transport（走 host.choose/giveCard/confirm），先单独处理，
    // 免得 transport 一时拿不到就把技能也丢给原生超时。
    if (d.kind === 'skill-choice') { handleSkill(v, d, key); return; }

    var t = host.getTransport();
    if (!t) return;

    // 叫分：现在轮到我抢地主时插件会下发一个 kind="bid" 的 decision，
    // 不在这里处理的话会落到“等原生超时”，白白空等。
    if (d.kind === 'bid') {
      var bd = bidDecision(v);
      var grab = bd.grab;
      lastDecKey = key; lastDecAt = now();
      stats.decisions++;
      busyUntil = now() + 700 + Math.floor(Math.random() * 700);
      var okBid = false;
      try { okBid = t.bid(grab) === true; } catch (e) { okBid = false; }
      confirm480(bd,okBid);if(okBid&&grab)called434=true
      if(bd.audit144&&TR&&TR.event)try{TR.event({...bd.audit144,sent:okBid?'accepted':'rejected'})}catch(_){}
      log('叫分 ' + (grab ? '叫' : '不叫') + ' 强度=' + bd.score + '（' + bd.why + '）' +
        (okBid ? '' : ' 发送失败，交回原生'));
      if (!okBid) { lastDecKey = null; busyUntil = now() + 900; }
      return;
    }

    if (d.kind === 'general') {
      var opts = [];
      for (var i = 0; i < (d.options || []).length; i++) {
        var o = d.options[i];
        if (o && o.id != null && o.enabled !== false) opts.push(o);
      }
      if (!opts.length) return;
      const fingerprint=JSON.stringify([v.selfSeat,opts.map(o=>o.id)])
      if(TR&&TR.all&&TR.round){
        const rows=TR.all().filter(x=>x.r===TR.round()&&x.out==null)
        if(rows.some(x=>x.state120||x.k==='bid144')||gen200&&gen200!==fingerprint&&rows.some(x=>x.k==='gen'))TR.beginRound(true)
      }
      gen200=fingerprint
      var pick = pickGeneral(v, opts);
      const rec210=TR?.all&&TR.round&&TR.all().find(x=>x.r===TR.round()&&x.k==='gen'&&x.pick===pick?.id)
      if(rec210){rec210.expected210=opts.find(o=>o.id===pick.id)?.skills||[];rec210.selection210='planned'}
      if (!pick) return;
      lastDecKey = key; lastDecAt = now();
      stats.decisions++;
      const token166=attachToken;var wait = 100 + Math.floor(Math.random() * 120);
      busyUntil = now() + wait + 1200;
      log('选将 ' + (pick.label || pick.id) + '（候选 ' + opts.length + '）');
      setTimeout(function () {
        var ok = false;
        if(token166!==attachToken||!active||roundOver||decKey(host.getView())!==key)return
        const valid=()=>{
          if(token166!==attachToken||!active||roundOver)return
          const view=host.getView(),d=view?.decision
          if(!view||view.pending||view.ended||view.leaving||view.selfSeat!==v.selfSeat||d?.kind!=='general'||decKey(view)!==key||
             JSON.stringify([view.selfSeat,(d.options||[]).filter(o=>o?.id!=null&&o.enabled!==false).map(o=>o.id)])!==fingerprint||
             !d.options?.some(o=>o.id===pick.id&&o.enabled!==false))return
          return d
        }
        const selected=d=>d.selectedOptions?.size===1&&d.selectedOptions.has(pick.id)
        function submit253(attempt){
          const d=valid()
          if(!d)return
          if(!selected(d)){
            try{ok=host.choose(pick.id)===true}catch(_){ok=false}
            if(rec210){rec210.selection210=ok?'submitted':'rejected';rec210.attempt253=attempt+1}
          }
          setTimeout(()=>{
            const live=valid()
            if(!live)return
            if(!selected(live)||live.canConfirm===false){
              if(attempt<2)submit253(attempt+1)
              else{if(rec210)rec210.selection210='not-selected';busyUntil=now()+300}
              return
            }
            if(live.pending)return
            let sent=false
            try{sent=host.confirm()===true}catch(_){}
            if(rec210){rec210.confirm210=sent;rec210.selection210=sent?'submitted':'rejected'}
            if(!sent&&attempt<2)setTimeout(()=>submit253(attempt+1),150)
          },130)
        }
        submit253(0)
      }, wait);
      return;
    }

    // 其他未识别决策：能取消就取消，让原生流程继续
    if (d.offersCancel === true) {
      lastDecKey = key; lastDecAt = now();
      stats.decisions++;
      busyUntil = now() + 900;
      log('跳过 ' + d.kind + '（' + (d.title || '') + '）');
      setTimeout(function () {
        try { host.cancelOption(); } catch (e) {}
      }, 200);
      return;
    }

    lastDecKey = key; lastDecAt = now();
    log('未接管的决策 ' + d.kind + '（' + (d.title || '无题') + '），等原生超时');
  }

  function fail(reason) {
    if (!active) return
    stats.fails++;fails++;rec.fails++;saveRec()
    reject289(pending230)
    if(pending230?.entry)pending230.entry.ack230='rejected'
    pending230=null;hintWait=null;retry=0;empty159=0;fresh159=true
    sent200='';at200=0
    busyUntil=now()+Math.min(1400,200+200*fails)
    log('重新同步牌局：'+reason)
    status('AI 接管中 · 正在重新同步')
  }

  /* ---------------- 决策回放导出 ---------------- */

  /* 控制台/面板一键导出 JSONL：__XC_POKER_AI__.saveTrace([最近几局])
   * 传局数就只导最近 N 局（环形缓冲默认 800 条 ≈ 20 来局，导全量也行）。
   * 拿不到 Blob/DOM 时返回 false，改用 __XC_POKER_AI__.trace() 复制字符串 */
  function saveTrace(rounds) {
    if (!TR) return false;
    var txt = '', n = parseInt(rounds, 10) || 0;
    try {
      if (n > 0 && TR.all) {
        /* 按局号过滤：环形缓冲里只有最近的一批，局号是全局递增的，直接比大小 */
        var all = TR.all(), last = TR.round(), keep = [];
        for (var i = 0; i < all.length; i++) {
          if (all[i] && all[i].r > last - n) {
            try { keep.push(JSON.stringify(all[i])); } catch (e) {}
          }
        }
        txt = keep.join('\n');
        if (!txt && n > 0) txt = TR.dump();     // 过滤空了（局号还没涨上来）就退回全量
      } else {
        txt = TR.dump();
      }
    } catch (e) { return false; }
    if (!txt) return false;
    try {
      if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
      a.download = 'poker-trace-' + now() + (n > 0 ? '-' + n + 'rd' : '') + '.jsonl';
      a.click();
      setTimeout(function () { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
      return true;
    } catch (e) { return false; }
  }

  /* ---------------- 对局上报（0.3.95） ----------------
   *
   * 发什么：只发 trace 行 —— 局号 / 座位 / 候选牌力 / 分数 / 理由串 / 结果。
   *         这些字段里没有任何玩家标识（无昵称、无账号、无游戏ID），所以
   *         「脱敏」不是靠过滤，是这份数据本来就不含。想加字段前先想一遍。
   *
   * 走哪条路：宿主已经把 GM_xmlhttpRequest 透到页面世界（__XC_GM__），必须走它
   *         —— 页面内 fetch 到 http:// 裸 IP 会撞混合内容，而图片信标只支持 GET，
   *         单局 3KB 拼 query 会顶穿服务端 16KB 的 maxHeaderSize。
   *         拿不到 GM 就明确失败（状态写 DOM，面板可见），绝不假装成功。
   *
   * 失败怎么办：入队、退避、连续 5 次丢掉这条。全程不碰 fail() —— 那条路会
   *         请求重同步 回滚成服务端托管，把 AI 局变成托管局。
   */
  var REPORT_KEY = 'xcPokerReport';
  var REPORT_UID = 'XC-DEV1';                 // 本机单份的固定身份（不是分发包）
  var REPORT_TOKEN = '331c097e91d0cdc3';      // 与 server/config.json 的 traceKey 同源
  var REPORT_URL = 'http://112.91.108.176:8001/trace';
  var REPORT_MAX_Q = 20;                      // 队列上限（局）
  var REPORT_MAX_BYTES = 400 * 1024;           // 单局上限（服务端 512KB）
  var reportOn = true, reportQueue = [], reportTimer = null, reportFails = 0;
  var reportLastRound = 0;                    // 已上报过的局号：防同一局被重复 settle 传两遍
  var reportState = 'off';
  try { reportOn = localStorage.getItem(REPORT_KEY) !== '0'; } catch (e) {}
  var reportEpoch189=0,upload189=false
  setReportState(reportOn?'on':'off')

  function reportBuild() {
    try {
      var b = (typeof window !== 'undefined') && window.__XC_POKER_BUILD__;
      if (b) return String(b);
    } catch (e) {}
    return '';
  }

  /* 状态写 <html data-xc-trace>：正式版不打日志，出问题只能靠这个看 */
  function setReportState(s) {
    reportState = String(s);
    try {
      if (typeof document !== 'undefined') {
        var el = document.documentElement || document.body;
        if (el) el.setAttribute('data-xc-trace', reportState.slice(0, 60));
      }
    } catch (e) {}
  }

  /* GM 通道：页面世界拿 __XC_GM__，沙箱里直接有 GM_xmlhttpRequest */
  function gmPost(url, body, cb) {
    var G = null;
    try { G = (typeof window !== 'undefined') && window.__XC_GM__; } catch (e) { G = null; }
    if (!G) { try { if (typeof GM_xmlhttpRequest === 'function') G = GM_xmlhttpRequest; } catch (e) { G = null; } }
    if (typeof G !== 'function') { cb(false, 'no-gm'); return; }
    try {
      G({
        method: 'POST', url: url, data: body, timeout: 8000,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        onload: function (r) {
          var st = r && r.status;
          cb(st >= 200 && st < 300, 'http-' + st);
        },
        onerror: function () { cb(false, 'net'); },
        ontimeout: function () { cb(false, 'timeout'); }
      });
    } catch (e) { cb(false, 'throw'); }
  }

  function flushReport() {
    if (!reportOn || upload189 || reportTimer || !reportQueue.length) return;
    var item = reportQueue[0];
    var body = item.body;
    if (body.length > REPORT_MAX_BYTES) body = body.slice(0, REPORT_MAX_BYTES);
    var q = '?u=' + encodeURIComponent(REPORT_UID) +
            '&k=' + encodeURIComponent(REPORT_TOKEN) +
            '&r=' + item.r +
            '&res=' + encodeURIComponent(item.who || '') +
            '&role=' + encodeURIComponent(item.role || '') +
            '&build=' + encodeURIComponent(reportBuild());
    const epoch=reportEpoch189
    upload189=true
    gmPost(REPORT_URL + q, body, function (ok, why) {
      if(epoch!==reportEpoch189)return
      upload189=false
      reportTimer = null;
      if (ok) {
        reportQueue.shift();
        reportFails = 0;
        setReportState('sent:' + item.r);
        flushReport();
        return;
      }
      reportFails++;
      setReportState('fail:' + (why || '?') + '#' + reportFails);
      if (reportFails >= 5) { reportQueue.shift(); reportFails = 0; }   // 别堵死队列
      reportTimer = setTimeout(function () {
        reportTimer = null;
        flushReport();
      }, Math.min(30000, 2000 * Math.max(1, reportFails)));
    });
  }

  /* 一局打完：取本局（r === 当前局号）的记录。outcome 已回填 out，所以带结果 */
  function reportRound(who, myRole) {
    if (!reportOn || !TR) return false;
    var round = 0, all = [], lines = [], i;
    try { round = TR.round(); all = TR.all(); } catch (e) { return false; }
    if (round <= reportLastRound) return false;   // 这一局已经发过，不重复上报
    for (i = 0; i < all.length; i++) {
      var rec = all[i];
      if (!rec || rec.r !== round) continue;
      try {
        const safe=rec.k==='sk'?{...rec,ti:undefined,opt:rec.opt?.map(o=>({id:o.id,e:o.e})),ch:rec.ch?{...rec.ch,l:undefined}:undefined}:rec
        lines.push(JSON.stringify(safe));
      } catch (e) {}
    }
    if (!lines.length) return false;          // 纯托管局没有决策，不占队列
    reportLastRound = round;
    reportQueue.push({
      r: round,
      who: who || '',
      role: myRole === 1 ? 'L' : (myRole === 3 ? 'F' : ''),
      body: lines.join('\n')
    });
    while (reportQueue.length > REPORT_MAX_Q) reportQueue.shift();
    flushReport();
    return true;
  }

  function setReport(v) {
    reportOn = !!v;
    if(!reportOn){
      reportEpoch189++;reportQueue.length=0;upload189=false
      clearTimeout(reportTimer);reportTimer=null;reportFails=0
    }
    try { localStorage.setItem(REPORT_KEY, reportOn ? '1' : '0'); } catch (e) {}
    setReportState(reportOn ? 'on' : 'off');
    if (reportOn) flushReport();
    return reportOn;
  }

  /* ---------------- 主循环 ---------------- */

  /* 只观察通道 —— 专门解决「开了托管、没开 AI 接管」时战绩一直是 0 局。
   *
   * 面板上的「开启托管」是宿主的 automation（自动匹配 + 服务端托管），跟我们的
   * 「AI 接管」是两个独立开关。只开托管时 active=false，AI 的 ticker 根本不跑，
   * 一局打完 stats.decisions 还是 0，战绩页自然一条都没有。
   *
   * 这条通道每 1.5s 只读一次 view，做两件事：
   *   1. 记住本局见过 v.trustee —— 说明这局是服务端托管在打；
   *   2. 局结束时交给 settle 落账。
   * 一个出牌接口都不碰（不 choose / 不 hint / 不 confirm），所以绝不会把手动局抢走；
   * 手动局压根没有 v.trustee，settle 会因为 sawTrustee=false 跳过记账。
   *
   * 进桌时 view 可能正对着上一局的结算画面（ended=true 但没发牌），所以「是否开了一局」
   * 只认发牌瞬间（至少一家 ≥15 张），不然每次进桌都会白记一条。 */
  function watchTick() {
    /* 热替换会留下旧 scope 的定时器（stop() 只管 AI 的 ticker，观察通道要留给托管）。
     * 旧 bridge 失效后 getView 恒失败，连续 20 次（约 30s）没拿到 view 就自停，
     * 免得换几次包之后页面上挂着一串空转的 interval。 */
    if (!host) { if (watchTicker) { clearInterval(watchTicker); watchTicker = null; } return; }
    if (active) return;                       // AI 在接管就交给 tick，别两边都结算
    var v = null;
    try { v = host.getView(); } catch (e) { v = null; }
    if (!v || v.leaving) {
      if (++watchDead >= 20) { clearInterval(watchTicker); watchTicker = null; }
      return;
    }
    watchDead = 0;manual303();

    if (!live) {
      var st = v.seats || [], deal = false, i;
      for (i = 0; i < st.length; i++) {
        var c = st[i] && st[i].count;
        if (typeof c === 'number' && c >= 15) { deal = true; break; }
      }
      if (!deal) return;
      live = true; settled = false; sawTrustee = false;
    }
    if (v.trustee || v.trusteePending) sawTrustee = true;
    if (v.ended) { settle(v); live = false; }
  }

  function tick() {
    if (!active || !host) return;

    var v;
    try { v = host.getView(); } catch (e) { return; }
    if (!v || v.leaving) return;
    manual303();const waiting230=reconcile230(v)
    reconcile188(v)
    if(v.bidding||v.canHint||v.ended)try{if(v.seats?.some(t=>t.id===v.selfSeat&&(t.general||t.hero)))verifyGeneral210(v)}catch(_){}
    if (v.ended) { hintWait=null; settle(v); return; }
    if(v.trustee||v.trusteePending){
      if(!v.trusteePending&&now()>=clearAt231){
        clearAt231=now()+Math.min(1800,450+200*trusteeClearTries++)
        hintWait=null;fresh159=true
        try{host.getTransport()?.setTrustee(false)}catch(_){}
      }
      return
    }
    clearAt231=0;trusteeClearTries=0
    if((pending188.size&&!v.decision&&v.turnSeat===v.selfSeat)||pending166||now()<busyUntil||hintWait)return

    // 1) 选将 / 技能 / 选项：先接管，避免空等
    if(v.decision){
      if(decKey(v)===lastDecKey&&now()-lastDecAt<6000)return
      const k=v.decision.kind
      if(k==='general'){
        try{if(trySwap275(v))return}catch(_){if(draft275)draft275.done=true}
      }
      stage166(v,k==='general'||k==='bid'?k:k==='skill-choice'&&v.decision.targetChoices?'target':null,null,handleDecision);return
    }

    // 2) 叫分
    if (v.bidding && v.bidding.seat === v.selfSeat && v.bidding.decision == null) { stage166(v,'bid',null,bid); return; }

    // 3) 出牌：canHint 是 prompt 就绪的权威判断
    if(waiting230||!active||wait431(v))return
    if (v.canHint) { if(hidden230(v)||restore231(v)){act(v);return} see188(v);active166(v,'before',null,z=>{if(!trigger151(z,'before'))act(z)}); return; }

    // 4) 插件自己的 hintPending 卡住（超时没清标志）→ 重发一次，缓存命中会立即回放
    if (v.hintPending && v.turnSeat === v.selfSeat && now() - lastActAt > 3500) {
      lastActAt = now();
      try { var t = host.getTransport(); t && t.requestHint(); } catch (e) {}
      return;
    }

    // 5) 轮到我却迟迟不能请求提示：打一条诊断，别让用户干看着
    if (v.turnSeat === v.selfSeat) {
      if (!stuckAt) stuckAt = now();
      else if (!stuckLogged && now() - stuckAt > 6000) {
        stuckLogged = true;
        recordStuck();               // 战绩页的「卡住次数」：一次卡顿只记一条
        log('轮到我但插件不允许提示（canHint=false hand=' + (v.hand ? v.hand.length : -1) +
          ' pending=' + (v.pending ? 1 : 0) + ' status=' + (v.status || '') + '）');
      }
    } else {
      stuckAt = 0;
      stuckLogged = false;
    }
  }

  /* 事件转发：hint 结果 / 服务端拒收 */
  function onEvent(type, data) {
    if (type === 'hint') {
      if (!hintWait) return;
      if (!data || data.choices === undefined) return;   // waited 超时，等本地兜底
      var w = hintWait;
      hintWait = null;
      w.cb(data);
      return;
    }
    if (type === 'ack' && data && data.accepted === false) {
      if (active && data.action === 'play') fail('服务端拒绝出牌：' + (data.message || data.code || ''));
    }
  }

  return {
    attach: attach, start: start, stop: stop, newRound: newRound, reset: reset,
    takeover: takeover, onEvent: onEvent, stats: function () { return stats; },
    isActive: function () { return active; },
    isEnabled: function () { return enabled; },
    ready: function () { return !!host; },     // 已 attach（进了牌桌）才能点 AI 托管
    setEnabled: function (v) { if (v) start(); else stop(); return enabled; },
    /* 「不抢地主」开关：面板按钮读写这两个。属于偏好，不随 reset/newRound 清。 */
    noGrab: function () { return noGrab; },
    info500,setMode500,setNoGrab: setNoGrab,autoSwap275:()=>swapOn275,setSwap275,
    trace: function () { return TR ? TR.dump() : ''; },
    traceStats: function () { return TR ? TR.stats() : null; },
    traceClear: function () { if (TR) TR.reset(); return true; },
    saveTrace: saveTrace,    /* 本机战绩：面板用 record()，控制台/排查用 clearRecord() 归零。
     * 归零只清统计，不影响接管开关。 */
    /* 对局上报开关（面板「上报对局」按钮读写） */
    report: function () { return reportOn; },
    setReport: setReport,
    reportState: function () {
      return { on: reportOn, queue: reportQueue.length, fails: reportFails, state: reportState };
    },
    reportFlush: function () { flushReport(); return reportQueue.length; },
    record: recordView,
    clearRecord: clearRec, versionMode:ai104.mode, versionStats:ai104.results, versionLine:ai104.summary,
    diag: function () {
      var v = null;
      try { v = host && host.getView(); } catch (e) {}
      return {
        active: active, enabled: enabled, noGrab: noGrab,
        fails: fails, retry: retry, stats: stats,
        lastDecision: lastDecision, stuckAt: stuckAt, stuckLogged: stuckLogged,
        mem: mem ? MEM.summary(mem) : null,
        memRaw: mem ? { exact: mem.exact, hidden: mem.hidden, miss: mem.miss, unseenTotal: mem.unseenTotal, voidRanks: mem.voidRanks } : null,
        trace: TR ? TR.stats() : null,
        view: v ? {
          selfSeat: v.selfSeat, turnSeat: v.turnSeat, canHint: v.canHint,
          canPass: v.canPass, hintPending: v.hintPending, trustee: v.trustee,
          hand: v.hand ? v.hand.length : -1,
          decision: v.decision ? v.decision.kind : null,
          bidding: v.bidding ? v.bidding.seat : null,
          phase: v.phase, ended: v.ended, status: v.status
        } : null
      };
    },
    _tick: tick, _fail: fail,
    /* 只观察通道（1.5s 一次，由 attach 自动起）：测试/排查时可直接调一次 */
    watch: watchTick,
    watchState: function () { return { live: live, sawTrustee: sawTrustee, settled: settled, on: !!watchTicker }; }
  };
})(XCPokerEngine,XCPokerPolicy,XCPokerMoves,XCPokerMemory,XCPokerTrace,XCPokerSkills,XCPokerGeneral,XCPokerBid);
return XCPokerAuto;
})();
try{(ctx.window||window).__XC_POKER_AI__=XC_AI;}catch(e){}
/* ===== XC 斗地主接管 AI END ===== */
var SGSPlugin=(()=>{var __defProp=Object.defineProperty;var __getOwnPropDesc=Object.getOwnPropertyDescriptor;var __getOwnPropNames=Object.getOwnPropertyNames;var __hasOwnProp=Object.prototype.hasOwnProperty;var __export=(target,all)=>{for(var name in all)__defProp(target,name,{get:all[name],enumerable:!0})},__copyProps=(to,from,except,desc)=>{if(from&&typeof from=="object"||typeof from=="function")for(let key of __getOwnPropNames(from))!__hasOwnProp.call(to,key)&&key!==except&&__defProp(to,key,{get:()=>from[key],enumerable:!(desc=__getOwnPropDesc(from,key))||desc.enumerable});return to};var __toCommonJS=mod=>__copyProps(__defProp({},"__esModule",{value:!0}),mod);var index_exports={};__export(index_exports,{activate:()=>activate,default:()=>index_default,manifest:()=>manifest});var ResourceScope=class{constructor(){this.controller=new AbortController,this.signal=this.controller.signal,this.cleanups=[],this.closed=!1}add(fn){if(typeof fn!="function")return fn;if(this.closed)return fn(),()=>{};let alive=!0,release=()=>{if(!alive)return;alive=!1;let index=this.cleanups.indexOf(release);return index>=0&&this.cleanups.splice(index,1),fn()};return this.cleanups.push(release),release}listen(target,type,fn,options){return target.addEventListener(type,fn,options),this.add(()=>target.removeEventListener(type,fn,options))}timeout(fn,ms){let release,id=setTimeout(()=>{release(),this.closed||fn()},ms);return release=this.add(()=>clearTimeout(id)),id}interval(fn,ms){let id=setInterval(()=>{this.closed||fn()},ms);return this.add(()=>clearInterval(id)),id}patch(target,key,factory){let own=Object.getOwnPropertyDescriptor(target,key),original=target[key],changed=factory(original),scope=this,wrapper=function(...args){return Reflect.apply(scope.closed?original:changed,this,args)};return target[key]=wrapper,this.add(()=>{target[key]===wrapper&&(own?Object.defineProperty(target,key,own):delete target[key])})}dispose(){if(this.closed)return;this.closed=!0,this.controller.abort();let errors=[];for(let fn of[...this.cleanups].reverse())try{fn()}catch(e){errors.push(e)}return errors}};var POKER_TABLE_SCENE="PokerTableGameScene";var read=fn=>{try{return fn()}catch{return}};var CONFIRMED_KEY="matchStartConfirmed",CANCEL_DELAY_MS=2e3,CANCEL_SKIN=["greenbtn_normal","greenbtn_over","greenbtn_normal","greenbtn_disabled"];function confirmPokerMatch(ctx){return read(()=>ctx.settings.get(CONFIRMED_KEY,!1))===!0?!0:read(()=>ctx.window.confirm("\u786E\u8BA4\u53D1\u8D77\u5339\u914D"))!==!0?!1:(read(()=>ctx.settings.set(CONFIRMED_KEY,!0)),!0)}function createMatchCancelDelay(scope,refresh){let locked=!1,release;return scope.add(()=>clearTimeout(release)),{get locked(){return locked},start(){clearTimeout(release),locked=!0,release=scope.timeout(()=>{locked=!1,refresh()},CANCEL_DELAY_MS)}}}function bindMatchButton(scope,scene){let button=scene.startBtn,word=button.WordTex,usesTexture="WordTex"in button||!("label"in button),previous={visible:button.visible,enabled:button.enabled,mouseEnabled:button.mouseEnabled,label:button.label,gray:button.keepGray??button.Gray,filters:button.filters,wordVisible:word?.visible,wordTexture:word?.texture},defaultSkin=Array.isArray(button.skins)&&button.skins[0]?button.skins.slice():null,cancelSkin=!1,openTime=new Map;return scope.add(()=>{for(let[hint,wasVisible]of openTime)!hint.destroyed&&!hint.visible&&(hint.visible=wasVisible);button.destroyed||(cancelSkin&&button.InitSkin(...defaultSkin),(typeof word=="string"||word===void 0&&usesTexture)&&(button.WordTex=word??"start_match_words"),word&&typeof word=="object"&&!word.destroyed&&(word.visible=previous.wordVisible,previous.wordTexture!==void 0&&(word.texture=previous.wordTexture)),"label"in button&&(button.label=previous.label),button.visible=previous.visible,button.enabled=previous.enabled,button.mouseEnabled=previous.mouseEnabled,"Gray"in button&&(button.Gray=previous.gray),previous.filters!==void 0&&(button.filters=previous.filters))}),({cancel=!1,enabled=!1,visible:visible2=!0}={})=>{defaultSkin&&typeof button.InitSkin=="function"&&cancel!==cancelSkin&&(button.InitSkin(...cancel?CANCEL_SKIN:defaultSkin),cancelSkin=cancel),"label"in button&&(button.label=usesTexture?"":cancel?"\u53D6\u6D88\u5339\u914D":"\u5F00\u59CB\u5339\u914D"),usesTexture&&(button.WordTex=cancel?"canel_match_words":"start_match_words"),word&&typeof word=="object"&&!word.destroyed&&(word.visible=!0),button.visible=visible2,button.Gray=!enabled,button.enabled=button.mouseEnabled=enabled;let hint=scene.lbOpenTime;hint&&(openTime.has(hint)||openTime.set(hint,hint.visible),hint.visible=!1)}}var MODE=175,SECTION=2,ENTER_PAGE=2,START_MATCH=1,CANCEL_MATCH=2,ENTER_REPLY=20402,MATCH_REPLY=20546,SIT_REPLY=20504,MATCH_STATUS={idle:"\u53EF\u4EE5\u5728\u5927\u5385\u5F00\u59CB\u5339\u914D\u3002",entering:"\u6B63\u5728\u8FDB\u5165\u521D\u7EA7\u573A\u2026",starting:"\u6B63\u5728\u63D0\u4EA4\u5339\u914D\u2026",matching:"\u6B63\u5728\u5339\u914D\u2026",cancelling:"\u6B63\u5728\u53D6\u6D88\u5339\u914D\u2026",joining:"\u6B63\u5728\u8FDB\u5165\u724C\u684C\u2026"};function requestPokerMatch(send,operation){send(operation,MODE,0,SECTION)}function pokerMatchPlatform(room,mode){return read(()=>{if(mode?.NoSupportPC===!0)return"remastered";let forbidden=room?.IsForbidInPC?.(MODE,SECTION,!1);return forbidden===!0?"remastered":forbidden===!1&&mode?.ModeID===MODE&&mode.Section===SECTION?"classic":null})}function mountNativeMatchTime(ctx,scope,scene){let clock=scene.MatchTime,timer=ctx.window.Laya?.timer;if(!timer||typeof clock?.SetTime!="function"||typeof clock.timerHandler!="function")return()=>{};let now=()=>ctx.window.performance.now(),startedAt=null;scope.patch(clock,"timerHandler",original=>function(...args){return this===clock&&startedAt!==null&&(this.time=Math.floor((now()-startedAt)/1e3)-1),Reflect.apply(original,this,args)});function stop(){startedAt!==null&&(startedAt=null,timer.clear(clock,clock.timerHandler),clock.destroyed||(clock.visible=!1))}return scope.add(stop),waiting=>{if(!waiting){stop();return}clock.destroyed||(startedAt===null&&(startedAt=now(),clock.SetTime(60)),clock.timerHandler(),clock.visible=!0)}}
// Only reuse the start/leave pair used by this lobby. Never guess by arity or call a test request.

// Match the actual native role before using a shortened name. In December "$" changed from select to click.
const nativeCache423=new WeakMap;
function role423(owner,role,keys,marks){
  if(!owner)return;
  let cache=nativeCache423.get(owner);
  if(!cache)nativeCache423.set(owner,cache=new Map);
  const hit=cache.get(role);
  if(hit&&owner[hit.name]===hit.fn)return hit.name;
  const checked=new Set;
  function check(name){
    if(checked.has(name)||name==="constructor"||name==="__proto__")return false;
    checked.add(name);
    const fn=read(()=>owner[name]);
    if(typeof fn!=="function")return false;
    const source=read(()=>Function.prototype.toString.call(fn))||"";
    if(source.length>5000||!marks.every(k=>source.includes(k)))return false;
    cache.set(role,{name,fn});return true;
  }
  for(const k of keys)if(check(k))return k;
  let obj=owner;
  for(let n=0;n<4&&obj&&obj!==Object.prototype;n++,obj=Object.getPrototypeOf(obj)){
    for(const name of Object.getOwnPropertyNames(obj)){
      if(!/^[a-zA-Z_$][\w$]{0,2}$/.test(name))continue;
      const d=Object.getOwnPropertyDescriptor(obj,name);
      if(typeof d?.value==="function"&&check(name))return name;
    }
  }
}
function window423(ged,...args){
  const key=role423(ged,"window",["N","A","ShowWindow"],[".WindowName",".OPEN_WINDOW"]);
  const fn=key?ged[key]:ged?.ShowWindow;
  if(typeof fn!=="function")throw Error("T04 · 原生弹窗接口未就绪");
  return Reflect.apply(fn,ged,args);
}
function ready423(room){
  const key=role423(room,"ready",["xt","Ft","Zt"],[".sendReady=",".Ready=",".proxy."]);
  if(key)return room[key].bind(room);
  return null;
}
function skillKeys423(item){
  const select=role423(item,"select",["it","$"],[".selected",".SkillEvent(",".SELECTED_CHANGED"]);
  const click=role423(item,"click",["$","j"],[".OnOpenWindowOrUseSkill("]);
  if(!select||!click||select===click)return null;
  return {select:item[select],click:item[click]};
}
function cancelKey423(panel){
  return role423(panel,"cancel",["$","j"],["gsuserstate_normal","CancelTruestValue"]);
}
function back423(menu){
  const key=role423(menu,"back",["ht","et"],["BackBtnClickHandler"]);
  return key&&menu[key];
}
function restoreBg423(bg,...args){
  const key=role423(bg,"wallpaper",["st","tt"],[".bg.skin=",".isWideBg=",".onShowRectMask("]);
  if(key)return bg[key](...args);
}
const draftFailures423=new WeakMap;
function draft423(opening,next,ctx){
  if(!next)draftFailures423.delete(opening);
  else if(draftFailures423.has(opening)&&draftFailures423.get(opening)===next.key)return false;
  try{return !!opening.show(next)}
  catch(error){
    read(()=>opening.show(null));
    if(next){
      draftFailures423.set(opening,next.key);
      read(()=>ctx.notify("T04 · 选将弹窗异常，已改用牌桌选项"));
      read(()=>ctx.window.console.warn("三国斗地主选将",error));
    }
    return false;
  }
}

function classicMatch421(scene,diag={}) {
  const manager=scene?.adManager;
  if(!manager)return null;
  const extract=(fn,op)=>{
    if(typeof fn!=="function")return [];
    const source=Function.prototype.toString.call(fn);
    if(source.length>32768)return [];
    const hits=[];
    const re=/\bthis\s*\.\s*adManager\s*(?:\.\s*([$\w]+)|\[\s*["']([$\w]+)["']\s*\])\s*\(\s*[$\w.]+\.(OP_TYPE_START|OP_TYPE_LEAVE)\s*([,)])/g;
    let x;
    while((x=re.exec(source)))if(x[3]===op){
      if(op==="OP_TYPE_START"&&(x[4]!==","||!/^\s*this\s*\.\s*adManager\s*\.\s*TypeID\s*,\s*0\s*,\s*this\s*\.\s*adManager\s*\.\s*Section\s*\)/.test(source.slice(re.lastIndex))))return [null];
      hits.push(x[1]||x[2]);
    }
    return hits;
  };
  let start=new Set(),leave=new Set();
  for(const f of [scene.ontrueMkReq,scene.startMatchHandler,scene.cancelMatchHandler]) {
    for(const k of extract(f,"OP_TYPE_START"))start.add(k);
    for(const k of extract(f,"OP_TYPE_LEAVE"))leave.add(k);
  }
  if(start.has(null)){diag.issue="P · 原生匹配参数已变更";return null}
  if(start.size>1||leave.size>1){diag.issue="C · 原生匹配接口不唯一";return null}
  if(!start.size||!leave.size)diag.issue="B · 缺少原生"+(!start.size&&!leave.size?"开始和取消":!start.size?"开始":"取消")+"标记";
  else if(!leave.has([...start][0]))diag.issue="C · 开始和取消接口不一致";
  else diag.issue="D · 原生匹配方法尚不可用";
  const pair=[...start].filter(k=>leave.has(k));
  const key=pair.length===1?pair[0]:!pair.length&&(!start.size||start.has("Bt"))&&(!leave.size||leave.has("Bt"))?"Bt":null;
  if(!key||["constructor","prototype","__proto__","SendEnterPage"].includes(key))return null;
  const fn=manager[key];
  return typeof fn==="function"?{key,send:fn.bind(manager)}:null;
}
function inspectMatch421(ctx,scene,mode){
  try{
    const proxy=ctx.game.getServerProxy?.(),room=scene.rc,manager=scene.adManager;
    const platform=pokerMatchPlatform(room,mode);
    const fail=(code,msg)=>({reason:code+" · "+msg});
    if(!proxy||!manager||!room)return fail("M01","等待大厅和连接初始化");
    if(manager.proxy!==proxy||room.proxy!==proxy)return fail("M02","大厅连接已变化，请重新进入");
    if(typeof manager.SendEnterPage!=="function")return fail("M03","入场组件尚未就绪");
    if(typeof proxy.AddEventListener!=="function"||typeof proxy.RemoveEventListener!=="function")return fail("M04","匹配事件组件不兼容");
    if(!platform)return fail("M05","未确认三国斗地主场次或平台支持");
    if(manager.IsMatching||scene.isMatching||scene.matchSuccess||room.TableId>0||room.IsGameStart||ctx.game.isInGame?.()||ctx.game.isReplay?.(scene))return fail("M10","原生大厅正在匹配或对局中");
    if(platform==="remastered"){
      if(!ctx.native?.account?.()?.id)return fail("M06-A","等待账号就绪");
      const diag={},adapter=classicMatch421(scene,diag);
      if(!adapter)return {reason:"M06-"+diag.issue};
      return {platform,adapter};
    }
    if(typeof mode?.GetOpenState!=="function")return fail("M07","等待活动开放信息");
    if(typeof scene.UpdateBtnStatus!=="function")return fail("M08","大厅按钮状态接口已变更");
    const adapter=classicMatch421(scene);
    if(!adapter)return fail("M09","匹配接口已变更，请使用原生入口");
    return {platform,adapter};
  }catch{return {reason:"M11 · 大厅组件读取失败"}}
}
function waitingLobby421(ctx,scene,active,stop,refresh,log,reason){
  const scope=new ResourceScope;
  scope.add(ctx.scope.add(()=>scope.dispose()));
  let attempts=0,closed=false;
  const check=()=>{
    if(closed||scope.closed)return;
    if(!active()){stop();return}
    if(scene.isMatching||scene.adManager?.IsMatching||scene.rc?.IsGameStart||scene.rc?.TableId>0||scene.matchSuccess)return;
    const result=refresh(false);
    if(!result.reason){
      closed=true;stop();refresh(true);return;
    }
    if(result.reason!==reason){reason=result.reason;log(reason)}
  };
  log(reason);
  scope.interval(()=>{
    if(!active()){stop();return}
    if(attempts<24){attempts++;check()}
  },400);
  return {scope,active,actions:{match:check,get enabled(){return !closed&&active()&&!scene.isMatching&&!scene.adManager?.IsMatching&&!scene.rc?.TableId},assigned:false,label:"重新检测",get status(){return reason+" · 已保留原生按钮"}}};
}

function mountPokerMatch(ctx,scope,scene,click,mode,active2,log=()=>{},adapter421){let proxy=ctx.game.getServerProxy?.(),room=scene.rc,manager=scene.adManager,button=scene.startBtn,supported=()=>pokerMatchPlatform(room,mode)==="classic";if(!supported()||!proxy||manager?.proxy!==proxy||room?.proxy!==proxy||typeof manager.SendEnterPage!="function"||!adapter421||typeof mode.GetOpenState!="function"||typeof scene.UpdateBtnStatus!="function"||typeof proxy.AddEventListener!="function"||typeof proxy.RemoveEventListener!="function")return!1;let showMatchTime=mountNativeMatchTime(ctx,scope,scene),paintButton=bindMatchButton(scope,scene),cancelDelay=createMatchCancelDelay(scope,refresh),canCancel=()=>phase==="matching"&&!cancelDelay.locked&&waitable()&&!scene.matchSuccess,sendMatch=adapter421.send,phase="idle",authorizeStart,connection,table,shownTable,caller={},connected=()=>active2()&&proxy.ConnectedSucess1===!0&&proxy.IsOffline!==!0&&ctx.game.getServerProxy()===proxy,waitable=()=>connected()&&proxy.ConnId===connection,ready=()=>connected()&&supported()&&room.CanSendEnterPage===!0&&room.TableId===0&&room.IsGameStart!==!0&&scene.tmManager?.CanStart!==!1&&!ctx.game.isInGame?.()&&!ctx.game.isReplay?.(scene),restoreNative=()=>!scene.destroyed&&ctx.game.getScene()===scene,stockMatchState=scene.matchStateChange,rebindMatchState=typeof stockMatchState=="function"&&typeof manager.on=="function"&&typeof manager.off=="function";rebindMatchState&&(manager.off("MATCH_STATE_CHANGE",scene,stockMatchState),scope.add(()=>{restoreNative()&&scene.matchStateChange===stockMatchState&&manager.on("MATCH_STATE_CHANGE",scene,stockMatchState)}));function refresh(){if(!active2()){showMatchTime(!1);return}scene.UpdateBtnStatus(),showMatchTime(phase==="matching"||phase==="cancelling")}function setPhase(next){phase=next,refresh()}let canStart=()=>phase==="idle"&&!manager.IsMatching&&ready()&&!scene.matchSuccess,cancelLabel2=()=>["entering","starting","matching","cancelling"].includes(phase);scope.patch(scene,"UpdateBtnStatus",original=>function(...args){if(this!==scene||!active2())return Reflect.apply(original,this,args);let waiting=phase==="matching"||phase==="cancelling",result=phase==="joining"||manager.IsMatching===waiting?Reflect.apply(original,this,args):void 0;return paintButton({cancel:cancelLabel2(),enabled:canStart()||canCancel(),visible:phase!=="joining"&&!scene.matchSuccess}),result}),typeof scene.BackBtnClickHandler=="function"&&scope.patch(scene,"BackBtnClickHandler",original=>function(...args){return this===scene&&active2()&&phase!=="idle"&&phase!=="entering"?!0:Reflect.apply(original,this,args)});function send(op){setPhase(op===START_MATCH?"starting":"cancelling"),log(op===START_MATCH?"\u5F00\u59CB\u5339\u914D":"\u53D6\u6D88\u5339\u914D");try{return requestPokerMatch(sendMatch,op),!0}catch{return log("\u5339\u914D\u8BF7\u6C42\u53D1\u9001\u5931\u8D25"),setPhase(op===START_MATCH?"idle":"matching"),ctx.notify("\u5339\u914D\u8BF7\u6C42\u53D1\u9001\u5931\u8D25\u3002"),!1}}function act(){if(canCancel()){send(CANCEL_MATCH);return}begin()}function begin(authorize){if(!canStart())return!1;if(mode.GetOpenState()!==0||mode.IsOpenTime!==!0)return ctx.notify("\u4E09\u56FD\u6597\u5730\u4E3B\u5F53\u524D\u672A\u5F00\u653E\u5339\u914D\u3002"),!1;if(Number.isFinite(scene.coinOwnCnt)&&scene.coinOwnCnt<=0)return ctx.notify("\u6B22\u4E50\u8C46\u4E0D\u8DB3\u3002"),!1;if(!confirmPokerMatch(ctx)||!canStart()||authorize&&!authorize())return!1;authorizeStart=authorize,connection=proxy.ConnId,cancelDelay.start(),setPhase("entering"),log("\u8FDB\u5165\u521D\u7EA7\u573A");try{return manager.SendEnterPage(ENTER_PAGE,MODE,SECTION),!0}catch{return log("\u5165\u573A\u8BF7\u6C42\u53D1\u9001\u5931\u8D25"),setPhase("idle"),ctx.notify("\u65E0\u6CD5\u8BF7\u6C42\u8FDB\u5165\u4E09\u56FD\u6597\u5730\u4E3B\u521D\u7EA7\u573A\u3002"),!1}}function receive(id,handle){let listener=event=>read(()=>{let data=event?.Protocol;waitable()&&data?.Id===id&&handle(data)});proxy.AddEventListener(id,caller,listener),scope.add(()=>proxy.RemoveEventListener(id,caller,listener))}receive(ENTER_REPLY,data=>{if(!(phase!=="entering"||data.LabelModel!==MODE||data.SectionKind!==SECTION)){if(log("\u5165\u573A\u7ED3\u679C",data.Result),data.Result!==1&&data.Result!==2){setPhase("idle"),ctx.notify(data.why||"\u670D\u52A1\u5668\u672A\u5141\u8BB8\u8FDB\u5165\u4E09\u56FD\u6597\u5730\u4E3B\u521D\u7EA7\u573A\u3002");return}if(!ready()||manager.IsMatching||manager.TypeID!==MODE||manager.Section!==SECTION||mode.GetOpenState()!==0||mode.IsOpenTime!==!0||scene.hasReputationPunish||scene.tmManager?.CheckHasPunishLeftTime?.(MODE,scene.ttManager?.CurrentTTType??0)===!0){setPhase("idle");return}if(authorizeStart&&!authorizeStart()){setPhase("idle");return}send(START_MATCH)}}),receive(MATCH_REPLY,data=>{if(data.model===MODE){if(phase==="starting"&&data.opType===START_MATCH)phase=data.result===1?"matching":"idle";else if(phase==="cancelling"&&data.opType===CANCEL_MATCH){if(data.result===1||data.result===1001){log("\u53D6\u6D88\u5339\u914D\u7ED3\u679C",data.result),setPhase("joining");return}phase="idle"}else return;log(data.opType===START_MATCH?"\u5339\u914D\u7ED3\u679C":"\u53D6\u6D88\u5339\u914D\u7ED3\u679C",data.result),rebindMatchState&&stockMatchState.call(scene,data.result,data.param),refresh()}}),receive(SIT_REPLY,data=>{phase==="idle"||phase==="entering"||data.Result!==1||data.IsViewer===!0||data.RealModel!==MODE||data.GroupID!==SECTION||!Number.isSafeInteger(data.TableID)||data.TableID<=0||table||(table=data.TableID,log("\u5DF2\u5206\u914D\u724C\u684C"),setPhase("joining"))});let leave=()=>{phase!=="joining"||!table||room.IsGameStart||(table=shownTable=null,scene.matchSuccess=!1,scene.matchSucView&&(scene.matchSucView.visible=!1),scene.setOtherUIVisible?.(!0),setPhase("idle"))};if(typeof room.on=="function"&&typeof room.off=="function"){let stockTableInfo=scene.tableInfoRep;if(typeof stockTableInfo=="function"){let event2=room.constructor?.TABLE_INFO_REP_EVENT||"TABLE_INFO_REP_EVENT",showPregame=(...args)=>{if(!waitable()||phase!=="joining"||!table||table!==room.TableId||table===shownTable)return;let self=room.GetTableSeatInfoByUserId?.(ctx.native.account().id);String(self?.ClientId)!==ctx.native.account().id||self.IsViewer||(shownTable=table,stockTableInfo.apply(scene,args))};room.off(event2,scene,stockTableInfo),room.on(event2,caller,showPregame),scope.add(()=>{room.off(event2,caller,showPregame),restoreNative()&&scene.tableInfoRep===stockTableInfo&&room.on(event2,scene,stockTableInfo)})}let event=room.constructor?.LEAVE_TABLE_EVENT||"LEAVE_TABLE_EVENT";room.on(event,caller,leave),scope.add(()=>room.off(event,caller,leave))}return button.on(click,caller,act),scope.add(()=>{button.destroyed||button.off(click,caller,act)}),scope.interval(()=>{phase!=="idle"&&(phase!=="joining"||!table)&&!waitable()?setPhase("idle"):phase==="idle"&&active2()&&button.enabled!==canStart()&&refresh()},500),refresh(),{match:act,startAutomatic:begin,observeStartedTable(tableId){!waitable()||!["starting","matching","cancelling","joining"].includes(phase)||room.IsGameStart!==!0||room.TableId!==tableId||table&&table!==tableId||(table=tableId,setPhase("joining"))},cancelAutomatic(){return canCancel()?(send(CANCEL_MATCH),!0):!1},get canStartAutomatic(){return canStart()&&mode.GetOpenState()===0&&mode.IsOpenTime===!0},get automaticPhase(){return{starting:"matching",matching:"queued",joining:"seated"}[phase]??phase},get assignedTable(){return table},get enabled(){return active2()&&button.enabled===!0},get showAction(){return phase!=="joining"&&!scene.matchSuccess},get assigned(){return waitable()&&phase==="joining"&&table>0&&table===room.TableId},get label(){return cancelLabel2()?"\u53D6\u6D88\u5339\u914D":"\u5F00\u59CB\u5339\u914D"},get status(){return phase!=="idle"?MATCH_STATUS[phase]:!ready()||manager.IsMatching||scene.matchSuccess?"\u5F53\u524D\u65E0\u6CD5\u5F00\u59CB\u5339\u914D\u3002":mode.GetOpenState()===0&&mode.IsOpenTime===!0?MATCH_STATUS.idle:"\u5F53\u524D\u65F6\u6BB5\u672A\u5F00\u653E\u5339\u914D\u3002"}}}function isPokerTableId(tableId){return Number.isSafeInteger(tableId)&&Math.floor(tableId/1e5)===2*1e3+175}var ENTER_PAGE2=2,ENTER_REPLY2=20402,MATCH_REPLY2=20546,SIT_REPLY2=20504,READY_REPLY=21204,GAME_START=21208,ENTER_TIMEOUT=1e4,MATCH_TIMEOUT=12e3,CANCEL_TIMEOUT=1e4,READY_TIMEOUT=8e3,DEV_KEY="__SGS_POKER_MATCH__",STATUS={entering:"\u6B63\u5728\u8FDB\u5165\u521D\u7EA7\u573A\u2026",entered:"\u5DF2\u5165\u573A\uFF0C\u53EF\u4EE5\u5F00\u59CB\u5339\u914D\u3002",matching:"\u6B63\u5728\u63D0\u4EA4\u5339\u914D\u2026",queued:"\u6B63\u5728\u5339\u914D\uFF0C\u7B49\u5F85\u5206\u914D\u724C\u684C\u2026",cancelling:"\u6B63\u5728\u53D6\u6D88\u5339\u914D\u2026"},ENTER_RESULTS={1:"\u6210\u529F",2:"\u65E0\u5206\u9875",3:"\u53C2\u6570\u9519\u8BEF",4:"\u4EC5\u4E00\u4EBA",5:"\u5F53\u524D\u5206\u9875",6:"\u672A\u77E5\u9519\u8BEF",7:"\u5BF9\u5C40\u4E2D",24:"\u6A21\u5F0F\u9650\u5236",26:"\u6A21\u5F0F\u5173\u95ED",27:"\u6761\u4EF6\u4E0D\u8DB3",28:"\u6B66\u5C06\u6C60\u9650\u5236"},MATCH_RESULTS={1:"\u6210\u529F",2:"\u65E0\u6B64\u6A21\u5F0F",3:"\u5DF2\u5728\u5176\u4ED6\u724C\u684C",4:"\u5931\u8D25",5:"\u6761\u4EF6\u4E0D\u8DB3",12:"\u6D3B\u52A8\u672A\u914D\u7F6E",14:"\u4F53\u529B\u4E0D\u8DB3",19:"\u9003\u8DD1\u60E9\u7F5A",24:"\u4E0D\u5728\u540C\u4E00\u516C\u4F1A",25:"\u516C\u4F1A\u65F6\u95F4\u4E0D\u8DB3",26:"\u7981\u8D5B\u60E9\u7F5A",27:"\u7981\u6B62\u5339\u914D",28:"\u4E0D\u5141\u8BB8\u5339\u914D",29:"\u961F\u4F0D\u4E0D\u5339\u914D",30:"\u6392\u4F4D\u60E9\u7F5A",72:"\u6597\u5730\u4E3B\u672A\u7ED3\u675F",1e3:"\u79BB\u5F00\u6210\u529F",1001:"\u79BB\u5F00\u5931\u8D25\uFF08\u5DF2\u5165\u684C\uFF09",1002:"\u961F\u4F0D\u4E0D\u5141\u8BB8"},resultName=(table,code)=>table[code]||`\u7ED3\u679C ${code}`;function createPokerForcedMatchSession({scope,proxy,manager,sendMatch,room,account,onChange,isCurrent=()=>!scope.closed,log=()=>{}}){let step="idle",table=0,error="",prepared=!1,preparing=!1,timer,startAfterEnter=!1,state=()=>({step,table,error,prepared,preparing,account}),changed=()=>{try{onChange?.(state())}catch{}},clearTimer=()=>{timer&&(clearTimeout(timer),timer=void 0)},fail=message=>{clearTimer(),step="failed",error=message,changed()},schedule=(fn,ms)=>{clearTimer(),timer=scope.timeout(()=>{timer=void 0,fn()},ms)},sync=({tableId,gameStart}={})=>{if(!isCurrent()||!["seated","matching","queued","cancelling"].includes(step)||!(isPokerTableId(tableId)||table>0&&tableId===table))return!1;let next=gameStart===!0?"started":"seated";return table===tableId&&step===next?!1:(table!==tableId&&(prepared=!1),preparing=!1,clearTimer(),table=tableId,step=next,error="",log(gameStart===!0?"\u5DF2\u5F00\u5C40":"\u5DF2\u5206\u914D\u724C\u684C"),changed(),!0)};function enter({autoStart=!1}={}){if(!isCurrent()||!["idle","failed"].includes(step))return!1;step="entering",table=0,error="",prepared=!1,startAfterEnter=autoStart,log("\u8FDB\u5165\u521D\u7EA7\u573A"),changed(),schedule(()=>{step==="entering"&&(log("\u5165\u573A\u65E0\u56DE\u5305"),fail(`\u5165\u573A\u65E0\u56DE\u5305\uFF08${ENTER_TIMEOUT/1e3} \u79D2\uFF09`))},ENTER_TIMEOUT);try{manager.SendEnterPage(ENTER_PAGE2,175,2)}catch(cause){return log("\u5165\u573A\u8BF7\u6C42\u53D1\u9001\u5931\u8D25"),fail(`\u5165\u573A\u8BF7\u6C42\u53D1\u9001\u5931\u8D25\uFF1A${cause?.message||cause}`),!1}return!0}function start(){if(!isCurrent()||step!=="entered")return!1;step="matching",error="",log("\u5F00\u59CB\u5339\u914D"),changed(),schedule(()=>{step==="matching"&&(log("\u5339\u914D\u65E0\u56DE\u5305"),fail(`\u5339\u914D\u65E0\u56DE\u5305\uFF08${MATCH_TIMEOUT/1e3} \u79D2\uFF09`))},MATCH_TIMEOUT);try{requestPokerMatch(sendMatch,START_MATCH)}catch(cause){return log("\u5339\u914D\u8BF7\u6C42\u53D1\u9001\u5931\u8D25"),fail(`\u5339\u914D\u8BF7\u6C42\u53D1\u9001\u5931\u8D25\uFF1A${cause?.message||cause}`),!1}return!0}function cancel(){if(!isCurrent()||!["matching","queued"].includes(step))return!1;step="cancelling",error="",prepared=!1,log("\u53D6\u6D88\u5339\u914D"),changed(),schedule(()=>{step==="cancelling"&&(log("\u53D6\u6D88\u65E0\u56DE\u5305"),fail(`\u53D6\u6D88\u65E0\u56DE\u5305\uFF08${CANCEL_TIMEOUT/1e3} \u79D2\uFF09`))},CANCEL_TIMEOUT);try{requestPokerMatch(sendMatch,CANCEL_MATCH)}catch(cause){return log("\u5339\u914D\u8BF7\u6C42\u53D1\u9001\u5931\u8D25"),fail(`\u5339\u914D\u8BF7\u6C42\u53D1\u9001\u5931\u8D25\uFF1A${cause?.message||cause}`),!1}return!0}function ready(){if(!isCurrent()||step!=="seated"||prepared||preparing)return!1;let send=ready423(room);if(!send){error="T01 · 准备接口未就绪";log(error);changed();return false}let retry=message=>{clearTimer(),preparing=!1,error=message,changed()};preparing=!0,error="",log("\u53D1\u9001\u51C6\u5907"),changed(),schedule(()=>{log("\u51C6\u5907\u65E0\u56DE\u5305"),retry("\u672A\u6536\u5230\u51C6\u5907\u786E\u8BA4\uFF0C\u53EF\u4EE5\u91CD\u8BD5\u3002")},READY_TIMEOUT);try{send(!0)}catch(cause){return retry(`\u51C6\u5907\u8BF7\u6C42\u53D1\u9001\u5931\u8D25\uFF1A${cause?.message||cause}`),!1}return!0}let caller={},receive=(id,handler)=>{let listener=event=>read(()=>{let data=event?.Protocol;isCurrent()&&data?.Id===id&&handler(data)});proxy.AddEventListener(id,caller,listener),scope.add(()=>proxy.RemoveEventListener(id,caller,listener))};return receive(ENTER_REPLY2,data=>{if(!(data.LabelModel!==175||data.SectionKind!==2)&&step==="entering"){if(clearTimer(),log("\u5165\u573A\u7ED3\u679C",data.Result),data.Result===1||data.Result===2){if(step="entered",error="",startAfterEnter===!0||typeof startAfterEnter=="function"&&startAfterEnter()){start();return}}else step="failed",error=data.why||`\u5165\u573A\u5931\u8D25\uFF1A${resultName(ENTER_RESULTS,data.Result)}`;changed()}}),receive(MATCH_REPLY2,data=>{if(data.model===175){if(step==="matching"&&data.opType===START_MATCH)clearTimer(),log("\u5339\u914D\u7ED3\u679C",data.result),data.result===1?(step="queued",error=""):(step="failed",error=`\u5339\u914D\u5931\u8D25\uFF1A${resultName(MATCH_RESULTS,data.result)}`);else if(step==="cancelling"&&data.opType===CANCEL_MATCH)log("\u53D6\u6D88\u5339\u914D\u7ED3\u679C",data.result),data.result===1||data.result===1001?(step="queued",error=""):(clearTimer(),step="entered",error="");else return;changed()}}),receive(SIT_REPLY2,data=>{data.RealModel!==175||data.GroupID!==2||(data.Result===1&&data.IsViewer!==!0&&Number.isSafeInteger(data.TableID)&&data.TableID>0&&["matching","queued","cancelling","seated"].includes(step)&&(step!=="seated"||data.TableID!==table)&&(clearTimer(),table=data.TableID,step="seated",error="",prepared=preparing=!1,log("\u5DF2\u5206\u914D\u724C\u684C")),changed())}),receive(READY_REPLY,data=>{step!=="seated"||!preparing||(log("\u51C6\u5907\u7ED3\u679C",data.Result),clearTimer(),preparing=!1,prepared=data.Result===1,error=prepared?"":`\u51C6\u5907\u672A\u786E\u8BA4\uFF08\u7ED3\u679C ${data.Result}\uFF09\u3002`,changed())}),receive(GAME_START,data=>{let currentTable=room?.TableId??table,own=Array.isArray(data.Infos)&&data.Infos.some(row=>String(row?.ClientID)===account);if(data.IsGameStart===!0&&(own||step==="seated"&&currentTable===table)){sync({tableId:currentTable,gameStart:!0});return}changed()}),scope.add(()=>clearTimer()),{get state(){return state()},enter,start,cancel,ready,sync}}var cancelLabel=({step})=>["entering","matching","queued","cancelling"].includes(step),matchVisible=({step})=>step!=="seated"&&step!=="started";function forcedMatchLabel(state){return cancelLabel(state)?"\u53D6\u6D88\u5339\u914D":state.step==="seated"?state.prepared?"\u7B49\u5F85\u5F00\u5C40":state.preparing?"\u51C6\u5907\u4E2D\u2026":"\u53D1\u9001\u51C6\u5907":"\u5F00\u59CB\u5339\u914D"}function forcedMatchStatus(state){return state.step==="failed"?state.error:STATUS[state.step]?STATUS[state.step]:state.step==="seated"?state.error||(state.prepared?"\u5DF2\u51C6\u5907\uFF0C\u7B49\u5F85\u5F00\u5C40\u3002":state.preparing?"\u6B63\u5728\u7B49\u5F85\u51C6\u5907\u786E\u8BA4\u2026":"\u5DF2\u5165\u5EA7\u724C\u684C\uFF0C\u53EF\u4EE5\u53D1\u9001\u51C6\u5907\u3002"):state.step==="started"?"\u5DF2\u5F00\u5C40\uFF0C\u6B63\u5728\u8FDB\u5165\u724C\u684C\u3002":"\u7ECF\u5178\u7248\u5C1A\u672A\u5F00\u653E\u6B64\u573A\u6B21\uFF0C\u5C06\u76F4\u63A5\u5411\u670D\u52A1\u5668\u8BF7\u6C42\u5339\u914D\u3002"}function mountPokerForcedMatch(ctx,scope,scene,click,active2,log=()=>{},adapter421){let proxy=ctx.game.getServerProxy?.(),manager=scene.adManager,room=scene.rc,stock=scene.startBtn,account=String(ctx.native?.account?.().id||"");if(!account||!manager||manager.proxy!==proxy||typeof manager.SendEnterPage!="function"||typeof adapter421?.send!="function"||typeof proxy?.AddEventListener!="function"||typeof proxy.RemoveEventListener!="function"||room?.proxy!==proxy||typeof stock?.on!="function"||typeof stock.off!="function")return!1;let connection=proxy.ConnId,isCurrent=()=>active2()&&proxy.ConnId===connection&&proxy.ConnectedSucess1===!0&&proxy.IsOffline!==!0,caller={},paintButton=bindMatchButton(scope,scene),showMatchTime=mountNativeMatchTime(ctx,scope,scene),cancelDelay=createMatchCancelDelay(scope,()=>{active2()&&applyNative(session.state)}),enabled=({step,prepared,preparing,table})=>isCurrent()&&(!scene.matchSuccess&&["idle","failed","entered"].includes(step)||step==="queued"&&!cancelDelay.locked&&!scene.matchSuccess||step==="seated"&&room.TableId===table&&!prepared&&!preparing),connected=isCurrent(),session=createPokerForcedMatchSession({scope,proxy,manager,sendMatch:adapter421.send,room,account,isCurrent,onChange(state){isCurrent()&&applyNative(state)},log});function act(){let state=session.state;enabled(state)&&(state.step==="idle"||state.step==="failed"||state.step==="entered"?begin():state.step==="queued"?session.cancel():state.step==="seated"&&session.ready())}let canStart=()=>["idle","failed","entered"].includes(session.state.step)&&enabled(session.state);function begin(authorize){let step=session.state.step;return!canStart()||!confirmPokerMatch(ctx)||!canStart()||session.state.step!==step||authorize&&!authorize()?!1:(cancelDelay.start(),step==="entered"?session.start():session.enter({autoStart:authorize??!0}))}function stockClick(event){event?.stopPropagation?.(),matchVisible(session.state)&&act()}function applyNative(state){let queued=isCurrent()&&(state.step==="queued"||state.step==="cancelling");showMatchTime(queued);let effect=scene.matchEffect;!queued&&state.step!=="matching"&&effect?.visible&&(ctx.window.Laya?.Tween?.clearAll?.(effect),effect.Stop?.(),effect.visible=!1);let visible2=matchVisible(state)&&!scene.matchSuccess;paintButton({cancel:cancelLabel(state),visible:visible2,enabled:visible2&&enabled(state)})}stock.on(click,caller,stockClick);for(let key of["UpdateBtnStatus","tableInfoRep"])typeof scene[key]=="function"&&scope.patch(scene,key,original=>function(...args){let result=Reflect.apply(original,this,args);return this===scene&&active2()&&applyNative(session.state),result});if(scope.interval(()=>{if(!active2())return;let next=isCurrent();if(next!==connected&&(connected=next,applyNative(session.state)),!next)return;let seat=read(()=>room.GetTableSeatInfoByUserId(account));String(seat?.ClientId)===account&&!seat.IsViewer&&session.sync({tableId:room.TableId,gameStart:room.IsGameStart===!0})},500),scope.add(()=>{stock.destroyed||stock.off(click,caller,stockClick)}),ctx.core?.distribution==="dev"){let handle={account,get state(){return session.state},get action(){return forcedMatchLabel(session.state)},get enabled(){return enabled(session.state)},diagnose:()=>{let gameContext=ctx.game.getClass?.("GameContext"),current=ctx.game.getScene?.();return{scene:current?.SceneName||current?.sceneName||"",tableId:Number.isSafeInteger(room?.TableId)?room.TableId:null,gameStart:room?.IsGameStart===!0,mode:gameContext?.GetModeType?.()??null,group:gameContext?.GetGroupID?.()??null,nativeTable:!!ctx.game.getClass?.(POKER_TABLE_SCENE)}}};try{ctx.window[DEV_KEY]=handle}catch{}scope.add(()=>{try{ctx.window[DEV_KEY]===handle&&delete ctx.window[DEV_KEY]}catch{}})}return applyNative(session.state),{match:act,startAutomatic:begin,observeStartedTable(tableId){room.TableId===tableId&&room.IsGameStart===!0&&session.sync({tableId,gameStart:!0})},cancelAutomatic:()=>session.state.step==="queued"&&enabled(session.state)&&session.cancel(),prepareAutomatic:()=>session.state.step==="seated"&&!session.state.error&&enabled(session.state)&&session.ready(),get canStartAutomatic(){return canStart()&&room.TableId===0&&room.IsGameStart!==!0&&!manager.IsMatching&&!ctx.game.isInGame?.()&&!ctx.game.isReplay?.(scene)},get automaticPhase(){return session.state.step},get assignedTable(){return session.state.table},get enabled(){return enabled(session.state)},get showAction(){return session.state.step!=="started"},get assigned(){let{step,table}=session.state;return isCurrent()&&["seated","started"].includes(step)&&table>0&&table===room.TableId},get label(){return forcedMatchLabel(session.state)},get status(){return isCurrent()?(liveOpeners.get(ctx)?.issue?.()||forcedMatchStatus(session.state)):"\u8FDE\u63A5\u4E0D\u53EF\u7528\uFF0C\u8BF7\u91CD\u65B0\u8FDB\u5165\u5927\u5385\u3002"}}}function findNativeListenerOwner(proxy,events,accepts){for(let event of events){let handlers=read(()=>proxy._events[event]);for(let handler of Array.isArray(handlers)?handlers.slice(0,32):[handlers]){let caller=read(()=>handler.caller);if(accepts(caller))return caller}}return null}var POKER_REPLAY_ATTRIBUTE="data-sgs-poker-replay-active";function isPokerReplayActive(document){return!!document?.documentElement?.hasAttribute(POKER_REPLAY_ATTRIBUTE)}function markPokerReplay(scope,document){let root=document.documentElement;root.setAttribute(POKER_REPLAY_ATTRIBUTE,""),scope.add(()=>root.removeAttribute(POKER_REPLAY_ATTRIBUTE))}function generalNames(config){let names={};for(let row of config?.GameCharacters?.character||[]){let id=Number(row.id??row.a),name=row.name??row.b;id>0&&name&&(names[id]=String((row.name_prefix??row.ai??"")+name))}return names}function pokerDisplayNames(game,seats,getNativeSkill){let players=new Map(seats.map(seat=>[seat.id,seat.name||`${seat.id+1}\u53F7\u5EA7`])),generals=generalNames(game.getConfigData?.("character")),skills=new Map;function addSkills(data){let config=data?.root||data,keys=new Map((config?.abbreviation?.field||[]).map(row=>[row.Long,row.Short]));for(let row of config?.GameSpells?.spellPuKe||[]){let field=name2=>row[name2]??row[keys.get(name2)],id=Number(field("id")),name=field("H5_name")||field("name");id>0&&name&&skills.set(id,{name:String(name),className:field("Class")||"PokerSkill",passive:Number(field("type"))===2})}}function skillInfo(id){let existing=skills.get(id);if(existing)return existing;let skill=getNativeSkill?.(id);if(!skill)return null;let info={name:skill.Name,className:skill.constructor};return skills.set(id,info),info}return addSkills(game.getConfigData?.("cha_spell")),{seat:id=>players.get(id)||"\u672A\u77E5\u5EA7\u4F4D",general:id=>id?generals[id]||`\u6B66\u5C06 ${id}`:"\u5F85\u9009\u5C06",skill:id=>skillInfo(id)?.name||`\u6280\u80FD ${id}`,skillInfo,loadSkills(signal){if(!(skills.size||!game.loadConfigData))return game.loadConfigData("cha_spell",{signal}).then(data=>{signal.aborted||addSkills(data)}).catch(()=>{})}}}function pokerSkill(ctx,id){return read(()=>{let PokerSkill=ctx.game.getClass("PokerSkill");if(typeof PokerSkill?.GetInstance!="function")return null;let skill=PokerSkill.GetInstance(id,null,0);return skill instanceof PokerSkill&&Number(skill.ID)===id&&skill.Name?skill:null})||null}function pokerSkillsFor(ctx,info){return Array.isArray(info?.Skills)?[...new Set(info.Skills.map(Number))].filter(id=>Number.isSafeInteger(id)&&id>0).map(id=>pokerSkill(ctx,id)).filter(Boolean):[]}function withPokerGeneralCard(scope,GeneralCard,itemId,skills,render){let restore=scope.patch(GeneralCard,"GetInstance",original=>function(...args){return args.length===1&&Number(args[0])===itemId?{Skills:skills}:Reflect.apply(original,this,args)});try{return render()}finally{restore()}}var NATIVE_SCENE="DouDiZhu2023GameScene";function nativeTableRecording(record){let bytes=[],utf8=new TextEncoder;function variable(out,value2){for(;value2>=128;value2>>>=7)out.push(value2&127|128);out.push(value2)}function sized(out,payload){variable(out,payload.length),out.push(...payload)}function int(value2){bytes.push(value2&255,value2>>>8&255,value2>>>16&255,value2>>>24)}let value=(out,field,number2)=>{variable(out,field*8),variable(out,number2)},message=(out,field,payload)=>{variable(out,field*8+2),sized(out,payload)},title="\u4E09\u56FD\u6597\u5730\u4E3B\u5F55\u50CF",header=[];for(let[field,number2]of[[3,33],[4,148],[5,2],[13,1],[17,0],[21,3],[22,3]])value(header,field,number2);message(header,15,utf8.encode(title)),record.seats.forEach((seat,index)=>{let player=[];value(player,1,index),value(player,2,3758096384+index),message(player,3,utf8.encode(seat.name||`${seat.id+1}\u53F7\u5EA7`)),value(player,5,1),message(header,50,player)}),message(header,999,new Uint8Array(1200)),sized(bytes,utf8.encode("4.10.0")),sized(bytes,utf8.encode("SanGuoShaServer")),int(0);let seconds=Math.ceil(record.duration/1e3);int(seconds),int(seconds);for(let text of["","",title,title])sized(bytes,utf8.encode(text));return int(0),int(0),int(148),int(2),int(0),sized(bytes,[]),int(header.length),bytes.push(...header),Uint8Array.from(bytes).buffer}var POKER_VOICES="https://web.sanguosha.com/220/miniGame/release/laya2/res/runtime/m/voice/poker/",PASS=["guo","yaobuqi","buyao"],FIXED={31:"t_1",32:"t_d",9999:"wangzha"},MAX_PENDING=3,MAX_DELAY=1500;function nativePokerSoundSettings(dispatcher){let listeners=Object.values(dispatcher?._events||{}).flat();return[...new Set(listeners.flatMap(listener=>listener?.caller?.constructor?.managerList||[]))].find(manager=>typeof manager.SoundSets?.GeneralVol=="number")?.SoundSets}function effectVolume(Laya,settings){if(Laya.SoundManager?.muted||Laya.SoundManager?.soundMuted)return 0;if(settings)return settings.MainClose||settings.OtherClose?0:Math.max(0,Math.min(100,settings.MainVol,settings.OtherVol))/100;let mobile=Laya.Browser?.onMobile,storage=Laya.LocalStorage,read5=(key,mobileKey)=>(mobile?storage?.getItem?.(mobileKey):null)??storage?.getItem?.(key);if(read5("mainClose","mobileMainClose")==="1"||read5("otherClose","mobileOtherClose")==="1")return 0;let main=Number(read5("mainVol","mobileMainVol")??(mobile?70:100)),other=Number(read5("otherVol","mobileOtherVol")??70);return Math.max(0,Math.min(100,main,other))/100}function attachPokerSceneAudio(win,scope,settings){let{Laya}=win,client=Laya.Browser?.onMobile?"m":"pc",channel;scope.add(()=>channel?.stop());function play(name){let volume=effectVolume(Laya,settings);if(!(volume>0))return;let path=`res/runtime/${client}/voice/${name}.mp3`,url=Laya.URL?.formatURL(path)??path;channel?.stop(),channel=Laya.SoundManager?.playSound?.(url,1),channel&&(channel.volume=volume)}function battle(level,config){let rows=config?.root?.officer||config?.officer,row=Array.isArray(rows)&&rows.find(item=>Number(item?.id??item?.ID)===level);play(row?.kaizhaneffect?"officer/kaizhan":"kaizhan")}return{enter:()=>play("jinchang"),finish:()=>play("jieshu"),battle}}function playVoiceKey(action){if(action.type==="bid")return action.bid===!1?"bujiao":action.bid===!0?action.grab??action.grabTimes>1?"qiangdizhu":"jiaodizhu":null;if(action.type==="pass")return PASS[Math.floor(Math.random()*PASS.length)];let type=action.combination;if(action.type!=="play"||action.hidden||!type)return null;if(action.remaining===1||action.remaining===2)return`remain_${action.remaining}`;if(FIXED[type])return FIXED[type];if(type===1||type===2||type===30){let rank=action.cards[0]?.rank;if(!Number.isInteger(rank)||rank<1||rank>(type===1?17:15))return null;let number2=rank===14||rank===15?rank-13:rank;return(type===1?"":type===2?"d_":"t")+number2}return type>=1e3&&type<2e3?"shunzi":type>=2e3&&type<3e3?"liandui":type>=3e3&&type<4100?"feiji":type>=4100&&type<4200?"f_2":type>=4200&&type<9e3?"f_d2":type>=9e3&&type<9999?"zhadan":null}function attachNativePlayAudio(win,scope,seats,soundSettings){if(typeof win.Audio!="function")return{play(){},stop(){}};let{Laya}=win,pending=[],channel;function clearChannel(){let audio=channel;channel=null,audio&&(audio.pause(),audio.removeAttribute("src"),audio.load())}function stop(){pending.length=0,clearChannel()}function playNext(){if(channel)return;let volume=effectVolume(Laya,soundSettings);if(!(volume>0)){stop();return}for(;pending.length;){let{url,time}=pending.shift();if(win.performance.now()-time>MAX_DELAY)continue;let audio=new win.Audio(url);audio.dataset.sgsPokerPlayAudio="",audio.volume=volume,channel=audio;let advance=()=>{channel===audio&&(clearChannel(),playNext())};audio.addEventListener("ended",advance,{once:!0}),audio.addEventListener("error",advance,{once:!0});try{audio.play()?.catch(advance)}catch{advance()}return}}function play(action,slots){if(!(effectVolume(Laya,soundSettings)>0))return;let key=playVoiceKey(action),seat=seats[slots.indexOf(action.seat)]?.Seat;if(!key||!seat)return;let voice=seat.Gender===2?"w":"m";pending.length===MAX_PENDING&&pending.shift(),pending.push({url:`${POKER_VOICES}poker_${voice}_${key}.mp3`,time:win.performance.now()}),playNext()}return scope.interval(()=>{if(!channel)return;let volume=effectVolume(Laya,soundSettings);volume>0?channel.volume=volume:stop()},100),scope.add(stop),{play,stop}}function withClassicPokerContext(win,scene,run,opening=!1){let context=win.GameContext||win.Laya?.ClassUtils?.getClass?.("GameContext"),self=scene.SelfSeatUi?.Seat;if(!context||!self)return run();let seats=[];for(let ui of scene.seatContainer.seatUIs)seats[ui.Seat.Index]=ui.Seat;let fields2={mode_type:175,groupID:2,selfSeatIndex:self.Index,seatCount:scene.seatContainer.seatUIs.length,seats,...opening&&{IsDouDuZhu2023:!0}},restore=[];try{for(let[key,value]of Object.entries(fields2)){let descriptor=Object.getOwnPropertyDescriptor(context,key);descriptor?.configurable!==!1&&(Object.defineProperty(context,key,{configurable:!0,writable:!0,value}),restore.push([key,descriptor]))}return run()}finally{for(let[key,descriptor]of restore.reverse())descriptor?Object.defineProperty(context,key,descriptor):delete context[key]}}var LOAD_TIMEOUT=15e3,DEFAULT_WALLPAPER=24;function initSeats(Laya,scene,match){let rows=match.seats.map(({id,clientId})=>({SeatID:id,ClientID:clientId})),models=match.seatModels||match.room.createPlayerSeat(rows),order=[...match.seats].sort((a,b)=>a.id-b.id),self=order.findIndex(row=>row.id===match.selfSeat),slots=[...order.slice(self),...order.slice(0,self)],container=scene.seatContainer;for(let[index,{id,clientId}]of slots.entries()){let model=models[id];if(!model?.IsFull||String(model.PlayerInfo?.ClientId)!==String(clientId))throw new Error("\u539F\u751F\u724C\u684C\u5EA7\u4F4D\u5C1A\u672A\u5C31\u7EEA");let seat=new model.constructor;seat.Index=id,seat.PlayerInfo=model.PlayerInfo,seat.ViewId=seat.FixedViewId=index+1,Object.defineProperty(seat,"IsSelf",{value:id===match.selfSeat});let ui=index===0?container.SelfSeatUi:container.createTableSeatUI();index>0&&container.seatUIs.push(ui),container.seatDict.addNumberKey(id,ui),ui.Seat=seat,ui.SetHpVisible(!1),index===0&&(Laya.stage.off(Laya.Event.MOUSE_MOVE,ui,ui.stageMoveHandler),ui.clearTimeOutStatus?.());for(let key of["chatBtn","propBtnIn","addFriendBtn","changeReplayBtn"])ui[key]&&(ui[key].visible=!1)}container.LayoutSeats()}function useWallpaper(win,scope,scene,layer,active2){let background=layer.parent?._children?.find(child=>child.layerOrder===1&&child.Bg),dispatcher=scene.ged;if(!background||!dispatcher?.on||!dispatcher.off||!scene.SetWallPaperById||!scene.onWallPaperChange)return;let{Bg:image,isWideBg,bgRectMask}=background,surface=()=>({skin:image.skin,effect:background.bgEffect,liveEffect:background.bgLiveEffect}),sameSurface=(a,b)=>a.skin===b.skin&&a.effect===b.effect&&a.liveEffect===b.liveEffect,previous=surface(),visible2=bgRectMask?.visible,event=dispatcher.constructor?.BACKGROUND_USEDID_GOT||"BACKGROUND_USEDID_GOT",mounted,apply=(id,url)=>{if(!active2()||scene.parent!==layer)return;let before=surface();scene.SetWallPaperById(id||DEFAULT_WALLPAPER,url);let after=surface();sameSurface(before,after)||(mounted=after)};dispatcher.on(event,scene,apply),scope.add(()=>{dispatcher.off(event,scene,apply),!(image.destroyed||!mounted||!sameSurface(surface(),mounted))&&(!previous.effect&&!previous.liveEffect&&(mounted.effect||mounted.liveEffect)&&background.RemovebgEffect?.(),restoreBg423(background,previous.skin,!1,isWideBg),bgRectMask&&background.bgRectMask===bgRectMask&&(bgRectMask.visible=visible2))}),withClassicPokerContext(win,scene,()=>scene.onWallPaperChange())}function hideOrigin(origin,layer){let visible2=origin.visible,own=Object.getOwnPropertyDescriptor(origin,"visible"),hidden=()=>!1;return origin.visible=!1,(own?.configurable||!own&&Object.isExtensible(origin))&&Object.defineProperty(origin,"visible",{configurable:!0,get:hidden,set(){}}),()=>{Object.getOwnPropertyDescriptor(origin,"visible")?.get===hidden&&(own?Object.defineProperty(origin,"visible",own):delete origin.visible),!origin.destroyed&&origin.parent===layer&&origin.visible===!1&&(origin.visible=visible2)}}function playTableMusic(win,scope,scene,origin){let router=findNativeListenerOwner(scene.ged,["SWITCH_SCENE"],caller=>typeof caller?.SwitchScene=="function"&&"lastScene"in caller);if(!router||typeof scene.PlayMainBGM!="function")return;let play=()=>{if(!(router.lastScene!==origin||scope.closed)){router.lastScene=scene;try{read(()=>withClassicPokerContext(win,scene,()=>scene.PlayMainBGM()))}finally{router.lastScene===scene&&(router.lastScene=origin)}}},event=win.Laya.Event.CLICK,settings=nativePokerSoundSettings(scene.ged);if(settings){let preferences=()=>[settings.BgMusicName,settings.BgClose,settings.MainClose,settings.BgVol,settings.MainVol].join("|"),previous=preferences();scope.interval(()=>{let current=preferences();current!==previous&&(previous=current,play())},250)}win.Laya.stage.once(event,scope,play),scene.ged.on("windowClosed",scope,play),scope.add(()=>{win.Laya.stage.off(event,scope,play),scene.ged.off("windowClosed",scope,play),router.lastScene===origin&&!origin.destroyed&&read(()=>origin.PlayMainBGM?.())}),play()}function classicPokerTableClass(ctx,room){let{RES}=ctx.window,Table=ctx.game.getClass(NATIVE_SCENE);return Table?.prototype?.createSeatUIContainer&&RES?.IsGroupLoaded&&RES.LoadGroup&&typeof room.createPlayerSeat=="function"?Table:null}function openClassicPokerScene(ctx,scope,origin,match,active2,ready,failed,notBefore){let{Laya,RES}=ctx.window,Table=classicPokerTableClass(ctx,match.room);if(!Table)throw new Error("\u5F53\u524D\u5BA2\u6237\u7AEF\u6CA1\u6709\u53EF\u7528\u7684\u539F\u751F\u6597\u5730\u4E3B\u724C\u684C");let layer=origin.parent,restoreOrigin;class PokerBoard extends Table{Init(){}hideRightPanel(){}}let scene=new PokerBoard;scene.name=scene.SceneName=POKER_TABLE_SCENE,scene.proxy=match.proxy,scene.mouseEnabled=!0,scene.mouseThrough=!0,scope.add(()=>{scene.visible=!1;try{let topMenu=scene.topMenu;!topMenu?.destroyed&&topMenu?.parent===scene&&(topMenu.removeSelf(),origin.destroyed||origin.addChild(topMenu))}finally{try{scene.destroyed||(scene.removeSelf?.(),Laya.timer.clearAll(scene),Laya.Sprite.prototype.destroy.call(scene,!0))}finally{restoreOrigin?.()}}});let mount=()=>{if(active2()){if(origin.destroyed||origin.parent!==layer){failed(new Error("\u539F\u751F\u724C\u684C\u5165\u53E3\u5DF2\u5173\u95ED"));return}try{scene.createSeatUIContainer(),initSeats(Laya,scene,match),origin.topMenu?.parent===origin&&(scene.topMenu=origin.topMenu,scene.addChild(scene.topMenu)),withClassicPokerContext(ctx.window,scene,()=>scene.createRightView());let trace=scene.rightView?.traceArea;trace?.removeEventListener?.(),trace?.ClearItem?.(),scene.initialized=!0;for(let key of["chatViewUI","chatDragSprite","rightPanelToggleBtn"])scene[key]&&(scene[key].visible=!1);if(scene.topMenu?.areaServerLabel){let title=scene.topMenu.areaServerLabel,previous=title.text;title.text="\u4E09\u56FD\u6597\u5730\u4E3B",scope.add(()=>{title.text==="\u4E09\u56FD\u6597\u5730\u4E3B"&&(title.text=previous)})}layer.addChild(scene),scene.OnStageResize(),restoreOrigin=hideOrigin(origin,layer),useWallpaper(ctx.window,scope,scene,layer,active2),ready(scene),scope.closed||playTableMusic(ctx.window,scope,scene,origin)}catch(error){failed(error)}}},mountWhenReady=()=>{let delay=notBefore?Math.ceil(notBefore-ctx.window.performance.now()):0;delay>0?scope.timeout(mount,delay):mount()},groups=scene.ResNames.filter(name=>!RES.IsGroupLoaded(name));if(!groups.length)mountWhenReady();else{let loaded=function({groupName}){scope.closed||!events.delete(groupName)||events.size||(removeListener(),mountWhenReady())},loadError=function({groupName}){!scope.closed&&events.has(groupName)&&failed(new Error(`\u539F\u751F\u724C\u684C\u8D44\u6E90\u52A0\u8F7D\u5931\u8D25\uFF08${groupName}\uFF09`))},events=new Set(groups),removeListener=scope.add(()=>{RES.RemoveEventListener("groupComplete",scope,loaded),RES.RemoveEventListener("groupLoadError",scope,loadError)});RES.AddEventListener("groupComplete",scope,loaded),RES.AddEventListener("groupLoadError",scope,loadError),scope.timeout(()=>{events.size&&failed(new Error("\u539F\u751F\u724C\u684C\u8D44\u6E90\u52A0\u8F7D\u8D85\u65F6"))},LOAD_TIMEOUT);for(let name of groups)RES.LoadGroup(name)}return scene}var ICON_WAIT_MS=1200,EFFECT_TIMEOUT_MS=1e4;function playPokerBattleStart(win,scope,scene,isCurrent){if(win.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches||typeof scene.playKaiZhanOfficerRes!="function"||typeof scene.onKaiZhanComplete!="function")return;let{RES}=win,held=new Set,started=!1,release=scope.add(()=>{for(let url of held)read(()=>RES.ClearRuntimeImageRes(url));held.clear(),scene.kaizhanUrl=scene.kaizhanUrl2=null});function play(icons2=[]){if(started||scope.closed)return;if(started=!0,!isCurrent()||scene.destroyed){release();return}[scene.kaizhanUrl=null,scene.kaizhanUrl2=null]=icons2,read(()=>withClassicPokerContext(win,scene,()=>{let original=Object.getOwnPropertyDescriptor(scene,"onKaiZhanComplete");scene.onKaiZhanComplete=release;try{return scene.playKaiZhanOfficerRes(!0),!0}finally{scene.onKaiZhanComplete===release&&(original?Object.defineProperty(scene,"onKaiZhanComplete",original):delete scene.onKaiZhanComplete)}}))?scope.timeout(release,EFFECT_TIMEOUT_MS):release()}let level=scene.SelfSeatUi?.Seat?.PlayerInfo?.OfficerLevel;if(!(level>0)||!RES?.GetResByUrlPromise||!RES.AddRuntimeImageRes||!RES.ClearRuntimeImageRes||typeof scene.GetEffectOfficerIconResBySID!="function"){play();return}scope.timeout(play,ICON_WAIT_MS);let icons=[!0,!1].map(big=>read(()=>{let url=scene.GetEffectOfficerIconResBySID(level,big);return url?(held.has(url)||(RES.AddRuntimeImageRes(url),held.add(url)),Promise.resolve(RES.GetResByUrlPromise(url)).then(value=>value?url:null,()=>null)):null}));Promise.all(icons).then(play)}function gzipParts(payload,size,checksum){let header=Uint8Array.of(31,139,8,0,0,0,0,0,0,255),footer=new DataView(new ArrayBuffer(8));return footer.setUint32(0,checksum,!0),footer.setUint32(4,size,!0),[header,payload,footer.buffer]}var MAX_FILE_BYTES=12*1024*1024,MAX_EVENT_BYTES=1024*1024,MAX_EVENTS=2e4,decodeText=bytes=>new TextDecoder().decode(bytes),SERVER_TAG="SanGuoShaServer",Reader=class{constructor(bytes){this.bytes=bytes,this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),this.position=0}get remaining(){return this.bytes.length-this.position}take(size){if(!Number.isSafeInteger(size)||size<0||size>this.remaining)throw new Error("\u5F55\u50CF\u6570\u636E\u5728\u8BFB\u53D6\u5B8C\u6210\u524D\u7ED3\u675F");let offset=this.position;return this.position+=size,this.bytes.subarray(offset,this.position)}uint32(){let offset=this.position;return this.take(4),this.view.getUint32(offset,!0)}uint16(){let offset=this.position;return this.take(2),this.view.getUint16(offset,!0)}varint(){let result=0n;for(let shift=0n;shift<=63n;shift+=7n){let byte=this.take(1)[0];if(shift===63n&&byte>1)break;if(result|=BigInt(byte&127)<<shift,byte<128)return result}throw new Error("\u5F55\u50CF\u4E2D\u7684\u53EF\u53D8\u957F\u6574\u6570\u65E0\u6548")}string(){return decodeText(this.take(Number(this.varint())))}};function fields(bytes){let result=new Map,reader=new Reader(bytes);for(;reader.remaining;){let tag=Number(reader.varint()),field=tag>>>3,wire=tag&7;if(tag>4294967295||!field)throw new Error("\u5F55\u50CF\u6D88\u606F\u5B57\u6BB5\u7F16\u53F7\u65E0\u6548");let value;switch(wire){case 0:value=reader.varint();break;case 1:reader.take(8);continue;case 2:value=reader.take(Number(reader.varint()));break;case 5:reader.take(4);continue;default:throw new Error("\u5F55\u50CF\u6D88\u606F\u542B\u6709\u672A\u77E5\u7F16\u7801")}result.has(field)||result.set(field,[]),result.get(field).push(value)}return result}function number(message,field,fallback=0){let value=message?.get(field)?.at(-1);return typeof value=="bigint"?Number(BigInt.asUintN(32,value)):fallback}function signed(message,field){return number(message,field)|0}function messages(message,field){return(message?.get(field)||[]).filter(value=>value instanceof Uint8Array).map(fields)}function numbers(message,field){let result=[];for(let value of message.get(field)||[])if(typeof value=="bigint")result.push(Number(BigInt.asUintN(32,value)));else{let reader=new Reader(value);for(;reader.remaining;)result.push(Number(BigInt.asUintN(32,reader.varint())))}return result}function string(message,field){let value=message.get(field)?.at(-1);return value instanceof Uint8Array?decodeText(value):""}async function expand(bytes,format,limit,checksum){let stream,parts=[bytes];try{stream=new DecompressionStream(format)}catch{if(format!=="deflate-raw"||!Number.isInteger(checksum)||typeof DecompressionStream!="function")throw new Error("\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301\u8FD9\u4EFD\u5F55\u50CF\u4F7F\u7528\u7684\u538B\u7F29\u683C\u5F0F");parts=gzipParts(bytes,limit,checksum),stream=new DecompressionStream("gzip")}let reader=new Blob(parts).stream().pipeThrough(stream).getReader(),chunks=[],length=0;try{for(;;){let{value,done}=await reader.read();if(done)break;if(length+=value.byteLength,length>limit)throw new Error("\u5F55\u50CF\u89E3\u538B\u540E\u8D85\u8FC7\u8BFB\u53D6\u4E0A\u9650");chunks.push(value)}}catch(error){throw await reader.cancel().catch(()=>{}),error}finally{reader.releaseLock()}let output=new Uint8Array(length),offset=0;for(let chunk of chunks)output.set(chunk,offset),offset+=chunk.byteLength;return output}function isZip(bytes){return bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4}function isReplayCandidate(bytes){return isZip(bytes)||decodeText(bytes.subarray(0,48)).includes(SERVER_TAG)}async function unwrap(bytes){let reader=new Reader(bytes),{view}=reader;if(!isZip(bytes))return bytes;let end=bytes.length-22,lowerBound=Math.max(0,bytes.length-65557);for(;end>=lowerBound&&!(view.getUint32(end,!0)===101010256&&end+22+view.getUint16(end+20,!0)===bytes.length);)end--;if(end<lowerBound||view.getUint32(end+4,!0)||view.getUint16(end+8,!0)!==1||view.getUint16(end+10,!0)!==1)throw new Error("\u8BF7\u9009\u62E9\u53EA\u5305\u542B\u4E00\u5C40\u5F55\u50CF\u7684\u5B98\u65B9 .sip \u6587\u4EF6");let entry=view.getUint32(end+16,!0),directorySize=view.getUint32(end+12,!0);if(directorySize<46||entry+directorySize!==end||view.getUint32(entry,!0)!==33639248)throw new Error("\u5F55\u50CF\u538B\u7F29\u5305\u76EE\u5F55\u65E0\u6548");let flags=view.getUint16(entry+8,!0),method=view.getUint16(entry+10,!0),packed=view.getUint32(entry+20,!0),size=view.getUint32(entry+24,!0),nameLength=view.getUint16(entry+28,!0),local=view.getUint32(entry+42,!0),name=decodeText(bytes.subarray(entry+46,entry+46+nameLength));if(flags&1||size>MAX_FILE_BYTES||46+nameLength>directorySize||!/\.sgs$/i.test(name)||local+30>entry||view.getUint32(local,!0)!==67324752||view.getUint16(local+8,!0)!==method)throw new Error("\u4E0D\u652F\u6301\u8FD9\u4EFD\u5F55\u50CF\u538B\u7F29\u5305\u7684\u6761\u76EE\u683C\u5F0F");let start=local+30+view.getUint16(local+26,!0)+view.getUint16(local+28,!0);if(start>entry||start+packed>entry)throw new Error("\u5F55\u50CF\u538B\u7F29\u5305\u4E2D\u7684\u6587\u4EF6\u8303\u56F4\u65E0\u6548");let raw=bytes.subarray(start,start+packed),checksum=view.getUint32(entry+16,!0),payload=method===0?raw:method===8?await expand(raw,"deflate-raw",size,checksum):null;if(!payload||payload.length!==size)throw new Error("\u5F55\u50CF\u89E3\u538B\u540E\u7684\u957F\u5EA6\u4E0E\u76EE\u5F55\u4E0D\u7B26");return payload}var BATTLE_EVENTS=new Set([201e3,201001,201004,201005,201006,201013,201014,201017,201019,201020,201021,201025,201028,201029,201030,201032,201033,201034,201035,201037,201038,201071,108023]),DECISION_REQUESTS=new Set([201023,201027,201031]);function readServerHeader(data){let version=data.string();if(!/^\d+\.\d+\.\d+$/.test(version)||data.string()!==SERVER_TAG)return null;if(Number(version.replace(/\./g,""))<3310)throw new Error(`\u6682\u4E0D\u652F\u6301\u8FD9\u4EFD\u5F55\u50CF\u7684\u7248\u672C ${version}`);data.take(8);let durationSeconds=data.uint32();for(let i=0;i<4;i++)data.string();data.take(8);let mode=data.uint32(),section=data.uint32();return data.take(4),data.string(),{version,durationSeconds,mode,section}}async function readReplay(bytes,signal,{passthrough=!1}={}){if(!bytes?.length||bytes.length>MAX_FILE_BYTES){if(passthrough)return null;throw new Error("\u5F55\u50CF\u6587\u4EF6\u5927\u5C0F\u987B\u5728 12 MB \u4EE5\u5185")}let data,info;try{data=new Reader(await unwrap(bytes)),info=readServerHeader(data)}catch(error){if(passthrough)return null;throw error}if(!info){if(passthrough)return null;throw new Error("\u8BF7\u9009\u62E9\u91CD\u5236\u7248\u5BFC\u51FA\u7684\u4E09\u56FD\u6597\u5730\u4E3B\u591A\u89C6\u89D2\u5F55\u50CF")}let{version,durationSeconds,mode,section}=info;if(mode!==175){if(passthrough)return null;throw new Error("\u8FD9\u4EFD\u5F55\u50CF\u4E0D\u5C5E\u4E8E\u6251\u514B\u724C\u4E09\u56FD\u6597\u5730\u4E3B\u6A21\u5F0F")}let headerSize=data.uint32();if(headerSize>MAX_EVENT_BYTES)throw new Error("\u5F55\u50CF\u5934\u4FE1\u606F\u8D85\u8FC7\u8BFB\u53D6\u4E0A\u9650");let header=fields(data.take(headerSize));if(number(header,3)!==47||number(header,4)!==mode||number(header,5)!==section)throw new Error("\u8FD9\u4EFD\u5F55\u50CF\u4E0D\u5C5E\u4E8E\u6251\u514B\u724C\u4E09\u56FD\u6597\u5730\u4E3B\u6A21\u5F0F");let seatClientIds=new Map,seats=messages(header,50).map(row=>{let id=number(row,1),uid=row.get(2)?.at(-1);return typeof uid=="bigint"&&uid>0n&&uid<=0xffffffffn&&seatClientIds.set(id,String(uid)),{id,name:string(row,3).slice(0,64)}});if(seats.sort((a,b)=>a.id-b.id),seats.length!==3||new Set(seats.map(seat=>seat.id)).size!==3||seats.some(seat=>seat.id>8))throw new Error("\u5F55\u50CF\u6CA1\u6709\u5305\u542B\u4E09\u4E2A\u53EF\u7528\u5EA7\u4F4D");let events=[],previous=0,frameCount=0;for(;data.remaining;){if(signal?.aborted)throw new Error("\u5F55\u50CF\u8BFB\u53D6\u5DF2\u53D6\u6D88");let time=data.uint32();if(!data.remaining)break;if(time<previous||++frameCount>MAX_EVENTS)throw new Error("\u5F55\u50CF\u65F6\u95F4\u987A\u5E8F\u6216\u6D88\u606F\u6570\u91CF\u65E0\u6548");previous=time;let direction=data.uint32(),mask=data.uint32(),kind=data.uint32();data.take(4);let frameVersion=data.uint32(),protobuf=frameVersion>2217&&kind>1e5?data.uint32():0;frameVersion>2217&&frameVersion<3310&&kind>1e5&&data.take(8);let compressed=frameVersion>=3310&&data.uint16()>0,size=data.uint32();if(size>MAX_EVENT_BYTES)throw new Error("\u5F55\u50CF\u5355\u6761\u6D88\u606F\u8D85\u8FC7\u8BFB\u53D6\u4E0A\u9650");let payload=data.take(size),request=direction===2&&DECISION_REQUESTS.has(kind);if(!request&&(direction!==1||!BATTLE_EVENTS.has(kind)))continue;if(protobuf!==1)throw new Error("\u5F55\u50CF\u5305\u542B\u6682\u4E0D\u652F\u6301\u7684\u724C\u5C40\u6D88\u606F\u7F16\u7801");let bytes2=compressed?await expand(payload,"deflate",MAX_EVENT_BYTES):payload;events.push({time,kind,mask,body:fields(bytes2),...request?{request}:{}})}if(!events.some(event=>event.kind===201005||event.kind===201035))throw new Error("\u5F55\u50CF\u7F3A\u5C11\u53EF\u56DE\u653E\u7684\u724C\u5C40\u8BB0\u5F55");return{version,seats,seatClientIds,events,frameCount,duration:Math.max(durationSeconds*1e3,previous)}}var isSeatIndex=value=>Number.isInteger(value)&&value>=0&&value<=2;function seatOrderUpdates(rows,seats){let ids2=new Set(seats.map(seat=>seat.id));return rows.filter(row=>row&&isSeatIndex(row.seat)&&ids2.has(row.seat)&&isSeatIndex(row.showSeat))}function applySeatOrder(players,updates){let seats=[...players],changes=seatOrderUpdates(updates,seats),byId=new Map(changes.map(({seat,showSeat})=>[seat,showSeat]));if(byId.size!==changes.length)return;let order=seats.map(seat=>byId.get(seat.id)??seat.showSeat);new Set(order).size===seats.length&&seats.forEach((seat,index)=>{seat.showSeat=order[index]})}var RANKS=Object.freeze([[17,"\u5927\u738B"],[16,"\u5C0F\u738B"],[15,"2"],[14,"A"],[13,"K"],[12,"Q"],[11,"J"],[10,"10"],[9,"9"],[8,"8"],[7,"7"],[6,"6"],[5,"5"],[4,"4"],[3,"3"]]),POKER_ZONE=Object.freeze({DECK:101,DISCARD:103,BOTTOM:104,HAND:201,OUTSIDE:203,PLAYED:204});function originalRank(id){if(!Number.isSafeInteger(id)||id%100!==0)return 0;if(id===51600||id===51700)return(id-5e4)/100;let suit=Math.floor(id/1e4),rank=id%1e4/100;return suit>=1&&suit<=4&&rank>=3&&rank<=15?rank:0}function trackRemainingCards(){let{DECK:DECK3,DISCARD:DISCARD4,BOTTOM:BOTTOM4,HAND:HAND4,OUTSIDE:OUTSIDE4,PLAYED:PLAYED4}=POKER_ZONE,outOfPlay=new Map,cachedHand,cachedCounts;function remember(id,zone){!originalRank(id)||(outOfPlay.get(id)||0)===zone||(zone?outOfPlay.set(id,zone):outOfPlay.delete(id),cachedCounts=void 0)}return{play(cards){for(let card of cards)card.virtual||remember(card.id,PLAYED4)},move(from,to,cards,count2){let retired=to===DISCARD4||to===OUTSIDE4||to===PLAYED4,available=to===0||to===DECK3||to===BOTTOM4||to===HAND4;if(!retired&&!available)return;if((from===DISCARD4||from===OUTSIDE4||from===PLAYED4)&&cards.length<count2&&(available||from!==to))for(let[id,zone]of outOfPlay)zone===from&&remember(id,0);for(let card of cards)card.virtual||remember(card.id,retired?to:0)},counts(hand){if(cachedCounts&&cachedHand===hand)return cachedCounts;let excluded=new Set(outOfPlay.keys());for(let card of hand)!card.virtual&&originalRank(card.id)&&excluded.add(card.id);let counts=Object.fromEntries(RANKS.map(([rank])=>[rank,rank>15?1:4]));for(let id of excluded)counts[originalRank(id)]--;return cachedHand=hand,cachedCounts=counts,counts}}}var PUBLIC_PLAY_RETURNS=new Set([15,16,17,18,26]),PUBLIC_GAIN_MARKS=new Set([...PUBLIC_PLAY_RETURNS,29,36]),HAND_MARKS=new Map([[41,41],[100010,10],[100018,18],[100022,22]]),SEAT_MARKS=new Map([[28,{skill:28,parameters:"count"}],[47,{skill:47,parameters:"types"}],[48,{skill:48,parameters:"progress"}],[100012,{skill:12}],[100022,{skill:22,suffix:"\u4E2D"}],[100045,{skill:45}],[100046,{skill:46}],[100049,{skill:49}]]);var isQuanJiPileCard=(areaSkill,moveSkill)=>(areaSkill||moveSkill)===47;function publicSkillPileName(skill){return skill===46?"\u7834\u519B":skill===47?"\u6743\u8BA1":""}var isFaceUpSkillCard=card=>!!(card?.id&&!card.hidden&&card.rank>0);function groupSkillCards(cards,count2,skill=0){let groups=new Map,tagged=[...new Set(cards.map(card=>card.areaSkill).filter(Boolean))],inferred=skill||(tagged.length===1?tagged[0]:0),total=Math.min(64,Math.max(count2,cards.length));for(let index=0;index<total;index++){let card=cards[index],area=card?.areaSkill||inferred,group=groups.get(area)||[];group.push(card?.id?card:null),groups.set(area,group)}return Array.from(groups,([skill2,cards2])=>({skill:skill2,cards:cards2}))}function stashSkillCards(piles,added){let grouped=new Map(piles.map(pile=>[pile.skill,pile]));for(let{skill,cards}of added){let held=[...grouped.get(skill)?.cards||[]],known=new Set(held.map(card=>card?.id).filter(Boolean));for(let card of cards){if(held.length===64)break;card?.id&&known.has(card.id)||(card?.id&&known.add(card.id),held.push(card))}grouped.set(skill,{skill,cards:held})}return[...grouped.values()]}function recoverSkillCards(piles,cards,count2,skill){if(!piles.length||count2<=0)return piles;let ids2=new Set(cards.map(card=>card.id).filter(Boolean)),unresolved=count2,updated=piles.map(pile=>{let held=pile.cards.filter(card=>!(card?.id&&ids2.has(card.id)));return unresolved-=pile.cards.length-held.length,held.length===pile.cards.length?pile:{...pile,cards:held}});if(unresolved<=0)return updated.filter(pile=>pile.cards.length);let tagged=[...new Set(cards.map(card=>card.areaSkill).filter(Boolean))],focus=tagged.length===1?tagged[0]:skill,index=focus?updated.findIndex(pile=>pile.skill===focus):-1;if(index<0&&updated.length===1&&(index=0),index>=0){let pile=updated[index],left2=Math.max(0,pile.cards.length-unresolved),visible2=pile.cards.filter(Boolean),known=ids2.size>=count2&&visible2.length<=left2?visible2:[];return updated[index]={...pile,cards:[...known,...Array(left2-known.length).fill(null)]},updated.filter(pile2=>pile2.cards.length)}let left=Math.max(0,updated.reduce((total,pile)=>total+pile.cards.length,0)-unresolved);return groupSkillCards([],left)}var{DECK,HAND,BOTTOM,OUTSIDE,PLAYED,DISCARD}=POKER_ZONE,pokerMultiplier=packed=>packed&2047,SUIT_SYMBOLS=["","\u2660","\u2665","\u2663","\u2666"],FACES=["?","A","2","3","4","5","6","7","8","9","10","J","Q","K","A","2","\u5C0F\u738B","\u5927\u738B"],TRIGGER_CARD_LIMITS=new Map([[15,2],[16,3],[26,1]]),OPTION_CARD_COUNTS=new Map([[3,1],[11,2],[17,1],[45,1]]);function cardFace(id,suitOverride=0,rankOverride=0,wild=0,wildSkill=0,virtual=!1){let baseSuit=Math.floor(id/1e4),baseRank=Math.floor(id%1e4/100),suit=suitOverride||baseSuit,rank=rankOverride||wild||baseRank;return{id,suit,rank,wild,wildSkill,baseSuit,baseRank,virtual,symbol:SUIT_SYMBOLS[suit]||"",face:FACES[rank]||"?",red:suit===2||suit===4||rank===17}}function comparePokerCardsByRank(first,second){return second.rank-first.rank||first.suit-second.suit||second.id-first.id}function comparePokerHandCards(first,second){return+!!second.wildSkill-+!!first.wildSkill||comparePokerCardsByRank(first,second)}function isWildCard(card){return!!(card?.wild||card?.wildSkill)}function cardDetail(card){if(!card?.id)return"";let name=card.symbol+card.face,changed=card.suit!==card.baseSuit||card.rank!==card.baseRank,origin=(SUIT_SYMBOLS[card.baseSuit]||"")+(FACES[card.baseRank]||"?");return isWildCard(card)?name+(changed?`\uFF08\u765E\xB7\u539F${origin}\uFF09`:"\uFF08\u765E\uFF09"):card.virtual?name+"\uFF08\u865A\uFF09":name+(changed?`\uFF08\u539F${origin}\uFF09`:"")}function readCards(body,field){return messages(body,field).map(value=>{let card=cardFace(number(value,1),number(value,2),number(value,3),number(value,6),number(value,7),!!number(value,5)),areaSkill=number(value,8);return areaSkill?{...card,areaSkill}:card})}function optionIndex(body){let value=body?.get(1)?.at(-1);return typeof value=="bigint"?value.toString():null}function recordedCardChoice(body){let type=number(body,11),canCancel=type===1,skill=canCancel?number(messages(body,32)[0],1):number(body,22),max=canCancel?TRIGGER_CARD_LIMITS.get(skill):type===2&&OPTION_CARD_COUNTS.get(skill),index=optionIndex(body);if(!max||index===null)return null;let cards=readCards(body,33).filter(card=>card.id).slice(0,54),min=canCancel?1:max;return cards.length<min||skill===26&&cards.length<2||new Set(cards.map(card=>card.id)).size!==cards.length?null:{index,skill,min,max:Math.min(max,cards.length),canCancel,cards,selected:[]}}function matchCardChoice(choice2,ids2){if(ids2.length<choice2.min||ids2.length>choice2.max)return null;let selected=choice2.cards.filter(card=>ids2.includes(card.id)&&(choice2.skill!==3||card.baseRank<16));return selected.length===ids2.length?selected:null}function playType(code,count2=0){return code===9999?"\u738B\u70B8":code>=9e3?"\u70B8\u5F39":code>=4200?"\u56DB\u5E26\u4E24\u5BF9":code>=4100?"\u56DB\u5E26\u4E8C":code>=3200?"\u98DE\u673A\u5E26\u5BF9\u5B50":code>=3100?"\u98DE\u673A\u5E26\u5355\u724C":code>=3e3?"\u98DE\u673A":code>=2e3?"\u8FDE\u5BF9":code>=1e3?"\u987A\u5B50":{0:count2?"\u7279\u6B8A\u51FA\u724C":"\u8FC7\u724C",1:"\u5355\u5F20",2:"\u5BF9\u5B50",30:"\u4E09\u5F20",31:"\u4E09\u5E26\u4E00",32:"\u4E09\u5E26\u4E8C"}[code]||"\u51FA\u724C"}function recordedPlayType(action){return action.hidden?"\u86CA\u60D1":playType(action.combination,action.count)}function applyGeneral(state,body,append){for(let row of messages(body,1)){let general=messages(row,2)[0],id=number(general,1),seat=state.seats.find(item=>item.id===number(row,1));if(!id||!seat)continue;let skills=numbers(general,3).filter(skill=>skill>0).slice(0,24);(skills.length||seat.general!==id)&&(seat.skills=skills),seat.skin=number(general,2),seat.general!==id&&(seat.general=id,append?.({type:"general",seat:seat.id,general:id}))}}function applySkillData(state,body,perspective){for(let row of messages(body,1)){let seat=state.seats.find(item=>item.id===number(row,1));seat&&(seat.skillUses=Object.fromEntries(messages(row,2).map(item=>[number(item,1),number(item,2)])),seat.skillStates=messages(row,3).map(item=>{let id=number(item,1),values2=numbers(item,2);return{id,cards:seat.id===perspective?values2:[],...SEAT_MARKS.get(id)?.parameters&&values2.length?{parameters:values2}:{}}}))}}function applySkillPileRow(seat,body,replaceAll){let skill=number(body,5),groups=groupSkillCards(readCards(body,6),number(body,7),skill);if(!skill&&replaceAll){seat.skillPiles=groups;return}let replaced=new Set(groups.map(group=>group.skill));skill&&replaced.add(skill),seat.skillPiles=[...seat.skillPiles.filter(group=>!replaced.has(group.skill)),...groups]}function applyZoneUpdate(state,body,own){let location2=messages(body,1)[0],zone=number(location2,2);if(zone===BOTTOM&&state.seats.some(seat=>seat.role===1)){let cards=readCards(body,6).filter(card=>card.id);cards.length&&(state.bottom=cards)}if(zone===OUTSIDE&&number(body,8)){let seat=state.seats.find(candidate=>candidate.id===number(location2,1));seat&&applySkillPileRow(seat,body,!0);return}if(zone!==HAND||number(location2,1)!==own?.id||!own.hand.length||!number(body,5))return;let updates=new Map(readCards(body,6).map(card=>[card.id,card]));own.hand=own.hand.map(card=>updates.get(card.id)||card)}function applyRoles(state,body){for(let row of messages(body,1)){let seat=state.seats.find(item=>item.id===number(row,1));seat&&(seat.role=number(row,2))}}function applySnapshot(state,body,perspective,audit){let base=messages(body,1)[0],active2=number(base,22);state.active=state.seats.some(seat=>seat.id===active2)?active2:null,state.phase=number(base,21,state.phase),state.rate=number(messages(body,2)[0],1,state.rate),applyGeneral(state,messages(body,3)[0]),applyRoles(state,messages(body,4)[0]),applySkillData(state,messages(body,6)[0],perspective);let zones=messages(body,5);if(zones.length)for(let seat of state.seats)seat.skillPiles=[];for(let row of zones){let location2=messages(row,1)[0],zone=number(location2,2);zone===BOTTOM&&state.seats.some(seat2=>seat2.role===1)&&(state.bottom=readCards(row,6).filter(card=>card.id));let seat=state.seats.find(item=>item.id===number(location2,1));if(seat&&zone===OUTSIDE&&number(row,8)&&applySkillPileRow(seat,row,!1),!seat||zone!==HAND||!number(row,8))continue;let count2=number(row,7),cards=seat.id===perspective?readCards(row,6).filter(card=>card.id):[];if(seat.count!==null&&(audit.countChecks++,seat.count!==count2&&audit.countDifferences++),seat.id===perspective&&seat.count!==null&&seat.hand.length===seat.count&&cards.length===count2){audit.handChecks++;let ids2=new Set(cards.map(card=>card.id));(seat.hand.length!==cards.length||seat.hand.some(card=>!ids2.has(card.id)))&&audit.handDifferences++}seat.count=count2,seat.hand=cards}}function applyMove(state,body,perspective,append,remaining){let from=messages(body,2)[0],to=messages(body,3)[0],cards=readCards(body,6),known=cards.filter(card=>card.id),count2=number(body,7,cards.length),source=state.seats.find(seat=>seat.id===number(from,1)),target=state.seats.find(seat=>seat.id===number(to,1)),zone=number(from,2),destination=number(to,2),skill=number(body,5);if(remaining.move(zone,destination,known,count2),zone===OUTSIDE&&source&&(source.skillPiles=recoverSkillCards(source.skillPiles,cards,count2,skill)),destination===OUTSIDE&&target&&(target.skillPiles=stashSkillCards(target.skillPiles,groupSkillCards(cards,count2,skill))),zone===HAND&&source){let removed=destination===PLAYED?Math.max(0,count2-cards.filter(card=>card.virtual).length):count2;if(source.count!==null&&(source.count=Math.max(0,source.count-removed)),source.id===perspective){let ids2=new Set(known.map(card=>card.id));source.hand=source.hand.filter(card=>!ids2.has(card.id)),source.count!==null&&source.hand.length>source.count&&(source.hand=[])}}if(destination===HAND&&target){target.count!==null&&(target.count+=count2),target.id===perspective&&(target.hand=[...target.hand,...known]);let origin=zone===0&&skill&&known.length===count2&&known.every(card=>!originalRank(card.id))?"skill":zone===0||zone===DECK?"deck":zone===BOTTOM?"bottom":zone===HAND&&source&&source!==target?"hand":zone===DISCARD?"discard":zone===PLAYED?"played":zone===OUTSIDE?"outside":null;origin&&count2>0&&append({type:"gain",origin,from:source?.id??null,seat:target.id,count:count2,cards,skill})}if(destination===OUTSIDE&&target&&count2>0){let origin=zone===HAND?"hand":zone===DECK||zone===0?"deck":zone===PLAYED?"played":null;origin&&append({type:"stash",origin,from:source?.id??null,seat:target.id,count:count2,cards,skill})}if(zone===BOTTOM&&known.length&&(state.bottom=known),zone===PLAYED&&source?.tableAction?.type==="play"&&count2>0){let play=source.tableAction,ids2=new Set(known.map(card=>card.id)),remaining2=ids2.size?play.cards.filter(card=>!ids2.has(card.id)):play.cards.slice(count2),removed=ids2.size?play.cards.length-remaining2.length:Math.min(play.count,count2);removed&&(source.tableAction=play.count>removed?{...play,count:play.count-removed,cards:remaining2}:null,state.lastPlay===play&&(state.lastPlay=source.tableAction))}destination===DISCARD&&source&&count2>0&&(zone===HAND||zone===PLAYED||zone===OUTSIDE)&&append({type:zone===HAND?"discard":"clear-play",seat:source.id,count:count2,cards})}function applyResult(state,body,append){if(number(body,1)===47){for(let row of messages(body,5)){let seat=state.seats.find(item=>item.id===number(row,1));seat&&(seat.result=number(row,4),seat.beans=row.has(8)?signed(row,8):null,seat.role=number(row,2,seat.role))}state.ended=!0,state.active=null,append({type:"result"})}}function copyState(state,logLength,remaining){return{...state,rate:state.multiplier??state.rate,seats:state.seats.map(seat=>({...seat})),logLength,remaining}}function buildTimeline(record,perspective){let state={seats:record.seats.map(seat=>({...seat,showSeat:seat.id,hand:[],count:null,general:null,skin:0,skills:[],skillUses:{},skillStates:[],skillPiles:[],role:0,result:null,beans:null,tableAction:null})),active:null,bottom:[],lastPlay:null,phase:0,score:null,rate:null,multiplier:null,ended:!1,selection:null,bidding:null,playPrompt:null,skillChoice:null},remaining=trackRemainingCards(),own=state.seats.find(seat=>seat.id===perspective),initial=copyState(state,0,null),points=[],log=[],opening=[],snapshot=()=>copyState(state,log.length,state.seats.some(seat=>seat.count>0)?remaining.counts(own?.hand||[]):null),lengths={selection:1550,confirmed:650,deal:850,bid:600,decision:700,landlord:900},openingCompletedAtZero=!1,audit={countChecks:0,countDifferences:0,handChecks:0,handDifferences:0},time=0,submittedCards,clearChoice=()=>{state.skillChoice=null,submittedCards=void 0},append=action=>{let entry={...action,time};return log.push(entry),entry},confirmChoice=selected=>{!selected||!state.skillChoice||state.skillChoice.selected.length||(state.skillChoice={...state.skillChoice,selected},append({type:"skill-choice",seat:perspective,skill:state.skillChoice.skill,cards:selected}),submittedCards=void 0)},atSeat=id=>state.seats.some(seat=>seat.id===id)?id:null,startAction=id=>{let seat=state.seats.find(item=>item.id===id);seat?.tableAction?.type==="pass"&&(seat.tableAction=null)},stage=kind=>{if(time!==0)return;let start=opening.at(-1)?.end??0;opening.push({kind,time:start,end:start+lengths[kind],state:snapshot()})};for(let event of record.events){if(!(event.mask&1<<perspective)||event.request&&event.mask!==1<<perspective)continue;event.time!==time&&(points.push({time,state:snapshot()}),time=event.time);let{body}=event;switch(event.kind){case 201e3:state.score=number(body,1),state.rate=number(body,2);for(let seat of state.seats)seat.count=0,seat.showSeat=seat.id;break;case 201001:{let seat=atSeat(number(body,3));state.phase===202&&state.active!==seat&&startAction(seat),state.active=seat,clearChoice(),state.playPrompt=seat===perspective?{seat,index:optionIndex(body),canPass:messages(body,12).length>0,canRecommend:!1,cannotBeat:!1}:null;break}case 201004:{let cards=readCards(body,2),count2=number(body,3,cards.length),seat=state.seats.find(item=>item.id===number(body,1));if(!seat)break;state.playPrompt=null,clearChoice();let action=append({type:count2?"play":"pass",seat:seat.id,cards,count:count2,hidden:!!number(body,4),combination:number(body,5),remaining:seat.count});seat.tableAction=action,count2&&(state.lastPlay=action,remaining.play(cards));break}case 201005:state.skillChoice&&number(body,5)===state.skillChoice.skill&&(confirmChoice(matchCardChoice(state.skillChoice,readCards(body,6).map(card=>card.id))),clearChoice()),applyMove(state,body,perspective,append,remaining);break;case 201006:{if(number(body,3)!==perspective)break;let listed=numbers(body,11),candidates=(listed.length?listed:messages(body,12).map(row=>number(row,1))).filter(id=>id>0).slice(0,16);candidates.length&&(state.selection={candidates,seconds:number(body,2),chosen:null},stage("selection"));break}case 201013:if(applyGeneral(state,body,append),state.selection&&!state.selection.chosen){let chosen=state.seats.find(seat=>seat.id===perspective)?.general;chosen&&(state.selection={...state.selection,chosen},stage("confirmed"))}break;case 201014:{let seat=atSeat(number(body,3));state.active=seat,state.bidding={seat,grab:number(body,13)>0,seconds:number(body,2),decision:null},stage("bid");break}case 201017:{let seat=atSeat(number(body,1));if(seat===null)break;let decision=number(body,2)>0,grabTimes=number(body,3),prompt=state.bidding?.seat===seat?state.bidding:null,grab=prompt?.grab??grabTimes>1;state.bidding={...prompt,seat,grab,decision},append({type:"bid",seat,bid:decision,grab,grabTimes}),stage("decision");break}case 201019:applyRoles(state,body);break;case 201020:{state.score=number(body,1,state.score);let multiplier=pokerMultiplier(number(body,2));multiplier&&(state.multiplier=multiplier);break}case 201021:{let phase=number(body,2),active2=atSeat(number(body,1));if((phase!==202||active2!==state.active)&&(state.playPrompt=null,clearChoice()),state.phase===101&&phase!==101&&(state.selection=null),state.phase===102&&phase!==102&&stage("deal"),state.phase===103&&phase!==103){state.bidding=null;let landlord=state.seats.find(seat=>seat.role===1);landlord&&(append({type:"landlord",seat:landlord.id}),stage("landlord")),openingCompletedAtZero=time===0}if(phase===201||phase===280){for(let seat of state.seats)seat.tableAction=null;state.lastPlay=null}else phase===202&&(state.phase!==202||state.active!==active2)&&startAction(active2);state.phase=phase,state.active=active2;break}case 201025:applyZoneUpdate(state,body,own);break;case 201023:state.skillChoice?.index===optionIndex(body)&&clearChoice();break;case 201027:{let choice2=state.skillChoice;if(!choice2?.canCancel||choice2.index!==optionIndex(body)||choice2.skill!==number(body,2))break;submittedCards=matchCardChoice(choice2,numbers(body,4));break}case 201028:{let request=messages(body,3)[0];number(body,1)&&state.skillChoice?.index===optionIndex(request)&&(submittedCards=void 0);break}case 201029:{let seat=state.seats.find(item=>item.id===number(body,1)),skill=number(body,2);if(!skill||!seat)break;body.has(7)&&(seat.skillUses={...seat.skillUses,[skill]:number(body,7)}),append({type:"skill",seat:seat.id,skill,general:seat.general,skin:seat.skin,effect:number(body,3),targets:numbers(body,5).filter(id=>atSeat(id)!==null)}),seat.id===perspective&&state.skillChoice?.skill===skill&&state.skillChoice.canCancel&&confirmChoice(submittedCards);break}case 201030:{let seat=atSeat(number(body,3));state.phase===202&&state.active!==seat&&startAction(seat),state.active=seat,state.playPrompt=null,clearChoice(),seat===perspective&&(state.skillChoice=recordedCardChoice(body));break}case 201031:state.skillChoice&&!state.skillChoice.canCancel&&state.skillChoice.index===optionIndex(body)&&(submittedCards=matchCardChoice(state.skillChoice,numbers(body,2)));break;case 201032:{let request=messages(body,3)[0],choice2=state.skillChoice;if(!choice2||choice2.canCancel||choice2.index!==optionIndex(request))break;number(body,1)?submittedCards=void 0:confirmChoice(submittedCards||matchCardChoice(choice2,numbers(request,2)));break}case 201033:state.rate=number(body,1,state.rate);break;case 201034:applySkillData(state,body,perspective);break;case 201035:applySnapshot(state,body,perspective,audit);break;case 201037:{if(number(body,2)!==1)break;let seat=state.seats.find(item=>item.id===number(body,1));if(!seat?.general)break;let additions=messages(body,21).filter(row=>number(row,1)===seat.general).map(row=>number(row,2)).filter(Boolean);additions.length&&(seat.skills=[...new Set([...seat.skills,...additions])]);break}case 201038:{let index=(row,field)=>{let raw=row.get(field)?.at(-1)??0n;return typeof raw=="bigint"&&raw<=2n?Number(raw):NaN};applySeatOrder(state.seats,messages(body,1).map(row=>({seat:index(row,2),showSeat:index(row,3)})));break}case 201071:{let prompt=state.playPrompt;if(!prompt?.canPass||event.mask!==1<<perspective||number(body,7)!==perspective||prompt.index===null||prompt.index!==optionIndex(body))break;let canRecommend=!!(number(body,3)&&messages(body,2).some(row=>messages(row,3).length));state.playPrompt={...prompt,canRecommend,cannotBeat:!canRecommend};break}case 108023:applyResult(state,body,append),state.ended&&(state.playPrompt=null,clearChoice());break}}return points.push({time,state:snapshot()}),{points,initial,log,audit,opening:openingCompletedAtZero?opening:[]}}function pointIndex(points,time){let first=0,limit=points.length;for(;first<limit;){let middle=Math.floor((first+limit)/2);points[middle].time<=time?first=middle+1:limit=middle}return first-1}var PREFIX="activityCards/poker_",SUITS=["","spade","heart","club","diamond"];function texture(Laya,name){let image=Laya.loader?.getRes?.(`${PREFIX}${name}.png`);return image?.bitmap&&!image.destroyed&&!image.bitmap.destroyed&&image.width>0&&image.height>0?image:null}function drawPokerBack(Laya,graphics,x,y,width,height){let back2=Laya.loader?.getRes?.("cards/cardBack_0.png")||Laya.loader?.getRes?.("cardsNew/cardBack_0.png");return!back2?.bitmap||back2.destroyed||typeof graphics.drawTexture!="function"?!1:(graphics.drawTexture(back2,x,y,width,height),!0)}function drawPokerArtwork(Laya,graphics,card,x,y,width,height){let background=texture(Laya,"card_bg");if(!background||typeof graphics.drawTexture!="function")return null;let suit=SUITS[card.suit];if(!suit){if(card.rank!==16&&card.rank!==17)return null;let joker=texture(Laya,card.rank===17?"joker_big":"joker_small");return graphics.drawTexture(background,x,y,width,height),joker?(drawPart(joker,.27,.28,.46),"face"):"background"}let color=card.red?"red":"black",rank=isWildCard(card)&&texture(Laya,`oringe_${card.face}`)||texture(Laya,`${color}_${card.face}`),small=texture(Laya,suit),large=texture(Laya,`${suit}_big`)||small;if(!rank||!small)return null;return graphics.drawTexture(background,x,y,width,height),drawPart(rank,.05,.025,.42),drawPart(small,.075,.21,.35),drawPart(large,.215,.39,.57),"face";function drawPart(image,left,top,scale){let partWidth=width*scale;graphics.drawTexture(image,x+width*left,y+height*top,partWidth,partWidth*image.height/image.width)}}var ROLE={1:"\u5730\u4E3B",3:"\u519C\u6C11"},PHASE={101:"\u9009\u5C06",102:"\u53D1\u724C",103:"\u62A2\u5730\u4E3B",201:"\u56DE\u5408\u5F00\u59CB",202:"\u51FA\u724C\u9636\u6BB5",260:"\u884C\u52A8\u7ED3\u675F",280:"\u56DE\u5408\u7ED3\u675F"},RESULT={0:"\u80DC\u5229",1:"\u5931\u8D25",255:"\u5E73\u5C40"};function seatRole(seat){return ROLE[seat?.role]||"\u8EAB\u4EFD\u5F85\u5B9A"}function seatStatus(seat){if(seat.result===null)return seat.count==null?"\u724C\u6570\u672A\u77E5":`\u4F59 ${seat.count} \u5F20`;let result=RESULT[seat.result]||"\u7ED3\u7B97";return seat.beans==null?result:`${result} \xB7 ${seat.beans>0?"+":""}${seat.beans} \u8C46`}function roundStatus(state){if(state.ended){let winner=state.seats.find(seat=>seat.result===0),role=ROLE[winner?.role];return role?`${role}\u83B7\u80DC`:"\u724C\u5C40\u7ED3\u675F"}return PHASE[state.phase]||"\u724C\u5C40\u51C6\u5907"}function label(Laya,parent,text,x,y,width,height,options){let node=new Laya.Text;return node.font=options.font||"Microsoft YaHei",node.fontSize=options.size,node.color=options.color,node.bold=!!options.bold,node.align=options.align||"left",node.valign="middle",node.overflow=Laya.Text.ELLIPSIS||"hidden",node.mouseEnabled=!1,node.size(width,height),node.pos(x,y),node.text=text,parent.addChild(node),node}function paintCard(Laya,layer,card,x,y,width,height,palette){let known=!!card?.id,wild=isWildCard(card),fill=known?"#fbf5e9":palette.raised,border=wild?palette.accent:known?"#ad9f84":palette.border;if(!known&&drawPokerBack(Laya,layer.graphics,x,y,width,height))return;let artwork=known&&drawPokerArtwork(Laya,layer.graphics,card,x,y,width,height);if(artwork?wild&&layer.graphics.drawRect(x,y,width,height,null,border,1):(layer.graphics.drawRect(x+1,y+3,width,height,"#00000055"),layer.graphics.drawRect(x,y,width,height,fill,border,1)),known&&(wild||card.virtual||card.suit!==card.baseSuit||card.rank!==card.baseRank)){let size=Math.max(12,Math.min(18,Math.floor(width*.38))),mx=x+4,my=y+Math.round(height*.66);layer.graphics.drawRect(mx,my,size,size,"#503319","#edbc70",1);let tag=label(Laya,layer,wild?"\u765E":card.virtual?"\u865A":"\u53D8",mx,my,size,size,{size:size-4,color:"#ffedc6",align:"center",bold:!0});tag.name=wild?"poker-wild-card":card.virtual?"poker-virtual-card":"poker-transformed-card"}if(artwork==="face")return;if(!known){label(Laya,layer,"?",x,y,width,height,{size:16,color:palette.muted,align:"center"});return}let ink=card.red?"#9b292a":"#26292d";if(card.rank===16||card.rank===17){let fontSize=Math.max(9,Math.round(width*.23));for(let i=0;i<card.face.length;i++)label(Laya,layer,card.face[i],x+6,y+3+i*fontSize,fontSize+2,fontSize+2,{size:fontSize,color:ink,bold:!0,align:"center"});return}card.symbol?(label(Laya,layer,card.face,x+5,y+2,width-9,Math.round(height*.38),{size:Math.max(12,Math.round(width*.35)),color:ink,bold:!0}),label(Laya,layer,card.symbol,x,y+Math.round(height*.27),width,Math.round(height*.65),{font:"Segoe UI Symbol",size:Math.max(14,Math.round(width*.59)),color:ink,align:"center"})):label(Laya,layer,card.face,x,y,width,height,{size:Math.max(10,Math.round(width*.33)),color:ink,align:"center",bold:!0})}function paintRankCounter(Laya,layer,counts,x,y,maxWidth,palette){if(!counts||maxWidth<160)return 0;let columns=maxWidth>=346?15:8,pitch=Math.min(24,Math.floor((maxWidth-16)/columns)),width=columns*pitch+16,height=23+Math.ceil(RANKS.length/columns)*30+4,g=layer.graphics;return g.drawRect(x,y,width,height,palette.surface,palette.border,1),g.drawLine(x+8,y+22,x+width-8,y+22,palette.borderSoft,1),label(Laya,layer,"\u4F59\u724C\u4E0A\u9650",x+8,y+2,60,20,{size:12,color:palette.accent,bold:!0}),label(Laya,layer,"\u5BF9\u624B\u4E0E\u724C\u5806",x+68,y+2,width-76,20,{size:11,color:palette.muted,align:"right"}),RANKS.forEach(([rank,name],index)=>{let left=x+8+index%columns*pitch,top=y+25+Math.floor(index/columns)*30,value=counts[rank];label(Laya,layer,pitch<22&&rank>15?name[0]:name,left,top,pitch,13,{size:11,color:palette.muted,align:"center"});let count2=label(Laya,layer,String(value),left,top+13,pitch,15,{size:13,color:value>0?palette.text:palette.muted,align:"center",bold:value>0});count2.name=`poker-remaining-rank-${rank}`}),width}var POKER_CARD_NODE="sgs-toolbox-poker-card";function pokerCardSprite(Laya,card,size,palette){let node=new Laya.Sprite;return node.name=POKER_CARD_NODE,node.pokerCardId=card?.id??0,node.pokerRank=card?.rank??0,node.pokerBaseRank=card?.baseRank??0,node.mouseEnabled=!1,node.size(size.width,size.height),paintCard(Laya,node,card,0,0,size.width,size.height,palette),node.UpdateCoordinates=function(progress2){this.pos(this.StartX+(this.EndX-this.StartX)*progress2,this.StartY+(this.EndY-this.StartY)*progress2)},node}function attachNativePile(Laya,scope,stack,layer,size){if(!stack)return{draw(played,_starts,palette,width){layer.destroyChildren();let count2=Math.min(played?.count??0,64),gap=count2>1?Math.min(size.width+5,(width-size.width)/(count2-1)):0;for(let index=0;index<count2;index++){let card=pokerCardSprite(Laya,played.cards[index],size,palette);card.pos(Math.round(index*gap),0),layer.addChild(card)}}};let motion={width:0,height:size.height,seatScale:1,stackUis:[],clearedActionUis:[],motionCardInStack:{count:0},countTween:null,tweenPos:0,clearEnterFrame:stack.clearEnterFrame,onEnterFrame:stack.onEnterFrame,onComplete:stack.onComplete};motion.countTweenUpdate=Laya.Handler.create(motion,motion.onEnterFrame,null,!1);function clear(){motion.countTween?.clear(),motion.countTween=null,motion.stackUis=[],layer.destroyed||layer.destroyChildren()}scope.add(()=>{clear(),motion.countTweenUpdate.recover()});function draw(played,starts,palette,width){if(clear(),!played?.count)return;motion.width=width;let count2=Math.min(played.count,64);motion.stackUis=Array.from({length:count2},(_,index)=>{let card=pokerCardSprite(Laya,played.cards[index],size,palette),start=starts?.[index];return start&&card.pos(start.x,start.y),card.AddTime=index,layer.addChild(card),card}),motion.startEnterFrame=starts?stack.startEnterFrame:()=>{motion.tweenPos=1,motion.onEnterFrame()},stack.layoutStackCardUis.call(motion)}return{draw}}var CHOOSE_WINDOW="SelectGeneralDdz2023Win",TEXT_TIP=2;function escapeNativeText(value){return String(value).replace(/[&<>"']/g,character=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[character])}function replayPopupManager(scene){return Object.values(scene.ged?._events||{}).flat().map(listener=>listener?.caller).find(caller=>typeof caller?.GetWindowData=="function"&&typeof caller?.GetWindowByName=="function")}function attachOpening(win,scope,scene,live){let click=win.Laya.Event.CLICK,manager=replayPopupManager(scene),nativeClass=name=>manager&&win.Laya.ClassUtils.getClass(name),command,rendered,panel,windowScope,since=0,pokerCards=new WeakSet,swaps=new WeakSet,skinButtons=new WeakMap,unavailableKey;function close(){try{panel&&!panel.destroyed&&panel.Close()}finally{windowScope?.dispose(),command=rendered=void 0,panel=void 0,windowScope=void 0}}function makeCardsReadOnly(){for(let card of panel?.generalUis||[])card.mouseEnabled=!1,card.CanSwap=!1,card.FreeSwap=!1,card.sureBtn&&(card.sureBtn.visible=!1,card.sureBtn.mouseEnabled=!1),card.confirmSelectionImg&&(card.confirmSelectionImg.visible=!1),card.seatContainer?.hpContainer&&(card.seatContainer.hpContainer.visible=!1)}function choose(card){!live||!command||command.pending||!card||!command.candidates.includes(card.CardID)||(command.chosen===card.CardID?command.canConfirm&&live.confirm():live.choose(card.CardID)&&live.preview(card.CardID,candidateSkills(card)))}function candidateSkills(card){let offered=command?.skills.get(card.CardID);return offered?.length?offered:card.Card?.cardInfo?.Skills??[]}function bindPokerCard(card){pokerCards.has(card)||(pokerCards.add(card),card.neeShowSp=!1,windowScope.patch(card,"showGeneralTipHandler",original=>function(...args){let general=this.theCard;if(!general)return;let skills=live.skillsFor(candidateSkills(this));this.theCard=Object.create(general,{Skills:{value:skills}});try{return Reflect.apply(original,this,args)}finally{this.theCard=general}}),card.Card&&(card.ToolTip=card.showGeneralTipHandler.bind(card)))}let manualKey275=null,invoking275=false;
function autoSwap275(slot,id,ids,key){
  if(!live||!command||command.key!==key||command.pending||command.chosen||
     ids.length!==3||ids[slot]!==id||command.candidates.length!==3||
     ids.some((n,i)=>command.candidates[i]!==n))return "stale"
  if(manualKey275===key)return "manual"
  if(!panel?.parent||panel.destroyed||!windowScope||windowScope.closed)return "loading"
  const card=panel.generalUis?.[slot],button=card?.changeGeneralBtn
  if(!card||card.CardID!==id||!card.visible||!button?.visible||!button.enabled||
     typeof button.pokerLiveSwap!=="function")return "loading"
  if(!canSwap(card)||card.SelectIndex!==slot||typeof card.confirmBuyHjCard!=="function"||
     typeof card.buyHjcard!=="function"||typeof card.changeGeneralEvent!=="function")return "unavailable"
  // The stock handler checks the inventory synchronously. Never enter purchase UI from AI.
  let empty=false,restorePrompt,restoreBuy
  const decline=()=>{empty=true}
  try{
    restorePrompt=windowScope.patch(card,"confirmBuyHjCard",()=>decline)
    restoreBuy=windowScope.patch(card,"buyHjcard",()=>decline)
    invoking275=true
    button.pokerLiveSwap()
    return empty?"empty":"requested"
  }catch(_){return "unavailable"}
  finally{invoking275=false;restoreBuy?.();restorePrompt?.()}
}
live?.registerSwap275?.(autoSwap275);

function canSwap(card){return live&&command&&!command.pending&&command.replaceable.has(card.CardID)&&live.canSwap(card.CardID)}function bindSwap(card){let button=card.changeGeneralBtn;if(!button||swaps.has(button))return;swaps.add(button);let stock=card.changeGeneralEvent,lastUse=-1/0;button.off(click,card,stock),button.name=`poker-live-swap-${card.SelectIndex}`;let invoke=event=>{event?.stopPropagation?.();let now=win.performance.now();!canSwap(card)||now-lastUse<1e3||(lastUse=now,invoking275||(manualKey275=command.key),live.withContext(()=>{card.FreeSwap=!1,stock.call(card,event)}))};return button.on(click,windowScope,invoke),windowScope.add(()=>button.off(click,windowScope,invoke)),windowScope.patch(card,"buyHjcard",original=>function(...args){canSwap(card)&&typeof original=="function"&&live.withContext(()=>original.apply(this,args))}),invoke}function bindSkin(card){let hasSkin=live.hasSkin(card.CardID);hasSkin!=null&&(card.HasGeneralSkin=hasSkin);let button=card.hasGeneralSkinSign;if(!button?.visible||(button.name=`poker-live-draft-skin-${card.CardID}`,button.mouseEnabled=!0,button.ToolTip="\u6362\u80A4",skinButtons.has(button)))return;let invoke=event=>{event?.stopPropagation?.(),button.visible&&!command?.pending&&command?.candidates.includes(card.CardID)&&live.openSkin(card.CardID)};skinButtons.set(button,invoke),button.on(click,windowScope,invoke),windowScope.add(()=>button.off(click,windowScope,invoke))}function refreshCandidates(candidates){if(!panel?.generalUis?.length||candidates.length!==command.candidates.length)return!1;let changes=[];for(let[index,id]of candidates.entries()){let card=panel.generalUis[index];if(!card?.Card)return!1;if(card.CardID===id)continue;let replacement=card.Card.constructor.GetInstance?.(id);if(replacement?.CardId!==id)return!1;changes.push([card,replacement])}panel.generalIdlist=candidates;for(let[card,replacement]of changes)card.Card=replacement,card.ServerCanUse=card.CanSelect=!0,card.filters=null;return!0}function openSelection(candidates,seconds){let Message=nativeClass("MsgGameDealCharacter");if(typeof Message?.prototype?.pbToOldProtocol!="function"||typeof manager.GetWindow!="function"||manager.GetWindowData(CHOOSE_WINDOW)?.parent)return;if(panel=manager.GetWindow(CHOOSE_WINDOW,!1),typeof panel?.ShowGenerals!="function"){panel=void 0;return}windowScope=new ResourceScope;let clearCountdown;for(let name of["onCheckSkin","onCountdownEnd","ShowSelectGeneralEffect","refreshGeneralUIs","showGeneralRecommed","onRefreshShareGeneral","RespChangeGeneral"])windowScope.patch(panel,name,()=>()=>{});windowScope.patch(panel,"onClickGeneralCard",()=>event=>{if(!live)return;let cards=panel?.generalUis||[];if(cards.includes(event)){choose(event);return}for(let target=event?.target;target&&target!==panel;target=target.parent){if(skinButtons.has(target))return;if(cards.includes(target)){choose(target);return}}}),windowScope.patch(panel,"getMaxRateSpGeneral",()=>()=>0),live&&typeof panel.layout=="function"&&windowScope.patch(panel,"layout",original=>function(...args){return live.withContext(()=>Reflect.apply(original,this,args))}),live&&typeof panel.layoutDdz2023BeforAdapter=="function"&&windowScope.patch(panel,"layoutBeforAdapter",()=>function(){this.layoutDdz2023BeforAdapter()}),live&&windowScope.patch(panel,"mouseGeneralCardAction",()=>()=>{}),windowScope.patch(panel,"ShowGenerals",original=>function(...args){if(live){let manager2=this.manager;try{this.manager={SPReplaceData:null},live.withContext(()=>Reflect.apply(original,this,args));let timer=this.countdownTimer;timer&&(timer.Stop(),clearCountdown?.(),clearCountdown=live.startCountdown(timer,command.countdown,windowScope),timer.visible=!!clearCountdown),drawPanel()}catch(error){win.console?.warn("\u4E09\u56FD\u6597\u5730\u4E3B\u539F\u751F\u9009\u5C06\u7A97\u53E3",error),unavailableKey=command?.key,close(),live.repaint()}finally{this.destroyed||(this.manager=manager2)}}else Reflect.apply(original,this,args),makeCardsReadOnly(),this.countdownTimer?.Stop?.(),this.countdownTimer&&(this.countdownTimer.visible=!1)}),windowScope.patch(panel,"aniEnd",original=>function(...args){Reflect.apply(original,this,args),live?(rendered=void 0,drawPanel()):makeCardsReadOnly()});let data=new Message;data.pbToOldProtocol({type:Message.TYPE_SEL,timeOut:Math.max(8,(seconds||0)+(live?5:0)),dealCharacter:candidates.map(id=>({uCharacterId:id,mark:1<<Message.ALLOW_MARK|(!live||!command.replaceable.has(id)?1<<Message.FIX_MARK:0)}))});let show2=()=>window423(scene.ged,CHOOSE_WINDOW,[data.Datas,data.Timeout,data]);live?live.withContext(show2):show2()}function drawPanel(){if(!(!command||command===rendered||!panel?.parent||!panel.txtOptMsg||!panel.generalUis?.length)){live||(panel.mouseEnabled=!1,panel.mouseThrough=!0),panel.windowTitleTxt&&(panel.windowTitleTxt.zOrder=1),panel.selectGeneralID=command.chosen||0;for(let card of panel.generalUis){let selected=card.CardID===panel.selectGeneralID;if(card.SelectStatus?.(selected),!live)continue;bindPokerCard(card),bindSkin(card),card.name=`poker-live-general-${card.CardID}`,card.CanSwap=command.replaceable.has(card.CardID),card.FreeSwap=!1;let swap=card.changeGeneralBtn;if(swap){let invoke=bindSwap(card);invoke&&(swap.pokerLiveSwap=invoke),swap.enabled=canSwap(card)}card.seatContainer?.hpContainer&&(card.seatContainer.hpContainer.visible=!1),card.sureBtn&&(card.sureBtn.visible=!1,card.sureBtn.mouseEnabled=!1),card.confirmSelectionImg&&(card.confirmSelectionImg.visible=selected&&command.canConfirm&&!command.pending)}live||makeCardsReadOnly(),panel.OperateMessage=command.chosen?escapeNativeText(command.text):"",rendered=command}}function show(next){if(!next)return command&&close(),!1;if(!nativeClass(CHOOSE_WINDOW))return close(),!1;if(live&&unavailableKey!=null&&unavailableKey===next.key)return!1;let recreate=live&&command&&command.key===next.key&&(command.candidates.length!==next.candidates.length||command.candidates.some((id,index)=>id!==next.candidates[index]))&&!live.withContext(()=>refreshCandidates(next.candidates));return(panel?.destroyed||!panel||recreate||(command?.key??command?.candidates)!==(next.key??next.candidates))&&(close(),command=next,since=win.performance.now(),openSelection(next.candidates,next.seconds)),live&&unavailableKey!=null&&unavailableKey===next.key?!1:(command=next,drawPanel(),!!panel)}return scope.add(close),{show,countdownTimer:()=>panel?.countdownTimer??null,buttons(){return!live||command?.pending||!panel?.parent||panel.destroyed?[]:panel.generalUis.flatMap(card=>{if(!card.visible||!card.mouseEnabled||!command.candidates.includes(card.CardID))return[];let name=card.Card?.CardName||String(card.CardID),title=card.CardID===command.chosen?`\u786E\u5B9A\u9009\u62E9${name}`:name,targets=[{node:card,key:card.name,title,invoke:()=>choose(card)}],swap=card.changeGeneralBtn;swap?.visible&&swap.enabled&&swap.pokerLiveSwap&&targets.push({node:swap,key:swap.name,title:`\u66F4\u6362${card.Card?.CardName||"\u6B66\u5C06"}`,invoke:swap.pokerLiveSwap});let skin=card.hasGeneralSkinSign;return skin?.visible&&skinButtons.has(skin)&&targets.push({node:skin,key:skin.name,title:`${name}\u6362\u80A4`,invoke:skinButtons.get(skin)}),targets})},ready(){return drawPanel(),!panel||!!rendered||win.performance.now()-since>=2500}}}function attachSkillTips(Laya,scope,scene,names){let manager=scene.messageTipManager,owned=new WeakSet;function clear(){let queue=manager?.actionMessageList;for(let i=(queue?.length??0)-1;i>=0;i--)owned.has(queue[i].messageData)&&queue.splice(i,1)[0].OnDestroy();for(let entry of[...manager?.actionMessageUis||[]])owned.has(entry.messageData)&&(Laya.timer.clear(entry,entry.remove),manager.removeGameActionMessage(entry))}scope.add(clear);function show(action,state,slots,nativeSeats){if(!manager?.AddGameActionMessage)return;let player=id=>{let seat=state.seats.find(item=>item.id===id),general=nativeSeats[slots.indexOf(id)]?.Seat?.General?.CardName||(seat?.general?names.general(seat.general):names.seat(id));return escapeNativeText(general+(id===slots[0]?"\uFF08\u60A8\uFF09":""))},targets=action.targets.length?`\u5BF9${action.targets.map(player).join("\u3001")}`:"",data={str:`${player(action.seat)}${targets}\u53D1\u52A8\u4E86\u6280\u80FD <span style="color:#fff000">\u201C${escapeNativeText(names.skill(action.skill))}\u201D</span>`};owned.add(data),manager.AddGameActionMessage(TEXT_TIP,data,2e3)}return{clear,show}}var WINDOW="SelectCardWindow",BUTTON_GAP_FROM_HAND=5,PLAY_AREA_GAP_FROM_HAND=134,ACTIVE_CONFIRM_BAR_BOTTOM_OFFSET=230,NATIVE_SEAT_TEXT=4;function bidLabels(grab){return grab?["\u62A2\u5730\u4E3B","\u4E0D\u62A2"]:["\u53EB\u5730\u4E3B","\u4E0D\u53EB"]}var nativeActionBarY=self=>self.height-ACTIVE_CONFIRM_BAR_BOTTOM_OFFSET;function bidResult(bid){return bidLabels(bid.grab)[bid.decision?0:1]}function tableDecision(state,perspective,opening){if(state.ended)return null;if(opening==="landlord"&&state.seats.some(seat=>seat.id===perspective&&seat.role===1))return{message:"\u6210\u4E3A\u5730\u4E3B"};if(state.phase===103&&state.bidding?.seat===perspective){if(state.bidding.decision!==null)return{message:bidResult(state.bidding)};let[positive2,negative]=bidLabels(state.bidding.grab);return{message:"",bidding:!0,options:[[positive2,!0,!0],[negative,!0,!0],["\u63A8\u8350",!1,!1]]}}let prompt=state.playPrompt;return state.phase!==202||!prompt||state.active!==prompt.seat?null:{message:"\u8F6E\u5230\u4F60\u51FA\u724C\u4E86",options:[["\u51FA\u724C",!1,!prompt.cannotBeat],["\u4E0D\u51FA",prompt.canPass,prompt.canPass],["\u63A8\u8350",prompt.canRecommend,prompt.canRecommend]]}}function attachReplayPlayButtons(Laya,scope,scene){let self=scene.SelfSeatUi,bar=self.getButtonBar?.(),controls=[bar?.ButtonOk,bar?.ButtonCancel,bar?.btnReset],hand=self.cardContainer,previous,handTop=container=>container.globalToLocal(hand.localToGlobal(new Laya.Point(0,hand.NORMAL_Y))).y,floor=()=>handTop(scene)-PLAY_AREA_GAP_FROM_HAND;function reset(){!previous||bar.destroyed||(bar.Reset(),bar.visible=previous.visible,bar.y=previous.y,previous.message&&bar.txtOptMsg?.pos(...previous.message),controls.forEach((button,index)=>{Object.assign(button,previous.controls[index])}),previous=void 0)}scope.add(reset);function draw(state,perspective,opening){let decision=tableDecision(state,perspective,opening);if(!decision||!bar?.parent||!controls.every(Boolean))return reset(),!1;if(!previous){let message2=bar.txtOptMsg;previous={y:bar.y,visible:bar.visible,message:message2&&[message2.x,message2.y],controls:controls.map(({label:label2,enabled,visible:visible2,mouseEnabled})=>({label:label2,enabled,visible:visible2,mouseEnabled}))},bar.Reset()}bar.visible=!0,bar.OperateMessage=decision.message,decision.options?.forEach(([label2,enabled],index)=>{let button=controls[index];button.label=label2,button.enabled=enabled,button.visible=!0,button.mouseEnabled=!1}),bar.layout();let bottom=Math.max(...controls.map(button=>button.y+button.height));bar.y=decision.bidding?nativeActionBarY(self):handTop(bar.parent)-BUTTON_GAP_FROM_HAND-bottom;let left=controls.reduce((first,button)=>button.x<first.x?button:first),message=bar.txtOptMsg;if(message&&Number.isFinite(message.contextWidth)){let x=decision.options?left.x-message.contextWidth-12:(bar.width-message.contextWidth)/2;message.pos(Math.max(0,x),left.y+Math.max(0,(left.height-message.contextHeight)/2))}return controls.forEach((button,index)=>{button.visible=decision.options?.[index][2]??!1}),!0}return{draw,floor}}function attachReplayBidTips(scope,seats){let active2;function clear(){if(!active2)return;let{manager,previous}=active2;if(manager.destroyed){active2=void 0;return}manager.optTipsTxt&&(manager.optTipsTxt.innerHTML=previous.message,manager.optTipsTxt.visible=previous.textVisible),manager.optTipsTex&&(manager.optTipsTex.visible=previous.backgroundVisible),manager.roundTexture&&(manager.roundTexture.visible=previous.roundVisible),manager.originText=previous.origin,active2=void 0}return scope.add(clear),(state,slots,opening)=>{let bid=state.phase===103&&state.bidding,landlord=opening==="landlord"&&state.seats.find(seat2=>seat2.role===1),seat=landlord?landlord.id:bid?.seat,index=slots.indexOf(seat);if(index<=0){clear();return}let text=landlord?"\u6210\u4E3A\u5730\u4E3B":bid.decision===null?"\u6B63\u5728\u53EB\u5730\u4E3B":bidResult(bid),seatUi=seats[index],manager=seatUi?.otherTopManager;if(!manager||typeof seatUi.UpdateOptTips!="function"){clear();return}active2?.manager!==manager&&(clear(),active2={manager,previous:{message:manager.optTipsTxt?.innerHTML||"",textVisible:!!manager.optTipsTxt?.visible,backgroundVisible:!!manager.optTipsTex?.visible,roundVisible:!!manager.roundTexture?.visible,origin:manager.originText}}),(active2.text!==text||!manager.optTipsTxt?.visible)&&(seatUi.UpdateOptTips(NATIVE_SEAT_TEXT,0,text),active2.text=text)}}function attachNativeCardChoice(win,scope,scene,names,live){let{Laya}=win,manager=replayPopupManager(scene),available=typeof manager?.GetWindow=="function"&&Laya.ClassUtils.getClass(WINDOW),current,popup,popupScope,dismissed,nodesById=new Map;function placeAboveHand(panel){if(!live?.handTop||!panel.parent||!panel.height)return;let parent=panel.parent,bottom=parent.globalToLocal(panel.localToGlobal(new Laya.Point(0,panel.height))).y,floor=live.handTop(parent)-8;bottom>floor&&(panel.y-=bottom-floor)}function close(remember=!1){let panel=popup,wasOpen=!!(panel?.parent&&!panel.destroyed);remember&&wasOpen&&(dismissed=current.index),current=popup=void 0,nodesById.clear();let resources=popupScope;return popupScope=void 0,panel?.destroyed||panel?.Close(),resources?.dispose(),wasOpen}function open(choice2,palette){if(!available||manager.GetWindowData(WINDOW)?.parent)return;let panel=manager.GetWindow(WINDOW,!1);if(typeof panel?.createCardUis!="function"||typeof panel.CreatconfirmBtn!="function")return;popupScope=new ResourceScope,popup=panel;let useTimer=panel.useTimer;panel.useTimer=!1,popupScope.add(()=>{panel.destroyed||(panel.useTimer=useTimer)});let candidates=choice2.cards,exchange=choice2.skill===47&&choice2.requiredGroups?.includes("\u6743"),topRow=exchange?candidates.filter(card=>card.choiceGroup==="\u6743"):candidates,bottomRow=exchange?candidates.filter(card=>card.choiceGroup==="\u624B\u724C"):null,selected=new Set(choice2.selected.map(card=>card.id)),description=choice2.copyCard?"\u8BF7\u9009\u62E9\u4E00\u5F20\u724C\u590D\u5236":choice2.min===choice2.max?`\u8BF7\u9009\u62E9 ${choice2.min} \u5F20\u724C`:`\u8BF7\u9009\u62E9 ${choice2.min} \u81F3 ${choice2.max} \u5F20\u724C`,title=escapeNativeText(exchange?choice2.title:`${names.skill(choice2.skill)} \xB7 ${description}`);if(exchange&&typeof panel.UpdateTxtView=="function"){let renamed=new Set;popupScope.patch(panel,"UpdateTxtView",original=>function(...args){let result=Reflect.apply(original,this,args);for(let[label2,text]of[[panel.handCardTxt,"\u6743\u8BA1\u724C"],[panel.equipCardTxt,"\u624B\u724C"]])if(!(typeof label2?.SetTitle!="function"||!label2.titleText)){if(!renamed.has(label2)){let previous=label2.titleText.text;renamed.add(label2),popupScope.add(()=>{!label2.destroyed&&label2.titleText?.text===text&&label2.SetTitle(previous)})}label2.SetTitle(text)}return result})}if(popupScope.patch(panel,"getSkillDesc",()=>()=>""),popupScope.patch(panel,"autoSelect",()=>()=>{}),popupScope.patch(panel,"updateCardTag",()=>()=>{}),popupScope.patch(panel,"onTouchCard",()=>()=>{}),popupScope.patch(panel,"confirmClick",()=>()=>{current?.canConfirm&&live?.confirm()}),popupScope.patch(panel,"cancelClick",()=>()=>{current?.canCancel&&live?.cancel()}),live)for(let name of["layout","onAnimateInComplete"])typeof panel[name]=="function"&&popupScope.patch(panel,name,original=>function(...args){let result=Reflect.apply(original,this,args);return placeAboveHand(this),result});popupScope.patch(panel,"createCardUis",original=>function(cards,nodes,...options){if(cards!==topRow&&cards!==bottomRow)return Reflect.apply(original,this,[cards,nodes,...options]);for(let card of cards){let node=pokerCardSprite(Laya,card,{width:93,height:130},palette);node.Selected=selected.has(card.id),(card.disabled||choice2.skill===3&&card.baseRank>=16)&&(node.alpha=.55),live&&(node.name=`poker-live-choice-card-${card.id}`,card.disabled||node.on(Laya.Event.CLICK,popupScope,()=>{current?.pending||live.toggle(card.id)}),nodesById.set(card.id,node)),node.Run=(x,y)=>node.pos(x,y-(node.Selected?8:0)),panel.addChild(node),nodes.push(node)}}),popupScope.patch(panel,"clearCardUis",original=>function(cards){if(cards?.length&&cards.every(card=>card.pokerCardId!==void 0))for(let card of cards.splice(0))card.destroy(!0);else Reflect.apply(original,this,[cards])}),popupScope.patch(panel,"enterWindow",original=>function(data){Reflect.apply(original,this,[data]),panel.Title=title;for(let node of[panel.confirm_btn,panel.cancel_btn])node&&(node.mouseEnabled=!!live);if(choice2.copyCard){let confirm=panel.confirm_btn,originalLabel=confirm.label;confirm.label="\u590D\u5236",popupScope.add(()=>{!confirm.destroyed&&confirm.label==="\u590D\u5236"&&(confirm.label=originalLabel)})}panel.confirm_btn.enabled=selected.size>=choice2.min,panel.countdownTimer&&(panel.countdownTimer.visible=!1),live&&updateLive()}),window423(scene.ged,WINDOW,{TargetSeat:scene.SelfSeatUi.Seat,CardType:0,customCards:topRow,...bottomRow&&{customEquipCards:bottomRow},Skill:{ID:choice2.skill,SelectCardWindowServer:!0,SelectCardCountWhenResponse:Math.max(2,choice2.max),SelectCardWindowNeedCancel:choice2.offersCancel??choice2.canCancel}})}function updateLive(){if(!popup?.parent||!popup.confirm_btn)return;placeAboveHand(popup);let selected=current.selected instanceof Set?current.selected:new Set;for(let{id,disabled}of current.cards){let node=nodesById.get(id);if(!node)continue;let active2=selected.has(id);node.Selected!==active2&&(node.y+=active2?-8:8,node.Selected=active2),node.mouseEnabled=!current.pending&&!disabled}popup.confirm_btn.name="poker-live-card-choice-confirm",popup.confirm_btn.enabled=current.canConfirm,popup.cancel_btn&&(popup.cancel_btn.name="poker-live-card-choice-cancel",popup.cancel_btn.enabled=current.canCancel)}function draw(state,palette){let choice2=state.ended?null:state.skillChoice;return choice2?live&&current?.index===choice2.index&&popup&&!popup.destroyed?(current=choice2,updateLive(),!0):(choice2.index===dismissed||choice2===current&&popup&&!popup.destroyed||(close(),current=choice2,open(live?{...choice2,selected:choice2.cards.filter(card=>choice2.selected.has(card.id))}:choice2,palette),live&&updateLive()),!!popup):(dismissed=void 0,close(),!1)}return scope.add(close),{draw,close:()=>close(!0),buttons(){if(!live||!popup?.parent||!current||current.pending)return[];let targets=current.cards.flatMap(card=>{let node=nodesById.get(card.id);return node&&!card.disabled?[{node,key:node.name,title:card.hidden?"\u6697\u724C":`${card.symbol||""}${card.face}`,invoke:()=>live.toggle(card.id)}]:[]});return popup.confirm_btn?.enabled&&targets.push({node:popup.confirm_btn,key:popup.confirm_btn.name,title:current.copyCard?"\u590D\u5236":"\u786E\u5B9A",invoke:live.confirm}),popup.cancel_btn?.enabled&&targets.push({node:popup.cancel_btn,key:popup.cancel_btn.name,title:"\u53D6\u6D88",invoke:live.cancel}),targets}}}function displayCard(card){return cardFace(card.id,card.dynamicSuit||card.suit,card.dynamicNumber||card.number||card.rank,card.wild,card.wildSkill,card.virtual)}var isCard=card=>Number.isSafeInteger(card?.id)&&card.id>0,handZone=position=>position?.zone===POKER_ZONE.HAND,WILD_OPTIONS=RANKS.filter(([rank])=>rank<=15).map(([id,label2])=>({id,label:label2})),PLAY_PHASE=202,BID_PHASE=103,HISTORY_LIMIT=512,LUAN_CHAO=49,{DECK:DECK2,HAND:HAND2,BOTTOM:BOTTOM2,OUTSIDE:OUTSIDE2,PLAYED:PLAYED2,DISCARD:DISCARD2}=POKER_ZONE,GENERAL_SELECTION_PHASE_LABEL="\u9009\u5C06\u9636\u6BB5",OPENING_LABELS={101:GENERAL_SELECTION_PHASE_LABEL,102:"\u53D1\u724C\u9636\u6BB5",103:"\u53EB\u5730\u4E3B\u9636\u6BB5"};function createPokerTableState({selfSeat,seats},names={}){let players=new Map(seats.map(({id,name})=>[id,{id,name,showSeat:id,count:null,visibleHand:[],skillIds:[],skillUses:{},skillStates:[],skillPiles:[]}])),hand=new Map,played=new Map,selected=new Set,choiceCards=new Set,choiceOptions=new Set,wildRanks=new Map,skills=new Map,openingSkins=new Map,confirmedSkins=new Map,turn,pending,notice,landlord,activeSeat=null,completeHand=!1,ended=!1,unavailable=!1,settled=!1,leaving=!1,leaveError=!1,decision,reveal=null,phase=null,bidding=null,history=[],trustee=!1,trusteePending=!1,surrenderNotice,remaining=trackRemainingCards(),bottom=[],score=null,baseRate=null,multiplier=null,leadingSeat=null,hintPending=!1,selectionContext=0,available=()=>!ended&&!leaving&&!unavailable&&!pending&&!trustee&&!trusteePending&&!surrenderNotice,ours=()=>available()&&!decision&&turn?.seat===selfSeat&&turn.actionable===!0,canPass=()=>ours()&&turn.canPass===!0,canPlay=()=>ours()&&completeHand&&selected.size>0&&[...selected].every(id=>hand.has(id)),generalName=id=>names.general?.(id)||`\u6B66\u5C06 ${id}`,skillName=id=>names.skill?.(id)||`\u6280\u80FD ${id}`;let seq126=0;function append(action){action.seq126=++seq126;history.length>=HISTORY_LIMIT&&(history=history.slice(-HISTORY_LIMIT/2)),history.push(action)}function clearPlayed(){played.clear(),leadingSeat=null}function recordBottom(cards){let disclosed=new Map(bottom.map(card=>[card.id,card]));for(let card of cards){if(disclosed.size===3)break;isCard(card)&&!card.virtual&&!disclosed.has(card.id)&&disclosed.set(card.id,displayCard(card))}disclosed.size>bottom.length&&(bottom=[...disclosed.values()])}function resetTurn(){selectionContext++,turn=null,hintPending=!1,(pending?.kind==="play"||pending?.kind==="pass"||pending?.kind==="skill")&&(pending=null),selected.clear(),wildRanks.clear(),decision?.kind==="wild"&&setDecision(null)}function setDecision(value){value&&value.kind===decision?.kind&&value.optionKey!=null&&value.optionKey===decision.optionKey||(decision&&pending?.kind===decision.kind&&(pending=null),decision=value,selectionContext++,choiceCards.clear(),choiceOptions.clear())}function readyPlay(){let cards=[...selected].map(id=>hand.get(id));if(!cards.length||!completeHand||cards.some(card=>!card)||!turn?.actionable)return null;let wild=cards.filter(isWildCard),unresolved=wild.length<cards.length&&wild.find(card=>!wildRanks.has(card.id));return unresolved?(setDecision({kind:"wild",title:`\u9009\u62E9${unresolved.symbol}${unresolved.face}\u7684\u70B9\u6570`,options:WILD_OPTIONS,cardId:unresolved.id,canCancel:!0}),null):(setDecision(null),pending={kind:"play",optionKey:turn.optionKey,ids:[...selected],wildRanks:new Map(wildRanks)},pending)}function skillDecision(data){let targetChoices=Array.isArray(data.targets)&&data.targets.length>0,options=targetChoices?data.targets.map(value=>{let id=value?.id??value?.seat??value;return{id,label:players.get(id)?.name}}).filter(row=>row.label):(data.choices||[]).map(value=>{let id=value?.id??value;return{id,label:value?.label||`\u9009\u9879 ${id}`,...value?.enabled===!1&&{enabled:!1}}}),cards=(data.cards||[]).filter(isCard).map(card=>({...card.hidden?{id:card.id,hidden:!0}:displayCard(card),...card.choiceGroup&&{choiceGroup:card.choiceGroup},...card.disabled&&{disabled:!0}})),min=Number.isSafeInteger(data.min)?data.min:1,max=Number.isSafeInteger(data.max)?data.max:Math.max(min,1),targetMin=data.targetMin??(cards.length?0:min),targetMax=data.targetMax??(cards.length?Math.max(1,targetMin):max),name=data.title||data.name||skillName(data.skill),cardPrompt=min===max?`\u8BF7\u9009\u62E9 ${min} \u5F20\u624B\u724C`:`\u8BF7\u9009\u62E9 ${min} \u81F3 ${max} \u5F20\u624B\u724C`,prompt=data.prompt||(data.fromHand?`${cardPrompt}${targetChoices?"\u548C\u76EE\u6807":""}`:targetChoices&&(cards.length?"\u8BF7\u9009\u62E9\u724C\u548C\u76EE\u6807":"\u8BF7\u9009\u62E9\u76EE\u6807")),title=data.askToTrigger?`\u662F\u5426\u53D1\u52A8\u3010${name}\u3011\uFF1F`:prompt?`${name} \xB7 ${prompt}`:name;return{...data,title,kind:"skill-choice",mode:data.kind,options,targetChoices,cards,min,max,targetMin,targetMax}}function canConfirmChoice(){return available()?decision?.kind==="general"?choiceOptions.size===1:decision?.kind!=="skill-choice"||decision.mode==="unsupported"||decision.giveFromHand||decision.options.length&&!decision.targetChoices?!1:(!decision.requiredGroups||decision.requiredGroups.every(group=>decision.cards.some(card=>card.choiceGroup===group&&choiceCards.has(card.id))))&&(!decision.cards.length||choiceCards.size>=decision.min&&choiceCards.size<=decision.max)&&(!decision.targetChoices||choiceOptions.size>=decision.targetMin&&choiceOptions.size<=decision.targetMax):!1}let skillSelection=value=>({...value,index:decision.index,optionKey:decision.optionKey});function revealHand({seat,cards,full,skill,source,remembered=!1}){let player=players.get(seat);if(!player)return;let previous=new Map(player.visibleHand.map(card=>[card.id,card])),origin=source||skill,updates=new Map(cards.filter(card=>isCard(card)&&!card.virtual&&!card.hidden).map(card=>{let known=previous.get(card.id),knownOnlyFromObservation=remembered&&(!known||known.remembered),stronglyRevealed=known?.source===LUAN_CHAO,face=stronglyRevealed&&origin&&origin!==LUAN_CHAO?known:card;return[card.id,{...displayCard(face),position:card.position??known?.position,source:stronglyRevealed?LUAN_CHAO:origin||known?.source||"\u516C\u5F00",...knownOnlyFromObservation&&{remembered:!0}}]})),added=[...updates.values()].filter(card=>!previous.has(card.id));for(let[id,card]of previous)!updates.has(id)&&(!full||updates.size||card.remembered)&&updates.set(id,card);player.visibleHand=[...updates.values()].sort((a,b)=>(a.position??54)-(b.position??54)),skill===LUAN_CHAO&&added.length&&append({type:"visible-hand",seat,cards:added})}function removeVisibleHand(player,ids2,uncertain=!1){if(!player?.visibleHand.length)return;let cards=player.visibleHand.filter(card=>!ids2.has(card.id)&&!(uncertain&&card.remembered));cards.length!==player.visibleHand.length&&(player.visibleHand=cards)}function move({from,to,cards=[],count:count2,realCount=count2,removedPlayedIds,removedVisibleIds,confirmedDepartures,toVisible,visibleSkill,skill=0}){let amount=Number.isSafeInteger(count2)&&count2>0?count2:cards.length;if(!amount)return;let source=players.get(from?.seat),target=players.get(to?.seat),zone=from?.zone,destination=to?.zone,changed=cards.filter(card=>isCard(card)&&!card.virtual);if(zone===HAND2&&(source!==target||destination!==HAND2)){let removed=new Set([...removedVisibleIds||[],...changed.map(card=>card.id)]),uncertain=!confirmedDepartures&&removed.size<(Number.isSafeInteger(realCount)?realCount:amount);removeVisibleHand(source,removed,uncertain)}else zone===HAND2&&removedVisibleIds&&removeVisibleHand(source,new Set(removedVisibleIds));if(zone===BOTTOM2&&landlord!=null&&recordBottom(cards),destination===HAND2&&target){if(zone===BOTTOM2&&target.id===landlord){let awarded=amount===3&&bottom.length===3?bottom:changed;awarded.length&&revealHand({seat:target.id,cards:awarded,source:"\u5E95\u724C",remembered:!0})}else if(zone===OUTSIDE2&&target.id!==selfSeat)for(let pile of groupSkillCards(changed,changed.length,skill)){let origin=publicSkillPileName(pile.skill);origin&&revealHand({seat:target.id,cards:pile.cards.filter(isFaceUpSkillCard),source:origin,remembered:!0})}else target.id!==selfSeat&&(zone===HAND2&&source?.id===selfSeat||zone===DISCARD2)&&changed.length&&revealHand({seat:target.id,cards:changed,source:skill||(zone===DISCARD2?"\u5F03\u724C":"\u8F6C\u79FB"),remembered:!0});toVisible&&revealHand({seat:target.id,cards:toVisible,skill:visibleSkill??(skill===LUAN_CHAO?skill:0),remembered:visibleSkill!=null})}let tracked=new Map(changed.map(card=>[card.id,card]));for(let card of played.get(from?.seat)?.cards||[])!card.virtual&&removedPlayedIds?.includes(card.id)&&!tracked.has(card.id)&&tracked.set(card.id,card);if(remaining.move(zone,destination===OUTSIDE2?0:destination,[...tracked.values()],realCount??amount),zone===OUTSIDE2&&source&&(source.skillPiles=recoverSkillCards(source.skillPiles,cards,amount,skill)),destination===OUTSIDE2&&target&&(target.skillPiles=stashSkillCards(target.skillPiles,groupSkillCards(cards,amount,skill)),append({type:"stash",origin:zone===HAND2?"hand":zone===PLAYED2?"played":!zone||zone===DECK2?"deck":null,from:source?.id,seat:target.id,cards,count:amount,skill})),destination===HAND2&&target){let origin=!zone&&skill&&cards.length===amount&&cards.every(card=>card.id&&!originalRank(card.id))?"skill":!zone||zone===DECK2?"deck":zone===BOTTOM2?"bottom":zone===HAND2&&source&&source!==target?"hand":zone===DISCARD2?"discard":zone===PLAYED2?"played":zone===OUTSIDE2?"outside":null;origin&&append({type:"gain",origin,from:source?.id,seat:target.id,cards,count:amount,skill})}if(destination===DISCARD2&&source&&((zone===HAND2||zone===OUTSIDE2)&&append({type:"discard",seat:source.id,cards,count:amount}),zone===PLAYED2&&played.has(source.id)&&append({type:"clear-play",origin:"played",seat:source.id,cards,count:amount})),from?.zone===POKER_ZONE.PLAYED){let action=played.get(from.seat);if(action&&!action.pass){let left=Math.max(0,action.count-amount);if(!left)played.delete(from.seat),leadingSeat===from.seat&&(leadingSeat=null);else{let removed=new Set(removedPlayedIds??cards.filter(isCard).map(card=>card.id)),kept=action.cards.filter(card=>!removed.has(card.id));played.set(from.seat,{...action,count:left,cards:kept.length<=left?kept:[]})}}}let changeHand=(position,direction,units)=>{if(!handZone(position))return;let seat=players.get(position.seat);if(seat?.count!=null&&(seat.count=Math.max(0,seat.count+units*direction)),seat?.count===0&&(from?.seat!==to?.seat||to?.zone!==HAND2)&&(seat.visibleHand=[]),position.seat===selfSeat){(changed.length!==units||new Set(changed.map(card=>card.id)).size!==units)&&(completeHand=!1);for(let card of changed)direction>0?hand.set(card.id,displayCard(card)):hand.delete(card.id)||(completeHand=!1)}};changeHand(from,-1,Number.isSafeInteger(realCount)?realCount:amount),changeHand(to,1,amount);let countNow=players.get(selfSeat).count;countNow===0?(hand.clear(),completeHand=!0):countNow!==null&&countNow!==hand.size&&(completeHand=!1);for(let id of selected)hand.has(id)||(selected.delete(id),wildRanks.delete(id),decision?.kind==="wild"&&setDecision(null))}function receive(type,data={}){switch(type){case"unavailable":unavailable=!0,activeSeat=null,reveal=null,resetTurn(),setDecision(null);break;case"start":ended=settled=leaving=leaveError=!1,trustee=trusteePending=!1,surrenderNotice=void 0,activeSeat=null,notice=landlord=null,phase=bidding=null,history=[],reveal=null,resetTurn(),setDecision(null),skills.clear(),openingSkins.clear(),confirmedSkins.clear(),hand.clear(),clearPlayed(),remaining=trackRemainingCards(),bottom=[],score=data.baseScore??null,baseRate=data.multiplier??null,multiplier=null,completeHand=!0;for(let seat of players.values())seat.showSeat=seat.id,seat.count=0,seat.result=seat.beans=seat.role=null,seat.general=seat.generalId=void 0,seat.skin=0,seat.skinDynamic=!1,seat.skinType=1,seat.visibleHand=[],seat.skillIds=seat.skillStates=seat.skillPiles=[],seat.skillUses={};break;case"sync":{resetTurn(),setDecision(null),reveal=null,skills.clear(),clearPlayed(),hand.clear(),remaining=trackRemainingCards(),remaining.move(0,DISCARD2,(data.discarded||[]).map(id=>({id})),0),data.rate!=null&&(baseRate=data.rate),data.bottom&&recordBottom(data.bottom);for(let entry of data.tableCards||[]){if(!players.has(entry.seat))continue;let cards=entry.cards.map(displayCard);remaining.play(cards),played.set(entry.seat,{...entry,type:"play",cards})}phase=data.phase,bidding=null;for(let seat of players.values()){let count2=data.counts?.[seat.id];seat.showSeat=seat.id,seat.count=Number.isSafeInteger(count2)&&count2>=0?count2:null,seat.skillPiles=[],seat.visibleHand=[]}for(let row of data.visibleHands||[])revealHand(row);for(let card of data.hand||[])isCard(card)&&!card.virtual&&hand.set(card.id,displayCard(card));completeHand=Array.isArray(data.hand)&&data.hand.length===hand.size&&(players.get(selfSeat).count??hand.size)===hand.size,landlord=data.landlord,activeSeat=data.phase===PLAY_PHASE&&players.has(data.seat)?data.seat:null,notice="\u724C\u5C40\u5DF2\u540C\u6B65";break}case"seat-order":applySeatOrder(players.values(),data.updates||[]);break;case"hand":{hand.clear();for(let card of data.cards)isCard(card)&&!card.virtual&&hand.set(card.id,displayCard(card));typeof data.complete=="boolean"&&(completeHand=data.complete&&data.cards.length===hand.size,players.get(selfSeat).count=data.count);for(let id of selected)hand.has(id)||(selected.delete(id),wildRanks.delete(id),decision?.kind==="wild"&&setDecision(null));break}case"move":move(data);break;case"hint-pending":ours()&&turn.optionKey===data.optionKey&&(hintPending=!0);break;case"hint":{if(!ours()||turn.optionKey!==data.optionKey||data.waited&&!hintPending)break;hintPending=!1;let{choice:choice2}=data;if(!completeHand||!choice2?.ids.every(id=>hand.has(id))){notice="\u6682\u65E0\u51FA\u724C\u63D0\u793A";break}selected.clear(),wildRanks.clear();for(let id of choice2.ids)selected.add(id);for(let[id,rank]of choice2.wildRanks)isWildCard(hand.get(id))&&wildRanks.set(id,rank);notice=null;break}case"visible-hand":revealHand(data);break;case"bottom":recordBottom(data.cards);break;case"base-rate":baseRate=data.rate;break;case"multiplier":{let previous=multiplier??baseRate;data.score!=null&&(score=data.score),data.rate!=null&&(multiplier=data.rate,multiplier!==previous&&append({type:"multiplier",rate:multiplier,reason:data.reason}));break}case"turn":{if(!players.has(data.seat)||ended)break;if(reveal=null,activeSeat=data.seat,turn?.seat===data.seat&&turn?.optionKey===data.optionKey){turn={...turn,...data};break}data.canPass?played.get(data.seat)?.pass&&played.delete(data.seat):clearPlayed(),resetTurn(),setDecision(null),notice=null,turn=data;break}case"played":{if(!players.has(data.seat))break;reveal?.seat===data.seat&&(reveal=null);let cards=data.hidden&&data.seat!==selfSeat?[]:(data.cards||[]).filter(isCard).map(displayCard),count2=Number.isSafeInteger(data.count)?data.count:cards.length,pass=data.pass===!0||!data.hidden&&count2===0,action={type:pass?"pass":"play",seat:data.seat,cards,count:count2,remaining:players.get(data.seat)?.count,...data.cardType!=null&&{combination:data.cardType},...data.hidden===!0&&{hidden:!0},pass};played.set(data.seat,action),pass||(leadingSeat=data.seat,remaining.play(cards),removeVisibleHand(players.get(data.seat),new Set(cards.map(card=>card.id)),cards.length<count2)),append(action),resetTurn(),activeSeat=null;break}case"ack":if(pending?.kind!==data.action||data.optionKey!=null&&pending.optionKey!==data.optionKey)break;if(!data.accepted)pending=null,notice=data.message||"\u670D\u52A1\u5668\u672A\u63A5\u53D7\u672C\u6B21\u64CD\u4F5C";else if(["general","bid","skill","skill-choice"].includes(pending.kind)){let closed=pending.kind===decision?.kind;if(closed&&pending.kind==="skill-choice"&&pending.value?.cardIds?.length){let chosen=decision.cards.filter(card=>!card.hidden&&pending.value.cardIds.includes(card.id));chosen.length&&append({type:"skill-choice",seat:selfSeat,skill:decision.skill,cards:chosen})}pending=null,closed&&setDecision(null),notice=turn?.actionable?null:"\u5DF2\u786E\u8BA4\uFF0C\u7B49\u5F85\u724C\u5C40\u7EE7\u7EED"}break;case"phase":phase=data.phase,(phase===201||phase===280)&&clearPlayed(),phase!==BID_PHASE&&(bidding=null),reveal&&(data.phase!==PLAY_PHASE||data.seat===reveal.seat)&&(reveal=null),activeSeat=data.phase===PLAY_PHASE&&players.has(data.seat)?data.seat:null,(data.phase!==PLAY_PHASE||data.seat!==selfSeat)&&resetTurn(),(decision?.kind==="general"&&data.phase!==101||decision?.kind==="bid"&&data.phase!==103)&&setDecision(null),OPENING_LABELS[data.phase]?notice=OPENING_LABELS[data.phase]:activeSeat!=null&&!turn&&(notice=null);break;case"general-options":{if(data.seat!==selfSeat||ended)break;reveal=null,resetTurn(),notice=OPENING_LABELS[101];let options=(data.candidates||[]).map(candidate=>{let id=candidate.id??candidate;return{id,label:generalName(id),canSwap:candidate.canSwap!==!1,skills:candidate.skills}});if(data.actionable&&options.length)if(decision?.kind==="general"&&(data.replacement||decision.optionKey===data.optionKey)){data.replacement&&!data.awaitingConfirmation&&pending?.kind==="general"&&(pending=null),decision={...decision,options,optionKey:data.optionKey};for(let id of choiceOptions)options.some(option=>option.id===id)||choiceOptions.delete(id)}else setDecision({kind:"general",title:"\u9009\u62E9\u6B66\u5C06",options,optionKey:data.optionKey,draftKey:data.optionKey});break}case"bid-turn":{if(ended||!players.has(data.seat))break;if(reveal=null,resetTurn(),activeSeat=data.seat,phase=BID_PHASE,bidding={seat:data.seat,grab:data.grab,decision:null},data.seat!==selfSeat||!data.actionable){setDecision(null),notice=data.grab?"\u7B49\u5F85\u5176\u4ED6\u73A9\u5BB6\u62A2\u5730\u4E3B":"\u7B49\u5F85\u5176\u4ED6\u73A9\u5BB6\u53EB\u5730\u4E3B";break}let[call,decline]=bidLabels(data.grab);setDecision({kind:"bid",title:call,optionKey:data.optionKey,options:[{id:1,label:call},{id:0,label:decline}]}),notice=call;break}case"general":if(players.has(data.seat)&&data.general>0){let seat=players.get(data.seat),changed=seat.generalId!==data.general;!data.snapshot&&changed&&append({type:"general",seat:seat.id,general:data.general}),seat.general=generalName(data.general),seat.generalId=data.general;let key=`${data.seat}/${data.general}`;changed&&confirmedSkins.delete(seat.id);let preferred=openingSkins.get(key);preferred&&(openingSkins.delete(key),confirmedSkins.set(seat.id,preferred));let skin=confirmedSkins.get(seat.id)||(data.skin>0?data:null);if(changed||skin){let sameSkin=!changed&&seat.skin===skin?.skin;seat.skin=skin?.skin,seat.skinDynamic=skin?.skinDynamic??(sameSkin&&seat.skinDynamic),seat.skinType=skin?.skinType||sameSkin&&seat.skinType||1}}data.seat===selfSeat&&decision?.kind==="general"&&setDecision(null);break;case"skin":{let seat=players.get(data.seat);if(!seat)break;let own=seat.id===selfSeat;if(data.skin===0&&!data.manual&&(own||data.lookup))break;let general=seat.generalId&&[data.general,data.realGeneral].includes(seat.generalId)?seat.generalId:data.realGeneral||data.general,key=`${seat.id}/${general}`;if(seat.generalId!==general){phase<201&&!(own&&data.lookup&&!data.manual&&openingSkins.get(key)?.manual)&&(openingSkins.size>=16&&openingSkins.delete(openingSkins.keys().next().value),openingSkins.set(key,data));break}if(own&&data.lookup&&!data.manual&&confirmedSkins.get(seat.id)?.manual)break;confirmedSkins.set(seat.id,data),seat.skin=data.skin,seat.skinDynamic=data.skinDynamic,seat.skinType=data.skinType;break}case"bid":{if(!players.has(data.seat))break;let grab=bidding?.seat===data.seat?bidding.grab:data.grabTimes>1;bidding={seat:data.seat,grab,decision:data.bid},append({type:"bid",seat:data.seat,grab,bid:data.bid}),data.seat===selfSeat&&decision?.kind==="bid"&&setDecision(null);break}case"skill-details":{let seat=players.get(data.seat);seat&&Object.assign(seat,{skillIds:data.skills,skillUses:data.uses,skillStates:data.marks});break}case"skill-pile":{let seat=players.get(data.seat);if(!seat)break;let groups=groupSkillCards(data.cards,data.count,data.skill),replaced=new Set(groups.map(pile=>pile.skill));data.skill&&replaced.add(data.skill),seat.skillPiles=[...seat.skillPiles.filter(pile=>!replaced.has(pile.skill)),...groups];break}case"skill-used":{let seat=players.get(data.seat);seat&&!ended&&append({...data,type:"skill",general:seat.generalId,skin:seat.skin});break}case"trustee":data.changed&&append({type:"trustee",seat:data.seat,enabled:data.enabled}),data.seat===selfSeat&&(trustee=data.enabled,trusteePending=data.pending);break;case"skill-state":if(data.seat!==selfSeat)break;skills.clear();for(let skill of data.skills||[])skills.set(skill.id,skill);break;case"skill-options":if(data.seat!==selfSeat||ended||data.skill==null&&decision?.kind!=="skill-choice")break;data.local?pending?.kind==="skill"&&(pending=null):resetTurn(),setDecision(data.skill==null?null:skillDecision(data)),notice=decision?decision.reason||decision.title:data.local?null:"\u7B49\u5F85\u4E0B\u4E00\u6B65\u724C\u5C40\u64CD\u4F5C";break;case"action-closed":resetTurn(),setDecision(null),activeSeat=null,reveal=null,notice="\u7B49\u5F85\u4E0B\u4E00\u6B65\u724C\u5C40\u64CD\u4F5C";break;case"reveal":!ended&&players.has(data.seat)&&(reveal=data,revealHand({seat:data.seat,cards:data.cards,skill:17,remembered:!0}));break;case"reveal-ended":reveal===data&&(reveal=null);break;case"prompt-expired":{let expiredDecision=decision?.optionKey!=null&&decision.optionKey===data.optionKey,expiredTurn=turn?.optionKey!=null&&turn.optionKey===data.optionKey;expiredDecision&&setDecision(null),expiredTurn&&resetTurn(),(expiredDecision||expiredTurn)&&(notice=expiredDecision?"\u64CD\u4F5C\u65F6\u95F4\u5DF2\u5230":"\u51FA\u724C\u65F6\u95F4\u5DF2\u5230");break}case"landlord":players.has(data.seat)&&(landlord!==data.seat&&append({type:"landlord",seat:data.seat}),landlord=data.seat,bidding=null,decision?.kind==="bid"&&setDecision(null));break;case"surrender":surrenderNotice=data.waiting?data.message:void 0,data.accepted&&(resetTurn(),setDecision(null),reveal=null),!ended&&!data.waiting&&(notice=data.message);break;case"end":if(resetTurn(),setDecision(null),reveal=null,skills.clear(),ended=!0,surrenderNotice=void 0,activeSeat=null,notice=null,data.settled){settled||append({type:"result",text:"\u724C\u5C40\u7ED3\u675F"}),settled=!0;let result=data.player;result?.seat===selfSeat&&Object.assign(players.get(selfSeat),{result:result.result,beans:result.beans,role:result.role})}break}if(decision?.fromHand)for(let id of choiceCards)hand.has(id)||choiceCards.delete(id)}function view(){let orderedHand=[...hand.values()].sort(comparePokerHandCards),visiblePiles=[...players.values()].flatMap(seat=>seat.skillPiles.flatMap(pile=>pile.cards)).filter(Boolean),counts=phase!=null||score!=null||hand.size||played.size?remaining.counts([...orderedHand,...visiblePiles]):null,status="\u7B49\u5F85\u724C\u5C40\u540C\u6B65";return unavailable?status="\u724C\u5C40\u64CD\u4F5C\u6682\u4E0D\u53EF\u7528":leaving?status="\u6B63\u5728\u9000\u51FA\u724C\u684C":leaveError?status="\u9000\u51FA\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5":ended?status=settled?"\u672C\u5C40\u5DF2\u7ED3\u7B97":"\u7B49\u5F85\u7ED3\u7B97":surrenderNotice?status=surrenderNotice:trusteePending?status="\u7B49\u5F85\u6258\u7BA1\u786E\u8BA4":trustee?status="\u6258\u7BA1\u4E2D":pending?status="\u7B49\u5F85\u670D\u52A1\u5668\u786E\u8BA4":notice?status=notice:activeSeat!=null&&(activeSeat!==selfSeat?status="\u7B49\u5F85\u5176\u4ED6\u73A9\u5BB6":turn?.actionable?completeHand?status="\u8F6E\u5230\u4F60\u51FA\u724C":status="\u7B49\u5F85\u624B\u724C\u540C\u6B65":status="\u7B49\u5F85\u51FA\u724C\u6307\u4EE4"),{hand:orderedHand,selected:new Set(selected),selectionContext,selfSeat,turnSeat:activeSeat,phase,bidding,history,seats:[...players.values()].map(seat=>({...seat,role:seat.role??(landlord==null?null:seat.id===landlord?1:3)})),played:[...played.values()],lastPlay:played.get(leadingSeat)??null,bottom,score,rate:multiplier??baseRate,remaining:counts,reveal,challenge:turn?.challenge,status,canPlay:canPlay(),canPass:canPass(),canHint:ours()&&completeHand&&hand.size>0&&!hintPending,hintPending,pending:!!(pending||surrenderNotice||leaving),ended,settled,leaving,trustee,trusteePending,decision:!trustee&&!trusteePending&&decision?{kind:decision.kind,mode:decision.mode,skill:decision.skill,key:decision.optionKey,draftKey:decision.draftKey,title:decision.title,options:decision.options,cards:decision.cards?.length?decision.cards:void 0,selected:new Set(choiceCards),selectedOptions:new Set(choiceOptions),manual301:decision.manual301===true,local:decision.local,targetChoices:decision.targetChoices,copyCard:decision.copyCard,fromHand:decision.fromHand,giveFromHand:decision.giveFromHand,requiredGroups:decision.requiredGroups,offersCancel:decision.canCancel===!0,min:decision.min,max:decision.max,canConfirm:decision.kind==="general"||decision.kind==="skill-choice"&&!decision.giveFromHand&&decision.mode!=="unsupported"&&(!decision.options.length||decision.targetChoices)?canConfirmChoice():void 0,canCancel:decision.canCancel===!0&&available()}:decision&&null,skills:[...skills.values()].map(skill=>({...skill,label:skill.label||skill.name||skillName(skill.id),enabled:skill.enabled===!0&&available()&&!decision}))}}function toggleCard(id){return!hand.has(id)||!available()||decision?!1:(hintPending=!1,selected.delete(id)||selected.add(id),wildRanks.clear(),turn&&(notice=null),!0)}function toggleChoiceCard(id){if(!available()||decision?.kind!=="skill-choice"||decision.mode==="unsupported"||decision.giveFromHand||!decision.cards.length)return!1;let choice2=decision.cards.find(card=>card.id===id);if(!choice2||choice2.disabled||decision.fromHand&&!hand.has(id))return!1;if(choiceCards.delete(id))return!0;if(decision.requiredGroups?.includes(choice2.choiceGroup))for(let card of decision.cards)card.choiceGroup===choice2.choiceGroup&&choiceCards.delete(card.id);return decision.max===1&&choiceCards.clear(),choiceCards.size<decision.max&&choiceCards.add(id),!0}return{receive,view,get leaving(){return leaving},knowsHandCard(seat,id){return players.get(seat)?.visibleHand.some(card=>card.id===id)===!0},beginLeave({afterResultTimeout=!1,escape=!1}={}){return!(escape?!ended:settled||ended&&afterResultTimeout)||leaving||unavailable?!1:(leaving=!0,leaveError=!1,!0)},leaveFailed(){leaving=!1,leaveError=!0},toggleCard,toggleChoiceCard,toggleDraggedCards(ids2,fromChoice,snapshot){if(!available()||snapshot.selectionContext!==selectionContext||hand.size!==snapshot.hand.length||snapshot.hand.some(card=>hand.get(card.id)!==card)||(fromChoice?decision?.kind!=="skill-choice"||decision.giveFromHand||decision.max<=1:decision))return!1;let toggle=fromChoice?toggleChoiceCard:toggleCard,target=fromChoice?choiceCards:selected,before=fromChoice?snapshot.decision.selected:snapshot.selected;if(target.size!==before.size||[...target].some(id=>!before.has(id)))return!1;let unique=[...new Set(ids2)],removals=unique.filter(id=>target.has(id)),additions=unique.filter(id=>!target.has(id)),changed=!1;for(let id of[...removals,...additions])toggle(id)&&(changed=!0);return changed},begin(kind,id){if(!available())return null;if(kind==="play"&&canPlay())return readyPlay();if(kind==="pass"&&canPass()&&(pending={kind,optionKey:turn.optionKey,ids:[]}),kind==="skill"&&!decision&&skills.get(id)?.enabled===!0&&(pending={kind,optionKey:skills.get(id).optionKey??turn?.optionKey,value:id}),kind==="give-card"&&decision?.kind==="skill-choice"&&decision.giveFromHand&&hand.has(id)&&decision.cards.some(card=>card.id===id&&!card.disabled)&&(choiceCards.clear(),choiceCards.add(id),pending={kind:decision.kind,optionKey:decision.optionKey,value:skillSelection({cardIds:[id]})}),kind==="choose"&&decision?.options.some(option=>option.id===id&&option.enabled!==!1)){if(decision.kind==="wild")return wildRanks.set(decision.cardId,id),readyPlay();if(decision.kind==="general")return choiceOptions.has(id)?null:(choiceOptions.clear(),choiceOptions.add(id),{kind:"general-preview",value:id});if(decision.kind==="skill-choice"){if(decision.targetChoices)return choiceOptions.delete(id)||(decision.targetMax===1&&choiceOptions.clear(),choiceOptions.size<decision.targetMax&&choiceOptions.add(id)),null;pending={kind:decision.kind,optionKey:decision.optionKey,value:skillSelection({option:id})}}else pending={kind:"bid",optionKey:decision.optionKey,value:!!id}}if(kind==="confirm"&&canConfirmChoice()){let value=decision.kind==="general"?choiceOptions.values().next().value:skillSelection({cardIds:[...choiceCards],targetSeats:[...choiceOptions]});pending={kind:decision.kind,optionKey:decision.optionKey,value}}return kind==="cancel"&&decision?.kind==="skill-choice"&&decision.canCancel&&(pending={kind:"skill-choice",optionKey:decision.optionKey,value:skillSelection({cancel:!0})}),kind==="cancel"&&decision?.kind==="wild"&&(wildRanks.clear(),setDecision(null)),pending??null},sendFailed(action){pending===action&&(pending=null,notice="\u672C\u6B21\u64CD\u4F5C\u6682\u672A\u53D1\u9001")}}}var colored=(value,color)=>`<span style="color:${color}">${escapeNativeText(value)}</span>`,PLAYER_COLOR="#ffeb70",RATE_REASON={4:"\u6625\u5929",5:"\u53CD\u6625"};function cardNames(cards){if(!cards?.length)return"";let shown=cards.filter(card=>card?.id&&!card.hidden&&card.face!=="?").slice(0,54);return shown.length?` ${shown.map(card=>colored(cardDetail(card),card.red?"#ff6056":"#e7e2d8")).join("\u3001")}`:""}function recordText(action,state,slots,seats,names){let player=(id,withGeneral=!0)=>{let general=withGeneral&&seats[slots.indexOf(id)]?.Seat.General?.CardName;return colored((general||names.seat(id))+(id===slots[0]?"\uFF08\u60A8\uFF09":""),PLAYER_COLOR)},actor=player(action.seat);switch(action.type){case"general":{let seat=seats[slots.indexOf(action.seat)]?.Seat,name=seat?.GeneralId===action.general?seat.General?.CardName:null;return`${player(action.seat,!1)}\u9009\u62E9\u4E86${colored(name||names.general(action.general),"#ffbb71")}\u4F5C\u4E3A\u6B66\u5C06`}case"bid":return`${actor}${action.grab?action.bid?"\u62A2\u5730\u4E3B":"\u4E0D\u62A2":action.bid?"\u53EB\u5730\u4E3B":"\u4E0D\u53EB"}`;case"landlord":return`${actor}\u6210\u4E3A\u5730\u4E3B`;case"multiplier":{let reason=RATE_REASON[action.reason];return colored(`${reason?`${reason} \xB7 `:""}\u500D\u7387 \xD7${action.rate}`,"#ffbb71")}case"gain":{if(action.origin==="bottom")return`${actor}\u6536\u4E0B${action.count}\u5F20\u5E95\u724C${cardNames(action.cards)}`;if(action.origin==="skill")return`${actor}\u56E0${colored(names.skill(action.skill),"#fff000")}\u83B7\u5F97${action.count}\u5F20\u724C${cardNames(action.cards)}`;let fromZone={discard:"\u5F03\u724C\u533A",played:"\u51FA\u724C\u533A",outside:"\u6280\u80FD\u533A"}[action.origin];if(fromZone)return`${actor}\u4ECE${fromZone}\u6536\u56DE${action.count}\u5F20\u724C${cardNames(action.cards)}`;let origin=action.origin==="deck"?"\u4ECE\u724C\u5806\u6478\u4E86":`\u4ECE${player(action.from)}\u624B\u4E2D\u83B7\u5F97`,known=action.seat===slots[0]||action.from===slots[0];return`${actor}${origin}${action.count}\u5F20\u724C${known?cardNames(action.cards):""}`}case"stash":return groupSkillCards(action.cards,action.count,action.skill).map(({skill,cards})=>{let source=publicSkillPileName(skill);if(!source)return`${actor}\u5C06${cards.length}\u5F20\u724C\u7F6E\u5165\u6280\u80FD\u533A${cardNames(cards)}`;let exposed=cards.filter(isFaceUpSkillCard),label2=exposed.length?`\uFF08${exposed.length===cards.length?"":`${exposed.length}\u5F20`}\u660E\u724C\uFF09`:"";return`${actor}\u5C06${cards.length}\u5F20\u724C\u7F6E\u5165${colored(source,"#fff000")}\u6280\u80FD\u533A${label2}${cardNames(exposed)}`}).join("<br>");case"pass":return`${actor}\u4E0D\u51FA`;case"discard":return`${actor}\u5F03\u7F6E${action.count}\u5F20\u724C${cardNames(action.cards)}`;case"visible-hand":return`${actor}\u88AB\u660E\u7F6E\u4E86\u624B\u724C${cardNames(action.cards)}`;case"play":return`${actor}\u6253\u51FA${colored(recordedPlayType(action),"#ffe58d")}${cardNames(action.cards)}`;case"skill":{let target=action.targets.length?`\u5BF9${action.targets.map(id=>player(id)).join("\u3001")}`:"";return`${actor}${target}\u53D1\u52A8\u4E86\u6280\u80FD ${colored(names.skill(action.skill),"#fff000")}`}case"skill-choice":{let chosen=action.seat===slots[0]?cardNames(action.cards):"";return chosen?`${actor}\u4E3A${colored(names.skill(action.skill),"#fff000")}\u9009\u62E9\u4E86${chosen}`:""}case"trustee":return`${actor}${action.enabled?"\u8FDB\u5165\u6258\u7BA1":"\u53D6\u6D88\u6258\u7BA1"}`;case"result":return colored(action.text??roundStatus(state),"#ffbb71");default:return""}}function attachHistory(Laya,scope,trace,seats,names){if(!trace?.AppendHtml||!trace.showSelectBtn||!trace.btnList?.length)return()=>{};let buttons=trace.btnList.slice(0,seats.length+1),originalClick=trace.typeClickHandler,log=[],state,slots=[],seatNumbers=[],filter=0,rendered=0;function render(reset){if(trace.destroyed)return;reset&&(trace.ClearItem(),trace.msgContainer.refresh(),trace.msgContainer.scrollTo(0,0),rendered=0);let selected=seatNumbers[filter-1];for(;rendered<(state?.logLength??0);rendered++){let action=log[rendered];if(selected!==void 0&&action.seat!==selected&&action.from!==selected&&!action.targets?.includes(selected))continue;let html=recordText(action,state,slots,seats,names);html&&trace.AppendHtml({str:`${html}<br>`},"",reset)}}for(let[index,button]of buttons.entries()){let select=()=>{filter!==index&&(filter=index,trace.showSelectBtn(button),render(!0))};button.off(Laya.Event.CLICK,trace,originalClick),button.on(Laya.Event.CLICK,trace,select),scope.add(()=>{button.destroyed||trace.destroyed||(button.off(Laya.Event.CLICK,trace,select),button.on(Laya.Event.CLICK,trace,originalClick))})}return scope.add(()=>{trace.destroyed||(Laya.timer.clear(trace,trace.reScorllTo),trace.showSelectBtn(buttons[0]),trace.ClearItem())}),(nextLog,nextState,nextSlots,nextSeatNumbers)=>{let reset=nextLog!==log||nextState.logLength<rendered||seatNumbers[filter-1]!==nextSeatNumbers[filter-1];log=nextLog,state=nextState,slots=nextSlots,seatNumbers=nextSeatNumbers,render(reset)}}var TITLE_HEIGHT=24,GAP=12,clamp=(value,low,high)=>Math.max(low,Math.min(high,value));function attachPlayAreas(Laya,scope,scene,seats,handLayer,stack,layer,size,names){let at=(node,x=0,y=0)=>node.localToGlobal(new Laya.Point(x,y)),discardArea,regions=seats.map((_,index)=>{let root=new Laya.Sprite;root.name=`sgs-poker-play-seat-${index}`;let cards=new Laya.Sprite;cards.name="played-cards",layer.addChild(root),root.addChild(cards);let caption=label(Laya,root,"",0,0,1,TITLE_HEIGHT,{size:14,align:"center",bold:!0});caption.name="play-status",caption.stroke=2,caption.strokeColor="#17120e";let pile=attachNativePile(Laya,scope,stack,cards,size);return{root,cards,caption,pile,play:null,passFlash:!1,seatId:null}});function layout(playFloor){let boardRight=(scene.rightView?.visible?scene.rightView.x:scene.width)-GAP,opponents=seats.slice(1).map((seat,i)=>{let p=scene.globalToLocal(at(scene.seatContainer,seat.x,seat.y));return{index:i+1,x:p.x,y:p.y,width:seat.ScaledWidth,height:seat.ScaledHeight,location:seat.DisplayLocation}}).sort((a,b)=>a.x-b.x),left=Math.max(GAP*2,...opponents.filter(seat=>seat.location==="Left").map(seat=>seat.x+seat.width+GAP)),right=Math.min(boardRight,...opponents.filter(seat=>seat.location==="Right").map(seat=>seat.x-GAP)),width=Math.max(12,right-left),center=Math.min(size.width+26,width*.19),column=(width-center)/2,upper=Math.max(GAP,...opponents.filter(seat=>seat.location!=="Left"&&seat.location!=="Right").map(seat=>seat.y+seat.height+GAP)),floor=Math.max(upper+TITLE_HEIGHT*2+GAP+2,Math.min(playFloor,seats[0].y)-GAP),scale=Math.min(1,column/size.width,(floor-upper-TITLE_HEIGHT*2-GAP)/(2*size.height)),height=TITLE_HEIGHT+Math.ceil(size.height*scale),lower=floor-height,rectangles=[{x:left,y:lower,width,anchor:width/2}];return opponents.forEach((seat,side)=>{let x=left+side*(column+center),anchor=seat.location==="Left"?0:seat.location==="Right"?column:seat.x+seat.width/2-x;rectangles[seat.index]={x,y:clamp(seat.y,upper,lower-height-GAP),width:column,anchor}}),discardArea={x:left+column,y:upper,width:center,scale},{rectangles,scale,height}}function startingPoints(played,region,index){let ids2=Array.from({length:Math.min(played.count,64)},(_,i)=>played.cards[i]?.id??0),positions=scene.GetCardsPoint(ids2,seats[index].Seat),hand=new Map;if(index===0)for(let node of handLayer._children||[]){let points=hand.get(node.pokerCardId)||[];points.push(at(node)),hand.set(node.pokerCardId,points)}return ids2.map((id,i)=>region.cards.globalToLocal(hand.get(id)?.shift()||positions[i],!0))}function updateCaption(region){let{caption,name,action,leading,waiting,passFlash}=region,pass=action?.type==="pass"||!action&&passFlash;caption.text=action?.caption||(action?.type==="play"?`${name} \xB7 ${recordedPlayType(action)}${leading?" \xB7 \u5F53\u524D\u6700\u5927":""}`:pass?`${name} \xB7 \u4E0D\u51FA`:waiting||""),caption.fontSize=pass?22:action?.combination>=9e3?17:14,caption.color=leading||pass||waiting?"#ffe19b":"#f0e2c9",caption.y=pass?Math.max(0,(region.root.height-TITLE_HEIGHT)/2):0}function endFlash(){this.passFlash=!1,this.root.destroyed||updateCaption(this)}scope.add(()=>{for(let region of regions)Laya.timer.clear(region,endFlash)});function draw(state,slots,playFloor,palette,{animate,refresh,actions,speed,ownControls}){let{rectangles,scale,height}=layout(playFloor),passed=new Set(actions.filter(action=>action.type==="pass").map(action=>action.seat));layer.visible=!state.ended;for(let[index,region]of regions.entries()){let{x,y,width,anchor}=rectangles[index],seat=state.seats.find(item=>item.id===slots[index]),action=seat.tableAction,cards=action?.type==="play"?action:null,pos=layer.globalToLocal(scene.localToGlobal(new Laya.Point(x,y)));region.root.pos(pos.x,pos.y).size(width,height),region.seatId=seat.id;let rowWidth=Math.min(width,Math.max(1,cards?.count??1)*(size.width+5)*scale-5*scale),rowX=clamp(anchor-rowWidth/2,0,width-rowWidth);if(region.cards.pos(rowX,TITLE_HEIGHT).scale(scale,scale),refresh||cards!==region.play||scale!==region.scale||rowWidth!==region.rowWidth){let display=index>0&&cards?.cards.length>1?{...cards,cards:cards.cards.slice().sort(comparePokerCardsByRank)}:cards,starts=stack&&animate&&cards&&actions.includes(cards)?startingPoints(display,region,index):null;region.pile.draw(display,starts,palette,rowWidth/scale),region.play=cards,region.scale=scale,region.rowWidth=rowWidth}refresh||action?(Laya.timer.clear(region,endFlash),region.passFlash=!1):passed.has(seat.id)&&(region.passFlash=!0,Laya.timer.once(700/Math.sqrt(speed),region,endFlash));let name=seats[index].Seat.General?.CardName||names.seat(seat.id);region.action=action,region.name=index===0?`${name}\uFF08\u60A8\uFF09`:name,region.leading=cards!==null&&cards===state.lastPlay,region.waiting=state.phase===202&&state.active===seat.id?index===0?ownControls?"":"\u8F6E\u5230\u60A8\u51FA\u724C":`${name} \xB7 \u601D\u8003\u51FA\u724C`:"";let captionWidth=Math.min(width,Math.max(rowWidth,232));region.caption.x=clamp(anchor-captionWidth/2,0,width-captionWidth),region.caption.width=captionWidth,updateCaption(region)}}function locations(){return new Map(regions.map(region=>[region.seatId,{origin:at(region.cards),scale:region.scale,cards:(region.cards._children||[]).map(card=>({id:card.pokerCardId,point:at(card)}))}]))}return{draw,locations,discardArea:()=>discardArea}}function back(Laya,parent,width,height){let sprite=new Laya.Sprite;return sprite.size(width,height),sprite.mouseEnabled=!1,drawPokerBack(Laya,sprite.graphics,0,0,width,height)||(sprite.graphics.drawRect(0,0,width,height,"#493829","#cfad6a",2),sprite.graphics.drawRect(5,5,width-10,height-10,"#34291f","#795c37",1)),parent.addChild(sprite),sprite}function attachTransfers(Laya,scope,scene,seats,handLayer,bottomLayer,size,{live=!1}={}){let deck=live?null:scene.addChild(new Laya.Sprite);deck&&(deck.name="sgs-toolbox-poker-deck",deck.pos(24,39),back(Laya,deck,39,55).pos(4,4),back(Laya,deck,39,55),label(Laya,deck,"\u724C\u5806",0,62,43,20,{size:13,color:"#f5e3ba",align:"center"}));let layer=new Laya.Sprite;layer.name="sgs-toolbox-poker-transfers",(scene.animationContainer||scene).addChild(layer);let discardLabel=label(Laya,layer,"",0,0,1,22,{size:14,color:"#ffe19b",align:"center",bold:!0});discardLabel.name="sgs-poker-discard-status",discardLabel.stroke=2,discardLabel.strokeColor="#17120e",discardLabel.visible=!1;let active2=new Set,discardSpots=new Map,discardReadyAt=0,at=(sprite,x=0,y=0)=>sprite.localToGlobal(new Laya.Point(x,y)),cardById=(root,id)=>id>0&&root?._children?.find(node=>node.pokerCardId===id&&(node.name===POKER_CARD_NODE||live&&!node.pokerChoiceCard)),slot=(id,slots)=>seats[slots.indexOf(id)],pending=id=>id>0&&[...active2].some(flight=>flight.arriving===id);function finish(flight){if(!active2.delete(flight))return;flight.update.recover(),flight.sprite.destroyed||flight.sprite.destroy(!0);let card=cardById(handLayer,flight.arriving);card&&!pending(flight.arriving)&&(card.visible=!0)}function clear(){for(let flight of active2)flight.tween.clear(),finish(flight);Laya.timer.clear(discardLabel,hideDiscard),hideDiscard(),discardSpots.clear(),discardReadyAt=0}scope.add(()=>{clear(),layer.destroyed||layer.destroy(!0),deck&&!deck.destroyed&&deck.destroy(!0)});function handLocations(){return new Map((handLayer._children||[]).filter(card=>!card.pokerChoiceCard).map(card=>[card.pokerCardId,at(card)]))}function hideDiscard(){discardLabel.visible=!1}function fly(sprite,start,end,arriving,duration,delay,render){let from=layer.globalToLocal(start,!0),to=layer.globalToLocal(end,!0),travel={progress:0},flight={sprite,arriving};active2.add(flight),flight.update=Laya.Handler.create(null,()=>render(travel.progress,from,to),null,!1),flight.update.run(),flight.tween=Laya.Tween.to(travel,{progress:1},duration,Laya.Ease.sineOut,Laya.Handler.create(null,()=>finish(flight)),delay),flight.tween.update=flight.update}function show(action,slots,{previousHand,previousPlays,area,palette,speed}){let target=slot(action.seat,slots),source=slot(action.from,slots);if(!(!target||action.origin==="hand"&&!source))for(let i=0;i<Math.min(action.count,54)&&active2.size<108;i++){let id=action.cards[i]?.id||0,nativePoint=seat=>scene.GetCardsPoint([id],seat.Seat)[0],bottom=cardById(bottomLayer,id),start,wait=0;switch(action.origin){case"deck":start=deck?at(deck):scene.GetCardsPoint([id],null)[0];break;case"bottom":start=bottom?at(bottom):scene.GetCardsPoint([id],null)[0];break;case"hand":start=action.from===slots[0]&&previousHand?.get(id)||nativePoint(source);break;case"played":{let played=previousPlays?.get(action.from);start=played?.cards.find(card2=>card2.id===id)?.point||played?.origin||nativePoint(source||target);break}case"discard":{let spot=discardSpots.get(id);discardSpots.delete(id),start=spot?.point||(area?at(scene,area.x+area.width/2,area.y+22):nativePoint(target)),wait=Math.max(0,(spot?.readyAt??discardReadyAt)-Date.now());break}default:start=nativePoint(source||target)}let card=action.type==="gain"&&action.seat===slots[0]&&id>0?cardById(handLayer,id):null,end=card?at(card):nativePoint(target),face=action.cards[i],sprite=action.type==="stash"&&publicSkillPileName(face?.areaSkill||action.skill)&&isFaceUpSkillCard(face)||live&&(action.origin==="discard"||action.origin==="bottom")&&id?layer.addChild(pokerCardSprite(Laya,face,size,palette)):back(Laya,layer,size.width,size.height);sprite.transferOrigin=action.origin,sprite.transferFrom=action.from,sprite.transferTo=action.seat,card&&(card.visible=!1),fly(sprite,start,end,card?id:0,550/Math.sqrt(speed),wait+Math.min(165,12*i)/speed,(p,from,to)=>{sprite.visible=!wait||p>0,sprite.pos(from.x+(to.x-from.x)*p,from.y+(to.y-from.y)*p-76*p*(1-p));let scale=.43+(card?.57:.16)*p;sprite.scale(scale,scale),sprite.alpha=card?1:1-p*.85})}}function showDiscard(action,slots,{previousHand,previousPlays,area,palette,speed}){let source=slot(action.seat,slots);if(!source||!area)return;let fromTable=action.type==="clear-play",previous=previousPlays?.get(action.seat),drawn=previous?.cards||[],points=new Map(drawn.map(card=>[card.id,card])),scale=Math.min(area.scale,.72,area.width/(size.width+18)),duration=(fromTable?480:970)/Math.sqrt(speed),count2=Math.min(action.count,54),span=Math.min(count2-1,5)*4,x=area.x+(area.width-size.width*scale-span)/2,y=area.y+22;if(!fromTable){let name=source.Seat.General?.CardName||source.Seat.PlayerInfo.Nickname,p=layer.globalToLocal(at(scene,area.x,y+size.height*scale+3));discardLabel.pos(p.x,p.y),discardLabel.width=area.width,discardLabel.text=`${name}\u5F03\u7F6E`,discardLabel.visible=!0,Laya.timer.once(duration,discardLabel,hideDiscard)}for(let i=0;i<count2&&active2.size<108;i++){let card=action.cards[i],id=card?.id||0,start=(fromTable?(id?points.get(id):drawn[i])?.point??previous?.origin:action.seat===slots[0]?previousHand?.get(id):null)||scene.GetCardsPoint([id],source.Seat)[0],end=at(scene,x+Math.min(i,5)*4,y),delay=Math.min(60,8*i)/speed;if(live){let readyAt=Date.now()+duration+delay;discardReadyAt=Math.max(discardReadyAt,readyAt),id&&(discardSpots.size>=108&&discardSpots.delete(discardSpots.keys().next().value),discardSpots.set(id,{point:end,readyAt}))}let sprite=id?pokerCardSprite(Laya,card,size,palette):back(Laya,layer,size.width,size.height);id&&layer.addChild(sprite),sprite.transferOrigin=action.type,sprite.transferFrom=action.seat;let fromScale=fromTable&&previous?previous.scale:action.seat===slots[0]?1:.85;fly(sprite,start,end,0,duration,delay,(progress2,from,to)=>{let p=Math.min(1,progress2/.78);sprite.pos(from.x+(to.x-from.x)*p,from.y+(to.y-from.y)*p-50*p*(1-p));let currentScale=fromScale+(scale-fromScale)*p;sprite.scale(currentScale,currentScale),sprite.alpha=Math.min(1,(1-progress2)/.12)})}}return{clear,show,showDiscard,pending,handLocations}}function seatCycle(seats){return[...seats].sort((a,b)=>(a.showSeat??a.id)-(b.showSeat??b.id)||a.id-b.id)}function rotateSeatCycle(cycle,firstId){let first=Math.max(0,cycle.findIndex(seat=>seat.id===firstId));return[...cycle.slice(first),...cycle.slice(0,first)]}function seatDisplayNumbers(seats,fallbackFirstId){let firstId=seats.find(seat=>seat.role===1)?.id??fallbackFirstId;return rotateSeatCycle(seatCycle(seats),firstId).map(seat=>seat.id)}function updateSeatDisplay(ui,seat,number2){let model=ui.Seat,showIndex=seat.showSeat??seat.id,reordered=model.ShowIndex!==showIndex;return model.ShowIndex=showIndex,(reordered||model.FixedViewId!==number2)&&(model.FixedViewId=number2,ui.otherTopManager?.SetSeatIndex?.(number2)),reordered}function attachSeatPresentation(scope,container,seats){let farmerLayout=!1,usedCustomLayout=!1,lastNext,lastWidth,lastHeight;return scope.add(()=>{for(let seat of seats)seat.destroyed||seat.bottomManager?.updateStateUI?.(0);usedCustomLayout&&!container.destroyed&&container.LayoutSeats()}),(state,slotOrder)=>{let[next,prev]=rotateSeatCycle(seatCycle(state.seats),slotOrder[0]).slice(1),nextSeat=seats[slotOrder.indexOf(next?.id)],prevSeat=seats[slotOrder.indexOf(prev?.id)],own=seats[0],landlord=seats.slice(1).find(seat=>seat.Seat.Figure===1),teammate=seats.slice(1).find(seat=>seat.Seat.Figure===3);if(own.Seat.Figure===3&&landlord&&teammate){let onRight=teammate===nextSeat;landlord.DisplayLocation="Top",landlord.SideIconLocation="Left",landlord.seatPosEnum=3,landlord.pos((container.width-landlord.ScaledWidth)/2,container.paddingTop+10),teammate.DisplayLocation=onRight?"Right":"Left",teammate.SideIconLocation=onRight?"Left":"Right",teammate.seatPosEnum=onRight?5:1;let sideRoom=container.height-own.selfHeight-teammate.ScaledHeight-container.paddingTop-container.paddingBottom,x=onRight?container.width-teammate.ScaledWidth-container.paddingRight-5:container.paddingLeft;teammate.pos(x,Math.max(0,sideRoom/2)+container.paddingTop+container.leftRightTop),farmerLayout=usedCustomLayout=!0}else if(nextSeat&&prevSeat){if(farmerLayout||nextSeat!==lastNext||container.width!==lastWidth||container.height!==lastHeight||nextSeat.x<=prevSeat.x||nextSeat.DisplayLocation!=="Top"||prevSeat.DisplayLocation!=="Top"){let order=container.seatUIs.slice();usedCustomLayout||=order[1]!==nextSeat;try{container.seatUIs.splice(0,order.length,own,nextSeat,prevSeat),container.LayoutSeats()}finally{container.seatUIs.splice(0,container.seatUIs.length,...order)}if(nextSeat.DisplayLocation=prevSeat.DisplayLocation="Top",nextSeat.SideIconLocation=prevSeat.SideIconLocation="Left",nextSeat.seatPosEnum=2,prevSeat.seatPosEnum=4,nextSeat.x<prevSeat.x){let{x,y}=nextSeat;nextSeat.pos(prevSeat.x,prevSeat.y),prevSeat.pos(x,y),usedCustomLayout=!0}}farmerLayout=!1}lastNext=nextSeat,lastWidth=container.width,lastHeight=container.height;let active2;!state.ended&&state.phase===103&&state.bidding?.decision===null&&(active2=state.bidding.seat),!state.ended&&(state.phase===201||state.phase===202)&&(active2=state.active),seats.forEach((seat,index)=>{let bottom=seat.bottomManager,on=slotOrder[index]===active2;on&&!bottom?.stateTex?.visible&&bottom?.updateStateUI?.(0),bottom?.updateStateUI?.(on?1:0)})}}var BADGE_HEIGHT=19,BADGE_GAP=3,MAX_PENDING_VOICES=4,MAX_VOICE_WAIT_MS=6500;function handSkillMarks(states,name){let marks=new Map;for(let mark of states){let id=HAND_MARKS.get(mark.id);if(id)for(let cardId2 of mark.cards||[]){let labels=marks.get(cardId2)||new Set;labels.add(name(id)),marks.set(cardId2,labels)}}return marks}function markHandCard(Laya,card,size,effects){if(!effects?.size)return;let text=[...effects].join("\xB7"),width=Math.min(size.width-10,Math.max(32,text.length*11+8));card.graphics.drawRect(5,size.height-23,width,17,"#382928");let tip=label(Laya,card,text,5,size.height-23,width,17,{size:11,color:"#ffd0ae",align:"center"});tip.name="poker-forced-card"}function attachGeneralTip(win,scope,scene,seatUi,nativeSkill,live){let manager=seatUi.otherTopManager,mask=manager?.overMask;if(typeof mask?.toolTip!="function"||typeof manager.getTipGeneral!="function")return()=>{};let key,skillIds=[],hasGeneral,patchTip=original=>function(...args){let skills=skillIds.map(nativeSkill).filter(Boolean);if(!skills.length&&!(live&&hasGeneral))return Reflect.apply(original,this,args);let restore=scope.patch(manager,"getTipGeneral",getGeneral=>function(...args2){let general=Reflect.apply(getGeneral,this,args2);return general&&Object.create(general,{Skills:{value:skills}})}),seat=seatUi.Seat,restoreDerived=live&&typeof seat?.GetAllDerviceSkill=="function"?scope.patch(seat,"GetAllDerviceSkill",()=>()=>[]):null;try{let render=()=>Reflect.apply(original,this,args),tip=live?withClassicPokerContext(win,scene,render):render();for(let row of tip?.skillItems||[])skills.includes(row.Skill)&&(row.PlayerSeat=null,row.exSpell&&(row.exSpell.visible=!1));return tip}finally{restoreDerived?.(),restore()}};return live&&typeof manager.showGeneralTipHandler=="function"?(scope.patch(manager,"showGeneralTipHandler",patchTip),scope.patch(mask,"toolTip",()=>(...args)=>manager.showGeneralTipHandler(...args))):scope.patch(mask,"toolTip",patchTip),scope.add(()=>mask.ClearToolTip?.()),seat=>{let next=`${seat.id}/${seat.general}/${seat.skin}/${seat.skills.join(",")}`;next!==key&&(key=next,skillIds=seat.skills,hasGeneral=!!seat.general,mask.ClearToolTip?.())}}function voiceVolume(Laya,settings){if(Laya.SoundManager.muted||Laya.SoundManager.soundMuted)return 0;let mobile=Laya.Browser?.onMobile;if(settings)return settings.MainClose||(mobile?settings.OtherClose:settings.GeneralClose)?0:Math.max(0,Math.min(100,settings.MainVol,mobile?settings.OtherVol:settings.GeneralVol))/100;let read5=key=>Laya.LocalStorage?.getItem?.(key);if(read5("mainClose")==="1"||read5("generalClose")==="1"||mobile&&read5("mobileOtherClose")==="1")return 0;let main=Number(read5(mobile?"mobileMainVol":"mainVol")??100),general=Number(read5(mobile?"mobileOtherVol":"generalVol")??60);return Math.max(0,Math.min(100,main,general))/100}function attachNativeSkills(win,scope,scene,seats,names,soundSettings,pileWindow,live){let{Laya}=win,layer=new Laya.Sprite;layer.name="sgs-toolbox-poker-skill-states",layer.mouseThrough=!0,layer.mouseEnabled=!0,scene.addChild(layer);let badges=seats.map((_,index)=>{let node=new Laya.Sprite;return node.name=`sgs-poker-skill-seat-${index}`,node.mouseThrough=!0,node.mouseEnabled=!0,layer.addChild(node),{root:node,nodes:new Map}}),instances=new Map,self=scene.SelfSeatUi,slots=new Map,previousSkillVisibility,portraitTips=seats.map(seat=>attachGeneralTip(win,scope,scene,seat,nativeSkill,live)),badgeFactory=seats.find(seat=>!seat.Seat.IsSelf&&typeof seat.updateSeatState=="function"&&typeof seat.seatStateDict?.get=="function"&&typeof seat.seatStateDict?.del=="function"),keyboardButtons,channel,voiceQueue=[],now=()=>win.performance?.now?.()??Date.now();function nativeSkill(id){if(instances.has(id))return instances.get(id);let info=names.skillInfo(id);if(!info)return null;let base=Laya.ClassUtils.getClass("PokerSkill"),Skill=typeof info.className=="function"?info.className:Laya.ClassUtils.getClass(info.className)||base;if(!base||!(Skill===base||Skill.prototype instanceof base))return null;try{let skill=new Skill;return skill.ID=id,instances.set(id,skill),skill}catch{return null}}function skillBadge(id,used){let skill=nativeSkill(id),limit;try{limit=skill?.TimeLimitGame}catch{}if(Number.isSafeInteger(limit)&&limit>0){let remaining=Math.max(0,limit-used);return{key:`skill-${id}`,id,skill,text:`${names.skill(id)}[${remaining}]`,exhausted:remaining===0}}return null}function removeSelfSkill(id,{item,mouseEnabled,release}){if(slots.delete(id),release?.(),!!self.skillItems.includes(item)){item.mouseEnabled=mouseEnabled;for(let list of[self.skillItems,self.selfSkillItems,self.extraSKillItems]){let index=list.indexOf(item);index>=0&&list.splice(index,1)}self.clearSkillItem(item)}}function drawSelfSkills(state,seat){if(typeof self.addSkillItem!="function"||typeof self.layoutSkillItems!="function"||typeof self.clearSkillItem!="function")return new Map;let skills=state.ended?[]:seat.skills.map(nativeSkill).filter(Boolean),ids2=new Set(skills.map(skill=>skill.ID)),hadSlots=slots.size>0,prior=[...slots.values()].filter(({item})=>self.selfSkillItems.includes(item)).length,originalCount=Math.max(0,self.zSkillCount-prior);skills.length&&!hadSlots&&(previousSkillVisibility=self.skillVisible),skills.length&&(self.skillVisible=!0);for(let[id,slot]of slots)(!ids2.has(id)||!self.skillItems.includes(slot.item))&&removeSelfSkill(id,slot);let mounted=0,buttons=new Map,actions=live?new Map(state.skillActions.map(skill=>[skill.id,skill])):null;for(let skill of skills){let item=slots.get(skill.ID)?.item;if(!item){let count2=self.skillItems.length;if(self.addSkillItem(skill),self.skillItems.length===count2)continue;item=self.skillItems.at(-1);let slot={item,mouseEnabled:item.mouseEnabled,binding:skillKeys423(item)};if(!slot.binding){removeSelfSkill(skill.ID,slot);continue}if(slots.set(skill.ID,slot),live){let name=item.name,click=Laya.Event.CLICK,stock=slot.binding.click,invoke=()=>{item.visible&&item.Activated&&live(skill.ID)};typeof stock=="function"&&item.off(click,item,stock),item.name=`poker-live-skill-${skill.ID}`,item.on(click,slot,invoke),slot.release=()=>{item.off(click,slot,invoke),typeof stock=="function"&&item.on(click,item,stock),item.name=name}}}self.selfSkillItems.includes(item)&&mounted++;let choosing=state.skillChoice?.skill===skill.ID,action=actions?.get(skill.ID);item.visible=!0,item.Activated=live?action?.enabled===!0:choosing||!!(state.playPrompt&&skill.IsActive&&(seat.skillUses[skill.ID]||0)<skill.TimeLimitGame),slots.get(skill.ID).binding.select.call(item,!!(!live&&choosing&&state.skillChoice.selected.length),!0),item.mouseEnabled=!!live,live&&(self.selfSkillItems.includes(item)||self.extraSKillItems.includes(item))&&buttons.set(skill.ID,item)}return self.zSkillCount=originalCount+mounted,!slots.size&&hadSlots&&(self.skillVisible=previousSkillVisibility),(hadSlots||slots.size)&&self.layoutSkillItems(),buttons}function statusBadge(mark){let spec=SEAT_MARKS.get(mark.id);if(!spec)return null;let values2=mark.parameters||[];if(spec.parameters&&(!values2.length||!values2[0]))return null;let name=names.skill(spec.skill),item={key:`status-${mark.id}`,id:mark.id,skill:nativeSkill(spec.skill),text:name+(spec.suffix||"")};if(spec.parameters==="count"&&(item.text=`${name}[${values2[0]}]`),spec.parameters==="progress"&&(item.text=`${name} ${values2[0]}/2`),spec.parameters==="types"){let types=[...new Set(values2.map(value=>playType(value,1)))];item.text=`${name} \xB7 ${types.length}\u79CD`,item.detail=`\u5DF2\u8BB0\u5F55\u724C\u578B ${types.join("\u3001")}`}return item}function badgeTip(item){let description=item.skill?.GetSkillSimplaDescribeInSkillItem?.()||"";return[`<font color="#ffdf8b">${escapeNativeText(item.text)}</font>`,description,item.detail&&escapeNativeText(item.detail)].filter(Boolean).join("<br/>")}function pileBadge(seat,pile){let name=pile.skill===47?"\u6743":pile.skill?names.skill(pile.skill):"\u6280\u80FD\u533A",mark=seat.skillStates.find(entry=>SEAT_MARKS.get(entry.id)?.skill===pile.skill);return{key:`pile-${seat.id}-${pile.skill}`,id:pile.skill,skill:nativeSkill(pile.skill),owner:seat.id,text:`${name}[${pile.cards.length}]`,detail:mark?statusBadge(mark)?.detail:void 0}}function createBadge(root,item){let data={ID:item.id,NeedLayout:!0,Opened:!0,ShowText:escapeNativeText(item.text)},interactive=typeof item.owner=="number"&&pileWindow.available;interactive&&(data.NeedOperate=!0),badgeFactory?.updateSeatState(data);let native=badgeFactory?.seatStateDict.get(data);native&&(badgeFactory.seatStateDict.del(data),interactive||native.offAll(Laya.Event.CLICK),root.addChild(native));let node=native||label(Laya,root,item.text,0,0,42,BADGE_HEIGHT,{size:12,color:"#ffefad",align:"center"}),button,focusRing;return node.name=interactive?"sgs-poker-skill-pile-button":"sgs-poker-readonly-skill-state",interactive&&(data.ClickCallback=()=>{let hint=node.ToolTip;hint&&(node.ToolTip=null,node.ToolTip=hint),pileWindow.open(item.owner,item.id)},node.pokerPileSkill=item.id,node.pokerPileSeat=item.owner,native||(node.mouseEnabled=!0,node.on(Laya.Event.CLICK,node,data.ClickCallback)),keyboardButtons||(keyboardButtons=win.document.createElement("div"),keyboardButtons.style.cssText="position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);pointer-events:none",win.document.body.append(keyboardButtons),scope.add(()=>keyboardButtons.remove())),button=win.document.createElement("button"),button.type="button",button.dataset.sgsPokerSkillPile=`${item.owner}/${item.id}`,focusRing=new Laya.Sprite,focusRing.mouseEnabled=!1,node.addChild(focusRing),button.addEventListener("click",data.ClickCallback),button.addEventListener("focus",()=>focusRing.graphics.drawRect(-1,-1,node.width+2,node.height+2,null,"#f9dc9b",2)),button.addEventListener("blur",()=>focusRing.graphics.clear()),keyboardButtons.append(button)),{node,data,button,native:!!native}}function removeBadge(badge){badge.button?.remove(),badge.native&&(badge.node.ToolTip=null),badge.node.destroy(!0)}function draw(state,seatOrder){let buttons=drawSelfSkills(state,state.seats.find(item=>item.id===seatOrder[0]));return badges.forEach(({root,nodes},index)=>{let seat=state.seats.find(item=>item.id===seatOrder[index]),seatUi=seats[index],avatar=seatUi.seatAvatar;portraitTips[index](seat),root.graphics.clear();let showBadges=avatar&&seat.general&&!state.ended,pileSkills=new Set(seat.skillPiles.map(pile=>pile.skill)),items2=showBadges?[...seat.skillPiles.map(pile=>pileBadge(seat,pile)),...seat.skillStates.filter(mark=>!pileSkills.has(SEAT_MARKS.get(mark.id)?.skill)).map(statusBadge),...seat.skills.map(id=>skillBadge(id,seat.skillUses[id]||0))].filter(Boolean):[],visible2=new Set(items2.map(item=>item.key));for(let[id,badge]of nodes)visible2.has(id)||(removeBadge(badge),nodes.delete(id));if(!items2.length)return;let position=layer.globalToLocal(avatar.localToGlobal(new Laya.Point(0,0))),zoom=seatUi.seatScale||avatar.scaleX||1,insetX=Math.round(20*zoom),insetY=Math.round(25*zoom),width=Math.max(1,seatUi.ScaledWidth-insetX-8),fromBottom=index===0,bottomInset=fromBottom?Math.round(7*zoom):10,heightLimit=seatUi.ScaledHeight-insetY-bottomInset;root.pos(position.x+insetX,position.y+(fromBottom?seatUi.ScaledHeight-bottomInset:insetY));let offset=0;for(let item of items2){let badge=nodes.get(item.key);badge||(badge=createBadge(root,item),nodes.set(item.key,badge));let{node,data}=badge;(badge.text!==item.text||badge.skill!==item.skill||badge.detail!==item.detail)&&(badge.text=item.text,badge.skill=item.skill,badge.detail=item.detail,data.ShowText=escapeNativeText(item.text),badge.native?(node.SetSeatState(seatUi.Seat,data),node.ToolTip=badgeTip(item)):node.text=item.text),badge.native||(node.width=Math.max(42,node.textWidth+12));let scale=Math.min(1,width/node.width);node.scale(scale,scale),node.alpha=item.exhausted?.65:1;let height=node.height*scale;if(node.visible=offset+height<=heightLimit,badge.button){badge.button.hidden=!node.visible;let text=`\u67E5\u770B${seatUi.Seat.General?.CardName||names.general(seat.general)}\u7684${item.text}`;badge.button.textContent!==text&&(badge.button.textContent=text)}if(!node.visible)continue;let y=fromBottom?-offset-height:offset;node.pos(0,y),badge.native||root.graphics.drawRect(0,y,node.width*scale,height,"#211b17df"),offset+=height+BADGE_GAP}}),buttons}function clearVoice(){let current=channel;channel=null,current&&(current.pause(),current.removeAttribute("src"),current.load())}function stopVoice(){voiceQueue.length=0,clearVoice()}function playNextVoice(){if(!channel)for(;voiceQueue.length;){let{url,expires}=voiceQueue.shift();if(expires<now())continue;let volume=voiceVolume(Laya,soundSettings);if(!(volume>0)){stopVoice();return}try{let audio=new win.Audio(url);audio.dataset.sgsPokerVoice="",audio.volume=volume,channel=audio;let advance=()=>{channel===audio&&(clearVoice(),playNextVoice())};audio.addEventListener("ended",advance,{once:!0}),audio.addEventListener("error",advance,{once:!0});try{audio.play()?.catch(advance)}catch{advance()}return}catch{clearVoice()}}}function playVoice(action,slots2){if(typeof win.Audio!="function"||!(voiceVolume(Laya,soundSettings)>0))return;let actor=seats[slots2.indexOf(action.seat)]?.Seat,skill=nativeSkill(action.skill);if(!(!actor||!skill))try{let general=action.general||actor.GeneralId,url=skill.getSkillSoundUrl?.(general,action.skin,action.effect)||skill.GetSoundUrl?.(actor,0,action.effect);if(!url)return;live||stopVoice(),voiceQueue.length===MAX_PENDING_VOICES&&voiceQueue.shift(),voiceQueue.push({url,expires:now()+MAX_VOICE_WAIT_MS}),playNextVoice()}catch{}}function previewGeneral(seat,general,ids2,slots2){let skills=ids2.filter(id=>nativeSkill(id));skills.length&&(stopVoice(),playVoice({seat,general,skin:0,skill:skills[Math.floor(Math.random()*skills.length)]},slots2))}return scope.interval(()=>{if(!channel)return;let volume=voiceVolume(Laya,soundSettings);volume>0?channel.volume=volume:stopVoice()},100),scope.add(()=>{if(stopVoice(),slots.size&&!self.destroyed){let count2=[...slots.values()].filter(({item})=>self.selfSkillItems.includes(item)).length;for(let[id,slot]of slots)removeSelfSkill(id,slot);self.zSkillCount=Math.max(0,self.zSkillCount-count2),self.skillVisible=previousSkillVisibility,self.layoutSkillItems()}if(!layer.destroyed){for(let{nodes}of badges)for(let badge of nodes.values())removeBadge(badge);layer.destroy(!0)}}),{draw,playVoice,previewGeneral,stopVoice}}var WINDOW2="SkillBuQuWindow";function attachNativeSkillPile(win,scope,scene,seats,size,names){let manager=replayPopupManager(scene),available=!!(typeof manager?.GetWindow=="function"&&win.Laya.ClassUtils.getClass(WINDOW2)),state,slots,palette,active2,panel,signature;function closed(name){name===WINDOW2&&(active2=panel=signature=void 0)}function close(){let current=panel,wasOpen=!!(current&&!current.destroyed);return closed(WINDOW2),wasOpen&&current.Close(!0),wasOpen}function getPile(owner,skill){let seat=state?.seats.find(candidate=>candidate.id===owner),pile=seat?.skillPiles.find(candidate=>candidate.skill===skill);if(!pile?.cards.length)return null;let cards=publicSkillPileName(skill)?pile.cards.slice().sort((a,b)=>isFaceUpSkillCard(a)?isFaceUpSkillCard(b)?comparePokerCardsByRank(a,b):-1:isFaceUpSkillCard(b)?1:0):pile.cards;return{seat,cards}}function render({seat,cards},opening){let publicName=publicSkillPileName(active2.skill),skillName=publicName||(active2.skill?names.skill(active2.skill):"\u6280\u80FD\u533A"),general=seats[slots.indexOf(seat.id)]?.Seat?.General?.CardName||names.general(seat.general),exposed=publicName&&cards.filter(isFaceUpSkillCard).length,label2=exposed?exposed===cards.length?"\u660E\u724C":`\uFF0C${exposed}\u5F20\u660E\u724C`:"",title=escapeNativeText(`${general} \xB7 ${skillName}\uFF08${cards.length}\u5F20${label2}\uFF09`),next=JSON.stringify([title,...cards.map(card=>card&&[card.id,card.rank,card.suit,card.wild,card.wildSkill,card.virtual,card.hidden])]);if(next===signature)return;signature=next;let target=panel;function addCard(card){let sprite=pokerCardSprite(win.Laya,card,size,palette);sprite.clear=()=>{sprite.destroyed||sprite.destroy(!0)},target.cardUIList.push(sprite),target.contentSprite.addChild(sprite)}if(opening){let restore=scope.patch(target,"createNormalCard",()=>row=>addCard(row.card));try{window423(scene.ged,WINDOW2,null,{ID:0,OutsidePopWinTitle:()=>title},cards.map(card=>({card})),!1)}finally{restore()}}else target.removeCardUI(),cards.forEach(addCard),target.Title=title,target.layout()}function open(owner,skill){if(!available||scope.closed||state?.ended)return;let pile=getPile(owner,skill);if(!(!pile||active2?.owner===owner&&active2.skill===skill&&panel?.parent)&&(close(),!manager.GetWindowData(WINDOW2)?.parent)){if(panel=manager.GetWindow(WINDOW2,!1),typeof panel?.createNormalCard!="function"||typeof panel.removeCardUI!="function"){panel=void 0;return}active2={owner,skill,perspective:slots[0]},render(pile,!0)}}function draw(next,seatOrder,colors){if(state=next,slots=seatOrder,palette=colors,!active2)return;if(panel.destroyed||!panel.parent){closed(WINDOW2);return}let pile=getPile(active2.owner,active2.skill);next.ended||slots[0]!==active2.perspective||!pile?close():render(pile,!1)}if(available){let receiver={};scene.ged.on("windowClosed",receiver,closed),scope.add(()=>scene.ged.off("windowClosed",receiver,closed)),scope.add(close)}return{available,open,draw,close}}function attachPokerTableInfo(Laya,scope,scene,seats,size,bottomName){let bottomLayer=scene.addChild(new Laya.Sprite),counterLayer=scene.addChild(new Laya.Sprite);bottomLayer.name=bottomName,counterLayer.name="sgs-toolbox-poker-remaining",bottomLayer.mouseEnabled=counterLayer.mouseEnabled=!1,scope.add(()=>{for(let layer of[bottomLayer,counterLayer])layer.destroyed||layer.destroy(!0)});let previous;function draw({bottom,score,rate:rate2,remaining},palette){let topSeats=seats.slice(1).map(seat=>{let origin=scene.globalToLocal(scene.seatContainer.localToGlobal(new Laya.Point(seat.x,seat.y)));return{x:origin.x,right:origin.x+(seat.ScaledWidth||seat.width),y:origin.y}}).filter(seat=>seat.y<124),tableRight=scene.rightView?.visible?scene.rightView.x:scene.width,left={x:77,right:Math.min(tableRight/2,...topSeats.map(seat=>seat.x))-12},right={x:Math.max(tableRight/2,...topSeats.map(seat=>seat.right))+12,right:tableRight-12},span=rect=>rect.right-rect.x,bottomBounds=span(left)>=158||span(left)>=span(right)?left:right,counterBounds=bottomBounds===left?right:left,anchor=span(counterBounds)>=160?counterBounds:bottomBounds,sameCounts=remaining===previous?.remaining||remaining&&previous?.remaining&&RANKS.every(([rank])=>remaining[rank]===previous.remaining[rank]),layout=[left.right,right.x,right.right,size.width,size.height].join(":");if(previous?.layout===layout&&previous.palette===palette&&previous.bottom===bottom&&previous.score===score&&previous.rate===rate2&&sameCounts)return;previous={layout,palette,bottom,score,rate:rate2,remaining};for(let layer of[bottomLayer,counterLayer])layer.graphics.clear(),layer.destroyChildren();let count2=Math.min(bottom.length,54),width=Math.floor(Math.min(span(bottomBounds),172));bottomLayer.visible=(count2>0||score!=null||rate2!=null)&&width>56;let panelHeight=0;if(bottomLayer.visible){let details=[score==null?"":`\u5E95\u5206 ${score}`,rate2==null?"":`\xD7${rate2}`].filter(Boolean),heading=count2||!details.length?["\u5E95\u724C",...details]:details,line=heading.join(" \xB7 "),lines=width-14>=Array.from(line).length*8?[line]:heading,top=lines.length*20+2,cardWidth=Math.min(Math.round(size.width*.5),width-16),cardSize={width:cardWidth,height:Math.round(cardWidth*size.height/size.width)},pitch=count2>1?Math.min(cardWidth+5,(width-cardWidth-16)/(count2-1)):0,start=(width-cardWidth-pitch*(count2-1))/2;panelHeight=count2?top+cardSize.height+7:top,bottomLayer.pos(bottomBounds.x,29),bottomLayer.graphics.drawRect(0,0,width,panelHeight,palette.surface,palette.border,1);for(let[index,text]of lines.entries())label(Laya,bottomLayer,text,7,1+index*20,width-14,20,{size:12,color:palette.accent,align:"center"});for(let i=0;i<count2;i++){let card=pokerCardSprite(Laya,bottom[i],cardSize,palette);card.pos(Math.trunc(start+i*pitch),top+1),bottomLayer.addChild(card)}}let counterWidth=paintRankCounter(Laya,counterLayer,remaining,0,0,span(anchor),palette);counterLayer.remaining=counterWidth?remaining:null,counterLayer.visible=counterWidth>0,counterLayer.pos(anchor===right?right.right-counterWidth:left.x,29+(anchor===bottomBounds&&panelHeight?panelHeight+8:0))}return{bottomLayer,draw}}var HELP_ID="sgs-toolbox-poker-live-keyboard";function attachPokerKeyboard({window:{Laya},document,ui},scope,scene){let canvas=document.querySelector("#layaCanvas")||Laya.Render?.canvas?.source;if(canvas?.tagName!=="CANVAS")return{focus(){},update(){}};let previousTabIndex=canvas.getAttribute("tabindex"),previousDescription=canvas.getAttribute("aria-describedby"),help=document.createElement("div"),announcement=document.createElement("div");help.id=HELP_ID,help.textContent="\u4E09\u56FD\u6597\u5730\u4E3B\u724C\u684C\u3002\u65B9\u5411\u952E\u9009\u62E9\u624B\u724C\u3001\u9009\u9879\u6216\u64CD\u4F5C\uFF0C\u56DE\u8F66\u6216\u7A7A\u683C\u786E\u8BA4\u3002",announcement.setAttribute("aria-live","polite");for(let node of[help,announcement])node.style.cssText="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap",document.body.append(node);let changedTabIndex=canvas.tabIndex<0;changedTabIndex&&(canvas.tabIndex=0);let description=[previousDescription,HELP_ID].filter(Boolean).join(" ");canvas.setAttribute("aria-describedby",description);let outline=scene.addChild(new Laya.Sprite);outline.name="poker-live-focus",outline.mouseEnabled=!1,outline.zOrder=1e4;let targets=[],focused,keyboardMode=!1,entries=()=>[];function refresh(){targets=entries(),targets.some(target=>target.key===focused)||(focused=targets[0]?.key)}function paint(){if(outline.graphics.clear(),!keyboardMode||document.activeElement!==canvas)return;let current=targets.find(target=>target.key===focused);if(!current||current.node.destroyed)return;current.reveal?.();let{node,parent}=current;function at(x,y){return parent?.localToGlobal?parent.localToGlobal(new Laya.Point(node.x+x,node.y+y)):node.localToGlobal?node.localToGlobal(new Laya.Point(x,y)):node.render?.localToGlobal(new Laya.Point(node.renderX+x*node.renderScaleX,node.renderY+y*node.renderScaleY))}let first=at(0,0),last=at(node.width,node.height);if(!first||!last)return;let start=scene.globalToLocal(first),end=scene.globalToLocal(last);outline.graphics.drawRect(start.x-2,start.y-2,end.x-start.x+4,end.y-start.y+4,null,ui.nativeTheme.palette.accent,2),announcement.textContent!==current.title&&(announcement.textContent=current.title)}function focus(key){focused=key,canvas.focus({preventScroll:!0}),keyboardMode=!1,paint()}function clearFocusIndicator(){keyboardMode=!1,paint()}return scope.listen(canvas,"focus",()=>{keyboardMode=canvas.matches(":focus-visible"),paint()}),scope.listen(canvas,"blur",clearFocusIndicator),scope.listen(canvas,"pointerdown",clearFocusIndicator,{capture:!0}),scope.listen(canvas,"keydown",event=>{if(scope.closed||event.altKey||event.ctrlKey||event.metaKey||event.isComposing||(refresh(),!targets.length))return;let index=targets.findIndex(target=>target.key===focused),last=targets.length-1,next,activate2=!1;switch(event.key){case"ArrowLeft":case"ArrowUp":next=index<=0?last:index-1;break;case"ArrowRight":case"ArrowDown":next=index===last?0:index+1;break;case"Home":next=0;break;case"End":next=last;break;case"Enter":case" ":activate2=!event.repeat&&index>=0;break;default:return}event.preventDefault(),event.stopImmediatePropagation(),keyboardMode=!0,next!==void 0&&(focused=targets[next].key),paint(),activate2&&targets[index].invoke()},!0),scope.add(()=>{help.remove(),announcement.remove(),changedTabIndex&&canvas.getAttribute("tabindex")==="0"&&(previousTabIndex===null?canvas.removeAttribute("tabindex"):canvas.setAttribute("tabindex",previousTabIndex)),canvas.getAttribute("aria-describedby")===description&&(previousDescription===null?canvas.removeAttribute("aria-describedby"):canvas.setAttribute("aria-describedby",previousDescription))}),{focus,update(next){entries=next,refresh(),paint()}}}var COUNT_ENDED="COUNT_ENDED";function countdownParts(offer,now){if(!offer||now>=offer.expiresAt)return null;let regular=now<offer.regularUntil,start=regular?offer.startsAt:offer.regularUntil,end=regular?offer.regularUntil:offer.expiresAt;return{duration:(end-start)/1e3,elapsed:Math.max(0,now-start)/1e3,reserve:regular?(offer.expiresAt-end)/1e3:0}}function startNativePokerCountdown(timer,offer,now){let time=countdownParts(offer,now);return!time||typeof timer?.ShowCountdown!="function"?!1:(timer.ShowCountdown(time.duration,time.elapsed,time.reserve,time.reserve),!0)}function attachNativePokerCountdown(scope,self,seats,clockNow){let active2;function stop(){let previous=active2;active2=void 0,previous?.stop()}return scope.add(stop),offer=>{if(active2&&active2.offer===offer){offer.seat===self.Seat.Index&&self.updateCountdownTimerPos?.();return}if(stop(),!offer||offer.kind==="general")return;let now=clockNow();if(offer.seat!==self.Seat.Index){let ui=seats.find(ui2=>ui2.Seat.Index===offer.seat),owner=ui?.otherTopManager,time=countdownParts(offer,now);if(!time||!owner?.countdownTimer||typeof owner.ShowCountdownTimer!="function")return;let seat=ui.Seat,previous=seat.ReserveTime;try{seat.ReserveTime=time.reserve,owner.ShowCountdownTimer(time.duration,"",time.elapsed,!0)}finally{seat.ReserveTime=previous}active2={offer,stop(){owner.countdownTimer?.parent&&owner.HideCountdownTimer()}};return}let timer=self.countdownTimer;if(!timer||timer.parent)return;let addTime=timer.NeedShowAddBtn;if(timer.NeedShowAddBtn=!1,timer.SetSeat(null),active2={offer,stop(){timer.destroyed||(timer.off(COUNT_ENDED,scope,stop),timer.Stop(),timer.removeSelf(),timer.SetSeat(self.Seat),timer.NeedShowAddBtn=addTime)}},!startNativePokerCountdown(timer,offer,now)){stop();return}timer.visible=!0,timer.on(COUNT_ENDED,scope,stop),self.addChildAt(timer,0),self.updateCountdownTimerPos?.()}}var PROP_WINDOW="InteractPropWindow2",PROP_REPLY=20039,PROP_BROADCAST=20649;function usable(button){return button?.visible===!0&&!button.destroyed&&button.enabled!==!1&&button._enabled!==!1&&button.disabled!==!0}function attachClassicPokerInteractions(ctx,scope,scene,input){let{window:win}=ctx,{Laya}=win,context=run=>withClassicPokerContext(win,scene,run),toolbar=read(()=>context(()=>(scene.addGameToolBar?.(),scene.gameToolbar)));if(!toolbar?.trusteeshipBtn)return()=>[];let manager=replayPopupManager(scene),{trusteeshipBtn:trustee,interactPropBtn:props,loseBtn:surrender}=toolbar,seats=scene.seatContainer.seatUIs,container=scene.seatContainer,router=findNativeListenerOwner(scene.ged,["SWITCH_SCENE"],caller=>typeof caller?.SwitchScene=="function"&&"lastScene"in caller),portraits=scene.seatContainer.seatUIs.slice(1).map(ui=>ui.otherTopManager).filter(Boolean),popup,windowScope;function playProp(goodsId,source,targets){if(!router||!container.ReadyInteractProp)return;let origin=router.lastScene;try{router.lastScene=scene,context(()=>container.ReadyInteractProp(goodsId,source,targets))}finally{router.lastScene===scene&&(router.lastScene=origin)}}scene.ged.off("TABLEGAME_INTERACT_PROP_READY",container,container.ReadyInteractProp);function releaseWindow(){windowScope?.dispose(),windowScope=popup=void 0}function close(){let panel=popup;panel&&!panel.destroyed&&panel.Close?.(),releaseWindow()}function openProps(){if(!usable(props)||!input.canUseTableActions()||!manager||!Laya.ClassUtils.getClass(PROP_WINDOW))return;if(popup?.parent){close();return}if(releaseWindow(),manager.GetWindowData(PROP_WINDOW)?.parent)return;let panel=manager.GetWindow(PROP_WINDOW,!1);typeof panel?.onSelect!="function"||typeof panel.UpdateGoodsID!="function"||(popup=panel,windowScope=new ResourceScope,windowScope.patch(panel,"onSelect",original=>function(seat){scope.closed||this!==popup||!this.parent||!(this.goodsId>0)||!input.canUseTableActions()||!portraits.some(portrait=>portrait.seat===seat)||context(()=>original.call(this,seat))}),windowScope.patch(panel,"UpdateGoodsID",original=>function(...args){scope.closed||context(()=>original.apply(this,args))}),context(()=>toolbar.onInteractPropClick()))}let click=Laya.Event.CLICK;if(trustee.name="poker-live-trustee",trustee.ToolTip="\u6258\u7BA1",trustee.off(click,toolbar,toolbar.onTrusteeshipClick),trustee.on(click,scope,input.toggleTrustee),props&&(props.name="poker-live-props",props.ToolTip="\u4E92\u52A8\u9053\u5177",props.off(click,toolbar,toolbar.onInteractPropClick),props.on(click,scope,openProps)),surrender){surrender.name="poker-live-surrender",surrender.ToolTip="\u6295\u964D",surrender.off(click,toolbar,toolbar.onLoseClick);let select=event=>{if(!usable(surrender)||!input.canSurrender())return;let point=toolbar.globalToLocal(new Laya.Point(event.stageX,event.stageY));point.x<surrender.x||point.x>=surrender.x+surrender.width||point.y<surrender.y||point.y>=surrender.y+surrender.height||(event.stopPropagation?.(),input.askSurrender())};toolbar.on(click,scope,select),scope.add(()=>toolbar.off(click,scope,select))}for(let button of[toolbar.openBtn,toolbar.closeBtn,toolbar.privilegeBtn])button&&(button.visible=!1);for(let portrait of portraits){let mask=portrait.overMask;!mask||typeof portrait.sendInteractProp!="function"||(mask.off(Laya.Event.MOUSE_DOWN,portrait,portrait.longPressSendProp),mask.on(Laya.Event.MOUSE_DOWN,scope,()=>{popup?.parent&&popup.goodsId>0&&portrait.oldInteractMaskTex?.visible&&input.canUseTableActions()&&context(()=>portrait.sendInteractProp())}))}let proxy=ctx.game.getServerProxy(),replies=[[PROP_REPLY,({Protocol:data}={})=>{!popup?.parent||data?.Id!==PROP_REPLY||data.model!==175||data.section!==2||!input.canUseTableActions()||(data.result===0?scene.ged.event("TABLEGAME_INTERACT_PROP_SEND"):scene.ged.ShowProtocolError?.(data.Id,data.result))}],[PROP_BROADCAST,({Protocol:data}={})=>{if(data?.Id!==PROP_BROADCAST||!Number.isSafeInteger(data.goodsid)||data.goodsid<=0||!seats.some(ui=>ui.Seat.Index===data.seatid)||!input.isCurrentTable())return;let actual=(Array.isArray(data.seatInfo)&&data.seatInfo.length?data.seatInfo:Array.isArray(data.target)?data.target.map(seatId2=>({seatId:seatId2})):[]).filter(row=>seats.some(ui=>ui.Seat.Index===row?.seatId));actual.length&&playProp(data.goodsid,data.seatid,actual)}]];if(typeof proxy?.AddEventListener=="function"&&typeof proxy.RemoveEventListener=="function")for(let[id,listener]of replies)proxy.AddEventListener(id,scope,listener),scope.add(()=>proxy.RemoveEventListener(id,scope,listener));let closed=name=>{name===PROP_WINDOW&&releaseWindow()};scene.ged.on("windowClosed",scope,closed),scope.add(()=>{scene.ged.off("windowClosed",scope,closed),close()}),toolbar.name="poker-live-toolbar";let ownedProps=props?.visible===!0,toolbarClip=toolbar.scrollRect?.width;return state=>{let available=!state.ended&&input.canUseTableActions();toolbar.visible=!state.ended,!available&&popup&&close(),trustee.selected!==state.trustee&&(trustee.selected=state.trustee),trustee.enabled=available&&!state.trusteePending&&!state.pending;let label2=state.trustee?"\u53D6\u6D88\u6258\u7BA1":"\u6258\u7BA1";trustee.ToolTip!==label2&&(trustee.ToolTip=label2);let buttons=[];if(usable(trustee)&&buttons.push({node:trustee,parent:toolbar,key:trustee.name,title:trustee.ToolTip,invoke:input.toggleTrustee}),props&&ownedProps&&(props.enabled=available,usable(props)&&buttons.push({node:props,parent:toolbar,key:props.name,title:"\u4E92\u52A8\u9053\u5177",invoke:openProps})),surrender){let allowed=available&&input.canSurrender();if(surrender.visible=surrender.enabled=surrender.mouseEnabled=allowed,allowed){let last=ownedProps?props:trustee;surrender.x=last.x+last.width+toolbar.btnGap,buttons.push({node:surrender,parent:toolbar,key:surrender.name,title:"\u6295\u964D",invoke:input.askSurrender})}if(toolbar.scrollRect&&Number.isFinite(toolbarClip)){let width=allowed?Math.max(toolbarClip,surrender.x+surrender.width):toolbarClip;toolbar.scrollRect.width!==width&&(toolbar.scrollRect.width=width,toolbar.scrollRect=toolbar.scrollRect)}}return buttons}}var IN_GAME_MENU=3;function attachClassicPokerProfiles(ctx,scope,scene,seats,tableId,isCurrentTable){let{Laya}=ctx.window,host=findNativeListenerOwner(scene.ged,["SHOW_TEXT_PROMPT","SHOW_COMFIRM_TIPS_EVENT"],caller=>typeof caller?.ShowUserOptMenu=="function"&&typeof caller.HideUserOptMenu=="function"),Button=scene.topMenu?.backBtn?.constructor;if(!host||typeof Button?.prototype?.InitSkin!="function")return{buttons:()=>[],menuButtons:()=>null,closeMenu(){}};let click=Laya.Event.CLICK,openProfile;function currentMenu(){let menu=host.optMenu;return openProfile&&menu?.parent===host&&menu.useType===IN_GAME_MENU&&menu.userId===openProfile.id&&menu.tableId===tableId?menu:null}function closeMenu(){currentMenu()&&(Laya.timer.clear(host,host.addStageClick),host.HideUserOptMenu()),openProfile=void 0}let profiles=seats.flatMap(ui=>{let seat=ui.Seat,owner=ui.otherTopManager,id=seat.PlayerInfo?.ClientId,nickname=seat.PlayerInfo?.Nickname,parent=owner?.textSprite;if(seat.IsSelf||seat.IsRobot||!Number.isSafeInteger(id)||id<=0||!nickname||!parent)return[];let title=nickname,hidden=()=>{let game=ctx.game.getClass("GameContext");return owner.playerNameVisible===!1||game?.IsFilterUserInfo||game?.IsFilterDFMatchUserInfo},node=new Button;node.InitSkin("seat_info_icon","seat_info_icon","seat_info_icon"),node.name=`poker-live-profile-${seat.Index}`,node.ToolTip=title,node.visible=!1,parent.addChild(node);let invoke=()=>{scope.closed||!node.visible||hidden()||!isCurrentTable()||(host.ShowUserOptMenu(node,id,nickname,IN_GAME_MENU,0,null,"",tableId,seat.Index),openProfile={id,hidden})};return node.on(click,scope,invoke),scope.add(()=>{node.destroyed||(node.ToolTip=null,node.destroy())}),[{ui,node,title,key:node.name,invoke,hidden}]});return scope.add(closeMenu),{closeMenu,buttons(){return openProfile?.hidden()&&closeMenu(),profiles.filter(({ui,node,hidden})=>{let flag=ui.figureManager?.currentFigure,anchor=flag?.globalPoint;if(node.visible=!!(anchor&&flag.visible&&!hidden()),!node.visible)return!1;let point=node.parent.globalToLocal(anchor);return node.pos(Math.round(point.x+(flag.width-node.width)/2),Math.round(point.y+flag.height+2)),!0})},menuButtons(){openProfile&&(!isCurrentTable()||openProfile.hidden())&&closeMenu();let menu=currentMenu();return menu?(menu.showBtnList||[]).flatMap((node,index)=>node.visible&&node.mouseEnabled?[{node,parent:menu,key:`poker-live-profile-action-${index}`,title:node.label,invoke:()=>node.event(click,[node])}]:[]):null}}}var RESULT_WINDOW="GameResultWindow",RESULT_LOAD_TIMEOUT_MS=6e3,RESULT_DISPLAY_MS=4e3;function attachClassicPokerSettlement(ctx,scope,scene,leave,repaint){let manager=replayPopupManager(scene),{window:win}=ctx,context=run=>withClassicPokerContext(win,scene,run),panel,windowScope,shown=!1,ready=!1,loading=!1,finished=!1,isReady=()=>!!(ready&&panel?.parent&&!panel.destroyed&&panel.visible!==!1);function close(){loading=ready=!1;try{panel&&!panel.destroyed&&panel.Close()}finally{windowScope?.dispose(),panel=windowScope=void 0}}function fail(error){win.console?.warn("\u4E09\u56FD\u6597\u5730\u4E3B\u539F\u751F\u7ED3\u7B97\u7A97\u53E3",error),finish()}function finish(){if(!(finished||scope.closed)){finished=!0;try{close()}catch(error){win.console?.warn("\u4E09\u56FD\u6597\u5730\u4E3B\u539F\u751F\u7ED3\u7B97\u7A97\u53E3",error)}finally{scope.timeout(leave,0)}}}scope.add(close);function open({protocol,raw,beans},selfSeat){let Message=ctx.game.getClass("MsgGameOver"),result;if(Message&&protocol instanceof Message&&protocol.Players?.length?result=Object.create(protocol):typeof Message?.prototype?.pbToOldProtocol=="function"&&raw&&(result=new Message,context(()=>result.pbToOldProtocol(raw))),!result?.Players?.length||manager.GetWindowData(RESULT_WINDOW)?.parent)return;result.ModeType||=175,result.GoupID||=2;let own=result.Players.find(row=>row.SeatID===selfSeat);if(!own)return;result.SelfResult=Object.create(own,{IsFirstWin:{value:!1}}),result.Players=[result.SelfResult],result.Count=1;let window=manager.GetWindow(RESULT_WINDOW,!1);if(!(typeof window?.enterWindow!="function"||typeof window?.laterClose!="function")){panel=window,windowScope=new ResourceScope,loading=!0,windowScope.patch(panel,"enterWindow",original=>function(...args){if(!scope.closed){loading=!1;try{context(()=>Reflect.apply(original,this,args));let history=this.showZhanjiTxt,hitArea=history?.parent===this&&this.getChildAt(this.getChildIndex(history)-1);for(let node of[this.generalBattleShareBtn,history,hitArea&&hitArea.x===history.x&&hitArea.y===history.y?hitArea:null])node?.visible&&(node.visible=!1,windowScope.add(()=>{node.destroyed||(node.visible=!0)}));ready=!!this.myResultData,ready&&(windowScope.timeout(finish,RESULT_DISPLAY_MS),repaint())}catch(error){fail(error)}}});for(let method of["UpdateGeneralExpInfo","updateWinStreakTips","InitLianShengUI","updateGeneralBattleShareBtn"])typeof panel[method]=="function"&&windowScope.patch(panel,method,()=>()=>{});windowScope.patch(panel,"showRewardInfo",original=>function(...args){if(beans==null||beans===0||!Message.GAME_MODEL_DDZ)return;this.gameResult=Object.create(result,{GameModel:{value:Message.GAME_MODEL_DDZ},IsDDZ:{value:!1},MatchType:{value:0}});try{Reflect.apply(original,this,args)}finally{this.gameResult=result}let row=this.resultItems.find(item=>item.TitleTxt==="\u79EF\u5206");for(let item of this.resultItems.splice(0))item!==row&&this.contentSprite.removeDrawChild(item);row&&(row.SetCustomInfo(beans>0?"\u5730\u4E3B\u8C46":"\u6B22\u4E50\u8C46",beans>0?`+${beans}`:String(beans)),row.addTxt.text="",this.resultItems.push(row),this.layoutItems())}),windowScope.patch(panel,"Close",original=>function(...args){let dismiss=(ready||loading)&&!scope.closed&&this===panel;dismiss&&(loading=ready=!1);try{return Reflect.apply(original,this,args)}finally{dismiss&&(windowScope.dispose(),panel=windowScope=void 0,finish())}}),windowScope.patch(panel,"laterClose",()=>function(){this.Close()}),window423(scene.ged,RESULT_WINDOW,result)}}return{show(settlement,selfSeat){if(!(!settlement||shown)&&(shown=!0,scope.timeout(()=>{ready||finish()},RESULT_LOAD_TIMEOUT_MS),!(!manager||!win.Laya.ClassUtils?.getClass?.(RESULT_WINDOW))))try{open(settlement,selfSeat)}catch(error){fail(error)}},isReady,isPresent:()=>!!(panel&&!panel.destroyed&&(loading||isReady()))}}var ONLINE_STATE=600,TRUSTEE=2;function attachPokerTrusteeOverlay(win,scope,scene,input){let self=scene.SelfSeatUi,click=win.Laya.Event.CLICK,panel,showing=!1,width,height,update=value=>withClassicPokerContext(win,scene,()=>{self.updateSeatState?.({ID:ONLINE_STATE,Value:value,NeedLayout:!0})});return scope.add(()=>{panel&&!panel.destroyed&&(panel.cancelBtn?.off(click,scope,input.toggleTrustee),panel.destroy(!0))}),state=>{let visible2=state.trustee&&!state.ended;if(visible2!==showing&&(showing=visible2,update(visible2?TRUSTEE:0),visible2&&!panel&&self.cancelTrusteeShip?.cancelBtn)){panel=self.cancelTrusteeShip,panel.name="poker-live-trustee-overlay";let{cancelBtn}=panel;cancelBtn.name="poker-live-cancel-trustee",cancelKey423(panel)&&(cancelBtn.off(click,panel,panel[cancelKey423(panel)]),cancelBtn.on(click,scope,input.toggleTrustee))}if(!visible2||!panel?.parent)return null;(width!==scene.width||height!==self.height)&&(width=scene.width,height=self.height,withClassicPokerContext(win,scene,()=>panel.OnStageResize()),panel.y=self.height-panel.height);let node=panel.cancelBtn;return node.enabled=!state.trusteePending&&input.canUseTableActions(),node.enabled?{node,parent:panel,key:node.name,title:"\u53D6\u6D88\u6258\u7BA1",invoke:input.toggleTrustee}:null}}var ids=(value,separator)=>String(value??"").split(separator).map(Number).filter(Number.isSafeInteger);function pokerQuickVoiceConfig(source){let config=source?.root??source;if(!Array.isArray(config?.heromusic)||!config.heromusic.length)return null;let aliases=config.abbreviation?.field??config.abbreviation,fields2=new Map((Array.isArray(aliases)?aliases:[]).filter(row=>row?.Long&&row.Short).map(row=>[row.Long,row.Short])),get=(row,key)=>row?.[key]??row?.[fields2.get(key)],byGeneral=new Map;for(let row of config.heromusic)for(let general of ids(get(row,"CardID"),","))general<=0||(byGeneral.has(general)||byGeneral.set(general,[]),byGeneral.get(general).push(row));return{skillLines(general,skill,skin,style,defaultSkin){let rows=(byGeneral.get(general)??[]).filter(row2=>ids(get(row2,"skillID"),",").includes(skill)),find=(skinId,skinStyle)=>rows.find(row2=>(Number(get(row2,"SkinStyle"))||0)===skinStyle&&ids(get(row2,"skinID")??"-1",";").includes(skinId)),worn=skin>0&&(find(skin,style)||find(skin,0)),row=worn||find(defaultSkin,0)||find(-1,0);if(!row)return[];let voiceSkin=worn?skin:0,voiceStyle=worn&&Number(get(row,"SkinStyle"))||0,numbers2=[1,2,3,4,5,6],clips=numbers2.map(index=>get(row,`resources${index}`)).filter(Boolean);return numbers2.map(index=>get(row,`ResourcesWord${index}`)).filter(Boolean).flatMap((word,index)=>typeof word=="string"&&clips[index]?[{id:`${general}_${voiceSkin}_${skill}_${voiceStyle};${index}`,word:word.replaceAll("|","")}]:[])}}}var QUICK_CHAT="CHAT_QUICK_CHAT",QUICK_CHAT_SENT="CHAT_LATEST_QUICK_MSG_CHANGED",TABLE_CHANNEL=2,OWN_ECHO_TIMEOUT=8e3,QUICK_CHAT_NOTICES=[20691,160061],QUICK_CHAT_EVENTS=[...QUICK_CHAT_NOTICES,"decodeSSCQuickChatmsgNtf","SSCQuickChatmsgNtf"],VOICE_CONFIG="sys_h5_music",VOICE_RETRY_DELAY=3e3,SKILL_CHAT_KEY=/^\d+_\d+_\d+_\d+;[0-5](?:;2)?$/,PRESET_SOUND_TEXT=new Map([[405,"\u80FD\u4E0D\u80FD\u5FEB\u4E00\u70B9\u513F\u5440\uFF0C\u5175\u8D35\u795E\u901F\u554A"],[423,"\u6CE8\u610F\u6211\u7684\u624B\u724C"]]);function attachPokerQuickChat(ctx,scope,scene,input,soundSettings){let{window:win}=ctx,{Laya}=win,chat=scene.chatViewUI,button=chat?.superFaceBtn;if(!button||!chat.bottomButtonBar||typeof chat.showBigFaceUI!="function"||typeof chat.sendQuickChat!="function")return{draw:()=>[],buttons:()=>null};let router=findNativeListenerOwner(scene.ged,["SWITCH_SCENE"],caller=>typeof caller?.SwitchScene=="function"&&"lastScene"in caller),hasChatAudio=manager=>typeof manager?.checkPlayChatFast=="function"&&typeof manager.on=="function"&&typeof manager.off=="function",chatManager=ctx.native.manager?.("ChatManager","SSCQuickChatmsgNtf",hasChatAudio)||findNativeListenerOwner(scene.proxy,QUICK_CHAT_EVENTS,hasChatAudio),playChat=chatManager?.checkPlayChatFast,QuickChat=chatManager?.constructor,click=Laya.Event.CLICK,send=chat.sendQuickChat,receive=chat.onChatMsg,composeAndOtherChannels=[chat.chatInput,chat.sendBtn,chat.faceBtn,chat.rescriptBtn,chat.tipView,chat.allChatBtn,chat.sysChatBtn,chat.guidChatBtn,chat.privateChatBtn,chat.roomCampChatBtn],rows=new Map,skillRows=new Map,admitted=new WeakSet,localVoices=new Map,selfName=()=>scene.SelfSeatUi?.Seat?.PlayerInfo?.Nickname,now=()=>win.performance.now(),panel,sending,available=!1,receivingSkill,voiceConfig,voicePending=!1,retryVoicesAt=0,self,voiceKey;function hideCompose(){for(let node of composeAndOtherChannels)node&&(node.visible=node.mouseEnabled=!1)}function native(run){if(!router)return withClassicPokerContext(win,scene,run);let previous=router.lastScene;try{return router.lastScene=scene,withClassicPokerContext(win,scene,run)}finally{router.lastScene===scene&&(router.lastScene=previous)}}function select(id,kind=1,skillId=""){if(!available||!panel?.visible||sending||!input.canUseTableActions())return;if(kind===2&&skillRows.has(skillId)){native(()=>send.call(chat,0,2,skillId));return}if(kind!==1||skillId||!rows.has(Number(id)))return;let request=sending={id:Number(id),sent:!1,echoed:!1};try{native(()=>send.call(chat,request.id,1,""))}finally{sending=void 0}if(request.sent&&!request.echoed&&playPreset(rows.get(request.id),selfName())){let previous=localVoices.get(request.id),count2=previous?.expires>now()?previous.count+1:1;localVoices.set(request.id,{count:count2,expires:now()+OWN_ECHO_TIMEOUT})}}let audioEnabled=()=>!Laya.SoundManager?.muted&&!Laya.SoundManager?.soundMuted&&!soundSettings?.MainClose&&!soundSettings?.CloseFast&&!(soundSettings?.MainVol<=0);function playPreset(row,name){if(scope.closed||!name||!playChat||!input.isCurrentTable()||!audioEnabled())return!1;let text=PRESET_SOUND_TEXT.get(Number(row.Data.id))??row.Data.text,data={Channel:TABLE_CHANNEL,SpokerMan:name,chatMsg:text},play=()=>read(()=>(playChat.call(chatManager,data),!0))===!0;if(!(soundSettings?.ChatFastType===0&&soundSettings.CloseFast===!1))return play();let property=Object.getOwnPropertyDescriptor(soundSettings,"ChatFastType");if(property?.configurable===!1||!property&&!Object.isExtensible(soundSettings))return!1;Object.defineProperty(soundSettings,"ChatFastType",{configurable:!0,value:1});try{return play()}finally{property?Object.defineProperty(soundSettings,"ChatFastType",property):delete soundSettings.ChatFastType}}function preset(data){return!available||!input.isCurrentTable()||!data?.IsQuickChatMsg||data.QuickChatKind!==1||data.Channel!==TABLE_CHANNEL||data.IsResume||!input.isTableSpeaker(data.SpokerMan)||!prepare()?null:rows.get(data.QuickChatId)}function playIncoming(data){let row=preset(data);if(row){if(data.SpokerMan===selfName()){let id=data.QuickChatId,echo=localVoices.get(id);if(echo&&echo.expires>now()){--echo.count===0&&localVoices.delete(id);return}localVoices.delete(id),sending?.id===id&&(sending.echoed=!0)}playPreset(row,data.SpokerMan)}}function prepare(){return panel?rows.size>0||skillRows.size>0:(native(()=>chat.showBigFaceUI()),panel=chat.fastViewUI,panel?(chat.hideBigFace(),Laya.timer.clear(chat,chat.addStageClick),panel.off(QUICK_CHAT,chat,send),panel.on(QUICK_CHAT,scope,select),panel.name="poker-live-quick-chat",refreshSkillRows(),rows.size>0||skillRows.size>0):!1)}function refreshSkillRows(){if(!panel)return;let model=scene.SelfSeatUi?.Seat,general=self?.generalId,skillIds=self?.skillIds||[],skin=model?.SkinID||self?.skin||0,style=model?.DySkinType||0,defaultSkin=soundSettings?.SoundFileName==="Sound"?-2:-1,key=`${general}/${skin}/${style}/${defaultSkin}/${skillIds.join(",")}/${!!voiceConfig}`;if(key===voiceKey)return;if(voiceKey=key,voiceConfig&&typeof panel.UpdateUIInGameData=="function"&&typeof QuickChat?.GetFastPhrases=="function"){let lines=skillIds.flatMap(id=>{let skill=pokerSkill(ctx,id);return!skill||skill.IsHideOnSeat?[]:voiceConfig.skillLines(general,id,skin,style,defaultSkin).map(line=>({id:line.id,word:escapeNativeText(`[${skill.Name}]${line.word}`)}))}),restore=scope.patch(QuickChat,"GetFastPhrases",original=>function(...args){let stock=Reflect.apply(original,this,args)||[],seen=new Set(lines.map(line=>line.id));return[...lines,...stock.filter(row=>!seen.has(row?.id))]});try{native(()=>panel.UpdateUIInGameData())}finally{restore()}}rows.clear(),skillRows.clear();let list=panel.panel;for(let i=0;i<list.numChildren;i++){let row=list.getChildAt(i);if(row?.IsSkill&&SKILL_CHAT_KEY.test(row.SKillItemID)&&row.Data?.text&&row.SKillItemID.startsWith(general+"_")&&skillIds.includes(Number(row.SKillItemID.split("_")[2]?.split(";")[0]))){row.name=`poker-live-skill-phrase-${row.SKillItemID.replace(";","-")}`,row.y=(rows.size+skillRows.size)*21,skillRows.set(row.SKillItemID,row);continue}let id=Number(row?.Data?.id);if(row?.IsSkill||!Number.isSafeInteger(id)||id<=0||!row.Data.text){row&&(row.visible=!1);continue}row.name=`poker-live-phrase-${id}`,row.y=(rows.size+skillRows.size)*21,rows.set(id,row)}list.UpdateDrawContent()}function requestVoices(){if(voiceConfig||voicePending||!self?.skillIds?.length||now()<retryVoicesAt)return;let apply=config=>{scope.closed||!config||(voiceConfig=config,refreshSkillRows())},cached=pokerQuickVoiceConfig(read(()=>ctx.game.getConfigData?.(VOICE_CONFIG)));if(cached){apply(cached);return}voicePending=!0,Promise.resolve(read(()=>ctx.game.loadConfigData?.(VOICE_CONFIG,{signal:scope.signal}))).then(config=>apply(pokerQuickVoiceConfig(config))).catch(()=>{}).finally(()=>{voicePending=!1,retryVoicesAt=now()+VOICE_RETRY_DELAY})}function phraseTarget(node,invoke){return{node,key:node.name,title:node.Data.text,invoke,reveal(){let list=panel?.panel,bar=list?.vScrollBar;bar&&(node.y<bar.value||node.y+node.height>bar.value+list.height)&&(bar.value=Math.min(bar.max,node.y))}}}function toggle(){!available||!input.canUseTableActions()||!prepare()||(requestVoices(),panel.pos(Math.max(0,chat.width-panel.width-2),Math.min(-4,chat.height-panel.height-24)),panel.visible=!panel.visible)}function outside(event){if(panel?.visible){for(let node=event.target;node;node=node.parent)if(node===chat)return;panel.visible=!1}}chat.RemoveEventListener?.();let resume=scope.patch(chat,"onChatMsg",()=>function(channel,data){if(!(data?.IsQuickChatMsg&&data.QuickChatKind===2&&data.Channel===TABLE_CHANNEL&&receivingSkill&&data.SpokerMan===receivingSkill)&&!preset(data))return;let entry=Object.create(data,{IsQuickChatMsg:{value:!1}});admitted.add(entry),receive.call(this,channel,entry)});if(chatManager){let sent=()=>{sending&&chatManager.LatestQuickMsgIds?.at(-1)===sending.id&&(sending.sent=!0)};chatManager.on(QUICK_CHAT_SENT,scope,sent),scope.add(()=>chatManager.off(QUICK_CHAT_SENT,scope,sent)),scope.patch(chatManager,"checkPlayChatFast",original=>function(data){if(this!==chatManager||!input.isCurrentTable())return original.call(this,data);playIncoming(data)});let stock=chatManager.quickChatMsgNtf,proxy=chatManager.proxy;if(typeof stock=="function"&&proxy?.AddEventListener&&proxy.RemoveEventListener){scope.patch(chatManager,"quickChatMsgNtf",original=>function(event){let protocol=event?.Protocol,data=protocol?.Data?.ProtoObj??protocol;if(this!==chatManager||!input.isCurrentTable()||data?.id_kind!==2)return original.call(this,event);if(!available||data.IsResume||protocol.IsResume||!SKILL_CHAT_KEY.test(data.id_str)||!input.isTableSpeaker(data.spokesman))return;receivingSkill=data.spokesman;let mute=!audioEnabled()&&typeof Laya.SoundManager?.playSound=="function"?scope.patch(Laya.SoundManager,"playSound",()=>()=>null):null;try{return original.call(this,event)}finally{mute?.(),receivingSkill=void 0}});let handler=chatManager.quickChatMsgNtf;for(let id of QUICK_CHAT_NOTICES)proxy.RemoveEventListener(id,chatManager,stock),proxy.AddEventListener(id,chatManager,handler),scope.add(()=>{proxy.RemoveEventListener(id,chatManager,handler),proxy.AddEventListener(id,chatManager,stock)})}}return scope.patch(chat,"onChatUpdateMsg",()=>()=>{}),scope.patch(chat,"getHtmlBase",original=>function(data){return admitted.has(data)?original.call(this,data):null}),scope.patch(chat,"showSuperZhaoLing",()=>()=>{}),chat.superZhaolingUI&&(Laya.timer.clear(chat,chat.hideSuperZhaoLing),chat.hideSuperZhaoLing()),typeof chat.sendHandler=="function"&&scope.patch(chat,"sendHandler",()=>()=>{}),chat.ClearChatItem?.(),hideCompose(),chat.visible=!0,chat.AddEventListener?.(),button.off(click,chat,chat.showBigFaceUI),button.name="poker-live-chat",button.ToolTip="\u5FEB\u6377\u804A\u5929",button.on(click,scope,toggle),Laya.stage.on(click,scope,outside),scope.add(()=>{Laya.stage.off(click,scope,outside),chat.RemoveEventListener?.(),resume(),panel&&(panel.off(QUICK_CHAT,scope,select),panel.visible=!1)}),{draw(state){return hideCompose(),self=state.seats.find(seat=>seat.id===state.selfSeat),requestVoices(),refreshSkillRows(),available=!state.ended&&input.canUseTableActions(),button.visible=available,panel&&!available&&(panel.visible=!1),available?[{node:button,parent:chat.bottomButtonBar,key:button.name,title:"\u5FEB\u6377\u804A\u5929",invoke:toggle}]:[]},buttons(){if(!panel?.visible)return null;let items2=[...skillRows].map(([id,node])=>phraseTarget(node,()=>select(0,2,id)));return items2.push(...[...rows].map(([id,node])=>phraseTarget(node,()=>select(id)))),[...items2,{node:button,parent:chat.bottomButtonBar,key:button.name,title:"\u5173\u95ED\u5FEB\u6377\u804A\u5929",invoke:toggle}]}}}var WINDOW3="InteractPropWindow",TOOLBAR_WINDOW="InteractPropWindow2";function attachPokerQuickProps(ctx,scope,scene,input){let{window:win}=ctx,manager=replayPopupManager(scene);if(!manager||!scene.ged?.on)return{draw(){},buttons:()=>null,close(){}};let context=run=>withClassicPokerContext(win,scene,run),{CLICK,MOUSE_DOWN}=win.Laya.Event,available,panel,popupScope,entries=[];function release(){popupScope?.dispose(),panel=popupScope=void 0,entries=[]}function close(){panel&&!panel.destroyed&&panel.Close?.(),release()}function open(ui){if(!available||!input.canUseTableActions()||!manager||ui.Seat.IsSelf||!ui.Seat.GeneralId||manager.GetWindowData(TOOLBAR_WINDOW)?.parent||!win.Laya.ClassUtils?.getClass?.(WINDOW3))return;if(panel){close();return}if(manager.GetWindowData(WINDOW3)?.parent)return;if(panel=manager.GetWindow(WINDOW3,!1),typeof panel?.enterWindow!="function"){release();return}popupScope=new ResourceScope;let previousLayer=Object.getOwnPropertyDescriptor(panel,"ParentLayerInstance");Object.defineProperty(panel,"ParentLayerInstance",{configurable:!0,get:()=>scene});let owned=panel;popupScope.add(()=>{previousLayer?Object.defineProperty(owned,"ParentLayerInstance",previousLayer):delete owned.ParentLayerInstance}),popupScope.timeout(()=>{panel&&!entries.length&&close()},6e3),popupScope.patch(panel,"enterWindow",original=>function(...args){if(!available||!input.canUseTableActions()){close();return}if(context(()=>Reflect.apply(original,this,args)),entries=(this.items||[]).flatMap((node,index)=>{let title=node.goods?.showName;if(!node.visible||!title||typeof node.OnClick!="function")return[];let send=node.OnClick,invoke=()=>{panel?.parent&&node.visible&&available&&input.canUseTableActions()&&context(()=>send.call(node))};return node.off(CLICK,node,send),node.off(MOUSE_DOWN,node,node.longPressSendProp),node.name=`poker-live-quick-prop-${index}`,node.ToolTip=title,node.on(CLICK,popupScope,invoke),[{node,key:node.name,title,invoke}]}),!entries.length){close();return}let{width,height}=this.panelBg;this.size(width,height),this.mouseEnabled=this.contentSprite.mouseEnabled=this.panel.mouseEnabled=!0,this.zOrder=1e3;let at=scene.globalToLocal(ui.seatAvatar.localToGlobal(new win.Laya.Point(0,0))),beside=at.x+ui.ScaledWidth+6,right=scene.rightView?.visible?scene.rightView.x:scene.width,above=ui.DisplayLocation==="Top",y=Math.min(scene.height-height-24,at.y+(above?64:Math.max(0,ui.ScaledHeight-height)/2));this.pos(beside+width<=right?beside:Math.max(0,at.x-width-6),Math.max(28,y))}),context(()=>window423(scene.ged,WINDOW3,ui))}let container=scene.seatContainer,opponents=container.seatUIs.slice(1);for(let ui of opponents){let portrait=ui.otherTopManager;typeof portrait?.onClickOverMask=="function"&&portrait.overMask?.off(CLICK,portrait,portrait.onClickOverMask)}let onPortraitClick=event=>{if(!available)return;let node=event.target;for(;node&&node!==container;){if(node.name?.startsWith("poker-live-profile-"))return;node=node.parent}if(node!==container)return;let target=opponents.find(({seatAvatar})=>{let point=seatAvatar?.globalToLocal(new win.Laya.Point(event.stageX,event.stageY));return seatAvatar?.visible&&point&&point.x>=0&&point.x<seatAvatar.width&&point.y>=0&&point.y<seatAvatar.height});target&&(event.stopPropagation(),open(target))};container.on(CLICK,scope,onPortraitClick),scope.add(()=>container.off(CLICK,scope,onPortraitClick));let closed=name=>{name===WINDOW3&&release()};return scene.ged.on("windowClosed",scope,closed),scope.add(()=>{scene.ged.off("windowClosed",scope,closed),close()}),{close,draw(state){available=!state.ended&&!state.pending&&!state.decision&&state.phase>=201&&state.turnSeat!==state.selfSeat&&input.canUseTableActions(),!available&&panel&&close()},buttons:()=>panel?.parent&&panel.visible?entries:null}}var SKINS="ChangeSkinWindow";function attachPokerSkins(ctx,scope,scene,input){let{window:win}=ctx,owner=scene.SelfSeatUi.otherTopManager,manager=replayPopupManager(scene),getSkins=()=>ctx.native.manager?.("GeneralSkinManager","ClientGeneralSkinRep",candidate=>typeof candidate?.GetSelfUsingSkinID=="function"),event=win.Laya.Event.CLICK,savedInTable=new Map,button,general,available,panel,windowScope,context=run=>withClassicPokerContext(win,scene,run);for(let ui of scene.seatContainer.seatUIs){let avatar=ui.seatAvatar;typeof avatar?.SetGeneralCard=="function"&&scope.patch(avatar,"SetGeneralCard",stock=>function(card,skin,...args){let seat=ui.Seat;return skin||!card||card!==seat?.General||!(seat.SkinID>0)?stock.call(this,card,skin,...args):context(()=>{let result=stock.call(this,card,seat.SkinID,...args);return card.IsDynamic&&ui.General_SkinChanged?.(null),result})})}function release(){windowScope?.dispose(),windowScope=panel=void 0}function close(){panel&&!panel.destroyed&&panel.Close(),release()}function open(id){if(!id||!available||!input.canUseTableActions()||panel||manager?.GetWindowData(SKINS)?.parent||!win.Laya.ClassUtils?.getClass?.(SKINS))return;let popup=manager?.GetWindow(SKINS,!1);typeof popup?.enterWindow=="function"&&(panel=popup,windowScope=new ResourceScope,windowScope.timeout(()=>{popup.parent||close()},6e3),windowScope.patch(popup,"enterWindow",original=>function(...args){if(!available||!input.canUseTableActions()){close();return}let view=this.selectView;return typeof view?.initUsingSKinID=="function"&&windowScope.patch(view,"initUsingSKinID",stock=>function(general2){stock.call(this,general2);let seat=scene.SelfSeatUi.Seat;seat?.GeneralId===general2&&seat.SkinID>=0&&(this.usingSkinID=seat.SkinID)}),typeof view?.closeSelectSure=="function"&&windowScope.patch(view,"closeSelectSure",stock=>function(...args2){if(input.canUseTableActions())return this.clickCheck&&input.expectSkin?.(id,this.closeSelectSkinId),context(()=>stock.apply(this,args2))}),context(()=>original.apply(this,args))}),context(()=>window423(scene.ged,SKINS,id)))}let openSeatSkin=()=>{button?.visible&&open(owner.seat?.GeneralId)},closed=name=>{name===SKINS&&release()};return scene.ged?.on?.("windowClosed",scope,closed),scope.add(()=>{scene.ged?.off?.("windowClosed",scope,closed),close(),button?.off(event,scope,openSeatSkin)}),{open,hasSkin:id=>getSkins()?.HasCanUseGeneralSkin?.(id),saved(id){if(savedInTable.has(id))return savedInTable.get(id);let skins=getSkins(),skin=skins?.GetSelfUsingSkinID(id)||0,dynamic=skin>0&&skins.GetSkinListBySkinID?.(skin)?.some(item=>item.IsUpgrade>0&&item.IsUseStatic<=0),saved={id:skin,dynamic:!!dynamic,type:1};return skin>0&&savedInTable.set(id,saved),saved},draw(state){let allowed=!state.decision||state.decision.kind==="bid"||state.decision.kind==="general";available=!state.ended&&allowed&&input.canUseTableActions();let id=owner?.seat?.GeneralId;return available&&id&&general!==id&&(general=id,owner.skinBtn&&(owner.skinBtn.visible=!1),context(()=>owner.OnSomeTextureOver?.())),owner?.skinBtn&&owner.skinBtn!==button&&(button?.off(event,scope,openSeatSkin),button=owner.skinBtn,button.off(event,owner,owner.onSKinClick),button.on(event,scope,openSeatSkin),button.name="poker-live-skins",button.ToolTip="\u6362\u80A4"),!available&&panel&&close(),available&&id&&button?.visible?{node:button,parent:owner,key:button.name,title:"\u6362\u80A4",invoke:openSeatSkin}:null}}}var read2=fn=>{try{return fn()}catch{return}};function nativeSeatOccupied(ui){let seat=nativeSeat(ui);return read2(()=>seat.IsFull)!==!1}function nativeSeat(ui){return read2(()=>ui.Seat)??read2(()=>ui.seat)??read2(()=>ui.cardContainer.Seat)??read2(()=>ui.cardContainer.seat)??null}function nativeSeatId(ui){let seat=nativeSeat(ui);for(let value of[read2(()=>seat.index),read2(()=>seat.Index),read2(()=>seat.SeatID),read2(()=>seat.ID),read2(()=>ui.seatID),read2(()=>ui.seatId)]){if(value==null||value===""||typeof value=="boolean")continue;let id=Number(value);if(Number.isInteger(id)&&id>=0&&id<255)return id}}var CARD_MINIATURE_STYLES=`
.sgs-card-chip.sgs-card-mini{position:relative;display:inline-grid;grid-template-rows:1fr 1fr;align-items:stretch;gap:0;flex:0 0 auto;width:40px;height:58px;padding:0;border:1px solid #988568;border-radius:4px;background:linear-gradient(135deg,#fff9e9,#e4d5b9);color:#252018;box-shadow:0 1px 3px #0005;line-height:1.1;white-space:nowrap;overflow:hidden;vertical-align:middle}
.sgs-card-mini .sgs-card-suit{display:flex;align-items:center;justify-content:center;min-width:0;border-bottom:1px solid #aa906845;font:700 16px/1 Georgia,"Microsoft YaHei",serif;color:#252018;letter-spacing:0}
.sgs-card-mini .sgs-card-name{display:flex;align-items:center;justify-content:center;min-width:0;max-width:none;writing-mode:horizontal-tb;font:700 16px/1 "Microsoft YaHei",sans-serif;letter-spacing:0;overflow:hidden;text-overflow:clip}
.sgs-card-mini.is-possible{border-style:dashed;background:#d1d3d5;color:#555b63;filter:grayscale(1);grid-template-rows:minmax(0,1fr) minmax(0,1fr) auto}.sgs-card-mini.is-possible .sgs-card-suit,.sgs-card-mini.is-possible .sgs-card-name{font-size:14px}.sgs-card-certainty{display:block;text-align:center;font-size:10px;line-height:11px;padding-bottom:1px;color:inherit}.sgs-card-mini.is-red .sgs-card-suit{color:#b72a24}
`,CARD_SUITS={1:"\u2665",2:"\u2666",3:"\u2660",4:"\u2663"},POKER_SUITS=[0,3,1,4,2];function colorCardRank(label2,suit,fourColors){fourColors&&(suit===2&&(label2.style.color="#89bdf5"),suit===4&&(label2.style.color="#8ac8a7"))}function createCardMiniature(document,{id,suit,rank,name,description,possible,compact,fourColors}){let chip=document.createElement("span");chip.className="sgs-card-chip sgs-card-mini",possible&&chip.classList.add("is-possible"),compact&&chip.classList.add("is-compact"),(suit===1||suit===2)&&chip.classList.add("is-red"),chip.dataset.cardId=String(id),chip.title=description,chip.setAttribute("aria-label",description);let rankLabel=document.createElement("span");rankLabel.className="sgs-card-suit",rankLabel.textContent=rank,colorCardRank(rankLabel,suit,fourColors);let nameLabel=document.createElement("span");return nameLabel.className="sgs-card-name",nameLabel.textContent=name,chip.append(rankLabel,nameLabel),chip}function pokerRevealedHand({document,settings},ui,seatId2,cards){if(!cards?.length)return null;let fourColors=settings.get("fourColors",!1),labels=settings.get("labels",!0),name=nativeSeat(ui)?.General?.CardName||`${seatId2+1}\u53F7\u5EA7`;return{count:cards.length,label:`${name}\u5DF2\u77E5\u624B\u724C\uFF0C${cards.length} \u5F20`,signature:JSON.stringify([fourColors,labels,cards]),render:()=>cards.map(({id,suit,face,source})=>{let displaySuit=POKER_SUITS[suit],rank=`${CARD_SUITS[displaySuit]||""}${face}`,chip=createCardMiniature(document,{id,suit:displaySuit,rank,name:source,description:`${rank} \xB7 ${source}`,compact:!0,fourColors});return chip.classList.toggle("has-only-rank",!labels),chip})}}var CARD_OVERLAY_STYLES='.sgs-cards-overlay{position:fixed;inset:0;z-index:2147482900;pointer-events:none;font:12px/1.4 var(--sgs-font,"Microsoft YaHei",sans-serif);color:var(--sgs-text,#eee3cc)}',SEAT_REVEAL_STYLES=`
.sgs-card-seat-layer{position:absolute;inset:0;pointer-events:none}.sgs-card-seat-reveal{position:absolute}
.sgs-card-seat-reveal{display:grid;grid-template-columns:repeat(var(--sgs-reveal-columns),minmax(0,1fr));gap:calc(2px * var(--sgs-reveal-scale));align-content:start;overflow-y:auto;overflow-x:hidden;scrollbar-width:none;pointer-events:auto;touch-action:pan-y;overscroll-behavior:contain}.sgs-card-seat-reveal::-webkit-scrollbar{display:none}
.sgs-card-seat-reveal .sgs-card-mini{width:100%;min-width:0;height:calc(54px * var(--sgs-reveal-scale));pointer-events:auto}.sgs-card-seat-reveal .sgs-card-suit,.sgs-card-seat-reveal .sgs-card-name{font-size:calc(16px * var(--sgs-reveal-scale))}.sgs-card-seat-reveal .sgs-card-certainty{font-size:calc(9px * var(--sgs-reveal-scale));line-height:calc(10px * var(--sgs-reveal-scale));text-align:center}.sgs-card-seat-reveal .sgs-card-mini:hover{z-index:1}
.sgs-card-seat-reveal[data-poker] .sgs-card-suit,.sgs-card-seat-reveal[data-poker] .sgs-card-name{font-size:clamp(8px,calc(16px * var(--sgs-reveal-scale)),16px)}
.sgs-card-mini.has-only-rank{grid-template-rows:1fr}.sgs-card-mini.has-only-rank .sgs-card-suit{border:0}.sgs-card-mini.has-only-rank .sgs-card-name{display:none}
`,REVEAL_OPACITY_LEVELS=Object.freeze([60,80,100]),REVEAL_COLUMN_LEVELS=Object.freeze([4,5,6,7,8]),DEFAULT_REVEAL_COLUMNS=7;function revealOpacity(settings){let value=settings.get("revealOpacity",80);return REVEAL_OPACITY_LEVELS.includes(value)?value:80}function revealColumns(settings){let value=settings.get("revealColumns",DEFAULT_REVEAL_COLUMNS);return REVEAL_COLUMN_LEVELS.includes(value)?value:DEFAULT_REVEAL_COLUMNS}function canvasBounds(window,laya){let rendered=laya?.Render?.canvas,source=rendered?.source??rendered;return(typeof source?.getBoundingClientRect=="function"?source:window.document.getElementById("layaCanvas")??window.document.querySelector("canvas"))?.getBoundingClientRect?.()}function nativeAnchor(window,target,x=0,y=0,bounds=canvasBounds){if(!target||target.destroyed||target.visible===!1||target._visible===!1||typeof target.localToGlobal!="function")return null;try{let ancestors=new Set;for(let node=target;node;node=node.parent){if(ancestors.has(node)||ancestors.size>=64||node.destroyed||node.visible===!1||node._visible===!1)return null;ancestors.add(node)}let laya=window.Laya??window.laya,point=laya?.Point?new laya.Point(x,y):{x,y},global=target.localToGlobal(point,!0)??point,stage=laya?.stage,rect=bounds(window,laya);if(!rect?.width||!rect?.height||!Number.isFinite(global.x)||!Number.isFinite(global.y))return null;let width=Number(stage?.width)||rect.width,height=Number(stage?.height)||rect.height;return{x:rect.left+global.x*rect.width/width,y:rect.top+global.y*rect.height/height}}catch{return null}}var canvasTurn=window=>((Number((window.Laya??window.laya)?.stage?.canvasDegree)||0)%360+360)%360;function nativeBox(window,node,x=0,y=0,width=node?.width,height=node?.height){if(!(width>0&&height>0))return null;let corners=[[x,y],[x+width,y],[x,y+height],[x+width,y+height]].map(([px,py])=>nativeAnchor(window,node,px,py));if(corners.some(point=>!point))return null;let turn=canvasTurn(window);if(turn){let rect=canvasBounds(window,window.Laya??window.laya);if(!(rect?.width>0&&rect.height>0))return null;for(let point of corners){let u=(point.x-rect.left)/rect.width,v=(point.y-rect.top)/rect.height;turn===90?Object.assign(point,{x:rect.right-v*rect.width,y:rect.top+u*rect.height}):turn===270?Object.assign(point,{x:rect.left+v*rect.width,y:rect.bottom-u*rect.height}):turn===180&&Object.assign(point,{x:rect.right-u*rect.width,y:rect.bottom-v*rect.height})}}return{left:Math.min(...corners.map(point=>point.x)),right:Math.max(...corners.map(point=>point.x)),top:Math.min(...corners.map(point=>point.y)),bottom:Math.max(...corners.map(point=>point.y))}}function seatRevealAnchor(window,ui,bounds){if(!ui||ui.destroyed||ui.visible===!1||ui._visible===!1)return null;try{let avatar=ui.seatAvatar??ui.SeatAvatar;if(avatar){let clip=avatar.scrollRect,height=Number(clip?.height??avatar.height);if(avatar.parent===null||avatar.displayedInStage===!1||!Number.isFinite(height)||height<=0||clip&&!(clip.width>0))return null;let x=Number.isFinite(clip?.x)?clip.x:0,y=Number.isFinite(clip?.y)?clip.y:0;return nativeAnchor(window,avatar,x,y+height,bounds)}let{seatBaseSprite,seatX,seatY,ScaledHeight}=ui;return seatBaseSprite&&[seatX,seatY,ScaledHeight].every(Number.isFinite)&&ScaledHeight>0?nativeAnchor(window,seatBaseSprite,seatX,seatY+ScaledHeight,bounds):null}catch{return null}}function visibleWindowRegions(window,game,classNames,bounds=canvasBounds){let classes=classNames.flatMap(name=>{try{let type=game?.getClass?.(name);return typeof type=="function"?[type]:[]}catch{return[]}});if(!classes.length)return null;let laya=window.Laya??window.laya,stage=laya?.stage,canvas,regions=[{x:0,y:0,right:window.innerWidth,bottom:window.innerHeight}],clipped=!1,queue=[...stage?._children||[]],seen=new Set;for(let i=0;i<queue.length&&i<128;i++){let layer=queue[i];if(!(!layer||seen.has(layer)||layer.destroyed||layer.visible===!1||layer._visible===!1||layer.alpha===0))if(seen.add(layer),layer.layerOrder===4||layer.LayerOrder===4||layer.name==="WindowLayer")for(let panel of(layer._children||[]).slice(0,128)){if(!panel||!classes.some(type=>panel instanceof type))continue;let attached=!1,ancestors=new Set;for(let node=panel;node&&!ancestors.has(node)&&ancestors.size<64&&!(node.destroyed||node.visible===!1||node._visible===!1||node.alpha===0||node.scaleX===0||node.scaleY===0);node=node.parent){if(node===stage){attached=!0;break}ancestors.add(node)}if(attached)try{let b=panel.scrollRect??{x:0,y:0,width:panel.width,height:panel.height};if(!(b.width>0&&b.height>0))continue;canvas??=bounds(window,laya);let points=[[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]].map(([x2,y2])=>nativeAnchor(window,panel,x2,y2,()=>canvas));if(points.some(p=>!p))continue;let x=Math.max(canvas.left,Math.min(...points.map(p=>p.x))),y=Math.max(canvas.top,Math.min(...points.map(p=>p.y))),right=Math.min(canvas.left+canvas.width,Math.max(...points.map(p=>p.x))),bottom=Math.min(canvas.top+canvas.height,Math.max(...points.map(p=>p.y))),next=excludeBox(regions,{left:x,top:y,right,bottom});(next.length!==regions.length||next.some((part,index)=>part!==regions[index]))&&(clipped=!0),regions=next}catch{}}else layer.layerOrder!==2&&layer.LayerOrder!==2&&Array.isArray(layer._children)&&queue.push(...layer._children)}return clipped?regions:null}function excludeBox(regions,box){return regions.flatMap(r=>{let left=Math.max(r.x,box.left),top=Math.max(r.y,box.top),right=Math.min(r.right,box.right),bottom=Math.min(r.bottom,box.bottom);return left>=right||top>=bottom?[r]:[{...r,bottom:top},{...r,y:bottom},{x:r.x,y:top,right:left,bottom},{x:right,y:top,right:r.right,bottom}].filter(part=>part.x<part.right&&part.y<part.bottom)})}function clipRegions(regions,left,top){if(!regions)return"";if(!regions.length)return"polygon(0 0, 0 0, 0 0)";let point=(x,y)=>`${x-left}px ${y-top}px`,origin=point(regions[0].x,regions[0].y);return`polygon(${regions.flatMap(r=>{let corner=point(r.x,r.y);return[corner,point(r.right,r.y),point(r.right,r.bottom),point(r.x,r.bottom),corner,origin]}).join(", ")})`}function revealWindowClip(window,game,bounds,handBox){let regions=visibleWindowRegions(window,game,["CheckSeatCardWindow","SelectCardWindow"],bounds);return handBox&&(regions??=[{x:0,y:0,right:window.innerWidth,bottom:window.innerHeight}],regions=excludeBox(regions,handBox)),clipRegions(regions,0,0)}function createSeatReveals({window,document,game,settings},overlay){let seatLayer=document.createElement("div");seatLayer.className="sgs-card-seat-layer",overlay.append(seatLayer);function update(seats,self,readHand,pokerScene){let revealBoxes=new Map([...seatLayer.children].map(box=>[box.dataset.seatId,box])),visibleReveals=new Set,revealWrites=[],revealClip="";if(seats.length&&settings.get("reveals",!0)){let rect,measured=!1,bounds=(win,laya)=>(measured||(rect=canvasBounds(win,laya),measured=!0),rect),anchors=new Map,anchorFor=ui=>(anchors.has(ui)||anchors.set(ui,seatRevealAnchor(window,ui,bounds)),anchors.get(ui)),{innerWidth,innerHeight}=window,handTop=pokerScene&&nativeAnchor(window,self?.cardContainer,0,self?.cardContainer?.NORMAL_Y,bounds)?.y,tableRight=nativeAnchor(window,pokerScene?.rightView,0,0,bounds)?.x,revealRight=tableRight>0?Math.min(innerWidth,tableRight):innerWidth,columns=revealColumns(settings),rowWidth=columns*42-2;if(seats.forEach(ui=>{let seatId2=nativeSeatId(ui);if(!nativeSeatOccupied(ui)||seatId2===void 0||ui===self||nativeSeat(ui)?.IsDead||nativeSeat(ui)?.isDead)return;let hand=readHand(ui,seatId2);if(!hand?.count)return;let anchor=anchorFor(ui);if(!anchor)return;let avatar=ui.seatAvatar??ui.SeatAvatar,clip=avatar?.scrollRect,top=avatar&&nativeAnchor(window,avatar,Number(clip?.x)||0,Number(clip?.y)||0,bounds),portraitScale=Math.min(1,top&&anchor.y>top.y?(anchor.y-top.y)/172:1),left=Math.max(0,anchor.x-20*portraitScale),right=avatar&&nativeAnchor(window,avatar,(Number(clip?.x)||0)+Number(clip?.width??avatar.width),(Number(clip?.y)||0)+Number(clip?.height??avatar.height),bounds),available=Math.min(revealRight-left-4,(DEFAULT_REVEAL_COLUMNS*42-2)*portraitScale);right&&right.x>anchor.x&&(available=Math.min(available,right.x-anchor.x+40*portraitScale));let sameRowHeight=54*Math.max(portraitScale,available/rowWidth);for(let other of seats){if(other===ui||!nativeSeatOccupied(other))continue;let next=anchorFor(other);next&&next.x>anchor.x&&Math.abs(next.y-anchor.y)<sameRowHeight&&(available=Math.min(available,next.x-anchor.x-4))}let scale=Math.max(1,available)/rowWidth,visibleColumns=Math.min(columns,hand.count),revealWidth=(visibleColumns*42-2)*scale;revealWrites.push(()=>{let key=String(seatId2),box=revealBoxes.get(key);box||(box=document.createElement("div"),box.className="sgs-card-seat-reveal",box.dataset.seatId=key,box.tabIndex=0),visibleReveals.add(box),box.toggleAttribute("data-poker",!!pokerScene),box.getAttribute("aria-label")!==hand.label&&box.setAttribute("aria-label",hand.label),box.dataset.cards!==hand.signature&&(box.replaceChildren(...hand.render()),box.dataset.cards=hand.signature);let revealScale=String(scale);box.style.getPropertyValue("--sgs-reveal-scale")!==revealScale&&box.style.setProperty("--sgs-reveal-scale",revealScale);let gridColumns=String(visibleColumns);box.style.getPropertyValue("--sgs-reveal-columns")!==gridColumns&&box.style.setProperty("--sgs-reveal-columns",gridColumns);let layout={width:revealWidth,left:Math.max(0,Math.min(revealRight-revealWidth-4,left)),top:Math.max(0,Math.min(innerHeight-24,anchor.y)),maxHeight:Math.max(0,Math.min(139*scale,(handTop||innerHeight)-anchor.y-4))};for(let[property,pixels]of Object.entries(layout)){let value=pixels+"px";box.style[property]!==value&&(box.style[property]=value)}box.parentNode||seatLayer.append(box)})}),revealWrites.length){let hand=self?.cardContainer,rect2=hand?.HandCardRect??hand?.handCardRect,box=hand?.cardUis?.length&&rect2&&nativeBox(window,hand,rect2.x,rect2.y,rect2.width,rect2.height);revealClip=revealWindowClip(window,game,bounds,box)}}let opacity=String(revealOpacity(settings)/100);seatLayer.style.opacity!==opacity&&(seatLayer.style.opacity=opacity),seatLayer.style.clipPath!==revealClip&&(seatLayer.style.clipPath=revealClip),revealWrites.forEach(write=>write());for(let box of revealBoxes.values())visibleReveals.has(box)||box.remove()}return{update,clear(){seatLayer.hasChildNodes()&&seatLayer.replaceChildren(),seatLayer.style.clipPath=""},dispose:()=>seatLayer.remove()}}function visible(node,stage){let seen=new Set;for(let current=node;current;current=current.parent){if(seen.has(current)||seen.size>=64||current.destroyed||current.visible===!1||current._visible===!1||current.alpha===0||current.scaleX===0||current.scaleY===0)return!1;if(current===stage)return!0;seen.add(current)}return!1}function tweenRemaining(timer){let total=timer.TotalTime,progress2=timer.tweenPos;return!Number.isFinite(total)||total<=0||!Number.isFinite(progress2)?NaN:total-total*Math.min(1,Math.max(0,progress2))}function countdownTime(timer,stage,poker){let reserve=timer.reserveTime,hasReserve=Number.isFinite(reserve)&&reserve>0&&visible(timer.reserveTimeBar,stage);if(hasReserve&&timer.onReserveTime===!0)return{main:0,reserve:timer.countTween?Math.min(reserve,tweenRemaining(timer)):visible(timer.skeleton,stage)?reserve:0};if(!timer.countTween)return null;let remaining=poker&&typeof timer.onReserveTime=="boolean"?tweenRemaining(timer):NaN;return{main:Number.isFinite(remaining)?remaining:Number(timer.RemainValue),reserve:hasReserve?reserve:0}}function createCountdowns(ctx){let labels=new Map,{window}=ctx,theme=ctx.ui.nativeTheme,releaseTheme=null;function paint(palette=theme.palette){for(let{label:label2,urgent}of labels.values())label2.destroyed||(label2.strokeColor=palette.bg,label2.color=urgent?palette.danger:palette.text)}function clear(){releaseTheme?.(),releaseTheme=null;for(let{label:label2}of labels.values())label2.destroyed||label2.destroy(!0);labels.clear()}return{clear,dispose:clear,update(seats,enabled,{poker=!1,selectionTimer}={}){if(!enabled){clear();return}let timers=new Set,laya=window.Laya??window.laya;for(let owner of seats){let timer=owner?.countdownTimer??owner?.otherTopManager?.countdownTimer;timer&&timers.add(timer)}if(selectionTimer&&timers.add(selectionTimer),selectionTimer===void 0){let stage=laya?.stage,roots=stage?._children||[],namedLayer=stage?.getChildByName?.("WindowLayer"),windows2=namedLayer?[namedLayer]:roots.filter(owner=>owner?.layerOrder===4||owner?.LayerOrder===4||owner?.name==="WindowLayer"),queue=(windows2.length?windows2:roots).slice(0,512),visited=new Set;for(let i=0;i<queue.length&&i<512;i++){let owner=queue[i];!owner||visited.has(owner)||!visible(owner,laya.stage)||owner.layerOrder===2||owner.LayerOrder===2||(visited.add(owner),owner.countdownTimer?.parent&&timers.add(owner.countdownTimer),Array.isArray(owner._children)&&queue.length<512&&queue.push(...owner._children.slice(0,512-queue.length)))}}let active2=new Set;for(let timer of timers){if(!visible(timer,laya?.stage)||!Number.isFinite(timer.width)||timer.width<=0||!Number.isFinite(timer.height)||timer.height<=0)continue;let time=countdownTime(timer,laya.stage,poker);if(!time)continue;let main=Math.max(0,time.main),seconds=main+time.reserve;if(!Number.isFinite(seconds)||seconds<=0)continue;let text=time.reserve>0?`${Math.ceil(main)}+${Math.ceil(time.reserve)}`:String(Math.ceil(main));if(timer.parent&&typeof timer.addChild=="function"&&typeof laya?.Text=="function"){let label2=labels.get(timer)?.label;(!label2||label2.destroyed)&&(label2=new laya.Text,label2.name="sgs-toolbox-countdown",label2.font="Microsoft YaHei",label2.fontSize=13,label2.bold=!0,label2.stroke=2,label2.align="center",label2.valign="middle",label2.mouseEnabled=!1,label2.zOrder=100,label2.size(64,20),timer.addChild(label2)),label2.parent!==timer&&timer.addChild(label2),label2.visible=!0,label2.text=text,label2.pos((timer.width-label2.width)/2,(timer.height-label2.height)/2),labels.set(timer,{label:label2,urgent:seconds<5}),active2.add(timer)}}for(let[timer,{label:label2}]of labels)active2.has(timer)||(label2.destroyed||label2.destroy(!0),labels.delete(timer));labels.size&&!releaseTheme?releaseTheme=theme.watch(paint):labels.size||(releaseTheme?.(),releaseTheme=null),paint()}}}function attachPokerCardDisplay(ctx,scope,scene,seats,names,opening,isCurrentTable){let{document}=ctx,settings={get:(key,fallback)=>ctx.pokerTableCards?.getSetting?.(key,fallback)??fallback},host=document.createElement("div");host.dataset.sgsPokerCards="true";let shadow=host.attachShadow({mode:"open"}),styles=document.createElement("style");styles.textContent=CARD_OVERLAY_STYLES+CARD_MINIATURE_STYLES+SEAT_REVEAL_STYLES+".sgs-cards *{box-sizing:border-box}";let overlay=document.createElement("div");overlay.className="sgs-cards sgs-cards-overlay",scope.add(ctx.ui.mountStyles?.(shadow)),shadow.append(styles,overlay),(document.body||document.documentElement).append(host);let revealContext={...ctx,settings},reveals=createSeatReveals(revealContext,overlay),countdowns=createCountdowns(ctx),self=scene.SelfSeatUi,hands;function refresh(){if(!hands||!isCurrentTable()){reveals.clear(),countdowns.clear();return}reveals.update(seats,self,(ui,id)=>pokerRevealedHand(revealContext,ui,id,hands.get(id)),scene),countdowns.update(seats,settings.get("countdown",!0),{poker:!0,selectionTimer:opening.countdownTimer()})}return scope.add(()=>{countdowns.dispose(),reveals.dispose(),host.remove()}),scope.interval(refresh,250),state=>{hands=state.ended?null:new Map(state.seats.filter(seat=>seat.id!==state.selfSeat&&seat.visibleHand.length).map(seat=>[seat.id,seat.visibleHand.slice().sort(comparePokerCardsByRank).map(({id,suit,face,source})=>({id,suit,face,source:source===LUAN_CHAO?"\u4E71\u671D":typeof source=="number"?names.skill(source):source}))])),refresh()}}var CARD_RISE=12,CLICK_TAIL_MS=500,FIGURE_TEXTURE={1:"figure_fightlord_1",3:"figure_fightlord_3"},EMPTY_INFO={bottom:[],score:null,rate:null,remaining:null};function choice(key,title,invoke,enabled=!0,selected=!1){return{key:`poker-live-${key}`,title,invoke,enabled,selected}}function mountPokerTableView(ctx,scope,scene,names,input){let{window:win}=ctx,{Laya}=win,clockNow=()=>win.performance?.now?.()??Date.now(),self=scene.SelfSeatUi,hand=self.cardContainer,handLayer=scene.SelfSeatUi.cardContainer.addChild(new Laya.Sprite),playLayer=scene.addChild(new Laya.Sprite);handLayer.name="sgs-toolbox-poker-live-hand",handLayer.mouseThrough=!0,playLayer.mouseEnabled=!1,playLayer.name="sgs-toolbox-poker-live-plays";let seats=scene.seatContainer.seatUIs,windows2=replayPopupManager(scene),slots=seats.map(seat=>seat.Seat.Index),bar=self.getButtonBar(),options=new Map,event=Laya.Event?.CLICK||"click",ok=bar.ButtonOk,cancel=bar.ButtonCancel,hint=bar.btnReset,main=[ok,cancel,hint].filter(Boolean),barHeight=bar.height,messageY=bar.txtOptMsg.y,handTop=parent=>parent.globalToLocal(hand.localToGlobal(new Laya.Point(0,hand.NORMAL_Y))).y,plays=attachPlayAreas(Laya,scope,scene,seats,handLayer,scene.stackCardContainer,playLayer,hand.cardUiSize,{seat:id=>seats[slots.indexOf(id)].Seat.PlayerInfo.Nickname}),info=attachPokerTableInfo(Laya,scope,scene,seats,hand.cardUiSize,"sgs-toolbox-poker-live-bottom"),transfers=typeof scene.GetCardsPoint=="function"&&Laya.Tween?.to&&Laya.Handler?.create?attachTransfers(Laya,scope,scene,seats,handLayer,info.bottomLayer,hand.cardUiSize,{live:!0}):null,skillTips=attachSkillTips(Laya,scope,scene,names),skinControls=attachPokerSkins(ctx,scope,scene,input),opening=attachOpening(win,scope,scene,{choose:input.choose,confirm:input.confirmChoice,skillsFor:ids2=>pokerSkillsFor(ctx,{Skills:ids2}),preview:(id,ids2)=>skills.previewGeneral(state.selfSeat,id,ids2,slots),withContext:run=>withClassicPokerContext(win,scene,run,!0),registerSwap275:input.registerSwap275,canSwap:input.canSwapGeneral,hasSkin:skinControls.hasSkin,openSkin:skinControls.open,startCountdown(timer,offer){return startNativePokerCountdown(timer,offer,clockNow())?()=>{timer.destroyed||timer.Stop()}:null},repaint:()=>scope.timeout(()=>{state&&render(state)},0)}),cardChoice=attachNativeCardChoice(win,scope,scene,names,{toggle:input.toggleChoiceCard,confirm:input.confirmChoice,cancel:input.cancelChoice,handTop:parent=>handTop(parent)-CARD_RISE}),bids=attachReplayBidTips(scope,seats),showCountdown=attachNativePokerCountdown(scope,self,seats,clockNow),pileWindow=attachNativeSkillPile(win,scope,scene,seats,hand.cardUiSize,names),soundSettings=nativePokerSoundSettings(scene.ged),skills=attachNativeSkills(win,scope,scene,seats,names,soundSettings,pileWindow,input.activateSkill),playAudio=attachNativePlayAudio(win,scope,seats,soundSettings),sceneAudio=attachPokerSceneAudio(win,scope,soundSettings),history=attachHistory(Laya,scope,scene.rightView?.traceArea,seats,names),askSurrender=()=>!input.canSurrender()||tableExitPrompt()?!1:(scene.ged.ShowConfirmBtnLabel?.("\u6295\u964D","\u786E\u8BA4\u6295\u964D\uFF1F\u672C\u5C40\u6309\u5931\u8D25\u7ED3\u7B97\u3002",scope,input.surrender,"\u53D6\u6D88"),!0),confirmation=findNativeListenerOwner(scene.ged,["SHOW_COMFIRM_TIPS_EVENT"],caller=>typeof caller?.HideConfirmWin=="function"),escapeCallback,tableExitPrompt=()=>{let prompt=confirmation?.ConfirmWin,buttons=prompt?.parent?prompt.confirmData?.buttonArr:void 0;return escapeCallback&&buttons?.some(button=>button.callBack===escapeCallback)?"escape":buttons?.some(button=>button.thisObject===scope)?"surrender":null},closeTableExitPrompt=()=>{tableExitPrompt()&&confirmation.HideConfirmWin()};scope.add(closeTableExitPrompt);let tableActions=attachClassicPokerInteractions(ctx,scope,scene,{...input,askSurrender}),quickChat=attachPokerQuickChat(ctx,scope,scene,input,soundSettings),quickProps=attachPokerQuickProps(ctx,scope,scene,input),profiles=attachClassicPokerProfiles(ctx,scope,scene,seats,input.tableId,input.isCurrentTable),settlementWindow=attachClassicPokerSettlement(ctx,scope,scene,input.leave,()=>scope.timeout(()=>{state&&render(state)},0)),layoutSeats=attachSeatPresentation(scope,scene.seatContainer,seats),drawTableCards=attachPokerCardDisplay(ctx,scope,scene,seats,names,opening,input.isCurrentTable),drawTrusteeOverlay=attachPokerTrusteeOverlay(win,scope,scene,input),keyboard=attachPokerKeyboard(ctx,scope,scene),appliedSkins=new Map,state,lastStatus,lastRecord,playedEntry=!1,playedResult=!1,targets=[],targetHints=new Map,portraits=seats.map(ui=>{let owner=ui.otherTopManager,mask=owner?.overMask;if(!mask?.on||!owner.ShowSkillTips)return null;let id=ui.Seat.Index,key=`poker-live-target-${id}`,invoke=()=>{scope.closed||!state?.decision?.targetChoices||state.pending||!state.decision.options.some(option=>option.id===id)||input.choose(id)};return mask.on(event,scope,invoke),scope.add(()=>mask.off(event,scope,invoke)),{id,invoke,node:ui.seatAvatar||ui,ui,owner,key,title:names.seat(id)}}).filter(Boolean);function setTargetSelected(ui,selected){ui.destroyed||!ui.Seat||!!ui.Seat.Selected===selected||(ui.Seat.Selected=selected,ui.Seat_SelectedChanged?.())}scope.add(()=>{for(let{ui}of portraits)setTargetSelected(ui,!1)});function drawTargets(decision){let visible2=new Set;for(let target of portraits){let active2=!state.pending&&decision?.targetChoices&&decision.options.some(option=>option.id===target.id),selected=!!(decision?.targetChoices&&decision.selectedOptions.has(target.id));setTargetSelected(target.ui,selected);let hint2=active2?selected?"\u5DF2\u9009\u76EE\u6807":"\u9009\u62E9\u76EE\u6807":"";targetHints.get(target.id)!==hint2&&(target.owner.ShowSkillTips(hint2),targetHints.set(target.id,hint2)),active2&&(visible2.add(target.id),targets.push(target))}return visible2}bar.Reset(),bar.mouseEnabled=!0,bar.txtOptMsg.name="poker-live-status";for(let button of main)button.mouseEnabled=!0,button.off(event,bar,bar.Button_Click);let clickAction=click=>{if(scope.closed)return;let point=bar.globalToLocal(new Laya.Point(click.stageX,click.stageY)),target=targets.find(({node,parent})=>parent===bar&&node.visible&&node.enabled&&point.x>=node.x&&point.x<node.x+node.width&&point.y>=node.y&&point.y<node.y+node.height);target&&(click.stopPropagation?.(),keyboard.focus(target.key),target.invoke())};bar.on(event,scope,clickAction),scope.add(()=>bar.off(event,scope,clickAction));let menu=scene.topMenu,defaultBack=back423(menu),back2=typeof defaultBack=="function"&&menu.backBtn,onBack=()=>{if(!state||tableExitPrompt())return;if(state.ended){input.leave();return}if(askSurrender()||!input.canEscape())return;let restore=scope.patch(scene,"leaveGameHandler",()=>input.escape);escapeCallback=scene.leaveGameHandler;try{scene.leaveGameHandler2()}finally{restore()}};if(back2){let wasEnabled=back2.enabled,originalName=back2.name;back2.name="poker-live-back";let restoreLayout=typeof menu.ReLayoutBtnByScene=="function"&&scope.patch(menu,"ReLayoutBtnByScene",original=>function(...args){let result=Reflect.apply(original,this,args);return!back2.visible&&Number.isFinite(menu.btnStartX)&&(back2.visible=!0,back2.x=menu.btnStartX-back2.width+1,menu.btnStartX=back2.x),result});restoreLayout&&menu.OnStageResize(),back2.off(event,menu,defaultBack),back2.on(event,scope,onBack),scope.add(()=>{restoreLayout&&restoreLayout(),!back2.destroyed&&(back2.off(event,scope,onBack),back2.on(event,menu,defaultBack),back2.enabled=wasEnabled,back2.name=originalName,restoreLayout&&menu.OnStageResize())})}function updateStatus(draft,nativeChoice){let challenge=state.challenge,faces2=challenge?.cards.map(card=>card.face).join(" "),comparison=challenge&&`\u9700\u538B\u8FC7 ${faces2?playType(challenge.cardType,challenge.count)+" "+faces2:`${challenge.count}\u5F20`}`,wildPrompt=state.decision?.kind==="wild"&&state.decision.title,bid=state.bidding,called=bid?.seat===state.selfSeat&&bid.decision!==null&&bidLabels(bid.grab)[bid.decision?0:1],status=draft&&state.status===GENERAL_SELECTION_PHASE_LABEL||nativeChoice&&state.status===state.decision?.title?"":state.status,text=[wildPrompt||called||status,comparison].filter(Boolean).join(" \xB7 ");lastStatus!==text&&(lastStatus=text,bar.OperateMessage=escapeNativeText(text))}function setButton(button,action){if(button.visible=!!action,button.enabled=!!action?.enabled&&!state.pending,!action)return;button.name=action.key;let title=action.selected?`\u5DF2\u9009 ${action.title}`:action.title;button.label=title,button.enabled&&targets.push({node:button,parent:bar,key:action.key,title,invoke:action.invoke})}function drawOptions(items2){for(let[key,button]of options)items2.some(action=>action.key===key)||(bar.removeDrawChild(button),options.delete(key));let width=Math.max(70,bar.width),columns=Math.max(1,Math.min(8,Math.floor(width/117))),rows=Math.ceil(items2.length/columns);return items2.forEach((action,index)=>{let button=options.get(action.key);button||(button=new ok.constructor,button.InitSkin("selfSeatOkBtn_normal","selfSeatOkBtn_over","selfSeatOkBtn_down","selfSeatOkBtn_disabled"),bar.initBtnLabel(button,action.title),bar.addDrawChild(button,1),button.mouseEnabled=!0,options.set(action.key,button)),setButton(button,action);let column=index%columns,remaining=Math.min(columns,items2.length-index+column),span=Math.min(116,width/columns);button.size(span-6,32),button.labelWidth>button.width-12?(button.label=`${Array.from(button.label).slice(0,5).join("")}\u2026`,button.Background&&(button.Background.ToolTip=action.title)):button.Background&&(button.Background.ToolTip=null),button.pos(Math.floor((width-remaining*span)/2+column*span),Math.floor(index/columns)*38)}),rows?rows*38+12:0}let mouseDown=Laya.Event?.MOUSE_DOWN||"mousedown",mouseMove=Laya.Event?.MOUSE_MOVE||"mousemove",mouseUp=Laya.Event?.MOUSE_UP||"mouseup",handScope,drag,clickTail;function listenLaya(owner,node,type,fn){node.on(type,owner,fn),owner.add(()=>node.off(type,owner,fn))}function restoreDrag(swallowClick=!1){let gesture=drag;if(drag=null,gesture){for(let{node,x,y,alpha}of gesture.cards)node.destroyed||(node.pos(x,y),node.alpha=alpha);swallowClick&&(clickTail=gesture)}return gesture}function moveDrag(pointer){if(!drag||!Number.isFinite(pointer?.stageX)||drag.touchId!=null&&pointer.touchId!=null&&drag.touchId!==pointer.touchId)return;let x=handLayer.globalToLocal(new Laya.Point(pointer.stageX,pointer.stageY??0)).x,last=drag.cards.length-1,hit=drag.cards.findIndex(card=>x>=card.x&&x<card.x+card.hitWidth),end=hit>=0?hit:x<drag.cards[0].x?0:x>=drag.cards[last].x+drag.cards[last].hitWidth?last:drag.end;if(end===drag.end)return;drag.crossed=!0,drag.end=end;let first=Math.min(drag.start,end),final=Math.max(drag.start,end);drag.cards.forEach((card,index)=>{if(!card.enabled||!card.node.visible)return;let preview=index>=first&&index<=final,rise=card.selected?CARD_RISE:-CARD_RISE;card.node.pos(card.x,preview?card.y+rise:card.y),card.node.alpha=preview?.74:card.alpha})}function endDrag(pointer){if(pointer?.button>0||pointer?.isPrimary===!1||drag?.touchId!=null&&pointer?.touchId!=null&&drag.touchId!==pointer.touchId)return;let gesture=restoreDrag(drag?.crossed);if(clickTail){let tail=clickTail;scope.timeout(()=>{clickTail===tail&&(clickTail=null)},CLICK_TAIL_MS)}if(!gesture?.crossed||scope.closed||scene.destroyed)return;let lo=Math.min(gesture.start,gesture.end),hi=Math.max(gesture.start,gesture.end),ids2=gesture.cards.slice(lo,hi+1).filter(card=>card.enabled&&card.node.visible).map(card=>card.id);input.toggleDraggedCards(ids2,gesture.isChoice,gesture.snapshot)}Laya.stage?.on&&Laya.stage?.off&&(listenLaya(scope,Laya.stage,mouseMove,moveDrag),listenLaya(scope,Laya.stage,mouseUp,endDrag)),win.addEventListener&&(scope.listen(win,"mouseup",endDrag),scope.listen(win,"pointerup",endDrag),scope.listen(win,"pointercancel",()=>restoreDrag(!0)),scope.listen(win,"blur",()=>restoreDrag(!0))),scope.add(()=>{restoreDrag(),handScope?.dispose(),clickTail=null});function drawHand(nativeChoice){let decision=state.decision,fromHand=!!(decision?.fromHand&&decision.cards),showChoices=!nativeChoice&&!!decision?.cards&&!fromHand&&!decision.copyCard,isChoice=fromHand||showChoices,eligibleHand=fromHand&&new Set(decision.cards.filter(card=>!card.disabled).map(card=>card.id)),cards=showChoices?decision.cards:state.hand,{x:handLeft,width}=hand.handCardRect,gap=cards.length>1?hand.computeHandCard(cards.length,0,width).gap:0,size=hand.cardUiSize,pitch=size.width+gap,selected=isChoice?decision.selected:state.selected,enabled=!state.pending&&!state.ended&&!state.trustee&&!state.trusteePending&&(isChoice?decision.max>0:!decision),allowDrag=!decision||isChoice&&!decision.giveFromHand&&decision.max>1,layout=[handLeft,width,size.width,size.height,gap,hand.NORMAL_Y].join(":");if(drag&&enabled&&allowDrag){let before=drag.snapshot,previous=isChoice?before.decision?.selected:before.selected;if(before.selectionContext===state.selectionContext&&drag.isChoice===isChoice&&before.phase===state.phase&&before.turnSeat===state.turnSeat&&before.hand.length===state.hand.length&&before.hand.every((card,index)=>card===state.hand[index])&&before.decision?.cards===decision?.cards&&previous?.size===selected.size&&[...selected].every(id=>previous.has(id))&&drag.layout===layout)return drag.targets}restoreDrag(!0),handScope?.dispose(),handScope=new ResourceScope,handLayer.destroyChildren();let cardTargets=[],own=state.seats.find(seat=>seat.id===state.selfSeat),marked=handSkillMarks(own.skillStates,names.skill);for(let{id,source}of own.visibleHand){if(!PUBLIC_GAIN_MARKS.has(source))continue;let labels=marked.get(id)||new Set;labels.add(names.skill(source)),marked.set(id,labels)}let selectCard=decision?.giveFromHand?input.giveCard:isChoice?input.toggleChoiceCard:input.toggleCard,dragCards=[];return cards.forEach((card,index)=>{let node=pokerCardSprite(Laya,card,size,ctx.ui.nativeTheme.palette);node.pokerChoiceCard=showChoices,node.visible=showChoices||!transfers?.pending(node.pokerCardId);let disabled=showChoices&&card.disabled||fromHand&&!eligibleHand.has(card.id);disabled&&(node.alpha=fromHand?.42:.55),!showChoices&&!card.hidden&&markHandCard(Laya,node,size,marked.get(card.id)),node.name=`poker-live-${showChoices?"choice-":""}card-${card.id}`;let x=Math.round(handLeft+index*pitch),isSelected=selected.has(card.id),y=hand.NORMAL_Y-(isSelected?CARD_RISE:0);node.pos(x,y),handLayer.addChild(node);let hitWidth=gap<0&&index<cards.length-1?Math.round(handLeft+(index+1)*pitch)-x:size.width,interactive=enabled&&!disabled;if(dragCards.push({node,id:card.id,x,y,hitWidth,selected:isSelected,enabled:interactive,alpha:node.alpha??1}),!interactive)return;hitWidth<size.width&&Laya.Rectangle&&(node.hitArea=new Laya.Rectangle(0,0,hitWidth,size.height));let select=()=>selectCard(card.id);node.mouseEnabled=!0;let snapshot=state;listenLaya(handScope,node,mouseDown,pointer=>{drag||pointer?.nativeEvent?.button>0||pointer?.button>0||pointer?.nativeEvent?.isPrimary===!1||(clickTail=null,!(!allowDrag||dragCards.length<2)&&(drag={cards:dragCards,targets:cardTargets,start:index,end:index,crossed:!1,isChoice,snapshot,layout,touchId:pointer?.touchId}))}),listenLaya(handScope,node,event,()=>{clickTail||drag?.crossed||(keyboard.focus(node.name),select())}),cardTargets.push({node,key:node.name,title:card.hidden?"\u6697\u724C":`${card.symbol||""}${card.face}`,invoke:select})}),cardTargets}function render(snapshot){if(scope.closed||scene.destroyed)return;state=snapshot;let canEscape=!state.ended&&input.canEscape();(state.ended||!canEscape&&tableExitPrompt()==="escape")&&closeTableExitPrompt(),!state.history.length&&lastRecord&&(transfers?.clear(),skillTips.clear());let added=state.history.slice(state.history.indexOf(lastRecord)+1);lastRecord=state.history.at(-1);let movements=added.filter(action=>action.type==="stash"||action.type==="discard"||action.type==="clear-play"||action.type==="gain"&&(action.skill||["bottom","hand","discard","played"].includes(action.origin))),previousHand=movements.length?transfers?.handLocations():null,previousPlays=movements.some(action=>action.origin==="played")?plays.locations():null;targets=[],back2&&(back2.enabled=state.ended?state.canLeave:canEscape||input.canSurrender());let{decision,bidding,phase}=state,palette=ctx.ui.nativeTheme.palette,countdown=input.getCountdown(),skillChoice=decision?.kind==="skill-choice"?{...decision,pending:state.pending,index:`${decision.key}:${decision.skill}`}:null,confirmation2=skillChoice?.mode==="confirm"&&skillChoice.options.length===1?skillChoice.options[0]:null,boardState={phase:phase??202,bidding,active:state.turnSeat,ended:state.ended,skillActions:state.skills,skillChoice,lastPlay:state.lastPlay,logLength:state.history.length,seats:state.seats.map(seat=>{let revealed=state.reveal?.seat===seat.id&&state.reveal,played=state.played.find(action=>action.seat===seat.id),tableAction=revealed?{...revealed,type:"play",count:revealed.cards.length,caption:"\u7A81\u88AD"}:played;return{...seat,general:seat.generalId,skills:seat.skillIds,tableAction}})},seatNumbers=seatDisplayNumbers(boardState.seats,state.selfSeat),landlordKnown=boardState.seats.some(seat=>seat.role===1),reordered=!1;for(let ui of seats){let model=ui.Seat,seat=boardState.seats.find(row=>row.id===model.Index);updateSeatDisplay(ui,seat,seatNumbers.indexOf(seat.id)+1)&&(reordered=!0);let roleChanged=model.Figure!==(seat.role??0);roleChanged&&model.SetFigure(seat.role??0);let generalChanged=model.GeneralId!==(seat.generalId??0);generalChanged&&withClassicPokerContext(win,scene,()=>{model.DrawGeneralCard(seat.generalId??0,!1,!1),ui.General_CardChanged(null),ui.SetHpVisible(!1)});let skin=seat.skin==null&&seat.id===state.selfSeat&&seat.generalId?skinControls.saved(seat.generalId):{id:seat.skin||0,dynamic:seat.skinDynamic,type:seat.skinType},previous=appliedSkins.get(seat.id);seat.generalId&&(generalChanged||!previous||previous.id!==skin.id||previous.dynamic!==skin.dynamic||previous.type!==skin.type||model.SkinID>=0&&model.SkinID!==skin.id)&&((skin.id||model.SkinID>0||previous?.id&&!generalChanged)&&withClassicPokerContext(win,scene,()=>model.SetGeneralSkin?.(seat.generalId,skin.id,skin.dynamic,skin.type)),appliedSkins.set(seat.id,skin)),roleChanged&&FIGURE_TEXTURE[seat.role]&&(ui.SetFigure?.(FIGURE_TEXTURE[seat.role]),ui.otherTopManager&&ui.spPosLayout?.(ui.otherTopManager.x,ui.otherTopManager.y),ui.figureManager?.currentFigure&&(ui.figureManager.currentFigure.mouseEnabled=!1));let country=ui.countryUI,countKnown=seat.count!=null;countKnown&&(model.HandCardCount=seat.count,country?.CardNum?.(seat.count)),country?.cardNumTxt&&(country.cardNumTxt.visible=countKnown),country?.cardNumBg&&(country.cardNumBg.visible=countKnown),country?.cardNumTxtMax&&(country.cardNumTxtMax.visible=!1)}reordered&&(profiles.closeMenu(),quickProps.close()),layoutSeats(boardState,slots),showCountdown(countdown?.seat===state.selfSeat&&(state.trustee||state.trusteePending)?null:countdown),bids(boardState,slots,phase===103&&!bidding&&landlordKnown?"landlord":null);let draft=draft423(opening,decision?.kind==="general"?{key:decision.draftKey,candidates:decision.options.map(option=>option.id),skills:new Map(decision.options.filter(option=>option.skills).map(option=>[option.id,option.skills])),replaceable:new Set(decision.options.filter(option=>option.canSwap).map(option=>option.id)),chosen:decision.selectedOptions.values().next().value,canConfirm:decision.canConfirm,pending:state.pending,countdown,seconds:countdown&&Math.ceil((countdown.expiresAt-clockNow())/1e3),text:state.pending?state.status:""}:null,ctx);let nativeChoice=cardChoice.draw({skillChoice:skillChoice?.cards?.length&&!skillChoice.options.length&&!skillChoice.fromHand?skillChoice:null,ended:state.ended},palette);drawTableCards(state),info.draw(state.ended?EMPTY_INFO:state,palette);let nativeSkills=withClassicPokerContext(win,scene,()=>skills.draw(boardState,slots));pileWindow.draw(boardState,slots,palette),history(state.history,boardState,slots,seatNumbers),bar.visible=!settlementWindow.isReady(),state.ended?(setButton(ok,choice("leave","\u8FD4\u56DE\u5927\u5385",input.leave,state.canLeave)),setButton(cancel,null)):decision?.kind==="bid"?(setButton(ok,choice("option-1",decision.options[0].label,()=>input.choose(1))),setButton(cancel,choice("option-0",decision.options[1].label,()=>input.choose(0)))):draft||nativeChoice||state.trustee?(setButton(ok,null),setButton(cancel,null)):decision?(setButton(ok,confirmation2?choice(`option-${confirmation2.id}`,confirmation2.label,()=>input.choose(confirmation2.id),confirmation2.enabled!==!1):decision.canConfirm!==void 0&&choice("choice-confirm",decision.copyCard?"\u590D\u5236":"\u786E\u5B9A",input.confirmChoice,decision.canConfirm)),setButton(cancel,decision.canCancel&&choice("choice-cancel","\u53D6\u6D88",input.cancelChoice))):(setButton(ok,choice("play","\u51FA\u724C",input.play,state.canPlay)),setButton(cancel,choice("pass","\u4E0D\u51FA",input.pass,state.canPass))),hint&&setButton(hint,state.canHint||state.hintPending?choice("hint","\u63D0\u793A",input.hint,state.canHint):null),bar.layout(),ok.visible&&!cancel.visible&&(ok.x=Math.round((bar.width-ok.width)/2));let targetOptions=drawTargets(decision),actionOptions=draft||nativeChoice||confirmation2||decision?.kind==="bid"?[]:decision?.options.filter(option=>!targetOptions.has(option.id)).map(option=>choice(`option-${option.id}`,option.label,()=>input.choose(option.id),option.enabled!==!1,decision.selectedOptions?.has(option.id)))||[],skillOptions=decision||state.ended?[]:state.skills.filter(skill=>!nativeSkills.has(skill.id)).map(skill=>choice(`skill-${skill.id}`,skill.remaining==null?skill.label:`${skill.label} \xB7 ${skill.remaining}`,()=>input.activateSkill(skill.id),skill.enabled===!0)),extra=drawOptions([...actionOptions,...skillOptions]);bar.height=barHeight+extra;for(let button of main)button.y+=extra;bar.txtOptMsg.y=messageY+extra;let aboveHand=handTop(bar.parent)-Math.max(ok.y+ok.height,cancel.y+cancel.height)-5,stockTop=nativeActionBarY(self)-extra;bar.y=Number.isFinite(stockTop)?Math.min(stockTop,aboveHand):aboveHand,updateStatus(draft,nativeChoice);let playFloor=handTop(scene)-Math.max(134,extra+105);plays.draw(boardState,slots,playFloor,palette,{animate:!!transfers&&!state.ended,refresh:!1,actions:added,speed:1,ownControls:!0}),targets.unshift(...drawHand(nativeChoice));let motion={previousHand,previousPlays,area:plays.discardArea(),palette,speed:1};for(let action of movements)action.type==="discard"||action.type==="clear-play"?transfers?.showDiscard(action,slots,motion):transfers?.show(action,slots,motion);for(let action of added)action.type==="skill"?(names.skillInfo(action.skill)&&skillTips.show(action,boardState,slots,seats),skills.playVoice(action,slots)):playAudio.play(action,slots);for(let skill of state.skills){let node=nativeSkills.get(skill.id);node?.visible&&node.parent?.visible&&skill.enabled&&targets.push({node,key:node.name,title:skill.label,invoke:()=>input.activateSkill(skill.id)})}targets.push(...profiles.buttons()),targets.push(...tableActions(state)),targets.push(...quickChat.draw(state)),quickProps.draw(state);let skinButton=skinControls.draw(state);skinButton&&targets.push(skinButton),back2?.enabled&&targets.push({node:back2,key:back2.name,title:back2.label,invoke:onBack});let trusteeButton=drawTrusteeOverlay(state);keyboard.update(()=>{if(tableExitPrompt())return[];for(let name of["GameResultWindow","UserInfoWindow","ChangeSkinWindow"]){let panel=windows2?.GetWindowData(name);if(panel?.parent&&panel.visible)return[]}return trusteeButton?[trusteeButton]:profiles.menuButtons()??quickProps.buttons()??quickChat.buttons()??(draft?opening.buttons():nativeChoice?cardChoice.buttons():targets.filter(target=>target.node.visible!==!1))}),state.playEntrySound&&!playedEntry&&(playedEntry=!0,sceneAudio.enter()),state.settlement&&!playedResult&&(playedResult=!0,playAudio.stop(),skills.stopVoice(),sceneAudio.finish()),settlementWindow.show(state.settlement,state.selfSeat)}return scope.add(ctx.ui.nativeTheme.watch(()=>{restoreDrag(!0),state&&render(state)})),scope.patch(scene,"OnStageResize",original=>function(...args){restoreDrag(!0),original.apply(this,args),state&&render(state)}),{render,hasSettlementWindow:settlementWindow.isPresent,playBattleStartSound:()=>sceneAudio.battle(Number(self.Seat?.PlayerInfo?.OfficerLevel),ctx.game.getConfigData?.("h5_officer"))}}var USE=201027,CHOOSE=201031,CANCEL=201023,CARD_LIMIT=54,MOVE_DRAW=4,GUAN_XING=3,LIAN_YING=13,WU_SHUANG=21,QI_MOU=24,SHUANG_XIONG=34,QIANG_YI=100,STRAIGHT_LENGTH=5,LOWEST_STRAIGHT_RANK=3,HIGHEST_STRAIGHT_RANK=14,QI_MOU_GROUPS=new Map([[1,[1,1]],[2,[2,2]],[30,[3,3]],[31,[4,3]],[32,[5,3]]]),TRIGGER_CARD_COUNTS=new Map([[2,[1,1]],[15,[1,2]],[16,[1,3]],[26,[1,1]],[33,[1,1]]]),TRIGGER_TARGETS=new Set([12,44,45]),TRIGGER_CONFIRM=new Set([4,17,23,27,39,46]),CARD_CHOICES=new Map([[GUAN_XING,1],[11,2],[17,1],[45,1]]),REGULAR=new Map([[1,{cards:[1,1],targets:!0}],[GUAN_XING,{targets:!0}],[5,{put:!0,cards:[1,CARD_LIMIT]}],[7,{cards:[1,1]}],[8,{cards:[1,1],targets:!0}],[10,{}],[LIAN_YING,{put:!0,cards:[STRAIGHT_LENGTH-1,STRAIGHT_LENGTH-1]}],[18,{put:!0,cards:[1,CARD_LIMIT]}],[20,{}],[WU_SHUANG,{put:!0,cards:[1,1]}],[22,{targets:!0}],[QI_MOU,{put:!0,predecessor:!0}],[25,{types:!0}],[29,{put:!0,predecessor:!0}],[SHUANG_XIONG,{put:!0,cards:[2,2]}],[37,{}],[38,{targets:!0}],[42,{cards:[1,1],position:!0}],[44,{targets:!0}],[47,{cards:[1,1],exchange:!0}]]),positive=value=>Number.isSafeInteger(value)&&value>0&&value<=4294967295,seatValue=value=>Number.isInteger(value)&&value>=0&&value<8,items=(value,limit=CARD_LIMIT)=>Array.isArray(value)?value.slice(0,limit):[],ints=(value,predicate,limit)=>[...new Set(items(value,limit).filter(predicate))],keyFor=value=>value&&(value.high|0)===value.high&&(value.low|0)===value.low?`${value.high}:${value.low}`:null,faces=value=>items(value).filter(card=>positive(card?.card_id)).map(card=>cardFace(card.card_id,card.suit,card.num,card.wild_num,card.wild_spell_id,card.is_virtual===!0)),confirmAction={id:1,label:"\u786E\u5B9A"};function selection(values2,offered,min,max){return!Array.isArray(values2)||values2.length<min||values2.length>max||new Set(values2).size!==values2.length||!values2.every(value=>offered.includes(value))?null:values2}function usageLimit(skill){let limit=read(()=>skill.TimeLimitGame);return positive(limit)&&limit<255?limit:null}function skillBody(skill,cards=[],targets=[],putCards=[],effect=0){return{spell_id:skill,spell_effect:effect,cards,targets,putCards}}function consecutiveStart(ranks){if(ranks.length!==STRAIGHT_LENGTH)return null;let sorted=ranks.slice().sort((first,second)=>first-second);return sorted[0]<LOWEST_STRAIGHT_RANK||sorted.at(-1)>HIGHEST_STRAIGHT_RANK||!sorted.every((rank,index)=>rank===sorted[0]+index)?null:sorted[0]}function lianYingCards(cards,predecessorStart){let naturals=cards.filter(card=>!card.wildSkill).map(card=>card.rank);if(!naturals.length||new Set(naturals).size!==naturals.length)return null;let gaps;for(let start=predecessorStart===null?LOWEST_STRAIGHT_RANK:predecessorStart+1;start<=HIGHEST_STRAIGHT_RANK-STRAIGHT_LENGTH+1;start+=1){let ranks=Array.from({length:STRAIGHT_LENGTH},(_,index)=>start+index);if(naturals.every(rank=>ranks.includes(rank))&&(gaps=ranks.filter(rank=>!naturals.includes(rank)),predecessorStart!==null))break}return gaps?[...cards.map(card=>({card_id:card.id,wild_num:card.wildSkill?gaps.shift():0,spell_num:0,spell_suit:0})),{card_id:0,wild_num:0,spell_num:gaps[0],spell_suit:1}]:null}function qiMouRanks(cards,type){let[count2,group]=QI_MOU_GROUPS.get(type)||[];if(cards.length!==count2||cards.some(card=>card.rank<3||card.rank>17))return[];if(count2===1)return[{rank:cards[0].rank,wild:0}];let natural3=cards.filter(card=>!card.wildSkill),known=natural3.length?natural3:cards,wild=count2-known.length,counts=new Map;for(let card of known)counts.set(card.rank,(counts.get(card.rank)||0)+1);return count2>=4&&counts.size===1&&known[0].rank<16?[]:[...counts].flatMap(([rank,amount])=>{let missing=group-amount;if(rank>=16||missing<0||missing>wild)return[];if(count2-group===2){let side=known.filter(card=>card.rank!==rank);if(side.length===2&&side[0].rank!==side[1].rank)return[]}return[{rank,wild:missing}]})}function qiMouCards(cards,turn){let ranks=qiMouRanks(cards,turn.predecessorType);if(!ranks.length)return null;if(cards.length===1)return[{card_id:cards[0].id}];let stronger=ranks.filter(candidate=>candidate.rank>turn.predecessorMainRank).sort((first,second)=>first.rank-second.rank)[0],substitutions=stronger?.wild||0;return cards.map(card=>{let useWild=!!(card.wildSkill&&substitutions);return useWild&&(substitutions-=1),{card_id:card.id,wild_num:useWild?stronger.rank:0}})}function createPokerSkillActions({send,publish,getSelfSeat,getLandlord,getHand,getSeats,getSkill,getCurrentOption}){let assignments=new Map,usage=new Map,buffs=new Map,ownPiles=new Map,turn=null,menu=null,pending=null,lastState="",lastDetails=new Map;function effectState(seat,id){return buffs.get(seat)?.get(id)||[]}function ownHand(){return items(getHand()).filter(card=>positive(card?.id))}function actionMatches(kind,optionKey2){let current=getCurrentOption();return current?.kind===kind&&current.optionKey===optionKey2}function targetSeats(id){let self=getSelfSeat(),prior=id===GUAN_XING?effectState(self,id):[];return ints(getSeats().map(seat=>seat?.id),seatValue,8).filter(seat=>(seat!==self||id===44)&&!prior.includes(seat))}function regularPlan(id,native){let profile=REGULAR.get(id)
 if(id===8){
  const min=read(()=>native.TargetCountMin),max=read(()=>native.TargetCountMax)
  if(min!=null&&min!==0&&min!==1||min===1&&max!=null&&max!==1)return null
  profile={...profile,targets:min===1||max===1}
 }
 if(!profile||!turn||!actionMatches("play",turn.optionKey))return null;let seat=getSelfSeat();if(!assignments.get(seat)?.skills.includes(id)||effectState(seat,100022).length&&!turn.predecessorCount)return null;let used=usage.get(seat)?.get(id)??0,limit=usageLimit(native);if(limit!==null&&used>=limit||read(()=>native.NeedHasDealCardRight)===!0&&turn.predecessorCount)return null;let hand=ownHand(),targets=profile.targets?targetSeats(id):[];if(profile.targets&&!targets.length||(id===1||id===7||id===8||id===29)&&hand.length<2)return null;let rankBoost=id===WU_SHUANG||id===SHUANG_XIONG,increase=rankBoost?read(()=>native.SkillParam1):null,comparedType=id===WU_SHUANG?1:2;if(rankBoost&&(!positive(increase)||turn.predecessorCount&&(turn.predecessorType!==comparedType||turn.predecessorMainRank===null))||id===QI_MOU&&turn.predecessorMainRank===null||id===LIAN_YING&&turn.predecessorCount&&(turn.predecessorType<1e3||turn.predecessorType>=2e3||turn.predecessorStart===null)||profile.predecessor&&(!turn.predecessorCount||id===29&&(turn.predecessorType>=9e3||hand.length<=turn.predecessorCount))||profile.exchange&&!ownPiles.size)return null;let available=profile.position||id===1||id===8?hand.slice().sort(comparePokerHandCards):hand,cards=[];if(profile.exchange){let ownIds=new Set(hand.map(card=>card.id)),pile=[...ownPiles.values()].filter(card=>!ownIds.has(card.id)).sort(comparePokerCardsByRank);if(!pile.length||!hand.length)return null;cards=[...pile.map(card=>({...card,choiceGroup:"\u6743"})),...hand.slice().sort(comparePokerCardsByRank).map(card=>({...card,choiceGroup:"\u624B\u724C"}))]}else if(profile.position&&available.length){let usedPositions=effectState(seat,id),middle=available.length%2?available[Math.floor(available.length/2)]:null;cards=[available[0],middle,available.at(-1)].filter((card,index)=>card&&!usedPositions[index]&&card.rank<16),cards=[...new Map(cards.map(card=>[card.id,card])).values()]}else id===8?cards=available.slice(0,Math.ceil(available.length/2)):id===1?cards=available.slice(0,Math.ceil(available.length/2)):(profile.cards||profile.predecessor)&&(cards=available);rankBoost&&(cards=cards.filter(card=>card.rank>=3&&card.rank<HIGHEST_STRAIGHT_RANK&&Math.min(HIGHEST_STRAIGHT_RANK,card.rank+increase)>(turn.predecessorMainRank??0)),id===SHUANG_XIONG&&(cards=cards.filter(card=>!card.wildSkill),cards=cards.filter(card=>cards.some(other=>other.id!==card.id&&other.rank===card.rank))));let minimum=profile.exchange?2:profile.predecessor?turn.predecessorCount:profile.cards?.[0]||0,maximum=profile.exchange?2:profile.predecessor?minimum:Math.min(cards.length,profile.cards?.[1]||0);if(cards.length<minimum)return null;let choices=[];if(profile.types){hand.length&&choices.push({id:1,label:"\u5355\u5F20"});let ranks=hand.map(card=>card.rank);if(new Set(ranks).size<ranks.length&&choices.push({id:2,label:"\u5BF9\u5B50"}),!choices.length)return null}return{profile,cards,choices,targets,min:minimum,max:maximum,increase,targetMin:profile.targets&&id!==8?1:0,targetMax:profile.targets?1:0,hand,seat}}function projectState(){let self=getSelfSeat(),skills=(assignments.get(self)?.skills||[]).map(id=>{let native=getSkill?.(id),limit=usageLimit(native),enabled=!menu&&!pending&&!!regularPlan(id,native),info={id,enabled},name=read(()=>native.Name);return typeof name=="string"&&name&&(info.name=name),limit!==null&&(info.remaining=Math.max(0,limit-(usage.get(self)?.get(id)??0))),info}),signature=JSON.stringify([self,skills]);signature!==lastState&&(lastState=signature,publish("skill-state",{seat:self,skills}));for(let{id:seat}of getSeats()){let details={seat,skills:assignments.get(seat)?.skills??[],uses:Object.fromEntries(usage.get(seat)||[]),marks:Array.from(buffs.get(seat)||[],([id,values2])=>({id,...SEAT_MARKS.get(id)?.parameters&&{parameters:values2},...seat===self&&{cards:values2}}))},stamp=JSON.stringify(details);lastDetails.get(seat)!==stamp&&(lastDetails.set(seat,stamp),publish("skill-details",details))}}function setMenu(next){if(!menu&&!next)return;let previous=menu;if(menu=next,!next)publish("skill-options",{seat:getSelfSeat(),skill:null,local:previous.local});else{let{submit,...publicFields}=next;publish("skill-options",publicFields)}projectState()}function request(id,body,action){if(pending)return!1;let optionKey2=menu?.optionKey??turn?.optionKey;return pending={id,optionKey:optionKey2,spell:body.spell_id},send(id,body,action)?(projectState(),!0):(pending=null,!1)}let reply288=null,rid303=0,manualQueue303=[]
function receipt303(rec,status){
 if(!rec?.manual303)return
 manualQueue303.push({k:'receipt303',pkg:'0.3.500',channel:'manual',sid:8,rid:rec.rid,status,option460:rec.option460,elapsed460:Date.now()-rec.at460,code:rec.code,n294:rec.n294})
 if(manualQueue303.length>24)manualQueue303.shift()
}
function qixi351(card,target,token460=null){
 const me=getSelfSeat(),ld=getLandlord?.(),seats=getSeats()
 if(![0,1,2].includes(me)||![0,1,2].includes(ld)||![0,1,2].includes(target)||target===me||me!==ld&&target!==ld)return false
 if(!Array.isArray(seats)||seats.length!==3||![0,1,2].every(i=>seats.some(x=>x?.id===i)))return false
 const count=seats.find(x=>x.id===target)?.count
 if(Number.isInteger(count)&&count<2)return false
 if(menu||pending||!positive(card))return false
 if(token460!==null&&String(turn?.optionKey??"").slice(0,48)!==token460)return false
 const skill=getSkill?.(8),plan=regularPlan(8,skill)
 if(!plan||plan.hand.length<2||!plan.cards.some(c=>c.id===card&&!c.hidden&&!c.disabled))return false
 const min=read(()=>skill.TargetCountMin),max=read(()=>skill.TargetCountMax)
 if(!plan.profile.targets||min!==1&&max!==1||max!=null&&max!==1||!plan.targets.includes(target))return false
 const targets=[target]
 const rec={option358:String(turn?.optionKey??"").slice(0,48),card,target351:target,code:null,used:false,min294:min??null,max294:max??null,n294:1}
 reply288=rec
 if(!request(USE,skillBody(8,[card],targets),"skill")){reply288=null;return false}
 return true
}
function regularSubmit(id,plan,choice2){let cardIds=selection(choice2.cardIds??[],plan.cards.map(card=>card.id),plan.min,plan.max),targets=selection(choice2.targetSeats??[],plan.targets,plan.targetMin,plan.targetMax);if(!cardIds||!targets)return!1;if(id===8){
  if(cardIds.length!==1||!plan.cards.some(c=>c.id===cardIds[0]&&!c.disabled&&!c.hidden))return false
  if(plan.profile.targets){
   const pool=plan.targets.filter(i=>i!==getSelfSeat()&&[0,1,2].includes(i))
   if(!pool.length||targets.some(i=>!pool.includes(i)))return false
   if(!targets.length){
    const ld=getLandlord?.()
    if(![0,1,2].includes(ld))return false
    const best=getSelfSeat()===ld?pool.filter(i=>getSeats().some(t=>t.id===i&&t.count!==1)).sort((a,b)=>a-b)[0]:ld
    if(!pool.includes(best))return false
    targets=[best]
   }
  }
  const rec303={manual303:true,at460:Date.now(),option460:String(turn?.optionKey??"").slice(0,48),rid:++rid303,card:cardIds[0],code:null,n294:targets.length}
  reply288=rec303
  const ok303=request(USE,skillBody(8,cardIds,targets),"skill-choice")
  receipt303(rec303,ok303?"submitted":"rejected")
  if(!ok303)reply288=null
  return ok303
 }
 let effect=plan.profile.types?choice2.option:0;if(plan.profile.types&&!plan.choices.some(item=>item.id===effect))return!1;if(plan.profile.exchange){let fromHand=cardIds.filter(value=>plan.hand.some(card=>card.id===value)),fromPile=cardIds.filter(value=>ownPiles.has(value));return fromHand.length!==1||fromPile.length!==1?!1:request(USE,skillBody(id,[...fromHand,...fromPile]),"skill-choice")}let selected=cardIds.map(value=>plan.cards.find(card=>card.id===value));if(id===LIAN_YING||id===QI_MOU){let put2=id===LIAN_YING?lianYingCards(selected,turn.predecessorStart):qiMouCards(selected,turn);return!!(put2&&request(USE,skillBody(id,[],[],put2),"skill-choice"))}if(id===SHUANG_XIONG&&selected[0].rank!==selected[1].rank)return!1;let put=plan.profile.put?selected.map(card=>{let payload={card_id:card.id};return(id===5||id===18)&&Object.assign(payload,{wild_num:0,spell_num:0,spell_suit:0}),plan.increase&&(payload.wild_num=0,payload.spell_num=Math.min(HIGHEST_STRAIGHT_RANK,card.rank+plan.increase)),payload}):[];return request(USE,skillBody(id,plan.profile.put?[]:cardIds,targets,put,effect),"skill-choice")}function activateSkill(id){if(pending||menu)return!1;let native=getSkill?.(id),plan=regularPlan(id,native);return plan?!plan.min&&!plan.targetMin&&!plan.choices.length?request(USE,skillBody(id),"skill"):(setMenu({seat:plan.seat,skill:id,name:read(()=>native.Name),optionKey:turn.optionKey,index:turn.index,local:!0,...id===8&&{manual301:true,prompt:plan.profile.targets?"选左半区一张牌和目标，未选时农民默认地主，地主默认首个可用对手":"选左半区一张牌"},kind:plan.min?"cards":plan.targetMin?"targets":"choices",cards:plan.cards,targets:plan.targets,min:plan.min,max:plan.max,targetMin:plan.targetMin,targetMax:plan.targetMax,choices:plan.choices,canCancel:!0,...plan.min>0&&!plan.profile.exchange&&{fromHand:!0},...plan.profile.position&&{copyCard:!0,prompt:"\u8BF7\u9009\u62E9\u4E00\u5F20\u624B\u724C\u590D\u5236"},...id===GUAN_XING&&{prompt:read(()=>native.ActiveTip)},...plan.profile.exchange&&{title:"\u6743\u8BA1 \xB7 \u5404\u9009\u4E00\u5F20\u6743\u8BA1\u724C\u548C\u624B\u724C",requiredGroups:["\u6743","\u624B\u724C"]},submit:choice2=>{let current=regularPlan(id,native);return!!(current&&regularSubmit(id,current,choice2))}}),!0):!1}function submitSkillChoice(choice2){return!menu||pending||!choice2||choice2.optionKey!==menu.optionKey||!actionMatches(menu.local?"play":"skill",menu.optionKey)?!1:choice2.cancel===!0?menu.canCancel?menu.local?(setMenu(null),!0):request(CANCEL,{},"skill-choice"):!1:menu.submit(choice2)}function offerServer(data){let index=data.opt_index,optionKey2=keyFor(index),seat=getSelfSeat();if(!optionKey2||(data.opt_seat??0)!==seat&&!items(data.opt_seat_list,8).includes(seat)||!actionMatches("skill",optionKey2))return;let type=data.opt_type,skill=type===1?data.data_use_skill?.spell_id:data.spell_id,effect=data.data_use_skill?.spell_effect??0,native=getSkill?.(skill),hideFaces=read(()=>native.WatchCardWindowHideCardColorAndNumber),supplied=faces(data.data_cards),targets=ints(data.targets,seatValue,8),options=ints(data.options,Number.isSafeInteger,36),base={seat,index,optionKey:optionKey2,skill:skill||0,name:read(()=>native.Name),local:!1,canCancel:type===1,min:0,max:0},choose=(picked,optType,spellId)=>request(CHOOSE,{options:picked,...optType!==void 0&&{opt_type:optType},...positive(spellId)&&{spell_id:spellId}},"skill-choice"),trigger=(cards,chosenTargets)=>request(USE,skillBody(skill,cards,chosenTargets,[],effect),"skill-choice");function publicCards(candidates){let own=new Set([...ownHand().map(card=>card.id),...ownPiles.keys()]),occupied=new Set(candidates.map(card=>card.id)),nextOpaque=1;return candidates.map(card=>{if(!supplied.includes(card)||hideFaces===!1||hideFaces!==!0&&own.has(card.id))return card;for(;occupied.has(nextOpaque);)nextOpaque+=1;return{id:nextOpaque++,hidden:!0,face:"\u6697\u724C"}})}function offerCards(candidates,min,max,submit,{canCancel=base.canCancel,fromHand=!1}={}){let copyCard=type===2&&skill===GUAN_XING,cards=(fromHand?candidates:publicCards(candidates)).map((card,index2)=>copyCard&&candidates[index2].baseRank>=16?{...card,disabled:!0}:card),ids2=cards.filter(card=>!card.disabled).map(card=>card.id);if(!cards.length||!copyCard&&ids2.length<min||new Set(candidates.map(card=>card.id)).size!==cards.length)return!1;let maximum=Math.min(max,ids2.length);return setMenu({...base,kind:"cards",cards,min,max:maximum,canCancel,...fromHand&&{fromHand},...copyCard&&{copyCard},submit(choice2){let picked=selection(choice2.cardIds,ids2,min,maximum);if(!picked)return!1;if(fromHand){let current=ownHand().map(card=>card.id);return picked.every(id=>current.includes(id))&&!!submit(picked)}return!!submit(picked.map(id=>candidates[cards.findIndex(card=>card.id===id)].id))}}),!0}function offerTargets(allowed,submit,canCancel=base.canCancel){return allowed.length?(setMenu({...base,kind:"targets",targets:allowed,targetMin:1,targetMax:1,canCancel,submit(choice2){let picked=selection(choice2.targetSeats,allowed,1,1);return!!(picked&&submit(picked))}}),!0):!1}function offerChoices(choices,submit,canCancel=base.canCancel,kind="choices"){setMenu({...base,kind,choices,canCancel,submit(choice2){let option=choice2.option??(choices.length===1?choices[0].id:null);return choices.some(item=>item.id===option&&item.enabled!==!1)&&submit(option)}})}function offerTrigger(submit){base.askToTrigger=!0,offerChoices([confirmAction],submit,!0,"confirm")}if(type===1&&TRIGGER_CARD_COUNTS.has(skill)){let[min,max]=TRIGGER_CARD_COUNTS.get(skill);if(skill===26&&supplied.length===1){offerTrigger(()=>trigger([supplied[0].id],[]));return}let hand=ownHand(),fromHand=supplied.every(candidate=>hand.some(card=>card.id===candidate.id&&!candidate.virtual));if(offerCards(supplied.length?supplied:hand,min,max,picked=>trigger(picked,[]),{fromHand}))return}if(!(type===1&&TRIGGER_TARGETS.has(skill)&&offerTargets(targets.length?targets:targetSeats(skill),picked=>trigger([],picked)))){if(type===1&&TRIGGER_CONFIRM.has(skill)){offerTrigger(()=>trigger([],[]));return}if(type===2&&CARD_CHOICES.has(skill)){let count2=CARD_CHOICES.get(skill);if(offerCards(supplied,count2,count2,picked=>choose(picked)))return}if(!(type===3&&skill===QIANG_YI&&(options[0]===1&&offerTargets(targets.length?targets:targetSeats(skill),picked=>choose(picked,1,skill),!1)||options[0]===2&&(base.giveFromHand=!0,base.prompt="\u8BF7\u9009\u62E9\u4E00\u5F20\u624B\u724C\u4EA4\u7ED9\u5BF9\u65B9",offerCards(ownHand(),1,1,picked=>choose(picked,2,skill),{canCancel:!1,fromHand:!0}))))&&!(type===3&&skill===49&&offerTargets(targets.length?targets:targetSeats(skill),picked=>choose(picked,1),!1))&&!(type===3&&skill===41&&offerCards(ownHand().filter(card=>card.rank<16&&!card.wild),1,1,picked=>choose(picked),{canCancel:!1,fromHand:!0}))){if(type===3&&skill===37){let count2=read(()=>native.SkillParam2)||1;if(offerCards(ownHand(),count2,count2,picked=>choose(picked),{canCancel:!1,fromHand:!0}))return}if(type===3&&skill===29){offerChoices([{id:1,label:"\u8D28\u7591"}],option=>choose([option]),!0,"confirm");return}if(type===6&&data.options?.length===2&&data.options[0]===0&&data.options[1]===1&&!data.data_cards?.length){if(seat!==(data.opt_seat??0)||seat!==getLandlord())return;let canReveal=!data.params?.length||data.params[0]===1,minimum=data.params?.[1];base.title=base.name="\u660E\u724C\u52A0\u500D",canReveal||(base.reason=positive(minimum)?`\u6B22\u4E50\u8C46\u4E0D\u8DB3 ${minimum}`:"\u6682\u4E0D\u80FD\u660E\u724C\u52A0\u500D"),offerChoices([{id:0,label:"\u4E0D\u660E\u724C"},{id:1,label:"\u660E\u724C\u52A0\u500D",enabled:canReveal}],option=>choose([option],6),!1);return}setMenu({...base,kind:"unsupported",canCancel:!1,reason:"\u5F53\u524D\u7248\u672C\u5C1A\u672A\u8BC6\u522B\u6B64\u6280\u80FD\u9009\u9879",submit:()=>!1})}}}function updateGenerals(data){for(let row of items(data?.notify_generals,8)){let seat=row?.seat_id??0,general=items(row?.generals,4)[0];if(!seatValue(seat)||!positive(general?.id))continue;let prior=assignments.get(seat),skills=ints(general.skills,positive,24);assignments.set(seat,{general:general.id,skills:skills.length||prior?.general!==general.id?skills:prior.skills})}}function updatePlayers(data){for(let row of items(data?.datas,8)){let seat=row?.seat_id??0;if(!row||!seatValue(seat))continue;let counts=usage.get(seat)||new Map;for(let count2 of items(row.skillCnts,30))positive(count2?.k)&&counts.set(count2.k,count2.v??0);usage.set(seat,counts);let states=new Map;for(let buff of items(row.skillDatas,30))positive(buff?.skill)&&states.set(buff.skill,items(buff.datas));buffs.set(seat,states)}}function updateDrawMarks(data){let from=data.from_zone_info,to=data.to_zone_info,self=getSelfSeat();if(data.spell_id!==10||data.move_type!==MOVE_DRAW||from&&from.zone_type!==POKER_ZONE.DECK||to?.zone_type!==POKER_ZONE.HAND||(to.seat_id??0)!==self)return;let cards=faces(data.card_ids).filter(card=>!card.virtual).map(card=>card.id);if(!cards.length)return;let states=buffs.get(self)||new Map;states.set(100010,[...new Set([...states.get(100010)||[],...cards])]),buffs.set(self,states)}function updatePile(data,snapshot=!1){let from=data.from_zone_info,to=data.to_zone_info,own=place=>place?.zone_type===POKER_ZONE.OUTSIDE&&(place.seat_id??0)===getSelfSeat();if(own(from)&&!snapshot)for(let card of items(data.card_ids))ownPiles.delete(card?.card_id);if(!own(snapshot?from:to)||snapshot&&data.is_all!==!0)return;let skill=data.spell_id??data.skill_id,cards=faces(items(data.card_ids).filter(card=>isQuanJiPileCard(card?.spell_area_id,skill)));for(let card of cards)ownPiles.set(card.id,card)}function clearPrompt(){turn=pending=null,setMenu(null),projectState()}function accept(id,protocol){if(protocol?.Id!==id)return;let data=protocol.Data?.ProtoObj??protocol.ProtoObj;if(data){switch(id){case 201001:{let optionKey2=keyFor(data.opt_index);if(optionKey2===turn?.optionKey&&menu?.local)return;let predecessor=items(data.predecessor_cards),ranks=predecessor.map(card=>cardFace(card?.card_id??0,card?.suit,card?.num,card?.wild_num).rank),type=data.predecessor_typ||0,predecessorMainRank=qiMouRanks(ranks.map(rank=>({rank})),type)[0]?.rank??null;turn=(data.opt_seat??0)===getSelfSeat()&&optionKey2?{optionKey:optionKey2,index:data.opt_index,predecessorCount:predecessor.length,predecessorType:type,predecessorStart:consecutiveStart(ranks),predecessorMainRank}:null,pending=null,setMenu(null);break}case 201005:updateDrawMarks(data),updatePile(data);break;case 201013:updateGenerals(data);break;case 201025:data.is_all===!0&&data.spell_id===47&&data.from_zone_info?.zone_type===POKER_ZONE.OUTSIDE&&(data.from_zone_info.seat_id??0)===getSelfSeat()&&(ownPiles.clear(),updatePile(data,!0));break;case 201024:case 201028:case 201032:{if(pending?.id!=={201024:CANCEL,201028:USE,201032:CHOOSE}[id])return;let key=keyFor(data.req_msg?.opt_index??data.opt_index);if(key&&key!==pending.optionKey)return;if(id===201028&&pending.spell===8&&reply288){reply288.code=Number(data.result_id||protocol.errCode||0);receipt303(reply288,reply288.code?"rejected":"accepted")}pending=null,!data.result_id&&!protocol.errCode&&setMenu(null);break}case 201029:{let seat=data.seat??0;if(data.spell_id===8&&seat===getSelfSeat()&&reply288&&data.is_use===true){reply288.used=true;receipt303(reply288,"used")}if(!seatValue(seat)||!positive(data.spell_id))return;let counts=usage.get(seat)||new Map;if(Number.isSafeInteger(data.cnt)&&counts.set(data.spell_id,data.cnt),usage.set(seat,counts),positive(data.data?.skill)){let states=buffs.get(seat)||new Map;states.set(data.data.skill,items(data.data.datas)),buffs.set(seat,states)}seat===getSelfSeat()&&data.is_use===!0&&pending?.id===USE&&pending.spell===data.spell_id&&(pending=null,setMenu(null));break}case 201030:{if(menu?.optionKey===keyFor(data.opt_index)&&!menu.local)return;turn=pending=null,setMenu(null),offerServer(data);break}case 201034:updatePlayers(data);break;case 201035:updateGenerals(data.general_data),buffs.clear(),updatePlayers(data.player_data),ownPiles.clear();for(let row of items(data.zone_data,128))updatePile(row,!0);break;case 201037:{let current=assignments.get(data.seat_id??0);if(current&&data.typ===1){let added=items(data.skill_data,24).filter(row=>row?.k===current.general).map(row=>row.v).filter(positive);current.skills=[...new Set([...current.skills,...added])]}break}}projectState()}}return{accept,qixi351,ready431:()=>{
 if(menu||pending||!turn||!reply288||reply288.code!=null&&reply288.code!==0)return false
 const skill=getSkill?.(8),plan=skill&&regularPlan(8,skill)
 return !!(plan?.profile?.targets&&plan.hand?.length>=2&&plan.targets?.length&&plan.cards?.some(c=>!c.hidden&&!c.disabled))
},drain303:()=>manualQueue303.splice(0),ack288:()=>reply288,activateSkill,submitSkillChoice,clearPrompt,reset(){manualQueue303.length=0;reply288=null;assignments.clear(),usage.clear(),buffs.clear(),ownPiles.clear(),lastDetails.clear(),clearPrompt()}}}var{BOTTOM:BOTTOM3,HAND:HAND3,PLAYED:PLAYED3,OUTSIDE:OUTSIDE3,DISCARD:DISCARD3}=POKER_ZONE,GENERAL_PHASE=101,BID_PHASE2=103,PLAY_PHASE2=202,MOVE_DISCARD=3,MAX_CARDS=54,REVEAL_MS=1700,TRUSTEE_TIMEOUT=2e3,HINT_TIMEOUT=2500,SURRENDER_TIMEOUT=5e3,PROTOCOL={start:201e3,turn:201001,play:201002,playReply:201003,played:201004,move:201005,generalOptions:201006,preselectGeneral:201007,selectGeneral:201010,generalReply:201011,generalResult:201013,bidTurn:201014,bid:201015,bidReply:201016,bidResult:201017,roles:201019,multiplier:201020,phase:201021,over:201022,pass:201023,passReply:201024,zone:201025,playerState:201026,skillUse:201027,skillUseReply:201028,skillUsed:201029,skillPrompt:201030,skillChoice:201031,skillChoiceReply:201032,rate:201033,skillData:201034,snapshot:201035,trust:201036,roleUpdate:201037,seatSync:201038,hint:201069,hintReply:201071,skin:21448,surrender:108042,surrenderReply:108204,surrenderLegacyReply:21289,settlement:21228,settlementPb:108023},values=(value,limit=MAX_CARDS)=>Array.isArray(value)?value.slice(0,limit):[],integer=(value,fallback=0)=>Number.isSafeInteger(value)?value:fallback,rate=value=>Number.isSafeInteger(value)&&value>0?value:null,seatId=(value=0)=>Number.isInteger(value)&&value>=0&&value<8?value:null,cardId=value=>Number.isInteger(value)&&value>0&&value<=4294967295;function optionIndex2(value){return!Number.isInteger(value?.low)||!Number.isInteger(value?.high)||(value.low|0)!==value.low||(value.high|0)!==value.high?null:{low:value.low,high:value.high,unsigned:value.unsigned===!0}}function optionKey(value){let index=optionIndex2(value);return index&&`${index.high}:${index.low}`}function cardsFrom(value){return values(value).map(raw=>{let id=integer(raw?.card_id),dynamicNumber=integer(raw?.num),dynamicSuit=integer(raw?.suit),wild=integer(raw?.wild_num),wildSkill=integer(raw?.wild_spell_id),virtual=raw?.is_virtual===!0,face=cardFace(id,dynamicSuit,dynamicNumber,wild,wildSkill,virtual);return{...face,number:face.rank,dynamicNumber,dynamicSuit,...raw?.spell_area_id&&{areaSkill:raw.spell_area_id}}})}function visibleHandCards(value){return values(value).flatMap(row=>{let position=integer(row?.position_index,0),face=row?.card;return position<0||position>=MAX_CARDS||!cardId(face?.card_id)||face.is_virtual===!0?[]:[{...cardsFrom([face])[0],position}]})}function location(value){return value&&{seat:seatId(value.seat_id),zone:integer(value.zone_type)}}function landlordSeat(value){let row=values(value?.identities,8).find(entry=>entry.identity_type===1);return row?seatId(row.seat_id):null}function publicCount(data,cards){return Math.max(0,integer(data.card_num)||cards.length)}function playSignature(cards){return cards.map(card=>card.id).sort((left,right)=>left-right).join(",")}function putCard(card,wildRank){return{card_id:card.id,spell_num:card.dynamicNumber,spell_suit:card.dynamicSuit,...wildRank!==void 0&&{wild_num:wildRank}}}function createPokerTransport(ctx,scope,match,consume,{acceptsLateResult,knowsHandCard,awaitSnapshot=!1}={}){if(!match||typeof consume!="function"||scope.closed)return null;let{proxy,account,connection,tableId,selfSeat,room}=match;if(!proxy||typeof proxy.M!="function"||typeof proxy.AddEventListener!="function"||typeof proxy.RemoveEventListener!="function"||!account||!room||!Number.isSafeInteger(tableId)||tableId<=0||seatId(selfSeat)!==selfSeat)return null;let ended=!1,bufferedSeatOrder,prompt=null,countdown=null,pending=null,hint=null,phase=null,landlord=null,observedTarget=null,trustee=!1,pendingTrustee=null,surrendering=null,playerTrustees=new Map,lastOptions=new Map,replacedGeneralOptions=new Set,visiblePlayed=new Map,discarded=new Set,hand=new Map,expectedHandCount=null,owner={},now=()=>ctx.window?.performance?.now?.()??Date.now(),sameConnection=()=>read(()=>!scope.closed&&proxy.ConnectedSucess1===!0&&ctx.game.getServerProxy()===proxy&&proxy.ConnId===connection&&String(ctx.native.account().id)===String(account)&&!isPokerReplayActive(ctx.document)&&ctx.game.isReplay?.()!==!0)===!0,sameTable=()=>read(()=>{if(Number(room.TableId)!==tableId||!sameConnection())return!1;let game=ctx.game.getClass?.("GameContext");return game?.IsViewerOrReplay?.()!==!0&&(game?.GetModeType?.()??175)===175&&(game?.GetGroupID?.()??2)===2})===!0;if(!sameTable())return null;let skillActions=createPokerSkillActions({send:sendSkill,publish(type,event){if(type==="skill-options"&&event.copyCard&&!event.fromHand&&observedTarget!==null){let cards=event.cards.filter(card=>!card.hidden&&!card.virtual);cards.length&&emit("visible-hand",{seat:observedTarget,cards,skill:GUAN_XING,remembered:!0}),observedTarget=null}emit(type,event)},getSelfSeat:()=>selfSeat,getLandlord:()=>landlord,getHand:()=>[...hand.values()],getSeats:()=>match.seats||[],getSkill:id=>pokerSkill(ctx,id),getCurrentOption:()=>prompt&&now()<prompt.expiresAt?{kind:prompt.kind,optionKey:prompt.key}:null});scope.add(()=>skillActions.reset());function ownSeatStillMatches(allowTrustee=!1){return read(()=>{if(awaitSnapshot||room.IsGameStart!==!0||proxy.CacheStarted===!0||proxy.IsOffline===!0)return!1;let game=ctx.game.getClass?.("GameContext"),seat=game?.SelfSeat;if(game?.CanOperationInGame?.()===!1||!allowTrustee&&seat?.IsAiControl===!0)return!1;let player=seat?.PlayerInfo?.ClientId;if(Number.isInteger(game?.SelfSeatIndex)&&player!=null)return game.SelfSeatIndex===selfSeat&&String(player)===String(account);let self=room.GetTableSeatInfoByUserId(account);return String(self?.ClientId)===String(account)&&Number(self?.SeatID)===selfSeat&&!self.IsViewer})===!0}function canUseTableActions(){return!ended&&!surrendering&&sameTable()&&ownSeatStillMatches(!0)}let isLandlord=()=>landlord===selfSeat,canSurrender=()=>isLandlord()&&canUseTableActions();function surrender(){if(!canSurrender())return!1;let request=surrendering={};return emit("surrender",{waiting:!0,message:"\u6B63\u5728\u7B49\u5F85\u6295\u964D\u786E\u8BA4"}),send(PROTOCOL.surrender,{type:0})?(scope.timeout(()=>{surrendering!==request||request.accepted||(surrendering=null,sameTable()&&!ended&&emit("surrender",{message:"\u6295\u964D\u672A\u83B7\u786E\u8BA4"}))},SURRENDER_TIMEOUT),!0):(surrendering=null,emit("surrender",{message:"\u6295\u964D\u8BF7\u6C42\u672A\u80FD\u53D1\u9001"}),!1)}function updateTrustees(data){for(let row of values(data?.state_list,8)){if(!row)continue;let seat=seatId(row.seat);if(seat===null||!match.seats?.some(player=>player.id===seat))continue;let enabled=row?.is_trust===!0||row?.is_trust===1,changed=(playerTrustees.get(seat)??!1)!==enabled;playerTrustees.set(seat,enabled),seat===selfSeat&&(trustee=enabled,pendingTrustee?.desired===enabled&&(pendingTrustee=null)),(changed||seat===selfSeat)&&emit("trustee",{seat,enabled,changed,pending:pendingTrustee!==null})}}function clearPrompt(){prompt=null,countdown=null,pending=null,hint=null,skillActions.clearPrompt()}function emit(type,event){read(()=>consume(type,event))}function receive(id,handler){let isResult=id===PROTOCOL.settlement||id===PROTOCOL.settlementPb,surrenderReply2=id===PROTOCOL.surrenderReply||id===PROTOCOL.surrenderLegacyReply,resetsSeatOrder=id===PROTOCOL.start||id===PROTOCOL.over,callback=event=>{let protocol=event?.Protocol;if(protocol?.Id!==id||awaitSnapshot&&id!==PROTOCOL.snapshot&&id!==PROTOCOL.seatSync&&!resetsSeatOrder&&!isResult||!sameTable()&&!((isResult||surrenderReply2&&surrendering)&&room.TableId===0&&sameConnection()&&acceptsLateResult?.())||(resetsSeatOrder&&(bufferedSeatOrder=void 0),awaitSnapshot&&resetsSeatOrder))return;let data=protocol.Data?.ProtoObj??protocol.ProtoObj;(isResult||surrenderReply2||id===PROTOCOL.over||id===PROTOCOL.skin||data&&typeof data=="object")&&read(()=>handler(data,protocol))};proxy.AddEventListener(id,owner,callback),scope.add(()=>proxy.RemoveEventListener(id,owner,callback))}function receiveWithSkill(id,handler){receive(id,(data,protocol)=>{handler?.(data,protocol)!==!1&&skillActions.accept(id,protocol)})}function offer(kind,data,details={}){let seat=seatId(data.opt_seat),index=optionIndex2(data.opt_index),seconds=Math.max(0,integer(data.opt_time)),backupSeconds=Math.max(0,integer(data.backup_time)),key=optionKey(index);if(kind==="general"&&replacedGeneralOptions.has(key))return null;if(kind==="general"&&data.is_replace===!0)return seat!==selfSeat||prompt?.kind!==kind||now()>=prompt.expiresAt?null:(key&&key!==prompt.key&&(replacedGeneralOptions.add(prompt.key),prompt.key=key,prompt.index=index,lastOptions.set(kind,key)),Object.assign(prompt,details),pending?.request===PROTOCOL.selectGeneral&&!prompt.candidates.includes(pending.general)&&(pending=null),{seat,seconds,backupSeconds,actionable:!0,optionKey:prompt.key,replacement:!0,awaitingConfirmation:pending?.request===PROTOCOL.selectGeneral});if(key&&lastOptions.get(kind)===key)return null;if(key&&lastOptions.set(kind,key),clearPrompt(),!ended&&seat!==null&&(seat!==selfSeat||index)&&seconds+backupSeconds>0){let timeout=(seconds+backupSeconds)*1e3,startsAt=now();if(countdown={kind,seat,startsAt,regularUntil:startsAt+seconds*1e3,expiresAt:startsAt+timeout},seat!==selfSeat)return{seat,seconds,backupSeconds,actionable:!1,optionKey:key};let offered=prompt={kind,index,key,expiresAt:countdown.expiresAt,...details};scope.timeout(()=>{prompt===offered&&(sameTable()&&emit("prompt-expired",{optionKey:offered.key}),clearPrompt())},timeout)}return{seat,seconds,backupSeconds,actionable:!!prompt,optionKey:key}}function acknowledge(request,data,protocol){if(!pending||pending.request!==request)return!1;let{action}=pending,key=optionKey(data.req_msg?.opt_index);if(key&&optionKey(pending.index)!==key||action==="general"&&Array.isArray(data.req_msg?.general_ids)&&!data.req_msg.general_ids.includes(pending.general)||pending.spell!=null&&data.req_msg?.spell_id!=null&&data.req_msg.spell_id!==pending.spell)return!1;let acknowledgedKey=optionKey(pending.index),code=integer(data.result_id)||integer(protocol.errCode);code&&pending.spell===GUAN_XING&&(observedTarget=null);const manual301=pending.spell===8&&action==="skill-choice"&&pending.kind==="play"
 let keepPlay=pending.kind==="play"&&(action==="skill"||action==="skill-choice");return pending=null,!code&&!keepPlay&&(action==="skill-choice"?clearPrompt():prompt=countdown=null),emit("ack",{action,optionKey:acknowledgedKey,accepted:code===0,code,message:manual301&&code?"奇袭未生效（"+code+"）"+(typeof data.error_msg==="string"?data.error_msg:""):typeof data.error_msg=="string"?data.error_msg:""}),!0}function canDispatch(kind){return!ended&&!surrendering&&!trustee&&!pendingTrustee&&sameTable()&&ownSeatStillMatches()&&!pending&&prompt?.kind===kind&&now()<prompt.expiresAt}function send(id,message){try{return proxy.M(id,message),!0}catch{return!1}}let hasCompleteHand=()=>hand.size>0&&hand.size===expectedHandCount;function handKey(){let cards=[...hand.values()].sort((a,b)=>a.id-b.id);return JSON.stringify(cards.map(({id,dynamicNumber,dynamicSuit,wild,wildSkill})=>[id,dynamicNumber,dynamicSuit,wild,wildSkill]))}function showNextHint(current,waited=!1){let choice2=current.choices[current.next];choice2&&(current.next=(current.next+1)%current.choices.length),emit("hint",{optionKey:current.key,choice:choice2,waited,choices:current.choices})}function requestHint(fresh126=false){if(!canDispatch("play")||!hasCompleteHand())return!1;let{key,index}=prompt,cards=handKey();if(hint?.key===key&&hint.cards===cards&&(fresh126!==true||!hint.choices))return hint.choices&&showNextHint(hint),!0;let request={key,cards,next:0};hint=request,emit("hint-pending",{optionKey:key});let timeout=()=>{hint!==request||request.choices||(hint=null,sameTable()&&prompt?.key===key&&emit("hint",{optionKey:key,waited:!0}))};return send(PROTOCOL.hint,{opt_index:index})?scope.timeout(timeout,HINT_TIMEOUT):timeout(),!0}function dispatch(action,kind,id,payload,observedSeat=null){if(!canDispatch(kind))return!1;let message=payload(prompt);return message?(pending={action,kind,request:id,index:prompt.index,...action==="general"&&{general:message.general_ids[0]},...id===PROTOCOL.skillUse&&{spell:message.spell_id}},observedSeat!==null&&(observedTarget=observedSeat),send(id,message)?!0:(observedSeat!==null&&(observedTarget=null),pending=null,!1)):!1}function sendSkill(id,body,action){if(!body||typeof body!="object")return!1;if(id===PROTOCOL.skillUse&&cardId(body.spell_id)){if(action==="skill")return dispatch(action,"play",id,({index})=>({...body,opt_index:index}));if(action==="skill-choice"&&(prompt?.kind==="play"||prompt?.kind==="skill")){let target=body.spell_id===GUAN_XING?observationTarget(body.targets):null;return dispatch(action,prompt.kind,id,({index})=>({...body,opt_index:index}),target)}}return action==="skill-choice"&&(id===PROTOCOL.skillChoice||id===PROTOCOL.pass)?dispatch(action,"skill",id,({index})=>({...body,opt_index:index})):!1}function observationTarget(targets){return targets?.length===1&&targets[0]!==selfSeat&&match.seats?.some(seat=>seat.id===targets[0])?targets[0]:null}receive(PROTOCOL.start,data=>{ended||(hand.clear(),visiblePlayed.clear(),discarded.clear(),expectedHandCount=0,phase=null,landlord=null,observedTarget=null,trustee=!1,pendingTrustee=null,surrendering=null,playerTrustees.clear(),lastOptions.clear(),replacedGeneralOptions.clear(),clearPrompt(),skillActions.reset(),emit("start",{baseScore:integer(data.base_score,null),multiplier:rate(data.base_multiplier)}))}),receive(PROTOCOL.multiplier,data=>{ended||emit("multiplier",{score:integer(data.base_score,null),rate:rate(pokerMultiplier(integer(data.current_multiplier))),reason:integer(data.change_reason)})}),receive(PROTOCOL.rate,data=>{!ended&&rate(data.rate)!==null&&emit("base-rate",{rate:data.rate})}),receive(PROTOCOL.hintReply,data=>{if(!canDispatch("play")||optionKey(data.opt_index)!==prompt.key||data.table_id&&data.table_id!==tableId||data.uid&&String(data.uid)!==String(account)||data.seat_id!=null&&data.seat_id!==selfSeat)return;let{key}=prompt,cards=handKey(),waiting=hint?.key===key&&!hint.choices;if(waiting&&(!hasCompleteHand()||hint.cards!==cards)){hint=null,emit("hint",{optionKey:key,waited:!0});return}if(!hasCompleteHand()||hint?.key===key&&hint.cards===cards&&hint.choices)return;let choices=data.success===!0?values(data.reqs,128).flatMap(request=>{let picked=values(request?.putCards),ids2=picked.map(card=>card?.card_id);return!ids2.length||new Set(ids2).size!==ids2.length||!ids2.every(id=>hand.has(id))?[]:[{ids:ids2,wildRanks:new Map(picked.filter(card=>card.wild_num>=3&&card.wild_num<=15).map(card=>[card.card_id,card.wild_num]))}]}):[];hint={key,cards,choices,next:0},waiting&&showNextHint(hint,!0)}),receive(PROTOCOL.skin,(_data,protocol)=>{if(ended||!Array.isArray(protocol.GeneralSkinList))return;let player=match.seats?.find(({id,clientId})=>protocol.Type===5?protocol.ClientID===id:protocol.ClientID===clientId);if(player)for(let skin of values(protocol.GeneralSkinList,8))!cardId(skin?.GeneralID)||!Number.isSafeInteger(skin.SkinID)||skin.SkinID<0||emit("skin",{seat:player.id,general:skin.GeneralID,skin:skin.SkinID,skinDynamic:skin.IsDynamic===!0,skinType:Math.max(1,integer(skin.SkinType)),lookup:[0,2,5].includes(protocol.Type),...cardId(skin.RealGeneralID)&&{realGeneral:skin.RealGeneralID}})}),receiveWithSkill(PROTOCOL.turn,data=>{if(ended)return!1;let predecessorCards=cardsFrom(data.predecessor_cards),canPass=predecessorCards.length>0,turn=offer("play",data,{canPass});if(!turn)return!1;observedTarget=null,canPass||visiblePlayed.clear();let predecessorSeat=seatId(data.predecessor_seat_id),challenge=null;if(turn.actionable&&canPass&&predecessorSeat!==null){let previous=visiblePlayed.get(predecessorSeat),matches=previous?.signature===playSignature(predecessorCards);(!matches||!previous.complete)&&(challenge={seat:predecessorSeat,count:predecessorCards.length,cards:matches?previous.publicCards:[],cardType:integer(data.predecessor_typ)})}emit("turn",{...turn,canPass,challenge})}),receive(PROTOCOL.phase,data=>{let next=integer(data.phase),seat=seatId(data.cur_seat_id),valid=countdown?.kind==="general"&&next===GENERAL_PHASE||countdown?.kind==="bid"&&next===BID_PHASE2||countdown?.kind==="play"&&next===PLAY_PHASE2&&seat===countdown.seat||countdown?.kind==="skill"&&(phase===null||phase===next);phase=next,valid||clearPrompt(),emit("phase",{seat,phase})}),receiveWithSkill(PROTOCOL.move,data=>{let from=location(data.from_zone_info),to=location(data.to_zone_info),fromSelf=from?.seat===selfSeat&&from.zone===HAND3,toSelf=to?.seat===selfSeat&&to.zone===HAND3,opponentHand=[from,to].some(place=>place?.zone===HAND3&&place.seat!==selfSeat),skill=integer(data.spell_id),playReturn=from?.zone===PLAYED3&&to?.zone===HAND3,publicPlayReturn=playReturn&&PUBLIC_PLAY_RETURNS.has(skill),bluffReturn=playReturn&&skill===29&&from.seat===to.seat,discardReturn=from?.zone===DISCARD3&&to?.zone===HAND3&&skill===36,toVisible=to?.zone===HAND3?visibleHandCards(data.to_visible_hand_cards):[],sentCards=cardsFrom(data.card_ids),cards=publicPlayReturn&&toVisible.length&&!sentCards.some(card=>cardId(card.id))?toVisible.slice():sentCards,count2=publicCount(data,cards),known=cards.filter(card=>cardId(card.id)&&!card.virtual),realCount=to?.zone===PLAYED3?Math.max(0,count2-cards.filter(card=>card.virtual).length):count2,played=from?.zone===PLAYED3?visiblePlayed.get(from.seat):null,publicGains=publicPlayReturn?known:bluffReturn?known.filter(card=>played?.unveiledIds?.has(card.id)):discardReturn?known.filter(card=>discarded.has(card.id)):[],removedPlayedIds;if(from?.zone===PLAYED3){let visible2=played?.remainingIds;removedPlayedIds=[...new Set(cards.map(card=>card.id).filter(id=>visible2?.has(id)))];for(let id of removedPlayedIds)visible2.delete(id);if(removedPlayedIds.length<count2&&visible2?.clear(),played?.unveiledIds){for(let card of known)played.unveiledIds.delete(card.id);new Set(known.map(card=>card.id)).size<count2&&played.unveiledIds.clear()}played&&count2>0&&(played.complete=!1,played.hiddenCount&&(played.hiddenCount=Math.max(0,played.hiddenCount-count2)))}if(fromSelf){if(known.length===realCount)for(let card of known)hand.delete(card.id);else hand.clear();expectedHandCount!==null&&(expectedHandCount=Math.max(0,expectedHandCount-realCount))}if(toSelf){for(let card of known)hand.set(card.id,card);expectedHandCount!==null&&(expectedHandCount+=count2)}let publicDiscard=from?.zone===HAND3&&to?.zone===DISCARD3&&data.move_type===MOVE_DISCARD,publicBottom=from?.zone===BOTTOM3&&landlord!==null,sweep=from?.zone===PLAYED3&&to?.zone===DISCARD3,inPublicPile=card=>publicSkillPileName(card.areaSkill||skill),publicPileMove=(from?.zone===OUTSIDE3||to?.zone===OUTSIDE3)&&cards.some(inPublicPile),shown=sweep?cards.filter(card=>removedPlayedIds.includes(card.id)):publicPlayReturn?publicGains:!opponentHand||fromSelf||toSelf||publicDiscard||publicBottom?cards:bluffReturn?publicGains:from?.zone===DISCARD3?cards.filter(card=>discarded.has(card.id)):publicPileMove?cards.map(card=>inPublicPile(card)?card:{id:0,areaSkill:card.areaSkill}):[];if(from?.zone===DISCARD3)if(known.length<count2)discarded.clear();else for(let card of known)discarded.delete(card.id);if(to?.zone===DISCARD3)for(let card of shown.filter(card2=>cardId(card2.id)&&!card2.virtual))discarded.size>=108&&discarded.delete(discarded.values().next().value),discarded.add(card.id);let fromVisible=from?.zone===HAND3?visibleHandCards(data.from_visible_hand_cards):[],explicitIds=new Set(toVisible.map(card=>card.id));toVisible.push(...publicGains.filter(card=>!explicitIds.has(card.id)));let removedVisibleIds=new Set(fromVisible.map(card=>card.id)),confirmedDepartures=!1;if(knowsHandCard&&from?.zone===HAND3&&(to?.zone!==HAND3||from.seat!==to.seat)){for(let card of known)knowsHandCard(from.seat,card.id)&&removedVisibleIds.add(card.id);confirmedDepartures=new Set(known.map(card=>card.id)).size===realCount}emit("move",{from,to,count:count2,cards:shown,realCount,skill,...removedPlayedIds&&{removedPlayedIds},...removedVisibleIds.size&&{removedVisibleIds:[...removedVisibleIds]},...confirmedDepartures&&{confirmedDepartures},...toVisible.length&&{toVisible,...(publicPlayReturn||bluffReturn||discardReturn)&&{visibleSkill:skill}}})});function projectPile(data,snapshot=!1){let place=location(data.from_zone_info);if(place?.seat===null||place?.zone!==OUTSIDE3||data.is_all!==!0)return;let faces2=cardsFrom(data.card_ids),skill=integer(data.spell_id),cards=snapshot&&place.seat!==selfSeat?faces2.map(card=>publicSkillPileName(card.areaSkill||skill)?card:{id:0,areaSkill:card.areaSkill}):faces2;emit("skill-pile",{seat:place.seat,skill,cards,count:publicCount(data,cards)})}function exposedBottom(data){return landlord===null?[]:cardsFrom(data?.card_ids).filter(card=>cardId(card.id)&&!card.virtual).slice(0,3)}receiveWithSkill(PROTOCOL.zone,data=>{let place=location(data.from_zone_info);if(place?.zone===BOTTOM3){let cards2=exposedBottom(data);cards2.length&&emit("bottom",{cards:cards2});return}if(place?.zone===PLAYED3&&data.is_all===!0&&data.opt_seat_id===255){let play=visiblePlayed.get(place.seat);if(play?.hiddenCount>0){let cards2=cardsFrom(data.card_ids),ids2=new Set(cards2.filter(card=>cardId(card.id)&&!card.virtual).map(card=>card.id));ids2.size===cards2.length&&ids2.size===play.hiddenCount&&publicCount(data,cards2)===ids2.size&&(play.unveiledIds=ids2)}}if(place?.zone===OUTSIDE3&&projectPile(data),place?.zone!==HAND3||place.seat===null)return;let visible2=visibleHandCards(data.visible_hand_cards),count2=publicCount(data,values(data.card_ids));if((visible2.length||data.is_all===!0&&(!count2||Array.isArray(data.visible_hand_cards)))&&emit("visible-hand",{seat:place.seat,cards:visible2,full:data.is_all===!0,skill:integer(data.spell_id)}),place.seat!==selfSeat)return;let cards=cardsFrom(data.card_ids).filter(card=>card.id&&!card.virtual);if(data.is_all===!0)hand=new Map(cards.map(card=>[card.id,card])),expectedHandCount=publicCount(data,cards);else if(data.spell_id)for(let card of cards)hand.has(card.id)&&hand.set(card.id,card);else return;emit("hand",{cards:[...hand.values()],count:expectedHandCount,...data.is_all===!0&&{complete:cards.length===hand.size&&hand.size===expectedHandCount}})}),receive(PROTOCOL.played,data=>{let seat=seatId(data.seat_id);if(seat===null)return;clearPrompt();let cards=cardsFrom(data.cards),hidden=data.hide_put===!0,shown=hidden&&seat!==selfSeat?[]:cards,count2=publicCount(data,cards),complete=shown.length>0&&shown.length===count2&&shown.every(card=>cardId(card.id)||card.virtual);visiblePlayed.set(seat,{publicCards:hidden?[]:shown,complete,signature:complete?playSignature(shown):null,remainingIds:new Set(shown.map(card=>card.id).filter(cardId)),...hidden&&{hiddenCount:count2}}),emit("played",{seat,cards:shown,count:count2,cardType:integer(data.put_typ),score:integer(data.put_score),hidden})}),receive(PROTOCOL.playReply,(data,protocol)=>acknowledge(PROTOCOL.play,data,protocol)),receiveWithSkill(PROTOCOL.passReply,(data,protocol)=>acknowledge(PROTOCOL.pass,data,protocol)),receive(PROTOCOL.generalOptions,data=>{if(ended||seatId(data.opt_seat)!==selfSeat)return;let ids2=values(data.general_ids,32),details=new Map(values(data.generals,32).map(general=>[general?.id,general])),candidates=[...new Set((ids2.length?ids2:[...details.keys()]).filter(cardId))];if(!candidates.length)return;let replaceable=new Set(candidates.filter(id=>!(details.get(id)?.replaceTimes>=1))),offered=offer("general",data,{candidates,replaceable});offered&&emit("general-options",{...offered,candidates:candidates.map(id=>{let skills=details.get(id)?.skills;return{id,...!replaceable.has(id)&&{canSwap:!1},...Array.isArray(skills)&&{skills:values(skills,32).filter(cardId)}}})})}),receive(PROTOCOL.generalReply,(data,protocol)=>acknowledge(PROTOCOL.selectGeneral,data,protocol));function projectGenerals(data,snapshot=!1){for(let row of values(data?.notify_generals,8)){let seat=seatId(row?.seat_id),general=row?.generals?.[0];if(seat===null||!cardId(general?.id))continue;seat===selfSeat&&prompt?.kind==="general"&&clearPrompt();let hasSkin=Object.hasOwn(general,"skin")&&Number.isSafeInteger(general.skin)&&general.skin>=0;emit("general",{seat,general:general.id,...hasSkin&&{skin:general.skin,...Object.hasOwn(general,"skin_dynamic")&&{skinDynamic:general.skin_dynamic===1||general.skin_dynamic===!0}},skills:values(general.skills,32).filter(cardId),...snapshot&&{snapshot:!0}})}}receiveWithSkill(PROTOCOL.generalResult,data=>projectGenerals(data)),receive(PROTOCOL.bidTurn,data=>{if(ended)return;let offered=offer("bid",data);offered&&emit("bid-turn",{...offered,grab:integer(data.grab_times)>0})}),receive(PROTOCOL.bidReply,(data,protocol)=>acknowledge(PROTOCOL.bid,data,protocol)),receive(PROTOCOL.bidResult,data=>{let seat=seatId(data.seat_id);seat!==null&&(countdown?.kind==="bid"&&countdown.seat===seat&&clearPrompt(),emit("bid",{seat,bid:integer(data.grab)>0,grabTimes:integer(data.grab_times)}))}),receive(PROTOCOL.roles,data=>{let seat=landlordSeat(data);seat!==null&&(landlord=seat,countdown?.kind==="bid"&&clearPrompt(),emit("landlord",{seat}))}),receiveWithSkill(PROTOCOL.skillPrompt,data=>{if(ended)return!1;if(data.opt_type===6&&values(data.data_cards).length){let key=optionKey(data.opt_index);if(key&&lastOptions.get("skill")===key)return!1;key&&lastOptions.set("skill",key),lastOptions.delete("play"),clearPrompt(),emit("action-closed",{});let seat=seatId(data.opt_seat);if(data.spell_id!==17||seat===null)return!1;let cards=cardsFrom(data.data_cards).map((card,index)=>cardId(card.id)?card:{id:-index-1,hidden:!0}),reveal={seat,cards};return emit("reveal",reveal),scope.timeout(()=>{sameTable()&&emit("reveal-ended",reveal)},REVEAL_MS),!1}let includesSelf=values(data.opt_seat_list,8).includes(selfSeat);if(!offer("skill",includesSelf?{...data,opt_seat:selfSeat}:data))return!1;lastOptions.delete("play"),emit("action-closed",{})}),receiveWithSkill(PROTOCOL.skillUseReply,(data,protocol)=>acknowledge(PROTOCOL.skillUse,data,protocol)),receiveWithSkill(PROTOCOL.skillUsed,data=>{let seat=seatId(data.seat);if(!ended&&seat!==null&&match.seats?.some(player=>player.id===seat)&&cardId(data.spell_id)){let targets=values(data.targets,8).filter(id=>Number.isInteger(id)&&seatId(id)!==null);seat===selfSeat&&data.spell_id===GUAN_XING&&data.is_use!==!1&&(observedTarget=observationTarget(targets)??observedTarget),emit("skill-used",{seat,skill:data.spell_id,effect:integer(data.spell_effect),targets})}pending?.request===PROTOCOL.skillUse&&pending.spell===data.spell_id&&seatId(data.seat)===selfSeat&&data.is_use===!0&&acknowledge(PROTOCOL.skillUse,{},{})}),receiveWithSkill(PROTOCOL.skillChoiceReply,(data,protocol)=>acknowledge(PROTOCOL.skillChoice,data,protocol)),receiveWithSkill(PROTOCOL.skillData),receiveWithSkill(PROTOCOL.roleUpdate),receive(PROTOCOL.playerState,updateTrustees),receive(PROTOCOL.seatSync,data=>{if(ended)return;let rows=values(data.infos,8).filter(row=>row&&typeof row=="object"&&!Array.isArray(row)),updates=seatOrderUpdates(rows.map(row=>({seat:row.seat===void 0?0:row.seat,showSeat:row.show_seat===void 0?0:row.show_seat})),match.seats||[]);if(!updates.length)return;let order={updates,skill:integer(data.spell_id),seat:seatId(data.spell_seat),targets:values(data.spell_targets,8)};awaitSnapshot?bufferedSeatOrder=order:emit("seat-order",order)}),receiveWithSkill(PROTOCOL.snapshot,data=>{let base=data.base_data;if(base?.table_id!==tableId||base.model_id!==175||base.sec_id!==2||ended)return!1;awaitSnapshot=!1;let seatOrder=bufferedSeatOrder;bufferedSeatOrder=void 0,clearPrompt(),observedTarget=null,lastOptions.clear(),replacedGeneralOptions.clear(),visiblePlayed.clear(),discarded.clear(),phase=integer(base.phase),landlord=landlordSeat(data.role_data);let own=null,bottom=[],tableCards=[],visibleHands=[],counts={};for(let row of values(data.zone_data,128)){let place=location(row.from_zone_info);if(!(!place||row.is_all!==!0)){if(place.zone===BOTTOM3&&(bottom=exposedBottom(row)),place.zone===PLAYED3){let cards=cardsFrom(row.card_ids),count2=publicCount(row,cards);if(count2>0){let shown=cards.filter(card=>cardId(card.id));tableCards.push({seat:place.seat,cards:shown,count:count2,combination:integer(row.put_typ)}),visiblePlayed.set(place.seat,{remainingIds:new Set(shown.map(card=>card.id))})}}if(place.zone===DISCARD3)for(let card of cardsFrom(row.card_ids))cardId(card.id)&&!card.virtual&&discarded.add(card.id);if(place.zone===HAND3&&place.seat!==null){counts[place.seat]=publicCount(row,values(row.card_ids)),place.seat===selfSeat&&(own=cardsFrom(row.card_ids).filter(card=>card.id&&!card.virtual));let cards=visibleHandCards(row.visible_hand_cards);cards.length&&visibleHands.push({seat:place.seat,cards,skill:integer(row.spell_id)})}}}hand=new Map((own??[]).map(card=>[card.id,card])),expectedHandCount=counts[selfSeat]??null,emit("sync",{seat:seatId(base.cur_player_seat),phase,hand:own,counts,landlord,...rate(data.game_data?.rate)!==null&&{rate:data.game_data.rate},...bottom.length&&{bottom},...tableCards.length&&{tableCards},...discarded.size&&{discarded:[...discarded]},...visibleHands.length&&{visibleHands}}),seatOrder&&emit("seat-order",seatOrder),projectGenerals(data.general_data,!0);for(let row of values(data.zone_data,128))projectPile(row,!0);updateTrustees(data.player_state)}),receive(PROTOCOL.over,()=>{ended||(ended=!0,clearPrompt(),skillActions.reset(),emit("end",{}))});function surrenderReply(data,protocol){if(!surrendering||surrendering.accepted||(protocol.SeatId??data?.seatId??0)!==selfSeat)return;let result=protocol.Result??data?.result??protocol.errCode??(data?0:null);if(Number.isSafeInteger(result)){if(result===0){surrendering.accepted=!0,clearPrompt(),emit("surrender",{accepted:!0,waiting:!0,message:"\u5DF2\u6295\u964D\uFF0C\u7B49\u5F85\u7ED3\u7B97"});return}surrendering=null,emit("surrender",{message:result===3?"\u5F53\u524D\u672A\u5230\u53EF\u6295\u964D\u65F6\u95F4":"\u670D\u52A1\u5668\u672A\u63A5\u53D7\u6295\u964D"})}}receive(PROTOCOL.surrenderReply,surrenderReply),receive(PROTOCOL.surrenderLegacyReply,surrenderReply);function settle(data,protocol){let model=protocol.GameModel??data?.gamemodel,mode=protocol.ModeType??data?.label_model,section=protocol.GoupID??data?.section,table=protocol.TableID??data?.table_id;if(model!==47||mode&&mode!==175||section&&section!==2||table&&Number(table)!==tableId)return;let legacy=!Array.isArray(data?.game_results),own=values(legacy?protocol.Players:data?.game_results,8).find(row=>row&&seatId(legacy?row.SeatID:row.seat_id)===selfSeat);if(!own)return;let result=integer(legacy?own.Result:own.result??0,null);if(result===null)return;let beans=integer(legacy?own.Param1:own.param1,null);ended=!0,bufferedSeatOrder=void 0,surrendering=null,clearPrompt(),skillActions.reset();let player={seat:selfSeat,result,beans,role:integer(legacy?own.Figure:own.figure,null)},raw=legacy?null:{...data,playercnt:1,game_results:[own]};emit("end",{settled:!0,player,settlement:{raw,protocol,beans}})}receive(PROTOCOL.settlement,settle),receive(PROTOCOL.settlementPb,settle);function setTrustee(desired){if(desired)return!1;if(desired===trustee||!canUseTableActions()||pendingTrustee||pending)return!1;let request={desired};return pendingTrustee=request,send(PROTOCOL.trust,{open_trust:request.desired})?(pendingTrustee===request&&emit("trustee",{seat:selfSeat,enabled:trustee,pending:!0}),scope.timeout(()=>{pendingTrustee===request&&(pendingTrustee=null,sameTable()&&emit("trustee",{seat:selfSeat,enabled:trustee,pending:!1}))},TRUSTEE_TIMEOUT),!0):(pendingTrustee===request&&(pendingTrustee=null),!1)}return{isSynchronized:()=>!awaitSnapshot,canUseTableActions,isLandlord,canSurrender,surrender,requestHint,setTrustee,toggleTrustee:()=>setTrustee(!trustee),countdown(){return countdown&&now()<countdown.expiresAt&&sameTable()?countdown:null},play(ids2,wildRanks=new Map){return!Array.isArray(ids2)||ids2.length===0||ids2.length>MAX_CARDS||ids2.length!==new Set(ids2).size?!1:dispatch("play","play",PROTOCOL.play,({index})=>{if(expectedHandCount!==null&&hand.size!==expectedHandCount)return null;let selected=ids2.map(id=>hand.get(id));if(selected.some(card=>!card)||!(wildRanks instanceof Map))return null;let wildCards=selected.filter(card=>card.wildSkill||card.wild);if([...wildRanks.keys()].some(id=>!wildCards.some(card=>card.id===id)))return null;let allWild=wildCards.length===selected.length,assignments=new Map;for(let card of wildCards){let rank=wildRanks.get(card.id);if(!(allWild&&(rank===void 0||rank===card.baseRank||rank===card.number))){if(allWild||!Number.isInteger(rank)||rank<3||rank>15)return null;assignments.set(card.id,rank)}}return{opt_index:index,putCards:selected.map(card=>putCard(card,assignments.get(card.id)))}})},pass(){return dispatch("pass","play",PROTOCOL.pass,({index,canPass})=>canPass?{opt_index:index}:null)},canSwapGeneral:id=>canDispatch("general")&&prompt.replaceable.has(id),preselectGeneral(id){return canDispatch("general")&&prompt.candidates.includes(id)&&send(PROTOCOL.preselectGeneral,{general_ids:[id]})},selectGeneral(id){return dispatch("general","general",PROTOCOL.selectGeneral,({candidates})=>candidates.includes(id)?{general_ids:[id]}:null)},bid(value){return typeof value!="boolean"?!1:dispatch("bid","bid",PROTOCOL.bid,({index})=>({opt_index:index,grab:value?1:0}))},qixi351:(id,target,token)=>skillActions.qixi351(id,target,token),window460:()=>{
 const a=skillActions.ack288()
 return prompt?.kind==="play"?{key:String(prompt.key??"").slice(0,48),ms:Math.max(0,Math.round(prompt.expiresAt-now())),ready:!!prompt.key&&canDispatch("play")&&hasCompleteHand()&&skillActions.ready431(),code:a?.code,card:a?.card}:null
},ack288:()=>skillActions.ack288(),ready431:()=>skillActions.ready431(),drain303:()=>skillActions.drain303(),activateSkill:id=>skillActions.activateSkill(id),submitSkillChoice:choice2=>skillActions.submitSkillChoice(choice2)}}var SIT="ClientSitdownRep",START="GsCModifyUserseatNtf",RECONNECT="CsClientReconnectinfoNtf",TABLE_INFO="ClientTableinfoRep",SNAPSHOT="decodeMsgGameSnap",RECONNECT_WAIT_MS=8e3,CLASSIC_MODE_WARNING="PC\u7AEF\u672A\u5F00\u542F\u8BE5\u6A21\u5F0F\uFF0C\u65E0\u6CD5\u8FDB\u5165\u6E38\u620F",SETTLEMENT_WAIT_MS=6e3,LEAVE_WAIT_MS=5e3,SKIN_REPLY_WAIT_MS=6e3,liveOpeners=new WeakMap,ACTIONS={play:"play",pass:"pass",general:"selectGeneral","general-preview":"preselectGeneral",bid:"bid",skill:"activateSkill","skill-choice":"submitSkillChoice"};function getRouter(game){return findNativeListenerOwner(game.getDispatcher(),["SWITCH_SCENE"],caller=>typeof caller?.SwitchScene=="function"&&"CurrentScene"in caller)}function getRoom(proxy){return findNativeListenerOwner(proxy,[START],caller=>typeof caller?.ServerProxy_StartGame=="function"&&caller.proxy===proxy)}function getSession(ctx,proxy){let account=ctx.native.account();return account.id&&proxy?.ConnectedSucess1===!0?{account:account.id,nickname:account.nickname,proxy,connection:proxy.ConnId}:null}function sameSession(ctx,match){return!ctx.scope.closed&&ctx.native.account().id===match.account&&ctx.game.getServerProxy()===match.proxy&&match.proxy.ConnectedSucess1===!0&&match.proxy.ConnId===match.connection}function compatibleMode(mode,section){return(mode==null||mode<=0||mode===175)&&(section==null||section<0||section===2)}function verifyTable(ctx,room,proxy,ticket,allowRoomId){let tableId=room?.TableId;if(!Number.isSafeInteger(tableId)||tableId<=0)return null;let session=getSession(ctx,proxy);if(!session)return null;let gameContext=ctx.game.getClass?.("GameContext");if(gameContext?.IsViewer||gameContext?.IsViewerOrReplay?.())return null;let mode=gameContext?.GetModeType?.(),section=gameContext?.GetGroupID?.();if(!compatibleMode(mode,section))return null;let seated=ticket?.tableId===tableId&&sameSession(ctx,ticket)?ticket:null;return seated&&(seated.viewer||!compatibleMode(seated.mode,seated.section))||!(mode===175&&section===2)&&!(seated?.mode===175&&seated.section===2)&&!(allowRoomId&&isPokerTableId(tableId))?null:{...session,tableId}}function readReconnectSeats(rows){if(!Array.isArray(rows))return null;let seats=rows.filter(row=>row&&!row.IsViewer&&Number(row.ClientId)>0).map(row=>({id:row.SeatID,clientId:Number(row.ClientId)}));return seats.length!==3||seats.some(row=>!Number.isSafeInteger(row.clientId)||!Number.isInteger(row.id)||row.id<0||row.id>7)||new Set(seats.map(row=>row.id)).size!==3||new Set(seats.map(row=>row.clientId)).size!==3?null:seats}function readStart(ctx,ticket,data,proxy){if(data?.Id!==21208||data.IsGameStart!==!0||!Array.isArray(data.Infos)||data.Infos.length!==3)return null;let room=getRoom(proxy),identity=verifyTable(ctx,room,proxy,ticket,!0);if(!identity)return null;let players=data.Infos.map(row=>({id:row.SeatID,clientId:row.ClientID}));if(players.some(row=>!Number.isInteger(row.id)||row.id<0||row.id>7||!Number.isSafeInteger(row.clientId)||row.clientId<=0)||new Set(players.map(row=>row.id)).size!==3||new Set(players.map(row=>row.clientId)).size!==3)return null;let own=players.find(row=>String(row.clientId)===identity.account);if(!own||read(()=>room.GetTableSeatInfoByUserId(own.clientId)?.IsViewer)===!0)return null;let seats=players.map(({id,clientId})=>{let info=read(()=>room.GetTableSeatInfoByUserId(clientId)?.SeatPlayerInfo);return{id,clientId,name:String(info?.Nickname||id===own.id&&identity.nickname||`${id+1}\u53F7\u5EA7`).slice(0,64)}});return{...identity,room,selfSeat:own.id,seats}}function openTable(ctx,origin,match,onLeave,onFailure,fromSnapshot,notBefore,managed){let scope=new ResourceScope;managed&&scope.add(managed.close);let fail=error=>{scope.closed||(scope.dispose(),onFailure(match,error))};try{let submit=function(kind,value){if(!active2()||!transport||match.room.IsGameStart!==!0)return!1;let action=state.begin(kind,value);if(!action)return render(),!1;let sent=!1;try{sent=transport[ACTIONS[action.kind]]?.(action.ids??action.value,action.wildRanks)===!0}catch{}finally{sent||state.sendFailed(action),render()}return sent},failAuto=function(reason){try{var w0=ctx.window||window;w0.__XC_POKER_AI_LOG__!==!1&&(w0.console||console).warn('[接管] failAuto → 停止整次托管: '+reason)}catch(e){}autoFailed=!0,managed.fail(reason)},aiTakeover=function(){try{return !!(XC_AI&&XC_AI.isEnabled&&XC_AI.isEnabled()&&XC_AI.takeover&&XC_AI.takeover())}catch(e){return !1}},requestAutoTrustee=function(){},leave=function({escape=!1}={}){if(!(escape?!canEscape():!canLeave())&&state.beginLeave({escape,afterResultTimeout:canLeaveWithoutResult})){if(roomLeft()){onLeave();return}try{match.room.SetChangeTableValue?.(!1),escape?match.room.SendLeaveTable(1,!0):match.room.SendLeaveTable()}catch{}if(!scope.closed){if(roomLeft()){onLeave();return}scope.timeout(()=>{if(active2()&&(escape||(roomLeft()||read(()=>match.room.clientLeavetableRep?.()),!scope.closed&&match.room.TableId===match.tableId&&(settlement||serverEnded)&&read(()=>match.room.ForceResetRoomState?.())),!scope.closed)){if(roomLeft()){onLeave();return}state.leaveFailed(),render()}},LEAVE_WAIT_MS),render()}}},waitForResult=function(){waitingForResult||settlement||(waitingForResult=!0,scope.timeout(()=>{if(!(settlement||!active2())){if(!serverEnded&&!surrendered&&match.room.IsGameStart===!0){waitingForResult=!1;return}if(surrendered){let own={seat_id:match.selfSeat,figure:1,result:1};settlement={raw:{gamemodel:47,label_model:175,section:2,table_id:match.tableId,playercnt:1,game_results:[own]},beans:null},state.receive("end",{settled:!0,player:{seat:match.selfSeat,result:1,role:1}}),schedule();return}serverEnded||state.receive("end"),canLeaveWithoutResult=!0,leave()}},SETTLEMENT_WAIT_MS))},leaveCompleted=function(){return roomLeft()?state.leaving?!0:settlement?!!(view&&!renderQueued&&!view.hasSettlementWindow()):!surrendered&&!waitForClosedResult():(match.room.TableId!==match.tableId||(closedAt=void 0,match.room.IsGameStart===!0?started=!0:started&&waitForResult()),!1)},names=pokerDisplayNames(ctx.game,match.seats,id=>pokerSkill(ctx,id)),state=createPokerTableState(match,names),scene,transport,view,settlement,renderQueued=!1,waitingForResult=!1,canLeaveWithoutResult=!1,serverEnded=!1,surrendered=!1,battleReady=!1,battlePlayed=!1,skinIntent,autoTrustReady=!1,autoTrustSent=!1,autoTrustConfirmed=!1,autoFailed=!1,started=match.room.IsGameStart===!0,closedAt,roomLeft=()=>match.room.TableId===0,waitForClosedResult=()=>!roomLeft()||!started||state.leaving?!1:(closedAt??=Date.now(),Date.now()-closedAt<SETTLEMENT_WAIT_MS),active2=()=>!scope.closed&&!scene?.destroyed&&sameSession(ctx,match)&&(match.room.TableId===match.tableId||roomLeft()&&(settlement||surrendered||waitForClosedResult())),canLeave=()=>active2()&&(settlement||canLeaveWithoutResult)&&(roomLeft()||typeof match.room.SendLeaveTable=="function"),canAct=()=>active2()&&!state.leaving&&(!fromSnapshot||transport?.isSynchronized()),canEscape=()=>canAct()&&!serverEnded&&!surrendered&&!transport?.isLandlord()&&match.room.TableId===match.tableId&&match.room.IsGameStart===!0&&typeof match.room.SendLeaveTable=="function"&&typeof scene?.leaveGameHandler2=="function"&&typeof scene.leaveGameHandler=="function",render=()=>{if(active2()&&view){let snapshot=state.view();try{view.render({...snapshot,settlement,playEntrySound:started&&!fromSnapshot&&!snapshot.ended,canLeave:!snapshot.leaving&&canLeave()}),battleReady&&!battlePlayed&&!snapshot.ended&&(battlePlayed=!0,read(()=>view.playBattleStartSound()),playPokerBattleStart(ctx.window,scope,scene,()=>active2()&&!serverEnded&&!surrendered))}catch(error){fail(error)}}},schedule=()=>{renderQueued||(renderQueued=!0,scope.timeout(()=>{renderQueued=!1,render()},0))};if(names.loadSkills(scope.signal)?.then(()=>{active2()&&schedule()}),managed&&(scope.interval(requestAutoTrustee,100),scope.timeout(()=>{!autoTrustConfirmed&&!autoFailed&&!serverEnded&&!aiTakeover()&&failAuto("\u6258\u7BA1\u672A\u83B7\u786E\u8BA4\uFF0C\u8BF7\u624B\u52A8\u7EE7\u7EED\u672C\u5C40")},45e3)),typeof match.room.on=="function"&&typeof match.room.off=="function"){let leaveEvent=match.room.constructor?.LEAVE_TABLE_EVENT||"LEAVE_TABLE_EVENT",left=()=>{!roomLeft()||!sameSession(ctx,match)||(leaveCompleted()?onLeave():schedule())};match.room.on(leaveEvent,scope,left),scope.add(()=>match.room.off(leaveEvent,scope,left))}if(transport=createPokerTransport(ctx,scope,match,(type,data)=>{active2()&&(type==="start"&&(started=!0,skinIntent=void 0,XC_AI.newRound()),type==="skin"&&skinIntent&&data.seat===match.selfSeat&&data.skin===skinIntent.skin&&[data.general,data.realGeneral].includes(skinIntent.general)&&(data={...data,manual:!0},skinIntent=void 0),!fromSnapshot&&type==="phase"&&data.phase===202&&!serverEnded&&(battleReady=!0),type==="surrender"&&data.accepted&&(surrendered=!0,waitForResult()),type==="end"&&(serverEnded=!0,data.settled?(!settlement&&managed&&scope.timeout(()=>leave(),SETTLEMENT_WAIT_MS),settlement??=data.settlement,managed?.result(data.player)):waitForResult()),state.receive(type,data),XC_AI.onEvent(type,data),managed&&!autoFailed&&!serverEnded&&((type==="start"||type==="phase"||type==="general-options")&&(autoTrustReady=!0,requestAutoTrustee()),type==="trustee"&&data.seat===match.selfSeat&&!data.pending&&(data.enabled?(autoTrustConfirmed=!0,managed.status("\u6258\u7BA1\u4E2D")):(autoTrustSent||autoTrustConfirmed)&&!aiTakeover()&&failAuto("\u6258\u7BA1\u672A\u5F00\u542F\u6216\u5DF2\u53D6\u6D88\uFF0C\u8BF7\u624B\u52A8\u7EE7\u7EED\u672C\u5C40"))),schedule())},{acceptsLateResult:waitForClosedResult,knowsHandCard:state.knowsHandCard,awaitSnapshot:fromSnapshot}),!transport){if(fromSnapshot)throw new Error("\u539F\u751F\u724C\u684C\u91CD\u8FDE\u6D88\u606F\u6682\u4E0D\u53EF\u7528");managed&&failAuto("\u724C\u684C\u64CD\u4F5C\u6682\u4E0D\u53EF\u7528\uFF0C\u8BF7\u624B\u52A8\u7EE7\u7EED\u672C\u5C40"),state.receive("unavailable")}let callback275=null;
try{XC_AI.attach({
 swap275:(slot,id,ids,key)=>callback275?.(slot,id,ids,key)??"loading",
 time275:()=>{const t=transport?.countdown();return t?.kind==="general"?t.expiresAt-(ctx.window?.performance?.now?.()??Date.now()):0},
 getView:function(){return state.view()},getTransport:function(){return transport},activateSkill:function(id){return submit('skill',id)},status:function(m){managed&&managed.status(m)},log:function(m){try{var w=ctx.window||window;if(w.__XC_POKER_AI_LOG__===!1)return;(w.console||console).log(m)}catch(e){}},choose:function(id){return submit("choose",id)},confirm:function(){return submit("confirm")},cancelOption:function(){return submit("cancel")},giveCard:function(id){return submit("give-card",id)},choiceCard:function(id){var ok=false;try{ok=state.toggleChoiceCard(id)===true}catch(e){ok=false}try{render()}catch(e){}return ok},onRollback:function(reason,ok,exhausted){autoTrustSent=!exhausted&&ok===!0}});try{(ctx.window||window).__XC_POKER_AI__=XC_AI}catch(e){}}catch(e){}
return scene=openClassicPokerScene(ctx,scope,origin,match,active2,mounted=>{scene=mounted,view=mountPokerTableView(ctx,scope,mounted,names,{toggleCard:id=>{active2()&&state.toggleCard(id)&&render()},toggleDraggedCards:(ids2,fromChoice,snapshot)=>{active2()&&state.toggleDraggedCards(ids2,fromChoice,snapshot)&&render()},play:()=>submit("play"),pass:()=>submit("pass"),hint:()=>{canAct()&&transport?.requestHint()&&render()},isTableSpeaker:name=>active2()&&match.seats.filter(seat=>seat.name===name).length===1,choose:id=>submit("choose",id),toggleChoiceCard:id=>{active2()&&state.toggleChoiceCard(id)&&render()},giveCard:id=>submit("give-card",id),confirmChoice:()=>submit("confirm"),cancelChoice:()=>submit("cancel"),activateSkill:id=>submit("skill",id),getCountdown:()=>transport?.countdown(),tableId:match.tableId,registerSwap275:f=>{callback275=f},canSwapGeneral:id=>canAct()&&transport?.canSwapGeneral(id)===!0,expectSkin(general,skin){if(!canAct()||!Number.isSafeInteger(general)||general<=0||!Number.isSafeInteger(skin)||skin<0)return;let intent=skinIntent={general,skin};scope.timeout(()=>{skinIntent===intent&&(skinIntent=void 0)},SKIN_REPLY_WAIT_MS)},canUseTableActions:()=>canAct()&&transport?.canUseTableActions()===!0,canSurrender:()=>canAct()&&transport?.canSurrender()===!0,surrender:()=>{canAct()&&transport?.surrender()&&render()},isCurrentTable:()=>canAct()&&match.room.TableId===match.tableId,toggleTrustee:()=>{canAct()&&transport?.toggleTrustee()&&render()},canEscape,escape:()=>leave({escape:!0}),leave}),render(),read(()=>mounted.ged.HideGameStartLoading?.()),fromSnapshot&&origin.SceneName==="LoginScene"&&(read(()=>mounted.ged.HideWaiting?.("",!0)),origin.HideFullMaskNow&&read(()=>mounted.ged.event("HIDE_FULL_MASK_LOADING")))},fail,notBefore),scope.closed?null:(transport&&match.proxy.CacheStarted===!0&&scope.timeout(()=>{active2()&&match.proxy.CacheStarted===!0&&match.proxy.StopCache?.()},0),{match,origin,active:active2,visible:()=>active2()&&!!(scene?.parent&&view),leaveCompleted,close:()=>scope.dispose()})}catch(error){return fail(error),null}}function openPokerLiveTable(ctx,{force=!1}={}){return liveOpeners.get(ctx)?.open(force)===!0}function canSwitchPokerLiveTable(ctx){return liveOpeners.get(ctx)?.canSwitch()===!0}function installPokerLiveTable(ctx,lobby,automation){let{game,scope}=ctx,proxy,router,proxyRelease,routerRelease,ticket,starting,table,binding=!1,room,roomRelease,previousMatch,reconnect,failedMatch,pokerSeats;function closeTable(){let previous=table;table=null,previous?.close()}function clearPokerSeats(){let seats=pokerSeats?.models;pokerSeats=null,seats?.every(seat=>typeof seat?.DealPoker=="function")&&(seats.length=0)}function forgetTable(){previousMatch=reconnect=failedMatch=null,closeTable(),clearPokerSeats()}function roomHasClosed(){let match=table?.match;return match?.room.TableId===0&&sameSession(ctx,match)}function resumeSession(){if(!previousMatch)return null;let session=getSession(ctx,proxy);return session?.account===previousMatch.account&&(session.proxy!==previousMatch.proxy||session.connection!==previousMatch.connection)?session:null}function readReconnect(data,source){if(data.TypeID!==175||data.GroupID!==2||!Number.isSafeInteger(data.TableID)||data.TableID<=0)return null;let session=getSession(ctx,source),room2=getRoom(source);if(!session||!room2)return null;let previous=previousMatch?.tableId===data.TableID&&previousMatch.account===session.account?previousMatch:null;return{...session,room:room2,tableId:data.TableID,previous,expiresAt:Date.now()+RECONNECT_WAIT_MS}}function observeNativeReconnect(){let nativeRoom=proxy&&getRoom(proxy);if(reconnect||table?.active()||nativeRoom?.IsReconnected!==!0)return;let current=game.getClass?.("GameContext"),TableID=nativeRoom.TableId,encoded=isPokerTableId(TableID);reconnect=readReconnect({TableID,TypeID:current?.GetModeType?.()??(encoded?175:null),GroupID:current?.GetGroupID?.()??(encoded?2:null)},proxy),reconnect&&closeTable()}function currentReconnect(attempt=reconnect){return attempt&&Date.now()<attempt.expiresAt&&sameSession(ctx,attempt)&&getRoom(proxy)===attempt.room}function overridePcReconnectCheck(attempt){let{room:room2,proxy:source}=attempt,context=game.getClass?.("GameContext"),dispatcher=room2.Ged;if(!(context?.IsLayaClassic===!1||context?.IsViewer||context?.IsViewerOrReplay?.()||!router||!getOrigin()||!classicPokerTableClass(ctx,room2)||typeof source.M!="function"||typeof source.AddEventListener!="function"||typeof source.RemoveEventListener!="function"||typeof dispatcher?.ShowConfirmBtnLabel!="function"||typeof room2.checkIsForbidInPC!="function"||!findNativeListenerOwner(source,[RECONNECT],caller=>caller===room2&&typeof caller.ServerProxy_ReconnectionInfo=="function")))return scope.patch(room2,"checkIsForbidInPC",original=>function(...args){if(this!==room2||args.length||reconnect!==attempt||attempt.usePluginTable||!read(()=>currentReconnect(attempt)))return original.apply(this,args);let warning=!1,restore=read(()=>scope.patch(dispatcher,"ShowConfirmBtnLabel",show=>function(label2,message,owner,...rest){if(this===dispatcher&&owner===room2&&message===CLASSIC_MODE_WARNING&&typeof rest[0]=="function"){warning=!0;return}return show.call(this,label2,message,owner,...rest)})),blocked;try{blocked=original.apply(this,args)}finally{restore?.()}return blocked!==!0||!warning?blocked:(attempt.usePluginTable=!0,!1)})}function readResume(attempt,base){let session=attempt?currentReconnect(attempt)&&attempt:base&&resumeSession(),previous=attempt?attempt.previous:previousMatch,roster=attempt?attempt.seats:previous?.seats;if(!session||!roster)return null;let room2=attempt?.room??getRoom(proxy),tableId=attempt?.tableId??previous?.tableId,current=game.getClass?.("GameContext"),mode=current?.GetModeType?.(),section=current?.GetGroupID?.();if(!room2||room2.TableId!==tableId||room2.IsGameStart!==!0||!attempt?.usePluginTable&&room2.IsForbidInPC?.(175,2,!1)===!0||mode!=null&&mode!==175||section!=null&&section!==2||!attempt&&(mode==null||section==null)&&!isPokerTableId(tableId)||current?.IsViewer||current?.IsViewerOrReplay?.()||base&&(base.table_id!==tableId||base.model_id!==175||base.sec_id!==2))return null;let own=roster.find(seat=>String(seat.clientId)===session.account);if(!own||previous&&own.id!==previous.selfSeat||attempt?.startSeats&&!attempt.startSeats.every(seat=>roster.some(row=>row.id===seat.id&&row.clientId===seat.clientId)))return null;let seats=[];for(let{id,clientId,name}of roster){let row=room2.GetTableSeatInfoByUserId(String(clientId));if(String(row?.ClientId)!==String(clientId)||row.SeatID!==id||row.IsViewer)return null;seats.push({id,clientId,name:String(row.SeatPlayerInfo?.Nickname||name||id===own.id&&session.nickname||`${id+1}\u53F7\u5EA7`).slice(0,64)})}return{account:session.account,proxy:session.proxy,connection:session.connection,tableId,room:room2,selfSeat:own.id,seats}}function getOrigin(){let origin=router?.CurrentScene||game.getScene?.(),layer=origin?.parent;return!ctx.window.Laya?.Sprite||!layer?.addChild||layer.name!=="SceneLayer"&&layer.layerOrder!==2||origin.destroyed||game.isReplay?.(origin)||isPokerReplayActive(ctx.document)||origin.SelfSeatUi||game.getClass?.(POKER_TABLE_SCENE)?null:origin}function buildLiveMatch(requireStarted=!0){let currentProxy=game.getServerProxy?.(),room2=currentProxy&&getRoom(currentProxy);if(!room2||requireStarted&&room2.IsGameStart!==!0||typeof room2.GetTableSeatInfoByUserId!="function")return null;let session=verifyTable(ctx,room2,currentProxy,ticket,room2.IsGameStart===!0);if(!session)return null;let self=read(()=>room2.GetTableSeatInfoByUserId(session.account));if(String(self?.ClientId)!==session.account||self.IsViewer||!Number.isInteger(self.SeatID))return null;let seats=(read(()=>room2.TabbleSeatInfos?.datum)||[]).filter(row=>row&&!row.IsViewer&&Number.isInteger(row.SeatID)&&row.SeatID>=0&&row.SeatID<=7&&Number.isSafeInteger(Number(row.ClientId))&&Number(row.ClientId)>0).map(row=>({id:row.SeatID,clientId:Number(row.ClientId),name:String(row.SeatPlayerInfo?.Nickname||`${row.SeatID+1}\u53F7\u5EA7`).slice(0,64)}));return seats.length!==3||new Set(seats.map(row=>row.id)).size!==3||new Set(seats.map(row=>row.clientId)).size!==3||!seats.some(row=>row.id===self.SeatID&&String(row.clientId)===session.account)?null:{...session,room:room2,selfSeat:self.SeatID,seats}}function recoveryPending(){return reconnect&&sameSession(ctx,reconnect)&&reconnect.room.TableId===reconnect.tableId?reconnect:read(()=>resumeSession()&&getRoom(proxy)?.TableId===previousMatch.tableId&&previousMatch)}function waitingForReconnect(){return reconnect&&reconnect.room.TableId===reconnect.tableId||!!recoveryPending()}function autoAttach(force=!1){if(table?.active())return!0;if(read(waitingForReconnect))return attach(read(()=>readResume(reconnect)),!0);force&&(failedMatch=null);let match=read(()=>buildLiveMatch(!force));return match?attach(match,!1,force):!1}function readStarting(data){let pending=recoveryPending(),proof=pending&&pending===reconnect&&currentReconnect(pending)?{...pending,mode:175,section:2}:ticket,match=readStart(ctx,proof,data,proxy);if(!match)return null;if(!pending)return match;let previous=pending===reconnect?pending.previous:pending;if(pending.tableId!==match.tableId||pending.account!==match.account)return null;if(pending===reconnect&&pending.usePluginTable)return pending.startSeats=match.seats,{...match,pluginReconnect:pending};let listed=pending===reconnect&&pending.seats;return previous&&previous.selfSeat!==match.selfSeat||listed&&!match.seats.every(seat=>listed.some(row=>row.id===seat.id&&row.clientId===seat.clientId))||match.room.IsForbidInPC?.(175,2,!1)===!0?null:{...match,awaitSnapshot:!0}}function finishTable(visit,origin,match){if(forgetTable(),visit)lobby?.restoreAfterTable(visit);else if(origin?.SceneName==="LoginScene"){let currentRouter=router;scope.timeout(()=>read(()=>{currentRouter&&router===currentRouter&&router.CurrentScene===origin&&!router.NextScene&&sameSession(ctx,match)&&match.room.TableId===0&&router.constructor?.JumpSceneBySmallModeType?.()}),0)}}function attach(match,fromSnapshot=!1,force=!1){if(!match||!sameSession(ctx,match)||match.room.TableId!==match.tableId||failedMatch?.tableId===match.tableId&&sameSession(ctx,failedMatch)||!force&&match.room.IsGameStart!==!0||fromSnapshot&&read(()=>match.room.IsForbidInPC?.(175,2,!1))===!0&&!read(()=>reconnect?.usePluginTable&&reconnect.seats&&currentReconnect()&&match.room===reconnect.room&&match.tableId===reconnect.tableId))return!1;let origin=getOrigin();if(!origin)return!1;if(table?.match.tableId===match.tableId&&table.active()&&table.match.selfSeat===match.selfSeat&&table.match.seats.every(seat=>match.seats.some(other=>other.id===seat.id&&other.clientId===seat.clientId)))return!0;closeTable();let visit=lobby?.captureTableOrigin(origin,match),notBefore=fromSnapshot||force?0:lobby?.matchSuccessDeadline(visit,match.tableId),left=()=>finishTable(visit,origin,match),managed=fromSnapshot?null:automation?.takeTable(match,visit?.matchActions);return table=openTable(ctx,origin,match,left,(failed,error)=>{failedMatch=failed,failed.tableIssue423="T05 · "+String(error?.message||"牌桌加载失败").slice(0,96),read(()=>lobby?.logTable423?.(failed.tableIssue423)),ctx.core?.distribution==="dev"&&ctx.window.console?.warn("\u4E09\u56FD\u6597\u5730\u4E3B\u539F\u751F\u724C\u684C",error),ctx.notify(`\u4E09\u56FD\u6597\u5730\u4E3B\u724C\u684C\u521B\u5EFA\u5931\u8D25\uFF1A${error?.message||String(error)}`)},fromSnapshot,notBefore,managed),table?(table.lobbyVisit=visit,previousMatch=match,reconnect=null,!0):!1}function bind(){if(previousMatch){let account=ctx.native.account().id;if(account&&previousMatch.account!==account){let next=reconnect?.account===account?reconnect:null;forgetTable(),reconnect=next}}table&&(!table.active()||table.leaveCompleted())&&(roomHasClosed()?finishTable(table.lobbyVisit,table.origin,table.match):closeTable());let nextProxy=game.getServerProxy?.();nextProxy!==proxy&&(proxyRelease?.(),closeTable(),proxy=nextProxy,ticket=starting=reconnect=null,typeof proxy?.event=="function"&&!game.getClass?.(POKER_TABLE_SCENE)&&(proxyRelease=scope.patch(proxy,"event",original=>function(type,packet,...rest){if(this!==proxy)return original.call(this,type,packet,...rest);let data=packet?.Protocol;if(type===SIT&&data?.Result===1){forgetTable();let session=getSession(ctx,proxy);ticket=session&&Number.isSafeInteger(data.TableID)&&data.TableID>0?{...session,tableId:data.TableID,mode:data.RealModel,section:data.GroupID,viewer:data.IsViewer===!0}:null}if(type===START){let previous=starting;starting=read(()=>readStarting(data));try{return original.call(this,type,packet,...rest)}finally{starting=previous}}if(type===RECONNECT&&data?.Id===21114){let attempt2=reconnect=read(()=>readReconnect(data,this));attempt2&&closeTable();let restore=attempt2&&read(()=>overridePcReconnectCheck(attempt2));try{return original.call(this,type,packet,...rest)}finally{restore?.()}}type===SNAPSHOT&&data?.Id===201035&&!table?.active()&&read(()=>{let base=(data.Data?.ProtoObj??data.ProtoObj)?.base_data;base&&attach(readResume(reconnect,base),!0)});let isReconnectRoster=type===TABLE_INFO&&data?.Id===20508&&data.Type===3;isReconnectRoster&&read(observeNativeReconnect);let attempt=isReconnectRoster&&reconnect,seats=attempt&&data.Result===1&&read(()=>readReconnectSeats(data.Infos)),result=original.call(this,type,packet,...rest);return attempt===reconnect&&attempt&&read(()=>{currentReconnect(attempt)&&(attempt.seats=seats,attach(readResume(attempt),!0))}),result}))),read(observeNativeReconnect);let nextRoom=proxy&&read(()=>getRoom(proxy));nextRoom!==room&&(roomRelease?.(),room=nextRoom,typeof room?.createPlayerSeat=="function"&&!game.getClass?.(POKER_TABLE_SCENE)&&(roomRelease=scope.patch(room,"createPlayerSeat",original=>function(...args){if(pokerSeats){let mode=read(()=>game.getClass?.("GameContext")?.GetModeType?.());(this!==pokerSeats.room||this.TableId!==pokerSeats.tableId||mode>0&&mode!==175)&&clearPokerSeats()}let models=original.apply(this,args);return starting?.room===this&&(starting.seatModels=models),Array.isArray(models)&&typeof models[0]?.DealPoker=="function"&&(pokerSeats={room:this,tableId:this.TableId,models}),models})));let nextRouter=getRouter(game);nextRouter!==router&&(routerRelease?.(),router=nextRouter,!(!router||game.getClass?.(POKER_TABLE_SCENE))&&(routerRelease=scope.patch(router,"SwitchScene",original=>function(name,...args){if(this!==router)return original.call(this,name,...args);if(name!==POKER_TABLE_SCENE){let origin=table?.origin;if(origin&&origin===router.CurrentScene&&name===origin.SceneName&&!args[1]){if(!roomHasClosed())return original.call(this,name,...args);if(table.active()&&!table.leaveCompleted())return}let visit=table?.lobbyVisit;forgetTable();let result=original.call(this,name,...args);if(visit&&name===visit.scene.SceneName){let expected=[router.NextScene,router.CurrentScene].find(scene=>scene?.SceneName===name&&!scene.destroyed);lobby.restoreAfterTable(visit,expected)}return result}if(starting?.pluginReconnect){let attempt=starting.pluginReconnect;if(reconnect===attempt&&read(()=>currentReconnect(attempt))){let match=read(()=>readResume(attempt));if(!match||attach({...match,seatModels:starting.seatModels},!0))return}return original.call(this,name,...args)}let reenteringFromLogin=starting&&router.CurrentScene?.SceneName==="LoginScene"&&read(()=>game.getClass?.("GameContext")?.IsReconnect)===!0;if(!attach(starting,starting?.awaitSnapshot||reenteringFromLogin))return original.call(this,name,...args)})))}scope.add(forgetTable);let liveApi={issue:()=>failedMatch&&sameSession(ctx,failedMatch)&&failedMatch.room.TableId===failedMatch.tableId?failedMatch.tableIssue423:"",open:autoAttach,canSwitch:()=>!table?.active()&&!!read(()=>!waitingForReconnect()&&getOrigin()&&buildLiveMatch(!1)),isOpen:()=>table?.visible()===!0};if(liveOpeners.set(ctx,liveApi),scope.add(()=>{liveOpeners.get(ctx)===liveApi&&liveOpeners.delete(ctx)}),ctx.core?.distribution==="dev"){let switchGlobal=()=>autoAttach(!0);try{ctx.window.__SGS_POKER_LIVE_SWITCH__=switchGlobal}catch{}scope.add(()=>{try{ctx.window.__SGS_POKER_LIVE_SWITCH__===switchGlobal&&delete ctx.window.__SGS_POKER_LIVE_SWITCH__}catch{}})}let refresh=()=>{if(!(scope.closed||binding)){binding=!0;try{read(bind),autoAttach()}finally{binding=!1}}};scope.add(game.onSceneChange?.(refresh)),scope.interval(refresh,500),refresh()}var WINDOW4="SGSToolboxPokerGeneralInfoWindow",SKILL_VIEW="SGSToolboxPokerGeneralSkillView",VOICE_WINDOW="SGSToolboxPokerGeneralVoiceWindow";function installPokerGeneralDetails(ctx,scope,skillsFor){let Laya=ctx.window.Laya,click=Laya?.Event?.CLICK,account=ctx.native.account().id,detail,voices,registered=!1;function register(){if(registered)return!0;let classes=Laya?.ClassUtils,registry=classes?._classMap,NativeInfo=ctx.game.getClass("GeneralInfoWindow"),NativeSkills=ctx.game.getClass("GeneralInfoSkillView"),NativeVoice=ctx.game.getClass("GeneralVoiceWindow"),GeneralCard=ctx.game.getClass("GeneralCard"),Skill=ctx.game.getClass("Skill");if(!registry||!click||typeof classes.regClass!="function"||typeof NativeInfo?.prototype?.createViewStack!="function"||typeof NativeSkills?.prototype?.initSkillPanel!="function"||typeof GeneralCard?.GetInstance!="function"||typeof Skill?.GetInstance!="function"||registry[WINDOW4]||registry[SKILL_VIEW]||registry[VOICE_WINDOW])return!1;function withSkillLookup(skills,render){let byId=new Map(skills.map(skill=>[Number(skill.ID),skill])),restore=scope.patch(Skill,"GetInstance",original=>function(...args){let skill=args.length===1&&byId.get(Number(args[0]));return skill||Reflect.apply(original,this,args)});try{return render()}finally{restore()}}function withGeneralSkills(info,render){let skills=skillsFor(info);return withPokerGeneralCard(scope,GeneralCard,Number(info?.ItemID)||0,skills,()=>withSkillLookup(skills,render))}let PokerVoiceWindow=typeof NativeVoice?.prototype?.enterWindow=="function"?class extends NativeVoice{constructor(...args){super(...args),voices=this}enterWindow(id,...args){let info=detail?.generalInfo;return Number(info?.Id)!==Number(id)?this.Close(!0):withGeneralSkills(info,()=>super.enterWindow(id,...args))}destroy(...args){voices===this&&(voices=null);try{return super.destroy(...args)}finally{detail?.viewStack?.selectedChild?.skillInfoPanel?.refreshVoiceBtnNewTag?.()}}}:null;class PokerSkillView extends NativeSkills{initSkillPanel(){withGeneralSkills(this.generalInfo,()=>super.initSkillPanel());let panel=this.skillInfoPanel,button=panel?.voiceBtn;!PokerVoiceWindow||!button||(button.off(click,panel,panel.onClickVoiceBtn),button.on(click,this,()=>{ctx.game.getDispatcher()?.ShowWindowAfterCloseOther?.(VOICE_WINDOW,null,this.generalInfo.Id,this.gameMode,detail?.CurrentPreviewSkinId)}))}}class PokerGeneralWindow extends NativeInfo{constructor(...args){super(...args),detail=this}createViewStack(){super.createViewStack(),this.viewStack.childList=this.viewStack.childList.map(name=>name==="GeneralInfoSkillView"?SKILL_VIEW:name)}playRandomSound(){}playSkillSound(id,...args){let skill=skillsFor(this.generalInfo).find(skill2=>Number(skill2.ID)===Number(id));if(skill)return withSkillLookup([skill],()=>super.playSkillSound(id,...args))}destroy(...args){return detail===this&&(detail=null),super.destroy(...args)}}return classes.regClass(SKILL_VIEW,PokerSkillView),classes.regClass(WINDOW4,PokerGeneralWindow),PokerVoiceWindow&&classes.regClass(VOICE_WINDOW,PokerVoiceWindow),scope.add(()=>{registry[WINDOW4]===PokerGeneralWindow&&delete registry[WINDOW4],registry[SKILL_VIEW]===PokerSkillView&&delete registry[SKILL_VIEW],registry[VOICE_WINDOW]===PokerVoiceWindow&&delete registry[VOICE_WINDOW]}),scope.add(()=>{detail&&!detail.destroyed&&detail.Close(!0)}),scope.add(()=>{voices&&!voices.destroyed&&voices.Remove(!0)}),registered=registry[WINDOW4]===PokerGeneralWindow&&registry[SKILL_VIEW]===PokerSkillView&&(!PokerVoiceWindow||registry[VOICE_WINDOW]===PokerVoiceWindow),registered}function open(item){let info=item.generalInfo,id=Number(info?.ItemID??info?.Id);if(!(scope.closed||!account||account!==ctx.native.account().id||!Number.isSafeInteger(id)||id<=0))try{if(!register())throw new Error("\u7F3A\u5C11\u539F\u751F\u6B66\u5C06\u8BE6\u60C5");let mode=info.GameModeExType||1;if(detail&&!detail.destroyed)detail.UpdateWindow(id,!1,mode,null,0,0);else{let dispatcher=ctx.game.getDispatcher();if(typeof dispatcher?.ShowWindowAfterCloseOther!="function")throw new Error("\u7F3A\u5C11\u539F\u751F\u7A97\u53E3\u5165\u53E3");dispatcher.ShowWindowAfterCloseOther(WINDOW4,null,id,!1,mode,null,item.nickname)}}catch{ctx.notify("\u4E09\u56FD\u6597\u5730\u4E3B\u6B66\u5C06\u8BE6\u60C5\u6682\u4E0D\u53EF\u7528\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002")}}return item=>{let stock=item?.onItemClick;if(!click||typeof stock!="function")return;let release=scope.patch(item,"onItemClick",()=>function(){item.CanClickItem!==!1&&open(item)}),handler=item.onItemClick,button=item.topSp;return button&&(button.off(click,item,stock),button.on(click,item,handler)),scope.add(()=>{release();let control=item.topSp;item.destroyed||!control||control.destroyed||(control.off(click,item,handler),control.on(click,item,item.onItemClick))})}}var MODE2=175,SECTION2=2,CONFIG="sys_ss_gamelabel_config",WINDOW5="SgsToolboxPokerPoolWindow",windows=new WeakMap;function configuredPokerIds(config){let pools=config?.Root?.TongYongJinJiang;if(!Array.isArray(pools))return null;let pool=pools.find(row=>row?.gamemodel===`${MODE2},${SECTION2}`);return Number(pool?.id)!==10015||typeof pool.GeneralList!="string"?null:new Set(pool.GeneralList.split(",").map(Number).filter(id=>Number.isSafeInteger(id)&&id>0))}function bindPokerPoolPreview(scope,item,GeneralCard,skillsFor){if(typeof item?.refreshData!="function")return;let button,restoreTip,wrappedTip;function bindTip(){restoreTip?.(),wrappedTip=void 0,button=item.topSp,typeof button?.toolTip=="function"&&(restoreTip=scope.patch(button,"toolTip",original=>function(...args){let itemId=Number(item.generalInfo?.ItemID);if(!Number.isSafeInteger(itemId)||itemId<=0||typeof GeneralCard?.GetInstance!="function")return;let skills=read(()=>skillsFor(item.generalInfo))||[];return withPokerGeneralCard(scope,GeneralCard,itemId,skills,()=>Reflect.apply(original,this,args))}),wrappedTip=button.toolTip)}let restoreRefresh=scope.patch(item,"refreshData",original=>function(...args){let result=Reflect.apply(original,this,args);return bindTip(),result});return bindTip(),scope.add(()=>{let owned=wrappedTip&&button.toolTip===wrappedTip;if(restoreRefresh(),restoreTip?.(),owned&&!button.destroyed){let nativeTip=button.ToolTip;button.ToolTip=null,button.ToolTip=nativeTip}})}async function openNativePokerPool(ctx,scope=ctx.scope){let{signal}=scope;if(signal.aborted)return!1;if(windows.has(ctx))return!0;let account=ctx.native.account().id,NativeWindow=ctx.game.getClass("ModeGeneralPoolWindow");if(!account||typeof NativeWindow!="function"||!["LoadRes","Show","Close","enterWindow","updateItems"].every(key=>typeof NativeWindow.prototype[key]=="function"))return!1;let config=ctx.game.getConfigData(CONFIG)||await ctx.game.loadConfigData(CONFIG,{signal});if(signal.aborted||account!==ctx.native.account().id)return!1;if(windows.has(ctx))return!0;let ids2=configuredPokerIds(config);if(!ids2?.size)return!1;let dispose,details=new ResourceScope,itemBindings=[],GeneralCard=ctx.game.getClass("GeneralCard"),skillsFor=info=>pokerSkillsFor(ctx,info),bindDetail=installPokerGeneralDetails(ctx,details,skillsFor),clearBindings=()=>{for(let release of itemBindings.splice(0))release()};class PokerPoolWindow extends NativeWindow{enterWindow(mode,section){if(signal.aborted||account!==ctx.native.account().id){this.Close(!0);return}super.enterWindow(mode,section),this.parent&&this.vo?.OnlyShowInfo&&Number(this.vo.Id)===10015?this.Title="\u4E09\u56FD\u6597\u5730\u4E3B\u5C06\u6C60":this.destroyed||this.Close(!0)}createLeftTabButtonGroup(){}updateJDInfo(){}updatePlayerInfo(){}initGeneralInfo(){super.initGeneralInfo(),this.freeIdList2=null,this.isAllFree=!1}updateFreeGeneralList2(){}updateBanPoolPlan(rebuild=!0){rebuild&&this.tabGroup&&this.updateList(this.tabGroup.SelectedValue)}updateItems(tab,generals,mode,section,infoOnly,y,canClose,gap,showTitle){if(!infoOnly||Number(mode)!==MODE2||Number(section)!==SECTION2)return y;let list=generals?.filter(info=>ids2.has(Number(info?.Id))),start=this.pannel?.numChildren||0,bottom=super.updateItems(tab,list,mode,section,!0,y,canClose,gap,showTitle,[],!1);for(let index=start;index<this.pannel?.numChildren;index+=1){let item=this.pannel.getChildAt(index);if(!ids2.has(Number(item?.generalInfo?.Id)))continue;let preview=bindPokerPoolPreview(details,item,GeneralCard,skillsFor),click=bindDetail(item);preview&&itemBindings.push(preview),click&&itemBindings.push(click)}return bottom}clearItems(){return clearBindings(),super.clearItems()}destroy(...args){details.dispose();try{super.destroy(...args)}finally{dispose?.()}}}let popup=new PokerPoolWindow;popup.name=WINDOW5,windows.set(ctx,popup),dispose=scope.add(()=>{details.dispose(),windows.get(ctx)===popup&&windows.delete(ctx),popup.destroyed||read(()=>popup.Close(!0))});try{return popup.LoadRes(),popup.Show(MODE2,SECTION2),!popup.destroyed}catch(error){throw dispose(),error}}var POKER_MODE2=175,SECTION3=2,POKER_ACTIVITY=32,POKER_RECORD_TAB=17,STATS_TIMEOUT=6500,POKER_DATA_EVENT="UPDATE_POKER_DDZ_BASE_DATA_EVENT",natural=value=>Number.isSafeInteger(value)&&value>=0?value:null,percentage=value=>typeof value=="string"&&/^\d+(?:\.\d+)?%$/.test(value)?value:null;function baseStats(data){let rank=natural(read(()=>data.weekly_max_rank));return[["\u603B\u5BF9\u5C40",natural(read(()=>data.game_times))],["\u6700\u9AD8\u8FDE\u80DC",natural(read(()=>data.max_streak_win))],["\u67AD\u96C4\u6B21\u6570",natural(read(()=>data.streak_glory_cnt))],["\u672C\u5468\u6700\u9AD8\u6392\u540D",rank===0?"\u672A\u4E0A\u699C":rank],["\u8D62\u5F97\u6B22\u4E50\u8C46\u603B\u6570",natural(read(()=>data.total_win_bean))]]}function rateStats(data){let games=natural(read(()=>data.RecordItems.length)??read(()=>data.TotalCount)),wins=natural(read(()=>data.WinCount));return[["\u8FD1\u767E\u573A\u80DC\u7387",games>0&&wins!==null&&wins<=games?`${(100*wins/games).toFixed(1)}%`:games===0?"\u6682\u65E0\u5BF9\u5C40":null],["\u5730\u4E3B\u80DC\u7387",read(()=>data.DiZhuCount)===0?"\u6682\u65E0\u5BF9\u5C40":percentage(read(()=>data.DiZhuWinRate))],["\u519C\u6C11\u80DC\u7387",read(()=>data.NongMinCount)===0?"\u6682\u65E0\u5BF9\u5C40":percentage(read(()=>data.NongMinWinRate))]]}async function readPokerStats(ctx,signal){if(signal.aborted)return{};let account=ctx.native.account().id,uuid=Number(ctx.game.getSelf()?.Uuid),proxy=ctx.game.getServerProxy(),activity=ctx.native.manager("ActivityManager","ClientActivitysetDataRep",candidate=>typeof candidate.SendActivitysetData=="function"&&typeof candidate.on=="function"&&typeof candidate.off=="function"),records=ctx.native.manager("UserInfoManger","ClientGameRecordInfoRep",candidate=>typeof candidate.SendClientGameRecordInfoReqByTab=="function"&&typeof candidate.GetWinRateInfoByUuId=="function"),tab=read(()=>records.GetTabByModeIdAndSectionId(POKER_MODE2,SECTION3))||POKER_RECORD_TAB,canReadRates=records&&Number.isSafeInteger(uuid)&&uuid>0&&Number.isSafeInteger(tab)&&tab>0&&typeof proxy?.on=="function"&&typeof proxy?.off=="function";return!account||!activity&&!canReadRates?{message:"\u4E09\u56FD\u6597\u5730\u4E3B\u5149\u8F89\u6218\u7EE9\u6682\u4E0D\u53EF\u7528\u3002"}:new Promise(resolve=>{let scope=new ResourceScope,caller={},current=()=>ctx.native.account().id===account&&ctx.game.getServerProxy()===proxy,base=null,rates=null,waitingForBase=!!activity,waitingForRates=!!canReadRates;function finish(){if(scope.closed)return;if(scope.dispose(),signal.aborted||!current())return resolve({});let stats=[...base||baseStats(),...rates||rateStats()];resolve({stats:base||rates?stats:[],message:base&&rates?"":base||rates?"\u90E8\u5206\u4E09\u56FD\u6597\u5730\u4E3B\u6218\u7EE9\u6682\u672A\u8FD4\u56DE\u3002":"\u6682\u672A\u6536\u5230\u4E09\u56FD\u6597\u5730\u4E3B\u6218\u7EE9\u3002"})}function checkDone(){!waitingForBase&&!waitingForRates&&finish()}function acceptBase(data){!waitingForBase||!current()||!data||typeof data!="object"||(base=baseStats(data),waitingForBase=!1,checkDone())}let receiveBase=()=>acceptBase(read(()=>activity.PokerDDZData));function receiveActivityReply(packet){let data=read(()=>packet.Protocol);data?.msgType===POKER_ACTIVITY&&acceptBase(data.pokerDDZData)}function receiveRates(packet){if(!waitingForRates||!current()||Number(ctx.game.getSelf()?.Uuid)!==uuid)return;let data=read(()=>packet.Protocol);if(Number(data?.Uuid)!==uuid||data.Tab!==tab||data.RecordId!==0)return;let record=read(()=>records.GetWinRateInfoByUuId(uuid,tab));record&&(rates=rateStats(record),waitingForRates=!1,checkDone())}let bind=(target,event,callback)=>{target.on(event,caller,callback),scope.add(()=>target.off(event,caller,callback))};if(scope.listen(signal,"abort",finish,{once:!0}),scope.timeout(finish,STATS_TIMEOUT),waitingForBase)try{bind(activity,POKER_DATA_EVENT,receiveBase),typeof proxy?.on=="function"&&typeof proxy?.off=="function"&&bind(proxy,"ClientActivitysetDataRep",receiveActivityReply),activity.SendActivitysetData(POKER_ACTIVITY)}catch{waitingForBase=!1}if(waitingForRates)try{let known=records.GetWinRateInfoByUuId(uuid,tab);known&&read(()=>records.CanGetRecordInfo(uuid,tab))===!1?(rates=rateStats(known),waitingForRates=!1):(bind(proxy,"ClientGameRecordInfoRep",receiveRates),records.SendClientGameRecordInfoReqByTab(uuid,tab,!1,100))}catch{waitingForRates=!1}checkDone()})}var POKER_GENERAL_MODEL=47,REPLY_EVENT="decodeClientStatGeneralRankRep",QUERY_TIMEOUT=6500,GENERAL_PAGE_SIZE=9,isPokerGeneral=id=>Number.isSafeInteger(id)&&id>=8e3&&id<9e3,count=value=>Number.isSafeInteger(value)&&value>=0,active=new WeakSet;function projectPage(data,page,rankDesc){let total=read(()=>data.general_cnt)??0,items2=read(()=>data.items)??[];if(!data||!count(total)||total>1e3||!!read(()=>data.rankdesc)!==rankDesc||!Array.isArray(items2)||items2.length>GENERAL_PAGE_SIZE||total>0&&!items2.length)return null;let rows=[],ids2=new Set;for(let item of items2){let id=read(()=>item.general_id),games=read(()=>item.game_count)??0,wins=read(()=>item.win_count)??0;if(!isPokerGeneral(id)||ids2.has(id)||!count(games)||!count(wins)||wins>games)return null;ids2.add(id);let rank=read(()=>item.rank_id);rows.push({rank:count(rank)&&rank>0?rank:(page-1)*GENERAL_PAGE_SIZE+rows.length+1,id,games,wins})}return rows.length>Math.max(0,total-(page-1)*GENERAL_PAGE_SIZE)?null:{page,total,rows}}function readPokerGeneralPage(ctx,page,signal,{rankDesc=!1,sortType=0,figure=0}={}){if(signal.aborted)return Promise.resolve({});let account=ctx.native.account().id,self=ctx.game.getSelf(),uuid=read(()=>self.Uuid),nickname=read(()=>self.Nickname),proxy=ctx.game.getServerProxy(),manager=ctx.native.manager("UserInfoManger",REPLY_EVENT,value=>typeof value?.getGeneralRankReq=="function");return!account||!uuid||typeof nickname!="string"||!nickname||!manager||typeof proxy?.on!="function"||typeof proxy?.off!="function"?Promise.resolve({message:"\u6B66\u5C06\u7D2F\u8BA1\u6218\u7EE9\u6682\u4E0D\u53EF\u7528\u3002"}):!Number.isSafeInteger(page)||page<1||(page-1)*GENERAL_PAGE_SIZE>=1e3||typeof rankDesc!="boolean"||![0,1,2].includes(sortType)||![0,1,3].includes(figure)?Promise.resolve({message:"\u6B66\u5C06\u6218\u7EE9\u67E5\u8BE2\u53C2\u6570\u65E0\u6548\u3002"}):active.has(manager)?Promise.resolve({message:"\u4ECD\u5728\u8BFB\u53D6\u6B66\u5C06\u6218\u7EE9\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002"}):(active.add(manager),new Promise(resolve=>{let scope=new ResourceScope,caller={},current=()=>ctx.native.account().id===account&&ctx.game.getServerProxy()===proxy&&read(()=>ctx.game.getSelf().Uuid)===uuid&&read(()=>ctx.game.getSelf().Nickname)===nickname;function finish(result){scope.closed||(scope.dispose(),active.delete(manager),resolve(!signal.aborted&&current()?result:{}))}function receive(packet){if(!current())return finish({});let result=projectPage(read(()=>packet.Protocol.Data.ProtoObj),page,rankDesc);result&&finish(result)}scope.listen(signal,"abort",()=>finish({}),{once:!0}),scope.timeout(()=>finish({message:"\u6682\u672A\u6536\u5230\u4E09\u56FD\u6597\u5730\u4E3B\u6B66\u5C06\u7D2F\u8BA1\u6218\u7EE9\u3002"}),QUERY_TIMEOUT);try{let send=manager.getGeneralRankReq;scope.patch(manager,"getGeneralRankReq",original=>function(...args){return finish({message:"\u6E38\u620F\u540C\u65F6\u67E5\u8BE2\u4E86\u6B66\u5C06\u6218\u7EE9\uFF0C\u8BF7\u91CD\u8BD5\u3002"}),Reflect.apply(original,this,args)}),proxy.on(REPLY_EVENT,caller,receive),scope.add(()=>proxy.off(REPLY_EVENT,caller,receive)),send.call(manager,rankDesc,sortType,(page-1)*GENERAL_PAGE_SIZE+1,GENERAL_PAGE_SIZE,nickname,POKER_GENERAL_MODEL,figure,0)}catch{finish({message:"\u8BFB\u53D6\u4E09\u56FD\u6597\u5730\u4E3B\u6B66\u5C06\u7D2F\u8BA1\u6218\u7EE9\u5931\u8D25\u3002"})}}))}var POKER_MODEL=47,roles=[{label:"\u5168\u90E8",value:0},{label:"\u5730\u4E3B",value:1},{label:"\u519C\u6C11",value:3}];function createPokerGeneralViewClass(ctx){let Native=read(()=>ctx.game.getClass("UserInfoDDZGenWinView2025"));if(typeof Native!="function")return null;let frame=Object.getPrototypeOf(Native.prototype);return typeof frame?.Init!="function"||typeof frame.destroy!="function"||!["initUI","createRadioGroup","sortBtnClick","updateMyResult","clearItemUI","updateSotrType"].every(key=>typeof Native.prototype[key]=="function")?null:class extends Native{constructor([modeType,user]=[]){let view=Reflect.construct(frame.constructor,[],new.target);return Object.assign(view,{curPage:1,allPage:1,modeType,nickName:user?.Nickname||"",selectIdx:POKER_MODEL,sortType:0,rankDesc:!1,maxNum:GENERAL_PAGE_SIZE,sortBtnList:[],itemUIs:[],figure:0,operations:new ResourceScope}),view.size(697,400),view.addClick(),view.addMouseMoveEvent(),view.operations.add(ctx.scope.add(()=>view.operations.dispose())),view}Init(){this.operations.closed||(frame.Init.call(this),this.initUI(),this.emptyLabel=this.emptyTxt.text,this.createRadioGroup(roles.map(role=>({...role})),0),this.sendResult())}onTypeClicked(){let figure=this.radioBtn?.SelectedValue;!roles.some(role=>role.value===figure)||this.figure===figure||(this.figure=figure,this.curPage=1,this.sendResult())}sortBtnClick(...args){return this.curPage=1,super.sortBtnClick(...args)}sendResult(){this.operations.closed||!this.resultPool||(this.pending={page:this.curPage,rankDesc:this.rankDesc,sortType:this.sortType,figure:this.figure},this.clearItemUI(),this.updateSotrType(),this.emptyBg.visible=this.emptyTxt.visible=!0,this.emptyTxt.text="\u6B63\u5728\u8BFB\u53D6\u6B66\u5C06\u6218\u7EE9\u2026",this.reading||this.readPages())}async readPages(){this.reading=!0;try{for(;this.pending&&!this.operations.closed;){let query=this.pending;this.pending=null;let result;try{result=await readPokerGeneralPage(ctx,query.page,this.operations.signal,query)}catch{result={message:"\u8BFB\u53D6\u4E09\u56FD\u6597\u5730\u4E3B\u6B66\u5C06\u6218\u7EE9\u5931\u8D25\u3002"}}if(this.operations.closed||this.pending)continue;if(!result.rows){this.emptyTxt.text=result.message||"\u6B66\u5C06\u6218\u7EE9\u6682\u4E0D\u53EF\u7528\u3002";continue}this.emptyTxt.text=this.emptyLabel;let rows=result.rows.map((row,index)=>({rank_id:row.rank??(query.page-1)*this.maxNum+index+1,general_id:row.id,game_count:row.games,win_count:row.wins}));this.updateMyResult(result.total,query.rankDesc,rows)}}finally{this.reading=!1}}destroy(...args){return this.operations.dispose(),this.radioBtn?.Clear(),this.resultPool&&this.clearItemUI(),this.resultPool=null,frame.destroy.apply(this,args)}}}var POKER_RANK_WINDOW=51,POKER_STATS_WINDOW="SGSToolboxPokerStatsWindow",POKER_OVERVIEW="SGSToolboxPokerStatsOverview",POKER_GENERALS="SGSToolboxPokerStatsGenerals",registrations=new WeakMap;function dispatcherFor(ctx){let dispatcher=read(()=>ctx.game.getDispatcher());return typeof dispatcher?.ShowWindowAfterCloseOther=="function"?dispatcher:null}function openPokerRankWindow(ctx){let dispatcher=dispatcherFor(ctx);return!dispatcher||ctx.scope.closed||!ctx.native.account().id||typeof read(()=>ctx.game.getClass("RankWindow"))!="function"?!1:(dispatcher.ShowWindowAfterCloseOther("RankWindow",null,POKER_RANK_WINDOW),!0)}function updateStatsView(view,result){let stats=new Map(result.stats),text=name=>String(stats.get(name)??"\u2014"),percentage2=text("\u8FD1\u767E\u573A\u80DC\u7387");percentage2.endsWith("%")&&view.setHundredWins(Number.parseFloat(percentage2)/100),view.hundredWinsValue.text=percentage2,view.lordWinsValue.text=text("\u5730\u4E3B\u80DC\u7387"),view.farmerWinsValue.text=text("\u519C\u6C11\u80DC\u7387"),view.legendLordValue.text=text("\u67AD\u96C4\u6B21\u6570"),view.totalSessionValue.text=text("\u603B\u5BF9\u5C40"),view.weekMaxValue.text=text("\u672C\u5468\u6700\u9AD8\u6392\u540D"),view.totalCountValue.text=text("\u8D62\u5F97\u6B22\u4E50\u8C46\u603B\u6570");let streak=text("\u6700\u9AD8\u8FDE\u80DC");if(view.maxStreakValue.visible=/^\d+$/.test(streak),!view.maxStreakValue.visible)return;view.maxStreakValue.text=streak;let width=40*streak.length+view.maxStreakValue.Gap*(streak.length-1);view.maxStreakValue.size(width,54),view.maxStreakValue.x=278+(146-width>>1)}function registerPokerStatsWindow(ctx){let classes=(ctx.window.Laya??ctx.window.laya)?.ClassUtils,registry=classes?._classMap;if(!registry||typeof classes.regClass!="function")return!1;if(registrations.get(ctx)===registry[POKER_STATS_WINDOW]&&registry[POKER_STATS_WINDOW])return!0;if([POKER_STATS_WINDOW,POKER_OVERVIEW,POKER_GENERALS].some(name=>registry[name]))return!1;let NativeWindow=read(()=>ctx.game.getClass("UserInfoDDZWindow")),NativeStats=read(()=>ctx.game.getClass("UserInfoDDZView2025")),PokerGeneralView=createPokerGeneralViewClass(ctx);if(typeof NativeWindow!="function"||typeof NativeStats!="function"||!PokerGeneralView)return!1;let WindowFrame=Object.getPrototypeOf(NativeWindow.prototype),ViewFrame=Object.getPrototypeOf(NativeStats.prototype);if(typeof WindowFrame.enterWindow!="function"||typeof WindowFrame.destroy!="function"||typeof NativeWindow.prototype.createTabBtn!="function"||typeof NativeWindow.prototype.updateViewStack!="function"||typeof ViewFrame.Init!="function"||typeof ViewFrame.destroy!="function"||typeof NativeStats.prototype.initUI!="function"||typeof NativeStats.prototype.setHundredWins!="function")return!1;let current;class PokerStatsView extends NativeStats{Init(){ViewFrame.Init.call(this),this.initUI(),updateStatsView(this,{}),this.UpdateInfo()}UpdateInfo(){if(this.request||ctx.scope.closed)return;let request=this.request=new ResourceScope,account=ctx.native.account().id,active2=()=>!request.closed&&!ctx.scope.closed&&!this.destroyed&&ctx.native.account().id===account;readPokerStats(ctx,request.signal).then(result=>{active2()&&(updateStatsView(this,result),!result.stats?.length&&result.message&&ctx.notify(result.message))}).catch(()=>{active2()&&ctx.notify("\u8BFB\u53D6\u4E09\u56FD\u6597\u5730\u4E3B\u6218\u7EE9\u5931\u8D25\u3002")})}destroy(...args){return this.request?.dispose(),ViewFrame.destroy.apply(this,args)}}class PokerStatsWindow extends NativeWindow{constructor(){super(),current=this}enterWindow(user){if(ctx.scope.closed||!user)return this.Close(!0);if(WindowFrame.enterWindow.call(this),this.statsScope)return;let request=this.statsScope=new ResourceScope,account=ctx.native.account().id,proxy=ctx.game.getServerProxy();request.interval(()=>{(account!==ctx.native.account().id||proxy!==ctx.game.getServerProxy())&&this.Close(!0)},350),this.userData=user,this.isRogue=!1,this.modeType=3,this.createTabBtn()}updateViewStack(){super.updateViewStack();let stack=this.viewStack,children=[...stack.childList],args=[...stack.childInitDataList];children[this.PAGE_COMPOSITE]=POKER_OVERVIEW,children[this.PAGE_GENERAL]=POKER_GENERALS,args[this.PAGE_COMPOSITE]=args[this.PAGE_GENERAL]=[5,this.userData],stack.childList=children,stack.childInitDataList=args}destroy(...args){return this.statsScope?.dispose(),this.viewStack?.Clear(),current===this&&(current=null),WindowFrame.destroy.apply(this,args)}}let types=[[POKER_STATS_WINDOW,PokerStatsWindow],[POKER_OVERVIEW,PokerStatsView],[POKER_GENERALS,PokerGeneralView]];ctx.scope.add(()=>{try{current&&!current.destroyed&&current.Close(!0)}finally{for(let[name,type]of types)registry[name]===type&&delete registry[name];registrations.delete(ctx)}});for(let[name,type]of types)classes.regClass(name,type);return types.every(([name,type])=>registry[name]===type)?(registrations.set(ctx,PokerStatsWindow),!0):!1}function openPokerStatsWindow(ctx){let dispatcher=dispatcherFor(ctx),user=read(()=>ctx.game.getSelf());return!dispatcher||!user||!ctx.native.account().id||ctx.scope.closed||!registerPokerStatsWindow(ctx)?!1:(dispatcher.ShowWindowAfterCloseOther(POKER_STATS_WINDOW,null,user),!0)}var CONFIG2="sys_ss_gamelabel_config",POKER=175,RIDER=160,CARD_DESC="\u6280\u80FD\u52A0\u6301\uFF0C\u6251\u514B\u5BF9\u51B3",DEFAULT_OPEN_DESC="\u8D85\u7EA7\u52A0\u500D\uFF0C\u597D\u73A9\u4E0D\u7D2F",PAGE_CHANGED="VIEW_STACK_SELECTED_PAGE_CHANGED",MODE_SCENES=new Set(["ModeScene","MatchServerScene","ActivityModeScene"]),nonEmpty=value=>typeof value=="string"&&value.trim()?value:"";function findPokerModeConfig(config){let modes=config?.Root?.modes;for(let rows of[modes?.content,modes?.content__2]){let row=Array.isArray(rows)&&rows.find(item=>Number(item?.Model)===POKER&&Number(item.Section)===2);if(row)return row}return null}async function getPokerModeConfig(ctx,signal=ctx.scope.signal){let config=ctx.game.getConfigData?.(CONFIG2)||await ctx.game.loadConfigData?.(CONFIG2,{signal});return findPokerModeConfig(config)}var modeId=row=>Number(row?.ModeVo?.ModeID);function layoutPages(view,page){let size=view.pageItemCtn;if(!Number.isInteger(size)||size<1)return page;let count2=Math.max(1,Math.ceil(view.modeDataList.length/size)),current=Math.min(count2,Math.max(1,Number(page)||1));return view.maxPage=count2,view.curPage=current,view.pageTxt&&(view.pageTxt.text=`${current}/${count2}`,view.pageTxt.visible=count2>1),view.leftArr&&(view.leftArr.visible=count2>1),view.rightArr&&(view.rightArr.visible=count2>1),current}function replaceClick(node,click,owner,stock,handler){return typeof node?.on!="function"||typeof node.off!="function"||typeof stock!="function"?()=>{}:(node.off(click,owner,stock),node.on(click,owner,handler),()=>{node.destroyed||owner.destroyed||(node.off(click,owner,handler),node.on(click,owner,stock))})}function installPokerActivityEntry(ctx,open){let nativePoker=()=>ctx.game.getClass("PokerDdzScene")||ctx.game.getClass("PokerTableGameScene");if(nativePoker()&&!ctx.window.__XC_POKER_FORCE_ENTRY__)return;let config,stockMode=null,releaseScene,readConfig=()=>config||=findPokerModeConfig(ctx.game.getConfigData?.(CONFIG2)),mode={ModeID:POKER,Section:2,ModeKey:"175_2",ResourceModeId:POKER,ResourceSectionId:0,ModeTips2:CARD_DESC,get OpenDesc(){return nonEmpty(stockMode?.OpenDesc)||nonEmpty(readConfig()?.openDesc)||DEFAULT_OPEN_DESC},get ModeTips(){return nonEmpty(readConfig()?.ModelBelongDesc)||nonEmpty(stockMode?.ModeTips)},GetOpenState:()=>0},entry={ModeVo:mode},activeView=scene=>scene?.viewStack?.selectedChild??scene?.activityModeView??scene,isActivityView=view=>{let View=ctx.game.getClass("ActivityModeView");return typeof View=="function"&&view instanceof View&&!view.destroyed&&typeof view.updateItems=="function"};function restoreCards(state){for(let release of state.cards.values())release();state.cards.clear()}function syncCards(view,viewScope,state){let click=ctx.window.Laya?.Event?.CLICK;if(!click||!Array.isArray(view.items))return;let shown=new Set(view.items.filter(card=>card?.visible!==!1&&card?.data===mode));for(let[card,release]of state.cards)shown.has(card)||(release(),state.cards.delete(card));for(let card of shown){card.isLock=!1,card.modeBg&&(card.modeBg.isGray=!1),card.descTxt&&(card.descTxt.text=mode.ModeTips2,card.descTxt.visible=!0),card.timeTxt&&(card.timeTxt.text=mode.OpenDesc);for(let node of[card.lockImg,card.maskImg,card.item1,card.item2,card.gotoU3dBtn])node&&(node.visible=!1);if(state.cards.has(card))continue;let active2=()=>!viewScope.closed&&!card.destroyed&&card.visible!==!1&&card.data===mode,activate2=()=>{active2()&&open(state.stock?.ModeVo)},showRules=async()=>{if(active2())try{if(config||=await getPokerModeConfig(ctx,viewScope.signal),!active2())return;mode.ModeTips?card.onRuleClick():ctx.notify("\u4E09\u56FD\u6597\u5730\u4E3B\u89C4\u5219\u6682\u4E0D\u53EF\u7528\u3002")}catch{active2()&&ctx.notify("\u4E09\u56FD\u6597\u5730\u4E3B\u89C4\u5219\u6682\u4E0D\u53EF\u7528\u3002")}},restoreSurface=replaceClick(card.ModeBtn,click,card,card.onEnterMode,activate2),restoreRedirect=replaceClick(card.gotoU3dBtn,click,card,card.onGotoU3dClick,activate2),restoreRules=replaceClick(card.ruleBtn,click,card,card.onRuleClick,showRules),restoreExtra=(()=>{try{card.on(click,card,activate2);return()=>{card.destroyed||card.off(click,card,activate2)}}catch(e){return()=>{}}})();state.cards.set(card,()=>{restoreRules(),restoreRedirect(),restoreSurface(),restoreExtra()})}}function restoreRow(state){if(!state)return!1;restoreCards(state),stockMode&&stockMode===state.stock?.ModeVo&&(stockMode=null);let index=state.rows.indexOf(entry);return index<0?!1:(state.rows.splice(index,1),state.stock&&state.rows.splice(state.stockIndex,0,state.stock),!0)}function bindView(view,sceneScope){let viewScope=new ResourceScope,release=sceneScope.add(()=>viewScope.dispose()),state;return viewScope.patch(view,"updateItems",original=>function(page,...args){let rows=this.modeDataList;if(!Array.isArray(rows)||!rows.some(row=>modeId(row)===RIDER)){let removed=restoreRow(state)&&state.rows===rows;return state=null,Reflect.apply(original,this,[removed?layoutPages(this,page):page,...args])}if(state?.rows!==rows||!rows.includes(entry)){restoreRow(state);let stockIndex=rows.findIndex(row=>modeId(row)===POKER),stock=stockIndex>=0?rows.splice(stockIndex,1)[0]:null;stockMode=stock?.ModeVo||null,rows.splice(rows.findIndex(row=>modeId(row)===RIDER)+1,0,entry),state={rows,stock,stockIndex,cards:new Map}}let result=Reflect.apply(original,this,[layoutPages(this,page),...args]);return syncCards(this,viewScope,state),result}),viewScope.add(()=>{restoreRow(state)&&!view.destroyed&&view.modeDataList===state.rows&&view.updateItems(layoutPages(view,view.curPage))}),Array.isArray(view.modeDataList)&&view.modeDataList.length&&view.updateItems(view.curPage),release}function watchScene(scene){if(releaseScene?.(),releaseScene=null,nativePoker())return;let name=scene?.SceneName||scene?.sceneName;if(!scene||!MODE_SCENES.has(name)&&!isActivityView(activeView(scene)))return;let sceneScope=new ResourceScope;releaseScene=ctx.scope.add(()=>sceneScope.dispose());let current,releaseView,sync=()=>{let selected=activeView(scene);selected!==current&&(releaseView?.(),current=selected,releaseView=isActivityView(selected)?bindView(selected,sceneScope):null)},readStack=()=>{let stack=scene.viewStack;return typeof stack?.on!="function"||typeof stack.off!="function"?!1:(stack.on(PAGE_CHANGED,sceneScope,sync),sceneScope.add(()=>{stack.destroyed||stack.off(PAGE_CHANGED,sceneScope,sync)}),sync(),!0)};if(readStack()||(sync(),current===scene&&isActivityView(current)))return;let timer=setInterval(()=>{scene.destroyed||readStack()?stopWaiting():sync()},150),stopWaiting=sceneScope.add(()=>clearInterval(timer))}return ctx.scope.add(ctx.game.onSceneChange?.(watchScene)),watchScene(ctx.game.getScene()),()=>stockMode}var replacements={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"},escapeText=text=>text.replace(/[&<>"']/g,character=>replacements[character]);function formatPokerRules(row){return typeof row?.ModelBelongDesc!="string"?"":row.ModelBelongDesc.split("|").map(section=>{let lines=section.split("&").map(line=>escapeText(line.trim())).filter(Boolean),heading=lines.shift();return heading?[`\u3010${heading}\u3011`,...lines].join("<br>"):""}).filter(Boolean).join("<br><br>")}function bindPokerRules(ctx,scene,Laya){let{scope}=ctx,stock=scene.showRuleWin;if(typeof stock!="function")return;let view=scene.topView,click=Laya.Event.CLICK,button=[...view.textureList||[],...view.drawContaniers||[],...view._children||[]].find(node=>{let events=node?._events?.[click];return(Array.isArray(events)?events:[events]).some(event=>event?.caller===scene&&event.method===stock)}),pending=!1,account=ctx.native.account().id,active2=()=>!scope.closed&&ctx.game.getScene()===scene&&ctx.native.account().id===account;async function show(){if(!(pending||!active2())){pending=!0;try{let rules=formatPokerRules(await getPokerModeConfig(ctx));if(!active2())return;let dispatcher=ctx.game.getDispatcher();if(!rules||typeof dispatcher?.ShowWindowAfterCloseOther!="function")throw new Error;dispatcher.ShowWindowAfterCloseOther("CommonRuleWindow",null,rules)}catch{active2()&&ctx.notify("\u4E09\u56FD\u6597\u5730\u4E3B\u89C4\u5219\u6682\u4E0D\u53EF\u7528\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002")}finally{pending=!1}}}scope.patch(scene,"showRuleWin",()=>show),button&&(button.off(click,scene,stock),button.on(click,scope,show),scope.add(()=>{scene.destroyed||button.destroyed||(button.off(click,scope,show),button.on(click,scene,stock))}))}var POKER_ACTIVITY2=32,SHARED_AWARDS_ACTIVITY=18,POKER_DATA="UPDATE_POKER_DDZ_BASE_DATA_EVENT",SHARED_DATA="UPDATE_DDZ_BASE_DATA_EVENT",AWARD_UPDATE="DDZ2023_STREAK_WIN_AWARD_UPDATE",ACTIVITY_REPLY="ClientActivitysetDataRep",AWARD_REPLY="ClientDDZ2023StreakWinAwardRep",WINS=[3,5,7,9],natural2=value=>Number.isSafeInteger(value)&&value>=0?value:null;function readStreak(data){if(!data||typeof data!="object")return null;let current=natural2(read(()=>data.weekly_streak_win)??0),best=natural2(read(()=>data.weekly_max_streak_win)??0);return current!==null&&best!==null&&current<=best?{current,best}:null}function progress(count2){if(count2==null||count2<WINS[0])return 0;let next=WINS.findIndex(wins=>count2<wins);return next<0?1:(next-1+(count2-WINS[next-1])/(WINS[next]-WINS[next-1]))/(WINS.length-1)}function mountPokerStreak(ctx,scene,Laya){let{scope}=ctx,view=scene.winStreakView,items2=view?.winStreakItems;if(!view?.lianShengUI?.UpdateCnt||!view.hisWinCount||!view.proBar||items2?.length!==WINS.length||!items2.every((item,index)=>Number(item?.rewardData?.Id)===index+1&&Number(item.rewardData.RequireSuccessNum)===WINS[index]&&item.bg?.on&&item.bg?.off&&typeof item.UpdateState=="function"&&typeof item.onGetReward=="function"&&item.canGet&&item.hadGet&&item.redPoint))return!1;let account=ctx.native.account().id,proxy=ctx.game.getServerProxy(),isActivity=value=>typeof value.SendActivitysetData=="function"&&typeof value.on=="function"&&typeof value.off=="function",activity=ctx.native.manager("ActivityGameDataManager",ACTIVITY_REPLY,isActivity)||ctx.native.manager("ActivityGameDataManager",22807,isActivity),click=Laya.Event.CLICK,canSend=typeof activity?.SendDDZ2023StreakWinAwardReq=="function"&&!!proxy?.on&&!!proxy?.off,active2=()=>!scope.closed&&!view.destroyed&&account&&ctx.native.account().id===account&&ctx.game.getScene()===scene&&ctx.game.getServerProxy()===proxy,confirmed=new Set,unresolved=new Set,claims=null,streak=null,pending=null;function eligible(index){let id=index+1;return canSend&&pending===null&&claims!==null&&!claims.has(id)&&!confirmed.has(id)&&!unresolved.has(id)&&(streak?.best??-1)>=WINS[index]}function drawBox(item,index){if(item.destroyed)return;let id=index+1,claimable=!!eligible(index);item.canGet.visible=claimable,item.redPoint.visible=claimable,item.hadGet.visible=confirmed.has(id)||!!claims?.has(id),item.canGetEff&&(item.canGetEff.visible=!1),item.oldReturnDoubleTag&&(item.oldReturnDoubleTag.visible=!1)}function draw(){active2()&&(view.lianShengUI.visible=!!streak,streak&&view.lianShengUI.UpdateCnt(streak.best),view.hisWinCount.innerHTML=pending?"\u6B63\u5728\u9886\u53D6\u5956\u52B1\u2026":unresolved.size?"\u9886\u53D6\u7ED3\u679C\u5F85\u786E\u8BA4":streak?`\u5F53\u524D\u8FDE\u80DC\uFF1A${streak.current}`:"\u8FDE\u80DC\u6570\u636E\u5F85\u52A0\u8F7D",view.proBar.value=progress(streak?.current),items2.forEach(drawBox))}function bind(target,event,listener){typeof target?.on!="function"||typeof target.off!="function"||(target.on(event,scope,listener),scope.add(()=>target.off(event,scope,listener)))}function takeClaims(data){let ids2=read(()=>data.ddz2023WeeklyWinAward);if(Array.isArray(ids2)){claims=new Set(ids2);for(let id of ids2)unresolved.delete(id)}}function request(kind){active2()&&activity&&read(()=>activity.SendActivitysetData(kind))}function claim(index){if(!active2()||!eligible(index))return;let id=index+1,attempt={id};pending=attempt,draw();try{activity.SendDDZ2023StreakWinAwardReq(id)}catch(error){pending=null,draw(),ctx.notify(error?.message||"\u9886\u53D6\u8FDE\u80DC\u5956\u52B1\u5931\u8D25\u3002");return}scope.timeout(()=>{!active2()||pending!==attempt||(pending=null,unresolved.add(id),draw(),request(SHARED_AWARDS_ACTIVITY),ctx.notify("\u9886\u53D6\u7ED3\u679C\u5F85\u786E\u8BA4\uFF0C\u8BF7\u67E5\u770B\u5DF2\u9886\u53D6\u72B6\u6001\u3002"))},6500)}bind(activity,POKER_DATA,()=>{active2()&&(streak=readStreak(read(()=>activity.PokerDDZData))||streak,draw())}),bind(activity,SHARED_DATA,()=>{active2()&&(takeClaims(read(()=>activity.ddzData)),draw())}),bind(activity,AWARD_UPDATE,id=>{!active2()||!Number.isInteger(id)||!WINS[id-1]||(confirmed.add(id),unresolved.delete(id),pending?.id===id&&(pending=null),draw())}),bind(proxy,ACTIVITY_REPLY,packet=>{if(!active2())return;let data=read(()=>packet.Protocol);data?.msgType===POKER_ACTIVITY2&&(streak=readStreak(data.pokerDDZData)),data?.msgType===SHARED_AWARDS_ACTIVITY&&takeClaims(data.DdzData),draw()}),bind(proxy,AWARD_REPLY,packet=>{if(!active2())return;let data=read(()=>packet.Protocol),id=data?.rewardId;!Number.isInteger(id)||!WINS[id-1]||!Number.isInteger(data.result)||((data.result===1||data.result===3)&&confirmed.add(id),unresolved.delete(id),pending?.id===id&&(pending=null),draw())});let originalLabel=view.hisWinCount.innerHTML,originalProgress=view.proBar.value,originalBadge=view.lianShengUI.visible,originalBest=natural2(read(()=>activity.DDZ2023HisWeekWinCtn)),initialTags=items2.map(item=>item.oldReturnDoubleTag?.visible),originalTip=view.showStreakTip;return typeof originalTip=="function"&&view.lianShengUI.off(click,view,originalTip),scope.add(()=>{view.destroyed||(view.lianShengUI.visible=originalBadge,originalBest!==null&&view.lianShengUI.UpdateCnt(originalBest),view.hisWinCount.innerHTML=originalLabel??"",view.proBar.value=originalProgress,typeof originalTip=="function"&&view.lianShengUI.on(click,view,originalTip),items2.forEach((item,index)=>{item.oldReturnDoubleTag&&initialTags[index]!==void 0&&(item.oldReturnDoubleTag.visible=initialTags[index])}))}),scope.patch(view,"updateWinCtn",()=>draw),scope.patch(view,"updateProg",()=>draw),typeof view.checkOldReturnTag=="function"&&scope.patch(view,"checkOldReturnTag",()=>draw),items2.forEach((item,index)=>{let ownClick=()=>claim(index);item.bg.off(click,item,item.onGetReward);let restore=scope.patch(item,"UpdateState",()=>()=>drawBox(item,index));item.bg.on(click,scope,ownClick),scope.add(()=>{item.destroyed||item.bg?.destroyed||(item.bg.off(click,scope,ownClick),restore(),item.UpdateState())})}),draw(),request(POKER_ACTIVITY2),request(SHARED_AWARDS_ACTIVITY),!0}var STOCK_SCENE="DouDiZhu2023Scene",isStockSceneName=n=>n===STOCK_SCENE||/^(?:DouDiZhu|Poker)\w*Scene$/i.test(String(n||"")),LOBBY_ART="https://web.sanguosha.com/220/miniGame/release/client/version/version_26/res/assets/BigBg/doudizhu_bg.png",ACTIVITY_MODE_TAB=3,STOCK_BUTTONS=["zgs_rank_tex","zgs_general_tex","zgs_win_info_tex"],STOCK_ONLY=["pMethodPanel","sprBigTab","sprJbs","enterTips","relaxedSprite","joinBtn","cancelBtn","awardBtn","gotoBtn","gotoTxt","lbOpenTime"],MATCH_UI=["matchEffect","timeUI","punishTImeTxt"],MATCH_SUCCESS_HOLD_MS=2e3,MATCH_LOG_LIMIT=40,matchSuccessTimes=new WeakMap,sceneName=scene=>scene?.SceneName||scene?.sceneName,matchSuccessVisible=scene=>scene.matchSuccess===!0&&scene.matchSucView?.visible===!0&&!scene.matchSucView.destroyed&&scene.visible!==!1;function saveProperty(scope,node,key,value){let previous=node[key];node[key]=value,scope.add(()=>{!node.destroyed&&node[key]===value&&(node[key]=previous)})}function nativeListener(scope,node,event,caller,handler){node.on(event,caller,handler),scope.add(()=>{node.destroyed||node.off(event,caller,handler)})}function afterLayout(scope,scene,Laya,owner,update){update(),nativeListener(scope,Laya.stage,Laya.Event.RESIZE,owner,update);for(let key of["OnStageResize","onAnimateInComplete"])typeof scene[key]=="function"&&scope.patch(scene,key,original=>function(...args){let result=Reflect.apply(original,this,args);return update(),result})}function mountArt(scope,Laya,scene){if(!(!Laya.loader?.load||!Laya.Handler?.create||typeof scene.addChildAt!="function"))try{Laya.loader.load(LOBBY_ART,Laya.Handler.create(null,texture2=>{if(scope.closed||scene.destroyed||!texture2?.width||!texture2?.height)return;let image=new Laya.Sprite;image.name="sgs-poker-lobby-art",image.mouseEnabled=!1,image.zOrder=-100;let resize=()=>{let width=scene.width>0?scene.width:Laya.stage.width,height=scene.height>0?scene.height:Laya.stage.height,scale=Math.max(width/texture2.width,height/texture2.height),w=texture2.width*scale,h=texture2.height*scale;image.size(width,height),Laya.Rectangle&&(image.scrollRect=new Laya.Rectangle(0,0,width,height)),image.graphics.clear(),image.graphics.drawTexture(texture2,(width-w)/2,(height-h)/2,w,h)};scene.addChildAt(image,0),afterLayout(scope,scene,Laya,image,resize),scope.add(()=>{image.destroyed||image.destroy(!0)})}),null,Laya.Loader?.IMAGE||"image")}catch{}}function readyScene(scene,Laya){return isStockSceneName(sceneName(scene))&&scene.initialized!==!1&&scene.visible!==!1&&!scene.destroyed&&scene.topView?.nameTxt&&typeof scene.startBtn?.on=="function"&&STOCK_BUTTONS.every(name=>scene.btnList?.some(button=>button.name===name))&&typeof scene.onBtnClick=="function"&&typeof scene.startMatchHandlerCheck=="function"&&Laya?.stage&&Laya.Event&&Laya.Text}function mountLobby(ctx,scene,Laya,sameSession2,stop,mode,log,compat421){let scope=new ResourceScope;scope.add(ctx.scope.add(()=>scope.dispose()));let session={...ctx,scope},active2=()=>!scope.closed&&!scene.destroyed&&scene.visible!==!1&&ctx.game.getScene()===scene&&sameSession2();try{let click=Laya.Event.CLICK;if(saveProperty(scope,scene.topView.nameTxt,"text","\u4E09\u56FD\u6597\u5730\u4E3B"),"currnetModeType"in scene&&saveProperty(scope,scene,"currnetModeType",ACTIVITY_MODE_TAB),scene.sprStd&&saveProperty(scope,scene.sprStd,"visible",!0),typeof scene.getTopInfo=="function"&&typeof scene.topMenu?.ShowTopInfo=="function"){let restore=scope.patch(scene,"getTopInfo",original=>function(...args){let path=Reflect.apply(original,this,args);return path.slice(0,path.lastIndexOf("\\")+1)+"\u4E09\u56FD\u6597\u5730\u4E3B"});scene.topMenu.ShowTopInfo(scene.getTopInfo()),scope.add(()=>{restore(),scene.destroyed||scene.topMenu?.ShowTopInfo(scene.getTopInfo())})}let button=scene.startBtn,stockMatch=scene.startMatchHandlerCheck;button.off(click,scene,stockMatch),scope.add(()=>{!scene.destroyed&&!button.destroyed&&button.on(click,scene,stockMatch)});for(let key of["startMatchHandlerCheck","startMatchHandler","cancelMatchHandler"])typeof scene[key]=="function"&&scope.patch(scene,key,()=>()=>{});typeof scene.showMatchComplete=="function"&&scope.patch(scene,"showMatchComplete",original=>function(...args){let alreadyVisible=matchSuccessVisible(scene),result=Reflect.apply(original,this,args);if(this===scene&&matchSuccessVisible(scene)){let tableId=scene.rc?.TableId,previous=matchSuccessTimes.get(scene.matchSucView);tableId>0&&(!alreadyVisible||previous?.tableId!==tableId)&&matchSuccessTimes.set(scene.matchSucView,{tableId,shownAt:ctx.window.performance.now()})}return result});let matchBound=mountPokerMatch(ctx,scope,scene,click,mode,active2,log,compat421.adapter),forced=!matchBound&&pokerMatchPlatform(scene.rc,mode)==="remastered"&&mountPokerForcedMatch(ctx,scope,scene,click,active2,log,compat421.adapter);for(let key of matchBound||forced?STOCK_ONLY:[...STOCK_ONLY,...MATCH_UI]){let node=scene[key];node&&(saveProperty(scope,node,"alpha",0),saveProperty(scope,node,"visible",!1),saveProperty(scope,node,"mouseEnabled",!1))}if(!matchBound&&!forced)throw Error("M12");let actionsForMatch=matchBound||forced;log(matchBound?"\u5DF2\u8FDB\u5165\u7ECF\u5178\u7248\u5927\u5385":forced?"\u7ECF\u5178\u7248\u672A\u5F00\u653E\uFF0C\u76F4\u63A5\u8BF7\u6C42\u5339\u914D":actionsForMatch.status);let actions=[openPokerRankWindow,openNativePokerPool,openPokerStatsWindow],stockAction=scene.onBtnClick;return STOCK_BUTTONS.forEach((name,index)=>{let shortcut=scene.btnList.find(item=>item.name===name);shortcut.off(click,scene,stockAction),scope.add(()=>{!scene.destroyed&&!shortcut.destroyed&&shortcut.on(click,scene,stockAction)}),nativeListener(scope,shortcut,click,scope,async()=>{if(active2())try{!await actions[index](session)&&!scope.closed&&ctx.notify("\u6B64\u5165\u53E3\u6682\u672A\u5C31\u7EEA\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002")}catch(error){scope.closed||ctx.notify(error?.message||"\u65E0\u6CD5\u6253\u5F00\u4E09\u56FD\u6597\u5730\u4E3B\u7A97\u53E3")}})}),bindPokerRules(session,scene,Laya),!mountPokerStreak(session,scene,Laya)&&scene.winStreakView&&(saveProperty(scope,scene.winStreakView,"visible",!1),saveProperty(scope,scene.winStreakView,"mouseEnabled",!1)),mountArt(scope,Laya,scene),scope.interval(()=>{(!sameSession2()||scene.destroyed)&&stop()},500),{scope,actions:actionsForMatch,active:active2}}catch(error){throw scope.dispose(),error}}function createNativeLobby(ctx){let pending,restoration,mounted,current,playbackOrigin,lastMatchLog,accountId=()=>ctx.native.account().id,serverProxy=()=>ctx.game.getServerProxy?.(),sameAccount=visit=>!ctx.scope.closed&&accountId()===visit.account,sameSession2=visit=>sameAccount(visit)&&serverProxy()===visit.proxy,logForSession=()=>lastMatchLog&&sameSession2(lastMatchLog)&&lastMatchLog.proxy?.ConnId===lastMatchLog.connection?lastMatchLog.entries:null,actions=()=>current?.active?.()?current.actions:null,canSwitchTable=()=>actions()?.assigned===!0&&canSwitchPokerLiveTable(ctx);function entryIssue(origin,account){if(!account||!origin)return"\u8BF7\u767B\u5F55\u7ECF\u5178\u7248\u6E38\u620F\u540E\u518D\u8FDB\u5165\u4E09\u56FD\u6597\u5730\u4E3B\u3002";let game=ctx.game.getClass("GameContext");return ctx.game.isInGame()||ctx.game.isReplay?.(origin)||origin.isMatching||origin.adManager?.IsMatching||game?.IsAgainGame||origin.rc?.TableId>0?"\u8BF7\u9000\u51FA\u5F53\u524D\u724C\u5C40\u6216\u5339\u914D\u540E\u518D\u8FDB\u5165\u4E09\u56FD\u6597\u5730\u4E3B\u3002":ctx.game.getClass("PokerDdzScene")||ctx.game.getClass(POKER_TABLE_SCENE)?"\u8BF7\u4F7F\u7528\u6E38\u620F\u5185\u7684\u4E09\u56FD\u6597\u5730\u4E3B\u5165\u53E3\u3002":!readyScene(origin,ctx.window.Laya)&&(!ctx.window.Laya?.stage||typeof ctx.game.getDispatcher()?.SwitchScene!="function")?"\u7ECF\u5178\u7248\u539F\u751F\u5927\u5385\u6682\u672A\u5C31\u7EEA\u3002":""}function nativePokerMode(){let mode=read(()=>ctx.game.getClass("GameContext").GetModeVO.call({GetModeType:()=>175,GetGroupID:()=>2,groupID:2}));if(mode?.ModeID===175&&mode.Section===2)return mode}function stop(){current=null,mounted?.dispose(),mounted=void 0}ctx.scope.add(()=>{playbackOrigin=lastMatchLog=void 0,stop()}),ctx.scope.add(ctx.game.onSceneChange?.(scene=>{!current||scene===current.scene||sceneName(scene)===POKER_TABLE_SCENE&&scene.parent&&scene.parent===current.scene.parent||stop()}));function tryMount(scene,identity){let Laya=ctx.window.Laya;if(!readyScene(scene,Laya)||!sameAccount(identity))return!1;let proxy=serverProxy();if(identity.proxy&&proxy!==identity.proxy)return!1;let visit=current={account:identity.account,proxy,scene,mode:identity.mode??nativePokerMode()},connection=proxy?.ConnId,entries=[];function log(event,result){!sameSession2(visit)||proxy?.ConnId!==connection||(entries.push({time:new Date().toISOString(),event,...Number.isSafeInteger(result)?{result}:{}}),entries.length>MATCH_LOG_LIMIT&&entries.shift())}try{
 const active421=()=>!scene.destroyed&&scene.visible!==false&&ctx.game.getScene()===scene&&sameSession2(visit);
 const select421=()=>visit.mode?.ModeID===MODE&&visit.mode.Section===SECTION&&typeof visit.mode.GetOpenState==="function"?visit.mode:(nativePokerMode()??visit.mode);
 visit.mode=select421();
 const compat=inspectMatch421(ctx,scene,visit.mode);
 const refresh421=mount=>{
   if(!active421())return {reason:"M02 · 大厅已切换"};
   const mode=select421();
   if(mount)return tryMount(scene,{account:visit.account,proxy:visit.proxy,mode});
   return inspectMatch421(ctx,scene,mode)
 };
 let lobby=compat.reason?waitingLobby421(ctx,scene,active421,stop,refresh421,log,compat.reason):mountLobby(ctx,scene,Laya,()=>sameSession2(visit),stop,visit.mode,log,compat);
 if(compat.adapter)log((compat.platform==="classic"?"经典大厅":"三国斗地主")+" · "+(compat.adapter.key==="Bt"?"旧版接口":"原生接口已适配"));
 mounted=lobby.scope,Object.assign(visit,{actions:lobby.actions,active:lobby.active,log}),lastMatchLog={account:visit.account,proxy,connection,entries}}catch(error){stop(),ctx.core?.distribution==="dev"&&ctx.window.console?.warn("\u4E09\u56FD\u6597\u5730\u4E3B\u539F\u751F\u5927\u5385",error),ctx.notify(error?.message==="M12"?"M12 · 匹配组件已变化，请退出大厅重进。":"当前经典版大厅界面不兼容。")}return!0}function restoreAfterTable(visit,expectedScene=visit?.scene){if(!visit||pending||!isStockSceneName(sceneName(expectedScene)))return;let canReturn=()=>sameSession2(visit)&&visit.proxy.ConnId===visit.connection;if(!canReturn())return;let Laya=ctx.window.Laya,returning=new ResourceScope;restoration?.(),restoration=ctx.scope.add(()=>{returning.dispose(),restoration=void 0});function finish(){if(!canReturn()||pending||expectedScene.destroyed){restoration?.();return}visit.room.TableId!==0||visit.room.IsGameStart===!0||ctx.game.getScene()!==expectedScene||!readyScene(expectedScene,Laya)||(restoration?.(),!(mounted&&current?.scene!==expectedScene)&&(stop(),expectedScene.matchEffect&&(Laya.Tween?.clearAll?.(expectedScene.matchEffect),expectedScene.matchEffect.Stop?.(),expectedScene.matchEffect.visible=!1),expectedScene.matchResultError?.(),tryMount(expectedScene,visit)))}returning.interval(finish,35),returning.timeout(()=>restoration?.(),12e3),finish()}return{actions,logTable423:msg=>current?.log?.(msg),entry(){if(pending||restoration)return{label:"\u6B63\u5728\u8FDB\u5165",status:"\u6B63\u5728\u6253\u5F00\u4E09\u56FD\u6597\u5730\u4E3B\u5927\u5385\u2026",enabled:!1};let issue=entryIssue(ctx.game.getScene(),accountId());return{label:"\u8FDB\u5165\u5927\u5385",status:issue||"\u53EF\u76F4\u63A5\u8FDB\u5165\u4E09\u56FD\u6597\u5730\u4E3B\u5927\u5385\u3002",enabled:!issue&&!mounted}},happyBeans(){let count2=current?.active?.()&&read(()=>current.scene.coinOwnCnt);return Number.isSafeInteger(count2)?Math.max(0,count2):null},canSwitchTable,switchTable(){if(!canSwitchTable())return!1;let log=current.log,opened=openPokerLiveTable(ctx,{force:!0});return log(opened?"\u5DF2\u5207\u6362\u724C\u684C":"\u5207\u6362\u724C\u684C\u5931\u8D25"),opened||ctx.notify("\u6682\u65F6\u65E0\u6CD5\u5207\u6362\u724C\u684C\u3002"),opened},hasMatchLog:()=>!!logForSession()?.length,matchLog(){let entries=logForSession();return entries?.length?JSON.stringify({events:entries},null,2):""},open(mode){if(pending||mounted||ctx.scope.signal.aborted)return;restoration?.(),playbackOrigin=void 0;let account=accountId(),origin=ctx.game.getScene(),issue=entryIssue(origin,account);if(issue)return ctx.notify(issue);let identity={account,proxy:serverProxy(),mode};if(tryMount(origin,identity))return;let dispatcher=ctx.game.getDispatcher(),transition=new ResourceScope;pending=ctx.scope.add(()=>{transition.dispose(),pending=void 0});let blockCanvas=event=>{event.target?.tagName==="CANVAS"&&(event.preventDefault(),event.stopImmediatePropagation())};for(let event of["pointerdown","mousedown","touchstart","click"])transition.listen(ctx.window,event,blockCanvas,{capture:!0,passive:!1});transition.interval(()=>{(!sameAccount(identity)||tryMount(ctx.game.getScene(),identity))&&pending?.()},35),transition.timeout(()=>{pending?.(),ctx.notify("\u7ECF\u5178\u7248\u6597\u5730\u4E3B\u5927\u5385\u5C1A\u672A\u52A0\u8F7D\u5B8C\u6210\u3002")},12e3);try{dispatcher.SwitchScene(STOCK_SCENE)}catch(error){pending?.(),ctx.notify(error?.message||"\u65E0\u6CD5\u8FDB\u5165\u7ECF\u5178\u7248\u6597\u5730\u4E3B\u5927\u5385")}},captureTableOrigin(scene,match){if(!isStockSceneName(sceneName(scene))||scene.rc!==match.room||!sameSession2(match))return;let visit=current?.scene===scene?current:null;return visit?.actions?.observeStartedTable?.(match.tableId),{scene,room:match.room,proxy:match.proxy,account:match.account,connection:match.connection,mode:visit?.mode,matchActions:visit?.actions}},matchSuccessDeadline(visit,tableId){if(!visit||!sameSession2(visit)||visit.proxy.ConnId!==visit.connection||visit.room.TableId!==tableId)return 0;let{scene}=visit;if(scene.destroyed||scene.visible===!1||(matchSuccessVisible(scene)||(read(()=>scene.tableInfoRep?.()),matchSuccessVisible(scene)&&read(()=>scene.seatUserUpdate?.())),!matchSuccessVisible(scene)))return 0;let recorded=matchSuccessTimes.get(scene.matchSucView);return(recorded?.tableId===tableId?recorded.shownAt:ctx.window.performance.now())+MATCH_SUCCESS_HOLD_MS},restoreAfterTable,captureOrigin(){let scene=ctx.game.getScene();return playbackOrigin=current?.scene===scene&&mounted&&!mounted.closed&&!scene.destroyed&&scene.visible!==!1&&sameSession2(current)?current:void 0,playbackOrigin},restoreOrigin(token,expectedScene){if(!token||token!==playbackOrigin||(playbackOrigin=void 0,!sameAccount(token)||pending))return;let departing=expectedScene&&ctx.game.getScene(),returning=new ResourceScope;restoration?.(),restoration=ctx.scope.add(()=>{returning.dispose(),restoration=void 0});let finish=scene=>{if(!returning.closed){if(!sameAccount(token)||pending){restoration?.();return}if(!(!scene||scene.destroyed||scene.visible===!1||ctx.game.isReplay?.(scene))&&!(expectedScene&&scene!==expectedScene&&(scene===token.scene||scene===departing))){if(mounted){restoration?.();return}if(!isStockSceneName(sceneName(scene))||expectedScene&&scene!==expectedScene||!sameSession2(token)){restoration?.();return}tryMount(scene,token)&&restoration?.()}}};returning.add(ctx.game.onSceneChange?.(finish)),returning.interval(()=>finish(ctx.game.getScene()),35),returning.timeout(()=>restoration?.(),12e3),finish(ctx.game.getScene())}}}var MIN_BEANS=1e5,MINUTE=6e4,DAY=1440*MINUTE,OFFSET=480*MINUTE,OPEN=600*MINUTE,LOW_BALANCE="\u6B22\u4E50\u8C46\u4F59\u989D\u4F4E\u4E8E 10 \u4E07",UNKNOWN_BALANCE="\u6682\u65F6\u65E0\u6CD5\u8BFB\u53D6\u6B22\u4E50\u8C46\u4F59\u989D",AFTER_HOURS="\u6258\u7BA1\u4EC5\u5728 10:00\u201324:00\uFF08GMT+8\uFF09\u5F00\u653E",MATCH_TIMEOUT2=15e3,TABLE_TIMEOUT=35e3;function today(now){return Math.floor((now+OFFSET)/DAY)*DAY-OFFSET}function stopTime(text,now){if(!text)return today(now)+DAY;if(!/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(text))return null;let[hours,minutes]=text.split(":").map(Number),deadline=today(now)+(hours*60+minutes)*MINUTE;return deadline>now?deadline:null}function formatPokerStopTime(deadline){let minute=Math.floor((deadline+OFFSET)%DAY/MINUTE)||1440;return[Math.floor(minute/60),minute%60].map(value=>String(value).padStart(2,"0")).join(":")}function createPokerAutoTrustee(ctx,lobby,now=Date.now){let coreP=ctx.core||{},minimumBeans=Number.isFinite(coreP.minBeans)?Math.max(0,coreP.minBeans):coreP.distribution==="dev"?0:MIN_BEANS,lowText=minimumBeans>0?"\u6B22\u4E50\u8C46\u4F59\u989D\u4F4E\u4E8E "+minimumBeans/1e4+" \u4E07":LOW_BALANCE,run,beansLost=0,beansWon=0,account=()=>ctx.native.account().id,proxy=()=>ctx.game.getServerProxy(),sameSession2=current=>current.account===account()&&current.proxy===proxy()&&current.proxy.ConnectedSucess1===!0&&current.proxy.IsOffline!==!0&&current.proxy.ConnId===current.connection;function balanceIssue(current){let balance=lobby.happyBeans();return balance===null?UNKNOWN_BALANCE:(current&&balance<=current.balanceCeiling&&(current.balanceCeiling=1/0),Math.min(balance,current?.balanceCeiling??1/0)<minimumBeans?lowText:"")}function startIssue(){let timestamp=now();if(timestamp<today(timestamp)+OPEN)return AFTER_HOURS;let source=proxy();return!account()||source?.ConnectedSucess1!==!0||source.IsOffline===!0||ctx.game.getClass?.(POKER_TABLE_SCENE)||!lobby.actions()?.canStartAutomatic?"\u8BF7\u5728\u53EF\u5339\u914D\u7684\u7ECF\u5178\u7248\u4E09\u56FD\u6597\u5730\u4E3B\u5927\u5385\u5F00\u542F":balanceIssue()}function stop(current,reason){current.reason||=reason}function retry(current,reason,actions){current.attempt=null;if(current.reason)return;current.retries=(current.retries||0)+1,current.lastEnd=reason||"",current.retryAt=now()+Math.min(3e4,2e3+2e3*current.retries),current.returnBy=now()+MATCH_TIMEOUT2;try{actions&&actions.cancelAutomatic&&actions.cancelAutomatic()}catch(e){}}function authorize(current){if(run!==current||current.reason||!sameSession2(current))return!1;let timestamp=now(),reason=timestamp>=current.deadline?current.deadline===current.midnight?"\u5DF2\u5230 24:00":"\u5DF2\u5230\u5B9A\u65F6\u505C\u6B62\u65F6\u95F4":timestamp<current.opens?AFTER_HOURS:"";return reason&&stop(current,reason),!reason}function begin(current,actions){let attempt=current.attempt={actions,phase:"",phaseSince:now(),openingBalance:lobby.happyBeans()},allowMatch=()=>{if(!authorize(current)||current.attempt!==attempt)return!1;let issue=balanceIssue(current);return issue&&stop(current,issue),!issue};actions.startAutomatic(allowMatch)||(current.attempt=null,retry(current,"\u672A\u80FD\u5F00\u59CB\u5339\u914D",actions))}function tick(){let current=run;if(!current||current.reason&&!current.attempt)return;if(!sameSession2(current)){stop(current,"\u8D26\u53F7\u6216\u8FDE\u63A5\u5DF2\u53D8\u5316"),current.attempt=null;return}authorize(current);let attempt=current.attempt;if(attempt?.table)return;let actions=lobby.actions();if(attempt){let phase=attempt.actions.automaticPhase;if(phase!==attempt.phase&&(attempt.phase=phase,attempt.phaseSince=now()),phase==="seated"||phase==="started"){now()-attempt.phaseSince>=TABLE_TIMEOUT?(stop(current,"\u724C\u684C\u672A\u80FD\u63A5\u7BA1\uFF0C\u8BF7\u624B\u52A8\u7EE7\u7EED"),current.attempt=null):actions===attempt.actions&&actions.prepareAutomatic?.();return}if(actions!==attempt.actions||["idle","entered","failed"].includes(phase)){phase==="failed"&&balanceIssue(current)?stop(current,attempt.actions.status):retry(current,phase==="failed"?attempt.actions.status:"\u672C\u6B21\u5339\u914D\u5DF2\u7ED3\u675F",actions);return}let issue=balanceIssue(current);issue&&stop(current,issue),phase==="queued"&&current.reason&&!attempt.cancelSent&&(attempt.cancelSent=actions.cancelAutomatic()),phase!=="queued"&&now()-attempt.phaseSince>=MATCH_TIMEOUT2&&retry(current,"\u7B49\u5F85\u5339\u914D\u786E\u8BA4\u8D85\u65F6",actions);return}if(!current.reason){if(current.retryAt){if(now()<current.retryAt)return;current.retryAt=0}if(actions?.canStartAutomatic){let issue=balanceIssue(current);issue?stop(current,issue):begin(current,actions)}else if(current.retries){current.retries++,current.retryAt=now()+2e3;try{actions&&actions.cancelAutomatic&&actions.cancelAutomatic()}catch(e){}}else if(now()>=current.returnBy)stop(current,"\u672A\u80FD\u8FD4\u56DE\u53EF\u5339\u914D\u7684\u4E09\u56FD\u6597\u5730\u4E3B\u5927\u5385")}}return ctx.scope.interval(tick,250),{start(time=""){if(run&&(!run.reason||run.attempt))return"\u5DF2\u6709\u6258\u7BA1\u6B63\u5728\u8FD0\u884C\u6216\u6536\u5C3E";let issue=startIssue();if(issue)return issue;let timestamp=now(),deadline=stopTime(time.trim(),timestamp);if(deadline===null)return"\u8BF7\u8F93\u5165\u4ECA\u5929\u5C1A\u672A\u5230\u8FBE\u7684 GMT+8 \u65F6\u95F4\uFF08HH:MM\uFF09";let source=proxy();return run={account:account(),proxy:source,connection:source.ConnId,deadline,opens:today(timestamp)+OPEN,midnight:today(timestamp)+DAY,lost:beansLost,won:beansWon,balanceCeiling:1/0,returnBy:timestamp+MATCH_TIMEOUT2,retries:0,retryAt:0,lastEnd:""},tick(),""},stop(){run&&(stop(run,"\u5DF2\u624B\u52A8\u505C\u6B62"),tick())},view(){let current=run?.account===account()?run:null,busy=!!(current&&(!current.reason||current.attempt)),issue=busy?"":startIssue(),attempt=current?.attempt,reason=current?.reason,retrying=current?(current.retryAt?`\u7B49\u5F85\u91CD\u8FDE\uFF08`+Math.max(1,Math.ceil((current.retryAt-now())/1e3))+`s\uFF0C\u5DF2\u91CD\u8FDE `+(current.retries||0)+` \u6B21\uFF09`:(current.lastEnd?`\u4E0A\u6B21\uFF1A`+current.lastEnd:"")):"",status=reason&&attempt?`${reason} \xB7 ${attempt.table?"\u7B49\u5F85\u672C\u5C40\u7ED3\u675F":"\u7B49\u5F85\u5339\u914D\u7ED3\u675F"}`:reason||attempt?.status||(busy?attempt?"\u6B63\u5728\u81EA\u52A8\u5339\u914D":(retrying||"\u6B63\u5728\u8FD4\u56DE\u5927\u5385"):issue);return{busy,stopping:!!(busy&&reason),ended:!!(current&&!busy&&reason),canStart:!busy&&!issue,status,deadline:busy&&!reason?current.deadline:null,lost:beansLost,won:beansWon}},takeTable(match,matchActions){let current=run,attempt=current?.attempt;return!attempt||attempt.table||attempt.actions!==matchActions||attempt.actions.assignedTable!==match.tableId||match.account!==current.account||match.proxy!==current.proxy||match.connection!==current.connection||!sameSession2(current)?null:(attempt.table=!0,attempt.status="\u6B63\u5728\u8FDB\u5165\u724C\u5C40",{status(message){attempt.status=message},fail(reason){stop(current,reason)},result({beans,result}){current.attempt!==attempt||attempt.settled||!sameSession2(current)||!Number.isSafeInteger(beans)||beans>0&&result!==0||beans<0&&result===0||(attempt.settled=!0,attempt.status="\u5DF2\u7ED3\u7B97\uFF0C\u6B63\u5728\u8FD4\u56DE\u5927\u5385",beans>0&&(current.won+=beans,beansWon=current.won),beans<0&&(current.lost-=beans,beansLost=current.lost,current.balanceCeiling=Math.max(0,Math.min(current.balanceCeiling,attempt.openingBalance)+beans),current.balanceCeiling<minimumBeans&&stop(current,lowText)))},close(){current.attempt===attempt&&(attempt.settled||stop(current,"\u672A\u6536\u5230\u672C\u5C40\u8C46\u6570\u7ED3\u7B97\uFF0C\u8BF7\u6838\u5BF9\u6218\u7EE9"),current.attempt=null,current.returnBy=now()+MATCH_TIMEOUT2)}})}}}var STYLES=`
  .poker-tools-status{margin:0 0 8px;color:var(--sgs-muted);overflow-wrap:anywhere}
  .sgs-info .poker-tools-actions{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
  .sgs-info .poker-tools-actions button{white-space:nowrap;min-height:30px;padding:4px 6px;font-size:calc(11px + var(--sgs-font-offset,0px))}
  .poker-tools-actions .poker-tools-primary{font-weight:600;border-color:var(--sgs-accent)}
  .poker-tools-actions .poker-tools-copy{background:transparent;border-color:transparent}
  .sgs-info .poker-auto{margin-top:12px;padding:10px 0 2px;border-top:1px solid var(--sgs-border);font-size:calc(12px + var(--sgs-font-offset,0px))}
  .poker-auto-head{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0;flex-wrap:wrap}.poker-auto-head strong{margin-right:auto}.poker-auto-time,.poker-auto-stat{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
  .poker-auto-head strong{font-weight:600}
  #xcPokerBody .poker-auto-start,#xcPokerBody .poker-auto-ai{white-space:nowrap;border-color:var(--sgs-accent);color:var(--sgs-accent);font-weight:600}#xcPokerBody .poker-auto-head .poker-auto-reset,#xcPokerBody .poker-auto-head .poker-auto-report{white-space:nowrap;height:22px;margin:0;padding:0 9px;box-sizing:border-box;border:1px solid transparent;border-radius:4px;background:transparent;color:var(--sgs-muted,rgba(196,167,231,.55));font-size:11.5px;font-weight:400;line-height:20px;cursor:pointer;transition:background .12s ease,border-color .12s ease,color .12s ease}#xcPokerBody .poker-auto-head .poker-auto-reset:hover,#xcPokerBody .poker-auto-head .poker-auto-report:hover{background:rgba(196,167,231,.1);border-color:rgba(196,167,231,.28);color:var(--sgs-accent,#C4A7E7)}#xcPokerBody .poker-auto-head .poker-auto-reset:active,#xcPokerBody .poker-auto-head .poker-auto-report:active{background:rgba(196,167,231,.2)}#xcPokerBody .poker-auto-head .poker-auto-report[data-on]{border-color:#E06C75;background:rgba(224,108,117,.14);color:#E58F8F;font-weight:600}#xcPokerBody .poker-auto-head .poker-auto-report[data-on]:hover{background:rgba(224,108,117,.24);border-color:#E06C75;color:#F0A0A8}#xcPokerBody .poker-auto-head .poker-auto-report[data-on]:active{background:rgba(224,108,117,.3);color:#F0A0A8}#xcPokerBody .poker-auto-head.poker-swap275{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:6px 0 2px}#xcPokerBody .poker-swap275 span{font-size:11.5px;color:inherit;opacity:.82;line-height:1.4}#xcPokerBody .poker-auto-head .poker-auto-nograb{white-space:nowrap;height:22px;margin:0;padding:0 9px;box-sizing:border-box;border:1px dashed rgba(196,167,231,.58);border-radius:4px;background:transparent;color:rgba(196,167,231,.92);font-size:11.5px;font-weight:600;line-height:20px;cursor:pointer;transition:background .12s ease,border-color .12s ease,color .12s ease}#xcPokerBody .poker-auto-head .poker-auto-nograb:hover:not(:disabled){background:rgba(196,167,231,.12);border-color:#C4A7E7;color:var(--sgs-accent,#C4A7E7)}#xcPokerBody .poker-auto-head .poker-auto-nograb[data-on]{border-style:solid;border-color:rgba(232,184,94,.85);background:rgba(232,184,94,.16);color:#E8B85E}#xcPokerBody .poker-auto-head .poker-auto-nograb[data-on]:hover:not(:disabled){background:rgba(232,184,94,.26);border-color:#E8B85E;color:#F0C878}#xcPokerBody .poker-auto-head .poker-auto-nograb[data-on]:active{background:rgba(232,184,94,.34)}#xcPokerBody .poker-auto-head .poker-auto-nograb:disabled{opacity:.45;cursor:not-allowed}
  #xcPokerBody .poker-auto-start[data-running],#xcPokerBody .poker-auto-ai[data-running]{border-color:#E06C75;background:rgba(224,108,117,.14);color:#E58F8F}
  .poker-auto-time{margin-top:7px;color:var(--sgs-muted);flex-wrap:wrap}
  .poker-auto-time span{white-space:nowrap}
  .sgs-info .poker-auto-time input.sgs-input{width:5.5em;max-width:100%;min-height:30px;padding:4px 6px;text-align:center;font:inherit;font-variant-numeric:tabular-nums}
  .sgs-info .poker-auto p{margin:6px 0;color:var(--sgs-muted)}
  #xcPokerBody .poker-auto p[data-error]{color:#E58F8F}
  .poker-auto-stats{margin:7px 0 0}#xcPokerBody .poker-auto-rec-head{margin-top:10px;padding-top:9px;border-top:1px solid rgba(196,167,231,.18)}#xcPokerBody .poker-version-stat{margin-top:6px;color:var(--sgs-muted,rgba(196,167,231,.55));font-size:11.5px;line-height:1.6;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
  .poker-auto-stat + .poker-auto-stat{margin-top:2px}
  .poker-auto-stat dt{color:var(--sgs-muted)}
  .poker-auto-stat dd{min-width:0;margin:0;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
`;function registerPokerToolsPanel(ctx,lobby,automation,getActivityMode){let coreH=ctx.core||{},minBeansH=Number.isFinite(coreH.minBeans)?Math.max(0,coreH.minBeans):coreH.distribution==="dev"?0:MIN_BEANS,startHint=minBeansH>0?"\u6B22\u4E50\u8C46\u6EE1 "+minBeansH/1e4+" \u4E07\u53EF\u5F00\u542F\uFF0C\u7559\u7A7A\u5219\u4E8E 24:00 \u505C\u6B62\u3002":"\u7559\u7A7A\u5219\u4E8E 24:00 \u505C\u6B62\u3002";ctx.scope.add(ctx.ui.registerPanel({id:"main",title:"\u4E09\u56FD\u6597\u5730\u4E3B",category:"tools",render(container){let scope=new ResourceScope,{root,el,button,input,dispose}=ctx.ui.panel(container);scope.add(dispose);let status=el("p","poker-tools-status");status.setAttribute("role","status");let actions=el("div","poker-tools-actions"),match=button("\u8FDB\u5165\u5927\u5385",null,()=>{let state=lobby.actions();state?state.match():lobby.open(getActivityMode?.()),refresh()});match.classList.add("poker-tools-primary");let table=button("\u5207\u6362\u724C\u684C",null,()=>{lobby.switchTable(),refresh()});actions.append(match,table),root.append(el("style","",STYLES),status,actions);let auto=el("section","poker-auto");auto.setAttribute("aria-label","\u4E00\u952E\u6258\u7BA1");let head=el("div","poker-auto-head"),inputError="",aiOf=()=>{try{return (ctx.window||window).__XC_POKER_AI__}catch(e){return null}},start=button("\u5F00\u542F\u6258\u7BA1",null,()=>{automation.view().busy?automation.stop():inputError=automation.start(time.value),refresh()}),ai=button("AI \u63A5\u7BA1",null,()=>{let A=aiOf();if(!A)return;A.isEnabled()?A.stop():A.start(),refresh()}),ng=button("\u4E0D\u62A2\u5730\u4E3B",null,()=>{let A=aiOf();if(!A||!A.setNoGrab)return;A.setNoGrab(!A.noGrab()),refresh()});start.classList.add("poker-auto-start"),ai.classList.add("poker-auto-ai"),ng.classList.add("poker-auto-nograb"),ng.title="\u5F00\u542F\u540E AI \u4E0D\u53EB\u5206\uFF0C\u53EA\u5F53\u519C\u6C11\uFF1B\u5173\u95ED\u540E\u6309\u724C\u529B\u6B63\u5E38\u53EB\u5206",head.append(el("strong","","\u4E00\u952E\u6258\u7BA1"),start,ai,ng);let schedule=el("label","poker-auto-time"),time=input("\u5B9A\u65F6\u505C\u6B62\uFF08GMT+8\uFF09","text");time.placeholder="\u5982 22:30",time.maxLength=5,time.autocomplete="off",scope.listen(time,"input",()=>{inputError="",refresh()}),schedule.append(el("span","","\u5B9A\u65F6\u505C\u6B62\uFF08GMT+8\uFF09"),time);let runStatus=el("p","poker-auto-status");runStatus.setAttribute("aria-live","polite");let metrics=el("dl","poker-auto-stats"),values2=["\u6B22\u4E50\u8C46\u635F\u5931","\u5730\u4E3B\u8C46\u6536\u5165","\u6D17\u8C46\u7387"].map(label2=>{let row=el("div","poker-auto-stat"),value=el("dd");return row.append(el("dt","",label2),value),metrics.append(row),value});let strategyHead=el("div","poker-auto-head poker-auto-rec-head"),strategyTitle=el("strong","","云端决策"),engineLine104=el("div","poker-version-stat"),export104=button("导出回放",null,()=>{let A=aiOf();if(!A||!A.saveTrace||!A.saveTrace(0))ctx.notify("暂无回放")}),recHead=el("div","poker-auto-head poker-auto-rec-head"),recSet=v=>{try{let label=v?"回放上报 · 开":"回放上报 · 关";if(recExp.textContent!==label)recExp.textContent=label;recExp.setAttribute("aria-pressed",String(!!v));v?recExp.setAttribute("data-on","1"):recExp.removeAttribute("data-on")}catch(e){}},recReset=button("\u6E05\u96F6",null,()=>{let A=aiOf();A&&A.clearRecord&&A.clearRecord(),refresh()}),recExp=button("\u4E0A\u62A5\u5BF9\u5C40",null,()=>{let A=aiOf(),mk=v=>{try{let d=(ctx.window||window).document;d&&d.documentElement&&d.documentElement.setAttribute("data-xc-report",String(v))}catch(e){}};if(!A){mk("no-ai");ctx.notify("\u63A5\u7BA1\u6A21\u5757\u672A\u52A0\u8F7D\uFF0C\u4E0A\u62A5\u4E0D\u53EF\u7528");return}if(!A.setReport||!A.report){mk("no-api");ctx.notify("\u5F53\u524D\u7248\u672C\u4E0D\u652F\u6301\u4E0A\u62A5");return}let on=!1,err="";try{on=A.setReport(!A.report())===!0}catch(e){err=(e&&e.message)||String(e)}if(err){mk("err:"+err);ctx.notify("\u4E0A\u62A5\u5F00\u5173\u5931\u8D25\uFF1A"+err);return}mk(on?"on":"off");recSet(on);ctx.notify(on?"\u5DF2\u5F00\u542F\u5BF9\u5C40\u4E0A\u62A5\uFF1A\u6BCF\u5C40\u7ED3\u675F\u81EA\u52A8\u4E0A\u4F20\uFF08\u4E0D\u542B\u6635\u79F0\uFF09":"\u5DF2\u5173\u95ED\u5BF9\u5C40\u4E0A\u62A5"),refresh()});recReset.classList.add("poker-auto-reset"),recExp.classList.add("poker-auto-report"),recExp.title="每局结束自动上传回放，点击切换。关闭不影响云端决策。",recSet(aiOf()&&aiOf().report&&aiOf().report()),recHead.append(el("strong","","\u672C\u673A\u6218\u7EE9"),recReset,recExp);let recBox=el("dl","poker-auto-stats poker-auto-record"),recVals=["\u7D2F\u8BA1\u5C40\u6570","AI \u63A5\u7BA1","\u6258\u7BA1","\u5730\u4E3B\u80DC\u7387","\u519C\u6C11\u80DC\u7387"].map(label2=>{let row=el("div","poker-auto-stat"),value=el("dd");return row.append(el("dt","",label2),value),recBox.append(row),value});let swapHead275=el("div","poker-auto-head poker-swap275"),
 swapNote275=el("span","","优先将或前十即停 · 最多 3 张"),
 swapToggle275=button("自动换将 · 关",null,()=>{const api=aiOf();if(!api?.setSwap275)return;api.setSwap275(!api.autoSwap275());refresh()});
 const styleBar500=el('div','poker-auto-head'),modeHint500=el('span','poker-version-stat','')
 const buttons500=['保守','激进'].map((label,i)=>{
  const b=button(label,null,()=>{aiOf()?.setMode500?.(i?'A':'own');refresh()})
  b.classList.add('poker-auto-nograb')
  return b
 })
 styleBar500.append(modeHint500,...buttons500)
 swapToggle275.classList.add("poker-auto-nograb");
 swapToggle275.title="仅用已有换将卡，每个候选限换一次。出现魔张飞、曹操、吕蒙、太史慈或官方前十立即停止，不购买换将卡。";
 swapHead275.append(swapNote275,swapToggle275);
 auto.append(head,schedule,runStatus,metrics,strategyHead,styleBar500,engineLine104,swapHead275,recHead,recBox),export104.classList.add("poker-auto-reset"),strategyHead.append(strategyTitle,export104),root.append(auto);let count2=new Intl.NumberFormat("zh-CN"),rate2=new Intl.NumberFormat("zh-CN",{style:"percent",maximumFractionDigits:2});metrics.title="\u6D17\u8C46\u7387 = \u5730\u4E3B\u8C46\u6536\u5165 \xF7 \u6B22\u4E50\u8C46\u635F\u5931\u3002\u6CA1\u6709\u6B22\u4E50\u8C46\u635F\u5931\u65F6\u4E0D\u8BA1\u7B97\u3002";function update(node,value){node.textContent!==value&&(node.textContent=value)}function recPaint(A){update(engineLine104,A&&A.versionLine?A.versionLine():"延时 — · 回退 0 手");if(A&&A.report)recSet(A.report());let r=A&&A.record?A.record():null,txt=["\u2014","\u2014","\u2014","\u2014","\u2014"],fmt=v=>v==null?"\u2014":rate2.format(v),src=v=>v&&v.t?count2.format(v.t)+" \u5C40 \xB7 "+fmt(v.w/v.t):"\u2014";if(r){let L=r.landlord,F=r.farmer;txt[0]=count2.format(r.rounds)+" \u5C40\uFF08\u5730\u4E3B "+count2.format(L.t)+" \xB7 \u519C\u6C11 "+count2.format(F.t)+"\uFF09";txt[1]=src(r.ai);txt[2]=src(r.tr);txt[3]=fmt(r.rate.landlord)+"\uFF08"+L.w+"/"+L.t+"\uFF09";txt[4]=fmt(r.rate.farmer)+"\uFF08"+F.w+"/"+F.t+"\uFF09";}for(let i=0;i<recVals.length;i++)update(recVals[i],txt[i]);}function refresh(){let A2=aiOf(),aiOn=!!(A2&&A2.isEnabled()),ngOn=!!(A2&&A2.noGrab&&A2.noGrab()),state=lobby.actions()||lobby.entry(),run=automation.view(),{status:message,label:label2}=state;update(status,message),update(match,label2),match.hidden=state.showAction===!1,match.disabled=run.busy||!state.enabled,table.disabled=!lobby.canSwitchTable(),update(start,run.busy?run.stopping?"\u6B63\u5728\u505C\u6B62":"\u505C\u6B62\u6258\u7BA1":"\u5F00\u542F\u6258\u7BA1"),start.toggleAttribute("data-running",run.busy),start.disabled=run.stopping||!run.busy&&!run.canStart,update(ai,aiOn?"\u505C\u6B62\u63A5\u7BA1":"AI \u63A5\u7BA1"),ai.toggleAttribute("data-running",aiOn),ai.disabled=!A2,update(ng,ngOn?"\u4E0D\u62A2\u5730\u4E3B \u2713":"\u4E0D\u62A2\u5730\u4E3B"),ng.toggleAttribute("data-on",ngOn),ng.setAttribute("aria-pressed",String(ngOn)),ng.disabled=!A2,time.disabled=run.busy;const swapOn275=!!A2?.autoSwap275?.();
 const modeInfo500=A2?.info500?.()||{next:'own',current:'own'}
 buttons500.forEach((b,i)=>{
  const on=modeInfo500.next===(i?'A':'own')
  b.toggleAttribute('data-on',on);b.setAttribute('aria-pressed',String(on));b.disabled=!A2?.setMode500
 })
 update(modeHint500,[modeInfo500.next!==modeInfo500.current?'下局生效':'',modeInfo500.fallback?'补位 '+modeInfo500.fallback+' 次':''].filter(Boolean).join(' · '))
 update(swapToggle275,swapOn275?"自动换将 · 开":"自动换将 · 关");
 swapToggle275.disabled=!A2?.setSwap275;
 swapToggle275.toggleAttribute("data-on",swapOn275);
 swapToggle275.setAttribute("aria-pressed",String(swapOn275));let note=run.deadline?` \xB7 ${formatPokerStopTime(run.deadline)} \u505C\u6B62`:"";update(runStatus,inputError||(run.status?run.status+note:startHint)),runStatus.toggleAttribute("data-error",!!inputError),update(values2[0],count2.format(run.lost)),update(values2[1],count2.format(run.won)),update(values2[2],run.lost?rate2.format(run.won/run.lost):"\u2014"),recPaint(A2)}return refresh(),scope.interval(refresh,400),ctx.scope.add(()=>scope.dispose())}}))}var POKER_HISTORY_TAB=-175,HISTORY_WINDOW="VideoNewWindow",HISTORY_PAGE=1,LABEL="\u4E09\u56FD\u6597\u5730\u4E3B",MODE3=175,SECTION4=2,CONFIG3="sys_ss_gamelabel_config",REPLY="ClientGameRecordInfoRep",ALL_RECORDS_ID=9999;function pokerRecord(row){return Number(row?.ModeInfo?.ModeId??row?.Labelmodel)===MODE3&&Number(row?.ModeInfo?.Section??row?.Sectionkind)===SECTION4}function recordsManager(ctx){return ctx.native.manager("UserInfoManger",REPLY,candidate=>typeof candidate.GetModeRecordList=="function")}function readSavedReplay(indexedDB,key){return new Promise((resolve,reject)=>{let unavailable=()=>reject(new Error("\u672A\u627E\u5230\u5DF2\u4E0B\u8F7D\u7684\u5F55\u50CF\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002"));if(!indexedDB||!key)return unavailable();let open=indexedDB.open("localVideo");open.onupgradeneeded=()=>open.transaction.abort(),open.onerror=unavailable,open.onsuccess=()=>{let db=open.result;try{let tx=db.transaction("videoData","readonly"),request=tx.objectStore("videoData").get(key);tx.oncomplete=tx.onabort=()=>db.close(),request.onerror=unavailable,request.onsuccess=()=>{let data=request.result?.data;ArrayBuffer.isView(data)?resolve(new Uint8Array(data.buffer,data.byteOffset,data.byteLength)):Object.prototype.toString.call(data)==="[object ArrayBuffer]"?resolve(new Uint8Array(data)):unavailable()}}catch{db.close(),unavailable()}}})}function visibleHistory(ctx){let dispatcher=ctx.game.getDispatcher();for(let listener of Object.values(dispatcher?._events||{}).flat()){let owner=listener?.caller;if(!(typeof owner?.IsWindowShow!="function"||!owner.IsWindowShow(HISTORY_WINDOW)))return owner.GetWindowData?.(HISTORY_WINDOW)||owner.GetWindowByName?.(HISTORY_WINDOW)}}function waitFor(scope,step,timeout=12e3){if(scope.closed||step())return;let waiting=new ResourceScope,release=scope.add(()=>waiting.dispose());waiting.interval(()=>{step()&&release()},50),waiting.timeout(release,timeout)}function restoreHistory(ctx,scene,tab,scroll,current){if(!scene)return;let opened=!1;waitFor(ctx.scope,()=>{if(!current()||scene.destroyed)return!0;if(ctx.game.getScene()!==scene||scene.initialized===!1)return!1;if(!opened){let dispatcher=ctx.game.getDispatcher();if(!dispatcher?.ShowWindowAfterCloseOther)return!0;opened=!0,dispatcher.ShowWindowAfterCloseOther(HISTORY_WINDOW,null,HISTORY_PAGE)}let view=visibleHistory(ctx)?.viewStack?.selectedChild;return Number(view?.Data)!==2||!view.parent||!view.tabGroup||(view.tab!==tab&&(view.tabGroup.SelectedValue=tab),scroll>0&&view.itemList.length===0)?!1:(view.panel?.vScrollBar&&(view.panel.vScrollBar.value=scroll),!0)})}function insertTab(view){let group=view.tabGroup,buttons=group?.btnList;if(!Array.isArray(buttons)||typeof group.InitUi!="function")return null;let after=buttons.findIndex(button2=>button2.label==="\u6597\u5730\u4E3B");if(after<0||buttons.some(button2=>button2.label===LABEL||button2.value===POKER_HISTORY_TAB))return null;group.InitUi([{label:LABEL,value:POKER_HISTORY_TAB,labelSetting:{labelSize:13}}]);let index=buttons.findIndex(button2=>button2.value===POKER_HISTORY_TAB);if(index<0)return null;let[button]=buttons.splice(index,1);buttons.splice(after+1,0,button);let predecessor=group.getChildIndex?.(buttons[after]);return predecessor>=0&&button.parent===group&&group.setChildIndex?.(button,predecessor+1),group.layout?.(),view.tabPanel?.refresh?.(),button}function removeTab(view,button){let group=view.tabGroup;if(!button||!group||group.destroyed)return;view.tab===POKER_HISTORY_TAB&&(group.SelectedValue=0);let index=group.btnList.indexOf(button);index>=0&&group.btnList.splice(index,1),button.destroyed||button.destroy(!0),group.layout?.(),view.tabPanel?.refresh?.()}async function requestRecent(ctx,state,uuid,proxy,active2,render){let{request,manager}=state,config=ctx.game.getConfigData?.(CONFIG3)||await ctx.game.loadConfigData?.(CONFIG3,{signal:request.signal});if(request.closed||!active2())return;let match=config?.Root?.winRate?.find(row=>row.modelid===`${MODE3},${SECTION4}`),id=Number(match?.id);if(!Number.isSafeInteger(id)||id<=0||!manager?.SendClientGameRecordInfoReq||!proxy?.on||!proxy?.off)return;let receive=packet=>{let data=packet?.Protocol;request.closed||Number(data?.Uuid)!==uuid||Number(data.Tab)!==0||Number(data.RecordId)!==id||(request.dispose(),render(data.RecordItems))};proxy.on(REPLY,request,receive),request.add(()=>proxy.off(REPLY,request,receive)),request.timeout(()=>request.dispose(),6500);let cached=manager.GetWinRateInfoById?.(uuid,id)?.RecordItems;cached?.length&&render(cached),manager.SendClientGameRecordInfoReq(uuid,id,[{ModeId:MODE3,Section:SECTION4}])}function mergedPokerRows(recent,all){let ids2=new Set,rows=[];for(let row of[...Array.isArray(recent)?recent:[],...Array.isArray(all)?all:[]]){if(!pokerRecord(row))continue;let id=String(row.GameId||"");id&&ids2.has(id)||(id&&ids2.add(id),rows.push(row))}return rows.sort((first,second)=>(Number(second.GameOverTime)||0)-(Number(first.GameOverTime)||0))}function installPokerHistory(ctx,playBytes){let{game,scope}=ctx,views=new Map;function cancelQuery(state){state.request?.dispose(),state.request=null,state.rows=[],state.manager=null,state.refresh=null}function syncRows(view,state){state.bindings?.dispose();let bindings=state.bindings=new ResourceScope;for(let row of view.itemList||[])!pokerRecord(row.recordInfo)||typeof row.OnPlayVideo!="function"||bindings.patch(row,"OnPlayVideo",original=>function(...args){if(!pokerRecord(this.recordInfo))return Reflect.apply(original,this,args);let account=ctx.native.account().id,proxy=game.getServerProxy();if(!account)return;let scene=game.getScene(),{recordInfo,SaveId:key}=this,tab=view.tab,scroll=view.panel?.vScrollBar?.value||0,sameSession2=()=>!scope.closed&&ctx.native.account().id===account&&game.getServerProxy()===proxy,beforePlay=()=>sameSession2()&&view.tab===tab&&!view.destroyed&&!this.destroyed&&view.parent&&this.recordInfo===recordInfo&&view.itemList.includes(this);beforePlay()&&playBytes(()=>readSavedReplay(ctx.window.indexedDB,key),{beforePlay:()=>!!beforePlay(),onReturn:expected=>restoreHistory(ctx,expected||scene,tab,scroll,sameSession2)})})}function bind(view){if(scope.closed||Number(view?.Data)!==2)return null;if(views.has(view))return views.get(view);let state={button:insertTab(view),rows:[]};return views.set(view,state),state}function select(view,state){cancelQuery(state),view.tab=POKER_HISTORY_TAB;let request=state.request=new ResourceScope,manager=state.manager=recordsManager(ctx),account=ctx.native.account().id,proxy=game.getServerProxy(),uuid=Number(game.getSelf()?.Uuid),all=()=>manager?.GetWinRateInfoByUuId?.(uuid,0)?.RecordItems,active2=()=>!scope.closed&&views.get(view)===state&&state.request===request&&view.tab===POKER_HISTORY_TAB&&account===ctx.native.account().id&&proxy===game.getServerProxy(),recent,render=state.refresh=rows=>{active2()&&(rows&&(recent=rows),state.rows=mergedPokerRows(recent,all()),view.updateList())};render(),!(!account||!Number.isSafeInteger(uuid)||uuid<=0||!manager)&&requestRecent(ctx,state,uuid,proxy,active2,render).catch(()=>{active2()&&request.dispose()})}let prototype;function install(){if(prototype)return!0;let candidate=game.getClass("VideoZhanjiView")?.prototype;if(!candidate||!["initTabGroup","tabCliCked","updateList","clearData"].every(key=>typeof candidate[key]=="function"))return!1;prototype=candidate,scope.patch(prototype,"initTabGroup",original=>function(...args){let result=Reflect.apply(original,this,args);return bind(this),result}),scope.patch(prototype,"tabCliCked",original=>function(tab,...args){let state=views.get(this);return state?.button&&tab===POKER_HISTORY_TAB?select(this,state):(state&&cancelQuery(state),Reflect.apply(original,this,[tab,...args]))}),scope.patch(prototype,"updateList",original=>function(...args){let state=bind(this);if(!state)return Reflect.apply(original,this,args);let manager=state.manager,render=new ResourceScope;manager&&this.tab===POKER_HISTORY_TAB&&render.patch(manager,"GetModeRecordList",stock=>function(tab,...args2){return tab===POKER_HISTORY_TAB?state.rows:Reflect.apply(stock,this,[tab,...args2])});let result;try{result=Reflect.apply(original,this,args)}finally{render.dispose()}return syncRows(this,state),result}),typeof prototype.CheckUpdateList=="function"&&scope.patch(prototype,"CheckUpdateList",original=>function(tab,id,...args){return this.tab===POKER_HISTORY_TAB&&tab===0&&id===ALL_RECORDS_ID&&views.get(this)?.refresh?.(),Reflect.apply(original,this,[tab,id,...args])}),scope.patch(prototype,"clearData",original=>function(...args){let state=views.get(this);return state&&(cancelQuery(state),state.bindings?.dispose()),Reflect.apply(original,this,args)}),typeof prototype.Reset=="function"&&scope.patch(prototype,"Reset",original=>function(...args){let result=Reflect.apply(original,this,args),state=views.get(this);return state?.button&&this.tab===POKER_HISTORY_TAB&&select(this,state),result}),typeof prototype.destroy=="function"&&scope.patch(prototype,"destroy",original=>function(...args){let state=views.get(this);return state&&(cancelQuery(state),state.bindings?.dispose(),views.delete(this)),Reflect.apply(original,this,args)});let open=visibleHistory(ctx)?.viewStack?.getChildAt?.(HISTORY_PAGE);if(open&&prototype.isPrototypeOf(open)){let state=bind(open);state&&syncRows(open,state)}return!0}waitFor(scope,install,12e4),scope.add(()=>{for(let[view,state]of views)cancelQuery(state),state.bindings?.dispose(),view.destroyed||removeTab(view,state.button);views.clear()})}function nativeBytes(buffer){return ArrayBuffer.isView(buffer)?new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength):Object.prototype.toString.call(buffer)==="[object ArrayBuffer]"?new Uint8Array(buffer):null}function connectNativeReplay(ctx,enqueue){let{window:win,document:doc,scope}=ctx,input,restoreAccept,restoreCallback,wrapper,refresh=()=>{let nextInput=doc.getElementById("inputFile");if(input!==nextInput&&(restoreAccept?.(),restoreAccept=void 0,input=nextInput),input?.type==="file"&&!input.accept.toLowerCase().split(",").some(part=>part.trim()===".sip")){restoreAccept?.();let target=input,previous=target.getAttribute("accept"),updated=previous?`${previous},.sip`:".sgs,.sip";target.setAttribute("accept",updated),restoreAccept=scope.add(()=>{target.getAttribute("accept")===updated&&(previous===null?target.removeAttribute("accept"):target.setAttribute("accept",previous))})}let callback=win.PlayLocalRecord;callback!==wrapper&&(restoreCallback?.(),restoreCallback=void 0,wrapper=void 0,typeof callback=="function"&&(restoreCallback=scope.patch(win,"PlayLocalRecord",original=>function(...args){let name=args[1],bytes=typeof name=="string"&&/\.(sip|sgs)$/i.test(name)?nativeBytes(args[0]):null;if(!bytes||!isReplayCandidate(bytes))return Reflect.apply(original,this,args);enqueue(()=>bytes,name,()=>Reflect.apply(original,this,args))}),wrapper=win.PlayLocalRecord))};refresh(),scope.add(ctx.game.onSceneChange?.(refresh)),scope.listen(doc,"click",event=>{event.target?.id==="inputFile"&&refresh()},!0)}function attachReadOnlyPokerInteractions(Laya,scope,scene){if(scope.closed||!scene.replayBar)return()=>{};let click=Laya.Event.CLICK,hidden=new WeakSet,methods=new WeakMap,detached=new WeakSet;function hide(node){if(!(!node||node.destroyed)){if(!hidden.has(node)){hidden.add(node);let visible2=node.visible,mouseEnabled=node.mouseEnabled;scope.add(()=>{node.destroyed||(node.visible===!1&&(node.visible=visible2),node.mouseEnabled===!1&&(node.mouseEnabled=mouseEnabled))})}node.visible=!1,node.mouseEnabled=!1}}function block(owner,method,node,event=click){if(!owner||owner.destroyed)return;let blocked=methods.get(owner);if(blocked||methods.set(owner,blocked=new Map),!blocked.has(method)){let original2=owner[method];if(typeof original2!="function")return;blocked.set(method,original2),scope.patch(owner,method,()=>()=>{})}let original=blocked.get(method);if(!node||node.destroyed||detached.has(node)||typeof node.on!="function"||typeof node.off!="function")return;let handlers=(node.eventDispatcher||node)._events?.[event],entry=(Array.isArray(handlers)?handlers:[handlers]).find(handler=>handler?.caller===owner&&handler.method===original);if(!entry)return;let args=entry.args;detached.add(node),node.off(event,owner,original),scope.add(()=>{!node.destroyed&&!owner.destroyed&&node.on(event,owner,original,args)})}function refresh(){if(scope.closed||scene.destroyed)return;let chat=scene.chatViewUI;chat&&(hide(chat.bottomButtonBar),hide(chat.faceListUI),hide(chat.bigFaceUI),hide(chat.fastViewUI),block(chat,"sendHandler",chat.sendBtn),block(chat,"buyRescriptItem",chat.rescriptBtn),block(chat,"showBigFaceUI",chat.superFaceBtn),block(chat,"selectBigFaceItem",chat.bigFaceUI,"CHAT_BIGFACE"),block(chat,"sendQuickChat",chat.fastViewUI,"CHAT_QUICK_CHAT"));let toolbar=scene.gameToolbar;if(toolbar){let trustee=toolbar.trusteeshipBtn||toolbar.btn_trusteeship;hide(trustee),hide(toolbar.interactPropBtn),block(toolbar,"onTrusteeshipClick",trustee),block(toolbar,"onInteractPropClick",toolbar.interactPropBtn)}let self=scene.SelfSeatUi;hide(self?.chatBtn),hide(self?.propBtnIn),block(self,"showChatHandler",self?.chatBtn),block(self,"onInteractPropClick",self?.propBtnIn);let cancel=self?.cancelTrusteeShip;hide(cancel?.cancelBtn),cancelKey423(cancel)&&block(cancel,cancelKey423(cancel),cancel?.cancelBtn),block(cancel,"CancelTruset"),block(self,"onTrusteeshipClick")}return refresh(),refresh}var NATIVE_CARD_LAYER="sgs-toolbox-poker-native-cards";function attachNativeCards({window:win,ui},scope,scene,names,soundSettings){let Laya=win.Laya,hand=scene.SelfSeatUi.cardContainer,stack=scene.stackCardContainer,seatContainer=scene.seatContainer,seats=[...seatContainer.seatUIs].sort((a,b)=>a.Seat.Index-b.Seat.Index),size=hand.cardUiSize,handLayer=new Laya.Sprite,tableLayer=new Laya.Sprite,playedLayer=new Laya.Sprite;handLayer.name=NATIVE_CARD_LAYER,tableLayer.name=`${NATIVE_CARD_LAYER}-table`,playedLayer.name=`${NATIVE_CARD_LAYER}-played`,hand.addChild(handLayer),stack.addChild(tableLayer),stack.addChild(playedLayer),scope.add(()=>{for(let layer of[handLayer,tableLayer,playedLayer])layer.destroyed||layer.destroy(!0)});let plays=attachPlayAreas(Laya,scope,scene,seats,handLayer,stack,playedLayer,size,names),info=attachPokerTableInfo(Laya,scope,scene,seats,size,`${NATIVE_CARD_LAYER}-bottom`),transfers=attachTransfers(Laya,scope,scene,seats,handLayer,info.bottomLayer,size),opening=attachOpening(win,scope,scene),tips=attachSkillTips(Laya,scope,scene,names),pileWindow=attachNativeSkillPile(win,scope,scene,seats,size,names),cardChoice=attachNativeCardChoice(win,scope,scene,names),playButtons=attachReplayPlayButtons(Laya,scope,scene),bidTips=attachReplayBidTips(scope,seats),refreshInteractions=attachReadOnlyPokerInteractions(Laya,scope,scene),skills=attachNativeSkills(win,scope,scene,seats,names,soundSettings,pileWindow),playAudio=attachNativePlayAudio(win,scope,seats,soundSettings),stopVoice=()=>{skills.stopVoice(),playAudio.stop()},arrangeSeats=attachSeatPresentation(scope,seatContainer,seats),drawHistory=attachHistory(Laya,scope,scene.rightView?.traceArea,seats,names),bar=scene.replayBar,barLift=Math.min(8,bar.y);bar.y-=barLift;let barBottomGap=scene.height-bar.y,barLayout={x:bar.x,y:bar.y,width:scene.width,height:scene.height};scope.add(()=>{!bar.destroyed&&bar.x===barLayout.x&&bar.y===barLayout.y&&(bar.y+=barLift)});function placeDefaultBar(){barLayout.width===scene.width&&barLayout.height===scene.height||(bar.x===barLayout.x&&bar.y===barLayout.y&&(barLayout.x=Math.floor((scene.width-bar.width)/2),barLayout.y=Math.max(0,scene.height-barBottomGap),bar.pos(barLayout.x,barLayout.y)),barLayout.width=scene.width,barLayout.height=scene.height)}for(let key of["spareBtn","spareBtnBG","coinInfo","multiInfo","gameRoundInfo"]){let control=scene[key];control?.visible&&(control.visible=!1,scope.add(()=>{!control.destroyed&&!control.visible&&(control.visible=!0)}))}for(let seat of seats){let visible2=seat.isHpBarVisible;seat.SetHpVisible?.(!1),scope.add(()=>{seat.destroyed||seat.SetHpVisible?.(visible2)})}let title=scene.topMenu?.areaServerLabel;if(title){let previous=title.text;title.text="\u4E09\u56FD\u6597\u5730\u4E3B\u5F55\u50CF",scope.add(()=>{title.text==="\u4E09\u56FD\u6597\u5730\u4E3B\u5F55\u50CF"&&(title.text=previous)})}function lines(layer,text,width,y){if(!text)return;let lineWidth=Math.min(width,Math.max(90,Array.from(text).length*14+22)),x=(width-lineWidth)/2;layer.graphics.drawRect(x,y,lineWidth,22,"#24211ed9"),label(Laya,layer,text,x+6,y,lineWidth-12,22,{size:13,color:"#f3e5c8",align:"center"})}function mountHand(own,palette){handLayer.destroyChildren();let cards=[...own.hand].sort((a,b)=>b.rank-a.rank||a.suit-b.suit||a.id-b.id),count2=Math.min(own.count??cards.length,64),marked=handSkillMarks(own.skillStates,names.skill),{x,width}=hand.handCardRect,gap=count2>1?hand.computeHandCard(count2,0,width).gap:0;for(let i=0;i<count2;i++){let card=pokerCardSprite(Laya,cards[i],size,palette);markHandCard(Laya,card,size,marked.get(card.pokerCardId)),card.pos(Math.trunc(x+i*(size.width+gap)),hand.NORMAL_Y),card.visible=!transfers.pending(card.pokerCardId),handLayer.addChild(card)}}function openingPanel(state){if(state.phase!==101||!state.selection)return null;let{candidates,chosen,seconds}=state.selection,general=seats[0].Seat.General?.CardName||names.general(chosen);return{candidates,chosen,seconds,text:chosen?`\u5DF2\u9009\u6B66\u5C06 ${general}`:""}}function draw(state,slotOrder,log,{animate=!1,refresh=!1,actions=[],opening:kind,speed=1}={}){let palette=ui.nativeTheme.palette;placeDefaultBar(),refreshInteractions(),refresh&&(transfers.clear(),tips.clear(),stopVoice());let previousHand=actions.some(action=>action.type==="gain"||action.type==="stash"||action.type==="discard")?transfers.handLocations():null,previousPlays=actions.some(action=>action.type==="clear-play"||action.origin==="played")?plays.locations():null,seatNumbers=seatDisplayNumbers(state.seats,slotOrder[0]);for(let i=0;i<seats.length;i++){let seatUi=seats[i],target=seatUi.Seat,source=state.seats.find(seat=>seat.id===slotOrder[i]);target.PlayerInfo.Nickname!==names.seat(source.id)&&(target.PlayerInfo.Nickname=names.seat(source.id),seatUi.otherTopManager?.UpdatePlayerName?.(target.PlayerInfo)),target.Figure!==source.role&&target.SetFigure(source.role),target.GeneralId!==(source.general||0)&&(target.DrawGeneralCard(source.general||0,!1,!1),seatUi.General_CardChanged(null)),updateSeatDisplay(seatUi,source,seatNumbers.indexOf(source.id)+1),target.HandCardCount=source.count??0,seatUi.countryUI?.CardNum?.(source.count??0)}arrangeSeats(state,slotOrder),pileWindow.draw(state,slotOrder,palette),cardChoice.draw(state,palette),skills.draw(state,slotOrder);for(let seatUi of seats)seatUi.countryUI?.cardNumTxtMax&&(seatUi.countryUI.cardNumTxtMax.visible=!1);let ownControls=playButtons.draw(state,slotOrder[0],kind);bidTips(state,slotOrder,kind),plays.draw(state,slotOrder,playButtons.floor(),palette,{animate,refresh,actions,speed,ownControls}),tableLayer.graphics.clear(),tableLayer.destroyChildren(),mountHand(state.seats.find(seat=>seat.id===slotOrder[0]),palette),info.draw(state,palette),opening.show(openingPanel(state)),drawHistory(log,state,slotOrder,seatNumbers);for(let action of actions)(action.type==="gain"||action.type==="stash")&&transfers.show(action,slotOrder,{previousHand,previousPlays,area:plays.discardArea(),palette,speed}),(action.type==="discard"||action.type==="clear-play")&&transfers.showDiscard(action,slotOrder,{previousHand,previousPlays,area:plays.discardArea(),palette,speed}),action.type==="skill"&&(tips.show(action,state,slotOrder,seats),skills.playVoice(action,slotOrder)),(action.type==="play"||action.type==="pass"||action.type==="bid")&&playAudio.play(action,slotOrder);if(state.ended){let width=Math.max(160,stack.width),top=(stack.height-size.height)/2;lines(tableLayer,roundStatus(state),width,top-26),state.seats.forEach((seat,index)=>{lines(tableLayer,`${seatRole(seat)} ${names.seat(seat.id)} \xB7 ${seatStatus(seat)}`,width,top+size.height+4+index*24)})}}return{draw,openingReady:opening.ready,stopVoice,closePreview:()=>cardChoice.close()||pileWindow.close(),size:()=>[scene.width,scene.height,hand.width,hand.handCardRect.width,stack.x,stack.y,stack.width,stack.height,scene.rightView?.x,scene.rightView?.visible,seatContainer.width,seatContainer.height,...seats.slice(1).flatMap(seat=>[seat.x,seat.y])].join("/")}}function nativeReplayPort({window:win,game}){if(!win.Laya?.ClassUtils?.getClass?.(NATIVE_SCENE))return null;let origin=game.getScene();if(!origin?.SceneName||origin.initialized===!1||game.isReplay(origin))return null;let dispatcher=game.getDispatcher(),listeners=Object.values(dispatcher?._events||{}).flat().map(listener=>listener?.caller).filter(Boolean),router=listeners.find(caller=>"CurrentScene"in caller&&typeof caller.SwitchScene=="function"),managers=new Set(listeners.flatMap(caller=>caller.constructor?.managerList||[])),replay=[...managers].find(manager=>typeof manager.ReadyReplay=="function"&&typeof manager.ReplayRecord=="function"&&typeof manager.StopReplay=="function"&&typeof manager.ClearReplay=="function");if(!router||!replay||replay.IsReplaying||replay.Recording)return null;let soundSettings=[...managers].find(manager=>typeof manager.SoundSets?.GeneralVol=="number")?.SoundSets;return{router,replay,origin,soundSettings}}function conceal(scope,element){if(!element)return;let value=element.style.getPropertyValue("visibility"),priority=element.style.getPropertyPriority("visibility");element.style.setProperty("visibility","hidden","important"),scope.add(()=>{element.style.getPropertyValue("visibility")==="hidden"&&element.style.getPropertyPriority("visibility")==="important"&&element.style.setProperty("visibility",value,priority)})}function scopedProperty(scope,target,key,get,set){let previous=Object.getOwnPropertyDescriptor(target,key);Object.defineProperty(target,key,{configurable:!0,get,set}),scope.add(()=>{Object.getOwnPropertyDescriptor(target,key)?.get===get&&(previous?Object.defineProperty(target,key,previous):delete target[key])})}function replaceClick2(scope,dispatcher,event,receiver,original,handler){dispatcher.off(event,receiver,original),dispatcher.on(event,receiver,handler),scope.add(()=>{dispatcher.destroyed||(dispatcher.off(event,receiver,handler),dispatcher.on(event,receiver,original))})}function openNativeReplay(ctx,record,{beforePlay,onClose,onFailure,sameSession:sameSession2,perspective}){let port=nativeReplayPort(ctx);if(!port)throw new Error("\u7ECF\u5178\u7248\u539F\u751F\u5F55\u50CF\u724C\u684C\u6682\u672A\u5C31\u7EEA\uFF0C\u8BF7\u8FD4\u56DE\u5927\u5385\u540E\u91CD\u8BD5\u3002");if(beforePlay?.()===!1)return!1;let{replay,router,origin,soundSettings}=port,originName=origin.SceneName,originData=origin.SceneData,{window:win,document:doc,game}=ctx,scope=new ResourceScope,originalOptimization=replay.SpeedOptimized,names=pokerDisplayNames(game,record.seats),seatIds=record.seats.map(seat=>seat.id),slotsFor=seat=>{let offset=Math.max(0,seatIds.indexOf(seat));return[...seatIds.slice(offset),...seatIds.slice(0,offset)]},slots=slotsFor(perspective),timelines=new Map,time=0,openingTime=0,showOpening=!0,speed=1,playing=!0,started=!1,lastTick=win.performance.now(),lastDraw=null,lastSize=null,mountedScene,view;function ownsScene(){if(!sameSession2())return!1;let scene=router.CurrentScene;if(scene&&scene!==origin&&scene!==mountedScene&&(mountedScene||scene.SceneName!==NATIVE_SCENE))return!1;let next=router.nextScene;return!next||next===scene||next.SceneName===NATIVE_SCENE}let close=ctx.scope.add(()=>{let returned=!1,expectedScene;scope.dispose();try{if(started){let canReturn=ownsScene();if(replay.ClearReplay(),replay.SpeedOptimized=originalOptimization,replay.ClearSceneDataBeforePlay?.(),canReturn){let switching=router.nextScene?.SceneName===NATIVE_SCENE;(router.CurrentScene!==origin||switching||origin.destroyed)&&router.SwitchScene(originName,originData,!!(origin.destroyed||switching)),returned=!0,expectedScene=[router.nextScene,router.CurrentScene].find(scene=>scene?.SceneName===originName)}}}catch(error){onFailure(error)}finally{onClose({returned,expectedScene})}});function setPlaying(value){playing=value&&record.duration>0,playing||view?.stopVoice(),lastTick=win.performance.now();let bar=mountedScene?.replayBar;bar&&bar.playState!==playing&&(bar.playState=playing,bar.updateBtnSkin(bar.playBtn,bar.playRes)),mountedScene?.topMenu?.udpateGameTime?.()}function timeline(){let perspective2=slots[0];return timelines.has(perspective2)||timelines.set(perspective2,buildTimeline(record,perspective2)),timelines.get(perspective2)}function draw(force=!1,advancing=!1){if(!view)return;let{points,initial,log,opening}=timeline(),index=pointIndex(points,time),step=showOpening?opening.find(item=>openingTime<item.end):null,state=step?.state||points[index]?.state||initial,size=view.size(),refresh=force||lastSize!==size;if(refresh||lastDraw!==state){let animate=advancing&&!refresh,actions=animate?log.slice(lastDraw?.logLength??0,state.logLength):[];view.draw(state,slots,log,{animate,refresh,actions,opening:step?.kind,speed}),lastDraw=state,lastSize=view.size()}mountedScene.replayBar.progressUpdate(time)}function seek(value,restartOpening=!1){time=Math.min(record.duration,Math.max(0,value)),lastTick=win.performance.now(),showOpening=restartOpening,openingTime=0,time===record.duration&&setPlaying(!1),draw(!0),mountedScene?.topMenu?.udpateGameTime?.()}function projectNativeControls(){scopedProperty(scope,replay,"PlayingTimer",()=>time),scopedProperty(scope,replay,"TotalTime",()=>record.duration/1e3),scopedProperty(scope,replay,"CanJumpRecord",()=>!0),scopedProperty(scope,replay,"PlayReplayingState",()=>playing?1:time>=record.duration?0:2),scopedProperty(scope,replay,"Speed",()=>speed,value=>{[.5,1,2,4,8].includes(value)&&(speed=value)}),scope.patch(replay,"Pause",()=>()=>setPlaying(!1)),scope.patch(replay,"Continue",()=>()=>{time===record.duration&&seek(0,!0),setPlaying(!0)})}function attachControls(scene){let click=win.Laya.Event.CLICK,bar=scene.replayBar;replaceClick2(scope,bar.probar,"slider_mousedown",bar,bar.onProgressChange,()=>seek(record.duration*bar.probar.Value/100)),replaceClick2(scope,bar.replayBtn,click,bar,bar.onClickReplayBtn,()=>{bar.onClickSpeedItem(1),seek(0,!0),setPlaying(!0)});for(let seat of scene.seatContainer.seatUIs){let menu=seat.otherTopManager,original=menu?.onChangeReplayOnClick;if(typeof original!="function")continue;let choose=()=>{let player=slots[seat.Seat.Index];player!==void 0&&(slots=slotsFor(player),draw(!0))},existing=menu.changeReplayBtn;scope.patch(menu,"onChangeReplayOnClick",()=>choose);let wrapper=menu.onChangeReplayOnClick;existing?replaceClick2(scope,existing,click,menu,original,wrapper):scope.add(()=>{let button=menu.changeReplayBtn;!button||button.destroyed||(button.off(click,menu,wrapper),button.on(click,menu,original))})}bar.uniformState=!1,replay.SpeedOptimized=!1,bar.updateBtnSkin(bar.uniformBtn,bar.uniformRes)}function fail(error){scope.closed||(close(),onFailure(error))}try{let bytes=nativeTableRecording(record);if(markPokerReplay(scope,doc),names.loadSkills(scope.signal)?.then(()=>{scope.closed||draw(!0)}).catch(fail),projectNativeControls(),replay.SaveCurSceneDataBeforePlay?.(),started=!0,!replay.ReadyReplay(bytes,!0,"",!1))throw new Error("\u7ECF\u5178\u7248\u539F\u751F\u64AD\u653E\u5668\u672A\u80FD\u6253\u5F00\u724C\u684C");replay.StopReplay(),conceal(scope,doc.querySelector('[data-sgs-toolbox="core"]'));let inputPanel=doc.getElementById("inputDiv");inputPanel?.contains(doc.getElementById("inputFile"))&&conceal(scope,inputPanel),scope.listen(win,"keydown",event=>{event.key!=="Escape"||event.defaultPrevented||(event.preventDefault(),event.stopImmediatePropagation(),view?.closePreview()||close())},!0);let openedAt=win.performance.now();return scope.interval(()=>{try{let now=win.performance.now(),scene=router.CurrentScene;if(!ownsScene()){close();return}if(!view){let bar=scene?.replayBar;if(scene?.SceneName!==NATIVE_SCENE||!scene.initialized||!bar?.probar){now-openedAt>2e4&&fail(new Error("\u7ECF\u5178\u7248\u539F\u751F\u724C\u684C\u52A0\u8F7D\u8D85\u65F6"));return}if(!scene.SelfSeatUi?.cardContainer||!scene.stackCardContainer||scene.seatContainer?.seatUIs?.length!==3){fail(new Error("\u5F53\u524D\u7ECF\u5178\u7248\u7684\u539F\u751F\u724C\u684C\u5E03\u5C40\u65E0\u6CD5\u8BC6\u522B"));return}mountedScene=scene,view=attachNativeCards(ctx,scope,scene,names,soundSettings),scope.patch(scene,"confirmQuitReplay",()=>close),attachControls(scene),lastTick=now,draw(!0)}if(mountedScene.destroyed||scene&&scene!==mountedScene){close();return}let openingReady=view.openingReady(),previousTime=time,previousOpening=openingTime;if(playing){let delta=(now-lastTick)*speed,openingEnd=showOpening?timeline().opening.at(-1)?.end??0:0;if(openingTime<openingEnd){openingReady||(delta=0);let elapsed=Math.min(delta,openingEnd-openingTime);openingTime+=elapsed,delta-=elapsed}if(openingTime>=openingEnd&&replay.SpeedOptimized){let{points}=timeline(),next=points[pointIndex(points,time)+1]?.time??record.duration;time=Math.max(time,next-1e3)}time=Math.min(record.duration,time+delta),time>=record.duration?setPlaying(!1):Math.floor(time/1e3)!==Math.floor(previousTime/1e3)&&mountedScene.topMenu?.udpateGameTime?.()}lastTick=now,draw(!1,time>previousTime||openingTime>previousOpening)}catch(error){fail(error)}},50),scope.add(ctx.ui.nativeTheme.watch(()=>draw(!0))),!0}catch(error){throw close(),error}}function defaultReplayPerspective(record,accountId){let fallback=record.seats[0]?.id;if(!accountId||!record.seatClientIds)return fallback;let ownSeats=record.seats.filter(seat=>record.seatClientIds.get(seat.id)===String(accountId));return ownSeats.length===1?ownSeats[0].id:fallback}function createPokerReplay(ctx,{captureOrigin,restoreOrigin}={}){let{game,scope}=ctx,playback,importId=0,account=()=>ctx.native?.account?.()?.id;async function enqueue(readBytes,{fallback,beforePlay,onReturn}={}){if(scope.closed)return!1;let id=++importId,scene=game.getScene(),owner=account(),proxy=game.getServerProxy?.(),sameSession2=()=>account()===owner&&game.getServerProxy?.()===proxy,current=()=>!scope.signal.aborted&&id===importId;try{let bytes=await readBytes();if(!current())return!1;let record=await readReplay(bytes,scope.signal,{passthrough:!!fallback});if(!current())return!1;if(!sameSession2()||game.getScene()!==scene)throw new Error("\u6E38\u620F\u754C\u9762\u5DF2\u5207\u6362\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u5F55\u50CF");if(!record)return fallback?.();if(playback||game.isInGame()||scene?.isMatching||scene?.adManager?.IsMatching||game.getClass?.("GameContext")?.IsAgainGame)throw new Error("\u8BF7\u9000\u51FA\u5F53\u524D\u724C\u5C40\u6216\u5339\u914D\u540E\u518D\u6253\u5F00\u5F55\u50CF");let origin=captureOrigin?.(),session={},onClose=({returned,expectedScene}={})=>{playback===session&&(playback=void 0,!(scope.closed||!sameSession2())&&returned&&(origin&&restoreOrigin?.(origin,expectedScene),onReturn?.(expectedScene)))},onFailure=error=>{!current()||!sameSession2()||ctx.notify(error.message||String(error))};playback=session;let opened=!1;try{let perspective=defaultReplayPerspective(record,owner);return opened=!!openNativeReplay(ctx,record,{beforePlay,onClose,onFailure,sameSession:sameSession2,perspective}),opened}finally{!opened&&playback===session&&(playback=void 0)}}catch(error){return current()&&ctx.notify(error.message||String(error)),!1}}return connectNativeReplay(ctx,(readBytes,_name,fallback)=>enqueue(readBytes,{fallback})),{playBytes:enqueue}}var icon=(...paths)=>Object.freeze({paths:Object.freeze(paths)});var POKER_LOBBY_ICON=icon("M12 3C9.3 6.8 4 10.1 4 14.1a4.2 4.2 0 0 0 7.1 3c.4-.3.7-.8.9-1.2.2.4.5.9.9 1.2a4.2 4.2 0 0 0 7.1-3C20 10.1 14.7 6.8 12 3Z","M12 16.5V21M8.5 21h7");var manifest={id:"poker-lobby",name:"\u4E09\u56FD\u6597\u5730\u4E3B",version:"0.3.500",apiVersion:1,contractVersion:1,minCoreVersion:"0.6.272",description:"\u6597\u5730\u4E3B\u5927\u5385\u3001\u5B9E\u6218\u724C\u684C\u4E0E\u5386\u53F2\u5F55\u50CF",releaseNotes:"\u8C03\u6574\u5B9E\u6218\u4E2D\u5EA7\u4F4D\u65C1\u7684\u660E\u724C\u663E\u793A\uFF0C\u907F\u514D\u76D6\u4F4F\u81EA\u5DF1\u7684\u624B\u724C\u533A\u3002",icon:POKER_LOBBY_ICON,priority:65535,categories:["tools"]};function activate(ctx){let lobby=createNativeLobby(ctx);try{ctx.window.__XC_POKER_LOBBY__=lobby}catch(e){};let automation=createPokerAutoTrustee(ctx,lobby);installPokerLiveTable(ctx,lobby,automation);let replay=createPokerReplay(ctx,lobby),getActivityMode=installPokerActivityEntry(ctx,lobby.open);installPokerHistory(ctx,replay.playBytes),registerPokerToolsPanel(ctx,lobby,automation,getActivityMode)}var index_default={manifest,activate};return __toCommonJS(index_exports);})();

return {...SGSPlugin.default, manifest:{"id":"poker-lobby","name":"三国斗地主","version":"0.3.500","apiVersion":1,"contractVersion":1,"minCoreVersion":"0.6.272","description":"斗地主大厅、实战牌桌与历史录像","releaseNotes":"调整实战中座位旁的明牌显示，避免盖住自己的手牌区。","icon":{"paths":["M12 3C9.3 6.8 4 10.1 4 14.1a4.2 4.2 0 0 0 7.1 3c.4-.3.7-.8.9-1.2.2.4.5.9.9 1.2a4.2 4.2 0 0 0 7.1-3C20 10.1 14.7 6.8 12 3Z","M12 16.5V21M8.5 21h7"]},"priority":65535,"categories":["tools"]}};

})();
window.__XC_POKER_PLUGIN__=__pkg;
window.__XC_POKER_BUILD__='2d7dd9e4';
})();

/*! 仅限非商业免费使用。选将排序来自玄算 4.5，非官方整合版。云端接入原版 A，另加本地换将保护和自研补位。https://github.com/Usernametoolongmaximumis39/sgs-ol-xuansuan

LICENSE.md
# 玄算 4.5 非商业使用许可

**仅限非商业使用。允许个人自用、研究、修改和依本许可免费分享，禁止直接或间接牟利。**

## 一、适用范围

本许可中的“玄算”指本地推理包及其配套模型更新包内由许可人有权授权的模型源码、模型权重、参数、配置、推理入口、启动与管理脚本、示例与说明文档，包括 `inference.mjs` 及 `bundle/` 下的自有内容。许可人指这些内容的权利人。

以下组件沿用各自的 MIT 许可，不受本许可的非商业限制。

| 包内组件 | 许可原文 |
| --- | --- |
| 工具箱命令行 `poker.mjs`、牌型代码 `bundle/rev/model-moves.js`、技能代码 `bundle/rev/model-skills.js` | `notices/toolbox-LICENSE.txt` |
| `vendor/ws/` | `vendor/ws/LICENSE` |

自行安装或由启动器下载的 Node.js 运行时沿用其随附的许可。组件的独立许可不授予玄算其余内容的使用权。本许可不改变任何人已合法取得的其他许可，也不授予游戏、商标、素材等第三方权利。

## 二、允许的非商业使用

在遵守本许可的前提下，许可人授予你全球范围、相关权利保护期内、免费、非专有的许可。你可以为非商业目的下载、复制、安装、运行、研究和修改玄算，包括本地推理、评测、微调和格式转换。你也可以依第四条免费分发原版或修改版，包括通过网络提供下载。

个人在自己的账号上正常游玩，使用出牌建议、单局接管或自动连打并取得游戏内奖励，仅供本人在游戏内使用，属于允许的用途。请自行遵守游戏规则。

## 三、禁止直接或间接牟利

**不得为了自己或他人取得金钱、可交易财物、商业利益或其他经济回报而使用、修改、提供或分发玄算。** 即使模型免费提供、没有交付模型文件、改用了其他名称或最终未盈利，也不得以此目的从事下列活动。

1. 出售、出租源码、权重、整合包、安装包、激活码或访问权限，或收取下载、安装、部署、维护等费用。
2. 经营收费推理接口、云托管、代打、代练、代刷、挂机服务，或以计时、计次、分成等方式结算报酬。
3. 利用玄算获取游戏豆、道具、账号或其他权益用于出售、兑换现实收益或有偿转让。
4. 将玄算作为付费软件、会员、付费群或其他商品及服务的功能、赠品或引流手段，或通过与其使用、分发直接相关的广告、返佣、赞助等获利。
5. 利用玄算或其推理结果训练、微调、蒸馏或评测用于商业目的的模型，或将玄算集成到商业产品、服务或经营流程中。

本条同样适用于含有玄算受许可内容的修改版、量化版、格式转换版、封装程序和整合包。不得借助他人代收费用、拆分收费项目或仅提供远程访问来规避限制。

## 四、免费分享的条件

分享时须保留本许可全文、原有署名、版权声明和随附的第三方许可，向接收者显著说明非商业限制。修改后分享的版本须标明修改内容，不得冒充官方版本。对其中的玄算内容及其修改部分须继续适用本许可，不得擅自放宽限制。接收者依据本许可直接从许可人取得相应授权。

## 五、违反许可与保留权利

违反本许可时，你依据本许可取得的授权终止。你应立即停止违反许可的使用、分发及相关服务，撤下由你控制的违规副本和访问入口，并依法承担相应责任。已遵守本许可的其他接收者不因你的违约丧失其授权。

未明确授予的权利由权利人保留。法律规定无需取得许可即可实施的行为不受本许可限制。本许可不主张对独立开发且未使用玄算受许可内容的实现享有权利。

notices/toolbox-LICENSE.txt
MIT License

Copyright (c) 2026 Usernametoolongmaximumis39

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

vendor/ws/LICENSE
Copyright (c) 2011 Einar Otto Stangvik <einaros@gmail.com>
Copyright (c) 2013 Arnout Kazemier and contributors
Copyright (c) 2016 Luigi Pinca and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
