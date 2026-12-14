import assert from 'node:assert/strict';
import { buatTeksDaftar, buatUrlWhatsApp, urlTerlaluPanjang, rupiahTeks, hargaSatuan, NAMA_RS_KOSONG, MAKS_PANJANG_URL_WA } from './daftar-teks.js';

const items = [
  { nama_produk: 'VAGINAL SPECULUM, SIMS, 70X30/80X35 MM', kode_produk: 'RB32-KE160-B002-U01', qty: 2, harga_ekat: 1632000, harga_swasta: 1900000 },
  { nama_produk: 'BASIC  BANDAGE', kode_produk: 'AD11-XX', qty: 1, harga_ekat: 500000, harga_swasta: null },
];

assert.equal(rupiahTeks(3264000), 'Rp 3.264.000');
assert.equal(rupiahTeks(0), 'Rp 0');
assert.equal(rupiahTeks(999), 'Rp 999');
assert.equal(rupiahTeks(1234567.6), 'Rp 1.234.568');
assert.equal(rupiahTeks(null), 'Rp 0'); // Number(null) = 0
assert.equal(rupiahTeks('abc'), '—');

// mode e-Katalog: nama RS, baris "nama, kode, qty x harga", lalu total
let r = buatTeksDaftar({ namaRs: '  RSUP WAHIDIN  ', items, modeSwasta: false });
assert.equal(r.teks, [
  'RSUP WAHIDIN',
  '',
  'VAGINAL SPECULUM, SIMS, 70X30/80X35 MM, RB32-KE160-B002-U01, 2 x Rp 1.632.000',
  'BASIC BANDAGE, AD11-XX, 1 x Rp 500.000',
  '',
  'Total: Rp 3.764.000',
].join('\n'));
assert.equal(r.jumlah, 2); assert.equal(r.total, 3764000); assert.equal(r.tanpaHarga, 0);

// mode Swasta memakai harga_swasta; produk tanpa harga ditandai dan tidak ikut total
r = buatTeksDaftar({ namaRs: 'RS A', items, modeSwasta: true });
assert.match(r.teks, /RB32-KE160-B002-U01, 2 x Rp 1\.900\.000/);
assert.match(r.teks, /AD11-XX, 1 x harga belum ada/);
assert.match(r.teks, /Total: Rp 3\.800\.000 \(belum termasuk 1 produk tanpa harga\)$/);
assert.equal(r.tanpaHarga, 1);

// nama RS kosong -> penanda yang sama dengan share link sesi; qty tak valid -> 1; daftar kosong aman
r = buatTeksDaftar({ namaRs: '', items: [{ nama_produk: 'X', kode_produk: 'K', qty: 0, harga_ekat: 100 }] });
assert.ok(r.teks.startsWith(NAMA_RS_KOSONG + '\n'));
assert.match(r.teks, /X, K, 1 x Rp 100/);
assert.equal(buatTeksDaftar().jumlah, 0);
assert.equal(buatTeksDaftar({ items: [] }).teks, `${NAMA_RS_KOSONG}\n\n\nTotal: Rp 0`);

// harga 0 / kosong dianggap belum ada
assert.equal(hargaSatuan({ harga_ekat: 0 }, false), null);
assert.equal(hargaSatuan({ harga_ekat: '' }, false), null);
assert.equal(hargaSatuan({ harga_swasta: 250 }, true), 250);

// URL wa.me: teks di-encode; terlalu panjang terdeteksi
const u = buatUrlWhatsApp('RS A\nx, y');
assert.equal(u, 'https://wa.me/?text=RS%20A%0Ax%2C%20y');
assert.equal(urlTerlaluPanjang(u), false);
assert.equal(urlTerlaluPanjang('x'.repeat(MAKS_PANJANG_URL_WA + 1)), true);
console.log('daftar-teks: OK');
