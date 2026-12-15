// Penanda GRUB SET (REG / PRO / MIK / ANO / SHT / SMY) untuk produk bertipe SET.
// Hanya penanda, bukan filter: tidak dipakai untuk pencocokan maupun pemeringkatan.
// Nilai null / kosong (produk non-SET, set ADLER, set lama 2026) = tidak ada chip sama sekali.
//
// Sumber data: kolom produk.grub_set. Hasil RPC search_produk_dengan_harga sudah membawanya;
// item sesi tersimpan (sesi_konversi_item) tidak punya kolomnya, jadi dimuat sekali per kode
// lewat muatGrubSet() dan disimpan di cache modul ini.

export const GRUB_SET = {
  REG: { nama: 'Reguler' },
  PRO: { nama: 'Project' },
  MIK: { nama: 'Mikom' },
  ANO: { nama: 'Anomaly' },
  SHT: { nama: 'Shot (custom set AKD)' },
  SMY: { nama: 'Link INAPROC Samaya' }
};

// Rapikan nilai mentah dari database. Kosong -> null.
export function normGrubSet(v) {
  const s = String(v == null ? '' : v).trim().toUpperCase();
  return s || null;
}

// Satu chip kecil. esc = S.escapeHtmlAttr (nilai berasal dari kolom teks bebas, wajib di-escape).
export function grubSetChipHtml(v, esc) {
  const kode = normGrubSet(v);
  if (!kode) return '';
  const e = typeof esc === 'function' ? esc : (x => x);
  const info = GRUB_SET[kode];
  const kelas = info ? kode.toLowerCase() : 'lain';
  const tip = 'Grub set: ' + (info ? info.nama + ' (' + kode + ')' : kode);
  return `<span class="grub-chip is-${kelas}" title="${e(tip)}">${e(kode)}</span>`;
}

// ---- Cache kode_produk -> grub_set (null = sudah dicek, tidak ada) ----
const cache = new Map();
export const grubSetDariCache = (kode) => (cache.has(kode) ? cache.get(kode) : undefined);
export function simpanGrubSet(kode, v) { if (kode) cache.set(kode, normGrubSet(v)); }
export function resetCacheGrubSet() { cache.clear(); }

// Kode SET yang grub_set-nya belum diketahui (undefined) dan belum ada di cache.
export function kodeButuhGrubSet(items) {
  const out = new Set();
  for (const it of items || []) {
    if (!it || !it.is_set || !it.kode_produk) continue;
    if (it.grub_set !== undefined || cache.has(it.kode_produk)) continue;
    out.add(it.kode_produk);
  }
  return [...out];
}

// Isi grub_set item dari cache; yang belum ada di cache dibiarkan undefined (jangan ditebak).
export function terapkanGrubSetDariCache(items) {
  let berubah = 0;
  for (const it of items || []) {
    if (!it || it.grub_set !== undefined || !it.kode_produk) continue;
    if (cache.has(it.kode_produk)) { it.grub_set = cache.get(it.kode_produk); berubah++; }
  }
  return berubah;
}

// Ambil grub_set untuk item SET yang belum punya, satu query. fetchRows(path) -> Promise<Array>.
// Gagal jaringan / RLS tidak boleh merusak tampilan sesi: kembalikan 0 dan chip tetap tak muncul.
export async function muatGrubSet(items, fetchRows) {
  const kodes = kodeButuhGrubSet(items);
  if (!kodes.length) return terapkanGrubSetDariCache(items);
  try {
    for (let i = 0; i < kodes.length; i += 100) {
      const potong = kodes.slice(i, i + 100);
      const daftar = potong.map(k => '"' + String(k).replace(/"/g, '""') + '"').join(',');
      const rows = await fetchRows(`produk?select=kode_produk,grub_set&kode_produk=in.(${encodeURIComponent(daftar)})`);
      const dapat = new Set();
      for (const r of rows || []) { simpanGrubSet(r.kode_produk, r.grub_set); dapat.add(r.kode_produk); }
      potong.forEach(k => { if (!dapat.has(k)) simpanGrubSet(k, null); });
    }
  } catch (e) { /* diam: penanda opsional */ }
  return terapkanGrubSetDariCache(items);
}

// ---- Filter tampilan hasil cari: default HANYA set reguler ----
// Memilih Project / Mikom / Anomaly / ... harus keputusan sadar, jadi default-nya REG dan pilihan direset tiap pencarian baru.
// Aturan:
//  - Non-SET selalu tampil (grub set hanya berlaku untuk SET).
//  - SET tanpa grub_set (set ADLER, set lama 2026) dihitung Reguler: bukan penanda "khusus", tidak boleh hilang.
//  - Pencocokan persis kode/nama (score >= 1000) selalu tampil: kalau orang mengetik kode set PRO, jangan disembunyikan.
export const GRUB_DEFAULT = 'REG';
export const GRUB_SEMUA = 'SEMUA';
const URUT = ['REG', 'PRO', 'MIK', 'SHT', 'ANO', 'SMY'];
export const labelGrub = (k) => (k === GRUB_SEMUA ? 'Semua' : k === 'REG' ? 'Reguler' : GRUB_SET[k] ? GRUB_SET[k].nama.replace(/ \(.*\)$/, '') : k);

export function bucketGrub(r) {
  if (!r || String(r.tipe || '').toUpperCase() !== 'SET') return null;
  return normGrubSet(r.grub_set) || 'REG';
}
const persis = (r) => Number(r && r.score) >= 1000;

// Map bucket -> jumlah, hanya baris SET. Urutan: REG, PRO, MIK, SHT, ANO, SMY, lalu kode lain.
export function hitungGrub(rows) {
  const m = new Map();
  for (const r of rows || []) { const b = bucketGrub(r); if (b) m.set(b, (m.get(b) || 0) + 1); }
  const kunci = [...m.keys()].sort((a, b) => {
    const ia = URUT.indexOf(a), ib = URUT.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  return new Map(kunci.map(k => [k, m.get(k)]));
}

// Pill baru perlu ada hanya kalau ADA set non-reguler di hasil; kalau semuanya reguler tidak ada yang perlu dipilih.
export const perluPilihGrub = (rows) => [...hitungGrub(rows).keys()].some(k => k !== 'REG');

export function saringGrub(rows, pilihan) {
  const p = pilihan || GRUB_DEFAULT;
  if (p === GRUB_SEMUA) return { tampil: rows || [], tersembunyi: 0 };
  const tampil = [];
  let tersembunyi = 0;
  for (const r of rows || []) {
    const b = bucketGrub(r);
    if (b === null || b === p || persis(r)) tampil.push(r); else tersembunyi++;
  }
  return { tampil, tersembunyi };
}
