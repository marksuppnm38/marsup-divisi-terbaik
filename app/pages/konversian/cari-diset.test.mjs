// Jalankan: node --test app/pages/konversian/cari-diset.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { nilaiSet } from './set-mirip.js';
import { cariSetMemuat, gabungSet, MAKS_ITEM } from './cari-diset.js';

// ── database palsu ──
const PRODUK = [
  { id: 1, kode_produk: 'RB-GUN-A', nama_produk: 'GUNTING METZENBAUM', tipe: 'INSTRUMENT' },
  { id: 2, kode_produk: 'RB-GUN-B', nama_produk: 'GUNTING MAYO', tipe: 'INSTRUMENT' },
  { id: 3, kode_produk: 'RB-PEN-C', nama_produk: 'PINSET PEDIATRIC', tipe: 'INSTRUMENT' },
  { id: 10, kode_produk: 'SET-1', nama_produk: 'SET BEDAH MAYOR', tipe: 'SET' },
  { id: 11, kode_produk: 'SET-2', nama_produk: 'SET BEDAH ANAK', tipe: 'SET' },
  { id: 12, kode_produk: 'SET-3', nama_produk: 'SET GUNTING', tipe: 'SET' }
];
const LINKS = [
  { set_id: 10, produk_id: 1, qty: 2 }, { set_id: 10, produk_id: 2, qty: 1 },
  { set_id: 11, produk_id: 1, qty: 1 }, { set_id: 11, produk_id: 3, qty: 1 },
  { set_id: 12, produk_id: 2, qty: 4 }
];
const kataDari = (q) => q.must.flat().map(u => u.w.toLowerCase());

function dbPalsu() {
  const panggilan = [];
  const rpc = async (fn, params) => {
    panggilan.push([fn, params]);
    const { must, not } = params.p_query;
    const rows = PRODUK.filter(p => {
      if (params.p_tipe && p.tipe !== params.p_tipe) return false;
      const teks = `${p.kode_produk} ${p.nama_produk}`.toLowerCase();
      // tiap klausa DAN, isinya ATAU (substring, cukup untuk tes)
      return must.every(k => k.some(u => teks.includes(u.w.toLowerCase())))
        && !not.some(u => teks.includes(u.w.toLowerCase()));
    });
    return { data: rows, error: null };
  };
  const rest = async (path) => {
    panggilan.push(['rest', path]);
    const [tabel, qs] = path.split('?');
    const inVal = (key) => { const m = new RegExp(`${key}=in\\.\\((.*?)\\)&`).exec(qs + '&'); return m ? m[1].split(',').map(v => v.replace(/"/g, '')) : []; };
    if (tabel === 'produk' && qs.startsWith('kode_produk=in')) return PRODUK.filter(p => inVal('kode_produk').includes(p.kode_produk)).map(({ id, kode_produk }) => ({ id, kode_produk }));
    if (tabel === 'produk' && qs.startsWith('id=in')) return PRODUK.filter(p => inVal('id').includes(String(p.id))).map(({ id, kode_produk }) => ({ id, kode_produk }));
    if (tabel === 'produk_set_item') return LINKS.filter(l => inVal('produk_id').includes(String(l.produk_id)));
    throw new Error('path tak dikenal: ' + path);
  };
  return { rpc, rest, panggilan };
}
const op = (diset, extra = {}) => ({ diset: diset.map(teks => ({ teks })), notDiset: [], json: { must: [], not: [] }, ...extra });
const kodeHasil = (r) => r.data.map(x => x.kode_produk);

test('satu produk -> semua set yang memuatnya, urut total qty', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['gunting metz']), { rpc, rest }); // substring "gunting metz" -> hanya metzenbaum
  assert.equal(r.error, null);
  assert.deepEqual(kodeHasil(r), ['SET-1', 'SET-2']);
  assert.equal(r.data[0]._diset[0].qty, 2);
});

