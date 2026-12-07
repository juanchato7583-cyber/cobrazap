const FREE_DEBTS = 5, FREE_SENDS = 10, OWNER_WA = '34691465432';
const PUBKEY = {"kty":"EC","x":"Dkb5kR6gg_ThSdXaD15MQudiInX5sfr4rPqjR-BSKHI","y":"-0TtoHPSFUeSCFpNsUNAGRz06_ziQE8LP-GIZPOPAIs","crv":"P-256"};
// Código Pro = AAAAMMDD-firma ECDSA P-256 de "ID|AAAAMMDD". Solo la clave pública va en la app.
async function verifyCode(code, device) {
  const m = /^(\d{8})-([A-Za-z0-9_-]{86})$/.exec(code.trim());
  if (!m) return null;
  const exp = m[1], iso = exp.slice(0, 4) + '-' + exp.slice(4, 6) + '-' + exp.slice(6);
  if (isNaN(new Date(iso + 'T12:00:00')) || iso < new Date().toISOString().slice(0, 10)) return null;
  if (new Date(iso + 'T12:00:00') - Date.now() > 370 * 864e5) return null;
  try {
    const b = atob(m[2].replace(/-/g, '+').replace(/_/g, '/'));
    const sig = Uint8Array.from(b, c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('jwk', PUBKEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(device + '|' + exp));
    return ok ? iso : null;
  } catch { return null; }
}
const TEMPLATES = {
  amable: 'Hola {cliente} 👋, te escribe {negocio}. Un recordatorio amable: tienes pendiente {monto} por {concepto}, con vencimiento {vence}.\n\nPuedes pagar por:\n{pago}\n\n¡Gracias!',
  firme: 'Hola {cliente}, de {negocio}. Tu pago de {monto} por {concepto} venció el {vence}. Por favor regularízalo hoy.\n\nDatos de pago:\n{pago}',
  ultimo: '{cliente}, último aviso de {negocio}: {monto} por {concepto} (venció {vence}). Necesitamos tu pago o una fecha concreta hoy.\n\n{pago}'
};
const $ = id => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('cz_' + k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem('cz_' + k, JSON.stringify(v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const arr = v => Array.isArray(v) ? v : [];
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const isoDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '';
let debts = arr(load('debts', [])).filter(d => d && typeof d === 'object').map(d => ({
  ...d, id: String(d.id ?? '').replace(/[^\w-]/g, ''), client: String(d.client ?? ''), phone: String(d.phone ?? ''), concept: String(d.concept ?? ''),
  amount: num(d.amount), paidAmount: num(d.paidAmount), sent: num(d.sent), cur: d.cur === 'Bs' ? 'Bs' : 'USD',
  due: isoDay(d.due) || new Date().toISOString().slice(0, 10), promise: isoDay(d.promise),
  payments: arr(d.payments).map(p => ({ date: isoDay(p?.date), amount: num(p?.amount) }))
}));
let prices = arr(load('prices', [])).map(p => ({ name: String(p?.name ?? ''), usd: num(p?.usd) }));
let costs = arr(load('costs', [])).map(c => ({ name: String(c?.name ?? ''), val: num(c?.val) }));
let settings = load('settings', { business: '', pm: '', other: '', cc: '58', tpl: 'amable', tpls: {...TEMPLATES}, rate: 0, pro: false });
let sends = load('sends', { month: '', n: 0 });
let editing = null, sending = null;
if (!settings.deviceId) { settings.deviceId = Array.from(crypto.getRandomValues(new Uint8Array(3)), b => b.toString(16).padStart(2, '0')).join('').toUpperCase(); save('settings', settings); }
const _open = window.open.bind(window);
window.open = u => _open(u, '_blank', 'noopener,noreferrer');
const isPro = () => /^\d{4}-\d{2}-\d{2}$/.test(settings.proUntil || '') && settings.proUntil >= new Date().toISOString().slice(0, 10);

const today = () => new Date().toISOString().slice(0, 10);
const rate = () => Number(settings.rate) || 0;
const rem = d => Math.max(0, d.amount - (d.paidAmount || 0));
const usd = d => d.cur === 'USD' ? rem(d) : (rate() ? rem(d) / rate() : 0);
const usdPaid = d => { const p = d.paid ? d.amount : (d.paidAmount || 0); return d.cur === 'USD' ? p : (rate() ? p / rate() : 0); };
const fmtUsd = n => '$' + n.toLocaleString('es-VE', { maximumFractionDigits: 2 });
const fmtBs = n => 'Bs ' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const status = d => d.paid ? 'paid' : (d.due < today() ? 'overdue' : 'pending');

function money(d) {
  const a = d.paid ? d.amount : rem(d);
  if (d.cur === 'USD') return fmtUsd(a) + (rate() ? ` (${fmtBs(a * rate())})` : '');
  return fmtBs(a) + (rate() ? ` (${fmtUsd(a / rate())})` : '');
}
function normPhone(p) {
  let n = String(p).replace(/\D/g, '').replace(/^0+/, '');
  if (!n.startsWith(settings.cc)) n = settings.cc + n;
  return n;
}
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); }
function sendsUsed() { const m = today().slice(0, 7); if (sends.month !== m) { sends = { month: m, n: 0 }; save('sends', sends); } return sends.n; }
function addMonth(iso) { const d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10); }
function paywall(msg) { toast(msg + ' Activa Pro en Ajustes.'); }

function logPay(d, amount) {
  if (!(amount > 0)) return;
  if (!d.payments) d.payments = [];
  d.payments.push({ date: today(), amount });
}
function showHistory(d) {
  const key = normPhone(d.phone);
  const all = debts.filter(x => normPhone(x.phone) === key).sort((a, b) => b.due.localeCompare(a.due));
  const owed = all.reduce((a, x) => a + (x.paid ? 0 : usd(x)), 0);
  const paid = all.reduce((a, x) => a + usdPaid(x), 0);
  $('hist-title').textContent = 'Historial de ' + d.client;
  $('hist-summary').textContent = `Debe ahora: ${fmtUsd(owed)}${rate() ? ' · ' + fmtBs(owed * rate()) : ''} — Ha pagado: ${fmtUsd(paid)}`;
  $('hist-list').innerHTML = all.map(x => {
    const pays = (x.payments || []).map(p => `${esc(p.date)}: ${num(p.amount)} ${x.cur === 'USD' ? '$' : 'Bs'}`).join(' · ');
    const lbl = { pending: 'Pendiente', overdue: 'Vencida', paid: 'Pagada' }[status(x)];
    return `<li><div class="top"><b>${esc(x.concept || 'Sin concepto')}</b><b>${x.cur === 'USD' ? fmtUsd(x.amount) : fmtBs(x.amount)}</b></div><div class="meta">vence ${esc(x.due)} · ${lbl}${pays ? '<br>Pagos: ' + pays : ''}</div></li>`;
  }).join('');
  $('dlg-hist').showModal();
}
$('hist-close').onclick = () => $('dlg-hist').close();

function weekStats() {
  const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  let collected = 0, count = 0;
  debts.forEach(d => (d.payments || []).forEach(p => {
    if (p.date >= from) { count++; collected += d.cur === 'USD' ? p.amount : (rate() ? p.amount / rate() : 0); }
  }));
  const overdue = debts.filter(d => status(d) === 'overdue');
  return { collected, count, overdueN: overdue.length, overdueUsd: overdue.reduce((a, d) => a + usd(d), 0) };
}
function weekText() {
  const w = weekStats(), r = rate();
  return `*Resumen semanal${settings.business ? ' · ' + settings.business : ''}*\nCobrado: ${fmtUsd(w.collected)}${r ? ' (' + fmtBs(w.collected * r) + ')' : ''} en ${w.count} pago(s)\nVencido: ${w.overdueN} deuda(s) por ${fmtUsd(w.overdueUsd)}${r ? ' (' + fmtBs(w.overdueUsd * r) + ')' : ''}`;
}
$('btn-week').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(weekText()), '_blank');

