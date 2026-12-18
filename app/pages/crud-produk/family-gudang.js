// Export Excel family untuk gudang. Pertanyaan gudang: "Barang X tidak ada. Boleh diganti pakai apa, dan stoknya berapa?"
// Jadi isinya jawaban per pasangan (barang yang dicari -> pengganti), bukan daftar kelompok:
//   · "Cari Pengganti"  satu baris per pasangan, hanya family berstatus SETARA. Tanpa sel gabungan, bisa di-filter/sort/Ctrl+F.
//   · "JANGAN DITUKAR"  pasangan yang diputuskan BUKAN barang sama (kesalahan tukar paling mahal ada di sini).
//   · "Cek Kebutuhan"   ketik kode asli + jumlah, rumus menjawab Cukup / Kurang.
//   · "Dengan Gambar"   opsional (satu baris per produk), supaya sheet utama tetap ringan.
// Yang belum diputuskan tidak pernah diekspor: gudang tidak boleh menerima data yang belum final.

function muatExcelJS() {
  if (window.ExcelJS) return Promise.resolve();
  if (!('regeneratorRuntime' in window)) window.regeneratorRuntime = undefined; // sama dengan Konversi (CSP eval)
  return new Promise((ok, gagal) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.3.0/dist/exceljs.min.js';
    s.integrity = 'sha384-P7KKlGD3Ng66Ds7oTliLzTnol6DbK+k7PafNYXIBDQ4b5eFWtmqctplDVOxslglR';
    s.crossOrigin = 'anonymous';
    s.onload = ok;
    s.onerror = () => { s.remove(); gagal(new Error('ExcelJS gagal dimuat')); };
    document.head.appendChild(s);
  });
}

async function ambilGambar(p) {
  try {
    const res = await fetch(await window.PNM_getSignedUrl('thumbnails', ((p.kode_asli || '').trim() || p.kode_produk) + '.png'));
    if (!res.ok) return null;
    const blob = await res.blob();
    const bmp = await createImageBitmap(blob);
    return { buffer: await blob.arrayBuffer(), w: bmp.width, h: bmp.height };
  } catch { return null; }
}

const kodeAsli = (p) => (p.kode_asli || '').trim() || p.kode_produk;
const angka = (v) => (v == null || v === '' ? null : Number(v));

/**
 * Kode asli unik dalam satu family. Produk berkode asli sama memakai stok yang sama (stok tercatat per KODE ASLI),
 * jadi mereka satu barang: nama diambil dari produk pertama, kode produk digabung.
 * -> [{ kode, nama, stok, kodeProduk: [] }]
 */
export function barangUnik(produk) {
  const per = new Map();
  for (const p of produk) {
    const k = kodeAsli(p);
    if (!per.has(k)) per.set(k, { kode: k, nama: p.nama_produk || '', stok: angka(p.stok_qty), kodeProduk: [] });
    const b = per.get(k);
    if (p.kode_produk && !b.kodeProduk.includes(p.kode_produk)) b.kodeProduk.push(p.kode_produk);
    if (b.stok == null) b.stok = angka(p.stok_qty);
  }
  return [...per.values()];
}

const totalStok = (barang) => {
  const ada = barang.filter((b) => b.stok != null);
  return ada.length ? ada.reduce((n, b) => n + b.stok, 0) : null;
};

/** Catatan beda yang menyangkut pasangan ini: dikunci ke kode asli Aesculap, jadi hanya yang menyebut salah satu kodenya. */
const catatanPasangan = (catatan, a, b) => (catatan || [])
  .filter(([k]) => String(k).trim().toUpperCase() === a.toUpperCase() || String(k).trim().toUpperCase() === b.toUpperCase())
  .map(([k, t]) => `${k}: ${t}`).join(' | ');

/**
 * family: [{ nama, brand, status, catatan: [[kode, teks]], produk: [] }] -> baris untuk tiap sheet.
 * Status 'belum' diabaikan. Urutan: brand, kode asli dicari, lalu stok pengganti terbanyak lebih dulu.
 */
