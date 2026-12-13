'use client';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';

const fmt = (n) => 'PKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');
const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); };
const daysLeft = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1; };
const ICONS = { Groceries: '🛒', Dining: '🍽️', Transport: '🚗', Bills: '🧾', Shopping: '🛍️', Health: '❤️', Education: '📚', Entertainment: '🎬', Salary: '💼', Business: '🏪', 'Other income': '➕' };

export default function Page() {
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <div className="app"><p className="empty">Loading…</p></div>;
  return session ? <Main session={session} /> : <Auth />;
}

function Auth() {
  const [mode, setMode] = useState('in');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    const r = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
      : await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.name } } });
    setBusy(false);
    if (r.error) setErr(r.error.message);
    else if (mode === 'up' && !r.data.session) setMsg('Check your email to confirm your account, then sign in.');
  }
  async function google() {
    setErr('');
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) setErr(error.message);
  }
  return (
    <div className="app" style={{ paddingTop: 70 }}>
      <div style={{ width: 64, height: 64, borderRadius: 22, background: 'linear-gradient(135deg,#9C8FF0,#6D5DD3)', marginBottom: 22 }} />
      <h1>Spendwise</h1>
      <p className="mut" style={{ margin: '6px 0 26px' }}>Know where every rupee goes.</p>
      <button type="button" onClick={google} style={{ width: '100%', padding: 14, borderRadius: 16, border: '1px solid var(--line)', background: '#fff', fontWeight: 600, marginBottom: 16 }}>
        <span style={{ fontWeight: 700, color: '#4285F4', marginRight: 8 }}>G</span>Continue with Google
      </button>
      <div className="mut" style={{ textAlign: 'center', marginBottom: 14 }}>or use email</div>
      <form onSubmit={submit}>
        {mode === 'up' && <input placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />}
        <input type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input type="password" placeholder="Password (min 6 characters)" minLength={6} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        {err && <div className="err">{err}</div>}{msg && <div className="pill" style={{ marginBottom: 10 }}>{msg}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      <p className="mut" style={{ textAlign: 'center', marginTop: 18 }}>
        {mode === 'in' ? 'New here? ' : 'Already have an account? '}
        <a style={{ color: 'var(--p)', fontWeight: 600, cursor: 'pointer' }} onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'Create account' : 'Sign in'}</a>
      </p>
    </div>
  );
}

function Main({ session }) {
  const uid = session.user.id;
  const [tab, setTab] = useState('home');
  const [sub, setSub] = useState(null);
  const [D, setD] = useState({ profile: null, tx: [], cats: [], accts: [], budgets: [], goals: [], loans: [], sad: [], fams: [] });
  const [hide, setHide] = useState(false);

  const load = useCallback(async () => {
    const [p, t, c, a, b, g, l, s, fm] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
      supabase.from('transactions').select('*, categories(name)').gte('occurred_on', monthStart()).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('name'),
      supabase.from('accounts').select('*').order('created_at'),
      supabase.from('budgets').select('*'),
      supabase.from('goals').select('*').order('created_at'),
      supabase.from('loans').select('*').order('created_at', { ascending: false }),
      supabase.from('sadaqah').select('*').order('given_on', { ascending: false }),
      supabase.from('families').select('*'),
    ]);
    setD({ profile: p.data, tx: t.data || [], cats: c.data || [], accts: a.data || [], budgets: b.data || [], goals: g.data || [], loans: l.data || [], sad: s.data || [], fams: fm.data || [] });
    if (p.data) setHide(!!p.data.privacy_mode);
  }, [uid]);
  useEffect(() => { load(); }, [load]);

  const m = (n) => (hide ? 'PKR ••••••' : fmt(n));
  const ctx = { D, uid, load, m, hide, setHide, go: (t, s = null) => { setTab(t); setSub(s); } };
  const name = (D.profile?.full_name || 'there').split(' ')[0];

  let body;
  if (tab === 'home') body = <Home {...ctx} name={name} />;
  else if (tab === 'add') body = <Add {...ctx} />;
  else if (tab === 'clarity') body = <Clarity {...ctx} />;
  else if (tab === 'goals') body = <Goals {...ctx} />;
  else if (sub === 'budgets') body = <Budgets {...ctx} />;
  else if (sub === 'networth') body = <NetWorth {...ctx} />;
  else if (sub === 'zakat') body = <Zakat {...ctx} />;
  else if (sub === 'lending') body = <Lending {...ctx} />;
  else if (sub === 'family') body = <Family {...ctx} />;
  else if (sub === 'privacy') body = <Privacy {...ctx} />;
  else body = <More {...ctx} />;

  const T = [['home', '🏠', 'Home'], ['clarity', '📊', 'Clarity'], ['add', '➕', 'Add'], ['goals', '🎯', 'Goals'], ['more', '⚙️', 'More']];
  return (
    <div className="app">
      {body}
      <div className="nav">
        {T.map(([k, i, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setSub(null); }}><span className="ic">{i}</span>{l}</button>
        ))}
      </div>
    </div>
  );
}