function payText() {
  return [settings.business && '*' + settings.business + '*', 'Datos para pagar:', settings.pm && 'Pago Móvil: ' + settings.pm, settings.other].filter(Boolean).join('\n');
}
$('btn-share-pay').onclick = () => {
  if (!settings.pm && !settings.other) return toast('Primero escribe tus datos de pago y guarda');
  window.open('https://wa.me/?text=' + encodeURIComponent(payText()), '_blank');
};
$('btn-copy-pay').onclick = async () => {
  if (!settings.pm && !settings.other) return toast('Primero escribe tus datos de pago y guarda');
  try { await navigator.clipboard.writeText(payText()); toast('Datos copiados'); } catch { toast('No se pudo copiar'); }
};

function render() {
  const act = debts.filter(d => !d.paid);
  const sum = f => debts.filter(f).reduce((a, d) => a + usd(d), 0);
  $('sum-pending').textContent = fmtUsd(sum(d => !d.paid));
  $('sum-overdue').textContent = fmtUsd(sum(d => status(d) === 'overdue'));
  $('sum-paid').textContent = fmtUsd(debts.reduce((a, d) => a + usdPaid(d), 0));
  const due = act.filter(d => d.due <= today() || d.promise === today()).sort((a, b) => a.due.localeCompare(b.due));
  $('due-list').innerHTML = due.length ? due.map(row).join('') : '<li class="empty">Nada por cobrar hoy 🎉</li>';
  const f = $('filter').value, q = $('search').value.trim().toLowerCase();
  const list = debts.filter(d => (f === 'all' || status(d) === f || (f === 'pending' && !d.paid)) && (!q || (d.client + ' ' + d.concept).toLowerCase().includes(q))).sort((a, b) => a.due.localeCompare(b.due));
  $('debt-list').innerHTML = list.length ? list.map(row).join('') : '<li class="empty">Aún no tienes deudas aquí. Agrega la primera.</li>';
  $('plan-info').textContent = isPro() ? ('Plan Pro: sin límites hasta ' + settings.proUntil + '.') : `Plan gratis: ${act.length}/${FREE_DEBTS} deudas activas · ${sendsUsed()}/${FREE_SENDS} envíos este mes.`;
  $('plan-state').textContent = isPro() ? ('Pro activo hasta ' + settings.proUntil + '.') : 'Plan gratis (5 deudas activas y 10 envíos/mes).';
  $('device-id').textContent = settings.deviceId;
  renderCosts(); renderPrices(); renderWeek();
}
function renderWeek() {
  const w = weekStats(), r = rate();
  $('week-box').innerHTML = `Cobrado (7 días): <b>${fmtUsd(w.collected)}</b>${r ? ' · ' + fmtBs(w.collected * r) : ''}<br>Vencido: <b>${w.overdueN}</b> deuda(s) por ${fmtUsd(w.overdueUsd)}`;
}
function row(d) {
  const st = status(d);
  const lbl = { pending: 'Pendiente', overdue: 'Vencida', paid: 'Pagada' }[st];
  return `<li><div class="top"><b>${esc(d.client)}</b><b>${esc(money(d))}</b></div>
  <div class="meta">${esc(d.concept || 'Sin concepto')} · vence ${esc(d.due)} <span class="badge ${st}">${lbl}</span>${d.repeat ? ' 🔁' : ''}${d.promise ? ' · promesa ' + esc(d.promise) : ''}  ${d.sent ? ' · enviados ' + num(d.sent) : ''}</div>
    <div class="acts">${d.paid ? '' : `<button data-a="send" data-id="${esc(d.id)}">Cobrar</button><button data-a="part" data-id="${esc(d.id)}">Abonar</button><button data-a="paid" data-id="${esc(d.id)}">Marcar pagada</button><button data-a="edit" data-id="${esc(d.id)}">Editar</button>`}<button data-a="hist" data-id="${esc(d.id)}">Historial</button><button data-a="del" data-id="${esc(d.id)}">Borrar</button></div></li>`;
}

