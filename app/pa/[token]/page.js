'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { padelCalc, padelCombine } from '../../../lib/padel';

const m = (n) => 'PKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');

export default function SharedAll() {
  const { token } = useParams();
  const [d, setD] = useState(undefined); const [open, setOpen] = useState(null); const [sel, setSel] = useState(null); const [at, setAt] = useState(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('padel_all_shared', { p_token: token });
    setD(error ? null : data || null); setAt(new Date());
  }, [token]);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  if (d === undefined) return <div className="app"><p className="empty">Loading…</p></div>;
  if (!d) return <div className="app"><h1>🎾 Padel Split</h1><p className="empty">This link is not active. Ask the owner for a new link.</p></div>;

  const per = d.map((x) => ({ k: x.package, pl: x.players, C: padelCalc(x.package, x.players, x.sessions, x.session_players, x.payments, x.extras, x.package_payments) }));
  const on = (id) => !sel || sel.includes(id);
  const { names, net, by, ppl, moves, owed, nOwe } = padelCombine(per.filter((x) => on(x.k.id)));
  const nc = sel ? sel.length : d.length;

  return (
    <div className="app" style={{ paddingTop: 40, paddingBottom: 60 }}>
      <div className="row"><h1>🎾 All packages</h1><span className="pill">View only</span></div>
      <div style={{ margin: '8px 0 12px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button className={'btn sm' + (!sel ? '' : ' ghost')} style={{ width: 'auto', margin: 0 }} onClick={() => setSel(null)}>All ({d.length})</button>
        {d.map((x) => <button key={x.package.id} className={'btn sm' + (sel && sel.includes(x.package.id) ? '' : ' ghost')} style={{ width: 'auto', margin: 0 }} onClick={() => setSel(sel ? (sel.includes(x.package.id) ? (sel.length === 1 ? null : sel.filter((y) => y !== x.package.id)) : [...sel, x.package.id]) : [x.package.id])}>{x.package.name}</button>)}
      </div>
      <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Still to collect across {nc} package{nc === 1 ? '' : 's'}</div><div className="big">{m(owed)}</div><div style={{ fontSize: 13, marginTop: 4 }}>{nOwe} {nOwe === 1 ? 'person owes' : 'people owe'}</div></div>
      {ppl.length === 0 && <p className="empty">Everyone is cleared. 🎉</p>}
      {ppl.length > 0 && <div className="card"><b>Who owes whom</b>
        {ppl.map((n) => { const rows = by[n].filter((x) => Math.abs(x.v) > 0.5); return (<div key={n}>
          <button type="button" className="row" style={{ width: '100%', background: 'none', border: 0, color: 'inherit', padding: '10px 0', textAlign: 'left' }} onClick={() => setOpen(open === n ? null : n)}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="dot">{names[n][0]?.toUpperCase()}</span><span><b>{names[n]}</b><div className="mut">{rows.length} package{rows.length === 1 ? '' : 's'} {open === n ? '▴' : '▾'}</div></span></span>
            <b className={net[n] > 0.5 ? 'pos' : net[n] < -0.5 ? 'neg' : ''}>{net[n] > 0.5 ? 'gets ' + m(net[n]) : net[n] < -0.5 ? 'owes ' + m(-net[n]) : 'settled'}</b></button>
          {open === n && <div style={{ padding: '0 0 10px 46px' }}>{rows.map((x) => <div key={x.k.id} className="row mut" style={{ padding: '3px 0' }}><span>{x.k.name}</span><span className={x.v > 0 ? 'pos' : 'neg'}>{x.v > 0 ? '+' : '−'}{Math.round(Math.abs(x.v)).toLocaleString('en-US')}</span></div>)}</div>}
        </div>); })}
      </div>}
      {moves.length > 0 && <div className="card"><b>How to settle up</b><div className="mut" style={{ margin: '2px 0 6px' }}>fewest payments across all packages</div>
        {moves.map((mv) => <div key={mv.from + mv.to} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}><b>{names[mv.from]} → {names[mv.to]}</b><div className="mut">pays {m(mv.amt)}</div></div></div>)}</div>}
      <div className="row mut" style={{ marginTop: 14 }}><span>{at ? 'Updated ' + at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span><button className="btn sm ghost" style={{ width: 'auto', margin: 0 }} onClick={load}>Refresh</button></div>
    </div>
  );
}
