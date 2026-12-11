const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../money.js');

test('round2 usa ROUND_HALF_UP sin ruido binario', () => {
  assert.equal(M.round2(1.005), 1.01);
  assert.equal(M.round2(2.675), 2.68);
  assert.equal(M.round2(0.1 + 0.2), 0.3);
  assert.equal(M.round2(-1.005), -1.01);
  assert.equal(M.round2('abc'), 0);
  assert.equal(M.round2(1234567.125), 1234567.13);
});

test('ceil2 no cobra un centavo de más por coma flotante', () => {
  assert.equal(M.ceil2(0.07), 0.07);
  assert.equal(Math.ceil(0.07 * 100) / 100, 0.08); // el cálculo anterior fallaba
  assert.equal(M.ceil2(0.07 * 100 / 100), 0.07);
  assert.equal(M.ceil2(1.001), 1.01);
  assert.equal(M.ceil2(1.15), 1.15);
  assert.equal(M.ceil2(10 / (1 - 0.4)), 16.67);
});

test('conversión USD/Bs redondeada y segura sin tasa', () => {
  assert.equal(M.toBs(1.005, 36.5), 36.68);
  assert.equal(M.toUsd(100, 36.5), 2.74);
  assert.equal(M.toBs(10, 0), 0);
  assert.equal(M.toUsd(10, 0), 0);
  assert.equal(M.withIgtf(100, 3), 103);
});

test('parseAmount entiende el formato venezolano', () => {
  assert.equal(M.parseAmount('1.234,56'), 1234.56);
  assert.equal(M.parseAmount('1,234.56'), 1234.56);
  assert.equal(M.parseAmount('1,5'), 1.5);
  assert.equal(M.parseAmount('2.50'), 2.5);
  assert.ok(Number.isNaN(M.parseAmount('')));
  assert.ok(Number.isNaN(M.parseAmount('abc')));
});

test('formato siempre con 2 decimales', () => {
  assert.equal(M.fmtUsd(5.5), '$5,50');
  assert.match(M.fmtBs(1234.5), /^Bs 1\.234,50$/);
});

test('localDay usa la fecha local, no UTC', () => {
  assert.equal(M.localDay(new Date(2026, 11, 11, 21, 30)), '2026-12-11');
  assert.equal(M.localDay(new Date(2026, 0, 5, 0, 5)), '2026-01-05');
});

test('addMonth no desborda y addDays/daysBetween son consistentes', () => {
  assert.equal(M.addMonth('2026-01-31'), '2026-02-28');
  assert.equal(M.addMonth('2028-01-31'), '2028-02-29');
  assert.equal(M.addMonth('2026-12-15'), '2027-01-15');
  assert.equal(M.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(M.daysBetween('2026-12-01', '2026-12-11'), 10);
  assert.equal(M.isoDay('2026-1-1'), '');
});