function buildMessage(d) {
  const pago = [settings.pm && 'Pago Móvil: ' + settings.pm, settings.other].filter(Boolean).join('\n');
  const map = { cliente: d.client, monto: money(d), concepto: d.concept || 'tu pedido', vence: d.due, negocio: settings.business, pago };
  return (settings.tpls[settings.tpl] || TEMPLATES.amable).replace(/\{(\w+)\}/g, (m, k) => map[k] ?? m);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const d = debts.find(x => x.id === b.dataset.id);
  if (b.dataset.a === 'send') {
    if (!settings.pm && !settings.other) { toast('Primero agrega tus datos de pago en Ajustes'); return showTab('settings'); }
    if (!isPro() && sendsUsed() >= FREE_SENDS) return paywall('Llegaste a 10 envíos este mes.');
    sending = d;
    $('send-text').value = buildMessage(d);
    updateLink(); $('dlg-send').showModal();
  } else if (b.dataset.a === 'paid') {
    logPay(d, rem(d)); d.paid = true; d.paidAt = today(); d.paidAmount = d.amount;
    if (d.repeat === 'monthly') debts.push({ ...d, id: crypto.randomUUID(), paid: false, paidAt: null, paidAmount: 0, payments: [], due: addMonth(d.due), promise: '', sent: 0 });
    save('debts', debts); render(); toast('Marcada como pagada');
  } else if (b.dataset.a === 'part') {
    const sym = d.cur === 'USD' ? '$' : 'Bs';
    const v = parseFloat(String(prompt(`¿Cuánto abonó ${d.client}? (${sym}) Pendiente: ${rem(d)}`) || '').replace(',', '.'));
    if (!(v > 0)) return;
    logPay(d, Math.min(v, rem(d))); d.paidAmount = (d.paidAmount || 0) + v;
    if (d.paidAmount >= d.amount) { b.dataset.a = 'paid'; d.paidAmount = d.amount; d.paid = true; d.paidAt = today(); if (d.repeat === 'monthly') debts.push({ ...d, id: crypto.randomUUID(), paid: false, paidAt: null, paidAmount: 0, payments: [], due: addMonth(d.due), promise: '', sent: 0 }); }
    save('debts', debts); render(); toast(d.paid ? 'Deuda saldada' : 'Abono registrado');
  } else if (b.dataset.a === 'del') {
    if (confirm('¿Borrar esta deuda?')) { debts = debts.filter(x => x !== d); save('debts', debts); render(); }
  } else if (b.dataset.a === 'edit') openDebt(d);
  else if (b.dataset.a === 'hist') showHistory(d);
});
function updateLink() {
  $('send-link').href = `https://wa.me/${normPhone(sending.phone)}?text=${encodeURIComponent($('send-text').value)}`;
}
$('send-text').addEventListener('input', updateLink);
$('send-link').addEventListener('click', () => {
  sendsUsed(); sends.n++; save('sends', sends);
  sending.sent = (sending.sent || 0) + 1; save('debts', debts);
  $('dlg-send').close(); render();
});
$('send-cancel').onclick = () => $('dlg-send').close();

