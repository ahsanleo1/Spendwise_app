'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { padelCalc, padelFrac, padelCombine } from '../lib/padel';

const fmt = (n) => 'PKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const monthStart = () => { const d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), 1)); };
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const todayStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const nextDue = (day) => { const t = todayStart(); const mk = (y, mo) => new Date(y, mo, Math.min(day, new Date(y, mo + 1, 0).getDate())); let dt = mk(t.getFullYear(), t.getMonth()); if (dt < t) dt = mk(t.getFullYear(), t.getMonth() + 1); return Math.round((dt - t) / 86400000); };
const upcoming = (bills) => bills.filter((b) => !b.is_income).map((b) => ({ ...b, inDays: nextDue(b.due_day) })).sort((a, b) => a.inDays - b.inDays);
const inLabel = (n) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'in ' + n + ' days');
const daysLeft = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1; };
const ICONS = { Groceries: '🛒', Dining: '🍽️', Transport: '🚗', Bills: '🧾', Shopping: '🛍️', Health: '❤️', Education: '📚', Entertainment: '🎬', Salary: '💼', Business: '🏪', 'Other income': '➕', 'House expenses': '🏠', Trips: '✈️', Subscriptions: '📱', 'Fees & tax': '🧾', 'Cash withdrawal': '🏧', 'Sent to people': '🤝', 'Family (Amen)': '💜', 'Gift (Amen)': '🎁' };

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
  const [D, setD] = useState({ profile: null, tx: [], txAll: [], famTx: [], cats: [], accts: [], famAccts: [], budgets: [], goals: [], loans: [], sad: [], fams: [], bills: [], snaps: [], names: {}, trips: [], tripExp: [], assets: [], rate: null, pad: { packages: [], players: [], sessions: [], sp: [], pays: [], extras: [] } });
  const [hide, setHide] = useState(false);
  const [toast, setToast] = useState(null);
  const [preset, setPreset] = useState(null);
  const [fan, setFan] = useState(false);
  const scanRef = useRef(null);
  const [open, setOpen] = useState(false);
  const pop = (icon, title, sub) => { setToast({ icon, title, sub, out: false, k: Date.now() }); setTimeout(() => setToast((t) => t && { ...t, out: true }), 2800); setTimeout(() => setToast(null), 3250); };

  const load = useCallback(async () => {
    const [p, t, c, a, b, g, l, s, fm, bl, sn, pr, tr, te, pk, pp, ps, psp, pay, pex, as, rt, trf, ppp] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
      supabase.from('transactions').select('*, categories(name)').gte('occurred_on', daysAgo(200)).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('name'),
      supabase.from('accounts').select('*').order('created_at'),
      supabase.from('budgets').select('*'),
      supabase.from('goals').select('*').order('created_at'),
      supabase.from('loans').select('*').order('created_at', { ascending: false }),
      supabase.from('sadaqah').select('*').order('given_on', { ascending: false }),
      supabase.from('families').select('*'),
      supabase.from('bills').select('*').order('due_day'),
      supabase.from('networth_snapshots').select('*').order('snap_date'),
      supabase.from('profiles').select('id, full_name'),
      supabase.from('trips').select('id, name, created_at').order('created_at', { ascending: false }),
      supabase.from('trip_expenses').select('trip_id, amount'),
      supabase.from('padel_packages').select('*').order('created_at', { ascending: false }),
      supabase.from('padel_players').select('*').order('created_at'),
      supabase.from('padel_sessions').select('*'),
      supabase.from('padel_session_players').select('*'),
      supabase.from('padel_payments').select('*'),
      supabase.from('padel_session_extras').select('*'),
      supabase.from('assets').select('*').order('created_at'),
      getRate(),
      supabase.from('trip_expense_refunds').select('trip_id, amount'),
      supabase.from('padel_package_payments').select('*'),
    ]);
    const allTx = t.data || [];
    const ownTx = allTx.filter((x) => x.user_id === uid);
    const allAc = a.data || [];
    const names = {}; (pr.data || []).forEach((x) => { names[x.id] = x.full_name || 'Member'; });
    setD({ profile: p.data, txAll: ownTx, tx: ownTx.filter((x) => x.occurred_on >= monthStart()), famTx: allTx.filter((x) => x.user_id !== uid), cats: c.data || [], accts: allAc.filter((x) => x.user_id === uid), famAccts: allAc.filter((x) => x.user_id !== uid), budgets: b.data || [], goals: g.data || [], loans: l.data || [], sad: s.data || [], fams: fm.data || [], bills: bl.data || [], snaps: sn.data || [], names, trips: tr.data || [], tripExp: [...(te.data || []), ...(trf.data || []).map((r) => ({ trip_id: r.trip_id, amount: -r.amount }))], assets: as.data || [], rate: rt, pad: { packages: pk.data || [], players: pp.data || [], sessions: ps.data || [], sp: psp.data || [], pays: pay.data || [], extras: pex.data || [], pkpay: ppp.data || [] } });
    if (p.data) setHide(!!p.data.privacy_mode);
  }, [uid]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const set = (rx, ry) => document.querySelectorAll('.stack,.cons').forEach((el) => { el.style.setProperty('--rx', rx.toFixed(1) + 'deg'); el.style.setProperty('--ry', ry.toFixed(1) + 'deg'); });
    const onMove = (e) => set(((e.clientY / window.innerHeight) - .5) * -8, ((e.clientX / window.innerWidth) - .5) * 10);
    const onTilt = (e) => { if (e.gamma == null) return; set(Math.max(-8, Math.min(8, ((e.beta || 45) - 45) * -.2)), Math.max(-10, Math.min(10, e.gamma * .25))); };
    window.addEventListener('pointermove', onMove); window.addEventListener('deviceorientation', onTilt);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('deviceorientation', onTilt); };
  }, []);

  const m = (n) => (hide ? 'PKR ••••••' : fmt(n));
  const mu = (n) => (hide ? '$ ••••' : (n < 0 ? '−$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US'));
  const ctx = { D, uid, load, m, mu, hide, setHide, pop, preset, setPreset, go: (t, s = null) => { setTab(t); setSub(s); } };
  const name = (D.profile?.full_name || 'there').split(' ')[0];

  let body;
  if (tab === 'home') body = <Home {...ctx} name={name} />;
  else if (tab === 'add') body = <Add {...ctx} />;
  else if (tab === 'clarity') body = <Clarity {...ctx} />;
  else if (tab === 'goals') body = <Goals {...ctx} />;
  else if (sub === 'budgets') body = <Budgets {...ctx} />;
  else if (sub === 'bills') body = <Bills {...ctx} />;
  else if (sub === 'forecast') body = <Forecast {...ctx} />;
  else if (sub === 'networth') body = <NetWorth {...ctx} />;
  else if (sub === 'zakat') body = <Zakat {...ctx} />;
  else if (sub === 'lending') body = <Lending {...ctx} />;
  else if (sub === 'family') body = <Family {...ctx} />;
  else if (sub === 'trips') body = <Trips {...ctx} />;
  else if (sub === 'padel') body = <Padel {...ctx} />;
  else if (sub === 'privacy') body = <Privacy {...ctx} />;
  else body = <More {...ctx} />;

  const iSpent = D.tx.filter((t) => t.kind === 'expense').reduce((s, t) => s + +t.amount, 0);
  const iBudget = D.budgets.reduce((s, b) => s + +b.monthly_limit, 0);
  const iSafe = iBudget ? Math.max(iBudget - iSpent, 0) / daysLeft() : 0;
  const nb = upcoming(D.bills).filter((b) => !b.is_income)[0];
  const CONF = ['🎉', '✨', '🪙', '💜', '⭐', '🎊'];
  const T = [['home', '🏠', 'Home'], ['clarity', '📊', 'Clarity'], ['add', '➕', 'Add'], ['goals', '🎯', 'Goals'], ['more', '⚙️', 'More']];
  return (
    <div className="app">
      <div className={'isle' + (open ? ' open' : '')} onClick={() => setOpen(!open)}>
        <div className="r"><span><i className="d" />{iBudget ? m(iSafe) : 'Spendwise'}</span><span style={{ opacity: .75, fontWeight: 600, fontSize: 13 }}>{nb ? `⚡ ${nb.name} · ${inLabel(nb.inDays)}` : 'No bills due'}</span></div>
        <div className="x">{iBudget ? `Safe to spend today · ${daysLeft()} days left` : 'Set a budget to see your daily limit'}{nb ? ` · Next bill ${m(nb.amount)}` : ''}</div>
      </div>
      {toast && (<>
        <div className={'toast' + (toast.out ? ' out' : '')} key={toast.k}><div className="ti">{toast.icon}</div><div><b>{toast.title}</b><div className="mut" style={{ color: 'rgba(255,255,255,.7)' }}>{toast.sub}</div></div></div>
        {!toast.out && CONF.map((c, n) => <span key={n} className="conf" style={{ '--x': `${(n - 2.5) * 46}px`, '--y': `${60 + (n % 3) * 26}px`, animationDelay: `${n * 40}ms` }}>{c}</span>)}
      </>)}
      {body}
      <div className={'fanbg' + (fan ? ' on' : '')} onClick={() => setFan(false)} />
      <input ref={scanRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; setFan(false); if (f) { setPreset({ kind: 'expense', scanFile: f }); setTab('add'); setSub(null); } }} />
      <div className={'fan' + (fan ? ' on' : '')}>
        {[['💸', 'Expense', '#FF7A80', -128, -128, () => { setPreset({ kind: 'expense' }); setTab('add'); setSub(null); }],
          ['💰', 'Income', '#5CF2C8', -48, -190, () => { setPreset({ kind: 'income' }); setTab('add'); setSub(null); }],
          ['🔁', 'Transfer', '#FFC266', 48, -190, () => { setPreset({ kind: 'transfer' }); setTab('add'); setSub(null); }],
          ['📷', 'Scan', '#B9A8FF', 128, -128, () => { scanRef.current && scanRef.current.click(); }]].map(([e, t, c, x, y, fn], n) => (
          <button key={t} className="petal" style={{ '--x': x + 'px', '--y': y + 'px', '--c': c, '--d': (fan ? n * 55 : (3 - n) * 35) + 'ms' }} onClick={() => { if (t !== 'Scan') setFan(false); fn(); }}>
            <span className="pi">{e}</span><span className="pt">{t}</span>
          </button>
        ))}
      </div>
      <div className="nav">
        {T.map(([k, i, l]) => (
          <button key={k} className={(tab === k ? 'on' : '') + (k === 'add' ? ' orb' + (fan ? ' open' : '') : '')} onClick={() => { if (k === 'add') { setFan(!fan); return; } setFan(false); setTab(k); setSub(null); }}><span className="ic">{k === 'add' ? '+' : i}</span><span className="t">{l}</span></button>
        ))}
      </div>
    </div>
  );
}

const Back = ({ go }) => <button className="back" onClick={() => go('more')}>‹</button>;

function useCount(target) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf, start = null; const dur = 900;
    const step = (t) => { if (start === null) start = t; const k = Math.min(1, (t - start) / dur); setV(target * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
const Ring = ({ pct, size = 46, color = '#18E0B0', children }) => {
  const r = size / 2 - 5, c = 2 * Math.PI * r, k = Math.max(0, Math.min(100, pct || 0)) / 100;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="5" /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * k} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray 1s cubic-bezier(.34,1.56,.64,1)' }} /></svg>
      <span>{children}</span>
    </div>
  );
};

function Home({ D, m, hide, setHide, name, go, setPreset }) {
  const [mode, setMode] = useState(0); const [burst, setBurst] = useState(null);
  const spent = D.tx.filter((t) => t.kind === 'expense').reduce((s, t) => s + +t.amount, 0);
  const budget = D.budgets.reduce((s, b) => s + +b.monthly_limit, 0);
  const left = Math.max(budget - spent, 0);
  const safe = budget ? left / daysLeft() : 0;
  const pct = budget ? Math.min(100, (spent / budget) * 100) : 0;
  const sal = D.txAll.find((t) => t.kind === 'income' && t.categories?.name === 'Salary');
  const pday = D.profile?.pay_day || (sal ? +sal.occurred_on.slice(8, 10) : null);
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const nextPay = (() => { if (!pday) return null; const dim = (y, mo) => new Date(y, mo + 1, 0).getDate(); let d = new Date(t0.getFullYear(), t0.getMonth(), Math.min(pday, dim(t0.getFullYear(), t0.getMonth()))); if (d <= t0) d = new Date(t0.getFullYear(), t0.getMonth() + 1, Math.min(pday, dim(t0.getFullYear(), t0.getMonth() + 1))); return d; })();
  const toPay = nextPay ? Math.max(1, Math.round((nextPay - t0) / 864e5)) : daysLeft();
  const ring = budget ? pct : Math.max(0, Math.min(100, ((30 - toPay) / 30) * 100));
  const cash = D.accts.filter((a) => !a.is_liability && ['bank', 'cash', 'wallet'].includes(a.kind)).reduce((s, a) => s + +a.balance, 0);
  const net = D.accts.filter((a) => !a.is_liability).reduce((s, a) => s + +a.balance, 0) + goalAsset(D) + assetsTotal(D) - D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const owed = D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const skip = ['House expenses', 'Trips', 'Sent to people', 'Family (Amen)'];
  const since = daysAgo(13);
  const burn = D.txAll.filter((t) => t.kind === 'expense' && t.occurred_on >= since && !skip.includes(t.categories?.name)).reduce((s, t) => s + +t.amount, 0) / 14;
  const runway = cash <= 0 ? 0 : burn > 0 ? cash / burn : null;
  const spare = runway === null ? null : runway - toPay;
  const st = runway === null ? { c: '#9C8FF0', t: 'No spending yet' } : spare >= 7 ? { c: '#5CF2C8', t: `Covers payday · ${Math.round(spare)} days spare` } : spare >= 0 ? { c: '#FFC266', t: `Tight · only ${Math.round(spare)} days spare` } : { c: '#FF7A80', t: `Short by ${Math.round(-spare)} days before payday` };
  const hero = [
    { k: 'RUNWAY', v: runway === null ? 0 : Math.min(runway, 999), u: runway === null ? '—' : 'days', s: st.t },
    { k: 'SAFE TODAY', v: budget ? safe : cash / toPay, s: budget ? `${daysLeft()} days left this month` : `${toPay} days to ${nextPay ? 'payday' : 'month end'}` },
    { k: budget ? 'LEFT THIS MONTH' : 'CASH NOW', v: budget ? left : cash, s: budget ? `of ${m(budget)} budget` : `${D.accts.filter((a) => !a.is_liability).length} accounts` },
    { k: budget ? 'SPENT THIS MONTH' : 'NET WORTH', v: budget ? spent : net, s: budget ? `${Math.round(pct)}% of your budget` : owed ? `after ${m(owed)} card debt` : 'assets minus debts' },
  ][mode];
  const ringShown = mode === 0 ? (runway === null ? 0 : Math.min(100, (runway / (toPay * 2)) * 100)) : ring;
  const shown = useCount(hero.v);
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const mood = !budget ? ['🎯', 'Set a budget'] : pct < 60 ? ['😎', 'On track'] : pct < 90 ? ['😅', 'Watch it'] : ['🔥', 'Over budget'];
  const days = new Set(D.txAll.map((t) => t.occurred_on)); let streak = 0;
  for (let i = 0; i < 60; i++) { if (days.has(daysAgo(i))) streak++; else if (i > 0) break; else if (i === 0) continue; }
  const pri = ['Groceries', 'Dining', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Education'];
  const quick = D.cats.filter((c) => c.kind === 'expense').sort((a, b) => (pri.indexOf(a.name) < 0 ? 99 : pri.indexOf(a.name)) - (pri.indexOf(b.name) < 0 ? 99 : pri.indexOf(b.name))).slice(0, 7);
  const nb = upcoming(D.bills)[0];
  const trip = D.trips[0]; const tripTotal = trip ? D.tripExp.filter((e) => e.trip_id === trip.id).reduce((s, e) => s + +e.amount, 0) : 0;
  const pk = D.pad.packages[0]; const inPk = (a) => a.filter((x) => x.package_id === pk?.id);
  const PC = pk ? padelCalc(pk, inPk(D.pad.players), inPk(D.pad.sessions), inPk(D.pad.sp), inPk(D.pad.pays), inPk(D.pad.extras), inPk(D.pad.pkpay)) : null;
  const gp = D.goals.length ? D.goals.reduce((s, g) => s + Math.min(1, +g.saved / (+g.target || 1)), 0) / D.goals.length * 100 : 0;
  const lent = D.loans.filter((l) => l.direction === 'lent').reduce((s, l) => s + (+l.amount - +l.repaid), 0);
  const borrowed = D.loans.filter((l) => l.direction !== 'lent').reduce((s, l) => s + (+l.amount - +l.repaid), 0);
  const weekSpent = D.txAll.filter((t) => t.kind === 'expense' && t.occurred_on >= daysAgo(6)).reduce((s, t) => s + +t.amount, 0);
  const urgent = nb && nb.inDays <= 3;
  const kf = (n) => { if (hide) return '••••'; const a = Math.abs(n), s = n < 0 ? '−' : ''; return s + (a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'K' : Math.round(a) + ''); };
  const cstars = [
    { k: 'bills', ic: '🔔', v: nb ? inLabel(nb.inDays) : 'None', n: nb ? nb.name : 'Bills', x: 20, y: 62, c: '#FFC266' },
    { k: 'bud', ic: '🎛️', v: budget ? Math.round(pct) + '%' : 'Set', n: 'Budget used', x: 80, y: 50, c: '#5CF2C8' },
    { k: 'trip', ic: '✈️', v: trip ? kf(tripTotal) : 'Start', n: trip ? trip.name : 'Trip Split', x: 10, y: 196, c: '#7C9CFF' },
    { k: 'goal', ic: '🎯', v: D.goals.length ? Math.round(gp) + '%' : 'New', n: 'Goals', x: 90, y: 214, c: '#B9A8FF' },
    { k: 'fc', ic: '📈', v: kf(cash), n: 'Cash now', x: 24, y: 346, c: '#FF7AB6' },
    { k: 'nw', ic: '💎', v: kf(net), n: 'Net worth', x: 76, y: 350, c: '#6FD3FF' },
    { k: 'pad', ic: '🎾', v: PC ? PC.left + 'h' : 'Start', n: PC ? (PC.toCollect > 0.5 ? 'Collect ' + kf(PC.toCollect) : 'Padel left') : 'Padel Split', x: 50, y: 30, c: '#C6F25C' },
  ];
  const tiles = [
    { k: 'bills', ic: '🔔', t: 'Bill Radar', big: nb ? nb.name : 'No bills yet', sub: nb ? `${inLabel(nb.inDays)} · ${m(nb.amount)}` : 'Tap to add one', on: () => go('more', 'bills'), warn: urgent, wide: urgent },
    { k: 'trip', ic: '✈️', t: 'Trip Split', big: trip ? trip.name : 'Start a trip', sub: trip ? `${m(tripTotal)} spent` : 'Split costs with friends', on: () => go('more', 'trips') },
    { k: 'bud', ic: '🎛️', t: 'Budgets', ring: pct, big: budget ? Math.round(pct) + '% used' : 'Set limits', sub: budget ? `${m(left)} left` : 'Per category', on: () => go('more', 'budgets') },
    { k: 'fc', ic: '📈', t: 'Forecast', big: m(cash), sub: 'Cash now · see where it heads', on: () => go('more', 'forecast') },
    { k: 'nw', ic: '💎', t: 'Net Worth', big: m(net), sub: 'Assets minus debts', on: () => go('more', 'networth') },
    { k: 'pad', ic: '🎾', t: 'Padel Split', big: PC ? PC.left + ' hrs left' : 'Start a package', sub: PC ? (PC.toCollect > 0.5 ? m(PC.toCollect) + ' to collect' : 'All cleared ✓') : 'Split by hours played', on: () => go('more', 'padel') },
    { k: 'goal', ic: '🎯', t: 'Goals', ring: gp, big: D.goals.length ? Math.round(gp) + '%' : 'No goals', sub: D.goals.length ? `${D.goals.length} active` : 'Create one', on: () => go('goals') },
    { k: 'loan', ic: '🤝', t: 'Lending', big: m(Math.abs(lent - borrowed)), sub: lent >= borrowed ? 'Owed to you' : 'You owe', on: () => go('more', 'lending') },
    { k: 'zak', ic: '🌙', t: 'Zakat', big: m(Math.max(net, 0) * 0.025), sub: 'Estimated 2.5%', on: () => go('more', 'zakat') },
    { k: 'fam', ic: '👨‍👩‍👧', t: 'Family', big: D.fams[0] ? D.fams[0].name : 'Add family', sub: D.fams[0] ? 'Combined view' : 'Share with partner', on: () => go('more', 'family') },
  ];
  const exp = () => { setPreset({ kind: 'expense' }); go('add'); };
  const acts = {
    bills: [['➕', 'Add bill', () => go('more', 'bills')], ['💸', 'Expense', exp], ['📈', 'Forecast', () => go('more', 'forecast')]],
    trip: [['➕', 'Expense', () => { setPreset({ trip: true, tab: 'exp' }); go('more', 'trips'); }], ['⚖️', 'Settle up', () => { setPreset({ trip: true, tab: 'bal' }); go('more', 'trips'); }], ['👥', 'People', () => { setPreset({ trip: true, tab: 'mem' }); go('more', 'trips'); }]],
    pad: [['➕', 'Session', () => { setPreset({ padel: true, tab: 'ses', add: true }); go('more', 'padel'); }], ['⚖️', 'Who owes', () => { setPreset({ padel: true, tab: 'bal' }); go('more', 'padel'); }], ['👥', 'Players', () => { setPreset({ padel: true, tab: 'pl' }); go('more', 'padel'); }]],
    bud: [['🎛️', 'Set limits', () => go('more', 'budgets')], ['💸', 'Expense', exp], ['📈', 'Forecast', () => go('more', 'forecast')]],
    fc: [['🔔', 'Bills', () => go('more', 'bills')], ['💸', 'Expense', exp], ['💎', 'Net worth', () => go('more', 'networth')]],
    nw: [['💎', 'Accounts', () => go('more', 'networth')], ['📈', 'Forecast', () => go('more', 'forecast')], ['🌙', 'Zakat', () => go('more', 'zakat')]],
    goal: [['💰', 'Add money', () => { setPreset({ goal: D.goals[0]?.id }); go('goals'); }], ['📖', 'History', () => { setPreset({ goal: D.goals[0]?.id }); go('goals'); }], ['➕', 'New goal', () => go('goals')]],
    loan: [['🤝', 'Open ledger', () => go('more', 'lending')], ['💸', 'Expense', exp]],
    zak: [['🌙', 'Calculate', () => go('more', 'zakat')], ['💎', 'Net worth', () => go('more', 'networth')]],
    fam: [['👨‍👩‍👧', 'Family', () => go('more', 'family')], ['🎯', 'Goals', () => go('goals')]],
  };
  const bt = tiles.find((t) => t.k === burst);
  if (urgent) tiles.sort((a, b) => (b.warn ? 1 : 0) - (a.warn ? 1 : 0));
  const cells = tiles.reduce((s, t) => s + (t.wide ? 2 : 1), 0);
  if (cells % 2 === 1) tiles[tiles.length - 1].wide = true;
  return (
    <>
      <div className="row"><div><span className="mut">{greet},</span><h1>{name} <span className="wave">👋</span></h1></div>
        <button className="back" style={{ margin: 0 }} onClick={() => setHide(!hide)}>{hide ? '🙈' : '👁️'}</button></div>
      <div className="chipsrow"><span className="chip">{mood[0]} {mood[1]}</span>{streak > 0 && <span className="chip">🔥 {streak}-day streak</span>}<span className="chip" onClick={() => setMode((mode + 1) % 4)}>🌙 Tap the moon to switch</span></div>
      <div className="cons">
        <div className="cstars">{[[8, 30, 1.5], [88, 14, 2], [30, 6, 1.2], [96, 52, 1.6], [4, 74, 1.8], [62, 96, 1.3], [20, 92, 1.6], [78, 88, 1.2]].map(([x, y, s], i) => <i key={i} style={{ left: x + '%', top: y + '%', width: s * 2, height: s * 2, animationDelay: i * 0.4 + 's' }} />)}</div>
        <svg className="clines" viewBox="0 0 100 400" preserveAspectRatio="none">
          {cstars.map((s, i) => <line key={i} x1="50" y1="200" x2={s.x} y2={s.y} vectorEffect="non-scaling-stroke" />)}
          <line x1={cstars[0].x} y1={cstars[0].y} x2={cstars[2].x} y2={cstars[2].y} vectorEffect="non-scaling-stroke" /><line x1={cstars[1].x} y1={cstars[1].y} x2={cstars[3].x} y2={cstars[3].y} vectorEffect="non-scaling-stroke" /><line x1={cstars[2].x} y1={cstars[2].y} x2={cstars[4].x} y2={cstars[4].y} vectorEffect="non-scaling-stroke" /><line x1={cstars[3].x} y1={cstars[3].y} x2={cstars[5].x} y2={cstars[5].y} vectorEffect="non-scaling-stroke" />
        </svg>
        <button className="moon" style={{ '--mc': mode === 0 ? st.c : '#5CF2C8' }} onClick={() => setMode((mode + 1) % 4)}>
          <svg className="mring" viewBox="0 0 200 200"><circle cx="100" cy="100" r="94" /><circle cx="100" cy="100" r="94" className="mp" strokeDasharray={`${(ringShown / 100) * 590} 700`} /></svg>
          <span className="ml">{hero.k}</span>
          <span className="mv" key={mode}>{hero.u ? (runway === null ? '—' : Math.round(shown) + ' days') : m(shown)}</span>
          <span className="ms" style={mode === 0 ? { color: 'var(--mcd)', opacity: 1, fontWeight: 700 } : null}>{hero.s}</span>
        </button>
        {cstars.map((s, i) => (
          <button key={s.k} className="cstar" style={{ left: s.x + '%', top: s.y / 4 + '%', '--c': s.c, animationDelay: -i * 0.9 + 's', animationDuration: 5 + (i % 3) + 's' }} onClick={() => setBurst(s.k)}>
            <span className="cs-ic">{s.ic}</span><b>{s.v}</b><small>{s.n}</small>
          </button>))}
      </div>
      {quick.length > 0 && (<>
        <div className="sec">Quick add</div>
        <div className="qscroll">{quick.map((c) => <button key={c.id} className="qchip" onClick={() => { setPreset({ kind: 'expense', category_id: c.id }); go('add'); }}><span>{ICONS[c.name] || '💳'}</span>{c.name}</button>)}</div>
      </>)}
      <div className="sec">Your tools <span className="mut" style={{ fontSize: 12, fontWeight: 500 }}>· tap a tile for quick actions</span></div>
      <div className="tiles">
        {tiles.map((t) => (
          <button key={t.k} className={'tile' + (t.warn ? ' warn' : '') + (t.wide ? ' wide' : '')} onClick={() => setBurst(t.k)}>
            <div className="trow"><span className="ti2">{t.ic}<i className="ti2p" /></span>{t.ring !== undefined ? <Ring pct={t.ring} size={36} color="#18E0B0" /> : <span className="arrow">›</span>}</div>
            <div className="tt">{t.t}</div>
            <div className="tb">{t.big}</div>
            <div className="ts">{t.sub}</div>
          </button>
        ))}
      </div>
      <div className="sec">This week</div>
      <div className="card"><div className="row"><b>{m(weekSpent)}</b><span className="mut">last 7 days</span></div><PillChart txAll={D.txAll} /></div>
      <div className="row"><div className="sec" style={{ margin: 0 }}>Recent activity</div><button className="btn sm ghost" onClick={() => go('clarity')}>See all</button></div>
      <div style={{ height: 10 }} />
      {D.tx.length === 0 && <p className="empty">No transactions yet.<br />Tap a Quick add chip or the + button.</p>}
      {D.tx.slice(0, 5).map((t) => <TxRow key={t.id} t={t} m={m} />)}
      {bt && (
        <div className="burst" onClick={() => setBurst(null)}>
          <div className="bcard" onClick={(e) => e.stopPropagation()}>
            <div className="bico">{bt.ic}</div>
            {(acts[bt.k] || []).map(([e, l, f], n) => <button key={l} className={'bchip bc' + n} style={{ animationDelay: 0.12 + n * 0.08 + 's' }} onClick={() => { setBurst(null); f(); }}><span>{e}</span><small>{l}</small></button>)}
            <div className="bbody"><div className="lb">{bt.t}</div><div className="bbig">{bt.big}</div><div className="bsub">{bt.sub}</div>
              {bt.ring !== undefined && <div className="bar" style={{ marginTop: 12 }}><i style={{ width: Math.min(100, bt.ring) + '%' }} /></div>}</div>
            <button className="bopen" onClick={() => { setBurst(null); bt.on(); }}>Open {bt.t} ›</button>
          </div>
        </div>)}
    </>
  );
}

function PillChart({ txAll, per = '7D' }) {
  const now = new Date(); const B = [];
  const day = (d) => { const k = ymd(d); return { s: k, e: k, l: 'SMTWTFS'[d.getDay()], n: d.getDate() }; };
  if (per === '7D' || per === '30D' || per === 'MO') {
    const n = per === '7D' ? 7 : per === '30D' ? 30 : now.getDate();
    for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); B.push(day(d)); }
    if (per !== '7D') B.forEach((x, i) => { x.l = (B.length - 1 - i) % 5 === 0 ? String(x.n) : ''; });
  } else if (per === '3M') {
    for (let i = 12; i >= 0; i--) { const e = new Date(); e.setDate(e.getDate() - i * 7); const st = new Date(e); st.setDate(st.getDate() - 6); B.push({ s: ymd(st), e: ymd(e), l: i % 2 === 0 ? String(st.getDate()) : '' }); }
  } else {
    const first = txAll.length ? txAll[txAll.length - 1].occurred_on : ymd(now);
    let y = +first.slice(0, 4), mo = +first.slice(5, 7) - 1;
    while (y < now.getFullYear() || (y === now.getFullYear() && mo <= now.getMonth())) {
      const st = new Date(y, mo, 1), en = new Date(y, mo + 1, 0);
      B.push({ s: ymd(st), e: ymd(en), l: st.toLocaleString('en', { month: 'short' }) });
      mo++; if (mo > 11) { mo = 0; y++; }
    }
  }
  const vals = B.map((x) => txAll.filter((t) => t.kind === 'expense' && t.occurred_on >= x.s && t.occurred_on <= x.e).reduce((s, t) => s + +t.amount, 0));
  const max = Math.max(...vals, 1);
  return (
    <div className={'pills' + (B.length > 14 ? ' dense' : '')}>{vals.map((v, i) => (
      <div key={i} className="pcol"><div className="ptrack"><div className={'pfill' + (i === vals.length - 1 ? ' today' : '')} style={{ height: Math.max(v ? 8 : 4, (v / max) * 100) + '%' }} /></div><span>{B[i].l}</span></div>
    ))}</div>
  );
}