export function susunGudang(family) {
  const pengganti = [], jangan = [], gambar = [];
  let kelompok = 0;
  for (const f of family) {
    if (f.status !== 'setuju' && f.status !== 'tolak') continue;
    kelompok++;
    const brand = f.brand || '';
    const barang = barangUnik(f.produk);
    const total = totalStok(barang);
    for (const a of barang) {
      for (const b of barang) {
        if (a.kode === b.kode) continue;
        const catatan = catatanPasangan(f.catatan, a.kode, b.kode);
        if (f.status === 'setuju') {
          pengganti.push({ brand, kodeDicari: a.kode, namaDicari: a.nama, stokDicari: a.stok, kodePengganti: b.kode, namaPengganti: b.nama, stokPengganti: b.stok, totalKelompok: total, catatan, kodeProdukDicari: a.kodeProduk.join(', '), kodeProdukPengganti: b.kodeProduk.join(', ') });
        } else {
          jangan.push({ brand, kodeDicari: a.kode, namaDicari: a.nama, kodeJangan: b.kode, namaJangan: b.nama, catatan });
        }
      }
    }
    for (const p of f.produk) {
      gambar.push({ kelompok, status: f.status, brand, p, kodeAsli: kodeAsli(p), stok: angka(p.stok_qty), nama: f.nama });
    }
  }
  const urut = (x, y) => x.brand.localeCompare(y.brand) || x.kodeDicari.localeCompare(y.kodeDicari);
  pengganti.sort((x, y) => urut(x, y) || (y.stokPengganti ?? -1) - (x.stokPengganti ?? -1) || x.kodePengganti.localeCompare(y.kodePengganti));
  jangan.sort((x, y) => urut(x, y) || x.kodeJangan.localeCompare(y.kodeJangan));
  return { pengganti, jangan, gambar };
}

const HEADER_BIRU = 'FF1F3A5F', HEADER_MERAH = 'FF8F3620';

function kepala(ws, nomorBaris, kolom, warna = HEADER_BIRU) {
  ws.columns = kolom.map(([, width]) => ({ width }));
  const r = ws.getRow(nomorBaris);
  kolom.forEach(([header], i) => { r.getCell(i + 1).value = header; });
  r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: warna } };
  r.alignment = { vertical: 'middle', wrapText: true };
  r.height = 32;
}

function petunjuk(ws, baris) {
  baris.forEach((t, i) => { const c = ws.getCell(i + 1, 1); c.value = t; c.font = { bold: i === 0, size: i === 0 ? 12 : 10.5 }; });
}

/**
 * @param family  lihat susunGudang
 * @param opsi    { denganGambar: boolean }
 * @param progres (n, total) dipanggil saat gambar diunduh
 */
