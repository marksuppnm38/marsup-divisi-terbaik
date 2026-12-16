// Logika murni (tanpa DOM / Supabase) untuk Pembanding: dua sisi A dan B, masing-masing produk atau Clipboard.
//   Mode ATRIBUT   : dua produk satuan/SET kepala-lawan-kepala (gunting vs gunting, SET vs SET): baris = atribut.
//   Mode KOMPOSISI : isi SET vs Clipboard, atau isi SET vs isi SET: item disejajarkan (logika di set-banding-logic.js).
// Dipisah dari set-banding.js supaya bisa dites di Node.
import { bandingkan } from './auto-konversi/bandingkan.js';

const bersih = v => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const num = v => (v == null || v === '' || Number.isNaN(Number(v))) ? null : Number(v);
export const fmtRp = n => (n == null ? '' : 'Rp ' + Math.round(n).toLocaleString('id-ID'));
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const singkat = (s, n = 32) => { const t = bersih(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

export const isSetRow = r => !!r && String(r.tipe || '').toUpperCase() === 'SET';

// Mode apa yang tersedia untuk pasangan sisi (a, b)? Sisi = { kind: 'produk', row } | { kind: 'clipboard' }.
//   komposisi: ada SET di salah satu sisi dan sisi lainnya Clipboard atau SET. SET induk = SET di sisi A kalau keduanya SET.
//   atribut  : kedua sisi produk.
export function modeTersedia(a, b) {
  const adaA = !!a, adaB = !!b;
  if (!adaA || !adaB) return { atribut: false, komposisi: false, setSisi: null, alasan: 'Pilih dua sisi untuk dibandingkan.' };
  const produkA = a.kind === 'produk', produkB = b.kind === 'produk';
  const setA = produkA && isSetRow(a.row), setB = produkB && isSetRow(b.row);
  const atribut = produkA && produkB;
  let komposisi = false, setSisi = null;
  if (setA && (b.kind === 'clipboard' || setB)) { komposisi = true; setSisi = 'a'; }
  else if (setB && a.kind === 'clipboard') { komposisi = true; setSisi = 'b'; }
  let alasan = '';
  if (!atribut && !komposisi) alasan = 'Clipboard hanya bisa dibandingkan dengan SET. Pilih sebuah SET di sisi lainnya.';
  return { atribut, komposisi, setSisi, alasan };
}

// ── ATRIBUT ────────────────────────────────────────────────────────────────────────────────
// identitas: nilainya memang pasti berbeda antar produk (kode, AKD, KFA): tampil, tapi tidak dihitung sebagai "beda".
export const ATRIBUT = [
  { key: 'nama', label: 'Nama', teks: true },
  { key: 'tipe', label: 'Jenis' },
  { key: 'grub_set', label: 'Grub set' }, // SET & UNIT; baris dibuang di bandingAtribut kalau kedua sisi kosong
  { key: 'brand', label: 'Brand' },
  { key: 'spek', label: 'Spesifikasi', teks: true },
  { key: 'berat', label: 'Berat (gram)', angka: true },
  { key: 'harga', label: 'Harga e-Katalog', harga: true },
  { key: 'firm', label: 'Status e-Katalog v6' },
  { key: 'stok', label: 'Stok', pakai: 'stokStatus' },
  { key: 'kode', label: 'Kode', identitas: true },
  { key: 'kode_asli', label: 'Kode asli', identitas: true },
  { key: 'akd', label: 'No. AKD', identitas: true },
  { key: 'kfa', label: 'Kode KFA', identitas: true }
];

const TIPE_TXT = { SET: 'Set', UNIT: 'Unit', INSTRUMENT: 'Instrumen' };

// row = baris hasil cari / Clipboard; extra = { spesifikasi, berat_gram } dari tabel produk; isFirm = fungsi dari S.
export function profilProduk(row, extra, isFirm) {
  const r = row || {}, x = extra || {};
  const tipe = String(r.tipe || '').toUpperCase();
  const stok = r.stok_status ? `${r.stok_status}${r.stok_qty != null ? ' (' + r.stok_qty + ')' : ''}` : '';
  return {
    nama: bersih(r.nama_produk), tipe: TIPE_TXT[tipe] || bersih(r.tipe), grub_set: bersih(r.grub_set).toUpperCase(), brand: bersih(r.brand),
    spek: bersih(x.spesifikasi), berat: num(x.berat_gram),
    harga: num(r.harga_ekat), tahun_harga: r.tahun_harga || null,
    firm: typeof isFirm === 'function' ? (isFirm(r) ? 'Firm' : 'Belum firm') : '',
    stok, stokStatus: bersih(r.stok_status), kode: bersih(r.kode_produk), kode_asli: bersih(r.kode_asli), akd: bersih(r.no_akd), kfa: bersih(r.kode_kfa)
  };
}

const sama = (x, y) => (x == null || x === '' ? '' : String(x)).toLowerCase() === (y == null || y === '' ? '' : String(y)).toLowerCase();

export function bandingAtribut(pa, pb) {
  const rows = ATRIBUT.map(def => {
    const a = pa[def.key], b = pb[def.key];
    const ca = pa[def.pakai || def.key], cb = pb[def.pakai || def.key]; // nilai yang dibandingkan (bisa beda dari yang ditampilkan)
    const kosong = (ca == null || ca === '') && (cb == null || cb === '');
    const row = { key: def.key, label: def.label, a, b, identitas: !!def.identitas, teks: !!def.teks, harga: !!def.harga, angka: !!def.angka };
    if (def.teks) {
      const ab = bandingkan(a || '', b || ''), ba = bandingkan(b || '', a || '');
      row.tokA = ab.diminta; row.tokB = ba.diminta; // simetris: kata yang hanya ada di satu sisi ditandai di sisi itu
      row.sel = ab.selisih.map(s => `${s.nama}: ${s.minta} → ${s.ada}`);
      row.selData = ab.selisih.map(s => ({ nama: s.nama, a: s.minta, b: s.ada }));
      row.beda = !kosong && !sama(a, b);
    } else if (def.harga) {
      row.beda = a !== b && !(a == null && b == null);
      if (a != null && b != null && a !== b) {
        const d = b - a;
        row.selisihRp = d; row.selisihPct = a ? (d / a) * 100 : null;
      }
      row.tahunBeda = pa.tahun_harga != null && pb.tahun_harga != null && String(pa.tahun_harga) !== String(pb.tahun_harga);
      row.tahunA = pa.tahun_harga; row.tahunB = pb.tahun_harga;
    } else {
      row.beda = !kosong && !sama(ca, cb);
      if (def.pakai && !row.beda && !kosong && !sama(a, b)) row.info = 'jumlah berbeda'; // mis. stok READY (5) vs READY (31): bukan perbedaan
    }
    row.dihitung = row.beda && !def.identitas;
    row.kosongDua = kosong;
    return row;
  }).filter(r => r.key !== 'grub_set' || !r.kosongDua); // instrumen / set-unit tanpa grub set: tidak ada baris kosong
  const beda = rows.filter(r => r.dihitung).length;
  return { rows, ringkasan: ringkasanBeda(rows), jumlahBeda: beda, jumlahSama: rows.filter(r => !r.identitas && !r.beda && !((r.a == null || r.a === '') && (r.b == null || r.b === ''))).length };
}

// Ringkasan "bedanya apa" dalam satu baris chip. Selisih ukuran/ujung dari Nama dan Spesifikasi digabung (tidak dobel).
// Tiap chip: { label, a, b, ket }. Identitas (kode, AKD, KFA) tidak masuk.
export function ringkasanBeda(rows) {
  const out = [], seen = new Set();
  const tambah = (label, a, b, ket) => out.push({ label, a: a == null ? '' : String(a), b: b == null ? '' : String(b), ket: ket || '' });
  for (const r of rows) {
    if (!r.dihitung) continue;
    if (r.teks) {
      let ada = false;
      (r.selData || []).forEach(s => { ada = true; const k = s.nama.toLowerCase(); if (seen.has(k)) return; seen.add(k); tambah(s.nama[0].toUpperCase() + s.nama.slice(1), s.a, s.b); });
      if (!ada && !seen.has('teks:' + r.key)) { seen.add('teks:' + r.key); tambah(r.label, '', '', 'kata berbeda'); }
    } else if (r.harga) {
      const ket = r.selisihPct == null ? '' : `${r.selisihRp > 0 ? '+' : '−'}${Math.abs(r.selisihPct).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
      tambah('Harga', r.a == null ? 'tidak ada' : fmtRp(r.a), r.b == null ? 'tidak ada' : fmtRp(r.b), ket + (r.tahunBeda ? ' · tahun beda' : ''));
    } else tambah(r.label.replace(/ \(gram\)$/, ''), r.a, r.b);
  }
  return out;
}

// Teks "selisih" satu baris (dipakai di kolom Selisih tampilan dan di tabel yang disalin).
export function teksSelisih(r) {
  if (!r.beda || r.identitas) return ''; // identitas (kode, AKD, KFA) pasti berbeda: tidak perlu ditulis "Beda"
  if (r.harga) {
    if (r.selisihRp == null) return r.a == null ? 'Harga A tidak ada' : r.b == null ? 'Harga B tidak ada' : 'Beda';
    const arah = r.selisihRp > 0 ? 'B lebih mahal' : 'B lebih murah';
    const pct = r.selisihPct == null ? '' : ` (${Math.abs(r.selisihPct).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)`;
    return `${arah} ${fmtRp(Math.abs(r.selisihRp))}${pct}${r.tahunBeda ? ' · tahun harga berbeda' : ''}`;
  }
  if (r.sel && r.sel.length) return r.sel.join('; ');
  if (r.angka && r.a != null && r.b != null) return `selisih ${Math.abs(r.b - r.a)}`;
  return 'Beda';
}

const nilaiTeks = r => {
  if (r.harga) return [r.a == null ? '' : fmtRp(r.a) + (r.tahunA ? ` (${r.tahunA})` : ''), r.b == null ? '' : fmtRp(r.b) + (r.tahunB ? ` (${r.tahunB})` : '')];
  return [r.a == null ? '' : r.a, r.b == null ? '' : r.b];
};

export function atributToLines(hasil, labelA, labelB, hanyaBeda) {
  const head = ['Atribut', bersih(labelA) || 'A', bersih(labelB) || 'B', 'Selisih'];
  const body = hasil.rows.filter(r => !hanyaBeda || r.dihitung).map(r => { const [a, b] = nilaiTeks(r); return [r.label, a, b, teksSelisih(r)]; });
  return [head].concat(body);
}
export const atributToTsv = (hasil, la, lb, hb) => atributToLines(hasil, la, lb, hb).map(l => l.map(bersih).join('\t')).join('\n');
export function atributToHtml(hasil, la, lb, hb) {
  const td = (v, tebal) => `<td style="border:1px solid #999;padding:3px 6px;${tebal ? 'font-weight:bold;background:#eee;' : ''}">${esc(bersih(v))}</td>`;
  const [head, ...body] = atributToLines(hasil, la, lb, hb);
  return `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px"><tr>${head.map(h => td(h, true)).join('')}</tr>${body.map(l => `<tr>${l.map(v => td(v)).join('')}</tr>`).join('')}</table>`;
}

// ── KOMPOSISI ──────────────────────────────────────────────────────────────────────────────
// Teks status per jenis sisi-daftar. Untuk Clipboard teksnya sama persis dengan versi lama ("Tidak diminta", dst).
export function ketStatus(status, ctx) {
  const dasar = { persis: 'Sesuai', substitusi: 'Substitusi tersedia', beda_ukuran: 'Ukuran berbeda', tidak_dikenal: 'Kode tidak dikenal' };
  if (dasar[status]) return dasar[status];
  if (ctx.listKind === 'clipboard') return status === 'hanya_input' ? 'Tidak terdapat di SET' : 'Tidak diminta';
  return status === 'hanya_input' ? `Hanya di ${ctx.labList}` : `Hanya di ${ctx.labSet}`;
}

// Huruf sisi (A/B) untuk SET induk dan sisi daftar. ctx.setDiKiri === false hanya saat SET ada di sisi B (A = Clipboard).
export function hurufSisi(ctx) {
  return ctx && ctx.setDiKiri === false ? { set: 'B', list: 'A' } : { set: 'A', list: 'B' };
}

// Tombol keputusan per baris: [aksi, label]. Untuk pasangan item, urutan tombol selalu "Pakai A" lalu "Pakai B"
// (sama dengan letak kartunya); aksi 'tetap' = item SET induk, 'ganti' = item sisi daftar.
export function pilihanKomposisi(ctx) {
  const h = hurufSisi(ctx);
  const pasangan = [['tetap', `Pakai ${h.set}`], ['ganti', `Pakai ${h.list}`]];
  if (h.set === 'B') pasangan.reverse();
  return {
    substitusi: pasangan,
    beda_ukuran: pasangan,
    hanya_input: [['abaikan', 'Abaikan'], ['tambah', 'Tambah']],
    hanya_set: [['tetap', 'Pertahankan'], ['buang', 'Hapus']]
  };
}

// Chip kolom "Bedanya" pada baris tertutup: hanya dari data RPC yang sudah ada (tanpa lookup tambahan).
// Tiap chip: { teks, jenis: 'beda' | 'netral' | 'sama' }. Urutan qty mengikuti letak A → B.
export function chipPasangan(r, ctx) {
  const h = hurufSisi(ctx), clip = ctx.listKind === 'clipboard';
  if (r.status === 'hanya_set') return [{ teks: clip ? 'Tidak diminta' : `Hanya di ${h.set}`, jenis: 'netral' }];
  if (r.status === 'hanya_input') return [{ teks: clip ? 'Tidak terdapat di SET' : `Hanya di ${h.list}`, jenis: 'netral' }];
  if (r.status === 'tidak_dikenal') return [{ teks: 'Kode tidak dikenal', jenis: 'netral' }];
  const qtyA = h.set === 'A' ? r.setQty : r.inQty, qtyB = h.set === 'A' ? r.inQty : r.setQty;
  const qty = qtyA != null && qtyB != null && qtyA !== qtyB ? [{ teks: `Qty ${qtyA} → ${qtyB}`, jenis: 'beda' }] : [];
  if (r.status === 'persis') return qty.length ? qty : [{ teks: 'Sesuai', jenis: 'sama' }];

  const namaA = h.set === 'A' ? r.setNama : r.inNama, namaB = h.set === 'A' ? r.inNama : r.setNama;
  const out = [];
  const mm = Math.abs(r.selisihMm || 0);
  if (mm) out.push({ teks: `Ukuran Δ ${(mm / 10).toLocaleString('id-ID', { maximumFractionDigits: 2 })} cm`, jenis: 'beda' });
  bandingkan(namaA || '', namaB || '').selisih.forEach(s => {
    if (s.kelas === 'size' && mm) return;
    out.push({ teks: `${s.nama[0].toUpperCase()}${s.nama.slice(1)} ${s.minta} → ${s.ada}`, jenis: 'beda' });
  });
  if (!out.length) out.push({ teks: ketStatus(r.status, ctx), jenis: 'beda' });
  return out.concat(qty);
}

// Urutan calon pembanding untuk item yang tidak punya pasangan: yang paling banyak kata samanya di atas
// (urutan asli dipertahankan kalau seri). Hanya bantuan memilih; tidak ada yang dipasangkan otomatis.
export function urutKandidat(nama, kandidat) {
  const kata = t => new Set(String(t || '').toUpperCase().split(/[^A-Z0-9]+/).filter(k => /[A-Z]{3,}/.test(k)));
  const acuan = kata(nama);
  const skor = k => [...kata(k.nama)].filter(x => acuan.has(x)).length;
  return kandidat.map((k, i) => ({ k, i, s: skor(k) })).sort((x, y) => (y.s - x.s) || (x.i - y.i)).map(x => x.k);
}

// Potongan teks { t, beda } untuk menyorot bagian yang berbeda pada nama dua item (A dan B), simetris.
export function potongNama(a, b) {
  const potong = (x, y) => {
    const out = [];
    bandingkan(x || '', y || '').diminta.forEach(tok => {
      const prev = out[out.length - 1];
      const satuan = /^(CM|MM)$/i.test(tok.core); // "18 CM": satuan ikut disorot bersama angkanya
      const beda = !!tok.mark || (satuan && !!prev && prev.beda);
      const t = `${tok.pre}${tok.core}${tok.post}`;
      if (prev && prev.beda === beda) prev.t += ' ' + t; else out.push({ t, beda });
    });
    return out;
  };
  return [potong(a, b), potong(b, a)];
}

// Sama untuk kode produk, per segmen yang dipisah "-".
export function potongKode(a, b) {
  const sa = String(a || '').split('-'), sb = String(b || '').split('-');
  const tandai = (x, y) => x.map((t, i) => ({ t, beda: t !== y[i] }));
  return [tandai(sa, sb), tandai(sb, sa)];
}

// Tabel salin untuk SET vs SET (kolom kiri = A, kanan = B; SET induk = A). Untuk Clipboard dipakai toTsv/toHtml lama
// (set-banding-logic.js) supaya format yang sudah dipakai di Sheets tidak berubah.
const AKSI_TXT = { ganti: 'Diganti', buang: 'Dihapus', tambah: 'Ditambahkan' };
export function kolomSetVsSet(labA, labB) {
  return ['No', `Kode di ${labA}`, `Nama di ${labA}`, `Qty di ${labA}`, 'Status', `Kode di ${labB}`, `Nama di ${labB}`, `Qty di ${labB}`, 'Perubahan di SET baru'];
}
export function barisSetVsSet(rows, ctx) {
  return rows.map((r, i) => [i + 1, r.setKode, r.setNama, r.setQty == null ? '' : r.setQty, ketStatus(r.status, ctx),
    r.inKode, r.inNama, r.inQty == null ? '' : r.inQty, AKSI_TXT[r.aksi] || '']);
}
export const setVsSetToTsv = (rows, ctx) => [kolomSetVsSet(ctx.labSet, ctx.labList)].concat(barisSetVsSet(rows, ctx)).map(l => l.map(bersih).join('\t')).join('\n');
export function setVsSetToHtml(rows, ctx) {
  const td = (v, tebal) => `<td style="border:1px solid #999;padding:3px 6px;${tebal ? 'font-weight:bold;background:#eee;' : ''}">${esc(bersih(v))}</td>`;
  return `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11px"><tr>${kolomSetVsSet(ctx.labSet, ctx.labList).map(h => td(h, true)).join('')}</tr>${barisSetVsSet(rows, ctx).map(l => `<tr>${l.map(v => td(v)).join('')}</tr>`).join('')}</table>`;
}

// Peta kode → { nama, qty } dari isi SET (hasil get_set_items), dipakai sebagai "daftar" untuk RPC bandingkan_input_set.
export function petaDariItemSet(items) {
  const m = new Map();
  (items || []).forEach(it => {
    const k = it.kode_produk;
    if (!k) return;
    const q = Math.max(1, num(it.qty) || 1);
    if (m.has(k)) m.get(k).qty += q; else m.set(k, { nama: it.nama_produk || '', qty: q });
  });
  return m;
}