function openDebt(d) {
  editing = d || null;
  $('debt-title').textContent = d ? 'Editar deuda' : 'Nueva deuda';
  $('d-client').value = d?.client || ''; $('d-phone').value = d?.phone || ''; $('d-concept').value = d?.concept || '';
  $('d-amount').value = d?.amount || ''; $('d-cur').value = d?.cur || 'USD';
  $('d-due').value = d?.due || today(); $('d-repeat').value = d?.repeat || ''; $('d-promise').value = d?.promise || '';
  $('dlg-debt').showModal();
}
$('btn-new-debt').onclick = () => {
  if (!isPro() && debts.filter(d => !d.paid).length >= FREE_DEBTS) return paywall('Llegaste a 5 deudas activas.');
  openDebt(null);
};
$('d-cancel').onclick = () => $('dlg-debt').close();
$('form-debt').addEventListener('submit', () => {
  const data = {
    client: $('d-client').value.trim(), phone: $('d-phone').value.trim(), concept: $('d-concept').value.trim(),
    amount: parseFloat($('d-amount').value), cur: $('d-cur').value, due: $('d-due').value,
    repeat: $('d-repeat').value, promise: $('d-promise').value
  };
  if (!data.client || !(data.amount > 0) || normPhone(data.phone).length < 10) return toast('Revisa nombre, monto y teléfono');
  if (editing) { Object.assign(editing, data); if ((editing.paidAmount || 0) >= editing.amount) { editing.paid = true; editing.paidAmount = editing.amount; editing.paidAt = today(); } }
  else debts.push({ id: crypto.randomUUID(), paid: false, paidAmount: 0, sent: 0, ...data });
  save('debts', debts); render(); toast('Guardado');
});
$('filter').onchange = render;
$('search').addEventListener('input', render);

