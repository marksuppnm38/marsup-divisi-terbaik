// Tes fungsi murni shared/deploy-skew.js. Jalankan: node --test shared/deploy-skew.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { isChunkLoadError, isHashedAssetUrl, isFailedBuildAsset, canAutoReload } from './deploy-skew.js';

const ORIGIN = 'https://app.example.com';

test('isChunkLoadError mengenali pesan import() gagal dari tiap browser', () => {
  assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/chunks/a.js')), true);
  assert.equal(isChunkLoadError(new TypeError('error loading dynamically imported module')), true);
  assert.equal(isChunkLoadError(new TypeError('Importing a module script failed.')), true);
  assert.equal(isChunkLoadError(new Error('Cannot read properties of undefined')), false);
  assert.equal(isChunkLoadError(null), false);
});

test('isHashedAssetUrl hanya untuk /assets/ dan /chunks/ same-origin', () => {
  assert.equal(isHashedAssetUrl(`${ORIGIN}/assets/abc123.css`, ORIGIN), true);
  assert.equal(isHashedAssetUrl('/chunks/index-XYZ.js', ORIGIN), true);
  assert.equal(isHashedAssetUrl(`${ORIGIN}/pnm-universal.css?v=20261231c`, ORIGIN), false);
  assert.equal(isHashedAssetUrl('https://cdn.jsdelivr.net/assets/x.css', ORIGIN), false);
  assert.equal(isHashedAssetUrl('https://fonts.googleapis.com/css2?family=Inter', ORIGIN), false);
  assert.equal(isHashedAssetUrl('', ORIGIN), false);
});

test('isFailedBuildAsset: stylesheet/script milik build, bukan elemen lain', () => {
  assert.equal(isFailedBuildAsset({ tagName: 'LINK', rel: 'stylesheet', href: `${ORIGIN}/assets/a.css` }, ORIGIN), true);
  assert.equal(isFailedBuildAsset({ tagName: 'SCRIPT', src: `${ORIGIN}/chunks/a.js` }, ORIGIN), true);
  assert.equal(isFailedBuildAsset({ tagName: 'LINK', rel: 'icon', href: `${ORIGIN}/assets/a.png` }, ORIGIN), false);
  assert.equal(isFailedBuildAsset({ tagName: 'IMG', src: `${ORIGIN}/assets/a.png` }, ORIGIN), false);
  assert.equal(isFailedBuildAsset(null, ORIGIN), false);
});

test('canAutoReload: tahan kalau ada draft atau baru saja reload', () => {
  const now = 1_000_000;
  assert.equal(canAutoReload({ busy: false, lastReloadAt: 0, now }), true);
  assert.equal(canAutoReload({ busy: true, lastReloadAt: 0, now }), false);
  assert.equal(canAutoReload({ busy: false, lastReloadAt: now - 5_000, now }), false);
  assert.equal(canAutoReload({ busy: false, lastReloadAt: now - 120_000, now }), true);
});
