// node --test app/pages/analytics/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

test('fmtInt / fmtRp / fmtSelisihRp / fmtPersen: null aman, format id-ID', () => {
  assert.equal(L.fmtInt(1234), (1234).toLocaleString('id-ID'));
  assert.equal(L.fmtInt(null), '—');
  assert.equal(L.fmtRp(105535000), 'Rp ' + (105535000).toLocaleString('id-ID'));
  assert.equal(L.fmtRp(undefined), '—');
  assert.equal(L.fmtSelisihRp(0), 'Rp 0');
  assert.ok(L.fmtSelisihRp(1500).startsWith('+Rp '));
  assert.ok(L.fmtSelisihRp(-1500).startsWith('−Rp '));
  assert.equal(L.fmtSelisihRp(null), '—');
  assert.equal(L.fmtPersen(19, 633), '3,0%');
  assert.equal(L.fmtPersen(1, 0), '—');
});

test('fmtTanggal / fmtBulan tidak bergeser zona waktu', () => {
  assert.equal(L.fmtTanggal('2026-07-07'), '7 Jul 2026');
  assert.equal(L.fmtTanggal('2026-11-30T10:00:00Z'), '30 Nov 2026');
  assert.equal(L.fmtTanggal(null), '—');
  assert.equal(L.fmtBulan('2026-11-01'), 'Nov 26');
});

test('normalizeFilter: nilai asing jatuh ke bawaan, konteks dibesarkan', () => {
  assert.deepEqual(L.normalizeFilter(null), { periode: '90', konteks: 'INSTRUMENT' });
  assert.deepEqual(L.normalizeFilter({ periode: '30', konteks: 'set' }), { periode: '30', konteks: 'SET' });
  assert.deepEqual(L.normalizeFilter({ periode: '7', konteks: 'x; drop' }), { periode: '90', konteks: 'INSTRUMENT' });
  assert.deepEqual(L.parseFilter('{rusak'), { periode: '90', konteks: 'INSTRUMENT' });
  assert.deepEqual(L.parseFilter(L.serializeFilter({ periode: 'semua', konteks: 'UNIT' })), { periode: 'semua', konteks: 'UNIT' });
});

test('filterToParams: periode jadi p_dari; semua = tanpa batas; konteks kosong = null', () => {
  const hari = new Date(2026, 10, 30);
  assert.deepEqual(L.filterToParams({ periode: '30', konteks: '' }, hari), { p_dari: '2026-10-31', p_sampai: null, p_konteks: 'INSTRUMENT' });
  assert.deepEqual(L.filterToParams({ periode: 'semua', konteks: 'SET' }, hari), { p_dari: null, p_sampai: null, p_konteks: 'SET' });
  assert.equal(L.filterToParams({ periode: '90' }, hari).p_dari, '2026-09-01');
});

test('sortRows: angka sebagai angka, null di akhir, stabil', () => {
  const rows = [{ k: 'a', n: 10 }, { k: 'b', n: 9 }, { k: 'c', n: null }, { k: 'd', n: 10 }];
  assert.deepEqual(L.sortRows(rows, 'n', 'desc').map((r) => r.k), ['a', 'd', 'b', 'c']);
  assert.deepEqual(L.sortRows(rows, 'n', 'asc').map((r) => r.k), ['b', 'a', 'd', 'c']);
  assert.deepEqual(L.sortRows(rows, 'k', 'asc').map((r) => r.k), ['a', 'b', 'c', 'd']);
});

test('toTSV: tab/newline dalam sel dibuang, kolom get dipakai', () => {
  const cols = [{ key: 'nama', label: 'Nama' }, { key: 'n', label: 'Jumlah', fmt: 'int' }, { label: 'Dua', get: (r) => r.n * 2 }];
  const tsv = L.toTSV(cols, [{ nama: 'a\tb\nc', n: 3 }, { nama: null, n: 1 }]);
  assert.equal(tsv, 'Nama\tJumlah\tDua\na b c\t3\t6\n\t1\t2');
});

test('toExcelRows: angka tetap angka, kosong null; toExcelColumns memberi fmt', () => {
  const cols = [{ key: 't', label: 'T' }, { key: 'q', label: 'Q', fmt: 'int' }, { key: 'h', label: 'H', fmt: 'rp' }];
  assert.deepEqual(L.toExcelRows(cols, [{ t: 'x', q: '5', h: null }, { t: '', q: 'abc', h: 2000 }]), [['x', 5, null], [null, null, 2000]]);
  assert.deepEqual(L.toExcelColumns(cols).map((c) => c.fmt), ['text', 'int', 'rp']);
});

test('daftarBulan + trenBars: bulan kosong = 0, tinggi relatif, bulan terurut', () => {
  const rows = [{ tren: [{ bulan: '2026-08-01', n_rs: 4 }, { bulan: '2026-07-01', n_rs: 2 }] }, { tren: [{ bulan: '2026-09-01', n_rs: 1 }] }];
  const b = L.daftarBulan(rows);
  assert.deepEqual(b, ['2026-07-01', '2026-08-01', '2026-09-01']);
  const bars = L.trenBars(rows[0].tren, b, 'n_rs');
  assert.deepEqual(bars.map((x) => x.nilai), [2, 4, 0]);
  assert.equal(bars[1].tinggi, 100);
  assert.equal(bars[2].tinggi, 0);
  assert.equal(L.lebarBar(5, 10), 50);
  assert.equal(L.lebarBar(0, 10), 0);
});