function renderCosts() {
  $('cost-list').innerHTML = costs.length ? costs.map((c, i) => `<li><div class="top"><span>${esc(c.name)}</span><span>${fmtUsd(c.val)} <button data-c="${i}" class="rmcost">✕</button></span></div></li>`).join('') : '<li class="empty">Añade tus costos</li>';
  const total = costs.reduce((a, c) => a + c.val, 0);
  const m = parseFloat($('p-margin').value) || 0, fee = parseFloat($('p-fee').value) || 0;
  const el = $('price-result');
  if (m + fee >= 100) { el.textContent = 'Ganancia + comisión debe ser menor a 100%.'; return; }
  if (!total) { el.textContent = 'Añade costos para calcular el precio.'; return; }
  const price = total / (1 - (m + fee) / 100);
  el.innerHTML = `Costo total: ${fmtUsd(total)}<b>Vende a ${fmtUsd(Math.ceil(price * 100) / 100)}${rate() ? ' · ' + fmtBs(price * rate()) : ''}</b>Ganancia neta: ${fmtUsd(price * m / 100)} por unidad`;
  el.dataset.price = price;
}
function renderPrices() {
  $('price-list').innerHTML = prices.length ? prices.map((p, i) => `<li><div class="top"><b>${esc(p.name)}</b><span>${fmtUsd(p.usd)}${rate() ? ' · ' + fmtBs(p.usd * rate()) : ''} <button data-p="${i}" class="rmprice">✕</button></span></div></li>`).join('') : '<li class="empty">Aún no has guardado precios</li>';
}
document.addEventListener('click', e => {
  const c = e.target.closest('.rmcost'); if (c) { costs.splice(+c.dataset.c, 1); save('costs', costs); renderCosts(); }
  const p = e.target.closest('.rmprice'); if (p) { prices.splice(+p.dataset.p, 1); save('prices', prices); renderPrices(); }
});
$('btn-add-cost').onclick = () => {
  const name = $('c-name').value.trim(), val = parseFloat($('c-val').value.replace(',', '.'));
  if (!name || !(val >= 0)) return toast('Escribe el nombre y el costo');
  costs.push({ name, val }); save('costs', costs); $('c-name').value = ''; $('c-val').value = ''; renderCosts();
};
['p-margin', 'p-fee'].forEach(id => $(id).addEventListener('input', renderCosts));
$('btn-share-price').onclick = () => {
  const price = parseFloat($('price-result').dataset.price), name = $('p-name').value.trim();
  if (!price || !name) return toast('Escribe el producto y añade costos');
  const usdP = Math.ceil(price * 100) / 100;
  prices = prices.filter(p => p.name !== name); prices.push({ name, usd: usdP });
  save('prices', prices); renderPrices();
  const lines = prices.map(p => `• ${p.name}: ${fmtUsd(p.usd)}${rate() ? ' (' + fmtBs(p.usd * rate()) + ')' : ''}`).join('\n');
  window.open('https://wa.me/?text=' + encodeURIComponent(`*${settings.business || 'Lista de precios'}*\n${lines}`), '_blank');
};

