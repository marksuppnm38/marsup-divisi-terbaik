// Kartu produk, panel banding, gambar, dan export Excel untuk tab Family.
import { profilProduk, bandingAtribut, teksSelisih, atributToTsv } from '../konversian/compare-core.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const rp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID');
const kodeGambar = (p) => (p.kode_asli || '').trim() || p.kode_produk;
const urlGambar = (p) => window.PNM_getSignedUrl('thumbnails', kodeGambar(p) + '.png');

export function kartu(p, h, dipilih) {
  return `<div class="fam-item${dipilih ? ' pilih' : ''}">
    <div class="fam-img" data-img="${p.id}"><span>Tanpa gambar</span></div>
    <div><b>${esc(p.nama_produk)}</b>
      <small>${esc(p.kode_asli)} / ${esc(p.kode_produk)} (${esc(p.brand)})</small>
      <p>${esc(p.spesifikasi)}</p>
      <span class="fam-harga">${h ? rp(h.harga) : 'Belum ada harga'}</span> ${h ? `${h.tahun} ${esc(h.jenis)}` : ''}
      <div class="fam-aksi"><button data-banding="${p.id}"${dipilih ? ' class="on"' : ''}>${dipilih ? 'Dipilih' : 'Bandingkan'}</button>
      <button data-salin="${esc(p.kode_produk)}">Salin kode</button></div></div></div>`;
}

export async function pasangGambar(root, produk) {
  await Promise.all(produk.map(async (p) => {
    try {
      const url = await urlGambar(p);
      const img = new Image();
      img.alt = p.nama_produk;
      img.onload = () => root.querySelectorAll(`[data-img="${p.id}"]`).forEach((el) => el.replaceChildren(img.cloneNode()));
      img.src = url;
    } catch { /* tanpa gambar */ }
  }));
}

const profil = (p, h) => profilProduk({ ...p, tipe: 'INSTRUMENT', harga_ekat: h?.jenis === 'EKATALOG' ? h.harga : null, tahun_harga: h?.tahun }, p);

export function panelBanding(dua) {
  if (!dua.length) return '';
  if (dua.length === 1) return `<div class="fam-banding">Pilih satu produk lagi untuk dibandingkan dengan ${esc(dua[0].p.kode_produk)}. <button data-tutup>Batal</button></div>`;
  const hasil = bandingAtribut(profil(dua[0].p, dua[0].h), profil(dua[1].p, dua[1].h));
  const nilai = (r, v) => (v == null || v === '' ? '—' : r.harga ? rp(v) : esc(v));
  return `<div class="fam-banding"><button data-tsv>Salin tabel</button> <button data-tutup>Tutup</button>
    <table><tr><th>Atribut</th><th>${esc(dua[0].p.kode_produk)}</th><th>${esc(dua[1].p.kode_produk)}</th><th>Selisih</th></tr>
    ${hasil.rows.filter((r) => !r.kosongDua).map((r) => `<tr><td>${r.label}</td><td>${nilai(r, r.a)}</td><td>${nilai(r, r.b)}</td><td>${esc(teksSelisih(r))}</td></tr>`).join('')}</table></div>`;
}

export const tsvBanding = (dua) => atributToTsv(bandingAtribut(profil(dua[0].p, dua[0].h), profil(dua[1].p, dua[1].h)), dua[0].p.kode_produk, dua[1].p.kode_produk);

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
    const res = await fetch(await urlGambar(p));
    if (!res.ok) return null;
    const blob = await res.blob();
    const bmp = await createImageBitmap(blob);
    return { buffer: await blob.arrayBuffer(), w: bmp.width, h: bmp.height };
  } catch { return null; }
}

/** baris: [{ no, sumber, p, h, status }]. Satu baris per produk, gambar di kolom C. */
export async function exportExcel(baris, progres) {
  await muatExcelJS();
  const wb = new window.ExcelJS.Workbook();
  const ws = wb.addWorksheet('Family', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [['Pasangan', 10], ['Sumber', 11], ['Gambar', 18], ['Kode asli', 17], ['Kode produk', 22], ['Brand', 10],
    ['Nama', 45], ['Spesifikasi', 55], ['Harga', 16], ['Tahun', 8], ['Status', 14], ['Peringkat', 10], ['Perbedaan', 45]].map(([header, width]) => ({ header, width }));
  for (let i = 0; i < baris.length; i += 8) {
    const bagian = baris.slice(i, i + 8);
    const gambar = await Promise.all(bagian.map((b) => ambilGambar(b.p)));
    bagian.forEach((b, j) => {
      const row = ws.addRow([b.no, b.sumber, '', b.p.kode_asli, b.p.kode_produk, b.p.brand, b.p.nama_produk, b.p.spesifikasi || '', b.h?.harga ?? '', b.h?.tahun ?? '', b.status, b.peringkat, b.catatan]);
      row.height = 80;
      row.alignment = { vertical: 'middle', wrapText: true };
      const g = gambar[j];
      if (!g) return;
      const k = Math.min(120 / g.w, 100 / g.h);
      ws.addImage(wb.addImage({ buffer: g.buffer, extension: 'png' }), { tl: { col: 2.05, row: row.number - 0.95 }, ext: { width: g.w * k, height: g.h * k } });
    });
    progres(Math.min(i + 8, baris.length), baris.length);
  }
  ws.getColumn(9).numFmt = '"Rp" #,##0';
  ws.getRow(1).font = { bold: true };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()]));
  a.download = 'family-kls-aesculap.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
