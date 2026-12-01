import assert from 'node:assert/strict';
import { selisihDom } from './brand-guard.js';

// data vs layar
assert.deepEqual(selisihDom(['A', 'B'], [{ kode_produk: 'A' }, { kode_produk: 'B' }]), { hanyaData: [], hanyaLayar: [] });
assert.deepEqual(selisihDom(['A'], [{ kode_produk: 'A' }, { kode_produk: 'AD1' }]), { hanyaData: ['AD1'], hanyaLayar: [] });
assert.deepEqual(selisihDom(['A', 'Z'], [{ kode_produk: 'A' }]), { hanyaData: [], hanyaLayar: ['Z'] });
console.log('brand-guard: OK');
