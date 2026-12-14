// Tes pengelompokan sheet "Pindah modul" HP. Jalankan: node --test app/mobile-groups.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupModules, MODULE_GROUPS, GROUP_LAINNYA } from './mobile-groups.js';

const mk = (ids, active) => ids.map((id) => ({ id, active: id === active }));
const ALL = ['konversian', 'stok', 'crud-produk', 'dashboard', 'populasi', 'analytics', 'kompres-pdf', 'export-gambar', 'uploader-wiki', 'spek-maker', 'rekon-meeting', 'pengaturan'];
const labels = (g) => g.map((x) => x.label);
const ids = (g) => g.map((x) => x.items.map((i) => i.id));

test('urutan grup: Kerja harian, Data, Alat, lalu Pengaturan tanpa label', () => {
  const g = groupModules(mk(ALL));
  assert.deepEqual(labels(g), ['Kerja harian', 'Data', 'Alat', '']);
  assert.deepEqual(ids(g)[0], ['konversian', 'stok', 'crud-produk']);
  assert.deepEqual(ids(g)[1], ['dashboard', 'populasi', 'analytics']);
  assert.deepEqual(ids(g)[2], ['kompres-pdf', 'export-gambar', 'uploader-wiki', 'spek-maker', 'rekon-meeting']);
  assert.deepEqual(ids(g)[3], ['pengaturan']);
});

test('urutan di dalam grup mengikuti MODULE_GROUPS, bukan urutan masukan', () => {
  const g = groupModules(mk(['analytics', 'dashboard', 'crud-produk', 'konversian']));
  assert.deepEqual(ids(g), [['konversian', 'crud-produk'], ['dashboard', 'analytics']]);
});

test('id tak dikenal masuk "Lainnya", di atas Pengaturan, urutan masukan terjaga', () => {
  const g = groupModules(mk(['pengaturan', 'modul-baru', 'stok', 'modul-lain']));
  assert.deepEqual(labels(g), ['Kerja harian', GROUP_LAINNYA, '']);
  assert.deepEqual(ids(g)[1], ['modul-baru', 'modul-lain']);
});

test('"Lainnya" tetap ada walau Pengaturan tidak ada, dan berada di akhir', () => {
  const g = groupModules(mk(['stok', 'aneh']));
  assert.deepEqual(labels(g), ['Kerja harian', GROUP_LAINNYA]);
});

test('grup kosong dibuang (izin akun menyembunyikan modul)', () => {
  const g = groupModules(mk(['stok', 'rekon-meeting']));
  assert.deepEqual(labels(g), ['Kerja harian', 'Alat']);
  assert.deepEqual(groupModules([]), []);
  assert.deepEqual(groupModules(null), []);
});

test('Pengaturan selalu terakhir, juga bila masukannya paling depan', () => {
  const g = groupModules(mk(['pengaturan', ...ALL.slice(0, -1)]));
  const last = g[g.length - 1];
  assert.equal(last.label, '');
  assert.deepEqual(last.items.map((i) => i.id), ['pengaturan']);
});

test('flag active dan properti lain terbawa; id kembar hanya sekali', () => {
  const src = [{ id: 'stok', active: true, el: 'A' }, { id: 'stok', active: false, el: 'B' }, { id: 'dashboard', active: false }];
  const g = groupModules(src);
  const stok = g[0].items;
  assert.equal(stok.length, 1);
  assert.equal(stok[0].active, true);
  assert.equal(stok[0].el, 'A');
  assert.equal(g[1].items[0].active, false);
});

test('tidak mengubah masukan dan tidak ada id ganda di MODULE_GROUPS', () => {
  const src = mk(ALL, 'stok');
  const copy = JSON.stringify(src);
  groupModules(src);
  assert.equal(JSON.stringify(src), copy);
  const flat = MODULE_GROUPS.flatMap((g) => g.ids);
  assert.equal(new Set(flat).size, flat.length);
});
