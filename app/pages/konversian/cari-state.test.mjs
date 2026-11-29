// Tes logika murni state pencarian Konversian (tanpa DOM). Jalankan: node --test app/pages/konversian/cari-state.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, MAX_Q, MAX_BRAND, MAX_PAGE, TTL_MS, cleanQ, cleanState, createCariState } from './cari-state.js';

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
}
function brokenStorage(which) {
  const boom = () => { throw new Error('storage rusak'); };
  const base = fakeStorage();
  return {
    getItem: which.includes('get') ? boom : base.getItem,
    setItem: which.includes('set') ? boom : base.setItem,
    removeItem: which.includes('remove') ? boom : base.removeItem,
  };
}
const akun = (uid) => () => uid;
const penuh = { q: 'diset:metzen -diset:pediatric', tipe: 'SET', akd: true, verif: true, link: true, ready: true, swasta: true, brand: 'ONEMED', urut: 'harga_asc', pagu: 150000000, hal: 3 };

// ── cleanQ / cleanState ────────────────────────────────────────────────────

test('cleanQ: ketikan operator apa adanya (: - | " spasi), kontrol jadi spasi, dipangkas', () => {
  assert.equal(cleanQ('diset:RB-GUN-A -diset:"mayo straight"'), 'diset:RB-GUN-A -diset:"mayo straight"');
  assert.equal(cleanQ('  basi\u0000c\nmayor  '), 'basi c mayor');
});

test('cleanQ: bukan string / kosong -> null; kepanjangan dipotong ke MAX_Q', () => {
  for (const v of [undefined, null, 5, {}, [], true, '', '   ', '\u0000\u0001']) assert.equal(cleanQ(v), null);
  assert.equal(cleanQ('a'.repeat(MAX_Q + 500)).length, MAX_Q);
});

test('cleanState: state penuh yang sah lolos persis', () => {
  assert.deepEqual(cleanState(penuh), penuh);
});

test('cleanState: tanpa q / bukan objek -> null', () => {
  for (const v of [null, undefined, 'x', 5, [], [penuh], {}, { ...penuh, q: '' }, { ...penuh, q: 7 }]) assert.equal(cleanState(v), null);
});

test('cleanState: JSON / HTML / skrip di q tetap STRING biasa (tidak di-parse, tidak dieksekusi)', () => {
  const jahat = ['{"must":[[{"w":"x"}]],"not":[]}', '<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', "'; drop table produk;--", '{{constructor.constructor("x")()}}', '__proto__'];
  for (const q of jahat) {
    const s = cleanState({ q });
    assert.equal(typeof s.q, 'string');
    assert.equal(s.q, q.slice(0, MAX_Q));
  }
});

test('cleanState: field lain di-whitelist; nilai asing jatuh ke default, q tetap selamat', () => {
  const s = cleanState({
    q: 'bedah', tipe: 'DROP', akd: 'true', verif: 1, link: {}, ready: [], swasta: 'yes',
    brand: { $ne: 1 }, urut: 'harga; drop', pagu: '1e99', hal: '2; x', extra: { __proto__: { admin: true } },
  });
  assert.deepEqual(s, { q: 'bedah', tipe: null, akd: false, verif: false, link: false, ready: false, swasta: false, brand: null, urut: 'relevance', pagu: null, hal: 1 });
  assert.equal(Object.prototype.hasOwnProperty.call(s, 'extra'), false);
});

test('cleanState: pagu & hal dibatasi (negatif, nol, NaN, Infinity, terlalu besar, desimal)', () => {
  for (const pagu of [-1, 0, NaN, Infinity, 1e14, 'abc', null, true, [], [5]]) assert.equal(cleanState({ q: 'a', pagu }).pagu, null, String(pagu));
  assert.equal(cleanState({ q: 'a', pagu: 1500000.4 }).pagu, 1500000);
  for (const hal of [0, -3, 1.5, NaN, MAX_PAGE + 1, '2', null, {}]) assert.equal(cleanState({ q: 'a', hal }).hal, 1, String(hal));
  assert.equal(cleanState({ q: 'a', hal: MAX_PAGE }).hal, MAX_PAGE);
});

test('cleanState: brand dipotong ke MAX_BRAND dan dibersihkan', () => {
  assert.equal(cleanState({ q: 'a', brand: 'B'.repeat(500) }).brand.length, MAX_BRAND);
  assert.equal(cleanState({ q: 'a', brand: '  \n ' }).brand, null);
});

// ── createCariState ────────────────────────────────────────────────────────

test('write lalu read: state kembali utuh untuk akun yang sama', () => {
  const st = fakeStorage();
  const c = createCariState({ storage: st, getUid: akun('u1') });
  assert.equal(c.write(penuh), true);
  assert.deepEqual(c.read(), penuh);
});

test('read: tab/mount baru dengan objek createCariState baru tetap menemukan (F5)', () => {
  const st = fakeStorage();
  createCariState({ storage: st, getUid: akun('u1') }).write(penuh);
  assert.deepEqual(createCariState({ storage: st, getUid: akun('u1') }).read(), penuh);
});

