import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAKTOR_PPN, parseRupiah, parsePersen, hitungKalkulatorHarga, hitungDiskonPagu, hitungSelisih, modeAfterTax,
  bulatkanRupiah, beforeDariAfter, afterDariBefore, hitungItemNego, hitungItemDariBefore, hitungPaketNego, cariDiskonPagu,
  kolomBeforeTax, tabelNegoTsv,
} from './nego-hitung.js';
import * as lama from '../app/pages/crud-produk/kalkulator-harga.js';

// ── parse ──
test('parseRupiah: format ribuan/desimal Indonesia dan Inggris, tidak valid -> NaN', () => {
  assert.equal(parseRupiah('214.352.000'), 214352000);
  assert.equal(parseRupiah('Rp 214352000'), 214352000);
  assert.equal(parseRupiah('214,352,000'), 214352000);
  assert.equal(parseRupiah('1.234,5'), 1234.5);
  for (const x of ['', 'abc', '0', '-5', null, undefined]) assert.ok(Number.isNaN(parseRupiah(x)), String(x));
});
test('parsePersen: koma desimal, negatif = naik, batas', () => {
  assert.equal(parsePersen('5'), 5);
  assert.equal(parsePersen('5,5%'), 5.5);
  assert.equal(parsePersen('0'), 0);
  assert.equal(parsePersen('-2'), -2);
  for (const x of ['', 'abc', '100', '120', '-1000', '1,2,3']) assert.ok(Number.isNaN(parsePersen(x)), x);
});

// ── API lama tidak berubah ──
test('crud-produk/kalkulator-harga.js tetap mengekspor fungsi yang sama (re-export)', () => {
  assert.equal(lama.parseRupiah, parseRupiah);
  assert.equal(lama.parsePersen, parsePersen);
  assert.equal(lama.hitungKalkulatorHarga, hitungKalkulatorHarga);
  assert.equal(lama.hitungDiskonPagu, hitungDiskonPagu);
  assert.equal(lama.hitungSelisih, hitungSelisih);
  assert.equal(lama.modeAfterTax, modeAfterTax);
  assert.equal(typeof lama.installKalkulatorHarga, 'function');
});
test('hitungKalkulatorHarga / hitungDiskonPagu / hitungSelisih: perilaku lama', () => {
  assert.deepEqual(hitungKalkulatorHarga(111000, 'ekat'), { ekat: 111000, upload: 100000, ppn: 11000 });
  assert.deepEqual(hitungKalkulatorHarga(100000, 'upload'), { ekat: 111000, upload: 100000, ppn: 11000 });
  assert.equal(hitungKalkulatorHarga(0, 'ekat'), null);
  assert.equal(hitungDiskonPagu(900, 1000), 10);
  assert.equal(hitungDiskonPagu(1000, 1000), 0);
  assert.equal(hitungDiskonPagu(0, 1000), null);
  assert.deepEqual(hitungSelisih(90, 100), { diff: -10, pct: -10 });
  assert.equal(hitungSelisih(90, 0), null);
});

// ── pembulatan terpusat ──
test('FAKTOR_PPN 1.11 dan fungsi pembulatan terpusat', () => {
  assert.equal(FAKTOR_PPN, 1.11);
  assert.equal(bulatkanRupiah(2.5), 3);
  assert.equal(beforeDariAfter(111000), 100000);
  assert.equal(afterDariBefore(100000), 111000);
});

// ── per item ──
test('hitungItemNego: tanpa selisih -> tercapai = target', () => {
  // 1.110.000 x 0.9 = 999.000 ; /1.11 = 900.000 ; x1.11 = 999.000
  assert.deepEqual(hitungItemNego(1110000, 10), { target: 999000, before: 900000, tercapai: 999000, meleset: false });
});
test('hitungItemNego: pembulatan membuat tercapai meleset dari target, ditandai', () => {
  // tayang 1.000, d 0 : target 1000, before round(900.9)=901, tercapai round(1000.11)=1000 -> tidak meleset
  assert.equal(hitungItemNego(1000, 0).meleset, false);
  // cari satu kasus meleset: target 1001 -> before round(901.8)=902 -> tercapai round(1001.22)=1001 ; target 1002 -> before 903 -> 1002.33->1002
  // target 1003 -> before round(903.6)=904 -> round(1003.44)=1003. Meleset muncul di angka tertentu: cari lewat pindai.
  let ketemu = null;
  for (let t = 1000; t < 5000 && !ketemu; t++) { const r = hitungItemNego(t, 0); if (r.meleset) ketemu = { t, r }; }
  assert.ok(ketemu, 'harus ada angka yang meleset karena pembulatan ganda');
  assert.equal(ketemu.r.tercapai, afterDariBefore(beforeDariAfter(ketemu.t)));
  assert.notEqual(ketemu.r.tercapai, ketemu.r.target);
  assert.ok(Math.abs(ketemu.r.tercapai - ketemu.r.target) <= 2);
});
test('hitungItemNego: d = 0, diskon negatif (naik), input tidak valid', () => {
  assert.equal(hitungItemNego(111000, 0).target, 111000);
  const naik = hitungItemNego(111000, -10);
  assert.equal(naik.target, 122100);
  assert.equal(naik.before, 110000);
  assert.equal(hitungItemNego(0, 5), null);
  assert.equal(hitungItemNego(null, 5), null);
  assert.equal(hitungItemNego(1000, 100), null);
  assert.equal(hitungItemNego(1000, NaN), null);
});

