import test from 'node:test';
import assert from 'node:assert/strict';
import { gabungItem } from './gabung-sesi-logic.js';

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
