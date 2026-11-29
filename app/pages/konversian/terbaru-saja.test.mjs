// Tes pembatalan pencarian lama. Jalankan: node --test app/pages/konversian/terbaru-saja.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerbaruSaja, isAbort } from './terbaru-saja.js';

test('mulai() pertama: signal belum aborted', () => {
  const t = createTerbaruSaja();
  assert.equal(t.mulai().aborted, false);
});

test('mulai() berikutnya membatalkan signal sebelumnya, yang baru tetap hidup', () => {
  const t = createTerbaruSaja();
  const a = t.mulai(), b = t.mulai(), c = t.mulai();
  assert.equal(a.aborted, true);
  assert.equal(b.aborted, true);
  assert.equal(c.aborted, false);
});

test('batalkan() membatalkan yang sedang jalan; aman dipanggil berulang / sebelum mulai', () => {
  const t = createTerbaruSaja();
  assert.doesNotThrow(() => t.batalkan());
  const a = t.mulai();
  t.batalkan(); t.batalkan();
  assert.equal(a.aborted, true);
  assert.equal(t.mulai().aborted, false); // setelah batalkan(), mulai() lagi normal
});

test('fetch yang dibatalkan melempar error yang dikenali isAbort()', async () => {
  const t = createTerbaruSaja();
  const sig = t.mulai();
  const request = new Promise((_, reject) => sig.addEventListener('abort', () => reject(sig.reason)));
  t.mulai();
  await assert.rejects(request, (err) => isAbort(err));
});

test('isAbort: AbortError / kode 20 ya; error biasa & nilai aneh tidak', () => {
  assert.equal(isAbort(Object.assign(new Error('x'), { name: 'AbortError' })), true);
  assert.equal(isAbort({ code: 20 }), true);
  for (const v of [new Error('Gagal'), new TypeError('Failed to fetch'), { name: 'TimeoutError' }, null, undefined, 'AbortError', 20, {}]) assert.equal(isAbort(v), false, String(v));
});
