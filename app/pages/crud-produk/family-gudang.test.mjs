// Jalankan: node --test app/pages/crud-produk/family-gudang.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { susunGudang, barangUnik } from './family-gudang.js';

const p = (id, kode_asli, kode_produk, nama_produk, stok_qty) => ({ id, kode_asli, kode_produk, nama_produk, stok_qty });
const setara = { nama: 'FORCEPS', brand: 'ROBUST', status: 'setuju', catatan: [['EA022R', 'gigi 5x6 hanya di satu sisi']],
  produk: [p(1, 'EA022R', 'RBE-1', 'A', 5), p(2, '11-1', 'RBK-1', 'B', 0), p(3, '11-1', 'RBK-2', 'B2', null), p(4, 'EA023R', 'RBE-3', 'C', 9)] };
const tolak = { nama: 'Y', brand: 'ROBUST', status: 'tolak', catatan: [], produk: [p(5, 'A1', 'x', 'a', 1), p(6, 'B1', 'y', 'b', 2)] };
const belum = { nama: 'Z', brand: 'ROBUST', status: 'belum', catatan: [], produk: [p(7, 'A2', 'x', 'a', 1), p(8, 'B2', 'y', 'b', 2)] };

test('produk berkode asli sama dihitung satu barang (stok sekali), kode produk digabung', () => {
  const b = barangUnik(setara.produk);
  assert.equal(b.length, 3);
  assert.deepEqual(b.find((x) => x.kode === '11-1').kodeProduk, ['RBK-1', 'RBK-2']);
});

test('hanya Setara masuk Cari Pengganti, Bukan barang sama masuk JANGAN DITUKAR, Belum tidak diekspor', () => {
  const { pengganti, jangan, gambar } = susunGudang([setara, tolak, belum]);
  assert.equal(pengganti.length, 6, '3 barang unik -> 3x2 pasangan');
  assert.equal(jangan.length, 2, '2 barang -> 2 arah');
  assert.ok(pengganti.every((r) => r.brand === 'ROBUST'));
  assert.ok(!JSON.stringify([pengganti, jangan, gambar]).includes('A2'), 'family belum diputuskan tidak ikut');
});

test('stok pengganti, total stok kelompok, dan urutan: stok pengganti terbanyak dulu', () => {
  const { pengganti } = susunGudang([setara]);
  const untuk = pengganti.filter((r) => r.kodeDicari === '11-1');
  assert.deepEqual(untuk.map((r) => [r.kodePengganti, r.stokPengganti]), [['EA023R', 9], ['EA022R', 5]]);
  assert.ok(pengganti.every((r) => r.totalKelompok === 14));
  assert.equal(untuk[0].stokDicari, 0);
});

test('catatan beda menempel hanya pada pasangan yang menyangkut kodenya', () => {
  const { pengganti } = susunGudang([setara]);
  const c = (a, b) => pengganti.find((r) => r.kodeDicari === a && r.kodePengganti === b).catatan;
  assert.match(c('EA022R', 'EA023R'), /gigi 5x6/);
  assert.match(c('11-1', 'EA022R'), /gigi 5x6/);
  assert.equal(c('11-1', 'EA023R'), '');
});

test('stok tidak ada data tetap null (bukan 0), supaya gudang tidak salah baca', () => {
  const { pengganti } = susunGudang([{ ...setara, produk: [p(1, 'K1', 'a', 'A', null), p(2, 'K2', 'b', 'B', null)] }]);
  assert.equal(pengganti[0].stokPengganti, null);
  assert.equal(pengganti[0].totalKelompok, null);
});
