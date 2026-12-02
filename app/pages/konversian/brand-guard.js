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

// Bandingkan isi yang dipegang layar/potret dengan baris di DB (item sesi, atau item Record yang baru disimpan).
// hanyaDb = ada di DB tapi TIDAK terlihat di layar (berbahaya: ikut ke output tanpa terlihat); hanyaLokal = di layar tapi belum/tidak di DB;
// qtyBeda = kode sama, qty beda. Kode dinormalkan huruf besar.
export function selisihDb(lokal, dbRows) {
  const k = (x) => String(x || '').trim().toUpperCase();
  const L = new Map((lokal || []).map((i) => [k(i.kode_produk), Number(i.qty || 1)]));
  const D = new Map((dbRows || []).map((i) => [k(i.kode_produk), Number(i.qty || 1)]));
  return {
    hanyaDb: [...D.keys()].filter((x) => !L.has(x)),
    hanyaLokal: [...L.keys()].filter((x) => !D.has(x)),
    qtyBeda: [...L.keys()].filter((x) => D.has(x) && D.get(x) !== L.get(x)).map((x) => ({ kode: x, layar: L.get(x), db: D.get(x) }))
  };
}
export const adaSelisihDb = (d) => !!(d.hanyaDb.length || d.hanyaLokal.length || d.qtyBeda.length);
