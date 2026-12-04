import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAngkaRupiah, deteksiHeaderTsv, parseBarisTsv } from './tsv-pagu.js';

test('baris ber-tab: nama, qty, pagu satuan', () => {
  assert.deepEqual(parseBarisTsv('Set Cimino\t1\tRp 214.172.280'), { raw_text: 'Set Cimino', qty: 1, pagu_satuan: 214172280, satuan: null });
  assert.equal(parseBarisTsv('Set instrumen katup jantung\t2\tRp 520.790.571').pagu_satuan, 520790571);
});
test('header menentukan urutan kolom', () => {
  const k = deteksiHeaderTsv(['Pagu', 'Permintaan', 'Qty']);
  assert.deepEqual(k, { nama: 1, qty: 2, pagu: 0 });
  const r = parseBarisTsv('500.000\tInfusion Pump\t5', k);
  assert.deepEqual([r.raw_text, r.qty, r.pagu_satuan], ['Infusion Pump', 5, 500000]);
});
test('baris data bukan header', () => {
  assert.equal(deteksiHeaderTsv(['Set Cimino', '1', 'Rp 214.172.280']), null);
});
test('pagu/qty kosong atau rusak jadi null, nama kosong dibuang', () => {
  assert.deepEqual([parseBarisTsv('A\t\t').qty, parseBarisTsv('A\t\t').pagu_satuan], [null, null]);
  assert.equal(parseBarisTsv('B\t3\tabc').pagu_satuan, null);
  assert.equal(parseBarisTsv('\t2\t100'), null);
});
test('format angka', () => {
  assert.equal(parseAngkaRupiah('Rp 1.500.000,00'), 1500000);
  assert.equal(parseAngkaRupiah('134 jt'), 134000000);
  assert.equal(parseAngkaRupiah('150rb'), 150000);
  assert.equal(parseAngkaRupiah(''), null);
});
