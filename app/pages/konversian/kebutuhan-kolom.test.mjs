import test from 'node:test';
import assert from 'node:assert/strict';
import { nilaiPagu, adaPaguItem, kolomKebutuhan } from './kebutuhan-kolom.js';

test('tanpa pagu: susunan kolom sama persis dengan export lama (e-Katalog)', () => {
  const k = kolomKebutuhan({ swasta: false, adaPagu: false });
  assert.deepEqual(k.headers, ['No.','Item Diminta','Qty Diminta','Kode Produk','Deskripsi','Harga','Total','Link','Gambar']);
  assert.deepEqual(k.widths, [5,36,12,22,36,16,16,16,14]);
  assert.deepEqual([k.kode, k.deskripsi, k.harga, k.total, k.link, k.gambar], [4,5,6,7,8,9]);
  assert.equal(k.pagu, null);
  assert.deepEqual(k.merged, [1,2,3]);
});
test('tanpa pagu: susunan kolom sama persis dengan export lama (Swasta, tanpa Link)', () => {
  const k = kolomKebutuhan({ swasta: true, adaPagu: false });
  assert.deepEqual(k.headers, ['No.','Item Diminta','Qty Diminta','Kode Produk','Deskripsi','Harga','Total','Gambar']);
  assert.deepEqual(k.widths, [5,36,12,22,36,16,16,14]);
  assert.deepEqual([k.link, k.gambar], [null, 8]);
});
test('ada pagu: kolom Pagu setelah Qty Diminta, sisanya geser satu, ikut di-merge', () => {
  const k = kolomKebutuhan({ swasta: false, adaPagu: true });
  assert.deepEqual(k.headers, ['No.','Item Diminta','Qty Diminta','Pagu','Kode Produk','Deskripsi','Harga','Total','Link','Gambar']);
  assert.equal(k.widths.length, k.headers.length);
  assert.deepEqual([k.pagu, k.kode, k.deskripsi, k.harga, k.total, k.link, k.gambar], [4,5,6,7,8,9,10]);
  assert.deepEqual(k.merged, [1,2,3,4]);
  const s = kolomKebutuhan({ swasta: true, adaPagu: true });
  assert.equal(s.headers.length, 9);
  assert.deepEqual([s.link, s.gambar], [null, 9]);
});
test('nilaiPagu / adaPaguItem', () => {
  assert.equal(nilaiPagu({ pagu_satuan: 150000000 }), 150000000);
  assert.equal(nilaiPagu({ pagu_satuan: '150000000' }), 150000000);
  assert.equal(nilaiPagu({ pagu_satuan: 0 }), 0);
  assert.equal(nilaiPagu({ pagu_satuan: null }), null);
  assert.equal(nilaiPagu({}), null);
  assert.equal(nilaiPagu({ pagu_satuan: 'abc' }), null);
  assert.equal(adaPaguItem([{ pagu_satuan: null }, {}]), false);
  assert.equal(adaPaguItem([{ pagu_satuan: null }, { pagu_satuan: 5 }]), true);
  assert.equal(adaPaguItem([]), false);
  assert.equal(adaPaguItem(undefined), false);
});
