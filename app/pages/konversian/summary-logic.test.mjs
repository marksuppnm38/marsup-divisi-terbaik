import { test } from 'node:test';
import assert from 'node:assert/strict';
import { susunSummary, untukCetak, itemLampiran, summaryAktif, blokKebutuhan, kebutuhanBelumDitawarkan } from './summary-logic.js';

const it = (kode, qty, harga) => ({ kode_produk: kode, nama_produk: 'N ' + kode, qty, harga_ekat: harga });
const bagian = [
  { sid: 'utama', items: [it('A', 2, 100), it('B', 1, 50)] },
  { sid: '7', judulAwal: 'ICU', items: [it('A', 3, 100)] },
];

test('tiap sumber jadi kelompok sendiri, produk kembar tidak dilebur', () => {
  const m = susunSummary(bagian);
  assert.deepEqual(m.kelompok.map((k) => [k.judulAwal, k.subtotal]), [['Kebutuhan 1', 250], ['ICU', 300]]);
  assert.equal(m.total, 550);
});

test('editan: pindah, urut, harga, qty, sembunyi, nama', () => {
  const m = susunSummary(bagian, {
    kelompok: [{ id: 'k1', judul: 'IGD' }, { id: 'utama', judul: 'OK' }],
    baris: { 'utama|B': { kel: 'k1', harga: 70, qty: 2, nama: 'Baru' }, 'utama|A': { sembunyi: true } },
  });
  assert.deepEqual(untukCetak(m).map((k) => [k.judulCetak, k.rows.map((r) => [r.nama, r.total])]),
    [['IGD', [['Baru', 140]]], ['ICU', [['N A', 300]]]]);
  assert.equal(m.total, 440);
});

test('kelompok tujuan hilang -> baris kembali ke sumbernya', () => {
  const m = susunSummary(bagian, { baris: { 'utama|A': { kel: 'hilang' } } });
  assert.equal(m.kelompok[0].rows.length, 2);
});

test('lampiran: unik, qty dijumlah', () => {
  const x = itemLampiran(untukCetak(susunSummary(bagian)));
  assert.deepEqual(x.map((i) => [i.kode_produk, i.qty]), [['A', 5], ['B', 1]]);
});

test('satu sumber tanpa judul -> tanpa judul cetak, default tidak aktif', () => {
  assert.equal(untukCetak(susunSummary([bagian[0]]))[0].judulCetak, '');
  assert.equal(summaryAktif({}, 1), false);
  assert.equal(summaryAktif({}, 3), true);
});

test('judul bawaan = nama sumber; nama kembar dibedakan; keterangan sumber & asal baris tersedia', () => {
  const b = [
    { sid: 'utama', judulAwal: 'RS X - IBS', nama: 'RS X - IBS (sesi ini)', items: [it('A', 1, 10)] },
    { sid: '7', judulAwal: 'RS X - ICU', nama: 'RS X - ICU · Bidang', items: [it('B', 1, 10)] },
    { sid: '8', judulAwal: 'RS X - ICU', nama: 'RS X - ICU · Rizky', items: [it('C', 1, 10)] },
    { sid: '9', items: [it('D', 1, 10)] },
  ];
  const m = susunSummary(b);
  assert.deepEqual(m.kelompok.map((k) => k.judulAwal), ['RS X - IBS', 'RS X - ICU', 'RS X - ICU (2)', 'Kebutuhan 4']);
  assert.equal(m.kelompok[1].sumber, 'RS X - ICU · Bidang');
  assert.equal(m.kelompok[3].sumber, '');
  assert.equal(m.asal['8'], 'RS X - ICU (2)');
  // baris dipindah ke kelompok lain: sid asalnya tetap ada di baris, jadi editor bisa menulis "dari ..."
  const m2 = susunSummary(b, { baris: { '7|B': { kel: 'utama' } } });
  const r = m2.kelompok[0].rows.find((x) => x.kode === 'B');
  assert.equal(r.sid, '7');
  assert.equal(m2.asal[r.sid], 'RS X - ICU');
});
test('judul bawaan nama sumber ikut tercetak bila judul kustom kosong dan sumber > 1', () => {
  const b = [{ sid: 'utama', judulAwal: 'RS X - IBS', items: [it('A', 1, 10)] }, { sid: '7', judulAwal: 'RS X - ICU', items: [it('B', 1, 10)] }];
  assert.deepEqual(untukCetak(susunSummary(b)).map((k) => k.judulCetak), ['RS X - IBS', 'RS X - ICU']);
});

const minta = (id, raw_text, qty_diminta, ...kode) => ({ id, raw_text, qty_diminta, matched_items: kode.map((k) => ({ kode_produk: k })) });

test('kolom kebutuhan: urut sesuai permintaan RS, produk satu permintaan digabung', () => {
  const b = [{ sid: 'utama', items: [it('A', 1, 1), it('B', 1, 1), it('C', 1, 1), it('D', 1, 1)],
    kebutuhan: [minta(1, 'Gunting', 2, 'C', 'A'), minta(2, 'Klem', null, 'B'), minta(3, 'Bor', 1)] }];
  const cetak = untukCetak(susunSummary(b, { kebutuhan: true }));
  const rows = cetak[0].rows;
  assert.deepEqual(rows.map((r) => [r.kode, r.butuh]), [['A', 'Gunting (diminta 2)'], ['C', 'Gunting (diminta 2)'], ['B', 'Klem'], ['D', '']]);
  assert.deepEqual(blokKebutuhan(rows), [{ no: 1, span: 2 }, { no: 1, span: 0 }, { no: 2, span: 1 }, { no: 3, span: 1 }]);
  assert.deepEqual(kebutuhanBelumDitawarkan(b, cetak), ['Bor']);
});

test('kebutuhan per sumber tidak bocor ke sesi lain; editan teks menang', () => {
  const b = [{ sid: 'utama', items: [it('A', 1, 1)], kebutuhan: [minta(1, 'Gunting', 1, 'A'), minta(2, 'Jarum', 1, 'A')] },
    { sid: '7', items: [it('A', 1, 1), it('B', 1, 1)] }];
  const m = susunSummary(b, { kebutuhan: true, baris: { '7|B': { butuh: 'Manual' } } });
  assert.deepEqual(m.kelompok.map((k) => k.rows.map((r) => r.butuh)), [['Gunting (diminta 1)\nJarum (diminta 1)'], ['', 'Manual']]);
});

test('tanpa opsi kebutuhan urutan produk tidak berubah', () => {
  const b = [{ sid: 'utama', items: [it('A', 1, 1), it('B', 1, 1)], kebutuhan: [minta(1, 'x', 1, 'B')] }];
  assert.deepEqual(susunSummary(b).kelompok[0].rows.map((r) => r.kode), ['A', 'B']);
});
