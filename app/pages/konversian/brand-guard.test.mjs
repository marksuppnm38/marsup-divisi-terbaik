import assert from 'node:assert/strict';
import { brandAcuan, cariBrandAsing, selisihDom } from './brand-guard.js';

const rb = (k) => ({ kode_produk: k, brand: 'ROBUST' });
const ad = (k) => ({ kode_produk: k, brand: 'ADLER' });

// kasus nyata: 18 ROBUST + 1 ADLER yang lolos ke export
const klip = [...Array.from({ length: 18 }, (_, i) => rb('RB-' + i)), ad('AD42-KE221-B004-U07')];
assert.equal(brandAcuan(klip, null), 'ROBUST');
assert.deepEqual(cariBrandAsing(klip, brandAcuan(klip, null)).map((i) => i.kode_produk), ['AD42-KE221-B004-U07']);

// pill brand menang atas mayoritas; huruf besar/kecil & spasi tidak masalah
assert.equal(brandAcuan(klip, ' adler '), 'ADLER');
assert.equal(cariBrandAsing(klip, 'adler').length, 18);

// seri = tidak ada acuan = tidak ada yang dituduh
assert.equal(brandAcuan([rb('A'), ad('B')], null), null);
assert.deepEqual(cariBrandAsing([rb('A'), ad('B')], null), []);

// brand kosong / belum terbaca tidak ditandai; input kosong aman
assert.deepEqual(cariBrandAsing([rb('A'), { kode_produk: 'X', brand: '' }, { kode_produk: 'Y' }], 'ROBUST'), []);
assert.equal(brandAcuan([], null), null);
assert.deepEqual(cariBrandAsing(undefined, 'ROBUST'), []);

// data vs layar
assert.deepEqual(selisihDom(['A', 'B'], [{ kode_produk: 'A' }, { kode_produk: 'B' }]), { hanyaData: [], hanyaLayar: [] });
assert.deepEqual(selisihDom(['A'], [{ kode_produk: 'A' }, { kode_produk: 'AD1' }]), { hanyaData: ['AD1'], hanyaLayar: [] });
assert.deepEqual(selisihDom(['A', 'Z'], [{ kode_produk: 'A' }]), { hanyaData: [], hanyaLayar: ['Z'] });
console.log('brand-guard: OK');
