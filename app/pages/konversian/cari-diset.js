import { totalQty } from '../../../shared/kartu-produk.js';
import { unitClipboard } from './search-operator.js';
// CARI-DISET — jawaban untuk "di SET mana saja sih produk ini ada?" (operator `diset:` di Cari Produk).
//
// Fungsi di sini tidak menyentuh DOM / window; semua akses data lewat dua fungsi yang dioper dari search.js:
//   rpc(nama, params)  -> { data, error }   (S.rpc)
//   rest(path)         -> array JSON        (PostgREST lewat S.sesiFetch; melempar Error kalau gagal)
// Jadi tidak butuh RPC / migrasi database baru: hanya memakai tabel `produk`, `produk_set_item`
// (kolom set_id, produk_id, qty — sama dengan yang dipakai crud-produk & spek-maker) dan RPC
// search_produk_operator yang sudah ada.
//
// Alur:
//   1. Tiap syarat `diset:x`  -> cari produk BUKAN-set yang cocok dengan x (maks MAKS_ITEM, urut relevansi).
//   2. produk_set_item        -> set mana saja yang memuat salah satu produk itu (+ qty).
//   3. Beberapa `diset:`      -> irisan (set harus memuat SEMUA syarat); `-diset:` membuang set yang memuatnya.
//      Tanpa `diset:` positif (mis. `bedah -diset:pediatric`): daftar dasarnya = semua SET yang cocok dengan
//      kata biasa di ketikan, lalu set yang memuat produk `-diset:` dibuang (lihat setTanpa()).
//   4. Ambil baris set lengkap (harga, stok, dst.) lewat search_produk_operator p_tipe=SET, dengan kata biasa
//      dari ketikan (kalau ada) ikut menyaring set-nya. Kolom hasil sama dengan pencarian biasa.

export const MAKS_ITEM = 25;   // produk yang dipakai per syarat diset:  (lebih dari ini dipotong + diberi catatan)
export const MAKS_SET = 150;   // set yang ditampilkan
const CHUNK_KODE = 25;         // kode set per panggilan RPC

const kunci = (k) => String(k == null ? '' : k).trim().toLowerCase();
const inList = (arr) => arr.map(v => `"${String(v).replace(/"/g, '')}"`).join(',');

async function cariItem(unit, rpc, tipeSet) {
  const { data, error } = await rpc('search_produk_operator', {
    p_query: { must: [[{ w: unit.teks }]], not: [] },
    p_tipe: null, only_akd: false, only_kfa: false
  });
  if (error) throw new Error(error.message || JSON.stringify(error));
  const rows = (data || []).filter(r => String(r.tipe || '').toUpperCase() !== tipeSet);
  const unik = [];
  const seen = new Set();
  for (const r of rows) {
    const k = kunci(r.kode_produk);
    if (k && !seen.has(k)) { seen.add(k); unik.push(r); }
  }
  // Database mencocokkan per awalan kata, jadi kode lengkap "X-A-1" juga menarik "X-A-10". Kalau ada produk
  // yang kodenya PERSIS sama dengan ketikan, hanya itu yang dipakai.
  const t = kunci(unit.teks);
  const persis = unik.filter(r => kunci(r.kode_produk) === t || kunci(r.kode_asli) === t);
  const dipakai = persis.length ? persis : unik;
  return { items: dipakai.slice(0, MAKS_ITEM), terpotong: dipakai.length > MAKS_ITEM, total: dipakai.length };
}

// Satu syarat -> Map(set_id -> { qty, itemKode: Set })
async function setPemuat(unit, rpc, rest) {
  const { items, terpotong, total } = await cariItem(unit, rpc, 'SET');
  const hasil = { unit, items, terpotong, total, sets: new Map() };
  if (!items.length) return hasil;

  const prod = await rest(`produk?kode_produk=in.(${inList(items.map(i => i.kode_produk))})&select=id,kode_produk&limit=${MAKS_ITEM * 2}`);
  const kodeById = new Map(prod.map(p => [p.id, p.kode_produk]));
  if (!kodeById.size) return hasil;

  const links = await rest(`produk_set_item?produk_id=in.(${[...kodeById.keys()].join(',')})&select=set_id,produk_id,qty&limit=10000`);
  for (const l of links) {
    const e = hasil.sets.get(l.set_id) || { qty: 0, itemKode: new Set() };
    e.qty += Number(l.qty) || 0;
    e.itemKode.add(kodeById.get(l.produk_id));
    hasil.sets.set(l.set_id, e);
  }
  return hasil;
}

