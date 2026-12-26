const r2 = (n) => Math.round(n * 100) / 100;
export { r2 };
// each player's fraction of a session's cost: equal, or by shares / percent / amount weights
export function padelFrac(type, ws) {
  const n = ws.length, t = ws.reduce((a, w) => a + (+w || 0), 0);
  if (!n) return [];
  if (type === 'equal' || !type || t <= 0) return ws.map(() => 1 / n);
  return ws.map((w) => (+w || 0) / t);
}
export function padelCalc(pk, pl, ss, sp, py, ex = [], pp = null) {
  const rate = +pk.total_amount / +pk.total_hours;
  // how much of the package price is actually paid to the venue (older data without records = paid in full)
  const paid = pp ? pp.reduce((t, x) => t + +x.amount, 0) : +pk.total_amount;
  const phi = +pk.total_amount > 0 ? Math.min(paid / +pk.total_amount, 1) : 1;
  const P = Object.fromEntries(pl.map((p) => [p.id, { hours: 0, games: 0, share: 0, extra: 0, credit: 0, spent: 0, out: 0, inn: 0, net: 0 }]));
  const payer = pl.find((p) => p.is_payer);
  let used = 0;
  const rows = ss.map((s) => {
    const srows = sp.filter((x) => x.session_id === s.id);
    const ids = srows.map((x) => x.player_id);
    const exs = ex.filter((x) => x.session_id === s.id);
    const fr = padelFrac(s.split_type, srows.map((x) => x.weight));
    const cost = +s.hours * rate, each = ids.length ? cost / ids.length : 0;
    const xt = exs.reduce((t, x) => t + +x.amount, 0), eachX = ids.length ? xt / ids.length : 0;
    const amt = {}; ids.forEach((id, i) => { amt[id] = { court: cost * fr[i], extra: xt * fr[i], hrs: s.split_type === 'hours' ? +srows[i].weight || 0 : +s.hours }; });
    used += +s.hours;
    if (paid > 0 && cost > 0) {
      // credit each person who paid the venue, in proportion to what they paid
      const parts = pp ? pp.reduce((m, x) => { const id = P[x.paid_by] ? x.paid_by : payer?.id; if (id) m[id] = (m[id] || 0) + +x.amount; return m; }, {}) : (payer ? { [payer.id]: paid } : {});
      const tot = Object.values(parts).reduce((t, v) => t + v, 0);
      if (tot > 0) Object.entries(parts).forEach(([id, v]) => { if (P[id]) P[id].credit += cost * phi * (v / tot); });
    }
    exs.forEach((x) => { if (P[x.paid_by]) P[x.paid_by].spent += +x.amount; });
    ids.forEach((id) => { if (P[id]) { P[id].hours += amt[id].hrs; P[id].games += 1; P[id].share += amt[id].court; P[id].extra += amt[id].extra; } });
    return { s, ids, cost, each, exs, xt, eachX, amt, type: s.split_type || 'equal' };
  });
  py.forEach((x) => { const to = x.to_player_id || payer?.id; if (P[x.player_id]) P[x.player_id].out += +x.amount; if (to && P[to]) P[to].inn += +x.amount; });
  pl.forEach((p) => { const q = P[p.id]; q.net = r2(q.credit + q.spent - q.share * phi - q.extra + q.out - q.inn); });
  const cr = pl.filter((p) => P[p.id].net > 0.5).map((p) => ({ id: p.id, a: P[p.id].net })).sort((x, y) => y.a - x.a);
  const db = pl.filter((p) => P[p.id].net < -0.5).map((p) => ({ id: p.id, a: -P[p.id].net })).sort((x, y) => y.a - x.a);
  const toCollect = r2(db.reduce((t, x) => t + x.a, 0));
  const moves = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) { const a = Math.min(db[i].a, cr[j].a); moves.push({ from: db[i].id, to: cr[j].id, amt: r2(a) }); db[i].a -= a; cr[j].a -= a; if (db[i].a < 0.5) i++; if (cr[j].a < 0.5) j++; }
  const left = Math.max(r2(+pk.total_hours - used), 0);
  return { rate, P, rows, used: r2(used), left, payer, toCollect, moves, done: left <= 0, paid: r2(paid), phi, unpaid: r2(Math.max(+pk.total_amount - paid, 0)) };
}


// Combine several packages: same player name = same person. per = [{ k, pl, C }]
export function padelCombine(per) {
  const key = (n) => (n || '').trim().toLowerCase();
  const names = {}, net = {}, by = {};
  per.forEach(({ k, pl, C }) => pl.forEach((q) => { const kk = key(q.name); names[kk] = names[kk] || q.name; const v = C.P[q.id]?.net || 0; net[kk] = (net[kk] || 0) + v; (by[kk] = by[kk] || []).push({ k, v, q }); }));
  const ppl = Object.keys(net).filter((n) => Math.abs(net[n]) > 0.5 || by[n].some((x) => Math.abs(x.v) > 0.5)).sort((a, b) => net[a] - net[b]);
  const cr = ppl.filter((n) => net[n] > 0.5).map((n) => ({ n, a: net[n] })).sort((x, y) => y.a - x.a);
  const db = ppl.filter((n) => net[n] < -0.5).map((n) => ({ n, a: -net[n] })).sort((x, y) => y.a - x.a);
  const owed = r2(db.reduce((t, x) => t + x.a, 0));
  const nOwe = db.length;
  const moves = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) { const a = Math.min(db[i].a, cr[j].a); moves.push({ from: db[i].n, to: cr[j].n, amt: r2(a) }); db[i].a -= a; cr[j].a -= a; if (db[i].a < 0.5) i++; if (cr[j].a < 0.5) j++; }
  return { key, names, net, by, ppl, moves, owed, nOwe };
}
