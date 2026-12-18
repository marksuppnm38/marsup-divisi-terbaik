// Kunci "model" produk dari nama + spesifikasi, untuk MENGUSULKAN produk setara (PM yang menyetujui).
// Murni: tanpa DOM / database.
import { understand } from '../konversian/auto-konversi/understand.js';

const ABAIKAN = new Set(['SUTURE', 'DISSECTING', 'SURGICAL', 'STANDARD']);
const ATR = ['orientasi', 'ujung', 'gigi', 'nomor', 'fig'];

const rapikan = (s) => String(s || '').toUpperCase()
  .replace(/\([^)]*\)/g, ' ')                 // konversi inci: "(5 3/10 CM)" jangan terbaca sebagai ukuran
  .replace(/\bPOINTED\s+DULL\b/g, ' ')
  .replace(/\b(PD|POINTED|S)\s*\/\s*(BL|BLUNT|B)\b/g, 'SH/BL')
  .replace(/\bB\s*\/\s*B\b/g, 'BL/BL')
  .replace(/\bSCISSORSM\b/g, 'SCISSORS');

/** -> { kunci, konflik }. kunci null = tidak cukup data atau nama & spesifikasi bertentangan. */
export function kunciModel({ nama_produk, spesifikasi }) {
  const a = understand(rapikan(nama_produk));
  const b = understand(rapikan(spesifikasi));
  const konflik = [...ATR, 'ukuran_cm', 'mm'].filter((k) => {
    const x = a.attrs[k], y = b.attrs[k];
    return x != null && y != null && String(x) !== '' && String(y) !== '' && String(x) !== String(y);
  });
  const nilai = (k) => a.attrs[k] ?? b.attrs[k] ?? '';
  const mm = (a.attrs.mm.length ? a.attrs.mm : b.attrs.mm).join('x');
  const kata = [...new Set(a.tokens.filter((w) => !ABAIKAN.has(w)))].sort().join(' ');
  if (konflik.length || !kata || (nilai('ukuran_cm') === '' && !mm)) return { kunci: null, konflik };
  return { kunci: [kata, ...ATR.map(nilai), nilai('ukuran_cm'), mm].join('|'), konflik };
}

/** Atribut yang bertentangan di antara anggota satu model (atau nama vs spesifikasi). [] = tidak ada peringatan. */
export function bedaModel(anggota) {
  const nilai = new Map();
  const beda = new Set();
  for (const p of anggota) {
    if (kunciModel(p).konflik.length) beda.add('nama vs spesifikasi');
    const a = understand(rapikan(p.nama_produk)).attrs, b = understand(rapikan(p.spesifikasi)).attrs;
    for (const k of [...ATR, 'ukuran_cm']) {
      const v = a[k] ?? b[k];
      if (v == null) continue;
      if (nilai.has(k) && nilai.get(k) !== v) beda.add(k === 'ukuran_cm' ? 'ukuran' : k);
      nilai.set(k, v);
    }
  }
  return [...beda];
}

/** Pabrik asal dibaca dari pola kode_asli: KLS "11-142-15-07", Aesculap "BC464R". */
export function sumberKode(kode) {
  const k = String(kode || '').trim().toUpperCase();
  if (/^\d{2}-\d{3}-\d{2}-\d{2}$/.test(k)) return 'kls';
  if (/^[A-Z]{2}\d{3}[A-Z]$/.test(k)) return 'aesculap';
  return null;
}

/** Model yang punya anggota dari KEDUA pabrik: [{ kunci, nama, kls: [], aesculap: [] }] */
export function pasanganLintasSumber(rows) {
  const m = new Map();
  for (const p of rows) {
    const s = sumberKode(p.kode_asli);
    const { kunci } = s ? kunciModel(p) : {};
    if (!kunci) continue;
    if (!m.has(kunci)) m.set(kunci, { kunci: 'atr:' + kunci, nama: p.nama_produk, kls: [], aesculap: [] });
    m.get(kunci)[s].push(p);
  }
  return [...m.values()].filter((x) => x.kls.length && x.aesculap.length).sort((a, b) => a.nama.localeCompare(b.nama));
}

/**
 * Baris anggota model 'map:<kode Aesculap>' -> family PER BRAND; beda brand tidak pernah digabung.
 * Kode asli yang saling berpasangan (BC263R & BC271R <-> 11-943-18-07) adalah SATU barang, jadi satu family.
 * Brand yang cuma punya satu kode asli di family itu tidak ditampilkan.
 */
export function familyPerBrand(anggota) {
  const rapi = (s) => String(s || '').trim().toUpperCase();
  const induk = new Map();
  const akar = (k) => { while (induk.has(k)) k = induk.get(k); return k; };
  const baris = anggota.filter((a) => a.produk);
  for (const { model, produk } of baris) {
    const x = akar(model.kunci.slice(4)), y = akar(rapi(produk.kode_asli));
    if (x !== y) induk.set(y, x);
  }
  const per = new Map();
  for (const { model: { kunci, peringkat, catatan }, produk } of baris) {
    const brand = rapi(produk.brand), aes = kunci.slice(4), id = akar(aes) + '|' + brand;
    if (!per.has(id)) per.set(id, { id, brand, peringkat: 'A', catatan: new Map(), anggota: [], produk: new Map(), aes: new Set() });
    const f = per.get(id);
    if (String(peringkat) > f.peringkat) f.peringkat = peringkat; // family ikut peringkat terlemah
    if (catatan) f.catatan.set(aes, catatan);
    f.anggota.push([kunci, produk.id]);
    f.produk.set(produk.id, produk);
    f.aes.add(aes);
  }
  return [...per.values()].map(({ produk, aes, catatan, ...f }) => {
    const semua = [...produk.values()];
    const aesculap = semua.filter((p) => aes.has(rapi(p.kode_asli)));
    return {
      ...f, aesculap, kls: semua.filter((p) => !aes.has(rapi(p.kode_asli))),
      kode: [...new Set(semua.map((p) => rapi(p.kode_asli)))].sort(),
      catatan: [...catatan].map(([k, v]) => `${k}: ${v}`).join(' | '),
      catatanList: [...catatan], // [[kode Aesculap, teks]] — dipakai Excel gudang supaya catatan menempel ke pasangan yang relevan
    };
  }).filter((f) => f.kode.length > 1);
}
