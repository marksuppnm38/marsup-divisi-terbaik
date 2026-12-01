// Penjaga layar-vs-data: logika murni (tanpa DOM / jaringan) supaya bisa dites di Node.
//
// Latar belakang: Export dan Record membaca S.clipboard, sedangkan layar digambar dari DOM (render penuh + patch inkremental).
// Kalau keduanya beda, file yang dikirim ke RS memuat produk yang tidak terlihat staf.
//
// CATATAN: versi sebelumnya punya brandAcuan()/cariBrandAsing() yang MENEBAK brand dari mayoritas isi Clipboard / pill pencarian.
// Itu melanggar aturan bisnis (brand = pilihan sadar user) dan dihapus. Urusan brand sekarang di brand-sesi.js.

// Bandingkan isi data (S.clipboard) dengan baris yang benar-benar tergambar di layar.
// Mengembalikan kode yang hanya ada di data (tak tampak di layar) dan yang hanya ada di layar (sudah tak ada di data).
export function selisihDom(domKodes, items) {
  const dom = new Set(domKodes || []);
  const data = new Set((items || []).map((i) => i.kode_produk));
  return {
    hanyaData: [...data].filter((k) => !dom.has(k)),
    hanyaLayar: [...dom].filter((k) => !data.has(k))
  };
}
