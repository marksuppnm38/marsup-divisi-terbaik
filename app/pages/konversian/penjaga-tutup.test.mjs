// Tes penjaga tutup tab Konversian. Jalankan: node --test app/pages/konversian/penjaga-tutup.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buatPenjagaTutup } from './penjaga-tutup.js';

const event = () => { const e = { dicegah: 0, returnValue: undefined, preventDefault() { e.dicegah++; } }; return e; };

test('bersih -> browser TIDAK bertanya (tidak preventDefault, returnValue tak disentuh)', () => {
  const e = event();
  assert.equal(buatPenjagaTutup(() => false)(e), undefined);
  assert.equal(e.dicegah, 0);
  assert.equal(e.returnValue, undefined);
});

test('ada yang tertunda -> bertanya (preventDefault + returnValue kosong)', () => {
  const e = event();
  assert.equal(buatPenjagaTutup(() => true)(e), '');
  assert.equal(e.dicegah, 1);
  assert.equal(e.returnValue, '');
});

test('status dibaca SAAT event terjadi, bukan saat handler dibuat', () => {
  let kotor = false;
  const h = buatPenjagaTutup(() => kotor);
  const e1 = event(); h(e1); assert.equal(e1.dicegah, 0);
  kotor = true;
  const e2 = event(); h(e2); assert.equal(e2.dicegah, 1);
  kotor = false;
  const e3 = event(); h(e3); assert.equal(e3.dicegah, 0);
});

test('isDirty melempar -> dianggap dirty; bukan fungsi -> dianggap bersih', () => {
  const e1 = event(); buatPenjagaTutup(() => { throw new Error('x'); })(e1); assert.equal(e1.dicegah, 1);
  const e2 = event(); buatPenjagaTutup(undefined)(e2); assert.equal(e2.dicegah, 0);
  const e3 = event(); buatPenjagaTutup('bukan fungsi')(e3); assert.equal(e3.dicegah, 0);
});

test('event aneh (null / tanpa preventDefault) tidak melempar', () => {
  assert.doesNotThrow(() => buatPenjagaTutup(() => true)(null));
  assert.doesNotThrow(() => buatPenjagaTutup(() => true)({}));
});
