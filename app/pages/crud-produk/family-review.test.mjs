// Jalankan: node --test app/pages/crud-produk/family-review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { statusFamily, progres, potret, kumpulanKata, sorotBeda, barisSisi, kartuReviewHtml } from './family-review.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const S = { escapeHtmlAttr: esc, rupiah: (n) => 'Rp ' + n, parseLinkV6: (v) => ({ state: v && /^https?:/.test(v) ? 'bersih' : 'kosong' }) };
const fam = (id, anggota) => ({ id, anggota });

test('status family: satu anggota belum/usulan = belum; semua setuju = setuju; campuran = tolak', () => {
  const f = fam('a', [['map:X', 1], ['map:X', 2]]);
  assert.equal(statusFamily(f, new Map()), 'belum');
  assert.equal(statusFamily(f, new Map([['map:X#1', 'setuju'], ['map:X#2', 'usulan']])), 'belum');
  assert.equal(statusFamily(f, new Map([['map:X#1', 'setuju'], ['map:X#2', 'setuju']])), 'setuju');
  assert.equal(statusFamily(f, new Map([['map:X#1', 'setuju'], ['map:X#2', 'tolak']])), 'tolak');
});

test('progres menghitung family yang sudah diputuskan', () => {
  const st = new Map([['k#1', 'setuju'], ['k#2', 'tolak']]);
  assert.deepEqual(progres([fam('a', [['k', 1]]), fam('b', [['k', 2]]), fam('c', [['k', 3]])], st), { total: 3, putus: 2 });
});

test('potret mengelompokkan per model dan status lama, kosong jadi usulan (bahan undo)', () => {
  const st = new Map([['m1#1', 'setuju'], ['m1#2', 'setuju'], ['m2#3', 'tolak']]);
  const p = potret(fam('a', [['m1', 1], ['m1', 2], ['m2', 3], ['m2', 4]]), st);
  assert.deepEqual(p, [
    { kunci: 'm1', status: 'setuju', ids: [1, 2] },
    { kunci: 'm2', status: 'tolak', ids: [3] },
    { kunci: 'm2', status: 'usulan', ids: [4] },
  ]);
});

test('sorotBeda hanya menandai kata yang tidak ada di sisi lawan, dan meng-escape HTML', () => {
  const lawan = kumpulanKata(['FORCEPS, 5X6 TEETH, 14 CM']);
  assert.equal(sorotBeda('FORCEPS 5X6 TEETH 14 CM', lawan, esc), 'FORCEPS 5X6 TEETH 14 CM');
  assert.equal(sorotBeda('FORCEPS 6X7 TEETH 14 CM', lawan, esc), 'FORCEPS <mark class="df">6X7</mark> TEETH 14 CM');
  assert.equal(sorotBeda('<b>X</b>', lawan, esc), '<mark class="df">&#60;b&#62;X&#60;/b&#62;</mark>');
  assert.equal(sorotBeda('APA SAJA', new Set(), esc), 'APA SAJA', 'sisi lawan kosong = tanpa sorotan');
});

test('barisSisi menyejajarkan dua sisi dan mengisi kosong dengan null', () => {
  const p = (kode_asli) => ({ kode_asli, kode_produk: kode_asli });
  assert.deepEqual(barisSisi([p('B'), p('A')], [p('Z')]).map((r) => r.map((x) => x && x.kode_asli)), [['A', 'Z'], ['B', null]]);
  assert.deepEqual(barisSisi([], []), []);
});

test('kartu review: tanpa tombol CTA, kode asli bisa disalin, spesifikasi tampil, perbedaan disorot', () => {
  const p = { kode_produk: 'RBE-KEA-022', kode_asli: 'EA022R', nama_produk: 'FORCEPS "X"', spesifikasi: 'TEETH 5X6', berat_gram: 120, harga_ekat: 150000, tahun_harga: 2026, stok_qty: 3, link_v6: 'https://x.id/p', no_akd: 'AKD123' };
  const html = kartuReviewHtml(S, p, { kata: kumpulanKata(['TEETH 5X5']), berat: new Set([110]) });
  assert.ok(!html.includes('Salin kode') && !html.includes('btn-clip-toggle'), 'tombol Salin kode tidak ada');
  assert.ok(html.includes('data-copy="EA022R"') && html.includes('fc-asli'), 'kode asli bisa disalin dan menonjol');
  assert.ok(html.includes('data-copy="RBE-KEA-022"') && html.includes('data-copy="AKD123"'));
  assert.ok(html.includes('<mark class="df">5X6</mark>'), 'kata yang beda disorot');
  assert.ok(html.includes('<mark class="df">120 g</mark>'), 'berat yang beda disorot');
  assert.ok(html.includes('Stok 3') && html.includes('Rp 150000'), 'stok dan harga jadi baris redup');
  assert.ok(html.includes('&#34;X&#34;') && !html.includes('"X"'), 'nama di-escape');
  assert.ok(!/Disetujui INAPROC|siap dibuatkan/.test(html), 'peringatan INAPROC tidak ikut');
});

test('kartu review: kode asli sama dengan kode produk tidak ditampilkan dua kali; spesifikasi kosong ditandai', () => {
  const html = kartuReviewHtml(S, { kode_produk: 'ABC', kode_asli: 'abc', nama_produk: 'N', harga_ekat: null });
  assert.equal((html.match(/data-copy="ABC"/g) || []).length, 1);
  assert.ok(html.includes('Spesifikasi kosong') && html.includes('Harga belum ada'));
});
