/* Screens and saving. The maths lives in logic.js. */
(function () {
  'use strict';
  const L = window.Wage;
  const KEY = 'wage-book';
  const $ = (sel, el = document) => el.querySelector(sel);
  const view = $('#view'), dlg = $('#dlg');

  /* ---------- saving ---------- */
  let state = load();

  function load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return L.emptyState();
    let s = null;
    try { s = JSON.parse(raw); } catch (e) { /* reported below */ }
    if (L.checkBackup(s)) {
      // Keep the unreadable copy so nothing is lost when new data is saved over it.
      localStorage.setItem(KEY + '-damaged', raw);
      setTimeout(() => toast('Saved data could not be read. Restore your last backup in Settings.', true));
      return L.emptyState();
    }
    return s;
  }

  // Applies a change, then saves it. If saving fails, the change is undone and the owner is told.
  function save(change) {
    const before = JSON.stringify(state);
    change();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      state = JSON.parse(before);
      toast('Not saved: this device has no storage space left.', true);
      return false;
    }
  }
  const newId = prefix => prefix + (++state.seq);

  // Another tab saved something: use its data instead of overwriting it.
  window.addEventListener('storage', e => {
    if (e.key === KEY) { state = load(); if (dlg.open) dlg.close(); render(); }
  });

  /* ---------- formatting ---------- */
  const esc = v => String(v === undefined || v === null ? '' : v)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const money = n => n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const sar = n => `${money(n)}&nbsp;<small>SAR</small>`;
  const hrs = n => `${num(n)}&nbsp;h`;
  const today = () => L.isoDate(new Date());
  const asDate = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmt = (iso, opts) => asDate(iso).toLocaleDateString('en-GB', opts);
  const day = iso => fmt(iso, { day: 'numeric', month: 'short' });
  const dayYear = iso => fmt(iso, { day: 'numeric', month: 'short', year: 'numeric' });
  const monthName = m => fmt(m + '-01', { month: 'long', year: 'numeric' });
  const plural = (n, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;
  const siteName = id => { const s = L.siteById(state, id); return s ? s.name : 'No site chosen'; };
  const balance = n => n > 0 ? `<span class="owe">You owe ${sar(n)}</span>`
    : n < 0 ? `<span class="owed">Owes you ${sar(-n)}</span>` : '<span class="muted">Settled</span>';
  const byName = (a, b) => (b.active - a.active) || a.name.localeCompare(b.name);
  const rateText = w => { const r = L.inForce(w.rates, today()); return `${money(r.amount)} SAR ${r.type === 'day' ? 'a day' : 'an hour'}`; };

  function toast(text, bad) {
    const t = $('#toast');
    t.textContent = text; t.className = bad ? 'show bad' : 'show';
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.className = ''; }, bad ? 7000 : 2200);
  }

  /* ---------- dialogs ---------- */
  // onSubmit returns an error message to keep the form open, or nothing when saved.
  function openForm({ title, body, submit = 'Save', danger, onSubmit, onRemove, onChange }) {
    dlg.innerHTML = `<form method="dialog" novalidate>
      <h2 id="dlg-title">${esc(title)}</h2>${body}
      <p class="error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(submit)}</button>
      <button type="button" class="btn" data-close>Cancel</button>
      ${onRemove ? `<button type="button" class="btn text-danger" data-remove>Delete</button>` : ''}</div></form>`;
    const form = $('form', dlg), error = $('.error', dlg);
    const finish = msg => { if (msg) { error.textContent = msg; return; } dlg.close(); render(); };
    form.onsubmit = e => { e.preventDefault(); finish(onSubmit(form)); };
    $('[data-close]', dlg).onclick = () => dlg.close();
    // Deleting takes two taps, so one slip cannot remove a record.
    if (onRemove) $('[data-remove]', dlg).onclick = e => {
      if (e.target.dataset.sure) { finish(onRemove()); return; }
      e.target.dataset.sure = 'yes'; e.target.textContent = 'Tap again to delete';
    };
    form.oninput = () => { error.textContent = ''; };
    if (onChange) form.onchange = e => onChange(form, e.target.name);
    if (!dlg.open) dlg.showModal();
    return form;
  }
  const val = (form, name) => form.elements[name].value.trim();
  const amount = (form, name) => val(form, name) === '' ? 0 : L.round2(Number(val(form, name)));
  const field = (label, control, hint) => `<label class="field"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
  const input = (name, value, attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
  const numberAttrs = 'type="number" inputmode="decimal" min="0" step="any"';
  const options = (list, selected) => list.map(o =>
    `<option value="${o.id}"${o.id === selected ? ' selected' : ''}>${esc(o.name)}${o.active ? '' : ' (stopped)'}</option>`).join('');
  const siteOptions = selected => `<option value="">No site</option>` +
    options(state.sites.filter(s => s.active || s.id === selected).sort(byName), selected);
  const workerOptions = selected => options(state.workers.slice().sort(byName), selected);

  /* ---------- forms ---------- */
  const hasDays = id => Object.values(state.attendance).some(d => d[id]);

  function workerForm(id) {
    const w = id && L.workerById(state, id);
    const r = w ? L.inForce(w.rates, today()) : { type: 'day', amount: '' };
    const open = state.sites.filter(s => s.active);
    const site = w ? L.assignedSite(state, id, today()) : open.length === 1 ? open[0].id : '';
    const worked = w && hasDays(id);
    openForm({
      title: w ? 'Edit worker' : 'Add worker',
      body: field('Name', input('name', w ? w.name : '', 'autocomplete="off" required')) +
        `<div class="pair">${field('Job', input('job', w ? w.job : '', 'placeholder="Mason, helper…" autocomplete="off"'))}
        ${field('Phone', input('phone', w ? w.phone : '', 'type="tel" autocomplete="off"'))}</div>
        <div class="pair">${field('Paid by', `<select name="type"><option value="day"${r.type === 'day' ? ' selected' : ''}>Day</option><option value="hour"${r.type === 'hour' ? ' selected' : ''}>Hour</option></select>`)}
        ${field('Rate (SAR)', input('amount', r.amount, numberAttrs))}</div>` +
        (worked ? field('If the rate changed, it starts on', input('from', today(), 'type="date"'), 'Earlier days keep the old rate. To correct a mistake, choose an earlier date.') : '') +
        field('Works at', `<select name="site">${siteOptions(site)}</select>`, 'Filled in for you when marking attendance.') +
        (w ? `<label class="check"><input type="checkbox" name="active"${w.active ? ' checked' : ''}> Still working for me</label>` : ''),
      onSubmit(f) {
        const name = val(f, 'name'), rate = amount(f, 'amount'), type = f.elements.type.value;
        if (!name) return 'Enter the worker’s name.';
        if (!(rate > 0)) return 'Enter a rate more than 0.';
        if (state.workers.some(x => x !== w && x.name.toLowerCase() === name.toLowerCase()))
          return 'Another worker has this name. Add a last name or number to tell them apart.';
        const from = worked ? f.elements.from.value : '';
        if (worked && !from) return 'Choose the date the rate starts.';
        save(() => {
          const x = w || { id: newId('w'), active: true, rates: [] };
          if (!w) state.workers.push(x);
          x.name = name; x.job = val(f, 'job'); x.phone = val(f, 'phone');
          if (w) x.active = f.elements.active.checked;
          if (!w || r.type !== type || r.amount !== rate) x.rates = L.withChange(x.rates, { from, type, amount: rate });
          L.assign(state, x.id, f.elements.site.value, today());
        }) && toast('Saved');
      },
      onRemove: w && (() => {
        if (worked || state.money.some(m => m.workerId === id))
          return 'This worker has records, so they can’t be deleted. Untick “Still working for me” instead.';
        save(() => {
          state.workers = state.workers.filter(x => x !== w);
          state.assignments = state.assignments.filter(a => a.workerId !== id);
        });
        location.hash = '#workers';
      })
    });
  }

  function siteForm(id) {
    const s = id && L.siteById(state, id);
    openForm({
      title: s ? 'Edit site' : 'Add site',
      body: field('Site name', input('name', s ? s.name : '', 'autocomplete="off" required')) +
        field('Location', input('location', s ? s.location : '', 'autocomplete="off" placeholder="City or area"')) +
        (s ? `<label class="check"><input type="checkbox" name="active"${s.active ? ' checked' : ''}> Work is still going on here</label>` : ''),
      onSubmit(f) {
        const name = val(f, 'name');
        if (!name) return 'Enter the site name.';
        if (state.sites.some(x => x !== s && x.name.toLowerCase() === name.toLowerCase())) return 'Another site has this name.';
        save(() => {
          const x = s || { id: newId('s'), active: true };
          if (!s) state.sites.push(x);
          x.name = name; x.location = val(f, 'location');
          if (s) x.active = f.elements.active.checked;
        }) && toast('Saved');
      },
      onRemove: s && (() => {
        const used = state.assignments.some(a => a.siteId === id) ||
          Object.values(state.attendance).some(d => Object.values(d).some(r => r !== 'A' && r.some(l => l[0] === id)));
        if (used) return 'This site has records, so it can’t be deleted. Untick “Work is still going on here” instead.';
        save(() => { state.sites = state.sites.filter(x => x !== s); });
        location.hash = '#sites';
      })
    });
  }

  function assignForm(siteId) {
    const workers = state.workers.filter(w => w.active).sort(byName);
    const here = w => L.assignedSite(state, w.id, today()) === siteId;
    openForm({
      title: 'Workers at ' + siteName(siteId),
      body: workers.length ? `<div class="checks">${workers.map(w => {
        const at = L.assignedSite(state, w.id, today());
        return `<label class="check"><input type="checkbox" name="w" value="${w.id}"${here(w) ? ' checked' : ''}> ${esc(w.name)}
          ${at && at !== siteId ? `<small>now at ${esc(siteName(at))}</small>` : ''}</label>`;
      }).join('')}</div>` + field('Starting', input('from', today(), 'type="date"')) : '<p>Add workers first.</p>',
      onSubmit(f) {
        if (!workers.length) return '';
        const from = f.elements.from.value;
        if (!from) return 'Choose a start date.';
        const ticked = new Set([...f.querySelectorAll('[name=w]:checked')].map(x => x.value));
        save(() => {
          for (const w of workers) if (ticked.has(w.id) !== here(w)) L.assign(state, w.id, ticked.has(w.id) ? siteId : '', from);
        }) && toast('Saved');
      }
    });
  }

  function needWorkers() {
    if (state.workers.length) return false;
    toast('Add a worker first.'); location.hash = '#workers';
    return true;
  }

  function removeMoney(entry) {
    const problem = L.checkRemoval(state, entry, true);
    if (problem) return problem;
    save(() => { state.money = state.money.filter(m => m.id !== entry.id); }) && toast('Deleted');
  }
  function saveMoney(entry) {
    const problem = L.checkMoney(state, entry);
    if (problem) return problem;
    save(() => {
      const i = state.money.findIndex(m => m.id === entry.id);
      if (i < 0) state.money.push(Object.assign(entry, { id: newId('m') }));
      else state.money[i] = entry;
    }) && toast('Saved');
  }

  function advanceForm(workerId, entry) {
    if (needWorkers()) return;
    const e = entry || { workerId, date: today(), amount: '', note: '' };
    openForm({
      title: entry ? 'Edit advance' : 'Give advance',
      body: field('Worker', `<select name="worker">${entry ? '' : '<option value="">Choose…</option>'}${workerOptions(e.workerId)}</select>`) +
        `<div class="pair">${field('Amount (SAR)', input('amount', e.amount, numberAttrs))}${field('Date', input('date', e.date, 'type="date"'))}</div>` +
        field('Note', input('note', e.note, 'autocomplete="off"')),
      onSubmit: f => saveMoney({
        id: entry && entry.id, kind: 'advance', workerId: f.elements.worker.value, date: f.elements.date.value,
        amount: amount(f, 'amount'), note: val(f, 'note')
      }),
      onRemove: entry && (() => removeMoney(entry))
    });
  }

  function payForm(workerId, upTo, entry) {
    if (needWorkers()) return;
    const e = entry || { workerId, date: today(), upTo: upTo || today(), amount: '', deduct: '', note: '' };
    const base = entry ? L.without(state, entry.id) : state;
    // Suggests: deduct as much advance as the wages cover, pay the rest in cash.
    function refresh(f, changed) {
      const w = L.workerById(state, f.elements.worker.value), box = $('.due', f), d = f.elements.deduct, a = f.elements.amount;
      if (!w || !f.elements.upTo.value) { box.innerHTML = 'Choose a worker to see what is due.'; return; }
      const acc = L.account(base, w, f.elements.upTo.value), due = Math.max(0, acc.due);
      box.innerHTML = `<div><span>Wages due</span><b>${sar(due)}</b></div><div><span>Advances not yet deducted</span><b>${sar(acc.outstanding)}</b></div>`;
      if (changed === 'worker' || changed === 'upTo') d.value = Math.min(due, acc.outstanding);
      if (changed === 'worker' || changed === 'upTo' || changed === 'deduct') a.value = Math.max(0, L.round2(due - Number(d.value)));
    }
    const form = openForm({
      title: entry ? 'Edit payment' : 'Pay wages', submit: entry ? 'Save' : 'Record payment',
      body: field('Worker', `<select name="worker">${entry ? '' : '<option value="">Choose…</option>'}${workerOptions(e.workerId)}</select>`) +
        `<div class="pair">${field('Wages up to', input('upTo', e.upTo, 'type="date"'))}${field('Paid on', input('date', e.date, 'type="date"'))}</div>
        <div class="due"></div>
        <div class="pair">${field('Deduct advance (SAR)', input('deduct', e.deduct, numberAttrs))}${field('Cash paid (SAR)', input('amount', e.amount, numberAttrs))}</div>` +
        field('Note', input('note', e.note, 'autocomplete="off"')),
      onChange: refresh,
      onSubmit(f) {
        if (!f.elements.upTo.value) return 'Choose the date wages are paid up to.';
        return saveMoney({
          id: entry && entry.id, kind: 'payment', workerId: f.elements.worker.value, date: f.elements.date.value,
          upTo: f.elements.upTo.value, amount: amount(f, 'amount'), deduct: amount(f, 'deduct'), note: val(f, 'note')
        });
      },
      onRemove: entry && (() => removeMoney(entry))
    });
    refresh(form, entry ? '' : 'worker');
  }

  /* ---------- shared pieces ---------- */
  const empty = (text, button) => `<div class="empty"><p>${text}</p>${button || ''}</div>`;
  const btn = (act, label, cls = '', data = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
  const head = (title, buttons = '', back = '') => `<header class="head">${back}<h1>${title}</h1><div class="head-actions">${buttons}</div></header>`;
  const settingsLink = '<a class="settings-link" href="#settings">Settings</a>';
  const back = (href, label) => `<a class="back" href="${href}">‹ ${label}</a>`;
  const monthNav = (path, month) => `<div class="stepper-nav">
    <a class="btn" href="#${path}/${L.addMonths(month, -1)}" aria-label="Previous month">‹</a>
    <b>${monthName(month)}</b>
    <a class="btn" href="#${path}/${L.addMonths(month, 1)}" aria-label="Next month">›</a></div>`;
  const facts = list => `<dl class="facts">${list.map(([k, v, cls]) => `<div class="${cls || ''}"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

  function moneyRow(m) {
    const w = L.workerById(state, m.workerId);
    const detail = m.kind === 'advance' ? 'Advance' :
      `Wages up to ${day(m.upTo)}${m.deduct ? `, ${money(m.deduct)} advance deducted` : ''}`;
    return `<li><button type="button" class="row" data-act="edit-money" data-id="${m.id}">
      <span class="grow"><b>${esc(w.name)}</b><small>${day(m.date)} · ${detail}${m.note ? ' · ' + esc(m.note) : ''}</small></span>
      <span class="amt ${m.kind}">${sar(m.amount)}</span></button></li>`;
  }

  /* ---------- screens ---------- */
  const screens = {
    home() {
      const t = today(), d = L.dashboard(state, t);
      if (!state.workers.length || !state.sites.length) {
        return head('Welcome', settingsLink) + `<ol class="steps">
          <li class="${state.sites.length ? 'done' : ''}"><b>Add your sites</b>${state.sites.length ? '<span>Done</span>' : btn('add-site', 'Add site', 'primary')}</li>
          <li class="${state.workers.length ? 'done' : ''}"><b>Add your workers and their pay</b>${state.workers.length ? '<span>Done</span>' : btn('add-worker', 'Add worker', state.sites.length ? 'primary' : '')}</li>
          <li><b>Mark attendance each day</b></li></ol>
          <p class="muted">Moving from another device? ${btn('restore', 'Restore a backup')}</p>`;
      }
      const marked = d.present.length + d.absent.length, all = marked + d.unmarked.length;
      const stale = Object.keys(state.attendance).length && (!state.lastBackup || L.addDays(state.lastBackup, 7) <= t);
      return head(fmt(t, { weekday: 'long', day: 'numeric', month: 'long' }), settingsLink) +
        (stale ? `<div class="notice"><span>${state.lastBackup ? 'Last backup was ' + dayYear(state.lastBackup) + '.' : 'No backup yet.'} Records are only on this device.</span>${btn('backup', 'Back up now')}</div>` : '') +
        `<section class="today">
          <div class="count"><strong>${d.present.length}</strong><span>of ${all} working today</span></div>
          <div class="bar" aria-hidden="true"><i class="p" style="flex:${d.present.length}"></i><i class="a" style="flex:${d.absent.length}"></i><i class="u" style="flex:${d.unmarked.length}"></i></div>
          <p class="legend"><span class="p">${d.present.length} present</span><span class="a">${d.absent.length} absent</span><span class="u">${d.unmarked.length} not marked</span></p>
          <a class="btn primary wide" href="#attendance">${d.unmarked.length ? 'Mark attendance' : 'Change attendance'}</a>
        </section>
        <div class="cols">
        <section><h2>Who worked where <span class="side">${d.hours ? hrs(d.hours) : ''}</span></h2>
          ${d.sites.length ? d.sites.map(s => `<div class="place"><h3>${s.siteId ? `<a href="#site/${s.siteId}">${esc(siteName(s.siteId))}</a>` : 'No site chosen'}<span class="side">${plural(s.workers.length, 'worker')} · ${hrs(s.hours)}</span></h3>
            <ul class="names">${s.workers.map(p => `<li><a href="#worker/${p.worker.id}">${esc(p.worker.name)}</a> <span>${hrs(p.hours)}</span></li>`).join('')}</ul></div>`).join('')
            : empty('Nobody marked present yet today.')}
          ${d.absent.length ? `<p class="absent"><b>Absent:</b> ${d.absent.map(w => esc(w.name)).join(', ')}</p>` : ''}
        </section>
        <section><h2>Outstanding advances <span class="side">${sar(d.totalAdvances)}</span></h2>
          ${d.advances.length ? `<ul class="list">${d.advances.map(a => `<li><a class="row" href="#worker/${a.worker.id}"><span class="grow"><b>${esc(a.worker.name)}</b></span><span class="amt advance">${sar(a.outstanding)}</span></a></li>`).join('')}</ul>` : empty('No advances to recover.')}
          <p class="wages-due">Wages due to all workers <b>${sar(d.totalDue)}</b></p>
          <div class="actions">${btn('advance', 'Give advance')}${btn('pay', 'Pay wages')}</div>
        </section></div>`;
    },

    attendance(date) {
      date = date && date <= today() ? date : today();
      const next = L.addDays(date, 1), can = next <= today();
      const workers = state.workers.filter(w => w.active || (state.attendance[date] || {})[w.id]).sort(byName);
      const top = head('Attendance') + `<div class="stepper-nav">
        <a class="btn" href="#attendance/${L.addDays(date, -1)}" aria-label="Previous day">‹</a>
        <label><span>${date === today() ? 'Today, ' : ''}${fmt(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><input type="date" id="att-date" value="${date}" max="${today()}" aria-label="Date"></label>
        ${can ? `<a class="btn" href="#attendance/${next}" aria-label="Next day">›</a>` : '<span class="btn off" aria-hidden="true">›</span>'}</div>`;
      if (!workers.length) return top + empty('Add workers first, then mark who came.', btn('add-worker', 'Add worker', 'primary'));
      return top + `<div class="att-sum" id="att-sum">${attSummary(date)}</div>
        <ul class="att-list" data-date="${date}">${workers.map(w => attRow(w, date)).join('')}</ul>
        <p class="muted">Saved as you go.</p>`;
    },

    workers() {
      const list = state.workers.slice().sort(byName);
      return head('Workers', btn('add-worker', 'Add worker', 'primary')) + (list.length ? `<ul class="list">${list.map(w => {
        const site = L.assignedSite(state, w.id, today());
        return `<li><a class="row${w.active ? '' : ' off'}" href="#worker/${w.id}"><span class="grow"><b>${esc(w.name)}</b>
          <small>${[esc(w.job), w.active ? (site ? esc(siteName(site)) : 'No site') : 'Stopped', rateText(w)].filter(Boolean).join(' · ')}</small></span>
          <span class="amt">${balance(L.account(state, w).balance)}</span></a></li>`;
      }).join('')}</ul>` : empty('No workers yet.'));
    },

    worker(id, month) {
      const w = L.workerById(state, id);
      if (!w) return head('Worker not found', '', back('#workers', 'Workers'));
      month = month || today().slice(0, 7);
      const a = L.account(state, w), { from, to } = L.monthRange(month), l = L.ledger(state, w, from, to), t = L.summary(state, w, from, to);
      const history = state.assignments.filter(x => x.workerId === id).sort((x, y) => x.from < y.from ? 1 : -1);
      const detail = r => r.kind === 'work' ? r.wage.lines.map(x => esc(siteName(x.siteId))).join(' + ')
        : r.kind === 'absent' ? 'Absent' : r.kind === 'advance' ? 'Advance' + (r.entry.note ? ' · ' + esc(r.entry.note) : '')
        : 'Wages paid' + (r.entry.deduct ? ` (${money(r.entry.deduct)} advance deducted)` : '') + (r.entry.note ? ' · ' + esc(r.entry.note) : '');
      return head(esc(w.name), btn('edit-worker', 'Edit', '', `data-id="${id}"`), back('#workers', 'Workers')) +
        `<p class="sub">${[esc(w.job), rateText(w), w.phone ? `<a href="tel:${esc(w.phone.replace(/[^\d+]/g, ''))}">${esc(w.phone)}</a>` : '', w.active ? '' : 'Stopped'].filter(Boolean).join(' · ')}</p>
        ${facts([['Hours', num(a.hours)], ['Earned', sar(a.earned)], ['Advances given', sar(a.advances)], ['Wages paid', sar(a.paid)], ['Balance', balance(a.balance), 'big']])}
        ${a.outstanding ? `<p class="muted">${sar(a.outstanding)} of advances not yet deducted from wages.</p>` : ''}
        <div class="actions no-print">${btn('advance', 'Give advance', '', `data-id="${id}"`)}${btn('pay', 'Pay wages', 'primary', `data-id="${id}"`)}${btn('print', 'Print')}</div>
        <h2>Ledger</h2>${monthNav('worker/' + id, month)}
        <div class="scroll"><table class="ledger"><thead><tr><th>Date</th><th>Details</th><th class="n">Hours</th><th class="n">Earned</th><th class="n">Taken</th><th class="n">Balance</th></tr></thead><tbody>
        <tr class="open"><td></td><td colspan="4">Balance before ${monthName(month)}</td><td class="n">${money(l.opening)}</td></tr>
        ${l.rows.map(r => `<tr class="${r.kind}"><td>${day(r.date)}</td><td>${detail(r)}</td>
          <td class="n">${r.kind === 'work' ? num(r.wage.hours) : ''}</td><td class="n">${r.kind === 'work' ? money(r.change) : ''}</td>
          <td class="n">${r.entry ? money(r.entry.amount) : ''}</td><td class="n">${money(r.balance)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td></td><td>${plural(t.days, 'day')} worked</td><td class="n">${num(t.hours)}</td><td class="n">${money(t.earned)}</td><td class="n">${money(L.round2(t.advances + t.paid))}</td><td class="n">${money(l.closing)}</td></tr></tfoot></table></div>
        <p class="muted">Amounts in SAR. A minus balance means the worker owes you.</p>
        ${history.length ? `<h2>Site history</h2><ul class="plain">${history.map(h => `<li>From ${dayYear(h.from)}: ${h.siteId ? esc(siteName(h.siteId)) : 'no site'}</li>`).join('')}</ul>` : ''}`;
    },

    sites() {
      const month = today().slice(0, 7), { from, to } = L.monthRange(month);
      const totals = {}; L.siteTotals(state, from, to).forEach(t => { totals[t.siteId] = t; });
      return head('Sites', btn('add-site', 'Add site', 'primary')) + (state.sites.length ? `<ul class="list">${state.sites.slice().sort(byName).map(s => {
        const n = state.workers.filter(w => w.active && L.assignedSite(state, w.id, today()) === s.id).length, t = totals[s.id];
        return `<li><a class="row${s.active ? '' : ' off'}" href="#site/${s.id}"><span class="grow"><b>${esc(s.name)}</b><small>${[esc(s.location), s.active ? plural(n, 'worker') + ' assigned' : 'Finished'].filter(Boolean).join(' · ')}</small></span>
          <span class="amt">${hrs(t ? t.hours : 0)}<small>this month</small></span></a></li>`;
      }).join('')}</ul>` : empty('No sites yet.'));
    },

    site(id, month) {
      const s = L.siteById(state, id);
      if (!s) return head('Site not found', '', back('#sites', 'Sites'));
      month = month || today().slice(0, 7);
      const { from, to } = L.monthRange(month);
      const t = L.siteTotals(state, from, to).find(x => x.siteId === id) || { hours: 0, cost: 0, workers: [] };
      const here = state.workers.filter(w => w.active && L.assignedSite(state, w.id, today()) === id).sort(byName);
      return head(esc(s.name), btn('edit-site', 'Edit', '', `data-id="${id}"`), back('#sites', 'Sites')) +
        (s.location ? `<p class="sub">${esc(s.location)}</p>` : '') +
        `<h2>Assigned now</h2><p>${here.length ? here.map(w => esc(w.name)).join(', ') : 'Nobody is assigned here.'}</p>
        <div class="actions no-print">${btn('assign', 'Choose workers', 'primary', `data-id="${id}"`)}</div>
        <h2>Hours</h2>${monthNav('site/' + id, month)}
        ${t.workers.length ? `<div class="scroll"><table><thead><tr><th>Worker</th><th class="n">Days</th><th class="n">Hours</th><th class="n">Wages (SAR)</th></tr></thead>
        <tbody>${t.workers.map(p => `<tr><td><a href="#worker/${p.worker.id}/${month}">${esc(p.worker.name)}</a></td><td class="n">${p.days}</td><td class="n">${num(p.hours)}</td><td class="n">${money(p.cost)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td><td class="n">${t.workers.reduce((n, p) => n + p.days, 0)}</td><td class="n">${num(t.hours)}</td><td class="n">${money(t.cost)}</td></tr></tfoot></table></div>` : empty('No hours at this site in ' + monthName(month) + '.')}`;
    },

    money(month) {
      month = month || today().slice(0, 7);
      const { from, to } = L.monthRange(month);
      const list = state.money.filter(m => m.date >= from && m.date <= to).reverse().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
      const sum = kind => L.round2(list.filter(m => m.kind === kind).reduce((n, m) => n + m.amount, 0));
      return head('Money', btn('advance', 'Give advance') + btn('pay', 'Pay wages', 'primary')) + monthNav('money', month) +
        facts([['Advances given', sar(sum('advance'))], ['Wages paid', sar(sum('payment'))]]) +
        (list.length ? `<ul class="list">${list.map(moneyRow).join('')}</ul><p class="muted">Tap an entry to change or delete it.</p>` : empty('No advances or payments in ' + monthName(month) + '.'));
    },

    reports(month) {
      month = month || today().slice(0, 7);
      const r = L.monthReport(state, month), t = r.total;
      const cells = x => `<td class="n">${money(x.opening)}</td><td class="n">${num(x.days)}</td><td class="n">${num(x.hours)}</td><td class="n">${num(x.ot)}</td><td class="n">${money(x.earned)}</td><td class="n">${money(x.advances)}</td><td class="n">${money(x.paid)}</td><td class="n strong">${money(x.closing)}</td>`;
      return head('Monthly report', r.rows.length ? btn('csv', 'Excel file', '', `data-month="${month}"`) + btn('print', 'Print') : '') + monthNav('reports', month) +
        (r.rows.length ? `<h2>Workers</h2><div class="scroll"><table class="report"><thead><tr><th>Worker</th><th class="n">Balance before</th><th class="n">Days</th><th class="n">Hours</th><th class="n">Overtime hours</th><th class="n">Earned</th><th class="n">Advances</th><th class="n">Paid</th><th class="n">Balance</th></tr></thead>
        <tbody>${r.rows.map(x => `<tr><td><a href="#worker/${x.worker.id}/${month}">${esc(x.worker.name)}</a></td>${cells(x)}</tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td>${cells(t)}</tr></tfoot></table></div>
        <p class="muted">Balance = balance before + earned − advances − paid. Amounts in SAR. A minus balance means the worker owes you.</p>
        <h2>Sites</h2>${r.sites.length ? `<div class="scroll"><table><thead><tr><th>Site</th><th class="n">Workers</th><th class="n">Hours</th><th class="n">Wages (SAR)</th></tr></thead><tbody>
        ${r.sites.map(s => `<tr><td>${esc(siteName(s.siteId))}</td><td class="n">${s.workers.length}</td><td class="n">${num(s.hours)}</td><td class="n">${money(s.cost)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td><td></td><td class="n">${num(t.hours)}</td><td class="n">${money(t.earned)}</td></tr></tfoot></table></div>` : empty('No hours this month.')}`
          : empty('Add workers to see a report.'));
    },

    settings() {
      const r = L.inForce(state.rules, today()), started = Object.keys(state.attendance).length;
      return head('Settings') + `<section><h2>Working day</h2><form id="rules">
        <div class="pair">${field('Normal hours a day', input('hours', r.hours, numberAttrs))}${field('Overtime pay (times normal)', input('ot', r.ot, numberAttrs), '1.5 = time and a half. 1 = same as normal hours.')}</div>
        ${started ? field('Starts on', input('from', today(), 'type="date"'), 'Earlier days keep the old rule. Useful for shorter Ramadan hours.') : ''}
        <p class="error" role="alert"></p><button class="btn primary">Save</button></form></section>
        <section><h2>Backup</h2><p>All records are kept in this browser on this device only. Save a backup every week and keep it somewhere else, such as email or a USB stick.</p>
        <p class="muted">${state.lastBackup ? 'Last backup: ' + dayYear(state.lastBackup) : 'No backup yet.'}</p>
        <div class="actions">${btn('backup', 'Back up now', 'primary')}${btn('restore', 'Restore a backup')}</div></section>`;
    }
  };

  /* ---------- attendance ---------- */
  function attSummary(date) {
    const d = L.dashboard(state, date);
    return `<span><b>${d.present.length}</b> present</span><span><b>${d.absent.length}</b> absent</span><span><b>${num(d.hours)}</b> hours</span>
      ${d.unmarked.length ? btn('all-present', `Mark ${d.present.length + d.absent.length ? 'other' : 'all'} ${d.unmarked.length} present`) : '<span class="ok">All marked</span>'}`;
  }
  function attRow(w, date) {
    const rec = (state.attendance[date] || {})[w.id], present = Array.isArray(rec);
    const wage = present ? L.dayWage(state, w, date) : null;
    return `<li class="att ${present ? 'is-p' : rec ? 'is-a' : ''}" data-id="${w.id}">
      <div class="att-top"><span class="grow"><b>${esc(w.name)}</b><small>${esc(w.job)}</small></span>
      <div class="seg" role="group" aria-label="${esc(w.name)}">
        <button type="button" data-act="present" aria-pressed="${present}">Present</button>
        <button type="button" data-act="absent" aria-pressed="${rec === 'A'}">Absent</button></div></div>
      ${present ? rec.map((l, i) => `<div class="line" data-i="${i}">
        <select data-in="site" aria-label="Site for ${esc(w.name)}" class="${l[0] ? '' : 'missing'}"><option value="">Choose site…</option>${options(state.sites.filter(s => s.active || s.id === l[0]).sort(byName), l[0])}</select>
        <div class="hours"><button type="button" data-act="less" aria-label="Half hour less">−</button>
        <input data-in="hours" type="number" inputmode="decimal" min="0.5" max="24" step="any" value="${l[1]}" aria-label="Hours for ${esc(w.name)}"><span aria-hidden="true">h</span>
        <button type="button" data-act="more" aria-label="Half hour more">+</button></div>
        ${rec.length > 1 ? `<button type="button" class="x" data-act="drop-line" aria-label="Remove this site">×</button>` : ''}</div>`).join('') : ''}
      ${rec ? `<div class="att-foot"><span class="wage">${present ? wageText(wage) : ''}</span>
        ${present && state.sites.length > 1 ? '<button type="button" class="link" data-act="add-line">Add another site</button>' : ''}
        <button type="button" class="link" data-act="clear">Clear</button></div>` : ''}</li>`;
  }
  const wageText = w => `${sar(w.amount)}${w.ot ? ` · ${hrs(w.ot)} overtime` : ''}`;

  function defaultLine(w, date) {
    const active = state.sites.filter(s => s.active);
    let site = L.assignedSite(state, w.id, date);
    if (!active.some(s => s.id === site)) site = active.length === 1 ? active[0].id : '';
    return [[site, L.inForce(state.rules, date).hours]];
  }
  function setAttendance(date, id, rec) {
    return save(() => {
      const d = state.attendance[date] || (state.attendance[date] = {});
      if (rec) d[id] = rec; else delete d[id];
      if (!Object.keys(d).length) delete state.attendance[date];
    });
  }
  function redrawAtt(li, date, focus) {
    const w = L.workerById(state, li.dataset.id);
    li.outerHTML = attRow(w, date);
    $('#att-sum').innerHTML = attSummary(date);
    const fresh = $(`.att[data-id="${w.id}"]`);
    const target = focus && $(focus, fresh);
    if (target) target.focus();
  }
  function changeAttendance(act, el) {
    const li = el.closest('.att'), date = el.closest('.att-list').dataset.date, id = li.dataset.id;
    const w = L.workerById(state, id), rec = (state.attendance[date] || {})[id];
    const lineEl = el.closest('.line'), i = lineEl ? Number(lineEl.dataset.i) : -1;
    const lines = Array.isArray(rec) ? rec.map(l => l.slice()) : null;
    const total = () => lines.reduce((t, l) => t + l[1], 0);
    let next, focus = `[data-act="${act}"]`;
    if (act === 'present') { if (lines) return; next = defaultLine(w, date); }
    else if (act === 'absent') next = 'A';
    else if (act === 'clear') { next = null; focus = '[data-act="present"]'; }
    else if (act === 'add-line') {
      const free = state.sites.find(s => s.active && !lines.some(l => l[0] === s.id));
      if (!free) { toast('Every active site is already listed.'); return; }
      // Split the day so the total stays the same until the hours are changed.
      const last = lines[lines.length - 1], half = Math.floor(last[1]) / 2;
      if (half <= 0) { toast('Add more hours first.'); return; }
      last[1] = L.round2(last[1] - half); lines.push([free.id, half]); next = lines;
      focus = `.line[data-i="${lines.length - 1}"] select`;
    } else if (act === 'drop-line') { lines.splice(i, 1); next = lines; focus = '.line input'; }
    else if (act === 'less' || act === 'more') {
      lines[i][1] = L.round2(lines[i][1] + (act === 'more' ? 0.5 : -0.5));
      if (lines[i][1] <= 0 || total() > 24) { toast(act === 'more' ? 'A day has only 24 hours.' : 'Hours must be more than 0. Mark absent instead.'); return; }
      next = lines; focus = `.line[data-i="${i}"] [data-act="${act}"]`;
    } else if (act === 'site') {
      if (el.value && lines.some((l, n) => n !== i && l[0] === el.value)) { toast('That site is already listed for this worker.'); el.value = lines[i][0]; return; }
      lines[i][0] = el.value; next = lines; focus = `.line[data-i="${i}"] select`;
    } else if (act === 'hours') {
      const h = L.round2(Number(el.value)), old = lines[i][1];
      lines[i][1] = h;
      if (!(h > 0) || total() > 24) { el.value = old; toast('Enter hours between 0 and 24.'); return; }
      if (!setAttendance(date, id, lines)) { el.value = old; return; }
      // Typing: update totals in place so Tab and tapping the next box still work.
      el.value = h;
      $('.wage', li).innerHTML = wageText(L.dayWage(state, w, date));
      $('#att-sum').innerHTML = attSummary(date);
      return;
    }
    setAttendance(date, id, next);
    redrawAtt(li, date, focus);
  }

  /* ---------- files ---------- */
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function backup() {
    if (!save(() => { state.lastBackup = today(); })) return;
    download(`wage-book-${today()}.json`, JSON.stringify(state), 'application/json');
    toast('Backup file saved to Downloads'); render();
  }
  function restore() {
    const pick = document.createElement('input');
    pick.type = 'file'; pick.accept = '.json,application/json';
    pick.onchange = async () => {
      let data = null;
      try { data = JSON.parse(await pick.files[0].text()); } catch (e) { /* checked next */ }
      const problem = L.checkBackup(data);
      if (problem) { toast(problem, true); return; }
      const count = s => `${plural(s.workers.length, 'worker')}, ${plural(s.sites.length, 'site')}, ${plural(Object.keys(s.attendance).length, 'day')} of attendance and ${num(s.money.length)} advances and payments`;
      openForm({
        title: 'Restore this backup?', submit: 'Replace my records', danger: true,
        body: `<p><b>In the backup:</b> ${count(data)}.</p><p><b>On this device now:</b> ${count(state)}. This will be replaced and can’t be undone.</p>`,
        onSubmit() { save(() => { state = data; }) && toast('Backup restored'); }
      });
    };
    pick.click();
  }
  function csv(month) {
    const r = L.monthReport(state, month);
    // A leading = + - @ in a name would run as a formula in Excel.
    const cell = v => typeof v === 'number' ? v : '"' + String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
    const row = (name, x) => [name, x.opening, x.days, x.hours, x.ot, x.earned, x.advances, x.deducted, x.paid, x.closing];
    const lines = [['Wage Book', monthName(month)], [],
      ['Worker', 'Balance before', 'Days', 'Hours', 'Overtime hours', 'Earned', 'Advances given', 'Advances deducted', 'Paid', 'Balance'],
      ...r.rows.map(x => row(x.worker.name, x)), row('Total', r.total), [],
      ['Site', 'Workers', 'Hours', 'Wages'], ...r.sites.map(s => [siteName(s.siteId), s.workers.length, s.hours, s.cost])];
    download(`wages-${month}.csv`, '\ufeff' + lines.map(l => l.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    toast('Report saved to Downloads');
  }

  /* ---------- navigation and events ---------- */
  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const tabs = [
    ['home', 'Today', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'],
    ['attendance', 'Attendance', 'M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M9 14l2 2 4-4'],
    ['workers', 'Workers', 'M4 15a8 8 0 0 1 16 0zM2 15h20v3H2zM10 7V5h4v2'],
    ['sites', 'Sites', 'M5 21V8l7-4 7 4v13M3 21h18M9 11h2M13 11h2M9 15h2M13 15h2'],
    ['money', 'Money', 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 12h.01M18 12h.01'],
    ['reports', 'Reports', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3'],
    ['settings', 'Settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4']
  ];
  const parentTab = { worker: 'workers', site: 'sites' };

  function route() {
    const [name, a, b] = decodeURIComponent(location.hash.slice(1)).split('/');
    const args = [a, b].map((x, i) => {
      if (!x) return undefined;
      if (name === 'attendance') return /^\d{4}-\d\d-\d\d$/.test(x) ? x : undefined;
      const isMonth = i === 1 || name === 'money' || name === 'reports';
      return isMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(x) ? undefined : x;
    });
    return { name: Object.prototype.hasOwnProperty.call(screens, name) ? name : 'home', args };
  }
  function render() {
    const { name, args } = route(), tab = parentTab[name] || name;
    view.innerHTML = screens[name](...args);
    view.className = 'view-' + name;
    $('#nav').innerHTML = '<strong class="brand">Wage Book</strong>' + tabs.map(([id, label, d]) =>
      `<a href="#${id}" class="tab-${id}"${id === tab ? ' aria-current="page"' : ''}>${icon(d)}<span>${label}</span></a>`).join('');
    document.title = (tabs.find(t => t[0] === tab)[1]) + ' · Wage Book';
  }
  let shown = '';
  function navigate() {
    const { name, args } = route(), screen = name + (/^[ws]\d+$/.test(args[0]) ? args[0] : '');
    if (dlg.open) dlg.close();
    render();
    if (screen !== shown) window.scrollTo(0, 0); // keep the place when only the month or day changed
    shown = screen;
  }

  const actions = {
    'add-worker': () => workerForm(), 'edit-worker': el => workerForm(el.dataset.id),
    'add-site': () => siteForm(), 'edit-site': el => siteForm(el.dataset.id), assign: el => assignForm(el.dataset.id),
    advance: el => advanceForm(el.dataset.id), pay: el => payForm(el.dataset.id),
    'edit-money': el => {
      const m = state.money.find(x => x.id === el.dataset.id);
      if (m.kind === 'advance') advanceForm(m.workerId, m); else payForm(m.workerId, m.upTo, m);
    },
    print: () => window.print(), csv: el => csv(el.dataset.month), backup, restore,
    'all-present': () => {
      const date = $('.att-list').dataset.date;
      const list = L.dashboard(state, date).unmarked;
      save(() => {
        const d = state.attendance[date] || (state.attendance[date] = {});
        for (const w of list) d[w.id] = defaultLine(w, date);
      });
      render();
    }
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (actions[el.dataset.act]) actions[el.dataset.act](el); else changeAttendance(el.dataset.act, el);
  });
  document.addEventListener('change', e => {
    if (e.target.dataset.in) changeAttendance(e.target.dataset.in, e.target);
    if (e.target.id === 'att-date' && e.target.value) location.hash = '#attendance/' + e.target.value;
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'rules') return;
    e.preventDefault();
    const f = e.target, hours = amount(f, 'hours'), ot = amount(f, 'ot'), error = $('.error', f);
    const from = f.elements.from ? f.elements.from.value : '';
    if (!(hours > 0 && hours <= 24)) { error.textContent = 'Normal hours must be between 1 and 24.'; return; }
    if (!(ot >= 1)) { error.textContent = 'Overtime pay must be 1 or more.'; return; }
    if (f.elements.from && !from) { error.textContent = 'Choose the date this starts.'; return; }
    save(() => { state.rules = L.withChange(state.rules, { from, hours, ot }); }) && toast('Saved');
    render();
  });
  // Scrolling over a number box must not change the number.
  document.addEventListener('wheel', () => {
    if (document.activeElement && document.activeElement.type === 'number') document.activeElement.blur();
  }, { passive: true });
  window.addEventListener('hashchange', navigate);
  // Left open overnight: show the new day when the owner comes back.
  let openedOn = today();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && today() !== openedOn) { openedOn = today(); if (!dlg.open) render(); }
  });

  navigate();
  if (location.protocol.startsWith('http')) {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
