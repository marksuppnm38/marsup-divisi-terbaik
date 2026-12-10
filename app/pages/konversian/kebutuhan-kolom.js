// Tata kolom sheet "KEBUTUHAN RS" di Export ke Excel (clipboard.js). Murni (tanpa ExcelJS/DOM)
// supaya bisa dites. Kolom "Pagu" (= pagu_satuan item, basis sama dengan kolom Harga) HANYA
// ada kalau minimal satu item di sheet itu punya pagu; kalau tidak, susunan kolom persis
// seperti sebelumnya (tidak ada kolom kosong nganggur).

// Angka pagu satuan item, atau null kalau belum diisi / bukan angka.
export function nilaiPagu(item) {
  const v = item ? item.pagu_satuan : null;
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function adaPaguItem(items) {
  return (items || []).some(it => nilaiPagu(it) != null);
}

// Peta kolom (1-based). Pagu disisipkan tepat setelah Qty Diminta, jadi satu rumpun dengan
// data permintaan (No/Item/Qty/Pagu) yang di-merge vertikal per kebutuhan.
export function kolomKebutuhan({ swasta = false, adaPagu = false } = {}) {
  const headers = ['No.', 'Item Diminta', 'Qty Diminta'];
  const widths = [5, 36, 12];
  if (adaPagu) { headers.push('Pagu'); widths.push(16); }
  headers.push('Kode Produk', 'Deskripsi', 'Harga', 'Total');
  widths.push(22, 36, 16, 16);
  if (!swasta) { headers.push('Link'); widths.push(16); }
  headers.push('Gambar'); widths.push(14);
  const o = adaPagu ? 1 : 0;
  return {
    headers, widths,
    pagu: adaPagu ? 4 : null,
    kode: 4 + o, deskripsi: 5 + o, harga: 6 + o, total: 7 + o,
    link: swasta ? null : 8 + o,
    gambar: (swasta ? 8 : 9) + o,
    merged: adaPagu ? [1, 2, 3, 4] : [1, 2, 3],
  };
}