test('kuadran: empat kuadran dari ambang median nilai > 0', () => {
  const rows = [
    { keluarga: 'a', qty_diminta: 20, qty_dipesan: 500 },   // laku
    { keluarga: 'b', qty_diminta: 30, qty_dipesan: 0 },     // tak_dipesan
    { keluarga: 'c', qty_diminta: 1, qty_dipesan: 400 },    // jarang_diminta
    { keluarga: 'd', qty_diminta: 2, qty_dipesan: 0 },      // tak_dipesan (diminta, tak pernah dipesan)
    { keluarga: 'e', qty_diminta: 0, qty_dipesan: 0 },      // sepi
  ];
  const h = L.hitungKuadran(rows);
  const k = Object.fromEntries(h.rows.map((r) => [r.keluarga, r.kuadran]));
  assert.deepEqual(k, { a: 'laku', b: 'tak_dipesan', c: 'jarang_diminta', d: 'tak_dipesan', e: 'sepi' });
  assert.equal(h.hitung.laku + h.hitung.tak_dipesan + h.hitung.jarang_diminta + h.hitung.sepi, rows.length);
  assert.deepEqual(L.ambangKuadran([]), { diminta: 0, dipesan: 0 });
});

test('pecahKode: koma / titik koma / baris baru, tanpa duplikat, maks 20', () => {
  assert.deepEqual(L.pecahKode(' RB-1, RB-2;RB-1\nRB-3 '), ['RB-1', 'RB-2', 'RB-3']);
  assert.deepEqual(L.pecahKode(''), []);
  assert.equal(L.pecahKode(Array.from({ length: 30 }, (_, i) => 'K' + i).join(',')).length, 20);
});

test('parseHargaBaru: format id-ID, desimal koma, sampah -> null', () => {
  assert.equal(L.parseHargaBaru('105.535.000'), 105535000);
  assert.equal(L.parseHargaBaru('Rp 105535000'), 105535000);
  assert.equal(L.parseHargaBaru('1,5'), 1.5);
  assert.equal(L.parseHargaBaru('1.250.000,50'), 1250000.5);
  assert.equal(L.parseHargaBaru('abc'), null);
  assert.equal(L.parseHargaBaru('0'), null);
  assert.equal(L.parseHargaBaru(''), null);
});

test('dampak what-if: qty × (baru − snapshot); baris tanpa harga snapshot dilewati', () => {
  const rows = [{ qty: 2, harga_snapshot: 100 }, { qty: 3, harga_snapshot: 200 }, { qty: 5, harga_snapshot: null }];
  assert.equal(L.dampakBaris(rows[0], 150), 100);
  assert.equal(L.dampakBaris(rows[2], 150), null);
  assert.equal(L.totalDampak(rows, 150), 100 + 3 * -50);
  assert.equal(L.totalDampak(rows, null), null);
  assert.equal(L.totalDampak([], 10), null);
});

test('umurLabel dan deepLink: hanya tujuan yang dikenal', () => {
  assert.equal(L.umurLabel(0), 'hari ini');
  assert.equal(L.umurLabel(12), '12 hari');
  assert.equal(L.umurLabel(90), '3 bln');
  assert.equal(L.umurLabel(null), '—');
  assert.equal(L.deepLink('/konversian/dictionary'), '/konversian/dictionary');
  assert.equal(L.deepLink('https://evil.example'), null);
  assert.equal(L.labelSebab('kamus'), L.LABEL_SEBAB.kamus);
  assert.equal(L.labelSebab('xyz'), 'xyz');
});

test('tab: normalisasi, panah memutar, filter hanya untuk tab yang memakainya', () => {
  assert.equal(L.normalizeTab('miss'), 'miss');
  assert.equal(L.normalizeTab('ngawur'), 'demand');
  assert.equal(L.normalizeTab(null), 'demand');
  assert.equal(L.tabBerikut('demand', -1), 'dampak');
  assert.equal(L.tabBerikut('dampak', 1), 'demand');
  assert.equal(L.tabBerikut('demand', 1), 'miss');
  assert.deepEqual(L.TABS.filter((x) => x.pakaiFilter).map((x) => x.id), ['demand', 'miss', 'dvd']);
});

test('paginate: potong, jepit halaman, kosong aman', () => {
  const rows = Array.from({ length: 32 }, (_, i) => i);
  const a = L.paginate(rows, 1, 15);
  assert.deepEqual([a.rows.length, a.pages, a.dari, a.sampai, a.total], [15, 3, 1, 15, 32]);
  const c = L.paginate(rows, 99, 15);
  assert.deepEqual([c.page, c.rows.length, c.dari, c.sampai], [3, 2, 31, 32]);
  assert.equal(L.paginate(rows, 'x', 15).page, 1);
  assert.equal(L.paginate(rows, -4, 15).page, 1);
  const k = L.paginate([], 3);
  assert.deepEqual([k.page, k.pages, k.dari, k.sampai, k.rows.length], [1, 1, 0, 0, 0]);
});