/*
 * All wage, advance and ledger maths. No screen code in here, so it can be tested alone
 * (open tests/index.html).
 *
 * Shape of the saved data:
 *   workers:     [{ id, name, job, phone, active, rates: [{ from, type: 'hour'|'day', amount }] }]
 *   sites:       [{ id, name, location, active }]
 *   assignments: [{ workerId, siteId, from }]            siteId '' = not assigned
 *   attendance:  { 'YYYY-MM-DD': { workerId: 'A' | [[siteId, hours], ...] } }   'A' = absent
 *   money:       [{ id, kind: 'advance', date, workerId, amount, note }
 *                 { id, kind: 'payment', date, workerId, amount, deduct, upTo, note }]
 *   rules:       [{ from, hours, ot }]                   normal hours a day, overtime multiplier
 *
 * Lists with a `from` date keep history, so a new rate never changes wages already earned.
 */
(function (root) {
  'use strict';

  const round2 = n => (Math.round((n + Number.EPSILON) * 100) / 100) || 0;
  const pad = n => String(n).padStart(2, '0');

  function emptyState() {
    return {
      v: 1, seq: 0, workers: [], sites: [], assignments: [], attendance: {}, money: [],
      rules: [{ from: '', hours: 8, ot: 1.5 }], lastBackup: ''
    };
  }

  // Local calendar date, not UTC: early morning in Riyadh is still "yesterday" in UTC.
  function isoDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    return isoDate(new Date(y, m - 1, d + n));
  }
  function monthRange(month) {
    const [y, m] = month.split('-').map(Number);
    return { from: month + '-01', to: month + '-' + pad(new Date(y, m, 0).getDate()) };
  }
  function addMonths(month, n) {
    const [y, m] = month.split('-').map(Number);
    return isoDate(new Date(y, m - 1 + n, 1)).slice(0, 7);
  }

  // The entry in force on a date. Dates before the first entry use the first entry.
  function inForce(list, date) {
    let best = null, first = null;
    for (const e of list) {
      if (!first || e.from < first.from) first = e;
      if (e.from <= date && (!best || e.from >= best.from)) best = e;
    }
    return best || first;
  }
  // A new entry replaces everything from its date onwards.
  function withChange(list, entry) {
    return list.filter(e => e.from < entry.from).concat(entry);
  }

  const workerById = (s, id) => s.workers.find(w => w.id === id);
  const siteById = (s, id) => s.sites.find(x => x.id === id);

  function assignedSite(s, workerId, date) {
    const a = inForce(s.assignments.filter(x => x.workerId === workerId), date);
    return a ? a.siteId : '';
  }
  function assign(s, workerId, siteId, from) {
    const mine = s.assignments.filter(a => a.workerId === workerId);
    if (!mine.length && !siteId) return;
    if (mine.length && inForce(mine, from).siteId === siteId && !mine.some(a => a.from > from)) return;
    s.assignments = s.assignments.filter(a => a.workerId !== workerId)
      .concat(withChange(mine, { workerId, siteId, from }));
  }

  // null = not marked. Overtime is counted on the whole day, even across two sites.
  function dayWage(s, worker, date) {
    const rec = s.attendance[date] && s.attendance[date][worker.id];
    if (!rec) return null;
    if (rec === 'A') return { absent: true, hours: 0, ot: 0, amount: 0, lines: [] };
    const hours = round2(rec.reduce((t, l) => t + l[1], 0));
    const rate = inForce(worker.rates, date);
    const rule = inForce(s.rules, date);
    const hourly = rate.type === 'day' ? rate.amount / rule.hours : rate.amount;
    const ot = round2(Math.max(0, hours - rule.hours));
    const amount = round2((hours - ot) * hourly + ot * hourly * rule.ot);
    let left = amount;
    const lines = rec.map((l, i) => {
      const part = i === rec.length - 1 ? round2(left) : round2(amount * l[1] / hours);
      left -= part;
      return { siteId: l[0], hours: l[1], amount: part };
    });
    return { absent: false, hours, ot, amount, lines };
  }

  const datesIn = (s, from, to) =>
    Object.keys(s.attendance).filter(d => d >= from && d <= to).sort();

  const START = '', END = '9999-12-31';

  function summary(s, worker, from = START, to = END) {
    const t = { days: 0, absent: 0, hours: 0, ot: 0, earned: 0, advances: 0, deducted: 0, paid: 0 };
    for (const d of datesIn(s, from, to)) {
      const w = dayWage(s, worker, d);
      if (!w) continue;
      if (w.absent) { t.absent++; continue; }
      t.days++; t.hours += w.hours; t.ot += w.ot; t.earned += w.amount;
    }
    for (const m of s.money) {
      if (m.workerId !== worker.id || m.date < from || m.date > to) continue;
      if (m.kind === 'advance') t.advances += m.amount;
      else { t.paid += m.amount; t.deducted += m.deduct || 0; }
    }
    for (const k in t) t[k] = round2(t[k]);
    t.net = round2(t.earned - t.advances - t.paid); // change in balance over the period
    return t;
  }

  /*
   * balance      what you owe the worker after everything (minus = worker owes you)
   * outstanding  advances given and not yet deducted from wages
   * due          wages earned up to a date and not yet settled by cash or deduction
   * balance is always due - outstanding.
   */
  function account(s, worker, upTo = END) {
    const all = summary(s, worker);
    const earned = upTo === END ? all.earned : summary(s, worker, START, upTo).earned;
    return Object.assign(all, {
      balance: all.net,
      outstanding: round2(all.advances - all.deducted),
      due: round2(earned - all.paid - all.deducted)
    });
  }

  const without = (s, id) => Object.assign({}, s, { money: s.money.filter(m => m.id !== id) });

  // Returns '' when the entry is fine, otherwise a message for the owner.
  function checkMoney(s, entry) {
    const worker = workerById(s, entry.workerId);
    if (!worker) return 'Choose a worker.';
    if (!/^\d{4}-\d\d-\d\d$/.test(entry.date)) return 'Choose a date.';
    const base = without(s, entry.id);
    if (entry.kind === 'advance') {
      if (!(entry.amount > 0)) return 'Enter an amount more than 0.';
      return checkRemoval(s, entry);
    }
    if (!(entry.amount >= 0) || !(entry.deduct >= 0)) return 'Amounts cannot be less than 0.';
    if (entry.amount + entry.deduct <= 0) return 'Enter an amount to pay.';
    const a = account(base, worker, entry.upTo);
    if (entry.deduct > a.outstanding) return 'Only ' + a.outstanding + ' of advances is left to deduct.';
    if (round2(entry.amount + entry.deduct) > Math.max(0, a.due))
      return 'That is more than the ' + Math.max(0, a.due) + ' of wages due. Give the extra as an advance.';
    return '';
  }
  // Advances already deducted from wages cannot disappear. `replacement` is the edited entry, if any.
  function checkRemoval(s, entry, removing) {
    const old = s.money.find(m => m.id === entry.id);
    if (!old || old.kind !== 'advance') return '';
    const owner = workerById(s, old.workerId);
    const after = without(s, entry.id);
    if (!removing) after.money = after.money.concat(entry);
    return account(after, owner).outstanding < 0
      ? 'Part of this advance was already deducted from a wage payment. Change that payment first.' : '';
  }

  function ledger(s, worker, from, to) {
    const before = from === START ? 0 : summary(s, worker, START, addDays(from, -1)).net;
    const rows = [];
    for (const d of datesIn(s, from, to)) {
      const w = dayWage(s, worker, d);
      if (w) rows.push({ date: d, kind: w.absent ? 'absent' : 'work', wage: w, change: w.amount });
    }
    for (const m of s.money) {
      if (m.workerId === worker.id && m.date >= from && m.date <= to)
        rows.push({ date: m.date, kind: m.kind, entry: m, change: -m.amount });
    }
    rows.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    let bal = before;
    for (const r of rows) r.balance = bal = round2(bal + r.change);
    return { opening: before, rows, closing: bal };
  }

  function siteTotals(s, from, to) {
    const sites = {};
    for (const worker of s.workers) for (const d of datesIn(s, from, to)) {
      const w = dayWage(s, worker, d);
      if (!w) continue;
      for (const l of w.lines) {
        const t = sites[l.siteId] || (sites[l.siteId] = { siteId: l.siteId, hours: 0, cost: 0, workers: {} });
        const p = t.workers[worker.id] || (t.workers[worker.id] = { worker, hours: 0, cost: 0, days: 0 });
        t.hours = round2(t.hours + l.hours); t.cost = round2(t.cost + l.amount);
        p.hours = round2(p.hours + l.hours); p.cost = round2(p.cost + l.amount); p.days++;
      }
    }
    return Object.values(sites).map(t => Object.assign(t, {
      workers: Object.values(t.workers).sort((a, b) => b.hours - a.hours)
    })).sort((a, b) => b.hours - a.hours);
  }

  function monthReport(s, month) {
    const { from, to } = monthRange(month);
    const rows = [];
    for (const worker of s.workers) {
      const opening = summary(s, worker, START, addDays(from, -1)).net;
      const t = summary(s, worker, from, to);
      if (!worker.active && !opening && !t.days && !t.absent && !t.advances && !t.paid && !t.deducted) continue;
      rows.push(Object.assign({ worker, opening, closing: round2(opening + t.net) }, t));
    }
    const total = {};
    for (const k of ['opening', 'days', 'hours', 'ot', 'earned', 'advances', 'deducted', 'paid', 'closing'])
      total[k] = round2(rows.reduce((n, r) => n + r[k], 0));
    return { rows, total, sites: siteTotals(s, from, to) };
  }

  function dashboard(s, today) {
    const present = [], absent = [], unmarked = [];
    for (const worker of s.workers) {
      const w = dayWage(s, worker, today);
      if (w) (w.absent ? absent : present).push(worker);
      else if (worker.active) unmarked.push(worker);
    }
    const accounts = s.workers.map(worker => Object.assign(account(s, worker), { worker }));
    const sum = (list, f) => round2(list.reduce((n, a) => n + f(a), 0));
    const sites = siteTotals(s, today, today);
    return {
      present, absent, unmarked, sites,
      hours: sum(sites, x => x.hours),
      advances: accounts.filter(a => a.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding),
      totalAdvances: sum(accounts, a => a.outstanding),
      totalDue: sum(accounts, a => Math.max(0, a.due))
    };
  }

  // Checks a backup file before it replaces the data. Returns '' or the reason it was refused.
  function checkBackup(s) {
    const date = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
    const from = d => d === '' || date(d);
    const num = n => typeof n === 'number' && isFinite(n) && n >= 0;
    const text = t => t === undefined || typeof t === 'string';
    try {
      if (!s || s.v !== 1) return 'This is not a Wage Book backup.';
      const w = new Set(s.workers.map(x => x.id)), st = new Set(s.sites.map(x => x.id));
      const site = id => id === '' || st.has(id);
      const ok = Number.isInteger(s.seq) && text(s.lastBackup) &&
        w.size === s.workers.length && st.size === s.sites.length &&
        s.workers.every(x => /^w\d+$/.test(x.id) && typeof x.name === 'string' && text(x.job) && text(x.phone) &&
          x.rates.length && x.rates.every(r => from(r.from) && num(r.amount) && (r.type === 'hour' || r.type === 'day'))) &&
        s.sites.every(x => /^s\d+$/.test(x.id) && typeof x.name === 'string' && text(x.location)) &&
        s.assignments.every(a => w.has(a.workerId) && site(a.siteId) && from(a.from)) &&
        s.rules.length && s.rules.every(r => from(r.from) && num(r.hours) && r.hours > 0 && num(r.ot)) &&
        s.money.every(m => /^m\d+$/.test(m.id) && w.has(m.workerId) && date(m.date) && num(m.amount) && text(m.note) &&
          (m.kind === 'advance' || (m.kind === 'payment' && num(m.deduct) && date(m.upTo)))) &&
        Object.keys(s.attendance).every(d => date(d) && Object.keys(s.attendance[d]).every(id => {
          const r = s.attendance[d][id];
          return w.has(id) && (r === 'A' ||
            (Array.isArray(r) && r.length && r.every(l => site(l[0]) && num(l[1]) && l[1] > 0)));
        }));
      return ok ? '' : 'This backup file is damaged.';
    } catch (e) {
      return 'This backup file is damaged.';
    }
  }

  root.Wage = {
    round2, emptyState, isoDate, addDays, addMonths, monthRange, inForce, withChange, workerById, siteById,
    assignedSite, assign, dayWage, summary, account, without, checkMoney, checkRemoval, ledger, siteTotals,
    monthReport, dashboard, checkBackup
  };
})(typeof window === 'undefined' ? globalThis : window);