function fillSettings() {
  $('s-business').value = settings.business; $('s-pm').value = settings.pm; $('s-other').value = settings.other; $('s-cc').value = settings.cc;
  $('s-tpl').innerHTML = Object.keys(TEMPLATES).map(k => `<option ${k === settings.tpl ? 'selected' : ''}>${esc(k)}</option>`).join('');
  $('s-tpl-text').value = settings.tpls[settings.tpl]; $('rate').value = settings.rate || '';
}
$('s-tpl').onchange = () => { settings.tpl = $('s-tpl').value; $('s-tpl-text').value = settings.tpls[settings.tpl]; };
$('btn-save-settings').onclick = () => {
  Object.assign(settings, { business: $('s-business').value.trim(), pm: $('s-pm').value.trim(), other: $('s-other').value.trim(), cc: $('s-cc').value.replace(/\D/g, '') || '58', tpl: $('s-tpl').value });
  settings.tpls[settings.tpl] = $('s-tpl-text').value;
  save('settings', settings); render(); toast('Ajustes guardados');
};
function rateInfo() {
  const f = settings.rateDate ? new Date(settings.rateDate + 'T12:00:00').toLocaleDateString('es-VE') : '';
  $('rate-info').textContent = settings.rateManual ? 'Tasa manual' : (settings.rateDate ? `Tasa oficial BCV · ${f}` : 'Sin tasa: escríbela o pulsa ↻');
}
async function fetchRate(force) {
  if (!force && settings.rateManual) return;
  if (!force && settings.rateCheck === today() && settings.rate) return;
  try {
    const r = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('http');
    const j = await r.json();
    const v = Number(j.promedio);
    if (!Number.isFinite(v) || v <= 0 || v >= 1e6) throw new Error('tasa inválida');
    const prev = Number(settings.rate);
    if (prev > 0 && !force && Math.abs(v - prev) / prev > 0.3) throw new Error('variación sospechosa');
    const fd = String(j.fechaActualizacion).slice(0, 10);
    Object.assign(settings, { rate: v, rateManual: false, rateCheck: today(), rateDate: /^\d{4}-\d{2}-\d{2}$/.test(fd) ? fd : today() });
    save('settings', settings); $('rate').value = v; render(); rateInfo();
    if (force) toast('Tasa BCV actualizada');
  } catch {
    if (force) toast('No se pudo actualizar. Usando la última tasa guardada');
    rateInfo();
  }
}
$('rate').addEventListener('input', () => {
  settings.rate = parseFloat($('rate').value) || 0; settings.rateManual = true; save('settings', settings); render(); rateInfo();
});
$('btn-rate').onclick = () => fetchRate(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) fetchRate(); });
$('btn-buy-pro').onclick = () => {
  const plan = $('pro-plan').selectedOptions[0].textContent;
  const msg = `Hola, quiero activar CobraZap Pro: ${plan}. Mi ID de dispositivo: ${settings.deviceId}. Envíame los datos de pago.`;
  window.open(`https://wa.me/${OWNER_WA}?text=${encodeURIComponent(msg)}`, '_blank');
};
$('btn-activate').onclick = async () => {
  const until = await verifyCode($('pro-code').value, settings.deviceId);
  if (!until) return toast('Código inválido, vencido o de otro dispositivo');
  settings.proUntil = until;
  save('settings', settings); $('pro-code').value = ''; render(); toast('Pro activado hasta ' + settings.proUntil);
};
$('btn-export').onclick = () => {
  const { deviceId, proUntil, ...safeSettings } = settings;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ debts, prices, costs, settings: safeSettings }, null, 2)], { type: 'application/json' }));
  a.download = 'cobrazap-respaldo.json'; a.click();
};

function showTab(t) {
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + t));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => showTab(b.dataset.tab));

fillSettings(); render(); rateInfo(); fetchRate();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
