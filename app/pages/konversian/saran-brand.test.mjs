import assert from 'node:assert/strict';
import { brandTarget, pisahBrand, gabungUnik, ringkasBrandLain, labelBrandTombol, brandTagHtml, BRAND_DEFAULT } from './saran-brand.js';

// ── brandTarget: default ROBUST, pill = pilihan sadar ──
assert.equal(BRAND_DEFAULT, 'ROBUST');
assert.equal(brandTarget(null), 'ROBUST');
assert.equal(brandTarget(undefined), 'ROBUST');
assert.equal(brandTarget(''), 'ROBUST');
assert.equal(brandTarget('  adler '), 'ADLER');
console.log('brandTarget: OK');

// ── pisahBrand ──
const peta = { 'RB-TF': 'ROBUST', 'AD-TF': 'ADLER', 'SK-TF': 'SKYLAR', 'UNIT-1': '', 'RB-x': ' robust ' };
const brandOf = (k) => peta[k]; // 'GAIB' -> undefined = belum terbaca
const rows = [
  { kode_produk: 'RB-TF', nama_produk: 'TISSUE FORCEPS 14.5 CM' },
  { kode_produk: 'AD-TF', nama_produk: 'TISSUE FORCEPS 14.5 CM' }, // nama IDENTIK dengan ROBUST
  { kode_produk: 'SK-TF' },
  { kode_produk: 'UNIT-1' },
  { kode_produk: 'GAIB' },
  { kode_produk: 'RB-x' }
];
const salin = JSON.stringify(rows);

// default (tanpa pill) = ROBUST: ADLER dan brand lain TIDAK jadi saran utama
let p = pisahBrand(rows, { target: null, brandOf });
assert.deepEqual(p.utama.map((r) => r.kode_produk), ['RB-TF', 'UNIT-1', 'RB-x']);
assert.deepEqual(p.lain.map((r) => r.kode_produk), ['AD-TF', 'SK-TF', 'GAIB']);
// brand terbaca dinormalkan; yang belum terbaca ditandai null (bukan '' = tanpa brand)
assert.equal(p.utama.find((r) => r.kode_produk === 'RB-x').brand, 'ROBUST');
assert.equal(p.utama.find((r) => r.kode_produk === 'UNIT-1').brand, '');
assert.equal(p.lain.find((r) => r.kode_produk === 'GAIB').brand, null);
assert.equal(p.lain.find((r) => r.kode_produk === 'AD-TF').brand, 'ADLER');
// input tidak diubah
assert.equal(JSON.stringify(rows), salin);

// pill ADLER dipilih sadar: ADLER jadi utama, ROBUST pindah ke brand lain
p = pisahBrand(rows, { target: 'ADLER', brandOf });
assert.deepEqual(p.utama.map((r) => r.kode_produk), ['AD-TF', 'UNIT-1']);
assert.deepEqual(p.lain.map((r) => r.kode_produk), ['RB-TF', 'SK-TF', 'GAIB', 'RB-x']);

// brandOf hilang / rows kosong: tidak melempar, semuanya fail-closed
assert.deepEqual(pisahBrand(rows, {}).utama, []);
assert.equal(pisahBrand(rows, {}).lain.length, rows.length);
assert.deepEqual(pisahBrand(null, { brandOf }), { utama: [], lain: [] });
console.log('pisahBrand: OK');

// ── gabungUnik ──
assert.deepEqual(gabungUnik([{ kode_produk: 'A' }, { kode_produk: 'B' }], [{ kode_produk: 'B' }, { kode_produk: 'C' }], null).map((r) => r.kode_produk), ['A', 'B', 'C']);
console.log('gabungUnik: OK');

// ── ringkasBrandLain / labelBrandTombol ──
assert.equal(ringkasBrandLain([{ brand: 'ADLER' }, { brand: 'ADLER' }, { brand: 'SKYLAR' }, { brand: null }]), 'ADLER 2 · SKYLAR 1 · brand belum terbaca 1');
assert.equal(ringkasBrandLain([]), '');
assert.equal(labelBrandTombol('ADLER'), 'ADLER');
assert.equal(labelBrandTombol(null), 'brand ?');
console.log('ringkasBrandLain: OK');

// ── brandTagHtml ──
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// ROBUST pada target ROBUST: tenang (tanpa is-lain)
let h = brandTagHtml('ROBUST', esc, { target: null });
assert.match(h, /data-brand="robust"/); assert.doesNotMatch(h, /is-lain/); assert.match(h, />ROBUST</);
// ADLER pada target ROBUST: tebal + bertema merah
h = brandTagHtml('ADLER', esc, { target: 'ROBUST' });
assert.match(h, /is-lain/); assert.match(h, /data-brand="adler"/); assert.match(h, />ADLER</);
// pill ADLER: sekarang ADLER yang tenang
assert.doesNotMatch(brandTagHtml('ADLER', esc, { target: 'ADLER' }), /is-lain/);
// tanpa brand: tidak ada penanda
assert.equal(brandTagHtml('', esc), '');
assert.equal(brandTagHtml('  ', esc), '');
// belum terbaca: "brand ?" (tidak diam-diam dianggap aman)
assert.match(brandTagHtml(undefined, esc), /is-unknown/);
assert.match(brandTagHtml(null, esc), /brand \?/);
// brand tanpa tema (SKYLAR): tetap ditandai (tebal) tapi tanpa data-brand
h = brandTagHtml('skylar', esc, { target: null });
assert.match(h, /is-lain/); assert.doesNotMatch(h, /data-brand/); assert.match(h, />SKYLAR</);
// brand dari data TIDAK boleh lolos tanpa escape
h = brandTagHtml('<img src=x onerror=alert(1)>', esc);
assert.doesNotMatch(h, /<img/); assert.match(h, /&lt;IMG/);
console.log('brandTagHtml: OK');

console.log('saran-brand: OK');
