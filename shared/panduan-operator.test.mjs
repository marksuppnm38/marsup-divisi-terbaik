// Jalankan: node --test shared/panduan-operator.test.mjs
// Memastikan SETIAP contoh di tab "Cara mencari" (cheat sheet) benar-benar menghasilkan apa yang tertulis di `jawab`,
// pada data contoh di panduan-operator.fixture.mjs. Kalau operator berubah, tes ini gagal -> perbarui contoh/panduan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PANDUAN_CARI } from './panduan-operator.js';
import { jalankan } from './panduan-operator.fixture.mjs';
import { cariSetMemuat } from '../app/pages/konversian/cari-diset.js';
import { bacaKetikan } from '../app/pages/konversian/search-operator.js';

const baris = PANDUAN_CARI.groups.flatMap(g => g.rows);

test('panduan: tiap grup berisi contoh, tiap contoh punya arti dan jawab', () => {
  assert.ok(PANDUAN_CARI.groups.length >= 3);
  for (const r of baris) {
    assert.ok(r.ketik && r.arti, `lengkapi: ${JSON.stringify(r)}`);
    assert.ok(Array.isArray(r.jawab) && r.jawab.length > 0, `jawab kosong untuk ${r.ketik}`);
  }
});

for (const r of baris) {
  test(`contoh panduan: ${r.ketik}`, async () => {
    assert.equal(bacaKetikan(r.ketik).valid, true, 'ketikan contoh harus sah');
    const hasil = await jalankan(r.ketik, cariSetMemuat);
    assert.deepEqual([...hasil].sort(), [...r.jawab].sort());
  });
}

test('panduan: contoh "tanpa kutip" memang memuat produk yang disebut di penjelasan frasa', async () => {
  const tanpaKutip = await jalankan('basic mayor', cariSetMemuat);
  const frasa = await jalankan('"basic mayor"', cariSetMemuat);
  assert.ok(tanpaKutip.includes('MAYOR BASIC INST S. 2'));
  assert.ok(!frasa.includes('MAYOR BASIC INST S. 2'));
});

test('panduan: peringatan "NON TIMBAL ikut terbuang" benar', async () => {
  assert.ok((await jalankan('skylar mayor', cariSetMemuat)).includes('SKYLAR MOT MAYOR NON TIMBAL--M'));
  assert.ok(!(await jalankan('skylar mayor -timbal', cariSetMemuat)).includes('SKYLAR MOT MAYOR NON TIMBAL--M'));
});

test('panduan: -diset: sendirian memang tidak sah (sesuai catatan)', () => {
  assert.equal(bacaKetikan('-diset:pediatric').valid, false);
  assert.equal(bacaKetikan('set -diset:pediatric').valid, true);
});
