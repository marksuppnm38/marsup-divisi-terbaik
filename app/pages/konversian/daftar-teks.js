// Teks daftar produk untuk dikirim lewat WhatsApp / disalin. Logika MURNI (tanpa DOM / jaringan), dites di Node.
//
// Beda dengan shareSesiToWhatsApp (index.js) yang hanya mengirim LINK sesi: ini mengirim ISI Clipboard.
// Format: lihat buatTeksDaftar.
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

// -> { teks, jumlah, total, tanpaHarga }. `link(item)` opsional: URL e-Katalog yang sudah bersih (atau null).
// Format WhatsApp: *tebal*, satu blok per produk. Link hanya di mode e-Katalog (harganya harga e-Katalog).
export function buatTeksDaftar({ namaRs, items, modeSwasta, link } = {}) {
  const daftar = Array.isArray(items) ? items : [];
  let total = 0;
  let tanpaHarga = 0;
  const blok = daftar.map((it, i) => {
    const qty = qtyDari(it);
    const h = hargaSatuan(it, !!modeSwasta);
    if (h == null) tanpaHarga++; else total += h * qty;
    const url = !modeSwasta && link ? link(it) : null;
    return [
      `${i + 1}. *${bersih(it.nama_produk)}*`,
      `Kode: ${bersih(it.kode_produk)}`,
      `Harga: ${h == null ? 'harga belum ada' : `${qty} x ${rupiahTeks(h)} = ${rupiahTeks(h * qty)}`}`,
      ...(url ? [`Link: ${url}`] : []),
    ].join('\n');
  });
  const totalTeks = `*Total: ${rupiahTeks(total)}*${tanpaHarga ? ` (belum termasuk ${tanpaHarga} produk tanpa harga)` : ''}`;
  const teks = [`*${bersih(namaRs) || NAMA_RS_KOSONG}*`, ...blok, totalTeks].join('\n\n');
  return { teks, jumlah: daftar.length, total, tanpaHarga };
}

export const buatUrlWhatsApp = (teks) => `https://wa.me/?text=${encodeURIComponent(String(teks == null ? '' : teks))}`;
export const urlTerlaluPanjang = (url) => String(url || '').length > MAKS_PANJANG_URL_WA;

// SATU salinan, DUA bentuk: Sheet/Excel membaca text/html (jadi kolom), WhatsApp membaca text/plain (teks rapi).
// Mengembalikan true hanya kalau KEDUANYA tersalin; false = pemanggil pakai cara lama (teks saja).
export async function salinGanda(teks, baris) {
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<table>${baris.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([teks], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' }),
    })]);
    return true;
  } catch (_) { return false; }
}
