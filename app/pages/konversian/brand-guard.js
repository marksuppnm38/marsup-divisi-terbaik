// Penjaga brand Clipboard: logika murni (tanpa DOM / jaringan) supaya bisa dites di Node.
//
// Latar belakang: Export Excel dan Record membaca S.clipboard, sedangkan layar menggambar daftar dari DOM. Kalau keduanya
// beda (atau ada produk brand lain yang ikut masuk lewat Auto-Match lintas brand), file yang dikirim ke RS bisa memuat
// brand yang tidak boleh dilihat RS itu — dan staf tidak punya cara melihatnya sebelum file jadi.

const norm = (b) => String(b || '').trim().toUpperCase();

// Brand acuan sesi: pill brand yang dipilih; kalau tidak ada, brand yang paling banyak di Clipboard.
// Seri (mis. 1 ROBUST + 1 ADLER) = null: tidak ada dasar menuduh salah satunya, jadi tidak ada yang ditandai.
export function brandAcuan(items, pill) {
  const p = norm(pill);
  if (p) return p;
  const hitung = new Map();
  (items || []).forEach((i) => { const b = norm(i && i.brand); if (b) hitung.set(b, (hitung.get(b) || 0) + 1); });
  const urut = [...hitung].sort((a, b) => b[1] - a[1]);
  if (!urut.length) return null;
  if (urut.length > 1 && urut[0][1] === urut[1][1]) return null;
  return urut[0][0];
}

// Item yang brand-nya terbaca dan BEDA dari acuan. Brand kosong / belum terbaca tidak dituduh.
export function cariBrandAsing(items, acuan) {
  const a = norm(acuan);
  if (!a) return [];
  return (items || []).filter((i) => { const b = norm(i && i.brand); return b && b !== a; });
}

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
