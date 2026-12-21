// Bandingkan link_v6 item Clipboard dengan data master (`produk`). Murni (tanpa DOM / jaringan) supaya bisa dites.
//
// KENAPA ADA: link_v6 disalin (snapshot) ke item Clipboard & baris sesi_konversi_item saat produk ditambahkan.
// Kalau link baru diisi / diubah di Product Manager SESUDAH itu, snapshot-nya tidak ikut berubah: refresh
// hanya memuat ulang snapshot yang sama, dan Export membaca snapshot yang sama -> link tidak muncul sampai
// item dihapus lalu ditambahkan lagi. Modul ini menentukan item mana yang snapshot-nya sudah ketinggalan.

// Samakan tampilan teks sebelum dibandingkan: NBSP / zero-width / spasi tepi tidak dihitung sebagai perubahan.
export function normLink(v) {
  return String(v == null ? '' : v).replace(/[\u00a0\u200b-\u200d\ufeff]/g, ' ').trim();
}

// items: array item Clipboard. masterByKode: Map kode_produk -> link_v6 (string | null) dari tabel produk.
// Kode yang TIDAK ada di master dilewati (produk dihapus / gagal dibaca): jangan menghapus link yang sudah ada.
// Return: [{ item, kode, dari, ke }] hanya untuk item yang berbeda. Tidak mengubah item (pemanggil yang menerapkan).
export function bandingkanLinkMaster(items, masterByKode) {
  const diubah = [];
  (items || []).forEach((item) => {
    if (!item || !item.kode_produk || !masterByKode.has(item.kode_produk)) return;
    const baru = masterByKode.get(item.kode_produk);
    if (normLink(baru) === normLink(item.link_v6)) return;
    diubah.push({
      item,
      kode: item.kode_produk,
      dari: item.link_v6 == null || normLink(item.link_v6) === '' ? null : item.link_v6,
      ke: baru == null || normLink(baru) === '' ? null : baru,
    });
  });
  return diubah;
}

// ── DESKRIPSI (nama_produk) ──
// Sama seperti link_v6: nama_produk disalin (snapshot) ke item Clipboard & sesi_konversi_item saat produk ditambahkan,
// jadi nama yang diperbaiki di Product Manager sesudahnya tidak ikut berubah. Harga / tahun / qty SENGAJA tidak ikut
// (isi penawaran tidak boleh berubah diam-diam); deskripsi = identitas produk, harus mengikuti master.

// Samakan spasi (NBSP / zero-width / spasi ganda) sebelum dibandingkan. Huruf besar-kecil TETAP dihitung beda.
export function normNama(v) {
  return String(v == null ? '' : v).replace(/[\u00a0\u200b-\u200d\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
}

// masterNamaByKode: Map kode_produk -> nama_produk. Kode yang tidak ada di master dilewati. Nama master KOSONG juga
// dilewati (data master rusak / belum diisi tidak boleh mengosongkan nama di penawaran).
// Return: [{ item, kode, dari, ke }] hanya untuk item yang berbeda. Tidak mengubah item.
export function bandingkanNamaMaster(items, masterNamaByKode) {
  const diubah = [];
  (items || []).forEach((item) => {
    if (!item || !item.kode_produk || !masterNamaByKode.has(item.kode_produk)) return;
    const baru = normNama(masterNamaByKode.get(item.kode_produk));
    if (!baru) return;
    if (baru === normNama(item.nama_produk)) return;
    diubah.push({ item, kode: item.kode_produk, dari: item.nama_produk == null ? null : item.nama_produk, ke: baru });
  });
  return diubah;
}

// ── SEMUA FIELD IDENTITAS + HARGA ──
// Prinsip: isi Clipboard DINAMIS -- setiap output (Export / SPH / Record / daftar) harus sesuai kondisi data terbaru di master.
// Baru BEKU saat Record / sesi diselesaikan (itu sudah menyalin ke konversi_item; sesi selesai tidak disegarkan lagi).
// qty dan stok BUKAN bagian ini: qty = keputusan sales, stok punya jalur enrichment sendiri.
// jenis: teks (spasi disamakan) | link | harga (angka > 0, selain itu null) | tahun (teks/angka apa adanya)
export const FIELD_MASTER = [
  { f: 'nama_produk', jenis: 'teks', kosongBoleh: false }, // nama master kosong = data rusak, jangan mengosongkan nama di penawaran
  { f: 'link_v6', jenis: 'link' },
  { f: 'no_akd', jenis: 'teks' },
  { f: 'kode_kfa', jenis: 'teks' },
  { f: 'harga_ekat', jenis: 'harga' },
  { f: 'tahun_harga', jenis: 'tahun' },
  { f: 'harga_swasta', jenis: 'harga' },
  { f: 'tahun_harga_swasta', jenis: 'tahun' },
];

function normField(jenis, v) {
  switch (jenis) {
    case 'link': return normLink(v) || null;
    case 'harga': { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; }
    case 'tahun': return v == null || String(v).trim() === '' ? null : String(v).trim();
    default: return normNama(v) || null;
  }
}
function nilaiBaru(jenis, v) {
  if (jenis === 'link') return v == null || normLink(v) === '' ? null : v; // link: nilai asli (catatan di belakang URL dinilai pemanggil)
  if (jenis === 'teks') return normNama(v) || null;
  return normField(jenis, v);
}

// masterByKode: Map kode_produk -> objek baris master (hanya field yang ADA di objek yang dibandingkan, jadi sumber murah
// yang cuma punya nama & link tidak menyentuh harga). Kode tidak ada di master dilewati. Tidak mengubah item.
// Return: [{ item, kode, perubahan: [{ f, dari, ke }] }] hanya untuk item yang berbeda.
export function bandingkanFieldMaster(items, masterByKode, fields = FIELD_MASTER) {
  const hasil = [];
  (items || []).forEach((item) => {
    if (!item || !item.kode_produk || !masterByKode.has(item.kode_produk)) return;
    const row = masterByKode.get(item.kode_produk);
    if (!row) return;
    const perubahan = [];
    fields.forEach((spec) => {
      if (!(spec.f in row)) return;
      const baru = normField(spec.jenis, row[spec.f]);
      if (spec.kosongBoleh === false && baru == null) return;
      if (baru === normField(spec.jenis, item[spec.f])) return;
      perubahan.push({ f: spec.f, dari: item[spec.f] == null ? null : item[spec.f], ke: nilaiBaru(spec.jenis, row[spec.f]) });
    });
    if (perubahan.length) hasil.push({ item, kode: item.kode_produk, perubahan });
  });
  return hasil;
}