const Back = ({ go }) => <button className="back" onClick={() => go('more')}>‹</button>;

function Home({ D, m, hide, setHide, name, go }) {
  const spent = D.tx.filter((t) => t.kind === 'expense').reduce((s, t) => s + +t.amount, 0);
  const budget = D.budgets.reduce((s, b) => s + +b.monthly_limit, 0);
  const left = Math.max(budget - spent, 0);
  const safe = budget ? left / daysLeft() : 0;
  const pct = budget ? Math.min(100, (spent / budget) * 100) : 0;
  return (
    <>
      <div className="row"><div><span className="mut">Hello,</span><h1>{name}</h1></div>
        <button className="back" style={{ margin: 0 }} onClick={() => setHide(!hide)}>{hide ? '🙈' : '👁️'}</button></div>
      <div className="hero">
        <div style={{ opacity: .85, fontSize: 13 }}>Safe to spend today</div>
        <div className="big">{budget ? m(safe) : 'Set a budget'}</div>
        <div style={{ opacity: .85, fontSize: 13 }}>{budget ? `${daysLeft()} days left this month` : 'Add a budget in More → Smart Budgets'}</div>
      </div>
      <div className="card">
        <div className="row"><b>This month</b><span className="pill">{Math.round(pct)}%</span></div>
        <div className="bar" style={{ margin: '12px 0' }}><i style={{ width: pct + '%' }} /></div>
        <div className="row mut"><span>Spent {m(spent)}</span><span>Budget {budget ? m(budget) : '—'}</span></div>
      </div>
      <h2>Recent activity</h2>
      {D.tx.length === 0 && <p className="empty">No transactions yet.<br />Tap Add to log your first one.</p>}
      {D.tx.slice(0, 8).map((t) => <TxRow key={t.id} t={t} m={m} />)}
    </>
  );
}

function TxRow({ t, m }) {
  const cn = t.categories?.name || 'Other';
  return (
    <div className="tx"><div className="dot">{ICONS[cn] || '💳'}</div>
      <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{t.merchant || cn}</div><div className="mut">{cn} · {t.occurred_on}</div></div>
      <b className={t.kind === 'income' ? 'pos' : ''}>{t.kind === 'income' ? '+' : '−'}{m(t.amount).replace('PKR ', '')}</b></div>
  );
}

function Add({ D, uid, load, go }) {
  const [kind, setKind] = useState('expense');
  const [f, setF] = useState({ amount: '', category_id: '', account_id: '', merchant: '', occurred_on: new Date().toISOString().slice(0, 10) });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const cats = D.cats.filter((c) => c.kind === kind);
  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { error } = await supabase.from('transactions').insert({
      user_id: uid, kind, amount: +f.amount, category_id: f.category_id || null, account_id: f.account_id || null,
      merchant: f.merchant || null, occurred_on: f.occurred_on,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    await load(); go('home');
  }
  return (
    <>
      <h1>Add entry</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Log money in or out.</p>
      <div className="seg">{['expense', 'income'].map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'expense' ? 'Expense' : 'Income'}</button>)}</div>
      <form onSubmit={save}>
        <input type="number" inputMode="decimal" min="1" step="any" placeholder="Amount (PKR)" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required style={{ fontSize: 28, fontWeight: 700 }} />
        <select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">Category</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={f.account_id} onChange={(e) => setF({ ...f, account_id: e.target.value })}><option value="">Account</option>{D.accts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <input placeholder="Merchant or note" value={f.merchant} onChange={(e) => setF({ ...f, merchant: e.target.value })} />
        <input type="date" value={f.occurred_on} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} />
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save entry'}</button>
      </form>
    </>
  );
}

