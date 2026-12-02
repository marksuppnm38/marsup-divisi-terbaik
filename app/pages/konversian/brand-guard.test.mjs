import assert from 'node:assert/strict';
import { selisihDom } from './brand-guard.js';

// data vs layar
assert.deepEqual(selisihDom(['A', 'B'], [{ kode_produk: 'A' }, { kode_produk: 'B' }]), { hanyaData: [], hanyaLayar: [] });
assert.deepEqual(selisihDom(['A'], [{ kode_produk: 'A' }, { kode_produk: 'AD1' }]), { hanyaData: ['AD1'], hanyaLayar: [] });
assert.deepEqual(selisihDom(['A', 'Z'], [{ kode_produk: 'A' }]), { hanyaData: [], hanyaLayar: ['Z'] });
console.log('brand-guard: OK');

import { selisihDb, adaSelisihDb } from './brand-guard.js';
const L = [{ kode_produk: 'RB42-KE221-B004-U07', qty: 1 }, { kode_produk: 'X', qty: 40 }];
// kasus nyata: DB/Record punya AD42-... yang tidak terlihat di layar
let d = selisihDb(L, [...L, { kode_produk: 'AD42-KE221-B004-U07', qty: 1 }]);
assert.deepEqual(d.hanyaDb, ['AD42-KE221-B004-U07']); assert.equal(adaSelisihDb(d), true);
assert.equal(adaSelisihDb(selisihDb(L, [{ kode_produk: 'x', qty: 40 }, { kode_produk: 'rb42-ke221-b004-u07', qty: 1 }])), false);
d = selisihDb(L, [{ kode_produk: 'RB42-KE221-B004-U07', qty: 1 }, { kode_produk: 'X', qty: 39 }]);
assert.deepEqual(d.qtyBeda, [{ kode: 'X', layar: 40, db: 39 }]);
assert.deepEqual(selisihDb(L, [{ kode_produk: 'X', qty: 40 }]).hanyaLokal, ['RB42-KE221-B004-U07']);
console.log('selisihDb: OK');
