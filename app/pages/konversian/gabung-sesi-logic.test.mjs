import test from 'node:test';
import assert from 'node:assert/strict';
import { gabungItem, gabungKebutuhan } from './gabung-sesi-logic.js';

const utama = [{ kode_produk: 'A', qty: 2, harga_ekat: 100 }];
const sumber = [{ id: '2', nama: 'RS B', items: [{ kode_produk: 'A', qty: 5, harga_ekat: 120 }, { kode_produk: 'C', qty: 1 }] }];

test('default menjumlahkan, harga sesi aktif dipakai, item baru di belakang', () => {
  const r = gabungItem({ utama, sumber });
  assert.deepEqual(r.items.map((i) => [i.kode_produk, i.qty]), [['A', 7], ['C', 1]]);
  assert.equal(r.items[0].harga_ekat, 100);
  assert.equal(r.duplikat[0].bedaHarga, true);
  assert.equal(utama[0].qty, 2);
});

test('aturan per produk', () => {
  assert.equal(gabungItem({ utama, sumber, aturan: { A: 'terbesar' } }).items[0].qty, 5);
  assert.equal(gabungItem({ utama, sumber, aturan: { A: 'utama' } }).items[0].qty, 2);
});

test('Kebutuhan RS: section senama disatukan, baris identik dilebur, sumber tidak termutasi', () => {
  const d = (id, qty, text = 'Gunting') => ({
    sections: [{ id, nama_section: 'OK', pagu: 10 }],
    items: [{ id, section_id: id, raw_text: text, qty_diminta: qty, matched_items: [{ kode_produk: 'A', qty_alokasi: null }] }],
  });
  const utama = d(1, 2);
  const r = gabungKebutuhan([utama, d(2, 3), d(3, 1, 'Klem')]);
  assert.equal(r.sections.length, 1);
  assert.equal(r.sections[0].pagu, 30);
  assert.deepEqual(r.items.map((i) => i.qty_diminta), [5, 1]);
  assert.equal(gabungKebutuhan([utama, d(2, 3)], { A: 'terbesar' }).items[0].qty_diminta, 3);
  assert.equal(utama.items[0].qty_diminta, 2);
});

test('modul UI bisa diimpor (semua nama import ada)', async () => {
  const m = await import('./gabung-sesi.js');
  assert.equal(typeof m.buatGabungSesi, 'function');
});
