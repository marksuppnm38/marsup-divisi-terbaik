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
 * `setara` = semua kode asli KLS <-> Aesculap yang berpasangan, per kode (lintas kartu).
 * Brand yang cuma punya satu sisi (KLS saja / Aesculap saja) tidak jadi family.
 */
export function familyPerBrand(anggota) {
  const rapi = (s) => String(s || '').trim().toUpperCase();
  const per = new Map(), setara = new Map();
  for (const { model, produk } of anggota) {
    if (!produk) continue;
    const { kunci, peringkat, catatan } = model;
    const brand = rapi(produk.brand), id = kunci + '|' + brand;
    if (!per.has(id)) per.set(id, { id, kunci, brand, peringkat, catatan, kls: [], aesculap: [] });
    const aes = kunci.slice(4), kode = rapi(produk.kode_asli);
    per.get(id)[kode === aes ? 'aesculap' : 'kls'].push(produk);
    if (kode !== aes) {
      for (const [dari, ke] of [[aes, kode], [kode, aes]]) {
        if (!setara.has(dari)) setara.set(dari, new Set());
        setara.get(dari).add(ke);
      }
    }
  }
  return {
    family: [...per.values()].filter((m) => m.kls.length && m.aesculap.length),
    setara: new Map([...setara].map(([k, v]) => [k, [...v].sort()])),
  };
}
