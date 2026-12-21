import { test } from 'node:test';
import assert from 'node:assert/strict';
import { susunSummary, untukCetak, itemLampiran, summaryAktif } from './summary-logic.js';

const it = (kode, qty, harga) => ({ kode_produk: kode, nama_produk: 'N ' + kode, qty, harga_ekat: harga });
const bagian = [
  { sid: 'utama', items: [it('A', 2, 100), it('B', 1, 50)] },
  { sid: '7', judulAwal: 'ICU', items: [it('A', 3, 100)] },
];

test('tiap sumber jadi kelompok sendiri, produk kembar tidak dilebur', () => {
  const m = susunSummary(bagian);
  assert.deepEqual(m.kelompok.map((k) => [k.judulAwal, k.subtotal]), [['Kebutuhan 1', 250], ['ICU', 300]]);
  assert.equal(m.total, 550);
});

test('editan: pindah, urut, harga, qty, sembunyi, nama', () => {
  const m = susunSummary(bagian, {
    kelompok: [{ id: 'k1', judul: 'IGD' }, { id: 'utama', judul: 'OK' }],
    baris: { 'utama|B': { kel: 'k1', harga: 70, qty: 2, nama: 'Baru' }, 'utama|A': { sembunyi: true } },
  });
  assert.deepEqual(untukCetak(m).map((k) => [k.judulCetak, k.rows.map((r) => [r.nama, r.total])]),
    [['IGD', [['Baru', 140]]], ['ICU', [['N A', 300]]]]);
  assert.equal(m.total, 440);
});

test('kelompok tujuan hilang -> baris kembali ke sumbernya', () => {
  const m = susunSummary(bagian, { baris: { 'utama|A': { kel: 'hilang' } } });
  assert.equal(m.kelompok[0].rows.length, 2);
});

test('lampiran: unik, qty dijumlah', () => {
  const x = itemLampiran(untukCetak(susunSummary(bagian)));
  assert.deepEqual(x.map((i) => [i.kode_produk, i.qty]), [['A', 5], ['B', 1]]);
});

test('satu sumber tanpa judul -> tanpa judul cetak, default tidak aktif', () => {
  assert.equal(untukCetak(susunSummary([bagian[0]]))[0].judulCetak, '');
  assert.equal(summaryAktif({}, 1), false);
  assert.equal(summaryAktif({}, 3), true);
});
