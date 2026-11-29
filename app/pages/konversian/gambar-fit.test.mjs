// Jalankan: node --test app/pages/konversian/gambar-fit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitGambar, isLowRes, STAGE_MIN_PX, MAX_UPSCALE, LOW_RES_PX } from './gambar-fit.js';

test('gambar besar: tidak diperbesar, tidak ditandai rendah', () => {
  const r = fitGambar(900, 600);
  assert.equal(r.upscaled, false);
  assert.equal(r.scale, 1);
  assert.equal(r.lowRes, false);
  assert.equal(r.label, '900 × 600 px');
});

test('gambar kecil: diperbesar sampai sisi terpanjang = panggung minimum, rasio tetap', () => {
  const r = fitGambar(160, 80); // 2:1
  assert.equal(r.scale, 2);
  assert.equal(r.width, 320);
  assert.equal(r.height, 160);
  assert.equal(r.upscaled, true);
  assert.equal(r.lowRes, true);
});

test('gambar sangat kecil: pembesaran dibatasi MAX_UPSCALE', () => {
  const r = fitGambar(40, 40);
  assert.equal(r.scale, MAX_UPSCALE);
  assert.equal(r.width, 120);
  assert.equal(r.height, 120);
});

test('di antara panggung minimum dan batas resolusi rendah: tidak diperbesar tapi tetap ditandai rendah', () => {
  const r = fitGambar(350, 350);
  assert.equal(r.upscaled, false);
  assert.equal(r.lowRes, true);
  assert.ok(350 >= STAGE_MIN_PX && 350 < LOW_RES_PX);
});

test('tepat di batas: LOW_RES_PX sendiri bukan rendah', () => {
  assert.equal(isLowRes(LOW_RES_PX, 100), false);
  assert.equal(isLowRes(LOW_RES_PX - 1, 100), true);
});

test('dimensi tidak valid: tidak menuduh rendah, tidak mengatur ukuran', () => {
  for (const [w, h] of [[0, 0], [NaN, 10], [undefined, undefined], [-5, 10]]) {
    const r = fitGambar(w, h);
    assert.equal(r.width, null);
    assert.equal(r.height, null);
    assert.equal(r.lowRes, false);
    assert.equal(isLowRes(w, h), false);
  }
});

test('contoh nyata: 180×180 -> tampil 320×320, resolusi rendah', () => {
  const r = fitGambar(180, 180);
  assert.deepEqual([r.width, r.height, r.lowRes, r.upscaled], [320, 320, true, true]);
});
