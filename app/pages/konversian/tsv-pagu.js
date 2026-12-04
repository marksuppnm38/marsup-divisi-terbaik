// Baris TSV di Paste teks: hasil copy dari Excel/Sheets, kolom dipisah tab.
// Urutan default: permintaan | qty | pagu (pagu SATUAN). Baris header opsional; kalau ada
// (nama/barang/permintaan, qty/jumlah, pagu/harga) urutan kolom mengikuti header.
// Murni (tanpa DOM) supaya bisa dites.

const RE_NAMA = /NAMA|BARANG|ITEM|PRODUK|DESKRIPSI|PERMINTAAN|KEBUTUHAN/;
const RE_QTY = /QTY|JUMLAH|QUANTITY|VOL/;
const RE_PAGU = /PAGU|HARGA|ANGGARAN|BUDGET/;

// "Rp 1.500.000", "Rp 1.500.000,00", "134 jt", "150rb" -> angka. Selain itu null.
export function parseAngkaRupiah(str) {
  const s = String(str ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/,00?$/, '');
  const m = s.match(/^([\d.,]+)\s*(jt|juta|rb|ribu|k)?$/i);
  if (!m) return null;
  let val = parseInt(m[1].replace(/[.,]/g, ''), 10);
  if (isNaN(val)) return null;
  const suf = (m[2] || '').toLowerCase();
  if (suf === 'jt' || suf === 'juta') val *= 1000000;
  else if (suf === 'rb' || suf === 'ribu' || suf === 'k') val *= 1000;
  return val;
}

function parseQty(str) {
  const m = String(str ?? '').trim().match(/^(\d+)/); // "2", "2 unit"
  return m ? parseInt(m[1], 10) : null;
}

// Baris dianggap header kalau >= 2 kolomnya ketebak lewat kata kunci. Mengembalikan peta kolom atau null.
export function deteksiHeaderTsv(cells) {
  const idx = { nama: -1, qty: -1, pagu: -1 };
  cells.map(c => String(c || '').trim().toUpperCase()).forEach((v, i) => {
    if (idx.nama < 0 && RE_NAMA.test(v)) idx.nama = i;
    else if (idx.qty < 0 && RE_QTY.test(v)) idx.qty = i;
    else if (idx.pagu < 0 && RE_PAGU.test(v)) idx.pagu = i;
  });
  if ((idx.nama >= 0) + (idx.qty >= 0) + (idx.pagu >= 0) < 2) return null;
  return { nama: idx.nama >= 0 ? idx.nama : 0, qty: idx.qty, pagu: idx.pagu };
}

export const KOLOM_DEFAULT = { nama: 0, qty: 1, pagu: 2 };

// Satu baris ber-tab -> { raw_text, qty, pagu_satuan, satuan } (nama kosong -> null)
export function parseBarisTsv(line, kolom = KOLOM_DEFAULT) {
  const cells = line.split('\t');
  const nama = String(cells[kolom.nama] ?? '').trim().replace(/^\d+[.)]\s+/, '');
  if (!nama) return null;
  return {
    raw_text: nama,
    qty: kolom.qty >= 0 ? parseQty(cells[kolom.qty]) : null,
    pagu_satuan: kolom.pagu >= 0 ? parseAngkaRupiah(cells[kolom.pagu]) : null,
    satuan: null,
  };
}