export async function exportGudang(family, { denganGambar = false } = {}, progres = () => {}) {
  const { pengganti, jangan, gambar } = susunGudang(family);
  if (!pengganti.length && !jangan.length) throw new Error('Belum ada family yang diputuskan');
  await muatExcelJS();
  const wb = new window.ExcelJS.Workbook();
  const tgl = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
  const fmtStok = (v) => (v == null ? '-' : v);
  const warnaStok = (cell, v) => { if (v === 0) cell.font = { bold: true, color: { argb: 'FFB42318' } }; else if (v > 0) cell.font = { color: { argb: 'FF1B7F4B' } }; };

  // ── Sheet utama: header di baris 3 (dua baris petunjuk di atasnya), tanpa sel gabungan ──
  const ws = wb.addWorksheet('Cari Pengganti', { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '3:3' } });
  petunjuk(ws, [
    'Cari pengganti: tekan Ctrl+F, ketik KODE ASLI yang tertulis di label rak. Satu baris = satu barang pengganti yang BOLEH dipakai.',
    `Stok per ${tgl}. Cek stok terbaru sebelum mengambil barang. Baris kuning punya catatan beda: baca dulu sebelum mengganti. Barang yang tidak ada di sini: jangan diganti sendiri, tanya PM.`,
  ]);
  kepala(ws, 3, [['Brand', 11], ['Kode asli dicari', 17], ['Nama barang dicari', 38], ['Stok dicari', 9], ['Boleh diganti dengan (kode asli)', 19], ['Nama pengganti', 38], ['Stok pengganti', 10], ['Total stok kelompok', 11], ['Catatan beda', 46], ['Kode produk dicari', 24], ['Kode produk pengganti', 24]]);
  for (const r of pengganti) {
    const row = ws.addRow([r.brand, r.kodeDicari, r.namaDicari, fmtStok(r.stokDicari), r.kodePengganti, r.namaPengganti, fmtStok(r.stokPengganti), fmtStok(r.totalKelompok), r.catatan, r.kodeProdukDicari, r.kodeProdukPengganti]);
    row.alignment = { vertical: 'top', wrapText: true };
    warnaStok(row.getCell(4), r.stokDicari);
    warnaStok(row.getCell(7), r.stokPengganti);
    if (r.catatan) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF0C2' } }; });
  }
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: 11 } };

  // ── Cek Kebutuhan: ketik kode asli + jumlah, rumus menjawab Cukup / Kurang (tanpa makro) ──
  if (pengganti.length) {
    const wc = wb.addWorksheet('Cek Kebutuhan', { views: [{ state: 'frozen', ySplit: 3 }], properties: { tabColor: { argb: 'FF1B7F4B' } } });
    petunjuk(wc, [
      'Cek kebutuhan produksi: isi kolom A (kode asli) dan B (jumlah butuh). Kolom C sampai E terisi sendiri.',
      `Stok per ${tgl}. "Cukup dengan pengganti" artinya stok barang itu kurang, tapi total stok kelompok setara memenuhi.`,
    ]);
    kepala(wc, 3, [['Kode asli dibutuhkan', 22], ['Jumlah butuh', 13], ['Stok barang itu', 14], ['Total stok kelompok', 16], ['Hasil', 34]]);
    const CP = "'Cari Pengganti'", cari = (kol, r) => `INDEX(${CP}!$${kol}:$${kol},MATCH($A${r},${CP}!$B:$B,0))`;
    for (let r = 4; r < 204; r++) {
      wc.getRow(r).getCell(3).value = { formula: `IF($A${r}="","",IFERROR(${cari('D', r)},"tidak ada di daftar"))` };
      wc.getRow(r).getCell(4).value = { formula: `IF($A${r}="","",IFERROR(${cari('H', r)},"tidak ada di daftar"))` };
      wc.getRow(r).getCell(5).value = { formula: `IF($A${r}="","",IF(NOT(ISNUMBER(MATCH($A${r},${CP}!$B:$B,0))),"Tidak ada di daftar setara: tanya PM",IF($B${r}="","Isi jumlah",IF(N($C${r})>=$B${r},"Cukup (stok sendiri)",IF(NOT(ISNUMBER($D${r})),"Stok belum ada data",IF($D${r}>=$B${r},"Cukup dengan pengganti","Kurang "&($B${r}-$D${r})))))))` };
      wc.getRow(r).getCell(1).fill = wc.getRow(r).getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF1FB' } };
    }
    wc.addConditionalFormatting({ ref: 'E4:E203', rules: [
      { type: 'containsText', operator: 'containsText', text: 'Kurang', priority: 1, style: { font: { bold: true, color: { argb: 'FFB42318' } } } },
      { type: 'containsText', operator: 'containsText', text: 'Cukup', priority: 2, style: { font: { bold: true, color: { argb: 'FF1B7F4B' } } } },
    ] });
  }

  // ── Yang TIDAK boleh ditukar ──
  const wj = wb.addWorksheet('JANGAN DITUKAR', { views: [{ state: 'frozen', ySplit: 3 }], properties: { tabColor: { argb: 'FFB42318' } } });
  petunjuk(wj, [
    'JANGAN DITUKAR: pasangan di bawah sudah diputuskan BUKAN barang yang sama. Jangan dipakai sebagai pengganti.',
    `Per ${tgl}. Tekan Ctrl+F dan ketik kode asli barang yang akan diganti.`,
  ]);
  kepala(wj, 3, [['Brand', 11], ['Kode asli', 17], ['Nama barang', 40], ['JANGAN diganti dengan (kode asli)', 22], ['Nama barang itu', 40], ['Catatan beda', 46]], HEADER_MERAH);
  for (const r of jangan) {
    const row = wj.addRow([r.brand, r.kodeDicari, r.namaDicari, r.kodeJangan, r.namaJangan, r.catatan]);
    row.alignment = { vertical: 'top', wrapText: true };
    row.getCell(4).font = { bold: true, color: { argb: 'FFB42318' } };
  }
  wj.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: 6 } };

  // ── Opsional: gambar, satu baris per produk (tanpa sel gabungan) ──
  if (denganGambar && gambar.length) {
    const wg = wb.addWorksheet('Dengan Gambar', { views: [{ state: 'frozen', ySplit: 1 }] });
    kepala(wg, 1, [['Gambar', 18], ['Kelompok', 10], ['Status', 14], ['Brand', 11], ['Kode asli', 17], ['Kode produk', 24], ['Nama barang', 40], ['Spesifikasi', 50], ['Stok', 9]]);
    for (let i = 0; i < gambar.length; i += 8) {
      const bagian = gambar.slice(i, i + 8);
      const img = await Promise.all(bagian.map((g) => ambilGambar(g.p)));
      bagian.forEach((g, j) => {
        const row = wg.addRow(['', g.kelompok, g.status === 'setuju' ? 'Setara' : 'JANGAN DITUKAR', g.brand, g.kodeAsli, g.p.kode_produk, g.p.nama_produk, g.p.spesifikasi || '', fmtStok(g.stok)]);
        row.height = 72;
        row.alignment = { vertical: 'middle', wrapText: true };
        if (g.status === 'tolak') row.getCell(3).font = { bold: true, color: { argb: 'FFB42318' } };
        const m = img[j];
        if (m) {
          const k = Math.min(120 / m.w, 90 / m.h);
          wg.addImage(wb.addImage({ buffer: m.buffer, extension: 'png' }), { tl: { col: 0.05, row: row.number - 0.95 }, ext: { width: m.w * k, height: m.h * k } });
        }
      });
      progres(Math.min(i + 8, gambar.length), gambar.length);
    }
    wg.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 9 } };
  }

  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()]));
  a.download = `family-gudang-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
