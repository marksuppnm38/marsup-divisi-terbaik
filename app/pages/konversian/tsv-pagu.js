// Parser tab "Pagu": paste TSV dari Excel/Sheets, 3 kolom = permintaan | qty | pagu.
// Satu paste sekaligus ngisi nama, qty, dan pagu per item, jadi pagu gak perlu diisi satu-satu
// di layar Review. Murni (tanpa DOM) supaya bisa dites.
//
// Header (baris pertama) opsional dan urutan kolom bebas kalau header-nya ada
// (nama/barang/item/permintaan, qty/jumlah, pagu/harga/anggaran). Tanpa header: kolom 1/2/3.
//
// modePagu:
//   'satuan' (default) — angka di kolom pagu = pagu per satuan, dipakai apa adanya
//   'total'            — angka = total baris; pagu satuan = total / qty (qty kosong = 1)

const RE_NAMA = /NAMA|BARANG|ITEM|PRODUK|DESKRIPSI|PERMINTAAN|KEBUTUHAN/;
const RE_QTY = /QTY|JUMLAH|QUANTITY|VOL/;
const RE_PAGU = /PAGU|HARGA|ANGGARAN|BUDGET/;

// "Rp 1.500.000", "134 jt", "150rb", "1.500.000,00" -> angka. Selain itu null.
export function parseAngkaRupiah(str) {
  let s = String(str ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/,00?$/, '');
  if (!s) return null;
  const m = s.match(/^([\d.,]+)\s*(jt|juta|rb|ribu|k)?$/i);
  if (!m) return null;
  const digits = m[1].replace(/[.,]/g, '');
  let val = parseInt(digits, 10);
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

function deteksiHeader(cells) {
  const up = cells.map(c => String(c || '').trim().toUpperCase());
  const idx = { nama: -1, qty: -1, pagu: -1 };
  up.forEach((v, i) => {
    if (idx.nama < 0 && RE_NAMA.test(v)) idx.nama = i;
    else if (idx.qty < 0 && RE_QTY.test(v)) idx.qty = i;
    else if (idx.pagu < 0 && RE_PAGU.test(v)) idx.pagu = i;
  });
  const hit = (idx.nama >= 0) + (idx.qty >= 0) + (idx.pagu >= 0);
  // header cuma dianggap header kalau >= 2 kolom ketebak, dan baris itu tidak berisi angka qty/pagu
  if (hit < 2) return null;
  return { nama: idx.nama >= 0 ? idx.nama : 0, qty: idx.qty, pagu: idx.pagu };
}

export function parseTsvPagu(teks, { modePagu = 'satuan', isNoise = () => false } = {}) {
  const skipped = [];
  const lines = String(teks || '').replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
  const items = [];
  items._skipped = skipped;
  items._tanpaTab = false;
  if (!lines.length) return items;

  items._tanpaTab = !lines.some(l => l.includes('\t'));

  let kolom = { nama: 0, qty: 1, pagu: 2 };
  let mulai = 0;
  const h = deteksiHeader(lines[0].split('\t'));
  if (h) { kolom = h; mulai = 1; }

  for (let i = mulai; i < lines.length; i++) {
    const cells = lines[i].split('\t');
    const nama = String(cells[kolom.nama] ?? '').trim().replace(/^\d+[.)]\s+/, '');
    if (!nama || isNoise(nama)) { skipped.push(lines[i].trim()); continue; }
    const qty = kolom.qty >= 0 ? parseQty(cells[kolom.qty]) : null;
    let pagu = kolom.pagu >= 0 ? parseAngkaRupiah(cells[kolom.pagu]) : null;
    if (pagu != null && modePagu === 'total') pagu = Math.round(pagu / (qty && qty > 0 ? qty : 1));
    items.push({ raw_text: nama, qty, pagu_satuan: pagu, satuan: null });
  }
  return items;
}