// diset:clipboard -> SET paling mirip dengan isi Clipboard. RPC & persennya sama dengan tab Cari SET.
async function setMirip(kodeClip, batas, rpc) {
  const { data, error } = await rpc('cari_set_mendekati', { kode_list: kodeClip, batas });
  if (error) throw new Error(error.message || JSON.stringify(error));
  return new Map((data || []).map(r => [r.set_id, {
    skor: Number(r.skor_jaccard) || 0, cocok: r.jumlah_cocok, input: r.total_item_input ?? kodeClip.length, isi: r.total_item_set
  }]));
}

// Murni (bisa dites): irisan / pengurangan set dari hasil setPemuat().
export function gabungSet(positif, negatif) {
  let ids = null;
  for (const p of positif) {
    const cur = new Set(p.sets.keys());
    ids = ids === null ? cur : new Set([...ids].filter(id => cur.has(id)));
  }
  ids = ids || new Set();
  for (const n of negatif) for (const id of n.sets.keys()) ids.delete(id);

  const info = new Map(); // set_id -> [{ unit, qty, itemKode: [...] }]
  for (const id of ids) {
    info.set(id, positif.map(p => ({ unit: p.unit.teks, qty: p.sets.get(id).qty, itemKode: [...p.sets.get(id).itemKode] })));
  }
  return info;
}

async function kodeDariId(ids, rest) {
  const out = new Set();
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await rest(`produk?id=in.(${ids.slice(i, i + 200).join(',')})&select=id,kode_produk&limit=200`);
    rows.forEach(r => out.add(kunci(r.kode_produk)));
  }
  return out;
}

// Tanpa diset: positif -> semua SET yang cocok dengan kata biasa, dikurangi set yang memuat produk -diset:.
async function setTanpa(op, negatif, rpc, rest, catatan) {
  const { data, error } = await rpc('search_produk_operator', { p_query: op.json, p_tipe: 'SET', only_akd: false, only_kfa: false });
  if (error) throw new Error(error.message || JSON.stringify(error));
  const dibuang = new Set();
  negatif.forEach(n => n.sets.keys().forEach(id => dibuang.add(id)));
  const kodeDibuang = dibuang.size ? await kodeDariId([...dibuang], rest) : new Set();
  const rows = (data || []).filter(r => !kodeDibuang.has(kunci(r.kode_produk)));
  if (rows.length > MAKS_SET) catatan.push(`${rows.length} set cocok — hanya ${MAKS_SET} pertama ditampilkan.`);
  return rows.slice(0, MAKS_SET);
}

/**
 * @param {{diset: {teks:string,frasa?:boolean}[], notDiset?: {teks:string,frasa?:boolean}[], json?: {must:any[], not:any[]}}} op  hasil bacaKetikan()
 * @returns {Promise<{data: object[]|null, error: Error|null, catatan: string[]}>}
 */
