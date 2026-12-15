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
