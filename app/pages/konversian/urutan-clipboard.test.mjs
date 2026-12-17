import assert from 'node:assert/strict';
import { urutkanClipboard, urutanKebutuhan } from './urutan-clipboard.js';

const c = (kode) => ({ kode_produk: kode });
const kodes = (a) => a.map((x) => x.kode_produk);
const it = (id, kodeList, section_id = null) => ({ id, section_id, matched_items: kodeList.map((k) => ({ kode_produk: k })) });

// Clipboard terisi urutan klik (C, A, B); Permintaan RS minta A, B, C -> mengikuti Permintaan RS
assert.deepEqual(kodes(urutkanClipboard([c('C'), c('A'), c('B')], [it(1, ['A']), it(2, ['B']), it(3, ['C'])], [])), ['A', 'B', 'C']);

// bundle: satu item dengan dua produk -> berurutan sesuai link, dan item sesudahnya tetap sesudahnya
assert.deepEqual(kodes(urutkanClipboard([c('Z'), c('B2'), c('A'), c('B1')], [it(1, ['A']), it(2, ['B1', 'B2']), it(3, ['Z'])], [])), ['A', 'B1', 'B2', 'Z']);

// produk yang belum dikaitkan ke item mana pun: di akhir, urutan masuknya terjaga
assert.deepEqual(kodes(urutkanClipboard([c('X'), c('B'), c('Y'), c('A')], [it(1, ['A']), it(2, ['B'])], [])), ['A', 'B', 'X', 'Y']);

// produk dipakai dua item -> posisi item pertama
assert.deepEqual(kodes(urutkanClipboard([c('B'), c('A')], [it(1, ['A']), it(2, ['B', 'A'])], [])), ['A', 'B']);

// item belum punya produk (PENDING) tidak memengaruhi urutan
assert.deepEqual(kodes(urutkanClipboard([c('B'), c('A')], [it(1, []), it(2, ['A']), it(3, ['B'])], [])), ['A', 'B']);

// section: urutan section dulu, "Tanpa section" terakhir (sama dengan urutan sheet Export), di dalam grup urutan item
const secs = [{ id: 10 }, { id: 20 }];
const items = [it(1, ['Y'], 20), it(2, ['Z'], null), it(3, ['X'], 10), it(4, ['W'], 20)];
assert.deepEqual(urutanKebutuhan(items, secs).map((i) => i.id), [3, 1, 4, 2]);
assert.deepEqual(kodes(urutkanClipboard([c('Z'), c('W'), c('Y'), c('X')], items, secs)), ['X', 'Y', 'W', 'Z']);
// section_id yang tidak dikenal diperlakukan sebagai tanpa section
assert.deepEqual(urutanKebutuhan([it(1, ['A'], 99), it(2, ['B'], 10)], secs).map((i) => i.id), [2, 1]);

// kode dibandingkan tanpa peduli huruf besar/kecil dan spasi
assert.deepEqual(kodes(urutkanClipboard([c('b-1'), c(' A-1 ')], [it(1, ['a-1']), it(2, ['B-1'])], [])), [' A-1 ', 'b-1']);

// tanpa Permintaan RS / tanpa link: tidak berubah; input tidak dimutasi
const asli = [c('B'), c('A')];
assert.deepEqual(kodes(urutkanClipboard(asli, [], [])), ['B', 'A']);
assert.deepEqual(kodes(urutkanClipboard(asli, undefined, undefined)), ['B', 'A']);
assert.deepEqual(kodes(urutkanClipboard(asli, [it(1, ['A']), it(2, ['B'])], [])), ['A', 'B']);
assert.deepEqual(kodes(asli), ['B', 'A']);
assert.notEqual(urutkanClipboard(asli, [], []), asli);
assert.deepEqual(urutkanClipboard(null, [], []), []);

console.log('urutan-clipboard: OK');