export async function cariSetMemuat(op, { rpc, rest, clipboard = [] }) {
  const catatan = [];
  try {
    const pakaiClip = op.diset.some(unitClipboard);
    // Konvensi kode sama dengan tab Cari SET: kode_asli kalau ada, selain itu kode_produk.
    const kodeClip = [...new Set(clipboard.map(c => String(c.kode_asli || '').trim() || c.kode_produk).filter(Boolean))];
    if (pakaiClip && !kodeClip.length) return { data: [], error: null, catatan: ['Clipboard masih kosong. Tambahkan produk dulu.'] };
    if ((op.notDiset || []).some(unitClipboard)) catatan.push('"-diset:clipboard" tidak didukung, diabaikan.');
    const units = op.diset.filter(u => !unitClipboard(u));
    const notUnits = (op.notDiset || []).filter(u => !unitClipboard(u));
    const positif = await Promise.all(units.map(u => setPemuat(u, rpc, rest)));
    const negatif = await Promise.all(notUnits.map(u => setPemuat(u, rpc, rest)));
    for (const n of negatif) {
      if (!n.items.length) catatan.push(`"-diset:${n.unit.teks}" tidak cocok dengan produk apa pun — tidak ada set yang dibuang.`);
      else if (n.terpotong) catatan.push(`"-diset:${n.unit.teks}" cocok dengan ${n.total} produk — hanya ${MAKS_ITEM} teratas dipakai.`);
    }

    if (!positif.length && !pakaiClip) return { data: await setTanpa(op, negatif, rpc, rest, catatan), error: null, catatan };
    for (const p of positif) {
      if (!p.items.length) return { data: [], error: null, catatan: [...catatan, `Tidak ada produk (bukan set) yang cocok dengan "${p.unit.teks}".`] };
      if (p.terpotong) catatan.push(`"${p.unit.teks}" cocok dengan ${p.total} produk — hanya ${MAKS_ITEM} teratas dipakai, persempit kata kuncinya.`);
    }

    let info = gabungSet(positif, negatif);
    let mirip = null;
    if (pakaiClip) {
      // Sendirian: 30 teratas (sama dengan tab Cari SET). Digabung filter lain: ambil lebih banyak dulu.
      const disaring = units.length || notUnits.length || (op.json && (op.json.must.length || op.json.not.length));
      mirip = await setMirip(kodeClip, disaring ? MAKS_SET : 30, rpc);
      const dibuang = new Set(negatif.flatMap(n => [...n.sets.keys()]));
      info = new Map([...mirip.keys()]
        .filter(id => !dibuang.has(id) && (!units.length || info.has(id)))
        .map(id => [id, info.get(id) || []]));
    }
    if (!info.size) return { data: [], error: null, catatan };

    let setIds = [...info.keys()];
    if (setIds.length > MAKS_SET) { catatan.push(`${setIds.length} set memuatnya — hanya ${MAKS_SET} pertama dicek.`); setIds = setIds.slice(0, MAKS_SET); }

    const setProd = await rest(`produk?id=in.(${setIds.join(',')})&select=id,kode_produk&limit=${MAKS_SET}`);
    const infoByKode = new Map(setProd.map(s => [kunci(s.kode_produk), { _diset: info.get(s.id), ...(mirip && { _mirip: mirip.get(s.id) }) }]));
    const kodeSet = setProd.map(s => s.kode_produk);

    const must = (op.json && op.json.must) || [];
    const not = (op.json && op.json.not) || [];
    const potong = [];
    for (let i = 0; i < kodeSet.length; i += CHUNK_KODE) potong.push(kodeSet.slice(i, i + CHUNK_KODE));
    const jawaban = await Promise.all(potong.map(chunk => rpc('search_produk_operator', {
      p_query: { must: [chunk.map(k => ({ w: k, c: 'A' })), ...must], not },
      p_tipe: 'SET', only_akd: false, only_kfa: false
    })));

    const rows = [];
    const seen = new Set();
    for (const { data, error } of jawaban) {
      if (error) throw new Error(error.message || JSON.stringify(error));
      for (const r of data || []) {
        const k = kunci(r.kode_produk);
        // Pencocokan kode di database berbasis kata → buang yang bukan kode persis dari daftar kita.
        if (!infoByKode.has(k) || seen.has(k)) continue;
        seen.add(k);
        rows.push(Object.assign({}, r, infoByKode.get(k)));
      }
    }
    rows.sort((a, b) => (b._mirip?.skor || 0) - (a._mirip?.skor || 0) || totalQty(b) - totalQty(a) || String(a.nama_produk).localeCompare(String(b.nama_produk)));
    return { data: rows, error: null, catatan };
  } catch (e) {
    return { data: null, error: e, catatan };
  }
}

export { totalQty };