test('hasil memakai kolom baris set asli + info isi di _diset', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['RB-GUN-B']), { rpc, rest });
  assert.deepEqual(kodeHasil(r), ['SET-3', 'SET-1']); // qty 4 dulu, lalu 1
  assert.equal(r.data[0].nama_produk, 'SET GUNTING');
  assert.deepEqual(r.data[0]._diset[0].itemKode, ['RB-GUN-B']);
});

test('dua syarat diset: = irisan (set harus memuat keduanya)', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['RB-GUN-A', 'RB-GUN-B']), { rpc, rest });
  assert.deepEqual(kodeHasil(r), ['SET-1']);
  assert.equal(r.data[0]._diset.length, 2);
});

test('-diset: membuang set yang memuat produk itu', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['RB-GUN-A'], { notDiset: [{ teks: 'RB-PEN-C' }] }), { rpc, rest });
  assert.deepEqual(kodeHasil(r), ['SET-1']); // SET-2 memuat pinset pediatric -> dibuang
});

test('kata biasa dari ketikan ikut menyaring set', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['RB-GUN-B'], { json: { must: [[{ w: 'bedah' }]], not: [] } }), { rpc, rest });
  assert.deepEqual(kodeHasil(r), ['SET-1']); // SET-3 ("SET GUNTING") tidak ada kata "bedah"
});

test('produk yang bukan komponen set manapun -> hasil kosong, tanpa error', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['SET-3 SET GUNTING']), { rpc, rest }); // yang cocok hanya SET (dibuang) -> tidak ada item
  assert.deepEqual(r.data, []);
  assert.match(r.catatan[0], /Tidak ada produk/);
});

test('set tidak dihitung sebagai "produk yang dicari"', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat(op(['bedah']), { rpc, rest }); // hanya muncul di nama SET
  assert.deepEqual(r.data, []);
});

test('kode set persis: kode yang hanya mirip tidak ikut', async () => {
  const { rpc, rest } = dbPalsu();
  const asli = rpc;
  // RPC "nakal": mengembalikan juga set lain yang tidak diminta (pencocokan kata longgar di database)
  const rpcLonggar = async (fn, params) => {
    const r = await asli(fn, params);
    if (params.p_tipe === 'SET') r.data = PRODUK.filter(p => p.tipe === 'SET');
    return r;
  };
  const r = await cariSetMemuat(op(['RB-GUN-A']), { rpc: rpcLonggar, rest });
  assert.deepEqual(kodeHasil(r).sort(), ['SET-1', 'SET-2']); // SET-3 tidak memuat RB-GUN-A
});

test('terlalu banyak produk cocok -> dipotong + catatan', async () => {
  const banyak = Array.from({ length: MAKS_ITEM + 5 }, (_, i) => ({ id: 100 + i, kode_produk: `X-${i}`, nama_produk: 'X', tipe: 'INSTRUMENT' }));
  const rpc = async () => ({ data: banyak, error: null });
  const rest = async () => [];
  const r = await cariSetMemuat(op(['x']), { rpc, rest });
  assert.deepEqual(r.data, []);
  assert.match(r.catatan.join(' '), new RegExp(`${MAKS_ITEM + 5} produk`));
});

test('error RPC / REST dikembalikan sebagai error (bukan dilempar)', async () => {
  const rpcGagal = async () => ({ data: null, error: { message: 'boom' } });
  const r = await cariSetMemuat(op(['x']), { rpc: rpcGagal, rest: async () => [] });
  assert.equal(r.data, null);
  assert.match(r.error.message, /boom/);
  const { rpc } = dbPalsu();
  const r2 = await cariSetMemuat(op(['RB-GUN-A']), { rpc, rest: async () => { throw new Error('HTTP 401'); } });
  assert.match(r2.error.message, /401/);
});

