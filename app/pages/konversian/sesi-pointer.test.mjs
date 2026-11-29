// Tes logika murni pointer sesi Konversian (tanpa DOM). Jalankan: node --test app/pages/konversian/sesi-pointer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, cleanSesiId, createSesiPointer, bindSesiPointer, bisaDiResume, decideRestore, withSesiParam } from './sesi-pointer.js';
import { installSesiMachine } from './sesi-machine.js';

const UUID = '3f9c1a7e-5b2d-4c8a-9e61-0a7d2b4c8f10';

// Storage palsu mirip sessionStorage (cuma getItem/setItem/removeItem yang dipakai pointer).
function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
}
// Storage yang melempar di operasi tertentu (mode privat / kuota penuh / SecurityError).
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

// ── cleanSesiId ────────────────────────────────────────────────────────────

test('cleanSesiId: uuid dan id angka lolos, spasi pinggir dipangkas', () => {
  assert.equal(cleanSesiId(UUID), UUID);
  assert.equal(cleanSesiId('12345'), '12345');
  assert.equal(cleanSesiId('  ' + UUID + ' '), UUID);
});

test('cleanSesiId: bukan-string, kosong, kepanjangan, spasi/kontrol di dalam -> null', () => {
  for (const v of [undefined, null, {}, [], true, '', '   ', 'a b', 'a\tb', 'a\nb', 'a\u0000b', 'x'.repeat(129), NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(cleanSesiId(v), null, JSON.stringify(v));
  }
  assert.equal(cleanSesiId('x'.repeat(128)), 'x'.repeat(128));
});

test('cleanSesiId: id numerik (kolom bigint) diterima dan jadi string; angka tak waras ditolak', () => {
  assert.equal(cleanSesiId(12345), '12345');
  assert.equal(cleanSesiId(0), '0');
  assert.equal(cleanSesiId(Number.MAX_SAFE_INTEGER), String(Number.MAX_SAFE_INTEGER));
});

test('cleanSesiId: sengaja longgar soal karakter lain (link WhatsApp lama tetap kebuka)', () => {
  assert.equal(cleanSesiId('ses.2026_11~a'), 'ses.2026_11~a');
});

// ── createSesiPointer: write / read / clear ────────────────────────────────

test('write lalu read: id kembali untuk akun yang sama', () => {
  const st = fakeStorage();
  const p = createSesiPointer({ storage: st, getUid: akun('u1') });
  assert.equal(p.read(), null);
  assert.equal(p.write(UUID), true);
  assert.equal(p.read(), UUID);
  assert.ok(st._m.has(KEY));
});

test('clear: pointer hilang, dan aman dipanggil berulang / saat kosong', () => {
  const p = createSesiPointer({ storage: fakeStorage(), getUid: akun('u1') });
  p.clear();
  p.write(UUID);
  p.clear();
  p.clear();
  assert.equal(p.read(), null);
});

test('write menolak id tidak valid dan tidak menyentuh pointer yang sudah ada', () => {
  const p = createSesiPointer({ storage: fakeStorage(), getUid: akun('u1') });
  p.write(UUID);
  assert.equal(p.write(''), false);
  assert.equal(p.write('a b'), false);
  assert.equal(p.write(null), false);
  assert.equal(p.read(), UUID);
});

test('write menolak kalau uid akun belum diketahui (pointer tanpa pemilik tidak pernah disimpan)', () => {
  const st = fakeStorage();
  for (const getUid of [akun(null), akun(undefined), akun(''), undefined, () => { throw new Error('x'); }]) {
    const p = createSesiPointer({ storage: st, getUid });
    assert.equal(p.write(UUID), false);
  }
  assert.equal(st._m.size, 0);
});

// ── akun lain di tab yang sama ─────────────────────────────────────────────

test('pointer akun lain diabaikan DAN dibuang (logout dari modul lain, login akun B)', () => {
  const st = fakeStorage();
  createSesiPointer({ storage: st, getUid: akun('A') }).write(UUID);
  const sebagaiB = createSesiPointer({ storage: st, getUid: akun('B') });
  assert.equal(sebagaiB.read(), null);
  assert.equal(st._m.has(KEY), false, 'harus sudah dibuang, bukan cuma diabaikan');
  // dan akun A yang login lagi setelahnya juga tidak dapat apa-apa (sudah dibuang B)
  assert.equal(createSesiPointer({ storage: st, getUid: akun('A') }).read(), null);
});

test('uid belum diketahui saat read: null TAPI pointer tidak dibuang (mungkin cuma belum siap)', () => {
  const st = fakeStorage();
  createSesiPointer({ storage: st, getUid: akun('A') }).write(UUID);
  assert.equal(createSesiPointer({ storage: st, getUid: akun(null) }).read(), null);
  assert.equal(st._m.has(KEY), true);
  assert.equal(createSesiPointer({ storage: st, getUid: akun('A') }).read(), UUID);
});

// ── isi storage rusak / asing ──────────────────────────────────────────────

test('isi storage rusak: JSON jelek, versi asing, id/uid hilang, bukan objek -> null dan dibuang', () => {
  const bad = [
    '{bukan json',
    'null',
    '123',
    '"teks"',
    JSON.stringify({ v: 2, id: UUID, uid: 'u1' }),
    JSON.stringify({ v: 1, id: '', uid: 'u1' }),
    JSON.stringify({ v: 1, id: UUID }),
    JSON.stringify({ v: 1, id: UUID, uid: '' }),
    JSON.stringify({ v: 1, id: 'a b', uid: 'u1' }),
    JSON.stringify({ v: 1, id: true, uid: 'u1' }),
    JSON.stringify({ v: 1, id: { x: 1 }, uid: 'u1' }),
    JSON.stringify({ v: 1, id: -5, uid: 'u1' }),
  ];
  for (const raw of bad) {
    const st = fakeStorage({ [KEY]: raw });
    const p = createSesiPointer({ storage: st, getUid: akun('u1') });
    assert.equal(p.read(), null, raw);
    assert.equal(st._m.has(KEY), false, 'harus dibuang: ' + raw);
  }
});

// ── storage yang melempar ──────────────────────────────────────────────────

test('storage null / undefined: semua operasi aman (pointer = tidak ada)', () => {
  for (const storage of [null, undefined]) {
    const p = createSesiPointer({ storage, getUid: akun('u1') });
    assert.equal(p.read(), null);
    assert.equal(p.write(UUID), false);
    assert.doesNotThrow(() => p.clear());
  }
  assert.doesNotThrow(() => createSesiPointer());
});

test('getItem melempar: read() null, tidak melempar', () => {
  const p = createSesiPointer({ storage: brokenStorage(['get']), getUid: akun('u1') });
  assert.equal(p.read(), null);
});

test('setItem melempar (kuota / mode privat): write() false, tidak melempar', () => {
  const p = createSesiPointer({ storage: brokenStorage(['set']), getUid: akun('u1') });
  assert.equal(p.write(UUID), false);
});

test('removeItem melempar: clear() dan pembuangan di read() tidak melempar', () => {
  const st = brokenStorage(['remove']);
  const p = createSesiPointer({ storage: st, getUid: akun('u1') });
  assert.doesNotThrow(() => p.clear());
  st.setItem(KEY, '{rusak');
  assert.equal(p.read(), null);
});

test('semua operasi melempar sekaligus: tetap tidak ada yang melempar', () => {
  const p = createSesiPointer({ storage: brokenStorage(['get', 'set', 'remove']), getUid: akun('u1') });
  assert.equal(p.read(), null);
  assert.equal(p.write(UUID), false);
  assert.doesNotThrow(() => p.clear());
});

// ── decideRestore ──────────────────────────────────────────────────────────

test('decideRestore: tidak ada apa-apa -> tidak ada yang di-restore', () => {
  assert.deepEqual(decideRestore({}), { id: null, source: null, stayOnSub: false });
  assert.deepEqual(decideRestore(), { id: null, source: null, stayOnSub: false });
  assert.deepEqual(decideRestore({ urlSesi: null, storedSesi: null, initialSub: 'cari' }), { id: null, source: null, stayOnSub: false });
});

test('decideRestore: ?sesi= di URL menang atas pointer', () => {
  const r = decideRestore({ urlSesi: 'DARI-URL', storedSesi: 'DARI-POINTER', initialSub: 'cari' });
  assert.deepEqual(r, { id: 'DARI-URL', source: 'url', stayOnSub: true });
});

test('decideRestore: tanpa URL, pointer dipakai dan selalu tetap di sub (diam-diam)', () => {
  assert.deepEqual(decideRestore({ storedSesi: UUID, initialSub: 'cari' }), { id: UUID, source: 'pointer', stayOnSub: true });
  assert.deepEqual(decideRestore({ storedSesi: UUID, initialSub: 'dictionary' }), { id: UUID, source: 'pointer', stayOnSub: true });
  // URL polos tanpa sub pun: pointer tidak boleh melempar user ke tab sesi
  assert.deepEqual(decideRestore({ storedSesi: UUID, initialSub: null }), { id: UUID, source: 'pointer', stayOnSub: true });
  assert.deepEqual(decideRestore({ storedSesi: UUID, initialSub: undefined }), { id: UUID, source: 'pointer', stayOnSub: true });
});

test('decideRestore: URL dengan sub -> tetap di sub itu; URL polos -> perilaku lama (stayOnSub false)', () => {
  assert.equal(decideRestore({ urlSesi: UUID, initialSub: 'cari' }).stayOnSub, true);
  assert.equal(decideRestore({ urlSesi: UUID, initialSub: 'riwayat' }).stayOnSub, true);
  assert.equal(decideRestore({ urlSesi: UUID, initialSub: null }).stayOnSub, false);
  assert.equal(decideRestore({ urlSesi: UUID, initialSub: undefined }).stayOnSub, false);
  assert.equal(decideRestore({ urlSesi: UUID, initialSub: '' }).stayOnSub, false);
});

test('decideRestore: id aneh di URL diabaikan, jatuh ke pointer; keduanya aneh -> kosong', () => {
  assert.deepEqual(
    decideRestore({ urlSesi: 'a b', storedSesi: UUID, initialSub: 'cari' }),
    { id: UUID, source: 'pointer', stayOnSub: true },
  );
  assert.deepEqual(decideRestore({ urlSesi: '', storedSesi: '   ', initialSub: 'cari' }), { id: null, source: null, stayOnSub: false });
  assert.deepEqual(decideRestore({ urlSesi: true, storedSesi: {}, initialSub: 'cari' }), { id: null, source: null, stayOnSub: false });
  assert.deepEqual(decideRestore({ urlSesi: 'x'.repeat(500), initialSub: 'cari' }), { id: null, source: null, stayOnSub: false });
});

test('decideRestore: id di-trim', () => {
  assert.equal(decideRestore({ urlSesi: '  ' + UUID + '  ' }).id, UUID);
  assert.equal(decideRestore({ storedSesi: ' ' + UUID }).id, UUID);
});

// ── withSesiParam ──────────────────────────────────────────────────────────

test('withSesiParam: tambah ke query kosong', () => {
  assert.equal(withSesiParam('', UUID), '?sesi=' + UUID);
  assert.equal(withSesiParam(undefined, UUID), '?sesi=' + UUID);
});

test('withSesiParam: ganti id lama, param lain tetap', () => {
  assert.equal(withSesiParam('?sesi=LAMA', 'BARU'), '?sesi=BARU');
  assert.equal(withSesiParam('?resume=1&sesi=LAMA&refreshed=K1', 'BARU'), '?resume=1&sesi=BARU&refreshed=K1');
});

test('withSesiParam: tambah di ujung kalau param lain sudah ada', () => {
  assert.equal(withSesiParam('?resume=1', 'S1'), '?resume=1&sesi=S1');
});

test('withSesiParam: buang sesi (null / tidak valid), param lain tetap, query kosong jadi string kosong', () => {
  assert.equal(withSesiParam('?sesi=S1', null), '');
  assert.equal(withSesiParam('?sesi=S1', undefined), '');
  assert.equal(withSesiParam('?sesi=S1&resume=1', null), '?resume=1');
  assert.equal(withSesiParam('?sesi=S1', 'a b'), '');
});

test('withSesiParam: tidak ada yang berubah -> string asli dikembalikan APA ADANYA (tanpa menulis ulang)', () => {
  assert.equal(withSesiParam('?sesi=S1', 'S1'), '?sesi=S1');
  assert.equal(withSesiParam('?resume=1&sesi=S1', 'S1'), '?resume=1&sesi=S1');
  assert.equal(withSesiParam('', null), '');
  const tidakAdaSesi = '?a=b+c&x=%20y';
  assert.equal(withSesiParam(tidakAdaSesi, null), tidakAdaSesi, 'param lain tidak boleh ke-encode ulang kalau tidak perlu');
});

test('withSesiParam: ?sesi= ganda dirapikan jadi satu', () => {
  assert.equal(withSesiParam('?sesi=A&sesi=B', 'A'), '?sesi=A');
  assert.equal(withSesiParam('?sesi=A&sesi=B', null), '');
});

test('withSesiParam: id dengan karakter khusus di-encode, bisa dibaca balik utuh', () => {
  const id = 'a&b=c';
  const out = withSesiParam('', id);
  assert.equal(new URLSearchParams(out).get('sesi'), id);
  assert.equal(new URLSearchParams(out).size, 1, 'tidak boleh menyelipkan param tambahan');
});

test('withSesiParam: hanya query, tidak menyentuh hash (pemanggil menempelkan path + hash sendiri)', () => {
  const out = withSesiParam('?resume=1', 'S1');
  assert.ok(!out.includes('#'));
});

// ── bisaDiResume ───────────────────────────────────────────────────────────

test('bisaDiResume: hanya sesi yang ada DAN berjalan (status kosong dihitung berjalan, sama dengan mesin sesi)', () => {
  assert.equal(bisaDiResume({ id: 'a', status: 'berjalan' }), true);
  assert.equal(bisaDiResume({ id: 'a' }), true);
  assert.equal(bisaDiResume({ id: 'a', status: null }), true);
  assert.equal(bisaDiResume({ id: 'a', status: 'selesai' }), false);
  assert.equal(bisaDiResume({ id: 'a', status: 'apa-saja-selain-berjalan' }), false);
  assert.equal(bisaDiResume(undefined), false, 'baris tidak ada (dihapus / RLS menolak)');
  assert.equal(bisaDiResume(null), false);
});

// ── bindSesiPointer + mesin sesi ASLI ──────────────────────────────────────
// Yang dites di sini kode produksi (installSesiMachine dari sesi-machine.js), bukan tiruan; stub S cuma
// berisi yang disentuh detach() (pembersih layar).
function bikinMesin() {
  const S = {
    inpRs: { value: 'RS lama' }, inpSales: { value: 'Sales lama' }, inpMarsup: { value: 'PIC lama' },
    picLogin: null, lastResults: [], produkLookup: new Map(), clipboard: [{ x: 1 }],
    updateClipboard() {}, renderResults() {}, setClipHeaderCollapsed() {}, updateClipHeaderCompact() {},
    renderButuhBantuanBtn() {}, setSesiSavedStatus() {}, resetChecklistUI() {},
  };
  return { S, sesi: installSesiMachine(S) };
}
function bikinPasangan({ uid = 'u1', storage = fakeStorage() } = {}) {
  const { S, sesi } = bikinMesin();
  const pointer = createSesiPointer({ storage, getUid: akun(uid) });
  let sync = 0;
  bindSesiPointer(sesi, pointer, () => { sync++; });
  return { S, sesi, pointer, storage, syncCount: () => sync };
}

test('bind: create (idle->creating->active) menulis pointer HANYA setelah active, bukan saat creating', async () => {
  const { sesi, pointer, syncCount } = bikinPasangan();
  let lepas;
  const tunggu = new Promise((r) => { lepas = r; });
  const p = sesi.ensure(async () => { await tunggu; return { id: 'S1', status: 'berjalan' }; });
  assert.equal(sesi.phase, 'creating');
  assert.equal(pointer.read(), null, 'belum ada id, belum boleh ada pointer');
  assert.equal(syncCount(), 0, 'creating tidak memicu sinkron URL');
  lepas();
  await p;
  assert.equal(sesi.phase, 'active');
  assert.equal(pointer.read(), 'S1');
  assert.equal(syncCount(), 1);
});

test('bind: create gagal (balik idle) -> tidak ada pointer yang tertulis', async () => {
  const { sesi, pointer } = bikinPasangan();
  await assert.rejects(sesi.ensure(async () => { throw new Error('POST gagal'); }), /POST gagal/);
  assert.equal(sesi.phase, 'idle');
  assert.equal(pointer.read(), null);
});

test('bind: attach sesi berjalan -> pointer; attach sesi lain -> pointer diganti', () => {
  const { sesi, pointer } = bikinPasangan();
  sesi.attach({ id: 'A', status: 'berjalan' });
  assert.equal(pointer.read(), 'A');
  sesi.attach({ id: 'B', status: 'berjalan' });
  assert.equal(pointer.read(), 'B');
});

test('bind: attach sesi yang sudah selesai (link WhatsApp lama) -> fase closed -> pointer dibuang', () => {
  const { sesi, pointer } = bikinPasangan();
  sesi.attach({ id: 'A', status: 'berjalan' });
  sesi.attach({ id: 'B', status: 'selesai' });
  assert.equal(sesi.phase, 'closed');
  assert.equal(pointer.read(), null);
});

test('bind: Record / ditutup rekan (active -> closed) membuang pointer, sesi tetap kepegang buat Export', () => {
  const { sesi, pointer } = bikinPasangan();
  sesi.attach({ id: 'A', status: 'berjalan' });
  sesi.close('record');
  assert.equal(sesi.phase, 'closed');
  assert.equal(sesi.id, 'A', 'closed SENGAJA masih memegang id (nomor -REVx)');
  assert.equal(pointer.read(), null);
});

test('bind: Sesi Baru / Keluar / Selesaikan / Hapus (detach -> idle) membuang pointer dan memicu sinkron URL', () => {
  const { sesi, pointer, syncCount } = bikinPasangan();
  sesi.attach({ id: 'A', status: 'berjalan' });
  const sebelum = syncCount();
  sesi.detach('sesi-baru');
  assert.equal(sesi.phase, 'idle');
  assert.equal(pointer.read(), null);
  assert.equal(syncCount(), sebelum + 1);
});

test('bind: PINDAH MODUL tidak menyentuh pointer; mount berikutnya (mesin BARU) masih menemukannya', () => {
  const storage = fakeStorage();
  const lama = bikinPasangan({ storage });
  lama.sesi.attach({ id: 'A', status: 'berjalan' });
  // unmount() tidak memanggil detach(): mesin lama cuma dibuang. Mount baru = mesin baru + bind baru.
  const baru = bikinPasangan({ storage });
  assert.equal(baru.sesi.phase, 'idle');
  assert.equal(baru.pointer.read(), 'A', 'install + bind di mount segar tidak boleh menghapus pointer');
  assert.equal(baru.syncCount(), 0, 'dan tidak ada transisi palsu yang memicu sinkron URL');
});

test('bind: setelah resume berhasil, pointer sama ditulis ulang (attach lagi sesi yang sama) tanpa efek samping', () => {
  const storage = fakeStorage();
  bikinPasangan({ storage }).sesi.attach({ id: 'A', status: 'berjalan' });
  const baru = bikinPasangan({ storage });
  baru.sesi.attach({ id: 'A', status: 'berjalan' }); // yang dilakukan openSesi({restore}) saat resume
  assert.equal(baru.pointer.read(), 'A');
});

test('bind: uid akun belum diketahui -> tidak ada pointer yang tertulis walau sesi active', () => {
  const { sesi, storage } = bikinPasangan({ uid: null });
  sesi.attach({ id: 'A', status: 'berjalan' });
  assert.equal(storage._m.size, 0);
});

test('bind: storage melempar -> transisi sesi tetap jalan normal (pointer cuma bonus)', () => {
  const { sesi } = bikinPasangan({ storage: brokenStorage(['get', 'set', 'remove']) });
  assert.doesNotThrow(() => {
    sesi.attach({ id: 'A', status: 'berjalan' });
    sesi.close('record');
    sesi.detach('x');
  });
  assert.equal(sesi.phase, 'idle');
});

test('bind: tanpa callback onChange tetap aman', () => {
  const { sesi } = bikinMesin();
  const pointer = createSesiPointer({ storage: fakeStorage(), getUid: akun('u1') });
  bindSesiPointer(sesi, pointer);
  assert.doesNotThrow(() => sesi.attach({ id: 'A', status: 'berjalan' }));
  assert.equal(pointer.read(), 'A');
});

test('bind: server mengembalikan id ANGKA (bigint) -> pointer tetap tertulis dan terbaca sebagai string', () => {
  const { sesi, pointer } = bikinPasangan();
  sesi.attach({ id: 987, status: 'berjalan' });
  assert.equal(sesi.id, 987, 'mesin memegang angka apa adanya');
  assert.equal(pointer.read(), '987', 'pointer menyimpan string; openSesi memakainya lewat encodeURIComponent');
});

test('bind: id angka lewat create() (ensure) juga tertulis', async () => {
  const { sesi, pointer } = bikinPasangan();
  await sesi.ensure(async () => ({ id: 55, status: 'berjalan' }));
  assert.equal(pointer.read(), '55');
});
