// Brand sesi + dua gerbang (masuk & keluar) untuk Clipboard. Logika MURNI (tanpa DOM / jaringan), dites di Node.
//
// Aturan bisnis yang ditegakkan di sini:
//  - Brand sesi dipilih SADAR oleh user. Modul ini TIDAK PERNAH menebaknya (bukan dari mayoritas isi, bukan dari pill pencarian,
//    bukan fallback 'ROBUST'). Tidak ada brand sesi = tidak ada yang boleh masuk dan tidak ada output.
//  - brandProduk punya TIGA keadaan yang tidak boleh dicampur:
//        undefined = belum / gagal terbaca dari server  -> TIDAK DIKETAHUI  (fail-closed, memblokir)
//        ''        = terbaca, produk memang tanpa brand -> TANPA BRAND      (memblokir sampai ada keputusan; lihat pertanyaan #3)
//        'ADLER'   = terbaca                            -> dibandingkan dengan brand sesi
//  - Campur brand hanya lewat izinCampur (aksi terpisah). Itu hanya melonggarkan 'brand_lain'; TIDAK DIKETAHUI dan
//    TANPA BRAND tetap memblokir, dan setiap output tetap butuh konfirmasi (perluKonfirmasi).

// Brand yang ada di produk.brand (query 2026-12-01). Brand sesi harus salah satunya; mencampur brand tetap hanya lewat izin eksplisit.
export const BRAND_PILIHAN = Object.freeze(['ROBUST', 'ADLER', 'SKYLAR', 'NASHORN', 'PICMA', 'SCHAFER']);

export const norm = (b) => String(b == null ? '' : b).trim().toUpperCase();

// Brand sesi yang sah = salah satu pilihan. Apa pun selain itu (null, '', 'robust ' yang dinormalkan tetap sah) -> null.
export function brandSesiSah(b) {
  const n = norm(b);
  return BRAND_PILIHAN.includes(n) ? n : null;
}

export const ALASAN = Object.freeze({
  SESI_TANPA_BRAND: 'sesi_tanpa_brand',
  TIDAK_DIKETAHUI: 'brand_tidak_diketahui',
  TANPA_BRAND: 'tanpa_brand',
  BRAND_LAIN: 'brand_lain'
});

export const PESAN = Object.freeze({
  sesi_tanpa_brand: 'Pilih brand sesi dulu (panel Clipboard → Brand sesi).',
  brand_tidak_diketahui: 'Brand produk belum terbaca dari server. Coba lagi sebentar.',
  tanpa_brand: 'Produk ini tidak punya brand di database, jadi tidak bisa dipastikan sesuai brand sesi.',
  brand_lain: 'Produk ini brand lain dari brand sesi.'
});

// GERBANG MASUK: boleh satu produk masuk Clipboard?
export function cekMasuk({ brandSesi, izinCampur, brandProduk }) {
  const sesi = brandSesiSah(brandSesi);
  if (!sesi) return { ok: false, alasan: ALASAN.SESI_TANPA_BRAND };
  if (brandProduk === undefined || brandProduk === null) return { ok: false, alasan: ALASAN.TIDAK_DIKETAHUI };
  const b = norm(brandProduk);
  if (!b) return { ok: false, alasan: ALASAN.TANPA_BRAND };
  if (b !== sesi && !izinCampur) return { ok: false, alasan: ALASAN.BRAND_LAIN, brand: b };
  return { ok: true, brand: b };
}

// GERBANG KELUAR: boleh isi (potret) ini menjadi output (Export/Record/SPH/lampiran/Copy)?
// brandOf(kode) -> undefined | '' | 'BRAND' (dibaca ULANG dari sumber, bukan dari item.brand yang bisa basi).
// Mengembalikan { ok, alasan, masalah:[{kode, brand, alasan}], campur, perluKonfirmasi }.
export function cekKeluar({ brandSesi, izinCampur, items, brandOf }) {
  const daftar = items || [];
  if (!daftar.length) return { ok: true, masalah: [], campur: false, perluKonfirmasi: false };
  const sesi = brandSesiSah(brandSesi);
  if (!sesi) return { ok: false, alasan: ALASAN.SESI_TANPA_BRAND, masalah: [], campur: false, perluKonfirmasi: false };
  const masalah = [];
  const brandTerlihat = new Set();
  for (const it of daftar) {
    const raw = brandOf(it.kode_produk);
    if (raw === undefined || raw === null) { masalah.push({ kode: it.kode_produk, brand: undefined, alasan: ALASAN.TIDAK_DIKETAHUI }); continue; }
    const b = norm(raw);
    if (!b) { masalah.push({ kode: it.kode_produk, brand: '', alasan: ALASAN.TANPA_BRAND }); continue; }
    brandTerlihat.add(b);
    if (b !== sesi && !izinCampur) masalah.push({ kode: it.kode_produk, brand: b, alasan: ALASAN.BRAND_LAIN });
  }
  const campur = [...brandTerlihat].some((b) => b !== sesi);
  if (masalah.length) {
    // alasan utama: yang paling tidak bisa dilonggarkan dulu
    const urut = [ALASAN.TIDAK_DIKETAHUI, ALASAN.TANPA_BRAND, ALASAN.BRAND_LAIN];
    const alasan = urut.find((a) => masalah.some((m) => m.alasan === a));
    return { ok: false, alasan, masalah, campur, perluKonfirmasi: false };
  }
  return { ok: true, masalah: [], campur, perluKonfirmasi: !!(campur && izinCampur) };
}

// Dua potret isi Clipboard sama? (kode + qty + harga yang ikut ke output). Dipakai untuk mendeteksi perubahan
// yang terjadi saat gerbang keluar menunggu (fetch brand, modal konfirmasi).
export function samaIsi(a, b) {
  const x = a || [], y = b || [];
  if (x.length !== y.length) return false;
  const kunci = (i) => [i.kode_produk, i.qty || 1, i.harga_ekat ?? '', i.harga_swasta ?? ''].join('|');
  const sx = x.map(kunci).sort(), sy = y.map(kunci).sort();
  return sx.every((k, i) => k === sy[i]);
}

// Potret imutabel: salinan tiap item (bukan referensi ke objek hidup di S.clipboard), dibekukan.
export function potret(items) {
  return Object.freeze((items || []).map((i) => Object.freeze({ ...i })));
}
