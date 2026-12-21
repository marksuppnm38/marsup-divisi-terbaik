// Identitas sesi DI DALAM APP. nama_rs = nama customer (ikut ke SPH/Excel/Sheet);
// label = catatan internal pembeda, jangan dipakai untuk apa pun yang keluar ke customer.
export const LABEL_MAKS = 60;

export const rapikanLabel = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, LABEL_MAKS).trim();

export function namaSesiInternal(s) {
  const rs = (s && s.nama_rs) || '(Nama RS belum diisi)';
  const label = rapikanLabel(s && s.label);
  return label ? `${rs} · ${label}` : rs;
}

// Pembeda otomatis untuk sesi tanpa label: beberapa nama produk pertama + sisanya.
export function ringkasIsi(contoh, total) {
  const nama = (contoh || []).map((i) => String(i.nama_produk || '').trim()).filter(Boolean);
  if (!nama.length) return '';
  const sisa = Math.max(0, (Number(total) || 0) - nama.length);
  return nama.join(', ') + (sisa ? `, +${sisa}` : '');
}

// Potongan nama file export: "-keyword", atau '' kalau kosong / tidak ada karakter yang aman.
export function keywordNamaFile(v) {
  const k = rapikanLabel(v).replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return k ? `-${k}` : '';
}
