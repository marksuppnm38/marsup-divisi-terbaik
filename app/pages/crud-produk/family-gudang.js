// Excel "Panduan Gudang": barang mana yang boleh saling menggantikan untuk memenuhi kebutuhan produksi.
const STATUS = {
  setuju: ['BOLEH SALING GANTI', 'FFD9F2E3'],
  belum: ['BELUM DIKONFIRMASI - tanya PM dulu', 'FFFFF0C2'],
  tolak: ['JANGAN DIGANTI - barang berbeda', 'FFFBE0DE'],
};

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

// Stok tercatat per KODE ASLI: produk berkode asli sama memakai stok yang sama, jadi dihitung sekali.
const totalStok = (ps) => {
  const per = new Map(ps.filter((p) => p.stok_qty != null).map((p) => [p.kode_asli, Number(p.stok_qty)]));
  return per.size ? [...per.values()].reduce((a, b) => a + b, 0) : null;
};

function kepala(ws, kolom) {
  ws.columns = kolom.map(([header, width]) => ({ header, width }));
  const r = ws.getRow(1);
  r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
  r.alignment = { vertical: 'middle', wrapText: true };
}

/** family: [{ nama, brand, status, produk: [] }] */
export async function exportGudang(family, progres) {
  await muatExcelJS();
  const wb = new window.ExcelJS.Workbook();
  const info = wb.addWorksheet('Cara Baca');
  info.columns = [{ width: 100 }];
  ['Satu KELOMPOK = barang yang dipasangkan sebagai pengganti satu sama lain, dalam brand yang sama.',
    'Hijau: boleh saling menggantikan untuk memenuhi kebutuhan produksi.',
    'Kuning: belum dikonfirmasi. Tanya PM sebelum mengganti.',
    'Merah: barang berbeda, jangan diganti.',
    'Cari barang: buka sheet "Cari Kode", tekan Ctrl+F, ketik kode produk atau kode asli.',
    `Stok per ${new Date().toLocaleDateString('id-ID')}. Cek stok terbaru sebelum mengambil barang.`]
    .forEach((t) => info.addRow([t]).alignment = { wrapText: true });

  const ws = wb.addWorksheet('Kelompok Barang', { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' } });
  kepala(ws, [['Gambar', 18], ['Kode produk', 24], ['Kode asli', 17], ['Nama barang', 40], ['Spesifikasi', 50], ['Stok', 10]]);
  const cari = wb.addWorksheet('Cari Kode', { views: [{ state: 'frozen', ySplit: 1 }] });
  kepala(cari, [['Kode produk', 24], ['Kode asli', 17], ['Nama barang', 40], ['Kelompok', 10], ['Status', 36], ['Pengganti (kode produk)', 70]]);

  const total = family.reduce((n, f) => n + f.produk.length, 0);
  let selesai = 0;
  for (let i = 0; i < family.length; i++) {
    const f = family[i], [label, warna] = STATUS[f.status], stok = totalStok(f.produk);
    const j = ws.addRow([`KELOMPOK ${i + 1} · ${f.nama} · ${f.brand || 'tanpa brand'} · ${label} · total stok: ${stok ?? 'belum ada data'}`]);
    ws.mergeCells(j.number, 1, j.number, 6);
    j.font = { bold: true };
    j.height = 22;
    j.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: warna } };
    const gambar = [];
    for (let k = 0; k < f.produk.length; k += 8) {
      gambar.push(...await Promise.all(f.produk.slice(k, k + 8).map(ambilGambar)));
      progres(selesai + gambar.length, total);
    }
    f.produk.forEach((p, k) => {
      const row = ws.addRow(['', p.kode_produk, p.kode_asli, p.nama_produk, p.spesifikasi || '', p.stok_qty ?? '-']);
      row.height = 72;
      row.alignment = { vertical: 'middle', wrapText: true };
      const g = gambar[k];
      if (g) {
        const skala = Math.min(120 / g.w, 90 / g.h);
        ws.addImage(wb.addImage({ buffer: g.buffer, extension: 'png' }), { tl: { col: 0.05, row: row.number - 0.95 }, ext: { width: g.w * skala, height: g.h * skala } });
      }
      const lain = f.status === 'tolak' ? '-' : f.produk.filter((x) => x.id !== p.id).map((x) => x.kode_produk).join(', ');
      cari.addRow([p.kode_produk, p.kode_asli, p.nama_produk, i + 1, label, lain]).alignment = { vertical: 'top', wrapText: true };
    });
    selesai += f.produk.length;
  }
  cari.autoFilter = 'A1:F1';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()]));
  a.download = 'panduan-gudang-barang-setara.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