// ── paket ──
test('hitungPaketNego: qty > 1, total tayang/nego, selisih', () => {
  const items = [{ tayang: 1110000, qty: 3 }, { tayang: 555000, qty: 2 }];
  const h = hitungPaketNego(items, { diskon: 10 });
  assert.equal(h.totalQty, 5);
  assert.equal(h.totalTayang, 1110000 * 3 + 555000 * 2);
  // item1 -> 999000 (before 900000) ; item2 -> 499500 (before 450000, tercapai 499500)
  assert.equal(h.baris[0].before, 900000);
  assert.equal(h.baris[1].before, 450000);
  assert.equal(h.totalNego, 999000 * 3 + 499500 * 2);
  assert.equal(h.selisih.diff, h.totalNego - h.totalTayang);
  assert.ok(h.selisih.diff < 0);
});
test('hitungPaketNego: total memakai after TERCAPAI, bukan target', () => {
  let t0 = null;
  for (let t = 1000; t < 5000 && !t0; t++) if (hitungItemNego(t, 0).meleset) t0 = t;
  const h = hitungPaketNego([{ tayang: t0, qty: 4 }], { diskon: 0 });
  assert.equal(h.nMeleset, 1);
  assert.equal(h.baris[0].meleset, true);
  assert.equal(h.totalNego, h.baris[0].tercapai * 4);
  assert.notEqual(h.totalNego, h.baris[0].target * 4);
});
test('hitungPaketNego: override per baris, indeks lain ikut diskon global', () => {
  const items = [{ tayang: 1110000, qty: 1 }, { tayang: 1110000, qty: 1 }];
  const h = hitungPaketNego(items, { diskon: 10, overrides: { 1: 20 } });
  assert.equal(h.baris[0].diskon, 10); assert.equal(h.baris[0].override, false);
  assert.equal(h.baris[1].diskon, 20); assert.equal(h.baris[1].override, true);
  assert.equal(h.baris[1].target, 888000);
});
test('hitungPaketNego: item tanpa harga ditandai, tidak ikut total, tetap dihitung di totalQty', () => {
  const items = [{ tayang: 1110000, qty: 2 }, { tayang: null, qty: 5 }, { tayang: 0, qty: 1 }];
  const h = hitungPaketNego(items, { diskon: 10 });
  assert.equal(h.nTanpaHarga, 2);
  assert.equal(h.baris[1].adaHarga, false);
  assert.equal(h.baris[1].before, null);
  assert.equal(h.totalQty, 8);
  assert.equal(h.totalTayang, 2220000);
  assert.equal(h.totalNego, 999000 * 2);
});
test('hitungPaketNego: semua tanpa harga -> total null; diskon tidak valid -> totalNego null', () => {
  const kosong = hitungPaketNego([{ tayang: null, qty: 1 }], { diskon: 5 });
  assert.equal(kosong.totalTayang, null); assert.equal(kosong.totalNego, null); assert.equal(kosong.selisih, null);
  const rusak = hitungPaketNego([{ tayang: 1000, qty: 1 }], { diskon: NaN });
  assert.equal(rusak.baris[0].before, null);
  assert.equal(rusak.totalNego, null);
  assert.equal(rusak.totalTayang, 1000);
});
test('hitungPaketNego: d = 0 dan diskon negatif di level paket; qty rusak jadi 1', () => {
  const h0 = hitungPaketNego([{ tayang: 111000, qty: 1 }], { diskon: 0 });
  assert.equal(h0.baris[0].before, 100000);
  const naik = hitungPaketNego([{ tayang: 111000, qty: 2 }], { diskon: -10 });
  assert.ok(naik.totalNego > naik.totalTayang);
  assert.ok(naik.selisih.diff > 0);
  assert.equal(hitungPaketNego([{ tayang: 1000, qty: 'x' }], { diskon: 0 }).totalQty, 1);
});

// ── mode pagu ──
function totalTayang(items) { return items.reduce((a, i) => a + i.tayang * i.qty, 0); }

