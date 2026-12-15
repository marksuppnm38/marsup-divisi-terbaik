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