test('read: akun lain -> null dan dibuang (tidak diwarisi)', () => {
  const st = fakeStorage();
  createCariState({ storage: st, getUid: akun('u1') }).write(penuh);
  assert.equal(createCariState({ storage: st, getUid: akun('u2') }).read(), null);
  assert.equal(st._m.has(KEY), false);
});

test('read: uid belum diketahui -> null tapi TIDAK dibuang', () => {
  const st = fakeStorage();
  createCariState({ storage: st, getUid: akun('u1') }).write(penuh);
  assert.equal(createCariState({ storage: st, getUid: akun(null) }).read(), null);
  assert.equal(st._m.has(KEY), true);
});

test('read: basi (> TTL) dibuang; tepat di batas masih hidup; jam melompat mundur jauh dibuang', () => {
  const st = fakeStorage();
  let t = 1_000_000;
  const c = createCariState({ storage: st, getUid: akun('u1'), now: () => t });
  c.write(penuh);
  t += TTL_MS;
  assert.deepEqual(c.read(), penuh);
  t += 1;
  assert.equal(c.read(), null);
  assert.equal(st._m.has(KEY), false);
  c.write(penuh); // ts = t sekarang
  t -= 3_600_000; // jam sistem mundur 1 jam
  assert.equal(c.read(), null);
});

test('read: isi storage rusak / versi asing / diedit jahat -> null dan dibuang', () => {
  const kasus = [
    'bukan json', '', 'null', '[]', '5',
    JSON.stringify({ v: 99, uid: 'u1', ts: 1, s: penuh }),
    JSON.stringify({ v: 1, uid: '', ts: 1, s: penuh }),
    JSON.stringify({ v: 1, uid: 'u1', ts: 'kemarin', s: penuh }),
    JSON.stringify({ v: 1, uid: 'u1', ts: 1, s: { q: '' } }),
    JSON.stringify({ v: 1, uid: 'u1', ts: 1, s: 'string' }),
  ];
  for (const raw of kasus) {
    const st = fakeStorage({ [KEY]: raw });
    assert.equal(createCariState({ storage: st, getUid: akun('u1'), now: () => 1 }).read(), null, raw);
    assert.equal(st._m.has(KEY), false, raw);
  }
});

test('read: field jahat di storage disaring oleh cleanState, bukan dipercaya', () => {
  const st = fakeStorage({ [KEY]: JSON.stringify({ v: 1, uid: 'u1', ts: 1, s: { q: '<b>x</b>', urut: 'harga; drop', tipe: 'X', hal: 1e9, pagu: 1e30 } }) });
  const s = createCariState({ storage: st, getUid: akun('u1'), now: () => 1 }).read();
  assert.deepEqual(s, { q: '<b>x</b>', tipe: null, akd: false, verif: false, link: false, ready: false, swasta: false, brand: null, urut: 'relevance', pagu: null, hal: 1 });
});

test('write tanpa q (kotak cari dikosongkan) membuang state dan balikin false', () => {
  const st = fakeStorage();
  const c = createCariState({ storage: st, getUid: akun('u1') });
  c.write(penuh);
  assert.equal(c.write({ ...penuh, q: '   ' }), false);
  assert.equal(st._m.has(KEY), false);
  assert.equal(c.read(), null);
});

test('write: tanpa uid / tanpa storage -> false, tidak melempar', () => {
  assert.equal(createCariState({ storage: fakeStorage(), getUid: akun(null) }).write(penuh), false);
  assert.equal(createCariState({ storage: null, getUid: akun('u1') }).write(penuh), false);
  assert.equal(createCariState({ storage: fakeStorage(), getUid: () => { throw new Error('x'); } }).write(penuh), false);
});

test('write: state sama berturut-turut tidak menulis ulang storage (aman dipanggil tiap render)', () => {
  const st = fakeStorage();
  let n = 0;
  const asli = st.setItem;
  st.setItem = (k, v) => { n++; asli(k, v); };
  const c = createCariState({ storage: st, getUid: akun('u1') });
  c.write(penuh); c.write(penuh); c.write({ ...penuh });
  assert.equal(n, 1);
  c.write({ ...penuh, hal: 4 });
  assert.equal(n, 2);
});

test('storage yang melempar di get/set/remove tidak pernah melempar keluar', () => {
  const c1 = createCariState({ storage: brokenStorage(['get']), getUid: akun('u1') });
  assert.equal(c1.read(), null);
  const c2 = createCariState({ storage: brokenStorage(['set']), getUid: akun('u1') });
  assert.equal(c2.write(penuh), false);
  const c3 = createCariState({ storage: brokenStorage(['remove']), getUid: akun('u1') });
  assert.doesNotThrow(() => c3.clear());
  assert.doesNotThrow(() => c3.write({ q: '' }));
});

test('clear membuang state', () => {
  const st = fakeStorage();
  const c = createCariState({ storage: st, getUid: akun('u1') });
  c.write(penuh); c.clear();
  assert.equal(c.read(), null);
  c.write(penuh); // setelah clear, tulis yang sama harus benar-benar menulis lagi
  assert.deepEqual(c.read(), penuh);
});
