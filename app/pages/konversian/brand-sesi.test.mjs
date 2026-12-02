import assert from 'node:assert/strict';
import { analisisBrand, teksPopupCampur, ringkasStatus, kenaDikotomi, samaIsi, potret, norm, TANPA_BRAND } from './brand-sesi.js';

const it = (k, tipe = 'INSTRUMENT', q = 1, extra = {}) => ({ kode_produk: k, tipe, qty: q, harga_ekat: 100, nama_produk: 'N ' + k, ...extra });
const peta = (o) => (k) => o[k];

// --- seragam: langsung lanjut (brand apa pun)
let a = analisisBrand({ items: [it('RB-1'), it('RB-2', 'SET')], brandOf: peta({ 'RB-1': 'ROBUST', 'RB-2': 'ROBUST' }) });
assert.deepEqual([a.ok, a.campur], [true, false]);
a = analisisBrand({ items: [it('AD-1'), it('AD-2')], brandOf: peta({ 'AD-1': 'ADLER', 'AD-2': ' adler ' }) });
assert.deepEqual([a.ok, a.campur, a.grup[0].brand], [true, false, 'ADLER']);

// --- kasus insiden: 18 instrumen ROBUST + 1 ADLER yang tak terlihat
const klip = [...Array.from({ length: 18 }, (_, i) => it('RB-' + i)), it('AD42-KE221-B004-U07', 'INSTRUMENT', 1, { _via: 'manual' })];
const bm = Object.fromEntries(klip.map((i) => [i.kode_produk, i.kode_produk.startsWith('AD') ? 'ADLER' : 'ROBUST']));
a = analisisBrand({ items: klip, brandOf: peta(bm) });
assert.equal(a.ok, true); assert.equal(a.campur, true);
assert.deepEqual(a.grup.map((g) => [g.brand, g.jumlah]), [['ROBUST', 18], ['ADLER', 1]]);
const teks = teksPopupCampur(a, { label: 'Export' });
assert.match(teks, /AD42-KE221-B004-U07/);          // produk yang bukan brand utama disebut namanya
assert.doesNotMatch(teks, /RB-3 /);                  // grup terbanyak tidak dirinci
assert.match(teks, /Lanjut Export\?/);
assert.match(ringkasStatus(a).teks, /Campur brand: ROBUST 18 · ADLER 1/); assert.equal(ringkasStatus(a).bahaya, true);

// --- UNIT bebas lintas brand: tidak memicu popup, tidak diperiksa brand-nya
a = analisisBrand({ items: [it('RB-1'), it('U-1', 'UNIT'), it('U-2', 'unit')], brandOf: peta({ 'RB-1': 'ROBUST', 'U-1': 'SKYLAR', 'U-2': 'ADLER' }) });
assert.deepEqual([a.ok, a.campur, a.jumlahUnitBebas], [true, false, 2]);
// brand UNIT gagal terbaca tidak memblokir
a = analisisBrand({ items: [it('RB-1'), it('U-1', 'UNIT')], brandOf: peta({ 'RB-1': 'ROBUST' }) });
assert.equal(a.ok, true);
// hanya unit semua: tidak ada yang dihitung
a = analisisBrand({ items: [it('U-1', 'UNIT'), it('U-2', 'UNIT')], brandOf: () => undefined });
assert.deepEqual([a.ok, a.campur, a.grup.length], [true, false, 0]);

// --- tipe kosong = diperlakukan ketat (kena dikotomi)
assert.equal(kenaDikotomi({ kode_produk: 'X' }), true);
assert.equal(kenaDikotomi({ tipe: 'SET' }), true);
assert.equal(kenaDikotomi({ tipe: 'UNIT' }), false);

// --- brand instrumen/set gagal terbaca = BLOK (fail-closed), bukan dianggap seragam
a = analisisBrand({ items: [it('RB-1'), it('RB-2')], brandOf: peta({ 'RB-1': 'ROBUST' }) });
assert.deepEqual([a.ok, a.alasan, a.tidakDiketahui], [false, 'brand_tidak_diketahui', ['RB-2']]);

// --- tanpa brand / kode tak dikenal = grup sendiri -> popup (bukan blok)
a = analisisBrand({ items: [it('RB-1'), it('LAMA-1')], brandOf: peta({ 'RB-1': 'ROBUST', 'LAMA-1': '' }) });
assert.deepEqual([a.ok, a.campur], [true, true]);
assert.ok(a.grup.some((g) => g.brand === TANPA_BRAND));
// semua tanpa brand = seragam
a = analisisBrand({ items: [it('L-1'), it('L-2')], brandOf: peta({ 'L-1': '', 'L-2': '' }) });
assert.deepEqual([a.ok, a.campur], [true, false]);

// --- seri: dua grup sama besar -> keduanya dirinci, dan tidak ada "brand utama" yang ditebak
a = analisisBrand({ items: [it('RB-1'), it('AD-1')], brandOf: peta({ 'RB-1': 'ROBUST', 'AD-1': 'ADLER' }) });
const t2 = teksPopupCampur(a);
assert.match(t2, /RB-1/); assert.match(t2, /AD-1/);

// --- tanda tangan: stabil untuk komposisi sama, berubah jika isi/brand berubah
const k1 = analisisBrand({ items: klip, brandOf: peta(bm) }).tandaTangan;
assert.equal(analisisBrand({ items: [...klip].reverse(), brandOf: peta(bm) }).tandaTangan, k1);
assert.notEqual(analisisBrand({ items: klip.slice(1), brandOf: peta(bm) }).tandaTangan, k1);
assert.equal(analisisBrand({ items: [it('RB-1')], brandOf: peta({ 'RB-1': 'ROBUST' }) }).tandaTangan, '');

// --- status panel kosong bila tidak ada yang dihitung
assert.deepEqual(ringkasStatus(analisisBrand({ items: [], brandOf: () => 'X' })), { teks: '', bahaya: false });

// --- samaIsi / potret
assert.equal(samaIsi([it('A'), it('B', 'SET', 2)], [it('B', 'SET', 2), it('A')]), true);
assert.equal(samaIsi([it('A')], [it('A'), it('B')]), false);
assert.equal(samaIsi([it('A', 'SET', 1)], [it('A', 'SET', 2)]), false);
const asli = [it('A')]; const p = potret(asli);
asli[0].qty = 99; asli.push(it('Z'));
assert.equal(p.length, 1); assert.equal(p[0].qty, 1);
assert.throws(() => { 'use strict'; p[0].qty = 5; }, TypeError);
assert.equal(norm(undefined), '');
console.log('brand-sesi: OK');