test('gabungSet murni: irisan lalu pengurangan', () => {
  const mk = (...ids) => ({ unit: { teks: 'x' }, sets: new Map(ids.map(i => [i, { qty: 1, itemKode: new Set(['k']) }])) });
  assert.deepEqual([...gabungSet([mk(1, 2, 3), mk(2, 3, 4)], [mk(3)]).keys()], [2]);
  assert.deepEqual([...gabungSet([], []).keys()], []);
});

// ── tanpa diset: positif: "SET yang TIDAK memuat produk ini" ──
test('kata biasa + -diset: -> semua SET yang cocok kata itu, dikurangi yang memuat produk', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat({ diset: [], notDiset: [{ teks: 'RB-PEN-C' }], json: { must: [[{ w: 'bedah' }]], not: [] } }, { rpc, rest });
  assert.equal(r.error, null);
  assert.deepEqual(kodeHasil(r), ['SET-1']); // SET-2 (bedah anak) memuat pinset pediatric -> dibuang
});

test('-diset: tanpa produk yang cocok -> tidak ada yang dibuang + catatan', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat({ diset: [], notDiset: [{ teks: 'tidak-ada-produk-ini' }], json: { must: [[{ w: 'bedah' }]], not: [] } }, { rpc, rest });
  assert.deepEqual(kodeHasil(r).sort(), ['SET-1', 'SET-2']);
  assert.match(r.catatan.join(' '), /tidak ada set yang dibuang/);
});

test('-diset: tidak mengubah baris hasil (tanpa label _diset)', async () => {
  const { rpc, rest } = dbPalsu();
  const r = await cariSetMemuat({ diset: [], notDiset: [{ teks: 'RB-PEN-C' }], json: { must: [[{ w: 'bedah' }]], not: [] } }, { rpc, rest });
  assert.equal(r.data[0]._diset, undefined);
});