function Clarity({ D, m }) {
  const ex = D.tx.filter((t) => t.kind === 'expense');
  const by = {}; ex.forEach((t) => { const n = t.categories?.name || 'Other'; by[n] = (by[n] || 0) + +t.amount; });
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, r) => s + r[1], 0);
  const income = D.tx.filter((t) => t.kind === 'income').reduce((s, t) => s + +t.amount, 0);
  return (
    <>
      <h1>Clarity</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Where your money went this month.</p>
      <div className="row" style={{ gap: 10 }}>
        <div className="card" style={{ flex: 1 }}><div className="mut">Income</div><b className="pos">{m(income)}</b></div>
        <div className="card" style={{ flex: 1 }}><div className="mut">Spent</div><b>{m(total)}</b></div>
      </div>
      {rows.length === 0 && <p className="empty">Nothing to analyse yet.</p>}
      {rows.map(([n, v]) => (
        <div key={n} className="card"><div className="row"><span>{ICONS[n] || '💳'} <b>{n}</b></span><span>{m(v)}</span></div>
          <div className="bar" style={{ marginTop: 10 }}><i style={{ width: (v / total) * 100 + '%' }} /></div></div>
      ))}
    </>
  );
}

function Goals({ D, uid, load, m }) {
  const [f, setF] = useState({ name: '', target: '' });
  async function add(e) { e.preventDefault(); await supabase.from('goals').insert({ user_id: uid, name: f.name, target: +f.target }); setF({ name: '', target: '' }); load(); }
  async function put(g) { const v = prompt('Amount to add (PKR)'); if (!v || isNaN(+v)) return; await supabase.from('goals').update({ saved: +g.saved + +v }).eq('id', g.id); load(); }
  return (
    <>
      <h1>Goals</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Save for what matters.</p>
      {D.goals.map((g) => { const p = Math.min(100, (g.saved / g.target) * 100); return (
        <div key={g.id} className="card"><div className="row"><b>{g.name}</b><span className="pill">{Math.round(p)}%</span></div>
          <div className="bar" style={{ margin: '12px 0' }}><i style={{ width: p + '%' }} /></div>
          <div className="row"><span className="mut">{m(g.saved)} of {m(g.target)}</span><button className="btn sm ghost" onClick={() => put(g)}>Add money</button></div></div>); })}
      <h2>New goal</h2>
      <form onSubmit={add}><input placeholder="Goal name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input type="number" placeholder="Target (PKR)" min="1" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} required /><button className="btn">Create goal</button></form>
    </>
  );
}

function More({ go, D }) {
  const items = [['budgets', '🎛️', 'Smart Budgets', 'Monthly limits per category'], ['networth', '💎', 'Net Worth', 'Assets minus liabilities'], ['family', '👨‍👩‍👧', 'Family Mode', 'Combine accounts with your partner'], ['zakat', '🌙', 'Zakat & Sadaqah', 'Estimate and track giving'], ['lending', '🤝', 'Lending Ledger', 'Money lent and borrowed'], ['privacy', '🔒', 'Privacy Mode', 'Hide balances']];
  return (
    <>
      <h1>More</h1><p className="mut" style={{ margin: '4px 0 16px' }}>{D.profile?.full_name}</p>
      {items.map(([k, i, t, d]) => <button key={k} className="menu" onClick={() => go('more', k)}><span className="dot">{i}</span><span style={{ flex: 1 }}><b>{t}</b><br /><span className="mut">{d}</span></span>›</button>)}
      <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => supabase.auth.signOut()}>Sign out</button>
    </>
  );
}

function Budgets({ D, uid, load, m, go }) {
  const exp = D.cats.filter((c) => c.kind === 'expense');
  const spent = (cid) => D.tx.filter((t) => t.kind === 'expense' && t.category_id === cid).reduce((s, t) => s + +t.amount, 0);
  async function setLimit(c) {
    const cur = D.budgets.find((b) => b.category_id === c.id);
    const v = prompt(`Monthly limit for ${c.name} (PKR)`, cur?.monthly_limit || '');
    if (v === null || isNaN(+v) || +v <= 0) return;
    await supabase.from('budgets').upsert({ user_id: uid, category_id: c.id, monthly_limit: +v }, { onConflict: 'user_id,category_id' }); load();
  }
  return (
    <>
      <Back go={go} /><h1>Smart Budgets</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Tap a category to set its limit.</p>
      {exp.map((c) => { const b = D.budgets.find((x) => x.category_id === c.id); const s = spent(c.id); const over = b && s > b.monthly_limit; return (
        <div key={c.id} className="card" onClick={() => setLimit(c)} style={{ cursor: 'pointer' }}>
          <div className="row"><b>{ICONS[c.name]} {c.name}</b>{over && <span className="pill" style={{ background: '#FDECEC', color: 'var(--r)' }}>Over limit</span>}</div>
          <div className="bar" style={{ margin: '10px 0' }}><i style={{ width: b ? Math.min(100, (s / b.monthly_limit) * 100) + '%' : '0%', ...(over ? { background: 'var(--r)' } : {}) }} /></div>
          <div className="mut">{m(s)} of {b ? m(b.monthly_limit) : 'no limit set'}</div></div>); })}
    </>
  );
}