test('cariDiskonPagu: total setelah nego tidak pernah melewati pagu', () => {
  const items = [
    { tayang: 1234567, qty: 3 }, { tayang: 87654, qty: 17 }, { tayang: 456789, qty: 5 },
    { tayang: 99999, qty: 11 }, { tayang: 3141592, qty: 2 }, { tayang: 12345, qty: 40 },
  ];
  const tot = totalTayang(items);
  for (const rasio of [0.99, 0.95, 0.9, 0.75, 0.5, 0.333]) {
    const pagu = Math.round(tot * rasio);
    const r = cariDiskonPagu(items, pagu);
    assert.equal(r.status, 'diskon', 'rasio ' + rasio);
    assert.ok(r.hasil.totalNego <= pagu, `rasio ${rasio}: ${r.hasil.totalNego} <= ${pagu}`);
    // minimal: 0,01% lebih kecil sudah melewati pagu (kecuali mulai dari titik awal)
    const awal = hitungDiskonPagu(pagu, tot);
    if (r.diskon > awal + 1e-9) {
      const kurang = hitungPaketNego(items, { diskon: Math.round((r.diskon - 0.01) * 100) / 100 });
      assert.ok(kurang.totalNego > pagu, `rasio ${rasio}: diskon lebih kecil harus melewati pagu`);
    }
  }
});
test('cariDiskonPagu: pembulatan per item bisa memaksa diskon lebih besar dari rasio total (kasus qty besar)', () => {
  // Banyak item murah dengan qty besar: selisih pembulatan per item dikali qty terakumulasi.
  const items = Array.from({ length: 30 }, (_, i) => ({ tayang: 1001 + i * 3, qty: 997 }));
  const tot = totalTayang(items);
  const pagu = Math.round(tot * 0.9);
  const awal = hitungDiskonPagu(pagu, tot);
  const r = cariDiskonPagu(items, pagu);
  assert.ok(r.diskon >= awal);
  assert.ok(r.hasil.totalNego <= pagu);
  // pada diskon awal (rasio total saja) belum tentu muat; hasil akhir harus muat apa pun yang terjadi.
  const naive = hitungPaketNego(items, { diskon: awal });
  if (naive.totalNego > pagu) assert.ok(r.diskon > awal);
});
test('cariDiskonPagu: pagu >= total tayang -> Tidak perlu diskon (diskon 0)', () => {
  const items = [{ tayang: 111000, qty: 2 }];
  const r = cariDiskonPagu(items, 10000000);
  assert.equal(r.status, 'tidak-perlu');
  assert.equal(r.diskon, 0);
  assert.ok(r.hasil.totalNego <= 10000000);
});
test('cariDiskonPagu: pagu sama dengan total tayang tetapi total tercapai melewati pagu -> tetap dijaga', () => {
  let t0 = null;
  for (let t = 1000; t < 5000 && !t0; t++) { const r = hitungItemNego(t, 0); if (r.tercapai > r.target) t0 = t; }
  assert.ok(t0, 'butuh angka yang tercapainya naik');
  const r = cariDiskonPagu([{ tayang: t0, qty: 1 }], t0);
  assert.ok(r.hasil.totalNego <= t0);
});
test('cariDiskonPagu: abaikan item tanpa harga; input tidak valid -> null', () => {
  const items = [{ tayang: 1000000, qty: 1 }, { tayang: null, qty: 9 }];
  const r = cariDiskonPagu(items, 900000);
  assert.equal(r.status, 'diskon');
  assert.ok(r.hasil.totalNego <= 900000);
  assert.equal(cariDiskonPagu(items, NaN), null);
  assert.equal(cariDiskonPagu(items, 0), null);
  assert.equal(cariDiskonPagu([{ tayang: null, qty: 1 }], 1000), null);
});
test('cariDiskonPagu: override dihormati; kalau semua baris di-override dan masih melewati pagu -> tidak-tercapai', () => {
  const items = [{ tayang: 1110000, qty: 1 }, { tayang: 1110000, qty: 1 }];
  const r = cariDiskonPagu(items, 1500000, { overrides: { 0: 0 } });
  assert.equal(r.status, 'diskon');
  assert.equal(r.hasil.baris[0].diskon, 0);
  assert.ok(r.hasil.totalNego <= 1500000);
  const buntu = cariDiskonPagu(items, 100, { overrides: { 0: 0, 1: 0 } });
  assert.equal(buntu.status, 'tidak-tercapai');
});

