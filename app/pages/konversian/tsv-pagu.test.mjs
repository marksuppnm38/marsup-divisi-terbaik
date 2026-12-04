import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTsvPagu, parseAngkaRupiah } from './tsv-pagu.js';

test('3 kolom tanpa header: nama, qty, pagu', () => {
  const r = parseTsvPagu('Trocar 5mm\t10\t1.500.000\nBed ICU\t2\t134 jt');
  assert.deepEqual(r.map(x => [x.raw_text, x.qty, x.pagu_satuan]), [['Trocar 5mm', 10, 1500000], ['Bed ICU', 2, 134000000]]);
});
test('header menentukan urutan kolom', () => {
  const r = parseTsvPagu('Pagu\tPermintaan\tQty\n500.000\tInfusion Pump\t5');
  assert.deepEqual([r[0].raw_text, r[0].qty, r[0].pagu_satuan], ['Infusion Pump', 5, 500000]);
});
test('mode total dibagi qty', () => {
  const r = parseTsvPagu('Bed ICU\t2\t268.000.000', { modePagu: 'total' });
  assert.equal(r[0].pagu_satuan, 134000000);
});
test('pagu kosong/rusak jadi null, qty kosong jadi null', () => {
  const r = parseTsvPagu('A\t\t\nB\t3\tabc');
  assert.deepEqual(r.map(x => [x.qty, x.pagu_satuan]), [[null, null], [3, null]]);
});
test('Rp prefix dan koma desimal', () => {
  assert.equal(parseAngkaRupiah('Rp 1.500.000,00'), 1500000);
  assert.equal(parseAngkaRupiah('150rb'), 150000);
  assert.equal(parseAngkaRupiah(''), null);
});
test('baris tanpa nama dilaporkan, bukan hilang diam-diam; paste tanpa tab terdeteksi', () => {
  const r = parseTsvPagu('\t2\t100\nX\t1\t5');
  assert.equal(r.length, 1); assert.equal(r._skipped.length, 1);
  assert.equal(parseTsvPagu('Trocar 10')._tanpaTab, true);
});
