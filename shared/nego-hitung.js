// shared/nego-hitung.js -- mesin hitung nego harga e-Katalog (INAPROC). Murni: tanpa DOM, Supabase, atau toast.
// Dipakai kalkulator harga di Product Manager (crud-produk/kalkulator-harga.js, yang me-re-export fungsi di sini)
// dan "Hitung nego" di Clipboard Konversian (konversian/nego-paket.js). Dites di nego-hitung.test.mjs.
//
// Alur satu item (d = diskon %, dihitung dari harga tayang AFTER TAX = harga_ekat):
//   target_after   = round(tayang x (1 - d/100))            harga after tax yang diinginkan
//   before         = round(target_after / FAKTOR_PPN)        angka yang DIISI di e-Katalog (before tax)
//   after_tercapai = round(before x FAKTOR_PPN)              yang benar-benar jadi after tax di e-Katalog
// after_tercapai bisa beda Rp 1-2 dari target_after karena pembulatan dua kali.
// ASUMSI (belum diverifikasi ke e-Katalog): e-Katalog membulatkan before x 1,11 ke rupiah terdekat. Kalau ternyata
// aturannya lain (mis. dibulatkan ke atas / ke bawah), ganti HANYA bulatkanRupiah / afterDariBefore / beforeDariAfter di bawah.

import { FAKTOR_PPN } from '../app/pages/spek-maker/struktur-harga.js';

export { FAKTOR_PPN };

// ── parsing input ─────────────────────────────────────────────────────────────────────────────

