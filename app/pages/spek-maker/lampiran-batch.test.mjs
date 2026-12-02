// Test lampiran-batch.js — jalankan: node --test app/pages/spek-maker/lampiran-batch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKode, chunk, pool, fetchAllPages, ImageCache, perluFlush, uniqueName, buildLaporan, namaFileLampiran } from './lampiran-batch.js';

test('parseKode: tanpa batas jumlah, buang duplikat (case-insensitive) dan header KODE', () => {
  const raw = ['KODE', ...Array.from({ length: 300 }, (_, i) => 'RB-SET-' + i), 'rb-set-5', ''].join('\n');
  const out = parseKode(raw);
  assert.equal(out.length, 300);
  assert.equal(out[0], 'RB-SET-0');
  assert.deepEqual(parseKode('A, b;c\td\n\nA'), ['A', 'b', 'c', 'd']);
  assert.deepEqual(parseKode(null), []);
});

test('chunk: potong rata, sisa di akhir, ukuran aneh tidak bikin loop tak hingga', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
  assert.deepEqual(chunk([1, 2], 0), [[1], [2]]);
});

test('pool: paralelisme dibatasi, semua elemen diproses, bisa dihentikan', async () => {
  let aktif = 0, puncak = 0;
  const seen = [];
  await pool(Array.from({ length: 20 }, (_, i) => i), 4, async (x) => {
    aktif++; puncak = Math.max(puncak, aktif);
    await new Promise((r) => setTimeout(r, 2));
    seen.push(x); aktif--;
  });
  assert.equal(seen.length, 20);
  assert.ok(puncak <= 4);
  let n = 0;
  await pool(Array.from({ length: 50 }, (_, i) => i), 2, async () => { n++; }, () => n >= 5);
  assert.ok(n >= 5 && n < 50);
});

test('fetchAllPages: server memotong di 500 walau limit 1000 -> tetap dapat SEMUA baris', async () => {
  const DB = Array.from({ length: 3200 }, (_, i) => ({ id: i + 1 }));
  const SERVER_MAX = 500;
  const calls = [];
  const rows = await fetchAllPages(async (offset, limit) => {
    calls.push(offset);
    return DB.slice(offset, offset + Math.min(limit, SERVER_MAX));
  }, 1000);
  assert.equal(rows.length, 3200);
  assert.equal(rows[3199].id, 3200);
  assert.deepEqual(calls.slice(0, 3), [0, 500, 1000]);
});

test('fetchAllPages: hasil kosong -> []; loop tak berujung -> error pengaman', async () => {
  assert.deepEqual(await fetchAllPages(async () => []), []);
  await assert.rejects(() => fetchAllPages(async () => [{ id: 1 }], 10, 5), /terlalu banyak/);
});

test('ImageCache: LRU, batas byte ditaati, entri terbaru tidak pernah dibuang sendiri', () => {
  const img = (n) => ({ dataUrl: 'x'.repeat(n), width: 1, height: 1 });
  const c = new ImageCache(100);
  c.set('a', img(40)); c.set('b', img(40));
  c.get('a');                       // a jadi paling baru
  c.set('c', img(40));              // total 120 > 100 -> b (paling lama) dibuang
  assert.ok(c.has('a') && c.has('c') && !c.has('b'));
  assert.ok(c.bytes <= 100);
  c.set('besar', img(500));         // lebih besar dari batas: tetap disimpan sendirian
  assert.equal(c.size, 1);
  c.clear();
  assert.equal(c.size, 0);
  assert.equal(c.bytes, 0);
});

test('perluFlush: ZIP kosong tidak pernah di-flush; lewat batas -> flush', () => {
  assert.equal(perluFlush(0, 999, 100), false);
  assert.equal(perluFlush(60, 30, 100), false);
  assert.equal(perluFlush(60, 50, 100), true);
});

test('uniqueName: nama kembar diberi akhiran _2, _3', () => {
  const used = new Set();
  const v = (n) => `SET_${n}.pdf`;
  assert.equal(uniqueName(used, 'SET.pdf', (n) => `SET_${n}.pdf`), 'SET.pdf');
  assert.equal(uniqueName(used, 'SET.pdf', v), 'SET_2.pdf');
  assert.equal(uniqueName(used, 'SET.pdf', v), 'SET_3.pdf');
});

test('buildLaporan: ringkasan + hanya set yang perlu perhatian dirinci', () => {
  const txt = buildLaporan([
    { kode: 'A', status: 'ok', catatan: '' },
    { kode: 'B', status: 'peringatan', catatan: '2 gambar belum ada' },
    { kode: 'C', status: 'dilewati', catatan: 'kode tidak ada di database' },
    { kode: 'D', status: 'gagal', catatan: 'boom' },
  ], { stamp: '20261202' });
  assert.match(txt, /Total kode\s+: 4/);
  assert.match(txt, /- B : 2 gambar belum ada/);
  assert.match(txt, /- C : kode tidak ada di database/);
  assert.match(txt, /- D : boom/);
  assert.ok(!/- A/.test(txt));
  const batal = buildLaporan([{ kode: 'X', status: 'belum', catatan: '' }], { dibatalkan: true });
  assert.match(batal, /Belum dibuat\s+: 1 \(proses dibatalkan\)/);
});

test('namaFileLampiran: "ROBUST <judul set>.pdf" / "ADLER <judul set>.pdf"', () => {
  assert.equal(namaFileLampiran('robust', 'MAYOR S.', 'RB-SET-1'), 'ROBUST MAYOR S.pdf');
  assert.equal(namaFileLampiran('robust', 'MINOR S.', 'RB-SET-2'), 'ROBUST MINOR S.pdf');
  assert.equal(namaFileLampiran('adler', 'MINOR S.', 'AD-1'), 'ADLER MINOR S.pdf');
  assert.equal(namaFileLampiran('robust', 'ROBUST MAYOR S.', 'x'), 'ROBUST MAYOR S.pdf');   // awalan tidak dobel
  assert.equal(namaFileLampiran('robust', 'A/B: C*D?', 'x'), 'ROBUST A B C D.pdf');
  assert.equal(namaFileLampiran('robust', '', 'RB-SET-9'), 'ROBUST RB-SET-9.pdf');
  assert.equal(namaFileLampiran('robust', 'MINOR S.', 'x', 2), 'ROBUST MINOR S (2).pdf');
});
