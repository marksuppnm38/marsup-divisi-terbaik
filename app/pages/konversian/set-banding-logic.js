// Logika murni (tanpa DOM) untuk "Bandingkan SET dengan Clipboard": menyusun baris dari hasil RPC
// bandingkan_input_set, menghitung draft SET baru dari keputusan per baris, dan membuat teks yang
// bisa ditempel ke Excel/Sheets (TSV + tabel HTML). Dipisah dari set-banding.js supaya bisa dites di Node.

export const STATUS_TXT = {
  persis: 'Sesuai', substitusi: 'Substitusi', beda_ukuran: 'Ukuran berbeda',
  hanya_set: 'Tidak diminta', hanya_input: 'Tidak terdapat di SET', tidak_dikenal: 'Kode tidak dikenal'
};

// Aksi yang boleh dipilih per status. Aksi pertama = default (tidak mengubah SET induk).
export const AKSI_BOLEH = {
  persis: ['tetap'],
  substitusi: ['tetap', 'ganti'],
  beda_ukuran: ['tetap', 'ganti'],
  hanya_set: ['tetap', 'buang'],
  hanya_input: ['abaikan', 'tambah'],
  tidak_dikenal: ['abaikan']
};
export const AKSI_TXT = { tetap: '', ganti: 'Diganti', buang: 'Dihapus', tambah: 'Ditambahkan', abaikan: '' };

const num = v => (v == null || v === '' || Number.isNaN(Number(v))) ? null : Number(v);

// clipByKode: Map kode -> { nama, qty } dari Clipboard (kunci = kode_asli || kode_produk, sama dengan Cari SET).
export function bangunBaris(rpcRows, clipByKode) {
  const urut = new Map([...clipByKode.keys()].map((k, i) => [k, i]));
  const rows = (rpcRows || []).map(r => {
    const clip = clipByKode.get(r.input_kode) || null;
    return {
      status: r.status,
      inKode: r.input_kode || '', inNama: r.input_nama || (clip && clip.nama) || '',
      inQty: clip ? num(clip.qty) : null,
      setKode: r.set_kode || '', setNama: r.set_nama || '', setQty: num(r.set_qty),
      selisihMm: num(r.selisih_mm),
      aksi: (AKSI_BOLEH[r.status] || ['tetap'])[0]
    };
  });
  // Urutan: mengikuti urutan Clipboard; item yang hanya ada di SET di akhir.
  rows.sort((a, b) => (urut.has(a.inKode) ? urut.get(a.inKode) : 1e6) - (urut.has(b.inKode) ? urut.get(b.inKode) : 1e6));
  return rows;
}

// Draft isi SET baru = isi SET induk + keputusan user. Kode yang sama digabung (qty dijumlah).
export function hitungDraft(rows) {
  const peta = new Map();
  const tambah = (kode, nama, qty) => {
    if (!kode) return;
    const q = Math.max(1, num(qty) || 1);
    const ada = peta.get(kode);
    if (ada) ada.qty += q; else peta.set(kode, { kode, nama: nama || '', qty: q });
  };
  rows.forEach(r => {
    if (r.aksi === 'tetap' && r.setKode) tambah(r.setKode, r.setNama, r.setQty);
    else if (r.aksi === 'ganti' && r.inKode) tambah(r.inKode, r.inNama, r.inQty || r.setQty);
    else if (r.aksi === 'tambah' && r.inKode) tambah(r.inKode, r.inNama, r.inQty);
    // 'buang' / 'abaikan' -> tidak masuk draft
  });
  return [...peta.values()];
}

export function ringkasDraft(rows) {
  const c = { tambah: 0, ganti: 0, buang: 0 };
  rows.forEach(r => { if (c[r.aksi] != null) c[r.aksi]++; });
  return c;
}

const bersih = v => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();

// namaSet dipakai di judul kolom supaya tabel yang ditempel ke Sheets langsung terbaca tanpa konteks.
export const kolomTabel = namaSet => {
  const n = bersih(namaSet) || 'SET';
  return ['No', 'Kode permintaan', 'Nama permintaan', 'Qty permintaan', 'Status', `Kode di ${n}`, `Nama di ${n}`, `Qty di ${n}`, 'Perubahan di SET baru'];
};
export const KOLOM_TABEL = kolomTabel('');

export function barisTabel(rows) {
  return rows.map((r, i) => [
    i + 1, r.inKode, r.inNama, r.inQty == null ? '' : r.inQty,
    STATUS_TXT[r.status] || r.status, r.setKode, r.setNama, r.setQty == null ? '' : r.setQty, AKSI_TXT[r.aksi] || ''
  ]);
}

// TSV: tempel langsung ke Excel / Google Sheets. Satu sel = satu nilai (tab/enter di dalam teks dibuang).
export function toTsv(rows, namaSet) {
  return [kolomTabel(namaSet)].concat(barisTabel(rows)).map(l => l.map(bersih).join('\t')).join('\n');
}

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// HTML tabel bergaris: Excel/Sheets/Word menempelkannya sebagai tabel berformat (header tebal).
export function toHtml(rows, namaSet) {
  const td = (v, tebal) => `<td style="border:1px solid #999;padding:3px 6px;${tebal ? 'font-weight:bold;background:#eee;' : ''}">${esc(bersih(v))}</td>`;
  const head = `<tr>${kolomTabel(namaSet).map(h => td(h, true)).join('')}</tr>`;
  const body = barisTabel(rows).map(l => `<tr>${l.map(v => td(v)).join('')}</tr>`).join('');
  return `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px">${head}${body}</table>`;
}

// Format dua kolom (kode<TAB>qty) = persis yang dibaca "Tempel Komposisi" di Product Manager (crud-produk).
export function draftToTsv(items) {
  return items.map(it => `${bersih(it.kode)}\t${it.qty}`).join('\n');
}
export function draftToTsvLengkap(items) {
  return [['Kode', 'Nama', 'Qty']].concat(items.map(it => [it.kode, it.nama, it.qty]))
    .map(l => l.map(bersih).join('\t')).join('\n');
}
