// Teks daftar produk untuk dikirim lewat WhatsApp / disalin. Logika MURNI (tanpa DOM / jaringan), dites di Node.
//
// Beda dengan shareSesiToWhatsApp (index.js) yang hanya mengirim LINK sesi: ini mengirim ISI Clipboard.
// Format (satu produk satu baris, urutan sama dengan Clipboard):
//   <nama RS>
//
//   <nama produk>, <kode>, <qty> x <harga satuan sesuai mode harga>
//   ...
//
//   Total: <jumlah qty x harga>
// Item yang dipakai WAJIB potret dari ambilSnapshotKeluar() (penjaga campur brand / layar == data == DB), bukan S.clipboard langsung.

export const NAMA_RS_KOSONG = '(Nama RS belum diisi)';
// wa.me menolak / memotong teks yang terlalu panjang; di atas batas ini pemanggil menyalin teks dan menyuruh tempel manual.
export const MAKS_PANJANG_URL_WA = 6000;

// "Rp 3.264.000" — dibuat manual (bukan toLocaleString) supaya hasilnya sama di Node tanpa ICU penuh dan di semua browser.
export function rupiahTeks(n) {
  const angka = Math.round(Number(n));
  if (!Number.isFinite(angka)) return '—';
  const neg = angka < 0;
  const s = String(Math.abs(angka)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-Rp ' : 'Rp ') + s;
}

export const hargaSatuan = (item, modeSwasta) => {
  const h = modeSwasta ? item && item.harga_swasta : item && item.harga_ekat;
  const n = Number(h);
  return h != null && h !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

const bersih = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const qtyDari = (item) => { const q = parseInt(item && item.qty, 10); return Number.isFinite(q) && q >= 1 ? q : 1; };

// -> { teks, jumlah, total, tanpaHarga }
export function buatTeksDaftar({ namaRs, items, modeSwasta } = {}) {
  const daftar = Array.isArray(items) ? items : [];
  let total = 0;
  let tanpaHarga = 0;
  const baris = daftar.map((it) => {
    const qty = qtyDari(it);
    const h = hargaSatuan(it, !!modeSwasta);
    if (h == null) tanpaHarga++; else total += h * qty;
    return `${bersih(it.nama_produk)}, ${bersih(it.kode_produk)}, ${qty} x ${h == null ? 'harga belum ada' : rupiahTeks(h)}`;
  });
  const totalTeks = `Total: ${rupiahTeks(total)}${tanpaHarga ? ` (belum termasuk ${tanpaHarga} produk tanpa harga)` : ''}`;
  const teks = [bersih(namaRs) || NAMA_RS_KOSONG, '', ...baris, '', totalTeks].join('\n');
  return { teks, jumlah: daftar.length, total, tanpaHarga };
}

export const buatUrlWhatsApp = (teks) => `https://wa.me/?text=${encodeURIComponent(String(teks == null ? '' : teks))}`;
export const urlTerlaluPanjang = (url) => String(url || '').length > MAKS_PANJANG_URL_WA;