function NetWorth({ D, uid, load, m, go }) {
  const [f, setF] = useState({ name: '', kind: 'bank', balance: '', is_liability: false });
  const assets = D.accts.filter((a) => !a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const liab = D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  async function add(e) { e.preventDefault(); await supabase.from('accounts').insert({ user_id: uid, name: f.name, kind: f.kind, balance: +f.balance, is_liability: f.is_liability }); setF({ name: '', kind: 'bank', balance: '', is_liability: false }); load(); }
  async function edit(a) { const v = prompt(`New balance for ${a.name}`, a.balance); if (v === null || isNaN(+v)) return; await supabase.from('accounts').update({ balance: +v }).eq('id', a.id); load(); }
  return (
    <>
      <Back go={go} /><h1>Net Worth</h1>
      <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Total net worth</div><div className="big">{m(assets - liab)}</div>
        <div className="row" style={{ fontSize: 13, opacity: .9 }}><span>Assets {m(assets)}</span><span>Liabilities {m(liab)}</span></div></div>
      {D.accts.map((a) => <div key={a.id} className="tx" onClick={() => edit(a)} style={{ cursor: 'pointer' }}><div className="dot">{a.is_liability ? '📉' : '💰'}</div>
        <div style={{ flex: 1 }}><b>{a.name}</b><div className="mut">{a.kind}{a.is_liability ? ' · liability' : ''}</div></div><b className={a.is_liability ? 'neg' : ''}>{m(a.balance)}</b></div>)}
      <h2>Add account or asset</h2>
      <form onSubmit={add}><input placeholder="Name (e.g. Meezan Bank, Gold, Car loan)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{['bank', 'cash', 'wallet', 'card', 'gold', 'investment', 'property', 'loan'].map((k) => <option key={k}>{k}</option>)}</select>
        <input type="number" placeholder="Balance / value (PKR)" value={f.balance} onChange={(e) => setF({ ...f, balance: e.target.value })} required />
        <label className="mut" style={{ display: 'block', marginBottom: 10 }}><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={f.is_liability} onChange={(e) => setF({ ...f, is_liability: e.target.checked })} />This is a liability (money I owe)</label>
        <button className="btn">Add</button></form>
    </>
  );
}

function Zakat({ D, uid, load, m, go }) {
  const wealth = D.accts.filter((a) => !a.is_liability && a.zakatable).reduce((s, a) => s + +a.balance, 0);
  const debts = D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const net = Math.max(wealth - debts, 0);
  const sad = D.sad.reduce((s, x) => s + +x.amount, 0);
  async function give() { const v = prompt('Sadaqah amount (PKR)'); if (!v || isNaN(+v)) return; await supabase.from('sadaqah').insert({ user_id: uid, amount: +v }); load(); }
  return (
    <>
      <Back go={go} /><h1>Zakat & Sadaqah</h1>
      <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Estimated Zakat (2.5%)</div><div className="big">{m(net * 0.025)}</div>
        <div style={{ fontSize: 13, opacity: .9 }}>On {m(net)} zakatable wealth</div></div>
      <p className="mut">This is an estimate. Please confirm the final amount and the Nisab threshold with a qualified scholar.</p>
      <h2>Sadaqah</h2>
      <div className="card row"><div><div className="mut">Total given</div><b>{m(sad)}</b></div><button className="btn sm" onClick={give}>Give</button></div>
      {D.sad.slice(0, 10).map((s) => <div key={s.id} className="tx"><div className="dot">🤲</div><div style={{ flex: 1 }}>{s.given_on}</div><b>{m(s.amount)}</b></div>)}
    </>
  );
}

function Lending({ D, uid, load, m, go }) {
  const [f, setF] = useState({ person: '', amount: '', direction: 'lent' });
  async function add(e) { e.preventDefault(); await supabase.from('loans').insert({ user_id: uid, person: f.person, amount: +f.amount, direction: f.direction }); setF({ person: '', amount: '', direction: 'lent' }); load(); }
  async function repay(l) { const v = prompt('Amount repaid (PKR)'); if (!v || isNaN(+v)) return; await supabase.from('loans').update({ repaid: +l.repaid + +v }).eq('id', l.id); load(); }
  const open = D.loans.filter((l) => l.amount > l.repaid);
  const owed = open.filter((l) => l.direction === 'lent').reduce((s, l) => s + (l.amount - l.repaid), 0);
  return (
    <>
      <Back go={go} /><h1>Lending Ledger</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Owed to you: <b className="pos">{m(owed)}</b></p>
      {D.loans.map((l) => <div key={l.id} className="card"><div className="row"><b>{l.person}</b><span className="pill">{l.direction}</span></div>
        <div className="row" style={{ marginTop: 8 }}><span className="mut">{m(l.repaid)} of {m(l.amount)} repaid</span>{l.amount > l.repaid && <button className="btn sm ghost" onClick={() => repay(l)}>Record payment</button>}</div></div>)}
      <h2>New entry</h2>
      <form onSubmit={add}><input placeholder="Person" value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} required />
        <input type="number" placeholder="Amount (PKR)" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
        <select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}><option value="lent">I lent</option><option value="borrowed">I borrowed</option></select><button className="btn">Add</button></form>
    </>
  );
}