test('kode lengkap yang kebetulan awalan kode lain: hanya yang persis dipakai', async () => {
  const produk = [
    { id: 1, kode_produk: 'X-A-1', kode_asli: null, nama_produk: 'ITEM SATU', tipe: 'INSTRUMENT' },
    { id: 2, kode_produk: 'X-A-10', kode_asli: null, nama_produk: 'ITEM SEPULUH', tipe: 'INSTRUMENT' },
    { id: 20, kode_produk: 'SET-A', nama_produk: 'SET A', tipe: 'SET' },
    { id: 21, kode_produk: 'SET-B', nama_produk: 'SET B', tipe: 'SET' }
  ];
  const links = [{ set_id: 20, produk_id: 1, qty: 1 }, { set_id: 21, produk_id: 2, qty: 1 }];
  const rpc = async (fn, params) => {
    const { must } = params.p_query;
    // pencocokan awalan seperti database: "x-a-1" juga cocok dengan X-A-10
    const cocok = produk.filter(p => (!params.p_tipe || p.tipe === params.p_tipe) &&
      must.every(k => k.some(u => p.kode_produk.toLowerCase().startsWith(u.w.toLowerCase()) || p.nama_produk.toLowerCase().includes(u.w.toLowerCase()))));
    return { data: cocok, error: null };
  };
  const rest = async (path) => {
    const [tabel, qs] = path.split('?');
    const daftar = (k) => { const m = new RegExp(`${k}=in\\.\\((.*?)\\)(&|$)`).exec(qs); return m ? m[1].split(',').map(v => v.replace(/"/g, '')) : []; };
    if (tabel === 'produk' && qs.startsWith('kode_produk=in')) return produk.filter(p => daftar('kode_produk').includes(p.kode_produk)).map(({ id, kode_produk }) => ({ id, kode_produk }));
    if (tabel === 'produk' && qs.startsWith('id=in')) return produk.filter(p => daftar('id').includes(String(p.id))).map(({ id, kode_produk }) => ({ id, kode_produk }));
    return links.filter(l => daftar('produk_id').includes(String(l.produk_id)));
  };
  const persis = await cariSetMemuat({ diset: [{ teks: 'X-A-1' }], notDiset: [], json: { must: [], not: [] } }, { rpc, rest });
  assert.deepEqual(persis.data.map(r => r.kode_produk), ['SET-A']); // SET-B (isi X-A-10) tidak ikut
  const sebagian = await cariSetMemuat({ diset: [{ teks: 'X-A' }], notDiset: [], json: { must: [], not: [] } }, { rpc, rest });
  assert.deepEqual(sebagian.data.map(r => r.kode_produk).sort(), ['SET-A', 'SET-B']); // bukan kode persis -> awalan tetap jalan
});

test('nilaiSet: persis > setara > substitusi, qty dan tray ikut dihitung', () => {
  const item = (kode, id, qty = 1, extra = {}) => ({ kode, id, qty, nama: kode, setaraIds: new Set(), ...extra });
  const baris = (produk_id, qty = 1) => ({ produk_id, qty, kode: ['K' + produk_id] });
  const a = item('A', 1);
  assert.equal(nilaiSet([a], [baris(1)], []).skor, 1);
  const setara = nilaiSet([item('A', 1, 1, { setaraIds: new Set([2]) })], [baris(2)], []);
  assert.equal(setara.hitung.setara, 1);
  const sub = nilaiSet([a], [], [{ status: 'substitusi', input_kode: 'A', set_kode: 'X', set_qty: 1 }]);
  assert.ok(setara.skor > sub.skor && sub.skor > 0);
  const kurang = nilaiSet([item('A', 1, 2)], [baris(1, 1)], []);
  assert.equal(kurang.hitung.kurang, 1);
  assert.ok(kurang.skor < 0.6);
  const tray = item('T', 9, 1, { nama: 'TRAY X' });
  assert.ok(nilaiSet([a, tray], [baris(1)], []).skor > nilaiSet([a, tray], [baris(9)], []).skor);
});

test('nilaiSet: barang di SET tidak dipakai dua kali', () => {
  const items = [{ kode: 'A', id: 1, qty: 1, setaraIds: new Set([2]) }, { kode: 'B', id: 2, qty: 1, setaraIds: new Set() }];
  const r = nilaiSet(items, [{ produk_id: 2, qty: 1, kode: ['B'] }], []);
  assert.deepEqual([r.hitung.persis, r.hitung.setara, r.hitung.tidak], [1, 0, 1]);
});

test('diset:clipboard berisi SET saja -> tidak mencari', async () => {
  const { rpc, rest, panggilan } = dbPalsu();
  const r = await cariSetMemuat(op(['clipboard']), { rpc, rest, clipboard: [{ kode_produk: 'SET-1', tipe: 'SET' }, { kode_produk: 'SET-2', is_set: true }] });
  assert.deepEqual(r.data, []);
  assert.equal(panggilan.length, 0);
});

test('diset:clipboard alur penuh: barang setara ikut menemukan SET dan urut skor', async () => {
  const db = dbPalsu();
  const rpc = async (fn, p) => {
    if (fn === 'cari_set_mendekati_v2') return { data: [], error: null };
    if (fn === 'bandingkan_input_set') return { data: [], error: null };
    return db.rpc(fn, p);
  };
  // RB-GUN-A (id 1) setara dengan RB-GUN-B (id 2). SET-3 hanya punya id 2.
  const rest = async (path) => path.startsWith('v_produk_setara')
    ? [{ produk_id: 1, grup_id: 1 }, { produk_id: 2, grup_id: 1 }]
    : db.rest(decodeURIComponent(path));
  const r = await cariSetMemuat(op(['clipboard']), { rpc, rest, clipboard: [{ kode_produk: 'RB-GUN-A', qty: 1 }] });
  assert.equal(r.error, null);
  assert.ok(kodeHasil(r).includes('SET-3'));
  assert.equal(r.data.find(x => x.kode_produk === 'SET-3')._mirip.hitung.setara, 1);
  assert.equal(r.data.at(-1).kode_produk, 'SET-3');
});
