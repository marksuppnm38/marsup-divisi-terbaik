// Penjaga tutup tab / F5 untuk Konversian: browser menanyakan konfirmasi HANYA kalau memang ada yang belum tersimpan.
// isDirty = isDirtyKonversian() di index.js: sesi sedang dibuat, atau penulisan qty / item / header ke DB masih
// menggantung. Bukan sekadar "ada sesi aktif" (sesinya aman di server dan dipulihkan lagi), jadi user yang tidak
// punya apa-apa yang tertunda TIDAK pernah diganggu dialog ini.
//
// Pola sama dengan crud-produk (beforeUnloadHandler): preventDefault + returnValue = '' (teks dialog tidak bisa
// diubah di browser modern). isDirty yang melempar dianggap dirty, sama seperti keepalive.js: lebih baik bertanya
// sekali daripada diam-diam membuang tulisan yang belum sampai ke server.
// Murni (tanpa DOM / global) supaya bisa dites node --test.

export function buatPenjagaTutup(isDirty) {
  return function penjagaTutup(e) {
    let kotor;
    try { kotor = !!(typeof isDirty === 'function' && isDirty()); } catch { kotor = true; }
    if (!kotor) return undefined;
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (e) e.returnValue = '';
    return '';
  };
}
