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

const teks = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

// Gabung Kebutuhan RS. daftar[0] = sesi aktif: [{ items, sections }].
// Section disatukan menurut nama. Baris dilebur hanya kalau section, teks, DAN produk yang tersambung sama persis
// antar sesi; qty-nya ikut aturan produk pertama. Selain itu baris tetap terpisah.
export function gabungKebutuhan(daftar, aturan = {}) {
  const sections = [];
  const perNama = new Map();
  const items = [];
  const baris = new Map();
  daftar.forEach((d, asal) => {
    const idSection = new Map();
    for (const s of d.sections || []) {
      const k = teks(s.nama_section);
      if (!perNama.has(k)) {
        const baru = { ...s, id: `g${sections.length}` };
        perNama.set(k, baru);
        sections.push(baru);
      } else if (s.pagu != null) perNama.get(k).pagu = (Number(perNama.get(k).pagu) || 0) + Number(s.pagu);
      idSection.set(s.id, perNama.get(k).id);
    }
    for (const it of d.items || []) {
      const link = (it.matched_items || []).map((l) => ({ ...l }));
      const salin = { ...it, section_id: idSection.get(it.section_id) ?? null, matched_items: link };
      const kodes = link.map((l) => l.kode_produk).sort();
      const kunci = kodes.length ? JSON.stringify([salin.section_id, teks(it.raw_text), kodes]) : null;
      const ada = kunci && baris.get(kunci);
      if (!ada || ada.asal === asal) {
        if (kunci && !ada) baris.set(kunci, { asal, item: salin });
        items.push(salin);
        continue;
      }
      const a = aturan[kodes[0]] || 'jumlah';
      const satu = (x, y) => (a === 'utama' ? x : a === 'terbesar' ? Math.max(x, y) : x + y);
      const t = ada.item;
      for (const l of t.matched_items) {
        const lain = link.find((x) => x.kode_produk === l.kode_produk);
        if (l.qty_alokasi != null || lain.qty_alokasi != null) {
          l.qty_alokasi = satu(Number(l.qty_alokasi ?? t.qty_diminta ?? 1), Number(lain.qty_alokasi ?? it.qty_diminta ?? 1));
        }
      }
      if (t.qty_diminta != null || it.qty_diminta != null) t.qty_diminta = satu(Number(t.qty_diminta) || 0, Number(it.qty_diminta) || 0);
    }
  });
  return { items, sections };
}