// ── salin ──
test('kolomBeforeTax: angka polos per baris, urutan sama, baris tanpa harga = kosong (tetap sejajar)', () => {
  const h = hitungPaketNego([{ tayang: 1110000, qty: 1 }, { tayang: null, qty: 1 }, { tayang: 555000, qty: 1 }], { diskon: 10 });
  assert.equal(kolomBeforeTax(h.baris), '900000\n\n450000');
  assert.ok(!kolomBeforeTax(h.baris).includes('.'));
});
test('tabelNegoTsv: header + baris, TAB/newline di teks dibersihkan, angka polos', () => {
  const h = hitungPaketNego([{ tayang: 1110000, qty: 2 }, { tayang: null, qty: 1 }], { diskon: 10 });
  const tsv = tabelNegoTsv(h.baris, [{ kode: 'RB1', nama: 'Gunting\tBedah\nLurus' }, { kode: 'RB2', nama: 'Tanpa harga' }]);
  const lines = tsv.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0].split('\t').length, 8);
  assert.deepEqual(lines[1].split('\t'), ['RB1', 'Gunting Bedah Lurus', '2', '1110000', '10', '999000', '900000', '999000']);
  assert.deepEqual(lines[2].split('\t'), ['RB2', 'Tanpa harga', '1', '', '', '', '', '']);
});

// ── arah terbalik: Harga RS (before tax) -> % nego. Angka dari riwayat negosiasi INAPROC (pesanan 01M9C6CR...) ──
test('hitungItemDariBefore: tawaran RS 5% dan 10% dari riwayat INAPROC (tayang 7.199.999)', () => {
  const a = hitungItemDariBefore(7199999, 6162162);
  assert.equal(a.tercapai, 6840000);
  assert.ok(Math.abs(a.diskon - 5) < 0.001);
  const b = hitungItemDariBefore(7199999, 5837837);
  assert.ok(Math.abs(b.diskon - 10) < 0.001);
});
test('hitungItemDariBefore: tayang 10.502.000, tawaran 8.988.198 = 5%, 8.515.135 = 10%, harga tayang sendiri = 0%', () => {
  assert.ok(Math.abs(hitungItemDariBefore(10502000, 8988198).diskon - 5) < 0.001);
  assert.ok(Math.abs(hitungItemDariBefore(10502000, 8515135).diskon - 10) < 0.001);
  assert.ok(Math.abs(hitungItemDariBefore(10502000, 9461261).diskon) < 0.001);
});
test('hitungItemDariBefore: di atas tayang = diskon negatif, input tidak valid = null', () => {
  assert.ok(hitungItemDariBefore(111000, 110000).diskon < 0);
  assert.equal(hitungItemDariBefore(0, 100), null);
  assert.equal(hitungItemDariBefore(1000, 0), null);
  assert.equal(hitungItemDariBefore(1000, NaN), null);
});
test('arah terbalik dan maju saling kembali: before dari % lalu % dari before memberi before yang sama', () => {
  for (const tayang of [7199999, 10502000, 111000, 1234567]) for (const d of [1, 5, 10, 12.5]) {
    const maju = hitungItemNego(tayang, d);
    const balik = hitungItemDariBefore(tayang, maju.before);
    assert.equal(hitungItemNego(tayang, balik.diskon).before, maju.before, `${tayang} ${d}`);
  }
});
test('hitungPaketNego: hargaBefore menang atas override dan diskon global; total dan selisih ikut', () => {
  const items = [{ tayang: 7199999, qty: 1 }, { tayang: 10502000, qty: 1 }, { tayang: 10502000, qty: 1 }];
  const h = hitungPaketNego(items, { diskon: 0, overrides: { 0: 50 }, hargaBefore: { 0: 6162162, 1: 8988198, 2: 8515135 } });
  assert.deepEqual(h.baris.map(b => b.before), [6162162, 8988198, 8515135]);
  assert.ok(h.baris.every(b => b.dariHarga && b.override));
  assert.ok(Math.abs(h.baris[0].diskon - 5) < 0.001);
  assert.equal(h.totalNego, 6840000 + 9976900 + 9451800);
  assert.ok(h.selisih.diff < 0);
});
test('hitungPaketNego: sebagian baris saja yang diisi RS, diskon global kosong -> baris itu terhitung, total null', () => {
  const h = hitungPaketNego([{ tayang: 7199999, qty: 1 }, { tayang: 10502000, qty: 1 }], { diskon: NaN, hargaBefore: { 0: 6162162 } });
  assert.equal(h.baris[0].before, 6162162);
  assert.equal(h.baris[1].before, null);
  assert.equal(h.totalNego, null);
});
test('cariDiskonPagu: baris Harga RS tetap, sisanya dicari diskonnya', () => {
  const items = [{ tayang: 7199999, qty: 1 }, { tayang: 10502000, qty: 1 }];
  const r = cariDiskonPagu(items, 15000000, { hargaBefore: { 0: 6162162 } });
  assert.equal(r.status, 'diskon');
  assert.equal(r.hasil.baris[0].before, 6162162);
  assert.ok(r.hasil.totalNego <= 15000000);
});
