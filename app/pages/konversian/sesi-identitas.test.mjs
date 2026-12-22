import test from 'node:test';
import assert from 'node:assert/strict';
import { LABEL_MAKS, rapikanLabel, namaSesiInternal, ringkasIsi, keywordNamaFile } from './sesi-identitas.js';
import { queryPermintaan, kelompokkanPermintaan } from './cari-permintaan.js';

test('label dirapikan dan dibatasi', () => {
  assert.equal(rapikanLabel('  ICU \n tambahan '), 'ICU tambahan');
  assert.equal(rapikanLabel('x'.repeat(99)).length, LABEL_MAKS);
  assert.equal(rapikanLabel(null), '');
});
test('nama internal', () => {
  assert.equal(namaSesiInternal({ nama_rs: 'RSUP A', label: 'ICU' }), 'RSUP A · ICU');
  assert.equal(namaSesiInternal({ nama_rs: 'RSUP A' }), 'RSUP A');
});
test('ringkas isi', () => {
  assert.equal(ringkasIsi([{ nama_produk: 'Bed' }, { nama_produk: 'Pump' }], 5), 'Bed, Pump, +3');
  assert.equal(ringkasIsi([], 3), '');
});
test('query permintaan: semua token AND', () => {
  const q = decodeURIComponent(queryPermintaan(['bed', 'icu']));
  assert.match(q, /and=\(raw_text\.ilike\.\*bed\*,raw_text\.ilike\.\*icu\*\)/);
});
test('kelompokkan per sesi, buang duplikat dan yang tanpa sesi', () => {
  const m = kelompokkanPermintaan([
    { raw_text: 'bed', qty: 1, permintaan_rs: { sesi_id: 'a' } },
    { raw_text: 'bed', qty: 1, permintaan_rs: { sesi_id: 'a' } },
    { raw_text: 'bed', qty: 1, permintaan_rs: { sesi_id: null } },
  ]);
  assert.equal(m.size, 1);
  assert.equal(m.get('a').length, 1);
});
test('keyword untuk nama file', () => {
  assert.equal(keywordNamaFile(' ICU/tambahan '), '-ICU tambahan');
  assert.equal(keywordNamaFile('//'), '');
  assert.equal(keywordNamaFile(null), '');
});

test('frasaRe: persis vs mirip', async () => {
  const { frasaRe } = await import('./cari-permintaan.js');
  const re = frasaRe(['s', 'hook']);
  for (const x of ['S Hook', 's-hook', 'SHook besar']) assert.ok(re.test(x), x);
  for (const x of ['Serumen hook', 'graefe strabismus hook']) assert.ok(!re.test(x), x);
});
