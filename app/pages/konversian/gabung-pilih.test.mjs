import test from 'node:test';
import assert from 'node:assert/strict';
import { rsBeda, usulUtama } from './gabung-pilih.js';

test('nama RS beda hanya kalau beda selain spasi/tanda baca', () => {
  assert.equal(rsBeda([{ rs: 'RSUP Makassar' }, { rs: 'rsup  makassar.' }]), false);
  assert.equal(rsBeda([{ rs: 'RSUP A' }, { rs: 'RSUP B' }]), true);
});
test('usulan utama: produk terbanyak, seri ambil yang pertama', () => {
  assert.equal(usulUtama([{ id: 'a', jumlah: 4 }, { id: 'b', jumlah: 5 }]).id, 'b');
  assert.equal(usulUtama([{ id: 'a', jumlah: 4 }, { id: 'b', jumlah: 4 }]).id, 'a');
});