/** "214.352.000", "Rp 214352000", "1.234,5", "214,352,000" -> angka. Tidak valid / <= 0 -> NaN. */
export function parseRupiah(raw) {
  let s = String(raw ?? '').replace(/rp/gi, '').replace(/\s+/g, '');
  if (!s || /[^\d.,]/.test(s)) return NaN;
  const dot = s.lastIndexOf('.'), com = s.lastIndexOf(',');
  if (dot >= 0 && com >= 0) {
    // dua-duanya ada: yang paling kanan = pemisah desimal, yang lain = pemisah ribuan
    const dec = dot > com ? '.' : ',';
    const thousand = dec === '.' ? /,/g : /\./g;
    s = s.replace(thousand, '');
    if (dec === ',') s = s.replace(',', '.');
  } else if (dot >= 0 || com >= 0) {
    const sep = dot >= 0 ? '.' : ',';
    const parts = s.split(sep);
    const isThousand = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3);
    s = isThousand ? parts.join('') : parts.join('.');
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** "5", "5,5", "-2" -> angka persen (negatif = naik dari harga tayang). Bukan angka, atau >= 100 (gratis) / <= -1000 -> NaN. */
export function parsePersen(raw) {
  const s = String(raw ?? '').replace(/%/g, '').replace(/\s+/g, '').replace(',', '.');
  if (!s || !/^-?\d*\.?\d+$/.test(s)) return NaN;
  const n = Number(s);
  return n > -1000 && n < 100 ? n : NaN;
}

// ── pembulatan (satu-satunya tempat aturan pembulatan e-Katalog hidup) ────────────────────────

/** Pembulatan ke rupiah penuh. */
export const bulatkanRupiah = (n) => Math.round(n);
/** After tax -> before tax yang diisi di e-Katalog. */
export const beforeDariAfter = (after) => bulatkanRupiah(after / FAKTOR_PPN);
/** Before tax yang diisi -> after tax yang dihitung e-Katalog. */
export const afterDariBefore = (before) => bulatkanRupiah(before * FAKTOR_PPN);

// ── kalkulator satu angka (dulu di crud-produk/kalkulator-harga.js, perilaku tidak berubah) ───

/** Mode yang nilainya after tax (basis EKATALOG): 'ekat' dan 'pagu_after'. Lainnya ('upload', 'pagu') = before tax. */
export const modeAfterTax = (mode) => mode === 'ekat' || mode === 'pagu_after';

/**
 * mode 'ekat' = nilai adalah harga EKATALOG (after tax); 'upload' = harga Upload (before tax);
 * 'pagu' = pagu before tax (sama dengan upload); 'pagu_after' = pagu after tax (sama dengan ekat).
 */
export function hitungKalkulatorHarga(nilai, mode) {
  if (!Number.isFinite(nilai) || nilai <= 0) return null;
  const n = Math.round(nilai);
  const after = modeAfterTax(mode);
  const ekat = after ? n : Math.round(n * FAKTOR_PPN);
  const upload = after ? Math.round(n / FAKTOR_PPN) : n;
  return { ekat, upload, ppn: ekat - upload };
}

/**
 * Diskon MINIMAL (persen, dibulatkan ke atas 2 desimal) dari harga tayang supaya harga jadi <= pagu.
 * Dibulatkan ke atas supaya harga hasil diskon yang ditampilkan tidak melewati pagu. 0 = pagu sudah >= harga tayang.
 * Perbandingan boleh before/after tax: rasionya sama selama dua-duanya basis yang sama.
 */
export function hitungDiskonPagu(ekatPagu, ekatTayang) {
  if (!Number.isFinite(ekatPagu) || !Number.isFinite(ekatTayang) || ekatPagu <= 0 || ekatTayang <= 0) return null;
  if (ekatPagu >= ekatTayang) return 0;
  return Math.ceil((1 - ekatPagu / ekatTayang) * 10000) / 100;
}

/** Selisih harga nego terhadap pembanding: diff > 0 = lebih mahal, < 0 = lebih murah. pct terhadap pembanding. */
export function hitungSelisih(ekat, pembanding) {
  if (!Number.isFinite(ekat) || !Number.isFinite(pembanding) || pembanding <= 0) return null;
  const diff = ekat - pembanding;
  return { diff, pct: (diff / pembanding) * 100 };
}

// ── nego paket (banyak item, dengan qty) ──────────────────────────────────────────────────────

/** Satu item: tayang (after tax) + diskon % -> { target, before, tercapai, meleset }. null kalau input tidak valid. */
export function hitungItemNego(tayang, diskon) {
  if (!Number.isFinite(tayang) || tayang <= 0) return null;
  if (!Number.isFinite(diskon) || diskon >= 100 || diskon <= -1000) return null;
  const target = bulatkanRupiah(tayang * (1 - diskon / 100));
  if (target <= 0) return null;
  const before = beforeDariAfter(target);
  const tercapai = afterDariBefore(before);
  return { target, before, tercapai, meleset: tercapai !== target };
}

/**
 * Arah terbalik: RS menawar HARGA before tax (angka yang tampil di riwayat negosiasi INAPROC) -> berapa % nego-nya.
 * after tercapai = afterDariBefore(before); diskon = (1 - after/tayang) x 100 (basis after tax, sama dengan Nego % lainnya).
 * Negatif = tawaran di atas harga tayang.
 */
export function hitungItemDariBefore(tayang, before) {
  if (!Number.isFinite(tayang) || tayang <= 0 || !Number.isFinite(before) || before <= 0) return null;
  const b = bulatkanRupiah(before);
  const tercapai = afterDariBefore(b);
  return { target: tercapai, before: b, tercapai, meleset: false, diskon: (1 - tercapai / tayang) * 100 };
}

const qtyAman = (q) => { const n = Number(q); return Number.isFinite(n) && n > 0 ? n : 1; };
const tayangAman = (t) => { const n = Number(t); return Number.isFinite(n) && n > 0 ? n : null; };

/**
 * items     : [{ tayang, qty }]  tayang = harga e-Katalog after tax per unit (null/0 = belum ada harga).
 * opsi      : { diskon, overrides, hargaBefore }  diskon = % seragam; overrides = { [indeks]: % } untuk baris tertentu;
 *              hargaBefore = { [indeks]: harga before tax tawaran RS } (menang atas overrides; % dihitung balik, b.dariHarga = true).
 * Hasil     : { baris, totalQty, totalTayang, totalNego, selisih, nTanpaHarga, nMeleset }
 *   baris[i]: { index, qty, tayang, adaHarga, diskon, override, target, before, tercapai, meleset, subTayang, subNego }
 * Item tanpa harga: ditandai (adaHarga=false), tidak ikut total. Diskon tidak valid -> baris tanpa angka nego dan
 * totalNego/selisih = null (jangan menampilkan total setengah jadi).
 */
export function hitungPaketNego(items, { diskon, overrides, hargaBefore } = {}) {
  const ov = overrides || {};
  const hb = hargaBefore || {};
  const baris = [];
  let totalQty = 0, totalTayang = 0, totalNego = 0, nTanpaHarga = 0, nMeleset = 0, lengkap = true;
  (items || []).forEach((it, index) => {
    const qty = qtyAman(it && it.qty);
    const tayang = tayangAman(it && it.tayang);
    totalQty += qty;
    const b = { index, qty, tayang, adaHarga: tayang != null, diskon: null, override: false, target: null, before: null, tercapai: null, meleset: false, dariHarga: false, subTayang: null, subNego: null };
    if (tayang == null) { nTanpaHarga++; baris.push(b); return; }
    const adaHb = Object.prototype.hasOwnProperty.call(hb, index) && Number.isFinite(hb[index]) && hb[index] > 0;
    const adaOv = Object.prototype.hasOwnProperty.call(ov, index) && Number.isFinite(ov[index]);
    b.override = adaOv || adaHb;
    b.dariHarga = adaHb;
    b.subTayang = tayang * qty;
    totalTayang += b.subTayang;
    let r;
    if (adaHb) { r = hitungItemDariBefore(tayang, hb[index]); b.diskon = r ? r.diskon : null; }
    else { b.diskon = adaOv ? ov[index] : diskon; r = hitungItemNego(tayang, b.diskon); }
    if (!r) { lengkap = false; baris.push(b); return; }
    b.target = r.target; b.before = r.before; b.tercapai = r.tercapai; b.meleset = r.meleset;
    b.subNego = r.tercapai * qty;
    totalNego += b.subNego;
    if (r.meleset) nMeleset++;
    baris.push(b);
  });
  const adaHarga = baris.some((b) => b.adaHarga);
  const totalNegoOk = lengkap && adaHarga ? totalNego : null;
  return {
    baris, totalQty, nTanpaHarga, nMeleset,
    totalTayang: adaHarga ? totalTayang : null,
    totalNego: totalNegoOk,
    selisih: totalNegoOk != null ? hitungSelisih(totalNegoOk, totalTayang) : null,
  };
}

/**
 * Mode pagu: diskon seragam MINIMAL (naik 0,01% per langkah) supaya total setelah nego <= pagu.
 * Mulai dari hitungDiskonPagu(pagu, totalTayang), lalu naik sampai SUM(after_tercapai x qty) <= pagu: rasio total saja tidak
 * cukup, karena pembulatan per item bisa membuat total melewati pagu. pagu = basis after tax (sama dengan Sisa pagu di Clipboard).
 * overrides / hargaBefore (opsional) tetap dipakai untuk baris yang diisi manual; diskon seragam hanya berlaku untuk baris lain.
 * Hasil: { status, diskon, hasil }
 *   status 'tidak-perlu' : pagu >= total tayang dan total tercapai tetap <= pagu (diskon 0)
 *   status 'diskon'      : diskon ditemukan
 *   status 'tidak-tercapai' : sampai 99,99% pun masih melewati pagu (mis. semua baris di-override)
 *   null                 : input tidak valid (pagu bukan angka > 0, atau tidak ada item berharga)
 */
export function cariDiskonPagu(items, pagu, { overrides, hargaBefore } = {}) {
  if (!Number.isFinite(pagu) || pagu <= 0) return null;
  const dasar = hitungPaketNego(items, { diskon: 0, overrides, hargaBefore });
  if (dasar.totalTayang == null) return null;
  const mulai = hitungDiskonPagu(pagu, dasar.totalTayang); // 0 kalau pagu >= total tayang
  if (mulai == null) return null;
  for (let k = Math.round(mulai * 100); k <= 9999; k++) {
    const d = k / 100;
    const hasil = hitungPaketNego(items, { diskon: d, overrides, hargaBefore });
    if (hasil.totalNego != null && hasil.totalNego <= pagu) {
      return { status: k === 0 ? 'tidak-perlu' : 'diskon', diskon: d, hasil };
    }
  }
  return { status: 'tidak-tercapai', diskon: null, hasil: null };
}

// ── format salin ──────────────────────────────────────────────────────────────────────────────

const bersih = (v) => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();

/**
 * Satu angka polos per baris (tanpa titik ribuan), urutan sama dengan items. Baris tanpa harga / tanpa hasil = baris kosong,
 * supaya posisinya tetap sejajar dengan Clipboard saat ditempel ke Excel/Sheets.
 */
export function kolomBeforeTax(baris) {
  return (baris || []).map((b) => (b && b.before != null ? String(b.before) : '')).join('\n');
}

/**
 * TSV tabel lengkap. info = [{ kode, nama }] sejajar dengan baris. Teks dibersihkan dari TAB/newline, angka polos.
 * Kolom: Kode produk, Produk, Qty, Tayang (after tax), Nego %, After tax nego, Isi di e-Katalog (before tax), After tax tercapai.
 */
export function tabelNegoTsv(baris, info) {
  const head = ['Kode produk', 'Produk', 'Qty', 'Tayang (after tax)', 'Nego %', 'After tax nego', 'Isi di e-Katalog (before tax)', 'After tax tercapai'];
  const num = (v) => (v == null ? '' : String(v));
  const rows = (baris || []).map((b, i) => {
    const inf = (info && info[i]) || {};
    return [bersih(inf.kode), bersih(inf.nama), num(b.qty), num(b.tayang), num(b.diskon != null && b.before != null ? Math.round(b.diskon * 10000) / 10000 : null), num(b.target), num(b.before), num(b.tercapai)].join('\t');
  });
  return [head.join('\t'), ...rows].join('\n');
}
