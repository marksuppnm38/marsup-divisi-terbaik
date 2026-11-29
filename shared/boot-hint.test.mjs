// Tes shared/boot-hint.js (KODE ASLI, dijalankan lewat node:vm dengan document palsu).
// Jalankan: node --test shared/boot-hint.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('./boot-hint.js', import.meta.url), 'utf8');

function jalankan(cookie) {
  const doc = { documentElement: { dataset: {} } };
  if (cookie instanceof Error) {
    Object.defineProperty(doc, 'cookie', { get() { throw cookie; } });
  } else {
    doc.cookie = cookie;
  }
  const win = {};
  vm.runInNewContext(SRC, { document: doc, window: win });
  return { auth: doc.documentElement.dataset.auth, api: win.__pnmBootHint };
}

test('tanpa cookie sama sekali -> guest', () => {
  assert.equal(jalankan('').auth, 'guest');
});

test('cookie sesi ada -> checking', () => {
  assert.equal(jalankan('pnm_auth_session=abc').auth, 'checking');
});

test('nilai cookie sesi kosong -> guest (bentuk sisa removeCookie)', () => {
  assert.equal(jalankan('pnm_auth_session=').auth, 'guest');
  assert.equal(jalankan('pnm_auth_session=   ').auth, 'guest');
});

test('nama yang hanya mirip tidak boleh cocok', () => {
  assert.equal(jalankan('pnm_auth_session_x=1').auth, 'guest');
  assert.equal(jalankan('x_pnm_auth_session=1').auth, 'guest');
  assert.equal(jalankan('pnm_auth_sessio=1').auth, 'guest');
});

test('banyak cookie campur: ketemu di awal, tengah, akhir', () => {
  assert.equal(jalankan('a=1; pnm_auth_session=zzz; b=2').auth, 'checking');
  assert.equal(jalankan('pnm_auth_session=zzz; b=2').auth, 'checking');
  assert.equal(jalankan('a=1; b=2; pnm_auth_session=zzz').auth, 'checking');
  assert.equal(jalankan('a=1; b=2; pnm_auth_session_x=1; c=').auth, 'guest');
});

test('nilai ter-encode (JSON sesi lewat encodeURIComponent) -> checking', () => {
  const v = encodeURIComponent(JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', user: { id: '1' } }));
  assert.equal(jalankan('pnm_auth_session=' + v).auth, 'checking');
});

test('nilai mengandung "=" tetap dibaca dari "=" pertama', () => {
  assert.equal(jalankan('pnm_auth_session=a=b==').auth, 'checking');
});

test('document.cookie melempar -> guest, tanpa error keluar', () => {
  assert.equal(jalankan(new Error('SecurityError')).auth, 'guest');
});

test('cookie bukan string -> guest', () => {
  const { api } = jalankan('');
  assert.equal(api.bacaStatusBoot(undefined), 'guest');
  assert.equal(api.bacaStatusBoot(null), 'guest');
  assert.equal(api.bacaStatusBoot(123), 'guest');
});

test('bacaStatusBoot diekspos lewat window.__pnmBootHint dan konsisten dengan atribut', () => {
  const { auth, api } = jalankan('pnm_auth_session=abc');
  assert.equal(typeof api.bacaStatusBoot, 'function');
  assert.equal(api.bacaStatusBoot('pnm_auth_session=abc'), auth);
});
