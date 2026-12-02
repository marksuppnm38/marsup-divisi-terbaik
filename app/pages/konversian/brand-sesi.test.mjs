import assert from 'node:assert/strict';
import { brandSesiSah, cekMasuk, cekKeluar, samaIsi, potret, ALASAN, norm } from './brand-sesi.js';

const it = (k, q = 1) => ({ kode_produk: k, qty: q, harga_ekat: 100 });
const peta = (o) => (k) => o[k];

// --- brand sesi tidak pernah ditebak
assert.equal(brandSesiSah(null), null);
assert.equal(brandSesiSah(''), null);
assert.equal(brandSesiSah('undefined'), null);
assert.equal(brandSesiSah(' adler '), 'ADLER');
assert.equal(brandSesiSah('picma'), 'PICMA');
assert.equal(brandSesiSah('ACME'), null); // di luar daftar = tidak sah
assert.equal(cekMasuk({ brandSesi: 'ROBUST', brandProduk: 'SKYLAR' }).alasan, ALASAN.BRAND_LAIN);

// --- gerbang masuk
assert.deepEqual(cekMasuk({ brandSesi: null, brandProduk: 'ROBUST' }), { ok: false, alasan: ALASAN.SESI_TANPA_BRAND });
assert.equal(cekMasuk({ brandSesi: 'ROBUST', brandProduk: undefined }).alasan, ALASAN.TIDAK_DIKETAHUI); // fail-closed
assert.equal(cekMasuk({ brandSesi: 'ROBUST', brandProduk: '' }).alasan, ALASAN.TANPA_BRAND);
assert.equal(cekMasuk({ brandSesi: 'ROBUST', brandProduk: 'ADLER' }).alasan, ALASAN.BRAND_LAIN);
assert.equal(cekMasuk({ brandSesi: 'ROBUST', brandProduk: ' robust ' }).ok, true);
// izin campur hanya melonggarkan brand_lain
assert.equal(cekMasuk({ brandSesi: 'ROBUST', izinCampur: true, brandProduk: 'ADLER' }).ok, true);
assert.equal(cekMasuk({ brandSesi: 'ROBUST', izinCampur: true, brandProduk: undefined }).ok, false);
assert.equal(cekMasuk({ brandSesi: 'ROBUST', izinCampur: true, brandProduk: '' }).ok, false);
assert.equal(cekMasuk({ brandSesi: null, izinCampur: true, brandProduk: 'ROBUST' }).ok, false);

// --- gerbang keluar: kasus insiden (18 ROBUST + 1 ADLER yang tak terlihat)
const klip = [...Array.from({ length: 18 }, (_, i) => it('RB-' + i)), it('AD42-KE221-B004-U07')];
const brandMap = Object.fromEntries(klip.map((i) => [i.kode_produk, i.kode_produk.startsWith('AD') ? 'ADLER' : 'ROBUST']));
let h = cekKeluar({ brandSesi: 'ROBUST', items: klip, brandOf: peta(brandMap) });
assert.equal(h.ok, false);
assert.deepEqual(h.masalah.map((m) => m.kode), ['AD42-KE221-B004-U07']);
assert.equal(h.campur, true);

// TIDAK menebak brand dari mayoritas: sesi ADLER dengan 18 ROBUST -> 18 masalah, bukan 1
h = cekKeluar({ brandSesi: 'ADLER', items: klip, brandOf: peta(brandMap) });
assert.equal(h.masalah.length, 18);

// tanpa brand sesi -> blok walau semua item seragam
h = cekKeluar({ brandSesi: null, items: [it('RB-1')], brandOf: peta({ 'RB-1': 'ROBUST' }) });
assert.deepEqual([h.ok, h.alasan], [false, ALASAN.SESI_TANPA_BRAND]);

// fetch brand gagal (undefined) = blok, BUKAN lolos
h = cekKeluar({ brandSesi: 'ROBUST', items: [it('RB-1'), it('RB-2')], brandOf: peta({ 'RB-1': 'ROBUST' }) });
assert.deepEqual([h.ok, h.alasan, h.masalah.length], [false, ALASAN.TIDAK_DIKETAHUI, 1]);

// produk tanpa brand = blok
h = cekKeluar({ brandSesi: 'ROBUST', items: [it('X')], brandOf: peta({ X: '' }) });
assert.deepEqual([h.ok, h.alasan], [false, ALASAN.TANPA_BRAND]);

// izin campur: brand_lain lolos tapi WAJIB konfirmasi; unknown/tanpa brand tetap blok
h = cekKeluar({ brandSesi: 'ROBUST', izinCampur: true, items: klip, brandOf: peta(brandMap) });
assert.deepEqual([h.ok, h.perluKonfirmasi, h.campur], [true, true, true]);
h = cekKeluar({ brandSesi: 'ROBUST', izinCampur: true, items: [it('A'), it('B')], brandOf: peta({ A: 'ADLER' }) });
assert.equal(h.ok, false);
// izin campur tapi isi sebenarnya satu brand: tidak perlu konfirmasi campur
h = cekKeluar({ brandSesi: 'ROBUST', izinCampur: true, items: [it('A')], brandOf: peta({ A: 'ROBUST' }) });
assert.deepEqual([h.ok, h.perluKonfirmasi], [true, false]);

// clipboard kosong aman
assert.equal(cekKeluar({ brandSesi: null, items: [], brandOf: () => undefined }).ok, true);

// --- samaIsi / potret
assert.equal(samaIsi([it('A'), it('B', 2)], [it('B', 2), it('A')]), true);
assert.equal(samaIsi([it('A')], [it('A'), it('B')]), false);
assert.equal(samaIsi([it('A', 1)], [it('A', 2)]), false);
const asli = [it('A')];
const p = potret(asli);
asli[0].qty = 99; asli.push(it('Z'));
assert.equal(p.length, 1); assert.equal(p[0].qty, 1);
assert.throws(() => { 'use strict'; p[0].qty = 5; }, TypeError);
assert.equal(norm(undefined), '');
console.log('brand-sesi: OK');