function Family({ D, uid, load, go }) {
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [err, setErr] = useState('');
  async function create(e) { e.preventDefault(); setErr('');
    const { data, error } = await supabase.from('families').insert({ name, owner_id: uid }).select().single();
    if (error) return setErr(error.message);
    await supabase.from('family_members').insert({ family_id: data.id, user_id: uid }); setName(''); load(); }
  async function join(e) { e.preventDefault(); setErr(''); const { error } = await supabase.rpc('join_family', { code }); if (error) return setErr(error.message); setCode(''); load(); }
  async function share(a, fid) { await supabase.from('accounts').update({ shared_family_id: fid }).eq('id', a.id); load(); }
  const fam = D.fams[0];
  return (
    <>
      <Back go={go} /><h1>Family Mode</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Combine accounts for shared savings and spending.</p>
      {err && <div className="err">{err}</div>}
      {!fam ? (<>
        <form onSubmit={create}><input placeholder="Family name (e.g. Sara and Omar)" value={name} onChange={(e) => setName(e.target.value)} required /><button className="btn">Create family</button></form>
        <h2>Have an invite code?</h2>
        <form onSubmit={join}><input placeholder="Invite code" value={code} onChange={(e) => setCode(e.target.value)} required /><button className="btn ghost">Join family</button></form>
      </>) : (<>
        <div className="card"><b>{fam.name}</b><p className="mut" style={{ marginTop: 6 }}>Invite code: <span className="pill">{fam.invite_code}</span></p><p className="mut">Share this code with your partner so they can join.</p></div>
        <h2>Your accounts</h2>
        {D.accts.filter((a) => a.user_id === uid).map((a) => <div key={a.id} className="tx"><div className="dot">💰</div><div style={{ flex: 1 }}><b>{a.name}</b></div>
          <button className={'btn sm ' + (a.shared_family_id ? '' : 'ghost')} onClick={() => share(a, a.shared_family_id ? null : fam.id)}>{a.shared_family_id ? 'Shared' : 'Private'}</button></div>)}
        <p className="mut" style={{ marginTop: 12 }}>Only accounts marked Shared are visible to your family.</p>
      </>)}
    </>
  );
}

function Privacy({ D, uid, load, go, hide, setHide }) {
  async function t() { const v = !hide; setHide(v); await supabase.from('profiles').update({ privacy_mode: v }).eq('id', uid); load(); }
  return (
    <>
      <Back go={go} /><h1>Privacy Mode</h1>
      <div className="card row"><div><b>Hide balances</b><div className="mut">Mask amounts across the app</div></div><button className={'btn sm ' + (hide ? '' : 'ghost')} onClick={t}>{hide ? 'On' : 'Off'}</button></div>
    </>
  );
}
