import test from 'node:test';
import assert from 'node:assert/strict';
import { normGrubSet, grubSetChipHtml, kodeButuhGrubSet, muatGrubSet, grubSetDariCache, resetCacheGrubSet } from './grub-set.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

test('kosong / null tidak menghasilkan chip', () => {
  for (const v of [null, undefined, '', '  ']) assert.equal(grubSetChipHtml(v, esc), '');
});

test('kode dikenal: kelas dan tooltip benar', () => {
  assert.match(grubSetChipHtml('mik', esc), /is-mik" title="Grub set: Mikom \(MIK\)">MIK</);
  assert.match(grubSetChipHtml('REG', esc), /is-reg/);
  assert.match(grubSetChipHtml('PRO', esc), /Project/);
});

test('kode tak dikenal tetap tampil, di-escape', () => {
  const h = grubSetChipHtml('<x>', esc);
  assert.match(h, /is-lain/);
  assert.ok(!h.includes('<x>'));
});

test('normGrubSet', () => { assert.equal(normGrubSet(' pro '), 'PRO'); assert.equal(normGrubSet(null), null); });

test('muatGrubSet: hanya SET tanpa nilai, satu query, hasil masuk item + cache', async () => {
  resetCacheGrubSet();
  const items = [
    { kode_produk: 'A', is_set: true }, { kode_produk: 'B', is_set: true, grub_set: 'REG' },
    { kode_produk: 'C', is_set: false }, { kode_produk: 'D', is_set: true }
  ];
  assert.deepEqual(kodeButuhGrubSet(items), ['A', 'D']);
  let n = 0;
  await muatGrubSet(items, async () => { n++; return [{ kode_produk: 'A', grub_set: 'mik' }]; });
  assert.equal(n, 1);
  assert.equal(items[0].grub_set, 'MIK');
  assert.equal(items[3].grub_set, null); // tidak ada di hasil = tidak punya grub set
  assert.equal(items[2].grub_set, undefined); // non-SET tidak disentuh
  assert.equal(grubSetDariCache('D'), null);
  await muatGrubSet(items, async () => { n++; return []; });
  assert.equal(n, 1); // sudah di cache, tidak query ulang
});

test('muatGrubSet: gagal fetch tidak melempar, item tetap undefined', async () => {
  resetCacheGrubSet();
  const items = [{ kode_produk: 'Z', is_set: true }];
  await muatGrubSet(items, async () => { throw new Error('x'); });
  assert.equal(items[0].grub_set, undefined);
});

import { saringGrub, hitungGrub, perluPilihGrub, bucketGrub, GRUB_SEMUA } from './grub-set.js';

const baris = [
  { kode_produk: 'U1', tipe: 'INSTRUMENT' }, // instrumen: tidak punya grub set (UNIT sekarang ikut grub set)
  { kode_produk: 'S-REG', tipe: 'SET', grub_set: 'REG' },
  { kode_produk: 'S-NULL', tipe: 'SET', grub_set: null },
  { kode_produk: 'S-PRO', tipe: 'SET', grub_set: 'PRO' },
  { kode_produk: 'S-ANO', tipe: 'set', grub_set: 'ano' },
  { kode_produk: 'S-MIK-EXACT', tipe: 'SET', grub_set: 'MIK', score: 1000 }
];
const kodes = (r) => r.tampil.map(x => x.kode_produk);

test('default REG: non-SET + REG + SET tanpa grub + exact match tetap tampil', () => {
  const r = saringGrub(baris, 'REG');
  assert.deepEqual(kodes(r), ['U1', 'S-REG', 'S-NULL', 'S-MIK-EXACT']);
  assert.equal(r.tersembunyi, 2);
});
test('pilih PRO: hanya PRO (+ non-SET + exact), REG disembunyikan', () => {
  assert.deepEqual(kodes(saringGrub(baris, 'PRO')), ['U1', 'S-PRO', 'S-MIK-EXACT']);
});
test('SEMUA tidak menyembunyikan apa pun', () => {
  const r = saringGrub(baris, GRUB_SEMUA);
  assert.equal(r.tampil.length, baris.length); assert.equal(r.tersembunyi, 0);
});
test('hitungGrub urut, null dihitung REG, non-SET diabaikan', () => {
  assert.deepEqual([...hitungGrub(baris)], [['REG', 2], ['PRO', 1], ['MIK', 1], ['ANO', 1]]);
  assert.equal(bucketGrub({ tipe: 'UNIT' }), 'REG'); // unit tanpa grub_set = reguler
  assert.equal(bucketGrub({ tipe: 'INSTRUMENT' }), null);
});
test('pill hanya perlu bila ada set non-reguler', () => {
  assert.equal(perluPilihGrub(baris), true);
  assert.equal(perluPilihGrub(baris.filter(x => x.grub_set !== 'PRO' && x.grub_set !== 'ano' && x.grub_set !== 'MIK')), false);
});


import { punyaGrubSet, itemPunyaGrubSet } from './grub-set.js';

test('punyaGrubSet: SET dan UNIT, bukan INSTRUMENT', () => {
  assert.equal(punyaGrubSet('SET'), true);
  assert.equal(punyaGrubSet('unit'), true);
  assert.equal(punyaGrubSet('INSTRUMENT'), false);
  assert.equal(punyaGrubSet(null), false);
  assert.equal(itemPunyaGrubSet({ is_set: true }), true);
  assert.equal(itemPunyaGrubSet({ tipe: 'UNIT' }), true);
  assert.equal(itemPunyaGrubSet({ tipe: 'INSTRUMENT', is_set: false }), false);
});

test('UNIT ikut filter grub set: MIK/ANO disembunyikan default, tanpa grub_set dianggap REG', () => {
  const rows = [
    { kode_produk: 'U-REG', tipe: 'UNIT', grub_set: 'REG' },
    { kode_produk: 'U-NULL', tipe: 'UNIT', grub_set: null },
    { kode_produk: 'U-MIK', tipe: 'UNIT', grub_set: 'MIK' },
    { kode_produk: 'U-ANO', tipe: 'UNIT', grub_set: 'ano' },
    { kode_produk: 'I-1', tipe: 'INSTRUMENT' }
  ];
  assert.equal(bucketGrub(rows[1]), 'REG');
  assert.equal(bucketGrub(rows[4]), null);
  const r = saringGrub(rows, undefined);
  assert.deepEqual(r.tampil.map(x => x.kode_produk), ['U-REG', 'U-NULL', 'I-1']);
  assert.equal(r.tersembunyi, 2);
  assert.equal(perluPilihGrub(rows), true);
});

test('muatGrubSet: UNIT tanpa nilai ikut dimuat', async () => {
  resetCacheGrubSet();
  const items = [{ kode_produk: 'UX', tipe: 'UNIT', is_set: false }, { kode_produk: 'IX', tipe: 'INSTRUMENT', is_set: false }];
  assert.deepEqual(kodeButuhGrubSet(items), ['UX']);
  await muatGrubSet(items, async () => [{ kode_produk: 'UX', grub_set: 'mik' }]);
  assert.equal(items[0].grub_set, 'MIK');
  assert.equal(items[1].grub_set, undefined);
});
