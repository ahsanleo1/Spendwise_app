'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { padelCalc } from '../../../lib/padel';

const m = (n) => 'PKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');

export default function SharedPadel() {
  const { token } = useParams();
  const [d, setD] = useState(undefined); const [tab, setTab] = useState('bal'); const [open, setOpen] = useState(null); const [at, setAt] = useState(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('padel_shared', { p_token: token });
    setD(error ? null : data || null); setAt(new Date());
  }, [token]);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  if (d === undefined) return <div className="app"><p className="empty">Loading…</p></div>;
  if (!d) return <div className="app"><h1>🎾 Padel Split</h1><p className="empty">This link is not active. Ask the owner for a new link.</p></div>;

  const pk = d.package;
  const C = padelCalc(pk, d.players, d.sessions, d.session_players, d.payments, d.extras, d.package_payments || null);
  const nameOf = (id) => d.players.find((x) => x.id === id)?.name || '?';
  const cleared = C.done && C.toCollect <= 0.5;

  return (
    <div className="app" style={{ paddingTop: 40, paddingBottom: 60 }}>
      <div className="row"><h1>🎾 {pk.name}</h1><span className="pill">View only</span></div>
      <div className="hero">
        <div style={{ opacity: .85, fontSize: 13 }}>Hours left in package</div>
        <div className="big">{C.left} <span style={{ fontSize: 18 }}>of {+pk.total_hours} hrs</span></div>
        <div className="bar" style={{ margin: '8px 0' }}><i style={{ width: Math.min(100, (C.used / +pk.total_hours) * 100) + '%' }} /></div>
        <div className="row" style={{ fontSize: 13, opacity: .92 }}><span>{m(pk.total_amount)} paid upfront by {C.payer?.name || '?'}</span><span>{m(C.rate)}/hr</span></div>
        {C.unpaid > 0.5 && <div style={{ fontSize: 13, marginTop: 6 }}>{C.paid <= 0 ? '○ Package not paid yet' : '◐ Partly paid: ' + m(C.paid) + ' of ' + m(pk.total_amount)} · {m(C.unpaid)} still to pay the venue</div>}
        <div style={{ fontSize: 13, marginTop: 6, fontWeight: 700 }}>{cleared ? '✓ Package complete and everyone is cleared' : C.done ? 'All hours used · still to collect ' + m(C.toCollect) : 'To collect so far ' + m(C.toCollect)}</div>
      </div>
      <div className="seg">{[['bal', 'Who owes'], ['ses', 'Sessions'], ['pay', 'Payments']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'bal' && (<>
        {d.players.map((x) => { const p = C.P[x.id]; return (
          <div key={x.id} className="tx"><div className="dot">{x.name[0]?.toUpperCase()}</div>
            <div style={{ flex: 1 }}><b>{x.name}{x.is_payer ? ' · paid package' : ''}</b><div className="mut">{p.hours} hrs · court {m(p.share)}{p.extra ? ' · misc ' + m(p.extra) : ''}{p.spent ? ' · paid misc ' + m(p.spent) : ''}</div></div>
            <b className={p.net > 0.5 ? 'pos' : p.net < -0.5 ? 'neg' : ''}>{p.net > 0.5 ? 'gets ' + m(p.net) : p.net < -0.5 ? 'owes ' + m(-p.net) : 'settled'}</b></div>); })}
        {cleared && <p className="empty">Everything is cleared. 🎉</p>}
        {C.moves.length > 0 && (<><h2>How to settle up</h2>
          {C.moves.map((mv) => <div key={mv.from + mv.to} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}><b>{nameOf(mv.from)} → {nameOf(mv.to)}</b><div className="mut">pays {m(mv.amt)}</div></div></div>)}</>)}
      </>)}

      {tab === 'ses' && (<>
        {C.rows.length === 0 && <p className="empty">No sessions yet.</p>}
        {C.rows.map(({ s, ids, cost, each, exs, xt, eachX, amt, type }) => (
          <div key={s.id} className="card">
            <div className="row"><div><b>{s.played_on}</b><div className="mut">{+s.hours} hrs · {ids.length} players</div></div><div style={{ textAlign: 'right' }}><b style={{ fontSize: 20 }}>{m(cost + xt)}</b><div className="mut">session total</div></div></div>
            <div className="row mut" style={{ marginTop: 8 }}><span>Court {m(cost)}{xt > 0 ? ' + ' + exs.map((x) => x.title.toLowerCase()).join(' + ') + ' ' + m(xt) : ''}</span><span>{type === 'equal' ? m(each + eachX) + ' each' : { shares: 'by shares', percent: 'by %', exact: 'by amount', hours: 'by hours played' }[type]}</span></div>
            {s.note && <div className="mut" style={{ marginTop: 4 }}>📝 {s.note}</div>}
            <button className="btn sm ghost" style={{ width: 'auto', margin: '10px 0 0' }} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'Hide details ▴' : 'Who owes what ▾'}</button>
            {open === s.id && (<div style={{ marginTop: 8 }}>
              {ids.map((id) => <div key={id} className="row" style={{ padding: '6px 0', borderTop: '1px solid rgba(255,255,255,.06)' }}><span>{nameOf(id)}</span><b>{m((amt[id]?.court || 0) + (amt[id]?.extra || 0))}</b></div>)}
              {exs.map((x, i) => <div key={i} className="row mut" style={{ marginTop: 6 }}><span>🥤 {x.title} {m(x.amount)} · paid by {nameOf(x.paid_by)}</span></div>)}
            </div>)}
          </div>))}
      </>)}

      {tab === 'pay' && (<>
        {d.payments.length === 0 && <p className="empty">No payments recorded yet.</p>}
        {d.payments.map((x, i) => <div key={i} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}>{nameOf(x.player_id)} → {nameOf(x.to_player_id || C.payer?.id)}<div className="mut">{x.paid_on}</div></div><b>{m(x.amount)}</b></div>)}
      </>)}

      <p className="mut" style={{ textAlign: 'center', marginTop: 24, fontSize: 12 }}>Read-only link · updates automatically{at ? ' · last checked ' + at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}<br /><button className="btn sm ghost" style={{ width: 'auto', marginTop: 8 }} onClick={load}>↻ Refresh</button></p>
    </div>
  );
}
