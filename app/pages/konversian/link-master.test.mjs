import test from 'node:test';
import assert from 'node:assert/strict';
import { normLink, bandingkanLinkMaster } from './link-master.js';

const it = (kode, link) => ({ kode_produk: kode, link_v6: link });
const master = (o) => new Map(Object.entries(o));

test('link baru diisi di master setelah item masuk Clipboard terdeteksi', () => {
  const a = it('RB1', null);
  const r = bandingkanLinkMaster([a], master({ RB1: 'https://katalog.inaproc.id/x' }));
  assert.equal(r.length, 1);
  assert.deepEqual({ k: r[0].kode, d: r[0].dari, ke: r[0].ke }, { k: 'RB1', d: null, ke: 'https://katalog.inaproc.id/x' });
  assert.equal(r[0].item, a); // referensi item asli, supaya pemanggil bisa menerapkan
});
test('link diganti di master terdeteksi; link sama tidak', () => {
  const r = bandingkanLinkMaster([it('A', 'https://a/1'), it('B', 'https://b/1')], master({ A: 'https://a/2', B: 'https://b/1' }));
  assert.deepEqual(r.map(x => x.kode), ['A']);
});
test('link dikosongkan di master ikut terbaca (ke = null)', () => {
  const r = bandingkanLinkMaster([it('A', 'https://a/1')], master({ A: null }));
  assert.equal(r.length, 1);
  assert.equal(r[0].ke, null);
});
test('perbedaan spasi / NBSP / zero-width saja BUKAN perubahan', () => {
  assert.equal(bandingkanLinkMaster([it('A', 'https://a/1')], master({ A: ' https://a/1\u00a0' })).length, 0);
  assert.equal(bandingkanLinkMaster([it('A', '')], master({ A: null })).length, 0);
  assert.equal(bandingkanLinkMaster([it('A', undefined)], master({ A: '   ' })).length, 0);
});
test('kode yang tidak ada di master dilewati: link lama tidak dihapus', () => {
  assert.equal(bandingkanLinkMaster([it('HILANG', 'https://x/1')], master({})).length, 0);
});
test('item tanpa kode / input kosong aman', () => {
  assert.deepEqual(bandingkanLinkMaster(null, master({})), []);
  assert.deepEqual(bandingkanLinkMaster([null, {}, { link_v6: 'x' }], master({ undefined: 'y' })), []);
});
test('catatan tim di belakang URL tetap terbaca sebagai perubahan (klasifikasi firm dilakukan pemanggil)', () => {
  const r = bandingkanLinkMaster([it('A', 'https://a/1')], master({ A: 'https://a/1 UPDATE HARGA' }));
  assert.equal(r.length, 1);
  assert.equal(normLink(r[0].ke), 'https://a/1 UPDATE HARGA');
});

import { normNama, bandingkanNamaMaster } from './link-master.js';
const nm = (kode, nama) => ({ kode_produk: kode, nama_produk: nama });

test('nama diperbaiki di master terdeteksi; nama sama tidak', () => {
  const r = bandingkanNamaMaster([nm('A', 'DRILL 02'), nm('B', 'DRILL 01')], master({ A: 'ROBUST MICRO HIGH SPEED DRILL 02', B: 'DRILL 01' }));
  assert.deepEqual(r.map(x => [x.kode, x.dari, x.ke]), [['A', 'DRILL 02', 'ROBUST MICRO HIGH SPEED DRILL 02']]);
});
test('nama: spasi ganda / NBSP saja BUKAN perubahan, huruf besar-kecil tetap perubahan', () => {
  assert.equal(bandingkanNamaMaster([nm('A', 'DRILL  02')], master({ A: ' DRILL\u00a002 ' })).length, 0);
  assert.equal(bandingkanNamaMaster([nm('A', 'Drill 02')], master({ A: 'DRILL 02' })).length, 1);
  assert.equal(normNama(null), '');
});
test('nama: kode tidak ada di master / nama master kosong dilewati (nama lama tidak dikosongkan)', () => {
  assert.equal(bandingkanNamaMaster([nm('HILANG', 'X')], master({})).length, 0);
  assert.equal(bandingkanNamaMaster([nm('A', 'X')], master({ A: null })).length, 0);
  assert.equal(bandingkanNamaMaster([nm('A', 'X')], master({ A: '   ' })).length, 0);
});
test('nama: item tanpa nama di Clipboard terisi dari master; input kosong aman', () => {
  assert.equal(bandingkanNamaMaster([nm('A', null)], master({ A: 'BARU' })).length, 1);
  assert.deepEqual(bandingkanNamaMaster(null, master({})), []);
});

import { bandingkanFieldMaster } from './link-master.js';
const full = (o) => ({ kode_produk: 'A', nama_produk: 'N', link_v6: null, no_akd: 'AKD1', kode_kfa: null, harga_ekat: 1000, tahun_harga: 2026, harga_swasta: 2000, tahun_harga_swasta: 2026, ...o });
const row = (o) => new Map([['A', o]]);

test('field: harga & tahun baru dari master terdeteksi, field lain tidak', () => {
  const r = bandingkanFieldMaster([full({})], row({ harga_ekat: 1200, tahun_harga: 2027, harga_swasta: 2000 }));
  assert.deepEqual(r[0].perubahan.map(p => [p.f, p.dari, p.ke]), [['harga_ekat', 1000, 1200], ['tahun_harga', 2026, '2027']]);
});
test('field: sumber murah (hanya nama & link) TIDAK menyentuh harga', () => {
  assert.equal(bandingkanFieldMaster([full({})], row({ nama_produk: 'N', link_v6: null })).length, 0);
  const r = bandingkanFieldMaster([full({})], row({ nama_produk: 'N2' }));
  assert.deepEqual(r[0].perubahan.map(p => p.f), ['nama_produk']);
});
test('field: harga 0 / null / "" dianggap sama (tidak ada harga); harga hilang di master ikut terbaca', () => {
  assert.equal(bandingkanFieldMaster([full({ harga_ekat: null })], row({ harga_ekat: 0 })).length, 0);
  const r = bandingkanFieldMaster([full({})], row({ harga_ekat: null }));
  assert.equal(r[0].perubahan[0].ke, null);
});
test('field: nama master kosong tidak mengosongkan nama; no_akd boleh dikosongkan', () => {
  assert.equal(bandingkanFieldMaster([full({})], row({ nama_produk: '  ' })).length, 0);
  assert.equal(bandingkanFieldMaster([full({})], row({ no_akd: null }))[0].perubahan[0].ke, null);
});
test('field: kode tidak ada di master / baris null dilewati; stok & qty tidak pernah dibandingkan', () => {
  assert.equal(bandingkanFieldMaster([full({ kode_produk: 'X' })], row({ nama_produk: 'Z' })).length, 0);
  assert.equal(bandingkanFieldMaster([full({})], new Map([['A', null]])).length, 0);
  assert.equal(bandingkanFieldMaster([full({ qty: 1 })], row({ qty: 9, stok_qty: 5, stok_status: 'READY' })).length, 0);
});
