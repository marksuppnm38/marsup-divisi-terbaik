// Gabung item dari beberapa sesi konversi untuk SATU SPH. Logika murni (tanpa DOM / jaringan).
export const ATURAN = { jumlah: 'Jumlahkan', terbesar: 'Ambil terbesar', utama: 'Pakai sesi pertama' };

const qtyOf = (i) => Number(i.qty) || 1;

// utama: item sesi aktif. sumber: [{ id, nama, items }]. aturan: { kode_produk: kunci ATURAN }.
// Item sesi aktif menang untuk harga, nama, dan urutan; item baru ditambahkan di belakang.
export function gabungItem({ utama, sumber, aturan = {}, hargaKey = 'harga_ekat' }) {
  const items = (utama || []).map((i) => ({ ...i }));
  const posisi = new Map();
  items.forEach((i, n) => { if (!posisi.has(i.kode_produk)) posisi.set(i.kode_produk, n); });
  const dup = new Map();
  for (const s of sumber || []) {
    for (const it of s.items || []) {
      const kode = it.kode_produk;
      if (!posisi.has(kode)) { posisi.set(kode, items.length); items.push({ ...it, _asal: s.nama }); continue; }
      const ada = items[posisi.get(kode)];
      let d = dup.get(kode);
      if (!d) {
        d = { kode, nama: ada.nama_produk, rincian: [{ asal: ada._asal || 'Sesi ini', qty: qtyOf(ada) }], bedaHarga: false };
        dup.set(kode, d);
      }
      d.rincian.push({ asal: s.nama, qty: qtyOf(it) });
      if ((Number(it[hargaKey]) || 0) !== (Number(ada[hargaKey]) || 0)) d.bedaHarga = true;
    }
  }
  for (const d of dup.values()) {
    const qs = d.rincian.map((r) => r.qty);
    d.aturan = ATURAN[aturan[d.kode]] ? aturan[d.kode] : 'jumlah';
    d.hasil = d.aturan === 'terbesar' ? Math.max(...qs) : d.aturan === 'utama' ? qs[0] : qs.reduce((a, b) => a + b, 0);
    items[posisi.get(d.kode)].qty = d.hasil;
  }
  return { items, duplikat: [...dup.values()] };
}
