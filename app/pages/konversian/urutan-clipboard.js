// Urutan produk di Clipboard (tampilan DAN semua output: Export, Record, SPH, daftar WhatsApp) mengikuti urutan item
// Permintaan RS (Kebutuhan RS). Urutan ini DITURUNKAN, tidak disimpan: sesi_konversi_item tidak punya kolom urutan, jadi
// array S.clipboard tetap urutan masuk, dan fungsi di bawah dipakai tiap kali daftar digambar / dipotret untuk output.
// Aturan:
//   1. Urutan item Permintaan RS = urutan sheet "Kebutuhan RS" di Export: section sesuai urutan section, "Tanpa section" terakhir;
//      di dalam grup mengikuti urutan item. Tanpa section sama sekali = urutan item apa adanya.
//   2. Produk Clipboard diletakkan di posisi item pertama yang memakainya (matched_items). Satu item dengan beberapa produk
//      (bundle) = produknya berurutan sesuai urutan link.
//   3. Produk yang belum dikaitkan ke item mana pun tetap di akhir, dengan urutan masuknya.
//   4. Stabil: dua produk dengan posisi sama tidak bertukar tempat.

const norm = (k) => String(k == null ? '' : k).trim().toUpperCase();

// Item Permintaan RS dalam urutan tampil (sama dengan urutan sheet Kebutuhan RS di Export).
export function urutanKebutuhan(items, sections) {
  const list = Array.isArray(items) ? items : [];
  const secs = Array.isArray(sections) ? sections : [];
  if (!secs.length) return list.slice();
  const grup = new Map(secs.map((s) => [s.id, []]));
  const yatim = [];
  for (const it of list) (grup.has(it.section_id) ? grup.get(it.section_id) : yatim).push(it);
  return [...secs.flatMap((s) => grup.get(s.id)), ...yatim];
}

// Salinan baru dari `clip` yang sudah diurutkan; `clip` sendiri tidak diubah.
export function urutkanClipboard(clip, items, sections) {
  const src = Array.isArray(clip) ? clip : [];
  if (src.length < 2) return src.slice();
  const posisi = new Map(); // kode (normal) -> posisi pertama
  let n = 0;
  for (const it of urutanKebutuhan(items, sections)) {
    for (const link of (it && Array.isArray(it.matched_items)) ? it.matched_items : []) {
      const k = norm(link && link.kode_produk);
      if (k && !posisi.has(k)) posisi.set(k, n++);
    }
  }
  if (!posisi.size) return src.slice();
  return src
    .map((c, i) => ({ c, i, p: posisi.has(norm(c.kode_produk)) ? posisi.get(norm(c.kode_produk)) : Infinity }))
    .sort((a, b) => (a.p === b.p ? a.i - b.i : a.p < b.p ? -1 : 1))
    .map((x) => x.c);
}
