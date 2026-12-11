// Dinero y fechas sin DOM: se usa en el navegador (window.Money) y en las pruebas de Node.
(function (root) {
  'use strict';

  // ROUND_HALF_UP a 2 decimales. toPrecision(15) quita el ruido binario (1.005 -> "1.00500000000000").
  function round2(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    const a = Math.abs(x);
    if (a < 1e-6) return 0;
    if (a >= 1e15) return x;
    const v = Number(Math.round(Number(a.toPrecision(15) + 'e2')) + 'e-2');
    return x < 0 ? -v : v;
  }

  // Redondeo hacia arriba al centavo (precios de venta): nunca cobra un centavo de más por ruido binario.
  function ceil2(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    const c = round2(x);
    return c < x - 1e-9 ? round2(c + 0.01) : c;
  }

  const toBs = (usd, rate) => (Number(rate) > 0 ? round2(Number(usd) * Number(rate)) : 0);
  const toUsd = (bs, rate) => (Number(rate) > 0 ? round2(Number(bs) / Number(rate)) : 0);
  const withIgtf = (usd, pct) => round2(Number(usd) * (1 + Number(pct) / 100));

  const fmtUsd = n => '$' + round2(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtBs = n => 'Bs ' + round2(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Acepta "1,50", "1.50", "1.234,56" y "1,234.56". Devuelve NaN si no es un número.
  function parseAmount(v) {
    let s = String(v ?? '').trim().replace(/\s/g, '');
    if (!s) return NaN;
    if (s.includes(',') && s.includes('.')) {
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  // Fechas en hora local del dispositivo (en Venezuela, UTC-4): toISOString() adelantaba el día a las 8 pm.
  const pad = n => String(n).padStart(2, '0');
  const localDay = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const isoDay = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '');
  const parts = iso => iso.split('-').map(Number);
  function addDays(iso, n) { const [y, m, d] = parts(iso); return localDay(new Date(y, m - 1, d + n)); }
  // Mes siguiente sin desbordar: 31-ene -> 28/29-feb (no 3-mar).
  function addMonth(iso) {
    const [y, m, d] = parts(iso);
    const last = new Date(y, m + 1, 0).getDate();
    return localDay(new Date(y, m, Math.min(d, last)));
  }
  function daysBetween(a, b) {
    const [ya, ma, da] = parts(a), [yb, mb, db] = parts(b);
    return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 864e5);
  }

  const api = { round2, ceil2, toBs, toUsd, withIgtf, fmtUsd, fmtBs, parseAmount, localDay, isoDay, addDays, addMonth, daysBetween };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Money = api;
})(typeof window !== 'undefined' ? window : globalThis);
