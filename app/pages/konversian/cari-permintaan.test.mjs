import test from 'node:test';
import assert from 'node:assert/strict';
import { frasaRe, pecahSorot, gabungBarang, kelompokkanPermintaan } from './cari-permintaan.js';

const sorot = (t, k) => pecahSorot(t, k).filter((_, i) => i % 2);

test('sorot: frasa utuh atau kata utuh, token 1 huruf tidak sendirian', () => {
  assert.deepEqual(sorot('S-Hook besar', ['s', 'hook']), ['S-Hook']);
  assert.deepEqual(sorot('Serumen hook s', ['s', 'hook']), ['hook']);
  assert.deepEqual(sorot('Hooklet set', ['s', 'hook']), []);
  assert.deepEqual(sorot('S set', ['s']), []);
});

test('gabung: diminta + barang tertaut jadi satu, teks sama tidak diulang, frasa di depan', () => {
  const minta = [{ teks: 'S Hook', qty: 4, kodes: ['D3'] }, { teks: 'Pinset', qty: 1, kodes: [] }];
  const barang = [{ kode: 'P1', nama: 'PINSET', qty: 2 }];
  const isi = new Map([['D3', { nama: 'Deaver Retractor', qty: 4 }]]);
  const e = gabungBarang(minta, barang, isi, frasaRe(['s', 'hook']));
  assert.equal(e.length, 2);
  assert.deepEqual([e[0].diminta, e[0].nama, e[0].qty], ['S Hook', 'Deaver Retractor', 4]);
  assert.deepEqual([e[1].diminta, e[1].nama, e[1].qty], [null, 'PINSET', 2]);
});

test('permintaan: tautan produk dari dua sumber tanpa duplikat', () => {
  const m = kelompokkanPermintaan([{ raw_text: 'x', qty: 1, matched_kode_produk: 'A', permintaan_item_produk: [{ kode_produk: 'A' }, { kode_produk: 'B' }], permintaan_rs: { sesi_id: 7 } }]);
  assert.deepEqual(m.get('7')[0].kodes, ['A', 'B']);
});
