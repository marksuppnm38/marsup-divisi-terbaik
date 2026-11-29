// Tes judul tab. Jalankan: node --test app/judul-halaman.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { judulHalaman, MEREK } from './judul-halaman.js';

const MODULES = [{ id: 'konversian', title: 'Conversion Workspace' }, { id: 'stok', title: 'Stok' }, { id: 'kosong', title: '  ' }];

test('modul dikenal -> "<judul> — Pionir Workspaces"', () => {
  assert.equal(judulHalaman('konversian', MODULES), 'Conversion Workspace — Pionir Workspaces');
  assert.equal(judulHalaman('stok', MODULES), 'Stok — Pionir Workspaces');
});

test('pengaturan (tidak ada di MODULES) tetap dapat judul', () => {
  assert.equal(judulHalaman('pengaturan', MODULES), 'Pengaturan — Pionir Workspaces');
});

test('modul tak dikenal / kosong / bukan string -> nama aplikasi saja', () => {
  for (const v of ['nggak-ada', '', null, undefined, 5, {}, '__proto__', 'constructor', 'toString']) assert.equal(judulHalaman(v, MODULES), MEREK, String(v));
});

test('judul modul kosong/spasi diabaikan; daftar rusak tidak melempar', () => {
  assert.equal(judulHalaman('kosong', MODULES), MEREK);
  for (const bad of [undefined, null, 'x', 5, {}]) assert.equal(judulHalaman('stok', bad), MEREK);
  assert.equal(judulHalaman('stok', [null, undefined, { id: 'stok', title: 'Stok' }]), 'Stok — Pionir Workspaces');
});
