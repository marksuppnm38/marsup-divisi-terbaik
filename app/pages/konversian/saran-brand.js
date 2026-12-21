// Brand pada SARAN (Dictionary + Auto-Match). Logika MURNI (tanpa DOM / jaringan), dites di Node.
//
// Latar belakang: nama produk ROBUST dan ADLER bisa identik (mis. dua baris "TISSUE FORCEPS, 1X2 T., 14.5 CM"), dan baris saran
// tidak memuat brand, jadi staf tidak bisa membedakan keduanya. Padahal ADLER harganya di bawah ROBUST: memasangnya ke Kebutuhan RS
// adalah keputusan harga, bukan sekadar "produk yang cocok".
//
// Aturan (keputusan pemilik produk):
//  - Brand default sebuah konversi = ROBUST. Kalau user memilih pill brand di Cari Produk, brand itulah target (itu pilihan sadar).
//  - Produk brand LAIN (ADLER, dst.) tidak pernah jadi saran utama. Ia hanya muncul di bagian terpisah "Brand lain" yang harus
//    dibuka user, dan tombolnya menyebut brandnya ("Pakai ADLER"). Memakainya = keputusan manusia, bukan tebakan.
//  - Brand yang belum terbaca (undefined) diperlakukan seperti brand lain (fail-closed): tidak pernah ditawarkan sebagai default.
//  - Produk yang terbaca dan memang tanpa brand ('') tetap saran utama (mis. Unit: bebas lintas brand, lihat brand-guard.js).
//  - Modul ini HANYA memisahkan + menandai tampilan. Gerbang brand saat output (brand-guard.js / brand-sesi.js) tetap berlaku.
import { kunciBrand } from '../../../shared/brand-identitas.js';

export const BRAND_DEFAULT = 'ROBUST';

export const normBrand = (b) => String(b == null ? '' : b).trim().toUpperCase();

// Brand target saran: pill Cari Produk kalau dipilih, kalau tidak ROBUST.
export const brandTarget = (selected) => normBrand(selected) || BRAND_DEFAULT;

// rows: [{ kode_produk, ... }]; brandOf(kode) -> undefined (belum/gagal terbaca) | '' (tanpa brand) | 'BRAND'.
// -> { utama, lain }. Tiap baris hasil = salinan + field `brand` (UPPERCASE; null = belum terbaca). Input tidak diubah.
export function pisahBrand(rows, { target, brandOf } = {}) {
  const t = brandTarget(target);
  const utama = [];
  const lain = [];
  for (const r of rows || []) {
    const raw = typeof brandOf === 'function' ? brandOf(r.kode_produk) : undefined;
    if (raw === undefined || raw === null) { lain.push({ ...r, brand: null }); continue; }
    const b = normBrand(raw);
    (b === '' || b === t ? utama : lain).push({ ...r, brand: b });
  }
  return { utama, lain };
}

// Gabung beberapa daftar baris tanpa kode ganda (yang pertama menang).
export function gabungUnik(...daftar) {
  const lihat = new Set();
  const out = [];
  for (const list of daftar) for (const r of list || []) {
    if (lihat.has(r.kode_produk)) continue;
    lihat.add(r.kode_produk);
    out.push(r);
  }
  return out;
}

// "ADLER 2 · SKYLAR 1 · brand belum terbaca 1" — teks ringkas di tombol buka/tutup bagian Brand lain.
export function ringkasBrandLain(lain) {
  const BELUM = 'brand belum terbaca';
  const peta = new Map();
  for (const r of lain || []) {
    const k = r.brand == null ? BELUM : (r.brand || '(tanpa brand)');
    peta.set(k, (peta.get(k) || 0) + 1);
  }
  // Brand yang sudah dikenal dulu (terbanyak di depan); "belum terbaca" selalu paling akhir.
  const urut = (a, b) => (a[0] === BELUM) - (b[0] === BELUM) || b[1] - a[1] || a[0].localeCompare(b[0]);
  return [...peta].sort(urut).map(([k, n]) => `${k} ${n}`).join(' · ');
}

// Label tombol Pakai untuk produk brand lain: "ADLER" / "brand ?".
export const labelBrandTombol = (brand) => (brand == null ? 'brand ?' : (brand || ''));

// Penanda brand kecil (teks, bukan logo: dua baris yang namanya sama harus bisa dibedakan sekilas, dan logo 8px tidak cukup).
//   brand undefined / null -> penanda "brand ?" (belum terbaca, jangan diam-diam dianggap aman)
//   brand ''               -> '' (tanpa brand: tidak ada yang ditandai)
//   brand = target         -> penanda tenang (hanya teks berwarna brand)
//   brand != target        -> penanda tebal (is-lain): ini penyimpangan dari default dan harus terlihat
// `esc` = fungsi escape yang disuntik. data-brand hanya diisi untuk brand bertema (robust / adler / picma).
export function brandTagHtml(brand, esc, { target } = {}) {
  const e = typeof esc === 'function' ? esc : (s) => String(s);
  if (brand === undefined || brand === null) {
    return '<span class="kb-brand-tag is-unknown" title="Brand belum terbaca">brand ?</span>';
  }
  const b = normBrand(brand);
  if (!b) return '';
  const kunci = kunciBrand(b);
  const lain = b !== brandTarget(target);
  const cls = 'kb-brand-tag' + (lain ? ' is-lain' : '');
  const data = kunci ? ` data-brand="${kunci}"` : '';
  const nama = e(b);
  return `<span class="${cls}"${data} title="Brand ${nama}">${nama}</span>`;
}