function TxRow({ t, m }) {
  const cn = t.kind === 'transfer' ? 'Transfer' : t.categories?.name || 'Other';
  if (t.kind === 'transfer') return (
    <div className="tx"><div className="dot">🔁</div>
      <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{t.merchant || 'Transfer'}</div><div className="mut">Transfer · {t.occurred_on}</div></div>
      <b className="mut">⇄ {m(t.amount).replace('PKR ', '')}</b></div>
  );
  return (
    <div className="tx"><div className="dot">{ICONS[cn] || '💳'}</div>
      <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{t.merchant || cn}</div><div className="mut">{cn} · {t.occurred_on}</div></div>
      <b className={t.kind === 'income' ? 'pos' : ''}>{t.kind === 'income' ? '+' : '−'}{m(t.amount).replace('PKR ', '')}</b></div>
  );
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function parseReceipt(text, words = []) {
  const BAD = /(reference|ref\b|stan|account|a\/c|acct|iban|cnic|mobile|phone|tel\b|transaction id|trx|txn|rrn|auth|card no|number|type|date|time)/i;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const num = (x) => parseFloat(String(x).replace(/,/g, ''));
  // strip dates, times, masked accounts and long ids so they can never be read as the amount
  const clean = (l) => l
    .replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}\b/g, ' ')
    .replace(/\b[A-Za-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/g, ' ')
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\.?,?\s+\d{4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/gi, ' ')
    .replace(/\d*[xX*•]{2,}\d*/g, ' ')
    .replace(/\b\d{9,}\b/g, ' ');
  const ok = (v) => v >= 1 && v <= 99999999;
  let best = null;
  // 1) a number right after Rs / PKR (handles "PKR 780", "PKR:780", "Rs.780", "PKR780")
  const cur = /(?:rs\.?|pkr|inr)\s*[:\-]?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi;
  let mm; const cl = clean(text);
  while ((mm = cur.exec(cl))) { const v = num(mm[1]); if (ok(v) && (best === null || v > best)) best = v; }
  // 2) the biggest-printed number on the screen (bank apps show the amount in the largest font)
  if (best === null && words.length) {
    let bh = 0;
    words.forEach((w) => {
      const t = String(w.text || '').replace(/^[^\d]+|[^\d]+$/g, '');
      if (!/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$|^\d+(?:\.\d{1,2})?$/.test(t) || /^0\d/.test(t)) return;
      const ln = lines.find((l) => l.includes(w.text));
      if (ln && (BAD.test(ln) || clean(ln).indexOf(t) < 0)) return;
      const v = num(t), h = (w.bbox?.y1 || 0) - (w.bbox?.y0 || 0);
      if (ok(v) && h > bh) { bh = h; best = v; }
    });
  }
  // 3) any number on an amount-like line, never on dates / accounts / reference lines
  if (best === null) {
    lines.forEach((l) => {
      if (BAD.test(l)) return;
      const hit = /(amount|total|paid|sent|debit|payment|credit)/i.test(l);
      (clean(l).match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+/g) || []).forEach((x) => {
        const v = num(x); if (!ok(v) || /^0\d/.test(x)) return;
        if (hit && (best === null || v > best)) best = v;
      });
    });
  }
  let date = '';
  let mt = text.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (mt) { let [, d, mo, y] = mt; y = y.length === 2 ? '20' + y : y; if (+mo > 12) [d, mo] = [mo, d]; date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  else if ((mt = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})/)) && MON[mt[2].toLowerCase()]) date = `${mt[3]}-${String(MON[mt[2].toLowerCase()]).padStart(2, '0')}-${String(mt[1]).padStart(2, '0')}`;
  else if ((mt = text.match(/([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/)) && MON[mt[1].toLowerCase()]) date = `${mt[3]}-${String(MON[mt[1].toLowerCase()]).padStart(2, '0')}-${String(mt[2]).padStart(2, '0')}`;
  // payee: the line after "To Account:" / "To:" / "Beneficiary" etc., or text after "Paid to"
  let merchant = '';
  const TO = /^(?:\S{0,4}\s+)?(paid to|sent to|to account|to|beneficiary|merchant|receiver|payee|transfer to)\b\s*(?:account)?\s*[:\-]?\s*/i;
  const ti = lines.findIndex((l) => TO.test(l));
  if (ti >= 0) { const rest = lines[ti].replace(TO, '').trim().replace(/^[^A-Za-z0-9]+/, ''); merchant = /[A-Za-z]{3,}/.test(rest) ? rest : (lines[ti + 1] || ''); }
  if (!merchant) merchant = lines.find((l) => /[A-Za-z]{3,}/.test(l) && !/(receipt|invoice|date|time|amount|total|tel|phone|ntn|gst|thank|successful|transaction|from|account|reference|type|pkr|rs\.?\s*\d)/i.test(l) && !/\d{4,}/.test(l)) || '';
  merchant = merchant.replace(/[^A-Za-z0-9 &'.\-]/g, '').trim().slice(0, 40);
  const income = /(received|credited|deposit)/i.test(text) && !/(sent|paid|debit|transfer)/i.test(text);
  return { amount: best, date, merchant, income };
}
// remove light watermarks / backgrounds so the big amount stands out (also flips dark-mode screens)
function cleanForOcr(cv) {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const x = c.getContext('2d'); x.drawImage(cv, 0, 0);
  const im = x.getImageData(0, 0, c.width, c.height), d = im.data; let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  const dark = sum / (d.length / 4) < 110;
  for (let i = 0; i < d.length; i += 4) {
    let l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; if (dark) l = 255 - l;
    const v = l < 175 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  x.putImageData(im, 0, 0); return c;
}
// the amount is the biggest-printed number on a bank receipt
function bigNumber(words) {
  let best = null, bh = 0;
  (words || []).forEach((w) => {
    const t = String(w.text || '').replace(/^[^\d]+|[^\d]+$/g, '');
    if (!/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$|^\d+(?:\.\d{1,2})?$/.test(t) || /^0\d/.test(t) || t.replace(/\D/g, '').length > 8) return;
    const v = parseFloat(t.replace(/,/g, '')), h = (w.bbox?.y1 || 0) - (w.bbox?.y0 || 0);
    if (v >= 1 && h > bh) { bh = h; best = v; }
  });
  return best;
}
async function shrink(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const sc = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

const AGRAD = { cash: ['#2DD4A0', '#12705A'], bank: ['#9C6CF0', '#5B3CC4'], wallet: ['#FF7AB6', '#B83A7A'], card: ['#FFC266', '#C27A1C'] };
function useSwipe(next, prev) {
  const s = useRef({ x: 0, sw: false });
  return {
    s,
    onPointerDown: (e) => { s.current.x = e.clientX; s.current.sw = false; },
    onPointerUp: (e) => { const dx = e.clientX - s.current.x; if (Math.abs(dx) > 36) { s.current.sw = true; if (dx < 0) next(); else prev(); } },
  };
}
const ringOff = (i, idx, n) => { let o = (((i - idx) % n) + n) % n; if (o > n / 2) o -= n; return o; };
function AcctRing({ accts, idx, setIdx }) {
  const n = accts.length;
  const sw = useSwipe(() => setIdx((idx + 1) % n), () => setIdx((idx - 1 + n) % n));
  if (!n) return <p className="empty">Add an account in More → Accounts first.</p>;
  return (
    <>
      <div className="acring" onPointerDown={sw.onPointerDown} onPointerUp={sw.onPointerUp}>
        {accts.map((a, i) => {
          const o = ringOff(i, idx, n), ao = Math.abs(o);
          const [c1, c2] = AGRAD[a.kind] || ['#18A0B0', '#0C6270'];
          const st = o === 0 ? { transform: 'translate(-50%,8px) scale(1.06)', zIndex: 10, filter: 'none', boxShadow: `0 16px 34px rgba(0,0,0,.55),0 0 34px ${c1}` }
            : ao === 1 ? { transform: `translate(calc(-50% + ${o * 112}px),0) rotateY(${-o * 35}deg) scale(.84)`, zIndex: 5, filter: 'brightness(.7)' }
            : { transform: 'translate(-50%,-14px) scale(.82)', zIndex: 1, filter: 'brightness(.55)', opacity: ao === 2 ? 1 : 0 };
          const bal = (a.is_liability ? -1 : 1) * +a.balance;
          return (
            <div key={a.id} className={'acard' + (o === 0 ? ' sel' : '')} style={{ background: `linear-gradient(135deg,${c1},${c2})`, ...st }}
              onClick={() => { if (!sw.s.current.sw && o !== 0) setIdx(i); }}>
              <b>{a.name}</b><div className="ak">{a.is_liability ? 'Credit' : a.kind}</div>
              <div className="abal">{bal < 0 ? '−' : ''}{Math.abs(Math.round(bal)).toLocaleString('en-US')}</div>
            </div>
          );
        })}
      </div>
      <div className="rdots">{accts.map((a, i) => <i key={a.id} className={i === idx ? 'on' : ''} />)}</div>
    </>
  );
}
function CatRing({ cats, idx, setIdx }) {
  const n = cats.length;
  const sw = useSwipe(() => setIdx((idx + 1) % n), () => setIdx((idx - 1 + n) % n));
  if (!n) return null;
  return (
    <div className="cring" onPointerDown={sw.onPointerDown} onPointerUp={sw.onPointerUp}>
      {cats.map((c, i) => {
        const o = ringOff(i, idx, n), ao = Math.abs(o);
        const th = (Math.min(ao, 2) * 42 * Math.PI / 180) * Math.sign(o), cs = Math.cos(th), hid = ao > 2;
        return (
          <div key={c.id} className={'cchip' + (o === 0 ? ' on' : '')}
            style={{ transform: `translate(calc(-50% + ${Math.sin(th) * 84}px),${-(1 - cs) * 20}px) scale(${0.78 + 0.22 * cs}${o === 0 ? ' ' : ''})`, zIndex: Math.round(5 + cs * 5), filter: `brightness(${0.6 + 0.4 * cs})`, opacity: hid ? 0 : 1, pointerEvents: hid ? 'none' : 'auto' }}
            onClick={() => { if (!sw.s.current.sw && o !== 0) setIdx(i); }}>
            <span>{ICONS[c.name] || '💳'}</span><span className="ct">{c.name}</span>
          </div>
        );
      })}
    </div>
  );
}
const fmtAmt = (a) => { if (!a) return '0'; const [i, d] = a.split('.'); return (+i || 0).toLocaleString('en-US') + (a.includes('.') ? '.' + (d || '') : ''); };
const wd = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en', { weekday: 'short', day: 'numeric' });

function Add({ D, uid, load, go, pop, preset, setPreset }) {
  const [kind, setKind] = useState(preset?.kind || 'expense');
  const pf = useRef(preset?.scanFile || null);
  useEffect(() => { if (preset) setPreset(null); }, []); // eslint-disable-line
  useEffect(() => { if (pf.current) { const fl = pf.current; pf.current = null; runScan(fl); } }, []); // eslint-disable-line
  const today = ymd(new Date()), yest = daysAgo(1);
  const [f, setF] = useState({ amount: '', to_account_id: '', merchant: '', occurred_on: today });
  const cats = D.cats.filter((c) => c.kind === kind);
  const [ai, setAi] = useState(0);
  const [ci, setCi] = useState(Math.max(0, cats.findIndex((c) => c.id === preset?.category_id)));
  const first = useRef(true), want = useRef(null);
  useEffect(() => { if (first.current) { first.current = false; return; } setCi(want.current ?? 0); want.current = null; }, [kind]);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(''); const [pv, setPv] = useState('');
  const accId = D.accts[ai]?.id || null;
  const catId = kind === 'transfer' ? null : cats[ci]?.id || null;
  const ok = +f.amount > 0;
  const press = (k) => setF((o) => {
    let a = o.amount;
    if (k === '⌫') return { ...o, amount: a.slice(0, -1) };
    if (k === '.') return a.includes('.') ? o : { ...o, amount: (a || '0') + '.' };
    if (a.includes('.') ? a.split('.')[1].length >= 2 : a.replace('.', '').length >= 9) return o;
    if (a === '0') a = '';
    return { ...o, amount: a + k };
  });
  function onFile(e) { const file = e.target.files?.[0]; e.target.value = ''; if (file) runScan(file); }
  async function runScan(file) {
    setErr(''); setScan('Reading image…'); setPv(URL.createObjectURL(file));
    try {
      const cv = await shrink(file);
      const T = await import('tesseract.js');
      const w = await T.createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text') setScan('Reading text… ' + Math.round(m.progress * 100) + '%'); else if (m.status) setScan(m.status.includes('load') || m.status.includes('init') ? 'Preparing scanner (first time only)…' : scan); } });
      const { data } = await w.recognize(cv);
      const r = parseReceipt(data.text || '', data.words || []);
      if (!r.amount) {
        setScan('Looking closer…');
        const cv2 = cleanForOcr(cv);
        await w.setParameters({ tessedit_pageseg_mode: '11' });
        const d2 = (await w.recognize(cv2)).data;
        const r2 = parseReceipt(d2.text || '', d2.words || []);
        r.amount = r2.amount;
        if (!r.date) r.date = r2.date;
        if (!r.merchant) r.merchant = r2.merchant;
        if (!r.amount) {
          await w.setParameters({ tessedit_char_whitelist: '0123456789,.', tessedit_pageseg_mode: '11' });
          const d3 = (await w.recognize(cv2)).data;
          r.amount = bigNumber(d3.words);
        }
      }
      await w.terminate();
      const k2 = r.income ? 'income' : 'expense';
      const past = D.txAll.find((t) => r.merchant && t.merchant && t.merchant.toLowerCase().includes(r.merchant.toLowerCase().slice(0, 8)));
      const idx = D.cats.filter((c) => c.kind === k2).findIndex((c) => c.id === past?.category_id);
      want.current = idx >= 0 ? idx : null; setKind(k2); if (idx >= 0) setCi(idx);
      const ax = D.accts.findIndex((x) => x.id === past?.account_id); if (ax >= 0) setAi(ax);
      setF((o) => ({ ...o, amount: r.amount ? String(r.amount) : o.amount, merchant: r.merchant || o.merchant, occurred_on: r.date || o.occurred_on }));
      setScan(r.amount ? `✅ Found ${r.amount.toLocaleString()}${r.merchant ? ' · ' + r.merchant : ''}${past ? ' · category remembered' : ''}. Check below, then save.` : '⚠️ Could not read an amount. Type it below.');
    } catch (x) { setScan('⚠️ Could not read this image. Try a clearer, closer photo or enter manually.'); }
  }
  async function save() {
    setErr('');
    if (!ok) return setErr('Type an amount first.');
    if (kind === 'transfer' && (!accId || accId === f.to_account_id)) return setErr('Swipe to the From account, and pick a different To account.');
    setBusy(true);
    const { error } = await supabase.from('transactions').insert({
      user_id: uid, kind, amount: +f.amount, category_id: catId, account_id: accId,
      to_account_id: kind === 'transfer' ? f.to_account_id || null : null, merchant: f.merchant || null, occurred_on: f.occurred_on,
    });
    if (error) { setBusy(false); return setErr(error.message); }
    const adj = async (id, delta) => { const a = D.accts.find((x) => x.id === id); if (a) await supabase.from('accounts').update({ balance: +a.balance + (a.is_liability ? -delta : delta) }).eq('id', id); };
    if (accId) await adj(accId, kind === 'income' ? +f.amount : -f.amount);
    if (kind === 'transfer' && f.to_account_id) await adj(f.to_account_id, +f.amount);
    setBusy(false);
    await load(); go('home'); pop(kind === 'income' ? '💰' : kind === 'transfer' ? '🔁' : '🧾', kind === 'income' ? 'Income added' : kind === 'transfer' ? 'Transfer saved' : 'Expense saved', `PKR ${(+f.amount).toLocaleString('en-US')}${f.merchant ? ' · ' + f.merchant : ''}`);
  }
  const kc = kind === 'income' ? '#5CF2C8' : kind === 'transfer' ? '#FFC266' : '#FF7A80';
  const custom = f.occurred_on !== today && f.occurred_on !== yest;
  const setDate = (d) => setF((o) => ({ ...o, occurred_on: d }));
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['.', '0', '⌫']];
  const side = [
    <button key="s0" type="button" className={'dside' + (f.occurred_on === today ? ' on' : '')} onClick={() => setDate(today)}><small>{wd(today)}</small><b>Today</b></button>,
    <button key="s1" type="button" className={'dside' + (f.occurred_on === yest ? ' on' : '')} onClick={() => setDate(yest)}><small>{wd(yest)}</small><b>Yesterday</b></button>,
    <label key="s2" className={'dside pick' + (custom ? ' on' : '')}><small>{custom ? wd(f.occurred_on) : '📅'}</small><b>{custom ? 'Custom' : 'Pick'}</b><input type="date" max={today} value={f.occurred_on} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>,
    <button key="s3" type="button" className="ksave" disabled={busy || !ok} onClick={save}>{busy ? '…' : 'Save ✓'}</button>,
  ];
  const cells = [];
  rows.forEach((row, r) => { row.forEach((k) => cells.push(<button key={k} type="button" className="kkey" onClick={() => press(k)}>{k}</button>)); cells.push(side[r]); });
  return (
    <div className="tp" style={{ '--kc': kc }}>
      <div className="seg">{['expense', 'income', 'transfer'].map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'expense' ? 'Expense' : k === 'income' ? 'Income' : 'Transfer'}</button>)}</div>
      <AcctRing accts={D.accts} idx={ai} setIdx={setAi} />
      {kind !== 'transfer' ? <CatRing cats={cats} idx={ci} setIdx={setCi} />
        : <select className="tosel" value={f.to_account_id} onChange={(e) => setF({ ...f, to_account_id: e.target.value })}><option value="">To account (empty = credit card or outside)</option>{D.accts.filter((a) => a.id !== accId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
      <div className="amrow">
        <div><div className="mut amlab">AMOUNT · PKR</div><div className={'amv' + (f.amount ? '' : ' ph')}><small>Rs</small>{fmtAmt(f.amount)}<i className="caret" /></div></div>
        <label className="scanchip">📷<input type="file" accept="image/*" onChange={onFile} hidden /></label>
      </div>
      {scan && <div className="scanres">{pv && <img src={pv} alt="" />}<span>{scan}</span></div>}
      <input className="note" placeholder="Merchant or note (optional)" value={f.merchant} onChange={(e) => setF({ ...f, merchant: e.target.value })} />
      {err && <div className="err">{err}</div>}
      <div className="kgrid">{cells}</div>
    </div>
  );
}

const CPER = [['7D', '7 days'], ['30D', '30 days'], ['MO', 'This month'], ['3M', '3 months'], ['ALL', 'All']];
function Clarity({ D, m }) {
  const [per, setPer] = useState('MO');
  const [open, setOpen] = useState(null);
  const [more, setMore] = useState(false);
  const now = new Date();
  const from = per === '7D' ? daysAgo(6) : per === '30D' ? daysAgo(29) : per === 'MO' ? ymd(new Date(now.getFullYear(), now.getMonth(), 1)) : per === '3M' ? daysAgo(89) : '0000';
  const ex = D.txAll.filter((t) => t.kind === 'expense' && t.occurred_on >= from);
  const by = {};
  ex.forEach((t) => { const n = t.categories?.name || 'Other'; (by[n] = by[n] || { v: 0, list: [] }); by[n].v += +t.amount; by[n].list.push(t); });
  const rows = Object.entries(by).sort((a, b) => b[1].v - a[1].v);
  const total = rows.reduce((s, r) => s + r[1].v, 0);
  const income = D.txAll.filter((t) => t.kind === 'income' && t.occurred_on >= from).reduce((s, t) => s + +t.amount, 0);
  const week = D.txAll.filter((t) => t.kind === 'expense' && t.occurred_on >= daysAgo(6)).reduce((s, t) => s + +t.amount, 0);
  const mon = (d) => d.slice(0, 7);
  return (
    <>
      <h1>Clarity</h1><p className="mut" style={{ margin: '4px 0 12px' }}>Where your money went.</p>
      <div className="cper">{CPER.map(([k, l]) => <button key={k} className={per === k ? 'on' : ''} onClick={() => { setPer(k); setOpen(null); }}>{k === 'MO' ? 'Month' : k === 'ALL' ? 'All' : k}</button>)}</div>
      <div className="card"><div className="row"><b>{{ '7D': 'Last 7 days', '30D': 'Last 30 days', MO: 'This month', '3M': 'Last 3 months', ALL: 'All time' }[per]}</b><span className="pill">{m(total)}</span></div><PillChart txAll={D.txAll} per={per} /></div>
      <div className="row" style={{ gap: 10 }}>
        <div className="card" style={{ flex: 1 }}><div className="mut">Income</div><b className="pos">{m(income)}</b></div>
        <div className="card" style={{ flex: 1 }}><div className="mut">Spent</div><b>{m(total)}</b></div>
      </div>
      {rows.length === 0 && <p className="empty">Nothing in this period.</p>}
      {rows.map(([n, o]) => {
        const isOpen = open === n;
        const months = {}; o.list.forEach((t) => { months[mon(t.occurred_on)] = (months[mon(t.occurred_on)] || 0) + +t.amount; });
        const mk = Object.keys(months).sort(); const mx = Math.max(...Object.values(months), 1);
        const list = [...o.list].sort((a, b) => (a.occurred_on < b.occurred_on ? 1 : -1));
        const shown = more ? list : list.slice(0, 8);
        return (
          <div key={n} className={'card acc' + (isOpen ? ' open' : '')}>
            <div className="row" onClick={() => { setOpen(isOpen ? null : n); setMore(false); }} style={{ cursor: 'pointer' }}>
              <span><span>{ICONS[n] || '💳'} <b>{n}</b></span><div className="mut" style={{ fontSize: 12 }}>{o.list.length}× · avg {m(o.v / o.list.length).replace('PKR ', '')}</div></span>
              <span style={{ whiteSpace: 'nowrap' }}>{m(o.v)} <span className="mut">{isOpen ? '▴' : '▾'}</span></span>
            </div>
            <div className="bar" style={{ marginTop: 10 }}><i style={{ width: (o.v / total) * 100 + '%' }} /></div>
            {isOpen && (
              <div className="accb">
                {mk.length > 1 && <div className="mbars">{mk.map((k) => <div key={k}><i style={{ height: Math.max(8, (months[k] / mx) * 64) }} /><span>{new Date(k + '-01').toLocaleString('en', { month: 'short' })}</span><b>{Math.round(months[k] / 1000)}K</b></div>)}</div>}
                {shown.map((t) => (
                  <div key={t.id} className="tx"><div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{t.merchant || n}</div><div className="mut">{t.occurred_on}</div></div><b>−{m(t.amount).replace('PKR ', '')}</b></div>
                ))}
                {list.length > 8 && <button className="link" onClick={() => setMore(!more)}>{more ? 'Show less' : `Show all ${list.length}`}</button>}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

const GICONS = ['🎯', '🏡', '✈️', '🚗', '💍', '🎓', '📱', '🏖️', '💰', '🎁'];
function Goals({ D, uid, load, m, pop, preset, setPreset }) {
  const [f, setF] = useState({ name: '', target: '', share: false });
  const [sel, setSel] = useState(null);
  const [hist, setHist] = useState([]);
  const [edit, setEdit] = useState(false);
  const [ef, setEf] = useState({});
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const rail = useRef(null);
  const fam = D.fams[0];
  const goals = D.goals;
  const g = goals.find((x) => x.id === sel) || null;
  const mine = g && g.user_id === uid;

  function tilt() {
    const el = rail.current; if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    [...el.children].forEach((c) => {
      const d = (c.offsetLeft + c.offsetWidth / 2 - mid) / c.offsetWidth;
      const a = Math.max(-1.4, Math.min(1.4, d));
      c.style.transform = `perspective(900px) rotateY(${-a * 38}deg) scale(${1 - Math.min(Math.abs(a), 1.2) * 0.12}) translateZ(${-Math.abs(a) * 40}px)`;
      c.style.opacity = 1 - Math.min(Math.abs(a), 1.4) * 0.3;
    });
  }
  useEffect(() => { tilt(); }, [goals.length, sel]);
  useEffect(() => { if (preset?.goal && goals.some((x) => x.id === preset.goal)) { const id = preset.goal; setPreset(null); setSel(id); loadHist(id); } }, [goals.length]); // eslint-disable-line

  async function loadHist(id) {
    const { data } = await supabase.from('goal_payments').select('*').eq('goal_id', id).order('paid_on', { ascending: false }).order('created_at', { ascending: false });
    setHist(data || []);
  }
  function pick(id) {
    if (sel === id) { setSel(null); setEdit(false); return; }
    setSel(id); setEdit(false); setAmt(''); setNote(''); setHist([]); loadHist(id);
  }
  async function deposit(sign) {
    const v = +amt; if (!g || !v || v <= 0 || busy) return;
    setBusy(true);
    const delta = sign * v;
    const { error } = await supabase.from('goal_payments').insert({ goal_id: g.id, user_id: uid, amount: delta, note: note.trim() || null });
    if (error) { setBusy(false); alert(error.message); return; }
    await supabase.from('goals').update({ saved: Math.max(0, +g.saved + delta) }).eq('id', g.id);
    setAmt(''); setNote('');
    await load(); await loadHist(g.id); setBusy(false);
    const np = Math.round(((+g.saved + delta) / +g.target) * 100);
    pop(g.icon || '🎯', g.name + ' at ' + np + '%', `${sign > 0 ? '+' : '−'}PKR ${v.toLocaleString('en-US')} ${sign > 0 ? 'added' : 'withdrawn'}`);
  }
  async function delPay(p) {
    if (!confirm('Remove this entry of ' + m(Math.abs(p.amount)) + '?')) return;
    await supabase.from('goal_payments').delete().eq('id', p.id);
    await supabase.from('goals').update({ saved: Math.max(0, +g.saved - +p.amount) }).eq('id', g.id);
    await load(); await loadHist(g.id);
  }
  function startEdit() { setEf({ name: g.name, target: g.target, due_on: g.due_on || '', icon: g.icon || '🎯', nw: g.in_networth !== false }); setEdit(true); }
  async function saveEdit(e) {
    e.preventDefault();
    await supabase.from('goals').update({ name: ef.name, target: +ef.target, due_on: ef.due_on || null, icon: ef.icon, in_networth: ef.nw }).eq('id', g.id);
    setEdit(false); await load(); pop(ef.icon, 'Goal updated', ef.name);
  }
  async function delGoal() {
    if (!confirm('Delete "' + g.name + '" and its history? This cannot be undone.')) return;
    await supabase.from('goals').delete().eq('id', g.id);
    setSel(null); load();
  }
  async function add(e) {
    e.preventDefault();
    await supabase.from('goals').insert({ user_id: uid, name: f.name, target: +f.target, family_id: f.share && fam ? fam.id : null });
    setF({ name: '', target: '', share: false }); load();
  }
  const earlier = g ? Math.max(0, +g.saved - hist.reduce((s, p) => s + +p.amount, 0)) : 0;
  const dleft = g && g.due_on ? Math.ceil((new Date(g.due_on) - new Date()) / 864e5) : null;
  const left = g ? Math.max(0, +g.target - +g.saved) : 0;

  return (
    <>
      <h1>Goals</h1><p className="mut" style={{ margin: '4px 0 6px' }}>Swipe the cards. Tap one to see its history.</p>
      {goals.length === 0 && <p className="empty">No goals yet. Create your first one below.</p>}
      <div className="grail" ref={rail} onScroll={tilt}>
        {goals.map((x) => { const p = Math.min(100, (x.saved / x.target) * 100); return (
          <button key={x.id} className={'gcard' + (sel === x.id ? ' on' : '')} onClick={() => pick(x.id)}>
            <div className="gic">{x.icon || '🎯'}</div>
            <div className="gname">{x.name}</div>
            <div className="gpct">{Math.round(p)}<small>%</small></div>
            <div className="bar"><i style={{ width: p + '%' }} /></div>
            <div className="gsub">{m(x.saved)} of {m(x.target)}</div>
            {x.family_id && <span className="pill gfam">Family</span>}
            <div className="gtap">{sel === x.id ? '▲ Hide history' : '▼ Tap for history'}</div>
          </button>); })}
      </div>

      {g && (
        <div className="card gpanel">
          {!edit ? (<>
            <div className="row"><b style={{ fontSize: 18 }}>{g.icon || '🎯'} {g.name}</b>{mine && <button className="btn sm ghost" onClick={startEdit}>✎ Edit</button>}</div>
            <p className="mut" style={{ margin: '6px 0 12px' }}>{left > 0 ? `${m(left)} to go` : '🎉 Goal reached!'}{dleft !== null && ` · ${dleft >= 0 ? dleft + ' days left' : Math.abs(dleft) + ' days overdue'}`}{dleft !== null && dleft > 0 && left > 0 && ` · ~${m(Math.ceil(left / dleft))}/day`}</p>
            {mine && (<div className="gadd">
              <input type="number" min="1" placeholder="Amount (PKR)" value={amt} onChange={(e) => setAmt(e.target.value)} />
              <input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" disabled={busy} onClick={() => deposit(1)}>+ Add money</button>
                <button className="btn ghost" disabled={busy} onClick={() => deposit(-1)}>− Withdraw</button>
              </div></div>)}
            <h2 style={{ marginTop: 16 }}>History</h2>
            {hist.length === 0 && earlier === 0 && <p className="empty">No payments yet.</p>}
            {hist.map((p) => (
              <div key={p.id} className="tx ghist"><div className="dot">{+p.amount >= 0 ? '⬆️' : '⬇️'}</div>
                <div style={{ flex: 1 }}><b>{p.note || (+p.amount >= 0 ? 'Deposit' : 'Withdrawal')}</b><div className="mut">{new Date(p.paid_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div></div>
                <b className={+p.amount >= 0 ? 'pos' : ''}>{+p.amount >= 0 ? '+' : '−'}{m(Math.abs(p.amount))}</b>
                {mine && <button className="btn sm ghost" style={{ marginLeft: 8 }} onClick={() => delPay(p)}>✕</button>}</div>))}
            {earlier > 0 && <div className="tx ghist"><div className="dot">🏦</div><div style={{ flex: 1 }}><b>Earlier savings</b><div className="mut">Before history tracking</div></div><b className="pos">{m(earlier)}</b></div>}
            {mine && <button className="btn ghost" style={{ marginTop: 12 }} onClick={delGoal}>Delete goal</button>}
          </>) : (
            <form onSubmit={saveEdit}>
              <h2 style={{ marginTop: 0 }}>Edit goal</h2>
              <div className="qscroll" style={{ marginBottom: 10 }}>{GICONS.map((i) => <button type="button" key={i} className={'qchip' + (ef.icon === i ? ' on' : '')} onClick={() => setEf({ ...ef, icon: i })}>{i}</button>)}</div>
              <input placeholder="Goal name" value={ef.name} onChange={(e) => setEf({ ...ef, name: e.target.value })} required />
              <input type="number" min="1" placeholder="Target (PKR)" value={ef.target} onChange={(e) => setEf({ ...ef, target: e.target.value })} required />
              <label className="mut">Target date (optional)</label>
              <input type="date" value={ef.due_on} onChange={(e) => setEf({ ...ef, due_on: e.target.value })} />
              <label className="row" style={{ justifyContent: 'flex-start', gap: 10, margin: '6px 0 10px' }}><input type="checkbox" style={{ width: 20, margin: 0 }} checked={!!ef.nw} onChange={(e) => setEf({ ...ef, nw: e.target.checked })} /><span>Count this goal's savings in Net Worth<br /><span className="mut">Turn off if the money is already inside one of your accounts.</span></span></label>
              <div style={{ display: 'flex', gap: 8 }}><button className="btn">Save</button><button type="button" className="btn ghost" onClick={() => setEdit(false)}>Cancel</button></div>
            </form>)}
        </div>)}

      <h2>New goal</h2>
      <form onSubmit={add}><input placeholder="Goal name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input type="number" placeholder="Target (PKR)" min="1" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} required />
        {fam && <label className="mut" style={{ display: 'block', marginBottom: 10 }}><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={f.share} onChange={(e) => setF({ ...f, share: e.target.checked })} />Share with my family</label>}
        <button className="btn">Create goal</button></form>
    </>
  );
}

const kfmt = (v) => (v < 0 ? '−' : '') + (Math.abs(v) >= 1000 ? (Math.abs(v) / 1000).toFixed(1).replace('.0', '') + 'K' : Math.round(Math.abs(v)));
function Spark({ pts, c, h = 54 }) {
  const W = 300, lo = Math.min(...pts), hi = Math.max(...pts), X = (i) => (pts.length > 1 ? (i / (pts.length - 1)) * W : 0), Y = (v) => h - 6 - ((v - lo) / (hi - lo || 1)) * (h - 12);
  const d = pts.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="spk" style={{ height: h }}>
      <defs><linearGradient id={'sg' + c.slice(1)} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} stopOpacity=".45" /><stop offset="1" stopColor={c} stopOpacity="0" /></linearGradient></defs>
      <path d={d + ` L${W} ${h} L0 ${h} Z`} fill={`url(#sg${c.slice(1)})`} />
      <path d={d} fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ filter: `drop-shadow(0 0 5px ${c})` }} />
    </svg>
  );
}
function More({ go, D, m }) {
  const now = new Date(), dom = now.getDate(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cash = D.accts.filter((a) => !a.is_liability && ['bank', 'cash', 'wallet'].includes(a.kind)).reduce((s, a) => s + +a.balance, 0);
  const avg = D.tx.filter((t) => t.kind === 'expense').reduce((s, t) => s + +t.amount, 0) / Math.max(dom, 1);
  const pts = [cash]; let bal = cash;
  for (let d = dom + 1; d <= dim; d++) { bal -= avg; D.bills.forEach((b) => { if (Math.min(b.due_day, dim) === d) bal += b.is_income ? +b.amount : -b.amount; }); pts.push(bal); }
  const end = pts[pts.length - 1];
  const nb = upcoming(D.bills)[0];
  const lim = D.budgets.reduce((s, b) => s + +b.monthly_limit, 0);
  const used = D.budgets.reduce((s, b) => s + D.tx.filter((t) => t.kind === 'expense' && t.category_id === b.category_id).reduce((x, t) => x + +t.amount, 0), 0);
  const pct = lim ? Math.min(1, used / lim) : 0;
  const assets = D.accts.filter((a) => !a.is_liability).reduce((s, a) => s + +a.balance, 0) + goalAsset(D) + assetsTotal(D);
  const owed = D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const nw = assets - owed;
  const R = 26, C = 2 * Math.PI * R;
  const T = (k, ic, t, c, i, w, body) => (
    <button key={k} className={'bt' + (w ? ' w' : '')} style={{ '--c': c, '--i': i }} onClick={() => go('more', k)}>
      <span className="bo">{ic}</span><b className="bn">{t}</b>{body}
    </button>
  );
  return (
    <>
      <h1>More</h1><p className="mut" style={{ margin: '4px 0 14px' }}>{D.profile?.full_name}</p>
      <div className="bento">
        {T('forecast', '📈', 'Cash-Flow Forecast', '#5CF2C8', 0, true, <><span className="bs">Month-end {m(end)}</span><Spark pts={pts} c="#5CF2C8" /></>)}
        {T('bills', '🔔', 'Bill Radar', '#FFC266', 1, false, <span className="bs">{nb ? `${nb.name} · ${inLabel(nb.inDays)}` : 'No bills due ✓'}</span>)}
        {T('budgets', '🎛️', 'Budgets', '#B9A8FF', 2, false, <><svg className="bring" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r={R} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="6" /><circle cx="32" cy="32" r={R} fill="none" stroke="#B9A8FF" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 32 32)" style={{ filter: 'drop-shadow(0 0 6px #B9A8FF)' }} /></svg><span className="bs">{lim ? Math.round(pct * 100) + '% used' : 'Set limits'}</span></>)}
        {T('networth', '💎', 'Net Worth', '#6CC8FF', 3, true, <><span className={'bbig' + (nw < 0 ? ' neg' : '')}>{nw < 0 ? '−' : ''}{m(Math.abs(nw))}</span><span className="bs">Assets {kfmt(assets)} · Owed {kfmt(owed)}</span></>)}
        {T('family', '👨‍👩‍👧', 'Family', '#FF7AB6', 4, false, <span className="bs">Combine with partner</span>)}
        {T('zakat', '🌙', 'Zakat', '#FFD27A', 5, false, <span className="bs">Estimate and give</span>)}
        {T('trips', '✈️', 'Trip Split', '#FF8A6B', 6, false, <span className="bs">Share trip costs</span>)}
        {T('padel', '🎾', 'Padel Split', '#C6F25C', 7, false, <span className="bs">Monthly package by hours</span>)}
        {T('lending', '🤝', 'Lending', '#7CF5D6', 8, false, <span className="bs">Lent and borrowed</span>)}
        {T('privacy', '🔒', 'Privacy', '#9C8FF0', 9, false, <span className="bs">Hide balances</span>)}
      </div>
      <button className="btn ghost" style={{ marginTop: 14 }} onClick={() => supabase.auth.signOut()}>Sign out</button>
      <p className="mut" style={{ textAlign: 'center', marginTop: 14, fontSize: 12 }}>Version {process.env.NEXT_PUBLIC_BUILD}</p>
    </>
  );
}

function Bills({ D, uid, load, m, go }) {
  const [f, setF] = useState({ name: '', amount: '', due_day: '', is_income: false });
  async function add(e) { e.preventDefault(); await supabase.from('bills').insert({ user_id: uid, name: f.name, amount: +f.amount, due_day: +f.due_day, is_income: f.is_income }); setF({ name: '', amount: '', due_day: '', is_income: false }); load(); }
  async function del(b) { if (!confirm('Remove ' + b.name + '?')) return; await supabase.from('bills').delete().eq('id', b.id); load(); }
  const list = D.bills.map((b) => ({ ...b, inDays: nextDue(b.due_day) })).sort((a, b) => a.inDays - b.inDays);
  return (
    <>
      <Back go={go} /><h1>Bill Radar</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Recurring bills and income, every month.</p>
      {list.length === 0 && <p className="empty">No bills yet. Add rent, electricity or salary below.</p>}
      {list.map((b) => <div key={b.id} className="tx"><div className="dot">{b.is_income ? '💼' : '🔔'}</div>
        <div style={{ flex: 1 }}><b>{b.name}</b><div className="mut">Day {b.due_day} · {inLabel(b.inDays)}</div></div>
        <b className={b.is_income ? 'pos' : ''}>{b.is_income ? '+' : ''}{m(b.amount)}</b>
        <button className="btn sm ghost" style={{ marginLeft: 8 }} onClick={() => del(b)}>✕</button></div>)}
      <h2>Add bill or income</h2>
      <form onSubmit={add}><input placeholder="Name (e.g. Rent, Salary)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input type="number" placeholder="Amount (PKR)" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />
        <input type="number" placeholder="Day of month (1-31)" min="1" max="31" value={f.due_day} onChange={(e) => setF({ ...f, due_day: e.target.value })} required />
        <label className="mut" style={{ display: 'block', marginBottom: 10 }}><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={f.is_income} onChange={(e) => setF({ ...f, is_income: e.target.checked })} />This is income, not a bill</label>
        <button className="btn">Add</button></form>
    </>
  );
}

function Forecast({ D, m, go }) {
  const cash = D.accts.filter((a) => !a.is_liability && ['bank', 'cash', 'wallet'].includes(a.kind)).reduce((s, a) => s + +a.balance, 0);
  const now = new Date(); const dom = now.getDate(); const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const spent = D.tx.filter((t) => t.kind === 'expense').reduce((s, t) => s + +t.amount, 0);
  const avg = spent / Math.max(dom, 1);
  const buffer = avg * 7;
  const pts = [cash]; let bal = cash;
  for (let d = dom + 1; d <= dim; d++) {
    bal -= avg;
    D.bills.forEach((b) => { if (Math.min(b.due_day, dim) === d) bal += b.is_income ? +b.amount : -b.amount; });
    pts.push(bal);
  }
  const end = pts[pts.length - 1];
  const tightIdx = pts.findIndex((v) => v < buffer);
  const W = 320, H = 150, P = 10;
  const lo = Math.min(...pts, buffer, 0), hi = Math.max(...pts, buffer, 1);
  const X = (i) => P + (pts.length > 1 ? (i / (pts.length - 1)) * (W - 2 * P) : 0);
  const Y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - 2 * P);
  const path = pts.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
  const ups = upcoming(D.bills).slice(0, 4);
  return (
    <>
      <Back go={go} /><h1>Cash-Flow Forecast</h1><p className="mut" style={{ margin: '4px 0 6px' }}>Based on your cash, bills and average daily spending.</p>
      {cash <= 0 && <div className="err" style={{ background: 'var(--pl)', color: 'var(--p)' }}>Add your bank, cash or wallet balances in More → Net Worth for an accurate forecast.</div>}
      <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Projected balance on {dim} {now.toLocaleString('en-US', { month: 'short' })}</div>
        <div className="big">{m(end)}</div><div style={{ fontSize: 13, opacity: .9 }}>Today {m(cash)} · avg spend {m(avg)}/day</div></div>
      {tightIdx >= 0 && <div className="err">⚠️ Tight spot: your balance may drop below a 7-day safety buffer {tightIdx === 0 ? 'now' : 'around day ' + (dom + tightIdx)}.</div>}
      <div className="card">
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
          <line x1={P} x2={W - P} y1={Y(buffer)} y2={Y(buffer)} stroke="#E8960C" strokeDasharray="4 4" strokeWidth="1.5" />
          <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} stroke="#ECEAF6" strokeWidth="1" />
          <path d={path} fill="none" stroke="#6D5DD3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={X(0)} cy={Y(pts[0])} r="5" fill="#fff" stroke="#6D5DD3" strokeWidth="3" />
        </svg>
        <div className="row mut" style={{ fontSize: 12 }}><span>Today</span><span style={{ color: 'var(--a)' }}>- - 7-day buffer {m(buffer)}</span><span>Month end</span></div>
      </div>
      <h2>Coming up</h2>
      {ups.length === 0 && <p className="empty">Add bills in Bill Radar to improve this forecast.</p>}
      {ups.map((b) => <div key={b.id} className="tx"><div className="dot">🔔</div><div style={{ flex: 1 }}><b>{b.name}</b><div className="mut">{inLabel(b.inDays)}</div></div><b>{m(b.amount)}</b></div>)}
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


function NetWorth({ D, uid, load, m, mu, go }) {
  const [f, setF] = useState({ name: '', kind: 'bank', balance: '', is_liability: false });
  const [af, setAf] = useState({ name: '', kind: 'home', value: '', currency: 'PKR' }); const [usdView, setUsdView] = useState(false);
  const gsav = goalAsset(D); const asav = assetsTotal(D); const rate = usdRate(D);
  const accAssets = D.accts.filter((a) => !a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const assets = accAssets + gsav + asav;
  const liab = D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const net = assets - liab;
  useEffect(() => {
    if (D.accts.length === 0) return;
    supabase.from('networth_snapshots').upsert({ user_id: uid, snap_date: ymd(new Date()), assets, liabilities: liab }, { onConflict: 'user_id,snap_date' });
  }, [assets, liab]);
  const today = ymd(new Date());
  const series = D.snaps.filter((s) => s.snap_date !== today).map((s) => ({ d: s.snap_date, v: +s.assets - +s.liabilities })).concat([{ d: today, v: net }]).slice(-30);
  const W = 320, H = 90, P = 8;
  const lo = Math.min(...series.map((x) => x.v)), hi = Math.max(...series.map((x) => x.v));
  const X = (i) => P + (series.length > 1 ? (i / (series.length - 1)) * (W - 2 * P) : (W - 2 * P) / 2);
  const Y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - 2 * P);
  const line = series.map((x, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x.v).toFixed(1)).join(' ');
  const change = series.length > 1 ? net - series[0].v : 0;
  const byKind = {}; D.accts.filter((a) => !a.is_liability).forEach((a) => { byKind[a.kind] = (byKind[a.kind] || 0) + +a.balance; });
  if (gsav) byKind['goal savings'] = gsav;
  (D.assets || []).forEach((a) => { byKind[a.kind] = (byKind[a.kind] || 0) + assetPkr(a, D); });
  const kinds = Object.entries(byKind).sort((a, b) => b[1] - a[1]);
  async function add(e) { e.preventDefault(); await supabase.from('accounts').insert({ user_id: uid, name: f.name, kind: f.kind, balance: +f.balance, is_liability: f.is_liability }); setF({ name: '', kind: 'bank', balance: '', is_liability: false }); load(); }
  async function addAsset(e) { e.preventDefault(); await supabase.from('assets').insert({ user_id: uid, name: af.name.trim(), kind: af.kind, value: +af.value, currency: af.currency }); setAf({ name: '', kind: af.kind, value: '', currency: af.currency }); load(); }
  async function editAsset(a) { const v = prompt(`New value for ${a.name} (${a.currency})`, a.value); if (v === null || isNaN(+v) || +v < 0) return; await supabase.from('assets').update({ value: +v, updated_at: new Date().toISOString() }).eq('id', a.id); load(); }
  async function delAsset(a) { if (!confirm('Remove "' + a.name + '" from your net worth?')) return; await supabase.from('assets').delete().eq('id', a.id); load(); }
  function myRate() { const v = prompt('Your USD rate in PKR (leave empty to use the live rate)', D.rate?.manual ? D.rate.rate : ''); if (v === null) return; try { if (v.trim() === '') localStorage.removeItem('usdrate_manual'); else if (+v > 50) localStorage.setItem('usdrate_manual', String(+v)); else return; } catch {} load(); }
  async function delAcct(a) { if (!confirm('Delete "' + a.name + '"? Its past transactions stay in your history but will no longer be linked to this account.')) return; const { error } = await supabase.from('accounts').delete().eq('id', a.id); if (error) alert(error.message); load(); }
  async function unGoal(g) { if (!confirm('Stop counting "' + g.name + '" in net worth? The goal itself stays.')) return; await supabase.from('goals').update({ in_networth: false }).eq('id', g.id); load(); }
  async function edit(a) { const v = prompt(`New balance for ${a.name}`, a.balance); if (v === null || isNaN(+v)) return; await supabase.from('accounts').update({ balance: +v }).eq('id', a.id); load(); }
  return (
    <>
      <Back go={go} /><h1>Net Worth</h1>
      <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Total net worth</div><div className="big">{m(net)}</div>
        <div style={{ fontSize: 20, fontWeight: 300, marginTop: 2 }}>≈ {mu(net / rate)} <span style={{ fontSize: 12, opacity: .8 }}>USD</span></div>
        <div className="row" style={{ fontSize: 13, opacity: .9, marginTop: 6 }}><span>Assets {m(assets)}</span><span>Liabilities {m(liab)}</span></div></div>
      <div className="card">
        <div className="row"><b>What I own in USD</b><button className="btn sm ghost" onClick={() => setUsdView(!usdView)}>{usdView ? 'Show PKR' : 'Show USD'}</button></div>
        {[['🏦', 'Bank, cash & wallets', accAssets], ['🎯', 'Goal savings', gsav], ['🏠', 'Property, gold & investments', asav], ['📉', 'Liabilities', -liab]].map(([ic, l, v]) => <div key={l} className="row" style={{ marginTop: 10 }}><span>{ic} {l}</span><b className={v < 0 ? 'neg' : ''}>{usdView ? m(v) : mu(v / rate)}</b></div>)}
        <div className="row" style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,.15)' }}><b>Net worth</b><b>{usdView ? m(net) : mu(net / rate)}</b></div>
        <div className="mut" style={{ marginTop: 10, fontSize: 12 }}>1 USD = Rs {rate.toFixed(2)} · {D.rate?.manual ? 'your own rate' : D.rate?.fallback ? 'estimate, could not fetch live rate' : D.rate?.stale ? 'last saved rate' : 'live rate, ' + (D.rate?.asof || 'today')} · <span style={{ textDecoration: 'underline', cursor: 'pointer' }} onClick={myRate}>set my rate</span><br />Rates by <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>ExchangeRate-API</a></div>
      </div>
      <h2>My assets</h2>
      {(D.assets || []).length === 0 && <p className="empty">Add your home, plot, gold, investments or savings below.</p>}
      {(D.assets || []).map((a) => <div key={a.id} className="tx"><div className="dot">{(AKIND[a.kind] || AKIND.other)[0]}</div>
        <div style={{ flex: 1 }}><b>{a.name}</b><div className="mut">{(AKIND[a.kind] || AKIND.other)[1]} · ≈ {mu(assetPkr(a, D) / rate)}</div></div>
        <div style={{ textAlign: 'right' }}><b>{a.currency === 'USD' ? mu(a.value) : m(a.value)}</b><div className="row" style={{ gap: 6, marginTop: 6, justifyContent: 'flex-end' }}><button type="button" className="btn sm ghost" onClick={() => editAsset(a)}>✎ Edit</button><button type="button" className="btn sm ghost" onClick={() => delAsset(a)}>🗑 Delete</button></div></div></div>)}
      {D.goals.filter((g) => g.in_networth !== false && +g.saved > 0 && (!g.user_id || g.user_id === D.profile?.id)).map((g) => <div key={g.id} className="tx"><div className="dot">{g.icon || '🎯'}</div><div style={{ flex: 1 }}><b>{g.name}</b><div className="mut">From Goals · ≈ {mu(+g.saved / rate)}</div></div><div style={{ textAlign: 'right' }}><b>{m(g.saved)}</b><div className="row" style={{ marginTop: 6, justifyContent: 'flex-end' }}><button type="button" className="btn sm ghost" onClick={() => unGoal(g)}>Remove</button></div></div></div>)}
      <form onSubmit={addAsset} className="card">
        <b>Add an asset</b>
        <input style={{ marginTop: 10 }} placeholder="Name, e.g. House Lahore, 5 marla plot, Gold 10 tola" value={af.name} onChange={(e) => setAf({ ...af, name: e.target.value })} required />
        <select value={af.kind} onChange={(e) => setAf({ ...af, kind: e.target.value })}>{Object.entries(AKIND).map(([k, [ic, l]]) => <option key={k} value={k}>{ic} {l}</option>)}</select>
        <div className="seg">{['PKR', 'USD'].map((c) => <button type="button" key={c} className={af.currency === c ? 'on' : ''} onClick={() => setAf({ ...af, currency: c })}>{c}</button>)}</div>
        <input type="number" inputMode="decimal" min="0" step="any" placeholder={`Current value (${af.currency})`} value={af.value} onChange={(e) => setAf({ ...af, value: e.target.value })} required />
        {+af.value > 0 && <p className="mut" style={{ marginBottom: 8 }}>{af.currency === 'USD' ? `≈ Rs ${Math.round(af.value * rate).toLocaleString('en-US')}` : `≈ ${mu(af.value / rate)}`} at today's rate</p>}
        <button className="btn">Add asset</button>
      </form>
      <div className="card">
        <div className="row"><b>Trend</b>{series.length > 1 && <span className={'pill'} style={change < 0 ? { background: '#FDECEC', color: 'var(--r)' } : {}}>{change >= 0 ? '+' : '−'}{m(Math.abs(change))}</span>}</div>
        {series.length > 1
          ? <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', marginTop: 8 }}><path d={line} fill="none" stroke="#6D5DD3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><circle cx={X(series.length - 1)} cy={Y(net)} r="5" fill="#fff" stroke="#6D5DD3" strokeWidth="3" /></svg>
          : <p className="mut" style={{ marginTop: 8 }}>Your trend starts today. Open this screen on other days and the line grows.</p>}
      </div>
      {kinds.length > 0 && <div className="card"><b>Where your assets are</b>{kinds.map(([k, v]) => (
        <div key={k} style={{ marginTop: 12 }}><div className="row"><span style={{ textTransform: 'capitalize' }}>{k}</span><span className="mut">{m(v)}</span></div>
          <div className="bar" style={{ marginTop: 6 }}><i style={{ width: (v / assets) * 100 + '%' }} /></div></div>))}</div>}
      <h2>Accounts</h2>
      {D.accts.map((a) => <div key={a.id} className="tx"><div className="dot">{a.is_liability ? '📉' : '💰'}</div>
        <div style={{ flex: 1 }}><b>{a.name}</b><div className="mut">{a.kind}{a.is_liability ? ' · liability' : ''}</div></div>
        <div style={{ textAlign: 'right' }}><b className={a.is_liability ? 'neg' : ''}>{m(a.balance)}</b><div className="row" style={{ gap: 6, marginTop: 6, justifyContent: 'flex-end' }}><button type="button" className="btn sm ghost" onClick={() => edit(a)}>✎ Edit</button><button type="button" className="btn sm ghost" onClick={() => delAcct(a)}>🗑 Delete</button></div></div></div>)}
      <h2>Add account or loan</h2>
      <form onSubmit={add}><input placeholder="Name (e.g. Meezan Bank, Gold, Car loan)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{['bank', 'cash', 'wallet', 'card', 'loan'].map((k) => <option key={k}>{k}</option>)}</select>
        <input type="number" placeholder="Balance / value (PKR)" value={f.balance} onChange={(e) => setF({ ...f, balance: e.target.value })} required />
        <label className="mut" style={{ display: 'block', marginBottom: 10 }}><input type="checkbox" style={{ width: 'auto', marginRight: 8 }} checked={f.is_liability} onChange={(e) => setF({ ...f, is_liability: e.target.checked })} />This is a liability (money I owe)</label>
        <button className="btn">Add</button></form>
    </>
  );
}

function Zakat({ D, uid, load, m, go, pop }) {
  const wealth = D.accts.filter((a) => !a.is_liability && a.zakatable).reduce((s, a) => s + +a.balance, 0);
  const debts = D.accts.filter((a) => a.is_liability).reduce((s, a) => s + +a.balance, 0);
  const net = Math.max(wealth - debts, 0);
  const sad = D.sad.reduce((s, x) => s + +x.amount, 0);
  async function give() { const v = prompt('Sadaqah amount (PKR)'); if (!v || isNaN(+v)) return; await supabase.from('sadaqah').insert({ user_id: uid, amount: +v }); await load(); pop('🤲', 'Sadaqah given', `PKR ${(+v).toLocaleString('en-US')}`); }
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

function Family({ D, uid, load, m, go }) {
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [err, setErr] = useState('');
  async function create(e) { e.preventDefault(); setErr('');
    const { data, error } = await supabase.from('families').insert({ name, owner_id: uid }).select().single();
    if (error) return setErr(error.message);
    await supabase.from('family_members').insert({ family_id: data.id, user_id: uid }); setName(''); load(); }
  async function join(e) { e.preventDefault(); setErr(''); const { error } = await supabase.rpc('join_family', { code }); if (error) return setErr(error.message); setCode(''); load(); }
  async function share(a, fid) { await supabase.from('accounts').update({ shared_family_id: fid }).eq('id', a.id); load(); }
  const fam = D.fams[0];
  const sharedIds = new Set(D.accts.filter((a) => a.shared_family_id).map((a) => a.id));
  const ms = monthStart();
  const txs = fam ? D.tx.filter((t) => sharedIds.has(t.account_id)).concat(D.famTx.filter((t) => t.occurred_on >= ms)) : [];
  const spend = {}; let income = 0;
  txs.forEach((t) => { if (t.kind === 'expense') spend[t.user_id] = (spend[t.user_id] || 0) + +t.amount; else if (t.kind === 'income') income += +t.amount; });
  const totalSpend = Object.values(spend).reduce((s, v) => s + v, 0);
  const shared = fam ? D.goals.filter((g) => g.family_id === fam.id) : [];
  const famAssets = D.accts.filter((a) => a.shared_family_id && !a.is_liability).concat(D.famAccts.filter((a) => !a.is_liability)).reduce((s, a) => s + +a.balance, 0);
  return (
    <>
      <Back go={go} /><h1>Family Mode</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Combine shared accounts for family savings and spending.</p>
      {err && <div className="err">{err}</div>}
      {!fam ? (<>
        <form onSubmit={create}><input placeholder="Family name (e.g. Sara and Omar)" value={name} onChange={(e) => setName(e.target.value)} required /><button className="btn">Create family</button></form>
        <h2>Have an invite code?</h2>
        <form onSubmit={join}><input placeholder="Invite code" value={code} onChange={(e) => setCode(e.target.value)} required /><button className="btn ghost">Join family</button></form>
      </>) : (<>
        <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>{fam.name} · this month</div>
          <div className="big">{m(income - totalSpend)}</div>
          <div className="row" style={{ fontSize: 13, opacity: .9 }}><span>Income {m(income)}</span><span>Spent {m(totalSpend)}</span></div></div>
        <div className="card"><div className="row"><b>Family savings pool</b><b>{m(famAssets)}</b></div><p className="mut" style={{ marginTop: 4 }}>Total of all accounts marked Shared.</p></div>
        <div className="card"><b>Who spent what</b>
          {Object.keys(spend).length === 0 && <p className="mut" style={{ marginTop: 8 }}>No shared spending yet. Mark an account Shared and log expenses on it.</p>}
          {Object.entries(spend).map(([u, v]) => (<div key={u} style={{ marginTop: 12 }}><div className="row"><span>{u === uid ? 'You' : D.names[u] || 'Partner'}</span><span className="mut">{m(v)}</span></div>
            <div className="bar" style={{ marginTop: 6 }}><i style={{ width: (v / totalSpend) * 100 + '%' }} /></div></div>))}</div>
        {shared.length > 0 && <><h2>Shared goals</h2>{shared.map((g) => { const p = Math.min(100, (g.saved / g.target) * 100); return (
          <div key={g.id} className="card"><div className="row"><b>{g.name}</b><span className="pill">{Math.round(p)}%</span></div><div className="bar" style={{ margin: '10px 0' }}><i style={{ width: p + '%' }} /></div><span className="mut">{m(g.saved)} of {m(g.target)}</span></div>); })}</>}
        <div className="card"><b>Invite your partner</b><p className="mut" style={{ marginTop: 6 }}>Invite code: <span className="pill">{fam.invite_code}</span></p></div>
        <h2>Your accounts</h2>
        {D.accts.map((a) => <div key={a.id} className="tx"><div className="dot">💰</div><div style={{ flex: 1 }}><b>{a.name}</b></div>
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

/* ===================== Trip Split (Splitwise-style) ===================== */
const r2 = (n) => Math.round(n * 100) / 100;
function calcOwed(type, amount, sel) {
  const a = +amount; let raw;
  if (type === 'equal') raw = sel.map(() => a / sel.length);
  else if (type === 'shares') { const t = sel.reduce((s, x) => s + (+x.v || 0), 0); raw = sel.map((x) => (t ? (a * (+x.v || 0)) / t : 0)); }
  else if (type === 'percent') raw = sel.map((x) => (a * (+x.v || 0)) / 100);
  else raw = sel.map((x) => +x.v || 0);
  const out = raw.map(r2);
  if (type !== 'exact' && out.length) { const diff = r2(a - out.reduce((s, x) => s + x, 0)); out[out.length - 1] = r2(out[out.length - 1] + diff); }
  return out;
}
function tripBalances(members, exps, splits, pays, cps, refs = []) {
  const b = {}; members.forEach((x) => { b[x.id] = { paid: 0, owed: 0, net: 0 }; });
  cps.forEach((c) => { if (b[c.member_id]) b[c.member_id].paid += +c.amount; });
  splits.forEach((s) => { if (b[s.member_id]) b[s.member_id].owed += +s.owed; });
  // refunds: the receiver is holding that cash (counts against what they paid); everyone's share of the expense shrinks in proportion
  refs.forEach((r) => {
    if (b[r.received_by]) b[r.received_by].paid -= +r.amount;
    const e = exps.find((x) => x.id === r.expense_id); if (!e || !(+e.amount > 0)) return;
    const f = +r.amount / +e.amount;
    splits.forEach((sp) => { if (sp.expense_id === r.expense_id && b[sp.member_id]) b[sp.member_id].owed -= +sp.owed * f; });
  });
  members.forEach((x) => { b[x.id].net = b[x.id].paid - b[x.id].owed; });
  pays.forEach((p) => { if (b[p.from_member]) b[p.from_member].net += +p.amount; if (b[p.to_member]) b[p.to_member].net -= +p.amount; });
  const cr = [], de = [];
  members.forEach((x) => { const n = r2(b[x.id].net); if (n > 0.5) cr.push({ id: x.id, n }); else if (n < -0.5) de.push({ id: x.id, n: -n }); });
  cr.sort((a, c) => c.n - a.n); de.sort((a, c) => c.n - a.n);
  const moves = []; let i = 0, j = 0;
  while (i < de.length && j < cr.length) { const t = r2(Math.min(de[i].n, cr[j].n)); moves.push({ from: de[i].id, to: cr[j].id, amount: t }); de[i].n = r2(de[i].n - t); cr[j].n = r2(cr[j].n - t); if (de[i].n <= 0.5) i++; if (cr[j].n <= 0.5) j++; }
  return { b, moves };
}

async function getRate() {
  try { const mn = +localStorage.getItem('usdrate_manual'); if (mn > 50) return { rate: mn, manual: true, asof: ymd(new Date()) }; } catch {}
  try { const c = JSON.parse(localStorage.getItem('usdrate') || 'null'); if (c && Date.now() - c.t < 6 * 36e5) return c; } catch {}
  const srcs = [
    async () => (await (await fetch('https://open.er-api.com/v6/latest/USD')).json()).rates.PKR,
    async () => (await (await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json')).json()).usd.pkr,
  ];
  for (const f of srcs) { try { const r = +(await f()); if (r > 50) { const o = { rate: r, t: Date.now(), asof: ymd(new Date()) }; try { localStorage.setItem('usdrate', JSON.stringify(o)); } catch {} return o; } } catch {} }
  try { const c = JSON.parse(localStorage.getItem('usdrate') || 'null'); if (c) return { ...c, stale: true }; } catch {}
  return { rate: 280, asof: null, stale: true, fallback: true };
}
const usdRate = (D) => D.rate?.rate || 280;
const assetPkr = (a, D) => +a.value * (a.currency === 'USD' ? usdRate(D) : 1);
const assetsTotal = (D) => (D.assets || []).reduce((t, a) => t + assetPkr(a, D), 0);
const AKIND = { home: ['🏠', 'Home'], plot: ['📐', 'Plot'], property: ['🏢', 'Property'], gold: ['🪙', 'Gold'], investment: ['📈', 'Investment'], savings: ['💵', 'Savings'], other: ['📦', 'Other'] };
const goalAsset = (D) => D.goals.filter((g) => g.in_networth !== false && (!g.user_id || g.user_id === D.profile?.id)).reduce((t, g) => t + +g.saved, 0);

function PlayerAdd({ options, onPick, label = 'Add a player…' }) {
  const [nw, setNw] = useState(false); const [t, setT] = useState('');
  const go = () => { if (t.trim()) { onPick({ name: t.trim() }); setT(''); setNw(false); } };
  if (nw) return (
    <div className="row" style={{ gap: 8, marginBottom: 10 }}>
      <input autoFocus style={{ flex: 1, margin: 0 }} placeholder="New player name" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
      <button type="button" className="btn sm" onClick={go}>Add</button>
      <button type="button" className="btn sm ghost" onClick={() => { setNw(false); setT(''); }}>✕</button>
    </div>);
  return (
    <select value="" onChange={(e) => { const v = e.target.value; if (v === '__new') setNw(true); else if (v) onPick(options.find((o) => o.key === v)); }}>
      <option value="">{label}</option>
      {options.map((o) => <option key={o.key} value={o.key}>{o.name}{o.hint ? ' · ' + o.hint : ''}</option>)}
      <option value="__new">➕ New player…</option>
    </select>);
}
const uniqNames = (arr) => { const seen = new Set(); return arr.filter((n) => { const k = n.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };

function Swipe({ left, right, children }) {
  const [x, setX] = useState(0); const [drag, setDrag] = useState(false); const st = useRef(null); const W = 92, FULL = 170;
  const down = (e) => { st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, b: x, lock: null }; };
  const move = (e) => { const t = st.current; if (!t) return; const dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y; if (t.lock === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { t.lock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'; if (t.lock === 'h') setDrag(true); } if (t.lock !== 'h') return; let v = t.b + dx; if ((v > 0 && !left) || (v < 0 && !right)) v = 0; const a = Math.abs(v); const e2 = a > W ? W + (a - W) * 0.35 : a; setX(Math.sign(v) * e2); };
  const fire = (f) => { setX(0); setTimeout(f, 180); };
  const up = () => { const t = st.current; st.current = null; setDrag(false); if (!t || t.lock !== 'h') return; if (x > FULL * 0.62 && left) return fire(left.fn); if (x < -FULL * 0.62 && right) return fire(right.fn); setX(x > W * 0.5 ? W : x < -W * 0.5 ? -W : 0); };
  const k = Math.min(Math.abs(x) / W, 1);
  const lay = (side, g, a) => a && <button type="button" onClick={() => fire(a.fn)} style={{ position: 'absolute', top: 0, bottom: 10, left: 0, right: 0, border: 0, borderRadius: 18, background: g, color: '#fff', fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: side === 'l' ? 'flex-start' : 'flex-end', padding: '0 22px', opacity: (side === 'l' ? x > 0 : x < 0) ? k : 0, pointerEvents: (side === 'l' ? x > 0 : x < 0) ? 'auto' : 'none' }}><span style={{ transform: 'scale(' + (0.85 + 0.15 * k) + ')', textShadow: '0 0 14px rgba(255,255,255,.6)' }}>{a.label}</span></button>;
  return (<div style={{ position: 'relative' }}>
    {lay('l', 'linear-gradient(90deg, rgba(92,242,200,.75), rgba(156,143,240,.35) 55%, rgba(156,143,240,0))', left)}
    {lay('r', 'linear-gradient(270deg, rgba(255,122,128,.8), rgba(255,122,182,.35) 55%, rgba(255,122,182,0))', right)}
    <div onTouchStart={down} onTouchMove={move} onTouchEnd={up} style={{ transform: 'translateX(' + x + 'px)', transition: drag ? 'none' : 'transform .38s cubic-bezier(.2,.9,.25,1.1)', position: 'relative', touchAction: 'pan-y', filter: k > 0 ? 'saturate(' + (1 + 0.3 * k) + ')' : 'none' }}>{children}</div></div>);
}
function Toast({ t, onUndo, onClose }) {
  useEffect(() => { if (!t) return; const id = setTimeout(onClose, 6000); return () => clearTimeout(id); }, [t]); // eslint-disable-line
  if (!t) return null;
  return <div style={{ position: 'fixed', left: 16, right: 16, bottom: 92, zIndex: 50, background: 'rgba(30,24,70,.96)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, backdropFilter: 'blur(18px)' }}><span style={{ flex: 1 }}>{t.msg}</span><button className="btn sm" style={{ width: 'auto', margin: 0 }} onClick={onUndo}>Undo</button></div>;
}
function PadelAll({ D, m, back, load }) {
  const pk = [...(D.pad?.packages || [])].sort((a, b) => ((a.paid_on || '') + (a.created_at || '')).localeCompare((b.paid_on || '') + (b.created_at || '')));
  const [sel, setSel] = useState(null); const [open, setOpen] = useState(null); const [busy, setBusy] = useState(false); const [toast, setToast] = useState(null);
  const [tok, setTok] = useState(null); const [shareOpen, setShareOpen] = useState(false); const [copied, setCopied] = useState(false);
  useEffect(() => { supabase.from('padel_all_shares').select('share_token').maybeSingle().then(({ data }) => setTok(data?.share_token || null)); }, []);
  const shareUrl = tok && typeof window !== 'undefined' ? window.location.origin + '/pa/' + tok : '';
  async function makeLink() { const t = crypto.randomUUID(); const { data: u } = await supabase.auth.getUser(); const { error } = await supabase.from('padel_all_shares').upsert({ owner_id: u.user.id, share_token: t }); if (error) return alert(error.message); setTok(t); }
  async function stopLink() { if (!confirm('Stop sharing? The current link will stop working for everyone.')) return; const { error } = await supabase.from('padel_all_shares').delete().not('owner_id', 'is', null); if (error) return alert(error.message); setTok(null); }
  async function copyLink() { try { if (navigator.share) { await navigator.share({ title: 'Padel Split · all packages', url: shareUrl }); return; } } catch { return; } try { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { prompt('Copy this link', shareUrl); } }
  const on = (id) => !sel || sel.includes(id);
  const per = pk.map((k) => { const f = (a) => (a || []).filter((x) => x.package_id === k.id); const pl = f(D.pad.players); const C = padelCalc(k, pl, f(D.pad.sessions), f(D.pad.sp), f(D.pad.pays), f(D.pad.extras), f(D.pad.pkpay)); return { k, pl, C }; });
  const { key, names, net, by, ppl, moves, owed, nOwe } = padelCombine(per.filter((x) => on(x.k.id)));
  const fmt = (v) => Math.round(v).toLocaleString('en-US');
  async function markPaid(mv) {
    setBusy(true);
    // oldest package first: where both people exist, clear what the first owes / the second is owed
    let left = mv.amt; const rows = [];
    const live = per.filter((x) => on(x.k.id));
    const pick = (cap) => { for (const { k, pl, C } of live) { if (left <= 0.01) break; const a = pl.find((q) => key(q.name) === mv.from), b = pl.find((q) => key(q.name) === mv.to); if (!a || !b) continue; const ca = cap ? Math.max(-(C.P[a.id]?.net || 0), 0) : left, cb = cap ? Math.max(C.P[b.id]?.net || 0, 0) : left; const used = rows.filter((x) => x.package_id === k.id).reduce((t, x) => t + x.amount, 0); const v = r2(Math.min(left, ca - used, cb - used)); if (v > 0.01) { rows.push({ package_id: k.id, player_id: a.id, to_player_id: b.id, amount: v }); left = r2(left - v); } } };
    pick(true); if (left > 0.01) pick(false);
    if (!rows.length) { setBusy(false); return alert('These two players are not in the same package, so this payment cannot be recorded here.'); }
    const { data, error } = await supabase.from('padel_payments').insert(rows).select();
    setBusy(false); if (error) return alert(error.message);
    setToast({ msg: 'Marked paid ' + fmt(mv.amt), undo: async () => { await supabase.from('padel_payments').delete().in('id', (data || []).map((x) => x.id)); } });
    await load();
  }
  const undo = async () => { const t = toast; setToast(null); if (t?.undo) { await t.undo(); await load(); } };
  const waText = (n) => 'Hi ' + names[n] + ', for padel you ' + (net[n] < 0 ? 'owe Rs ' + fmt(-net[n]) : 'are owed Rs ' + fmt(net[n])) + ' across ' + by[n].filter((x) => Math.abs(x.v) > 0.5).length + ' package(s): ' + by[n].filter((x) => Math.abs(x.v) > 0.5).map((x) => x.k.name + ' ' + (x.v < 0 ? '' : '-') + fmt(Math.abs(x.v))).join(' · ');
  return (<>
    <button className="back" onClick={back}>‹</button><div className="row"><h1>All packages</h1><button className="btn sm ghost" style={{ width: 'auto', margin: 0 }} onClick={() => setShareOpen(!shareOpen)}>🔗 Share</button></div>
    {shareOpen && <div className="card"><b>Share all packages (view-only)</b><p className="mut" style={{ margin: '4px 0 10px' }}>Anyone with the link sees the combined who-owes-whom, always up to date. They cannot edit and need no login.</p>
      {!tok ? <button className="btn sm" onClick={makeLink}>Create link</button> : (<><input readOnly value={shareUrl} onFocus={(e) => e.target.select()} /><div className="row" style={{ gap: 8 }}><button className="btn sm" onClick={copyLink}>{copied ? 'Copied ✓' : 'Share / Copy link'}</button><button className="btn sm ghost" onClick={stopLink}>Stop sharing</button></div></>)}</div>}<p className="mut" style={{ margin: '4px 0 12px' }}>Combined who-owes-whom. Payments clear the oldest package first.</p>
    <div style={{ margin: '0 0 12px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <button className={'btn sm' + (!sel ? '' : ' ghost')} style={{ width: 'auto', margin: 0 }} onClick={() => setSel(null)}>All ({pk.length})</button>
      {pk.map((k) => <button key={k.id} className={'btn sm' + (sel && sel.includes(k.id) ? '' : ' ghost')} style={{ width: 'auto', margin: 0 }} onClick={() => setSel(sel ? (sel.includes(k.id) ? (sel.length === 1 ? null : sel.filter((x) => x !== k.id)) : [...sel, k.id]) : [k.id])}>{k.name}</button>)}
    </div>
    <div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Still to collect across {sel ? sel.length : pk.length} package{(sel ? sel.length : pk.length) === 1 ? '' : 's'}</div><div className="big">{m(owed)}</div><div style={{ fontSize: 13, marginTop: 4 }}>{nOwe} {nOwe === 1 ? 'person owes' : 'people owe'}</div></div>
    {ppl.length === 0 && <p className="empty">Everyone is cleared. 🎉</p>}
    {ppl.length > 0 && <div className="card"><b>Who owes whom</b>
      {ppl.map((n) => <div key={n}><button type="button" className="row" style={{ width: '100%', background: 'none', border: 0, color: 'inherit', padding: '10px 0', textAlign: 'left' }} onClick={() => setOpen(open === n ? null : n)}><span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="dot">{names[n][0]?.toUpperCase()}</span><span><b>{names[n]}</b><div className="mut">{by[n].filter((x) => Math.abs(x.v) > 0.5).length} package{by[n].filter((x) => Math.abs(x.v) > 0.5).length === 1 ? '' : 's'} {open === n ? '▴' : '▾'}</div></span></span><b className={net[n] > 0.5 ? 'pos' : net[n] < -0.5 ? 'neg' : ''}>{net[n] > 0.5 ? 'gets ' + m(net[n]) : net[n] < -0.5 ? 'owes ' + m(-net[n]) : 'settled'}</b></button>
        {open === n && <div style={{ padding: '0 0 10px 46px' }}>
          {by[n].filter((x) => Math.abs(x.v) > 0.5).map((x) => <div key={x.k.id} className="row mut" style={{ padding: '3px 0' }}><span>{x.k.name}</span><span className={x.v > 0 ? 'pos' : 'neg'}>{x.v > 0 ? '+' : '−'}{fmt(Math.abs(x.v))}</span></div>)}
          <a className="btn sm ghost" style={{ width: 'auto', margin: '8px 0 0', textDecoration: 'none', display: 'inline-block' }} target="_blank" rel="noreferrer" href={'https://wa.me/?text=' + encodeURIComponent(waText(n))}>💬 Send reminder</a></div>}
      </div>)}
    </div>}
    {moves.length > 0 && <div className="card"><b>How to settle up</b><div className="mut" style={{ margin: '2px 0 6px' }}>fewest payments across all packages</div>
      {moves.map((mv) => <div key={mv.from + mv.to} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}><b>{names[mv.from]} → {names[mv.to]}</b><div className="mut">pays {m(mv.amt)}</div></div><button className="btn sm" disabled={busy} onClick={() => markPaid(mv)}>Mark paid</button></div>)}</div>}
    <div style={{ height: 96 }} />
    <Toast t={toast} onUndo={undo} onClose={() => setToast(null)} />
  </>);
}
function Padel({ D, uid, m, go, preset, setPreset, load }) {
  const me = (D.profile?.full_name || 'Me').split(' ')[0];
  const blank = { name: '', amount: '', hours: '', upfront: 'full', part: '', payer: me, others: [], paid_on: ymd(new Date()) };
  const known = uniqNames([me, ...((D.pad?.players || []).map((x) => x.name))]);
  const [newPayer, setNewPayer] = useState(false);
  const [list, setList] = useState([]); const [ready, setReady] = useState(false); const [cur, setCur] = useState(null);
  const [f, setF] = useState(blank); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const L = useCallback(async () => { const { data, error } = await supabase.from('padel_packages').select('*').order('created_at', { ascending: false }); if (error) setErr('Could not load packages: ' + error.message); setList(data || []); setReady(true); }, []);
  const [t0, setT0] = useState('ses'); const [add0, setAdd0] = useState(false); const [pay0, setPay0] = useState(false); const [allV, setAllV] = useState(false);
  useEffect(() => { L(); }, [L, uid]);
  useEffect(() => { if (preset?.padel && list.length) { setT0(preset.tab || 'ses'); setAdd0(!!preset.add); setCur(list[0]); setPreset(null); } }, [list]); // eslint-disable-line
  async function create(e) {
    e.preventDefault(); setErr('');
    if (f.upfront === 'partial' && !(+f.part > 0 && +f.part < +f.amount)) return setErr('Partly paid: enter an amount more than 0 and less than the package price.');
    setBusy(true);
    const { data, error } = await supabase.from('padel_packages').insert({ name: f.name, total_amount: +f.amount, total_hours: +f.hours, paid_on: f.paid_on }).select().single();
    if (error) { setBusy(false); return setErr(error.message); }
    const paidNow = f.upfront === 'full' ? +f.amount : f.upfront === 'partial' ? +f.part : 0;
    const payer = f.payer.trim() || me;
    const others = uniqNames(f.others).filter((x) => x.toLowerCase() !== payer.toLowerCase());
    const { data: pls, error: e2 } = await supabase.from('padel_players').insert([payer, ...others].map((n, i) => ({ package_id: data.id, name: n, is_payer: i === 0 }))).select();
    if (e2) { setBusy(false); return setErr(e2.message); }
    if (paidNow > 0) { const pid = (pls || []).find((x) => x.is_payer)?.id; const { error: e0 } = await supabase.from('padel_package_payments').insert({ package_id: data.id, amount: paidNow, paid_on: f.paid_on, paid_by: pid }); if (e0) { setBusy(false); return setErr(e0.message); } }
    setBusy(false);
    setF(blank); setNewPayer(false); await L(); load(); setCur(data);
  }
  async function delPkg(p) {
    if (!confirm('Delete the whole package "' + p.name + '" with all its sessions, players and payments? This cannot be undone.')) return;
    const { error } = await supabase.from('padel_packages').delete().eq('id', p.id);
    if (error) return setErr(error.message);
    await L(); if (load) load();
  }
  if (allV) return <PadelAll D={D} m={m} back={() => { setAllV(false); L(); }} load={load} />;
  if (cur) return <PadelDetail pk={cur} tab0={t0} add0={add0} pay0={pay0} m={m} load={load} known={known} back={() => { setCur(null); setPay0(false); L(); load(); }} />;
  return (
    <>
      <Back go={go} /><h1>Padel Split</h1><p className="mut" style={{ margin: '4px 0 16px' }}>One person pays the monthly package upfront. Each session is split only between the players who played.</p>
      {err && <div className="err">{err}</div>}
      {!ready && <p className="empty">Loading packages…</p>}
      {ready && list.length === 0 && <p className="empty">No packages yet. Create one below.</p>}
      {ready && list.length > 1 && (() => { const tot = list.reduce((t, k) => { const f = (a) => (a || []).filter((x) => x.package_id === k.id); const C = padelCalc(k, f(D.pad?.players), f(D.pad?.sessions), f(D.pad?.sp), f(D.pad?.pays), f(D.pad?.extras), f(D.pad?.pkpay)); return t + C.toCollect; }, 0); return <button className="menu" style={{ background: 'linear-gradient(135deg, rgba(156,143,240,.35), rgba(24,224,176,.25))' }} onClick={() => setAllV(true)}><span className="dot">📊</span><span style={{ flex: 1 }}><b>All packages</b><br /><span className="mut">combined who-owes-whom</span></span><b className={tot > 0.5 ? 'pos' : ''}>{tot > 0.5 ? m(tot) + ' ›' : '›'}</b></button>; })()}
      {list.map((p) => <Swipe key={p.id} left={{ label: '💰 Pay', fn: () => { setPay0(true); setCur(p); } }} right={{ label: '🗑 Delete', fn: () => delPkg(p) }}><div className="row" style={{ gap: 8, alignItems: 'stretch' }}><button className="menu" style={{ flex: 1 }} onClick={() => setCur(p)}><span className="dot">🎾</span><span style={{ flex: 1 }}><b>{p.name}</b><br /><span className="mut">{m(p.total_amount)} · {+p.total_hours} hrs{(() => { const pa = (D.pad?.pkpay || []).filter((z) => z.package_id === p.id).reduce((t, z) => t + +z.amount, 0); return pa >= +p.total_amount - 0.5 ? '' : pa <= 0 ? ' · not paid yet' : ' · ' + Math.round(pa).toLocaleString('en-US') + ' paid'; })()}</span></span>›</button></div></Swipe>)}
      <h2>New package</h2>
      <form onSubmit={create}>
        <input placeholder="Name, e.g. December package" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        {f.name.trim() && <input type="number" inputMode="decimal" min="1" step="any" placeholder="Package price paid upfront (PKR)" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required />}
        {f.name.trim() && +f.amount > 0 && <input type="number" inputMode="decimal" min="0.5" step="any" placeholder="Total hours in package, e.g. 20" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} required />}
        {+f.amount > 0 && +f.hours > 0 && <p className="mut" style={{ margin: '-4px 0 10px' }}>That is {m(f.amount / f.hours)} per hour.</p>}
        {f.name.trim() && +f.amount > 0 && +f.hours > 0 && (<>
          <div className="mut" style={{ marginBottom: 4 }}>Package payment to the venue</div>
          <div className="seg" style={{ marginBottom: 8 }}>{[['full', '✓ Paid in full'], ['partial', '◐ Partly paid'], ['none', '○ Not paid yet']].map(([k, l]) => <button type="button" key={k} className={f.upfront === k ? 'on' : ''} onClick={() => setF({ ...f, upfront: k })}>{l}</button>)}</div>
          {f.upfront === 'partial' && <input type="number" inputMode="decimal" min="1" step="any" placeholder={'Amount paid so far (less than ' + Math.round(+f.amount).toLocaleString('en-US') + ')'} value={f.part} onChange={(e) => setF({ ...f, part: e.target.value })} required />}
          {f.upfront === 'none' && <p className="mut" style={{ margin: '0 0 10px' }}>Nothing is owed between players until the package is paid. Record payments later from the package.</p>}
        </>)}
        {f.name.trim() && +f.amount > 0 && +f.hours > 0 && (f.upfront !== 'partial' || +f.part > 0) && (<>
        <div className="mut" style={{ marginBottom: 4 }}>{f.upfront === 'none' ? 'Will pay the package' : 'Paid upfront by'}</div>
        {newPayer
          ? <div className="row" style={{ gap: 8, marginBottom: 10 }}><input autoFocus style={{ flex: 1, margin: 0 }} placeholder="New player name" value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })} required /><button type="button" className="btn sm ghost" onClick={() => { setNewPayer(false); setF({ ...f, payer: me }); }}>✕</button></div>
          : <select value={f.payer} onChange={(e) => { if (e.target.value === '__new') { setNewPayer(true); setF({ ...f, payer: '' }); } else { const v = e.target.value; const prev = (f.payer || '').trim(); const rest = f.others.filter((n) => n.toLowerCase() !== v.toLowerCase()); setF({ ...f, payer: v, others: f.others.some((n) => n.toLowerCase() === v.toLowerCase()) && prev ? uniqNames([...rest, prev]) : rest }); } }}>{f.others.length > 0 && <optgroup label="Players added to this package">{f.others.map((n) => <option key={'o' + n} value={n}>{n}</option>)}</optgroup>}<optgroup label={f.others.length ? 'Other known players' : 'Players'}>{uniqNames([f.payer, ...known]).filter((n) => !f.others.some((x) => x.toLowerCase() === n.toLowerCase())).map((n) => <option key={n} value={n}>{n}</option>)}</optgroup><option value="__new">➕ New player…</option></select>}
        {(f.payer || '').trim() && <div className="mut" style={{ marginBottom: 4 }}>Other players</div>}
        {(f.payer || '').trim() && f.others.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>{f.others.map((n) => <span key={n} className="pill" style={{ cursor: 'pointer' }} onClick={() => setF({ ...f, others: f.others.filter((x) => x !== n) })}>{n} ✕</span>)}</div>}
        {(f.payer || '').trim() && <PlayerAdd label={f.others.length ? 'Add another player…' : 'Add a player…'} options={known.filter((n) => n.toLowerCase() !== (f.payer || '').trim().toLowerCase() && !f.others.some((x) => x.toLowerCase() === n.toLowerCase())).map((n) => ({ key: 'n' + n, name: n }))} onPick={(o) => { if (o && !f.others.some((x) => x.toLowerCase() === o.name.toLowerCase())) setF({ ...f, others: [...f.others, o.name] }); }} />}
        </>)}
        {f.name.trim() && +f.amount > 0 && +f.hours > 0 && (f.upfront !== 'partial' || +f.part > 0) && f.others.length > 0 && (<>
          <div className="mut" style={{ marginBottom: 4 }}>Package date</div>
          <input type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} />
          <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create package'}</button>
        </>)}
        {!(f.name.trim() && +f.amount > 0 && +f.hours > 0 && (f.upfront !== 'partial' || +f.part > 0) && f.others.length > 0) && <p className="mut">Fill each step and the next one appears. Add at least one other player to finish.</p>}
      </form>
    </>
  );
}

function PadelDetail({ pk, tab0, add0, pay0, m, back, load, known = [] }) {
  const [toast, setToast] = useState(null);
  const [pl, setPl] = useState([]); const [ss, setSs] = useState([]); const [sp, setSp] = useState([]); const [py, setPy] = useState([]); const [ex, setEx] = useState([]); const [exFor, setExFor] = useState(null); const [openS, setOpenS] = useState(null); const [shareOpen, setShareOpen] = useState(false); const [tok, setTok] = useState(pk.share_token || null); const [copied, setCopied] = useState(false); const [xf, setXf] = useState({ title: 'Drinks', amount: '', by: '' });
  const [tab, setTab] = useState(tab0 || 'ses'); const [adding, setAdding] = useState(!!add0); const [editing, setEditing] = useState(null); const [nm, setNm] = useState('');
  const [pf, setPf] = useState({ from: '', to: '', amt: '' }); const [pp, setPp] = useState([]); const [ppOpen, setPpOpen] = useState(!!pay0); const [ppF, setPpF] = useState({ amt: '', on: ymd(new Date()), by: '' });
  const L = useCallback(async () => {
    const [a, b, c, d, e5, e6] = await Promise.all([
      supabase.from('padel_players').select('*').eq('package_id', pk.id).order('created_at'),
      supabase.from('padel_sessions').select('*').eq('package_id', pk.id).order('played_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('padel_session_players').select('*').eq('package_id', pk.id),
      supabase.from('padel_payments').select('*').eq('package_id', pk.id).order('created_at'),
      supabase.from('padel_session_extras').select('*').eq('package_id', pk.id).order('created_at'),
      supabase.from('padel_package_payments').select('*').eq('package_id', pk.id).order('created_at'),
    ]);
    setPp(e6.data || []); setPl(a.data || []); setSs(b.data || []); setSp(c.data || []); setPy(d.data || []); setEx(e5.data || []);
  }, [pk.id]);
  const R = async () => { await L(); if (load) await load(); };
  useEffect(() => { L(); }, [L]);
  const C = padelCalc(pk, pl, ss, sp, py, ex, pp);
  const nameOf = (id) => pl.find((x) => x.id === id)?.name || '?';
  const cleared = C.done && C.toCollect <= 0.5;
  const undo = async () => { const t = toast; setToast(null); if (t?.undo) { await t.undo(); R(); } };
  async function addPl(name) { const n = (name || '').trim(); if (!n) return; if (pl.some((x) => x.name.toLowerCase() === n.toLowerCase())) return alert(n + ' is already in this package.'); const { error } = await supabase.from('padel_players').insert({ package_id: pk.id, name: n }); if (error) return alert(error.message); R(); }
  async function renPl(x) { const v = prompt('Name', x.name); if (!v || !v.trim()) return; await supabase.from('padel_players').update({ name: v.trim() }).eq('id', x.id); R(); }
  async function delPl(x) { if (!confirm('Remove ' + x.name + '? Their sessions and payments are removed too.')) return; await supabase.from('padel_players').delete().eq('id', x.id); R(); }
  async function delSes(x) { if (!confirm('Delete this session? Those hours go back to the package.')) return; const { error } = await supabase.from('padel_sessions').delete().eq('id', x.id); if (error) return alert(error.message); R(); }
  async function payMove(from, to, amt) { if (!(amt > 0) || !from || !to || from === to) return; const { data: np } = await supabase.from('padel_payments').insert({ package_id: pk.id, player_id: from, to_player_id: to, amount: amt }).select().single(); if (np) setToast({ msg: 'Marked paid ' + Math.round(amt).toLocaleString('en-US'), undo: async () => { await supabase.from('padel_payments').delete().eq('id', np.id); } }); setPf({ from: '', to: '', amt: '' }); R(); }
  async function addExtra(e, ses) { e.preventDefault(); const by = xf.by || ses.ids[0]; if (!xf.title.trim() || !(+xf.amount > 0) || !by) return; await supabase.from('padel_session_extras').insert({ package_id: pk.id, session_id: ses.s.id, title: xf.title.trim(), amount: +xf.amount, paid_by: by }); setExFor(null); setXf({ title: 'Drinks', amount: '', by: '' }); R(); }
  async function delEx(x) { if (!confirm('Remove "' + x.title + '"?')) return; await supabase.from('padel_session_extras').delete().eq('id', x.id); R(); }
  async function delPay(x) { if (!confirm('Remove this payment?')) return; await supabase.from('padel_payments').delete().eq('id', x.id); R(); }
  const shareUrl = tok ? window.location.origin + '/p/' + tok : '';
  async function makeLink() { const t = crypto.randomUUID(); const { error } = await supabase.from('padel_packages').update({ share_token: t }).eq('id', pk.id); if (error) return alert(error.message); setTok(t); }
  async function stopLink() { if (!confirm('Stop sharing? The current link will stop working for everyone.')) return; const { error } = await supabase.from('padel_packages').update({ share_token: null }).eq('id', pk.id); if (error) return alert(error.message); setTok(null); }
  async function copyLink() { try { if (navigator.share) { await navigator.share({ title: pk.name + ' · Padel Split', url: shareUrl }); return; } } catch { return; } try { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { prompt('Copy this link', shareUrl); } }
  async function addPkPay(e) { e.preventDefault(); const a = +ppF.amt; if (!(a > 0)) return; if (a > C.unpaid + 0.01) return alert('Only ' + Math.round(C.unpaid).toLocaleString('en-US') + ' is left to pay on this package.'); const { data: np, error } = await supabase.from('padel_package_payments').insert({ package_id: pk.id, amount: a, paid_on: ppF.on, paid_by: ppF.by || C.payer?.id || null }).select().single(); if (error) return alert(error.message); if (np) setToast({ msg: 'Payment of ' + Math.round(a).toLocaleString('en-US') + ' added', undo: async () => { await supabase.from('padel_package_payments').delete().eq('id', np.id); } }); setPpF({ amt: '', on: ymd(new Date()), by: '' }); setPpOpen(false); R(); }
  async function delPkPay(z) { const { error } = await supabase.from('padel_package_payments').delete().eq('id', z.id); if (error) return alert(error.message); setToast({ msg: 'Payment removed', undo: async () => { await supabase.from('padel_package_payments').insert({ package_id: z.package_id, amount: z.amount, paid_on: z.paid_on, paid_by: z.paid_by }); } }); R(); }
  async function delPk() { if (!confirm('Delete the whole package "' + pk.name + '" with all sessions and payments? This cannot be undone.')) return; const { error } = await supabase.from('padel_packages').delete().eq('id', pk.id); if (error) return alert(error.message); back(); }
  return (
    <>
      <button className="back" onClick={back}>‹</button>
      <div className="row"><h1>{pk.name}</h1><span className="pill">{pl.length} players</span><button className="btn sm ghost" style={{ width: 'auto', margin: 0 }} onClick={delPk}>🗑 Delete package</button></div>
      <div className="row" style={{ marginBottom: 10 }}><button className="btn sm ghost" style={{ width: 'auto', margin: 0 }} onClick={() => setShareOpen(!shareOpen)}>🔗 {tok ? 'Share link' : 'Share (view-only)'}</button></div>
      {shareOpen && (
        <div className="card">
          {!tok ? (<><b>View-only link</b><p className="mut" style={{ margin: '6px 0 10px' }}>Anyone with the link can see the full padel adjustment, hours, sessions and who owes what. No login needed. They cannot change anything.</p><button className="btn" onClick={makeLink}>Create link</button></>) : (<>
            <b>Anyone with this link can view (not edit)</b>
            <input readOnly value={shareUrl} onFocus={(e) => e.target.select()} style={{ marginTop: 10, fontSize: 13 }} />
            <div className="row" style={{ gap: 8 }}><button className="btn sm" onClick={copyLink}>{copied ? 'Copied ✓' : 'Share / Copy link'}</button><button className="btn sm ghost" onClick={stopLink}>Stop sharing</button></div>
            <p className="mut" style={{ marginTop: 8 }}>Stop sharing turns the link off. Creating a new link later gives a different address.</p>
          </>)}
        </div>)}
      <div className="hero">
        <div style={{ opacity: .85, fontSize: 13 }}>Hours left in package</div>
        <div className="big">{C.left} <span style={{ fontSize: 18 }}>of {+pk.total_hours} hrs</span></div>
        <div className="bar" style={{ margin: '8px 0' }}><i style={{ width: Math.min(100, (C.used / +pk.total_hours) * 100) + '%' }} /></div>
        <div className="row" style={{ fontSize: 13, opacity: .92 }}><span>{m(pk.total_amount)} package · {C.payer?.name || '?'} pays</span><span>{m(C.rate)}/hr</span></div>
        <div style={{ fontSize: 13, marginTop: 6, fontWeight: 700 }}>{cleared ? '✓ Package complete and everyone is cleared' : C.done ? 'All hours used · still to collect ' + m(C.toCollect) : 'To collect so far ' + m(C.toCollect)}</div>
      </div>
      <div className="card">
        <div className="row"><b>Package payment</b><span className="pill" style={{ background: C.unpaid <= 0.5 ? 'rgba(92,242,200,.18)' : C.paid <= 0 ? 'rgba(255,122,128,.18)' : 'rgba(255,194,102,.18)' }}>{C.unpaid <= 0.5 ? '✓ Paid in full' : C.paid <= 0 ? '○ Not paid yet' : '◐ Partly paid'}</span></div>
        <div className="bar" style={{ margin: '10px 0 6px' }}><i style={{ width: Math.min(100, (C.paid / +pk.total_amount) * 100) + '%' }} /></div>
        <div className="row"><span className="pos">Paid {m(C.paid)}</span><span className={C.unpaid > 0.5 ? 'neg' : 'pos'}>{C.unpaid > 0.5 ? 'Still to pay ' + m(C.unpaid) : 'Nothing left'}</span></div>
        {pp.map((z) => <div key={z.id} className="row mut" style={{ marginTop: 6 }}><span>{(pl.find((x) => x.id === z.paid_by) || C.payer)?.name || 'Payer'} paid {m(z.amount)} to {pk.name} · {z.paid_on}</span><button className="back" style={{ width: 24, height: 24, margin: 0, fontSize: 11 }} onClick={() => delPkPay(z)}>✕</button></div>)}
        {C.unpaid > 0.5 && !ppOpen && <button className="btn sm ghost" style={{ width: 'auto', margin: '10px 0 0' }} onClick={() => setPpOpen(true)}>+ Add payment</button>}
        {ppOpen && <form onSubmit={addPkPay} style={{ marginTop: 10 }}><div className="mut" style={{ marginBottom: 4 }}>Paid by → to {pk.name}</div><select value={ppF.by || C.payer?.id || ''} onChange={(e) => setPpF({ ...ppF, by: e.target.value })}>{pl.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><input type="number" inputMode="decimal" min="1" step="any" max={C.unpaid} placeholder={'Amount (up to ' + Math.round(C.unpaid).toLocaleString('en-US') + ')'} value={ppF.amt} onChange={(e) => setPpF({ ...ppF, amt: e.target.value })} required /><input type="date" value={ppF.on} onChange={(e) => setPpF({ ...ppF, on: e.target.value })} /><div className="row" style={{ gap: 8 }}><button className="btn sm">Save payment</button><button type="button" className="btn sm ghost" onClick={() => setPpOpen(false)}>Cancel</button></div></form>}
        {C.unpaid > 0.5 && <p className="mut" style={{ margin: '8px 0 0' }}>Players owe whoever paid the venue, only for the part already paid. The rest is still due to the venue.</p>}
      </div>
      <div className="seg">{[['ses', 'Sessions'], ['bal', 'Who owes'], ['pl', 'Players']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'ses' && (<>
        {C.done && <div className="card"><b>All {+pk.total_hours} hours are used 🎉</b><div className="mut" style={{ marginTop: 4 }}>This package is full. Collect the balances in Who owes. Start a new package for the next month.</div></div>}
        {!C.done && !adding && <button className="btn" onClick={() => setAdding(true)} disabled={pl.length < 1}>+ Add session</button>}
        {adding && <PadelSession known={known} pk={pk} pl={pl} rate={C.rate} left={C.left} done={() => { setAdding(false); R(); }} cancel={() => setAdding(false)} />}
        <h2>Sessions played</h2>
        {C.rows.length === 0 && <p className="empty">No sessions yet.</p>}
        {C.rows.map(({ s, ids, cost, each, exs, xt, eachX, amt, type }) => editing === s.id ? (
          <PadelSession key={s.id} known={known} pk={pk} pl={pl} rate={C.rate} left={C.left} ses={s} ids={ids} spRows={sp.filter((x) => x.session_id === s.id)} xtra={xt} done={() => { setEditing(null); R(); }} cancel={() => setEditing(null)} />
        ) : (
          <Swipe key={s.id} left={{ label: '✎ Edit', fn: () => { setAdding(false); setEditing(s.id); } }} right={{ label: '🗑 Delete', fn: () => delSes(s) }}>
          <div className="card">
            <div className="row"><div><b>{s.played_on}</b><div className="mut">{+s.hours} hrs · {ids.length} players</div></div><div style={{ textAlign: 'right' }}><b style={{ fontSize: 20 }}>{m(cost + xt)}</b><div className="mut">session total</div></div></div>
            <div className="row mut" style={{ marginTop: 8 }}><span>Court {m(cost)}{xt > 0 ? ' + ' + exs.map((x) => x.title.toLowerCase()).join(' + ') + ' ' + m(xt) : ''}</span><span>{type === 'equal' ? m(each + eachX) + ' each' : { shares: 'by shares', percent: 'by %', exact: 'by amount', hours: 'by hours played' }[type]}</span></div>
            {s.note && <div className="mut" style={{ marginTop: 4 }}>📝 {s.note}</div>}
            <button className="btn sm ghost" style={{ width: 'auto', margin: '10px 0 0' }} onClick={() => setOpenS(openS === s.id ? null : s.id)}>{openS === s.id ? 'Hide details ▴' : 'Who owes what ▾'}</button>
            {openS === s.id && (<div style={{ marginTop: 8 }}>
              {ids.map((id) => <div key={id} className="row" style={{ padding: '6px 0', borderTop: '1px solid rgba(255,255,255,.06)' }}><span>{nameOf(id)}</span><b>{m((amt[id]?.court || 0) + (amt[id]?.extra || 0))}</b></div>)}
              {exs.map((x) => <div key={x.id} className="row mut" style={{ marginTop: 6 }}><span>🥤 {x.title} {m(x.amount)} · paid by {nameOf(x.paid_by)}</span><button className="back" style={{ width: 24, height: 24, margin: 0, fontSize: 11 }} onClick={() => delEx(x)}>✕</button></div>)}
            </div>)}
            {exFor === s.id && (
              <form onSubmit={(e) => addExtra(e, { s, ids })} style={{ marginTop: 10 }}>
                <input placeholder="What? e.g. Drinks, balls" value={xf.title} onChange={(e) => setXf({ ...xf, title: e.target.value })} required />
                <input type="number" inputMode="decimal" min="1" step="any" placeholder="Amount (PKR)" value={xf.amount} onChange={(e) => setXf({ ...xf, amount: e.target.value })} required />
                <div className="mut" style={{ marginBottom: 4 }}>Paid by (split between this session's {ids.length} players)</div>
                <select value={xf.by || ids[0] || ''} onChange={(e) => setXf({ ...xf, by: e.target.value })}>{pl.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <div className="row"><button type="button" className="btn ghost" style={{ marginRight: 8 }} onClick={() => setExFor(null)}>Cancel</button><button className="btn">Add</button></div>
              </form>)}
            <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end', gap: 8 }}><button className="btn sm ghost" onClick={() => { setExFor(s.id); setXf({ title: 'Drinks', amount: '', by: '' }); }}>+ Misc</button><button className="btn sm ghost" onClick={() => { setAdding(false); setEditing(s.id); }}>✎ Edit</button><button className="btn sm ghost" onClick={() => delSes(s)}>Delete</button></div>
          </div></Swipe>))}
      </>)}

      <Toast t={toast} onUndo={undo} onClose={() => setToast(null)} />
      {tab === 'bal' && (<>
        {pl.map((x) => { const p = C.P[x.id]; return (
          <div key={x.id} className="tx"><div className="dot">{x.name[0]?.toUpperCase()}</div>
            <div style={{ flex: 1 }}><b>{x.name}{x.is_payer ? ' · paid package' : ''}</b><div className="mut">{p.hours} hrs · court {m(p.share)}{p.extra ? ' · misc ' + m(p.extra) : ''}{p.spent ? ' · paid misc ' + m(p.spent) : ''}</div></div>
            <b className={p.net > 0.5 ? 'pos' : p.net < -0.5 ? 'neg' : ''}>{p.net > 0.5 ? 'gets ' + m(p.net) : p.net < -0.5 ? 'owes ' + m(-p.net) : 'settled'}</b></div>); })}
        {cleared && <p className="empty">Everything is cleared. 🎉</p>}
        {C.moves.length > 0 && (<>
          <h2>How to settle up</h2>
          {C.moves.map((mv) => <div key={mv.from + mv.to} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}><b>{nameOf(mv.from)} → {nameOf(mv.to)}</b><div className="mut">pays {m(mv.amt)}</div></div><a className="btn sm ghost" style={{ width: 'auto', margin: '0 6px 0 0', textDecoration: 'none' }} target="_blank" rel="noreferrer" href={'https://wa.me/?text=' + encodeURIComponent('Hi ' + nameOf(mv.from) + ', for padel (' + pk.name + ') you owe ' + nameOf(mv.to) + ' Rs ' + Math.round(mv.amt).toLocaleString('en-US') + '. Details: ' + (typeof window !== 'undefined' ? window.location.origin : '') + '/')}>💬</a><button className="btn sm" onClick={() => payMove(mv.from, mv.to, mv.amt)}>Mark paid</button></div>)}
        </>)}
        <h2>Record a payment</h2>
        <form onSubmit={(e) => { e.preventDefault(); payMove(pf.from || pl[0]?.id, pf.to || (pl.find((p) => p.id !== (pf.from || pl[0]?.id)) || {}).id, +pf.amt); }} className="card">
          <div className="mut" style={{ marginBottom: 4 }}>From</div>
          <select value={pf.from || pl[0]?.id || ''} onChange={(e) => setPf({ ...pf, from: e.target.value })}>{pl.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <div className="mut" style={{ marginBottom: 4 }}>To</div>
          <select value={pf.to || (pl.find((p) => p.id !== (pf.from || pl[0]?.id)) || {}).id || ''} onChange={(e) => setPf({ ...pf, to: e.target.value })}>{pl.filter((p) => p.id !== (pf.from || pl[0]?.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <input type="number" inputMode="decimal" min="1" step="any" placeholder="Amount (PKR)" value={pf.amt} onChange={(e) => setPf({ ...pf, amt: e.target.value })} required />
          <button className="btn">Record payment</button>
        </form>
        {py.length > 0 && <><h2>Payments made</h2>{py.map((x) => <div key={x.id} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}>{nameOf(x.player_id)} → {nameOf(x.to_player_id || C.payer?.id)}<div className="mut">{x.paid_on}</div></div><b>{m(x.amount)}</b><button className="back" style={{ width: 26, height: 26, margin: '0 0 0 8px', fontSize: 11 }} onClick={() => delPay(x)}>✕</button></div>)}</>}
      </>)}

      {tab === 'pl' && (<>
        {pl.map((x) => <div key={x.id} className="tx"><div className="dot">{x.name[0]?.toUpperCase()}</div><div style={{ flex: 1 }}><b>{x.name}</b><div className="mut">{x.is_payer ? 'Paid the package' : 'Player'}</div></div><button className="back" style={{ width: 28, height: 28, margin: '0 6px 0 0', fontSize: 12 }} onClick={() => renPl(x)}>✎</button>{!x.is_payer && <button className="back" style={{ width: 28, height: 28, margin: 0, fontSize: 12 }} onClick={() => delPl(x)}>✕</button>}</div>)}
        <h2>Add a player</h2>
        <PlayerAdd label="Choose a player…" options={known.filter((n) => !pl.some((x) => x.name.toLowerCase() === n.toLowerCase())).map((n) => ({ key: 'n' + n, name: n }))} onPick={(o) => addPl(o.name)} />
        <button className="btn ghost" style={{ marginTop: 18 }} onClick={delPk}>Delete this package</button>
      </>)}
    </>
  );
}

function PadelSession({ pk, pl, rate, left, done, cancel, ses, ids, spRows = [], xtra = 0, known = [] }) {
  const [f, setF] = useState(ses ? { played_on: ses.played_on, hours: String(+ses.hours), note: ses.note || '' } : { played_on: ymd(new Date()), hours: '2', note: '' });
  const [mx, setMx] = useState({ title: 'Drinks', amount: '', by: '' });
  const [picked, setPicked] = useState(ses ? pl.filter((p) => (ids || []).includes(p.id)).map((p) => ({ id: p.id, name: p.name, v: spRows.find((r) => r.player_id === p.id)?.weight ?? '' })) : []);
  const [type, setType] = useState(ses?.split_type || 'equal');
  const room = left + (ses ? +ses.hours : 0); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const cost = (+f.hours || 0) * rate;
  const fr = padelFrac(type, picked.map((x) => x.v));
  const mxAmt = !ses && +mx.amount > 0 ? +mx.amount : 0, xTot = ses ? +xtra || 0 : mxAmt, mxName = ses ? 'Drinks / misc' : (mx.title || 'Misc').trim() || 'Misc';
  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await save2(); } catch (x) { setErr('Could not save: ' + (x?.message || x)); } finally { setBusy(false); }
  }
  async function save2() {
    setErr('');
    const h = +f.hours;
    if (!(h > 0)) return setErr('Enter the hours played.');
    if (h > room + 0.001) return setErr(`Only ${room} hrs are available in this package.`);
    if (!picked.length) return setErr('Pick the players who played.');
    const tw = picked.reduce((a, x) => a + (+x.v || 0), 0);
    if (type === 'shares' && tw <= 0) return setErr('Enter at least one share.');
    if (type === 'hours' && (picked.some((x) => !(+x.v > 0) || +x.v > h + 0.001))) return setErr('Enter hours for every player (more than 0 and not more than ' + h + ').');
    if (type === 'percent' && Math.abs(tw - 100) > 0.01) return setErr('Percentages must add up to 100 (now ' + r2(tw) + ').');
    if (type === 'exact' && Math.abs(tw - (cost + xTot)) > 1) return setErr('Amounts must add up to the session total ' + fmt(cost + xTot) + ' (court + drinks). Now ' + fmt(tw) + '.');
    setBusy(true);
    // new names are added to this package first
    const res = [];
    for (const q of picked) {
      if (q.id) { res.push(q); continue; }
      const { data: np, error: pe } = await supabase.from('padel_players').insert({ package_id: pk.id, name: q.name }).select().single();
      if (pe) { setBusy(false); return setErr(pe.message); }
      res.push({ id: np.id, name: np.name, v: q.v });
    }
    let data, error;
    if (ses) { ({ error } = await supabase.from('padel_sessions').update({ played_on: f.played_on, hours: h, note: f.note || null, split_type: type }).eq('id', ses.id)); data = ses; if (!error) ({ error } = await supabase.from('padel_session_players').delete().eq('session_id', ses.id)); }
    else ({ data, error } = await supabase.from('padel_sessions').insert({ package_id: pk.id, played_on: f.played_on, hours: h, note: f.note || null, split_type: type }).select().single());
    if (error) { setBusy(false); return setErr(error.message); }
    const { error: e2 } = await supabase.from('padel_session_players').insert(res.map((p) => ({ session_id: data.id, player_id: p.id, package_id: pk.id, weight: type === 'equal' ? null : +p.v || 0 })));
    let e3 = null;
    if (!ses && +mx.amount > 0 && picked.length) e3 = (await supabase.from('padel_session_extras').insert({ package_id: pk.id, session_id: data.id, title: mx.title.trim() || 'Misc', amount: +mx.amount, paid_by: mx.by || res[0].id })).error;
    setBusy(false); if (e2 || e3) return setErr((e2 || e3).message); done();
  }
  return (
    <form onSubmit={save} className="card" style={{ marginBottom: 96 }}>
      <b>{ses ? 'Edit session' : 'New session'}</b>
      <input style={{ marginTop: 10 }} type="date" value={f.played_on} onChange={(e) => setF({ ...f, played_on: e.target.value })} />
      <div className="mut" style={{ marginBottom: 6 }}>Hours played ({room} available)</div>
      <div className="seg">{['1', '1.5', '2', '2.5', '3'].map((h) => <button type="button" key={h} className={f.hours === h ? 'on' : ''} onClick={() => setF({ ...f, hours: h })}>{h}</button>)}</div>
      <input type="number" inputMode="decimal" min="0.5" step="any" placeholder="Or type hours" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />
      {+f.hours > 0 && <div className="mut" style={{ marginBottom: 6 }}>Who played? Pick from the list, or add a new name.</div>}
      {picked.length > 0 && (<>
        <div className="seg" style={{ marginBottom: 6 }}>{[['equal', 'Equal'], ['hours', 'Hours'], ['shares', 'Shares'], ['percent', '%'], ['exact', 'Amount']].map(([k, l]) => <button type="button" key={k} className={type === k ? 'on' : ''} onClick={() => { setType(k); if (k === 'hours') setPicked(picked.map((q) => ({ ...q, v: f.hours }))); else if (type === 'hours') setPicked(picked.map((q) => ({ ...q, v: '' }))); }}>{l}</button>)}</div>
        {type !== 'equal' && <p className="mut" style={{ marginBottom: 8 }}>{{ hours: 'Enter the hours each player played (up to ' + (+f.hours || 0) + '). Cost is split by hours played', shares: 'Enter shares, e.g. 2 for someone who played double', percent: 'Percentages must add up to 100', exact: 'Enter what each person pays in total (court + drinks). Must add up to ' + fmt(cost + xTot) }[type]}{type === 'exact' ? '' : '. Drinks/misc follow the same ratio'}.</p>}
      </>)}
      {picked.map((x, i) => <div key={(x.id || 'n') + x.name} className="row" style={{ marginBottom: 6, padding: '8px 12px', borderRadius: 12, background: 'rgba(255,255,255,.06)', gap: 8 }}><span style={{ flex: 1 }}>{x.name}{pl.find((p) => p.id === x.id)?.is_payer ? ' · paid package' : ''}{!x.id ? ' · new' : ''}</span>
        {type !== 'equal' && <input style={{ width: 78, margin: 0, padding: 8 }} type="number" inputMode="decimal" step="any" min="0" placeholder={type === 'shares' ? 'shares' : type === 'percent' ? '%' : type === 'hours' ? 'hrs' : 'PKR'} value={x.v ?? ''} onChange={(e) => setPicked(picked.map((q, j) => (j === i ? { ...q, v: e.target.value } : q)))} />}
        <b style={{ minWidth: 76, textAlign: 'right' }}>{fmt((cost + xTot) * (fr[i] || 0))}</b>
        <button type="button" className="back" style={{ width: 26, height: 26, margin: 0, fontSize: 11 }} onClick={() => setPicked(picked.filter((_, j) => j !== i))}>✕</button></div>)}
      {+f.hours > 0 && <PlayerAdd label={picked.length ? 'Add another player…' : 'Choose a player…'} options={[
        ...pl.filter((p) => !picked.some((q) => q.id === p.id)).map((p) => ({ key: 'p' + p.id, id: p.id, name: p.name })),
        ...known.filter((n) => !pl.some((p) => p.name.toLowerCase() === n.toLowerCase()) && !picked.some((q) => q.name.toLowerCase() === n.toLowerCase())).map((n) => ({ key: 'n' + n, name: n, hint: 'new to this package' })),
      ]} onPick={(o) => { if (o && !picked.some((q) => q.name.toLowerCase() === o.name.toLowerCase())) setPicked([...picked, { id: o.id, name: o.name, v: type === 'hours' ? f.hours : '' }]); }} />}
      {picked.length > 0 && !ses && (<>
        <div className="mut" style={{ marginBottom: 6 }}>Drinks / misc paid by someone · optional</div>
        <div className="row" style={{ gap: 8 }}><input style={{ flex: 1 }} placeholder="What" value={mx.title} onChange={(e) => setMx({ ...mx, title: e.target.value })} /><input style={{ flex: 1 }} type="number" inputMode="decimal" min="1" step="any" placeholder="PKR" value={mx.amount} onChange={(e) => setMx({ ...mx, amount: e.target.value })} /></div>
        {+mx.amount > 0 && <select value={mx.by || picked[0]?.id || ''} onChange={(e) => setMx({ ...mx, by: e.target.value })}>{pl.map((p) => <option key={p.id} value={p.id}>Paid by {p.name}</option>)}</select>}
      </>)}
      {picked.length > 0 && (
        <div style={{ margin: '4px 0 12px', padding: '12px 14px', borderRadius: 14, background: 'rgba(92,242,200,.08)', border: '1px solid rgba(92,242,200,.25)' }}>
          <div className="row mut"><span>Court · {+f.hours || 0} hrs × {fmt(rate)}</span><span>{fmt(cost)}</span></div>
          {xTot > 0 && <div className="row mut" style={{ marginTop: 4 }}><span>{mxName}</span><span>{fmt(xTot)}</span></div>}
          <div className="row" style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,.12)' }}><b>Session total</b><b style={{ fontSize: 20 }}>{fmt(cost + xTot)}</b></div>
          {type === 'equal' && <div className="mut" style={{ marginTop: 4, textAlign: 'right' }}>{fmt((cost + xTot) / picked.length)} each · {picked.length} players</div>}
        </div>)}
      {picked.length > 0 && <input placeholder="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}
      {err && <div className="err">{err}</div>}
      <div className="row"><button type="button" className="btn ghost" onClick={cancel} style={{ marginRight: 8 }}>Cancel</button>{picked.length > 0 && <button className="btn" disabled={busy}>{busy ? 'Saving…' : ses ? 'Save changes' : 'Save session'}</button>}</div>
    </form>
  );
}


function Trips({ D, uid, m, go, preset, setPreset, load }) {
  const [trips, setTrips] = useState(D.trips || []); const [ready, setReady] = useState((D.trips || []).length > 0); const [cur, setCur] = useState(null);
  const [name, setName] = useState(''); const [err, setErr] = useState(''); const [t0, setT0] = useState('bal');
  const loadT = useCallback(async () => { const { data, error } = await supabase.from('trips').select('*').order('created_at', { ascending: false }); if (error) setErr('Could not load trips: ' + error.message); setTrips(data || []); setReady(true); }, []);
  useEffect(() => { loadT(); }, [loadT, uid]);
  useEffect(() => { if (preset?.trip && trips.length) { setT0(preset.tab || 'bal'); setCur(trips[0]); setPreset(null); } }, [trips]); // eslint-disable-line
  async function create(e) {
    e.preventDefault(); setErr('');
    const { data, error } = await supabase.from('trips').insert({ name }).select().single();
    if (error) return setErr(error.message);
    await supabase.from('trip_members').insert({ trip_id: data.id, user_id: uid, name: (D.profile?.full_name || 'Me').split(' ')[0] });
    setName(''); await loadT(); setCur(data);
  }
  if (cur) return <TripDetail trip={cur} tab0={t0} uid={uid} m={m} back={() => { setCur(null); loadT(); if (load) load(); }} />;
  return (
    <>
      <Back go={go} /><h1>Trip Split</h1><p className="mut" style={{ margin: '4px 0 16px' }}>Add your travel mates by name and split costs. For your own record.</p>
      {err && <p className="empty" style={{ color: 'var(--r)' }}>{err}</p>}
      {!ready && <p className="empty">Loading trips…</p>}
      {ready && trips.length === 0 && <p className="empty">No trips yet. Create one below.</p>}
      {ready && trips.length === 0 && <p className="mut" style={{ textAlign: 'center', fontSize: 12 }}>Signed in as {D.profile?.full_name || uid?.slice(0, 8)}</p>}
      {trips.map((t) => <button key={t.id} className="menu" onClick={() => setCur(t)}><span className="dot">✈️</span><span style={{ flex: 1 }}><b>{t.name}</b></span>›</button>)}
      <h2>Create a trip</h2>
      <form onSubmit={create}><input placeholder="Trip name, e.g. Hunza 2027" value={name} onChange={(e) => setName(e.target.value)} required />{err && <div className="err">{err}</div>}<button className="btn">Create trip</button></form>
    </>
  );
}

function TripDetail({ trip, tab0, uid, m, back }) {
  const [mem, setMem] = useState([]); const [exps, setExps] = useState([]); const [spl, setSpl] = useState([]); const [pays, setPays] = useState([]); const [cps, setCps] = useState([]); const [payFor, setPayFor] = useState(null); const [refs, setRefs] = useState([]); const [refFor, setRefFor] = useState(null); const [openM, setOpenM] = useState(null);
  const [tab, setTab] = useState(tab0 || 'bal'); const [adding, setAdding] = useState(false); const [nm, setNm] = useState('');
  const L = useCallback(async () => {
    const [a, b, c, d, e5, e6] = await Promise.all([
      supabase.from('trip_members').select('*').eq('trip_id', trip.id).order('created_at'),
      supabase.from('trip_expenses').select('*').eq('trip_id', trip.id).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('trip_splits').select('*').eq('trip_id', trip.id),
      supabase.from('trip_payments').select('*').eq('trip_id', trip.id),
      supabase.from('trip_expense_payments').select('*').eq('trip_id', trip.id).order('created_at'),
      supabase.from('trip_expense_refunds').select('*').eq('trip_id', trip.id).order('created_at'),
    ]);
    setMem(a.data || []); setExps(b.data || []); setSpl(c.data || []); setPays(d.data || []); setCps(e5.data || []); setRefs(e6.data || []);
  }, [trip.id]);
  useEffect(() => { L(); }, [L]);
  const nameOf = (id) => mem.find((x) => x.id === id)?.name || '?';
  const { b, moves } = tripBalances(mem, exps, spl, pays, cps, refs);
  const refTotal = refs.reduce((s, r) => s + +r.amount, 0);
  const total = exps.reduce((s, e) => s + +e.amount, 0) - refTotal;
  const paidTotal = cps.reduce((s, c) => s + +c.amount, 0) - refTotal;
  const pending = Math.max(r2(total - paidTotal), 0);
  const recvOf = (id) => refs.filter((r) => r.received_by === id).reduce((s, r) => s + +r.amount, 0);
  const expName = (id) => exps.find((x) => x.id === id)?.title || 'Expense';
  const trailOf = (id) => {
    const ev = [];
    cps.filter((c) => c.member_id === id).forEach((c) => ev.push({ d: c.paid_on, ic: '💳', t: 'Paid for ' + expName(c.expense_id), a: +c.amount }));
    refs.filter((r) => r.received_by === id).forEach((r) => ev.push({ d: r.refunded_on, ic: '↩️', t: 'Received refund · ' + expName(r.expense_id), a: +r.amount, neg: true, note: r.note }));
    pays.filter((p) => p.from_member === id).forEach((p) => ev.push({ d: p.paid_on, ic: '💸', t: 'Paid ' + nameOf(p.to_member) + ' (settle-up)', a: +p.amount }));
    pays.filter((p) => p.to_member === id).forEach((p) => ev.push({ d: p.paid_on, ic: '📥', t: 'Received from ' + nameOf(p.from_member) + ' (settle-up)', a: +p.amount, neg: true }));
    ev.sort((x, y) => String(y.d).localeCompare(String(x.d)));
    const sm = (f) => ev.filter(f).reduce((t2, v) => t2 + v.a, 0);
    return { ev, sum: { exp: sm((v) => v.ic === '💳'), ref: sm((v) => v.ic === '↩️'), out: sm((v) => v.ic === '💸'), inn: sm((v) => v.ic === '📥') } };
  };
  const refOf = (id) => refs.filter((r) => r.expense_id === id).reduce((s, r) => s + +r.amount, 0);
  const paidOf = (id) => cps.filter((c) => c.expense_id === id).reduce((s, c) => s + +c.amount, 0);
  async function addMem(e) { e.preventDefault(); if (!nm.trim()) return; await supabase.from('trip_members').insert({ trip_id: trip.id, name: nm.trim() }); setNm(''); L(); }
  async function delMem(x) { if (!confirm('Remove ' + x.name + '? Their expenses and shares will be deleted.')) return; await supabase.from('trip_members').delete().eq('id', x.id); L(); }
  async function delExp(x) { if (!confirm('Delete "' + x.title + '"?')) return; await supabase.from('trip_expenses').delete().eq('id', x.id); L(); }
  async function addPay(e, who, amt) { await supabase.from('trip_expense_payments').insert({ trip_id: trip.id, expense_id: e.id, member_id: who, amount: +amt }); setPayFor(null); L(); }
  async function addRef(e, who, amt, note, on) { const { error } = await supabase.from('trip_expense_refunds').insert({ trip_id: trip.id, expense_id: e.id, received_by: who, amount: +amt, note: note || null, refunded_on: on }); if (error) { alert(error.message); return setRefFor(null); } setRefFor(null); await L(); }
  async function delRef(r) { if (!confirm('Remove this refund?')) return; await supabase.from('trip_expense_refunds').delete().eq('id', r.id); L(); }
  async function delCp(c) { await supabase.from('trip_expense_payments').delete().eq('id', c.id); L(); }
  async function renMem(x) { const v = prompt('Name', x.name); if (!v || !v.trim()) return; await supabase.from('trip_members').update({ name: v.trim() }).eq('id', x.id); L(); }
  async function settle(mv, amt) { await supabase.from('trip_payments').insert({ trip_id: trip.id, from_member: mv.from, to_member: mv.to, amount: +amt }); L(); }
  async function delPay(x) { if (!confirm('Remove this payment?')) return; await supabase.from('trip_payments').delete().eq('id', x.id); L(); }
  return (
    <>
      <button className="back" onClick={back}>‹</button>
      <div className="row"><h1>{trip.name}</h1><span className="pill">{mem.length} people</span></div>
      <div className="stack"><div className="hero"><div style={{ opacity: .85, fontSize: 13 }}>Total trip spend{refTotal > 0 ? ' (after refunds)' : ''}</div><div className="big">{m(total)}</div><div className="row" style={{ fontSize: 13, opacity: .9 }}><span>{refTotal > 0 ? 'Refunded ' + m(refTotal) + ' · ' : ''}Paid {m(paidTotal)}</span><span>{pending > 0 ? 'Still to pay ' + m(pending) : 'All paid ✓'}</span></div><div style={{ opacity: .75, fontSize: 12, marginTop: 4 }}>{exps.length} expenses · about {m(mem.length ? total / mem.length : 0)} each</div></div></div>
      <div className="seg">{[['bal', 'Who owes'], ['exp', 'Expenses'], ['mem', 'People']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'bal' && (<>
        {mem.map((x) => { const n = r2(b[x.id]?.net || 0); const open = openM === x.id; const T = trailOf(x.id); return (
          <div key={x.id}>
            <div className="tx" style={{ cursor: 'pointer' }} onClick={() => setOpenM(open ? null : x.id)}><div className="dot">{x.name[0]?.toUpperCase()}</div>
              <div style={{ flex: 1 }}><b>{x.name}</b><div className="mut">Paid {m((b[x.id]?.paid || 0) + recvOf(x.id))} · Share {m(b[x.id]?.owed || 0)}{recvOf(x.id) > 0 ? ' · ↩️ holds refund ' + m(recvOf(x.id)) : ''}</div></div>
              <b className={n > 0.5 ? 'pos' : n < -0.5 ? 'neg' : ''}>{n > 0.5 ? 'gets ' + m(n) : n < -0.5 ? 'owes ' + m(-n) : 'settled'}</b><span className="mut" style={{ marginLeft: 8 }}>{open ? '▴' : '▾'}</span></div>
            {open && (
              <div className="card" style={{ marginTop: -4 }}>
                <b>{x.name}'s payment trail</b>
                <div className="row mut" style={{ marginTop: 8 }}><span>💳 Paid for expenses</span><b>{m(T.sum.exp)}</b></div>
                <div className="row mut"><span>↩️ Refunds received (holding)</span><b style={{ color: '#FFC266' }}>−{m(T.sum.ref)}</b></div>
                <div className="row mut"><span>💸 Settled — paid to others</span><b>{m(T.sum.out)}</b></div>
                <div className="row mut"><span>📥 Settled — received from others</span><b>−{m(T.sum.inn)}</b></div>
                <div className="row mut"><span>🧾 Share of all expenses</span><b>−{m(b[x.id]?.owed || 0)}</b></div>
                <div className="row" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,.12)' }}><b>Net</b><b className={n > 0.5 ? 'pos' : n < -0.5 ? 'neg' : ''}>{n > 0.5 ? 'gets ' + m(n) : n < -0.5 ? 'owes ' + m(-n) : 'settled'}</b></div>
                <div className="mut" style={{ margin: '12px 0 4px' }}>Every payment, newest first</div>
                {T.ev.length === 0 && <p className="empty">No payments yet.</p>}
                {T.ev.map((v, i) => <div key={i} className="row" style={{ padding: '7px 0', borderTop: '1px solid rgba(255,255,255,.06)' }}>
                  <span style={{ flex: 1 }}>{v.ic} {v.t}<div className="mut" style={{ fontSize: 11 }}>{v.d}{v.note ? ' · ' + v.note : ''}</div></span>
                  <b style={{ color: v.neg ? '#FFC266' : undefined }}>{v.neg ? '−' : '+'}{m(v.a)}</b></div>)}
              </div>)}
          </div>); })}
        <h2>How to settle up</h2>
        {moves.length === 0 && pending <= 0.5 && <p className="empty">Everyone is settled. 🎉</p>}
        {pending > 0.5 && <div className="card"><b>{m(pending)} still to pay</b><div className="mut" style={{ marginTop: 4 }}>Part payments are recorded. Add the remaining payments in Expenses, then settle between people here.</div></div>}
        {moves.map((mv) => <MovePay key={mv.from + mv.to} mv={mv} from={nameOf(mv.from)} to={nameOf(mv.to)} m={m} onPay={settle} />)}
        <h2>Record a payment</h2>
        <RecordPay mem={mem} b={b} m={m} onSave={(f, t, a) => settle({ from: f, to: t }, a)} />
        {refs.length > 0 && <><h2>↩️ Refunds received</h2>{refs.map((r) => { const ex = exps.find((x) => x.id === r.expense_id); return <div key={r.id} className="tx"><div className="dot">↩️</div><div style={{ flex: 1 }}><b>{ex?.title || 'Expense'}</b><div className="mut">{nameOf(r.received_by)} received · {r.refunded_on}{r.note ? ' · ' + r.note : ''}</div></div><b style={{ color: '#FFC266' }}>{m(r.amount)}</b><button className="back" style={{ width: 26, height: 26, margin: '0 0 0 8px', fontSize: 11 }} onClick={() => delRef(r)}>✕</button></div>; })}<div className="mut" style={{ margin: '4px 2px 0' }}>Total refunded {m(refTotal)} · each person's share is already reduced.</div></>}
        {pays.length > 0 && <><h2>Payments made</h2>{pays.map((p) => <div key={p.id} className="tx"><div className="dot">💸</div><div style={{ flex: 1 }}>{nameOf(p.from_member)} → {nameOf(p.to_member)}<div className="mut">{p.paid_on}</div></div><b>{m(p.amount)}</b><button className="back" style={{ width: 26, height: 26, margin: '0 0 0 8px', fontSize: 11 }} onClick={() => delPay(p)}>✕</button></div>)}</>}
      </>)}

      {tab === 'exp' && (<>
        {!adding && <button className="btn" onClick={() => setAdding(true)}>+ Add expense</button>}
        {adding && <ExpenseForm trip={trip} uid={uid} mem={mem} done={() => { setAdding(false); L(); }} cancel={() => setAdding(false)} />}
        <h2>All expenses</h2>
        {exps.length === 0 && <p className="empty">No expenses yet.</p>}
        {exps.map((e) => { const rf = refOf(e.id); const pd = paidOf(e.id); const net = r2(+e.amount - rf); const rem = Math.max(r2(+e.amount - pd), 0); const canRef = r2(pd - rf); const mine = cps.filter((c) => c.expense_id === e.id); const myRef = refs.filter((r) => r.expense_id === e.id); return (
          <div key={e.id} className="card">
            <div className="row"><div><b>{e.title}</b><div className="mut">{e.split_type} split · {e.spent_on}</div></div><div style={{ textAlign: 'right' }}><b>{m(net)}</b><div className="mut">{rf > 0 ? 'after refund · was ' + m(e.amount) : 'total'}</div></div></div>
            <div className="bar" style={{ margin: '12px 0 8px' }}><i style={{ width: Math.min(100, ((pd - rf) / Math.max(net, 1)) * 100) + '%' }} /></div>
            <div className="row"><span className="pos">Paid {m(pd - rf)}</span><span className={rem > 0 ? 'neg' : 'pos'}>{rem > 0 ? 'Remaining ' + m(rem) : 'Fully paid ✓'}</span></div>
            {mine.map((c) => <div key={c.id} className="row mut" style={{ marginTop: 6 }}><span>{nameOf(c.member_id)} paid {m(c.amount)} · {c.paid_on}</span><button className="back" style={{ width: 24, height: 24, margin: 0, fontSize: 11 }} onClick={() => delCp(c)}>✕</button></div>)}
            {myRef.map((r) => <div key={r.id} className="row" style={{ marginTop: 6, color: '#FFC266', fontSize: 13 }}><span>↩️ {nameOf(r.received_by)} received refund {m(r.amount)} · {r.refunded_on}{r.note ? ' · ' + r.note : ''}</span><button className="back" style={{ width: 24, height: 24, margin: 0, fontSize: 11 }} onClick={() => delRef(r)}>✕</button></div>)}
            {payFor === e.id && <AddPay mem={mem} rem={rem} def={e.paid_by} onSave={(w, amt) => addPay(e, w, amt)} onCancel={() => setPayFor(null)} />}
            {refFor === e.id && <RefundForm mem={mem} max={canRef} def={e.paid_by} onSave={(w, amt, note, on) => addRef(e, w, amt, note, on)} onCancel={() => setRefFor(null)} />}
            {payFor !== e.id && refFor !== e.id && (
              <div className="row" style={{ marginTop: 10, flexWrap: 'wrap', gap: 6 }}>
                {rem > 0 ? <button className="btn sm ghost" onClick={() => setPayFor(e.id)}>+ Add payment</button> : <span />}
                {canRef > 0.5 && <button className="btn sm ghost" onClick={() => setRefFor(e.id)}>↩️ Refund</button>}
                <button className="btn sm ghost" onClick={() => delExp(e)}>Delete</button></div>)}
          </div>); })}
      </>)}

      {tab === 'mem' && (<>
        {mem.map((x) => <div key={x.id} className="tx"><div className="dot">{x.name[0]?.toUpperCase()}</div><div style={{ flex: 1 }}><b>{x.name}</b><div className="mut">{x.user_id === uid ? 'You' : 'Trip mate'}</div></div><button className="back" style={{ width: 28, height: 28, margin: '0 6px 0 0', fontSize: 12 }} onClick={() => renMem(x)}>✎</button>{x.user_id !== uid && <button className="back" style={{ width: 28, height: 28, margin: 0, fontSize: 12 }} onClick={() => delMem(x)}>✕</button>}</div>)}
        <h2>Add a trip mate</h2>
        <form onSubmit={addMem}><input placeholder="Name, e.g. Bilal" value={nm} onChange={(e) => setNm(e.target.value)} /><button className="btn">Add person</button></form>
      </>)}
    </>
  );
}

function ExpenseForm({ trip, uid, mem, done, cancel }) {
  const me = mem.find((x) => x.user_id === uid);
  const [f, setF] = useState({ title: '', amount: '', paid_by: me?.id || mem[0]?.id || '', spent_on: ymd(new Date()) });
  const [type, setType] = useState('equal'); const [pm, setPm] = useState('full'); const [part, setPart] = useState('');
  const [sel, setSel] = useState(() => Object.fromEntries(mem.map((x) => [x.id, { on: true, v: '' }])));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const picked = mem.filter((x) => sel[x.id]?.on);
  const rows = picked.map((x) => ({ id: x.id, v: sel[x.id].v }));
  const owed = f.amount && picked.length ? calcOwed(type, f.amount, rows) : [];
  const setV = (id, v) => setSel({ ...sel, [id]: { ...sel[id], v } });
  const hint = { equal: '', shares: 'Enter shares, e.g. 2 for an adult, 1 for a child', percent: 'Percentages must add up to 100', exact: 'Amounts must add up to the total' }[type];
  async function save(e) {
    e.preventDefault(); setErr('');
    const a = +f.amount;
    if (!picked.length) return setErr('Pick at least one person to split with.');
    if (type === 'percent' && Math.abs(rows.reduce((s, x) => s + (+x.v || 0), 0) - 100) > 0.01) return setErr('Percentages must add up to 100.');
    if (type === 'exact' && Math.abs(owed.reduce((s, x) => s + x, 0) - a) > 0.5) return setErr('Amounts must add up to ' + a + '.');
    if (type === 'shares' && !rows.some((x) => +x.v > 0)) return setErr('Enter at least one share.');
    if (pm === 'part' && !(+part > 0 && +part <= a)) return setErr('Paid amount must be more than 0 and not more than the total.');
    setBusy(true);
    const { data, error } = await supabase.from('trip_expenses').insert({ trip_id: trip.id, paid_by: f.paid_by, title: f.title, amount: a, split_type: type, spent_on: f.spent_on }).select().single();
    if (error) { setBusy(false); return setErr(error.message); }
    const { error: e2 } = await supabase.from('trip_splits').insert(picked.map((x, i) => ({ trip_id: trip.id, expense_id: data.id, member_id: x.id, share: type === 'equal' ? null : +rows[i].v || 0, owed: owed[i] })));
    const paidNow = pm === 'full' ? a : pm === 'part' ? +part : 0;
    let e3 = null; if (paidNow > 0) e3 = (await supabase.from('trip_expense_payments').insert({ trip_id: trip.id, expense_id: data.id, member_id: f.paid_by, amount: paidNow, paid_on: f.spent_on })).error;
    setBusy(false); if (e2 || e3) return setErr((e2 || e3).message); done();
  }
  return (
    <form onSubmit={save} className="card">
      <b>New expense</b>
      <input style={{ marginTop: 10 }} placeholder="What was it? e.g. Hotel" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
      <input type="number" inputMode="decimal" min="1" step="any" placeholder="Total amount (PKR)" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required style={{ fontSize: 24, fontWeight: 700 }} />
      <div className="mut" style={{ marginBottom: 6 }}>Payment status</div>
      <div className="seg">{[['full', 'Fully paid'], ['part', 'Part paid'], ['none', 'Not paid yet']].map(([k, l]) => <button type="button" key={k} className={pm === k ? 'on' : ''} onClick={() => setPm(k)}>{l}</button>)}</div>
      {pm === 'part' && <input type="number" inputMode="decimal" min="1" step="any" placeholder="Amount paid so far (PKR)" value={part} onChange={(e) => setPart(e.target.value)} />}
      {pm !== 'none' && <div className="mut" style={{ marginBottom: 4 }}>Paid by</div>}
      {pm !== 'none' && <select value={f.paid_by} onChange={(e) => setF({ ...f, paid_by: e.target.value })}>{mem.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      <input type="date" value={f.spent_on} onChange={(e) => setF({ ...f, spent_on: e.target.value })} />
      <div className="mut" style={{ marginBottom: 6 }}>Split between</div>
      <div className="seg">{[['equal', 'Equal'], ['shares', 'Shares'], ['percent', '%'], ['exact', 'Amount']].map(([k, l]) => <button type="button" key={k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{l}</button>)}</div>
      {hint && <p className="mut" style={{ marginBottom: 8 }}>{hint}</p>}
      {mem.map((x) => { const on = sel[x.id]?.on; const i = picked.findIndex((p) => p.id === x.id); return (
        <div key={x.id} className="row" style={{ marginBottom: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}><input type="checkbox" style={{ width: 20, margin: 0 }} checked={!!on} onChange={(e) => setSel({ ...sel, [x.id]: { ...sel[x.id], on: e.target.checked } })} />{x.name}</label>
          {on && type !== 'equal' && <input style={{ width: 90, margin: 0, padding: 10 }} type="number" inputMode="decimal" step="any" placeholder={type === 'shares' ? 'shares' : type === 'percent' ? '%' : 'PKR'} value={sel[x.id].v} onChange={(e) => setV(x.id, e.target.value)} />}
          {on && owed[i] !== undefined && <b style={{ minWidth: 84, textAlign: 'right' }}>{fmt(owed[i])}</b>}
        </div>); })}
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</button>
      <button type="button" className="btn ghost" onClick={cancel}>Cancel</button>
    </form>
  );
}

function AddPay({ mem, rem, def, onSave, onCancel }) {
  const [who, setWho] = useState(def || mem[0]?.id); const [amt, setAmt] = useState(String(rem));
  return (
    <div style={{ marginTop: 10 }}>
      <div className="mut" style={{ marginBottom: 4 }}>Who paid</div>
      <select value={who} onChange={(e) => setWho(e.target.value)}>{mem.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <input type="number" inputMode="decimal" min="1" max={rem} step="any" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} />
      <div className="row"><button type="button" className="btn sm" onClick={() => { if (+amt > 0 && +amt <= rem + 0.01) onSave(who, amt); }}>Save payment</button><button type="button" className="btn sm ghost" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

function RefundForm({ mem, max, def, onSave, onCancel }) {
  const [who, setWho] = useState(def || mem[0]?.id); const [amt, setAmt] = useState(''); const [note, setNote] = useState(''); const [on, setOn] = useState(ymd(new Date())); const [busy, setBusy] = useState(false);
  const ok = +amt > 0 && +amt <= max + 0.01 && !busy;
  return (
    <div style={{ marginTop: 10 }}>
      <div className="mut" style={{ marginBottom: 4 }}>↩️ Refund received by</div>
      <select value={who} onChange={(e) => setWho(e.target.value)}>{mem.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <input type="number" inputMode="decimal" min="1" max={max} step="any" placeholder={'Refund amount (max ' + Math.round(max).toLocaleString('en-US') + ')'} value={amt} onChange={(e) => setAmt(e.target.value)} />
      <input type="date" value={on} onChange={(e) => setOn(e.target.value)} />
      <input placeholder="Note (optional), e.g. 1 night cancelled" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mut" style={{ marginBottom: 8 }}>Everyone's share goes down in proportion. The receiver is holding this money, so it shows in Who owes.</div>
      <div className="row"><button type="button" className="btn sm" disabled={!ok} onClick={() => { setBusy(true); onSave(who, amt, note.trim(), on); }}>{busy ? 'Saving…' : 'Save refund'}</button><button type="button" className="btn sm ghost" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

function MovePay({ mv, from, to, m, onPay }) {
  const [amt, setAmt] = useState(String(mv.amount)); const [open, setOpen] = useState(false);
  const ok = +amt > 0;
  return (
    <div className="card">
      <div className="row"><span><b>{from}</b> pays <b>{to}</b></span><b>{m(mv.amount)}</b></div>
      {!open ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm" onClick={() => onPay(mv, mv.amount)}>Paid in full</button>
          <button className="btn sm ghost" onClick={() => { setAmt(String(mv.amount)); setOpen(true); }}>Pay part</button>
        </div>
      ) : (
        <div style={{ marginTop: 10 }}>
          <div className="mut" style={{ marginBottom: 4 }}>Amount {from} is paying now (suggested {m(mv.amount)}, you can enter more)</div>
          <input type="number" inputMode="decimal" min="1" step="any" value={amt} onChange={(e) => setAmt(e.target.value)} />
          {+amt > 0 && <div className="mut" style={{ marginBottom: 8 }}>{+amt > mv.amount ? 'More than suggested: ' + m(+amt - mv.amount) + ' extra, counted as advance to ' + to : 'Remaining after this: ' + m(mv.amount - +amt)}</div>}
          <div className="row"><button className="btn sm" disabled={!ok} onClick={() => { onPay(mv, amt); setOpen(false); }}>Save payment</button><button className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button></div>
        </div>
      )}
    </div>
  );
}

function RecordPay({ mem, b, m, onSave }) {
  const sorted = [...mem].sort((x, y) => (b[x.id]?.net || 0) - (b[y.id]?.net || 0));
  const [from, setFrom] = useState(sorted[0]?.id); const [to, setTo] = useState(sorted[sorted.length - 1]?.id);
  const [amt, setAmt] = useState(''); const [err, setErr] = useState('');
  const owes = Math.max(-(b[from]?.net || 0), 0);
  const nm = (id) => mem.find((x) => x.id === id)?.name || '';
  function save() {
    setErr('');
    if (!from || !to) return setErr('Pick both people.');
    if (from === to) return setErr('Payer and receiver must be different.');
    if (!(+amt > 0)) return setErr('Enter an amount.');
    onSave(from, to, amt); setAmt('');
  }
  const row = (label, val, set) => (
    <div key={label}>
      <div className="mut" style={{ margin: '4px 0 6px' }}>{label} <span style={{ opacity: .6 }}>· swipe</span></div>
      <div className="qscroll" style={{ marginBottom: 2 }}>{mem.map((x) => <button type="button" key={x.id} className={'qchip' + (val === x.id ? ' on' : '')} onClick={() => set(x.id)}><span>{x.name[0]?.toUpperCase()}</span>{x.name}</button>)}</div>
    </div>
  );
  return (
    <div className="card">
      {row('Who is paying?', from, setFrom)}
      {row('Who is receiving?', to, setTo)}
      <div className="row" style={{ margin: '8px 0 6px' }}>
        <span className="mut">{owes > 0 ? nm(from) + ' owes ' + m(owes) : nm(from) + ' owes nothing right now'}</span>
        {owes > 0 && <button type="button" className="btn sm ghost" onClick={() => setAmt(String(Math.round(owes)))}>Fill {m(owes)}</button>}
      </div>
      <input type="number" inputMode="decimal" min="1" step="any" placeholder="Amount (PKR)" value={amt} onChange={(e) => setAmt(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <button type="button" className="btn" onClick={save}>Save payment</button>
    </div>
  );
}
