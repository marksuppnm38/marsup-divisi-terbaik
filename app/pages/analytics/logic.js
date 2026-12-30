// app/pages/analytics/logic.js
// Logika MURNI modul Analytics & Trends (tanpa DOM / jaringan, dites node --test lewat logic.test.mjs).
// Yang ada di sini: format angka, normalisasi filter, urutan, bentuk TSV / baris Excel, kuadran, tren, deep link.
// Yang TIDAK ada di sini (hidup di SQL, satu sumber kebenaran): normalisasi teks, keluarga, pemetaan sebab, status order.

export const FILTER_KEY = 'pnm_analytics_filter_v1';          // sessionStorage (bukan table-preset: itu serah-terima sekali pakai)
export const PERIODE = ['30', '90', 'semua'];
export const KONTEKS = ['SET', 'INSTRUMENT', 'UNIT'];         // tanpa 'semua': set, instrumen, unit tak sebanding dalam satu ranking
export const KANAL = ['', 'RMP EKAT', 'RETAIL', 'KONSINYASI'];  // '' = semua (kartu 3)

const pad2 = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// ── Format ──────────────────────────────────────────────────────────────────────────────
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
export function fmtInt(v) {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n).toLocaleString('id-ID') : '—';
}
export function fmtRp(v) {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? 'Rp ' + Math.round(n).toLocaleString('id-ID') : '—';
}
/** Selisih bertanda: "+Rp 1.000" / "−Rp 1.000" / "Rp 0"; null -> "—". */
export function fmtSelisihRp(v) {
  if (v == null || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  if (Math.round(n) === 0) return 'Rp 0';
  return (n > 0 ? '+' : '−') + 'Rp ' + Math.abs(Math.round(n)).toLocaleString('id-ID');
}
export function fmtPersen(a, b) {
  const x = Number(a), y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y) || y <= 0) return '—';
  const p = (x / y) * 100;
  return (p < 10 && p > 0 ? p.toFixed(1) : String(Math.round(p))).replace('.', ',') + '%';
}
/** '2026-07-07' -> '7 Jul 2026'. Tidak lewat Date supaya tidak geser zona waktu. */
export function fmtTanggal(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '—';
  return `${Number(m[3])} ${NAMA_BULAN[Number(m[2]) - 1]} ${m[1]}`;
}
/** '2026-07-01' -> 'Jul 26' (label sumbu tren bulanan). */
export function fmtBulan(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
  return m ? `${NAMA_BULAN[Number(m[2]) - 1]} ${m[1].slice(2)}` : '—';
}

// ── Label (wording selaras konversian/permintaan-rs.js: AM_WHY) ─────────────────────────
export const LABEL_SEBAB = {
  kamus: 'Istilah belum ada di kamus', katalog: 'Tidak ada di katalog/riwayat', lain_brand: 'Ada di brand lain',
  belum_firm: 'Belum siap / firm belum dicek', spesifikasi: 'Spesifikasi beda', ambigu: 'Ambigu',
  ada_usulan: 'Ada usulan (bukan penyebab gagal)', error: 'Error resolver', tanpa_log: 'Tanpa log (sebab tidak bisa dipulihkan)',
  lainnya: 'Lainnya',
};
export const URUT_SEBAB = ['kamus', 'katalog', 'lain_brand', 'belum_firm', 'spesifikasi', 'ambigu', 'ada_usulan', 'error', 'lainnya', 'tanpa_log'];
export function labelSebab(k) { return LABEL_SEBAB[k] || String(k || '—'); }
export const LABEL_KELAS = { terpenuhi: 'Terpenuhi', miss: 'Miss', belum_diproses: 'Belum diproses', status_lain: 'Status lain' };
export const LABEL_SINYAL = { sudah_klik: 'Sudah klik e-Kat', jadi_sph: 'SPH beredar', tanpa_sinyal: 'Tanpa sinyal' };
export const LABEL_SUMBER = { tautan: 'tautan produk', log: 'log automatch', belajar: 'dipelajari dari terpenuhi', teks: 'teks' };

// ── Filter global ───────────────────────────────────────────────────────────────────────
export function normalizeFilter(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const periode = PERIODE.includes(String(r.periode)) ? String(r.periode) : '90';
  const k = String(r.konteks || '').toUpperCase();
  return { periode, konteks: KONTEKS.includes(k) ? k : 'INSTRUMENT' };
}
/** Teks tersimpan di sessionStorage -> filter sah (rusak / kosong -> bawaan). */
export function parseFilter(text) {
  try { return normalizeFilter(JSON.parse(text)); } catch { return normalizeFilter(null); }
}
export const serializeFilter = (f) => JSON.stringify(normalizeFilter(f));
/** Filter -> parameter RPC. `hariIni` = Date (disuntik supaya bisa dites). */
export function filterToParams(filter, hariIni = new Date()) {
  const f = normalizeFilter(filter);
  const p = { p_dari: null, p_sampai: null, p_konteks: f.konteks || null };
  if (f.periode !== 'semua') {
    const d = new Date(hariIni.getFullYear(), hariIni.getMonth(), hariIni.getDate() - Number(f.periode));
    p.p_dari = isoDate(d);
  }
  return p;
}

// ── Urutan ──────────────────────────────────────────────────────────────────────────────
/** Urut stabil; angka dibandingkan sebagai angka, sisanya teks (locale id). null selalu di akhir. */
export function sortRows(rows, key, dir = 'desc') {
  const s = dir === 'asc' ? 1 : -1;
  return rows.map((r, i) => [r, i]).sort((a, b) => {
    const x = a[0][key], y = b[0][key];
    const xn = x == null || x === '', yn = y == null || y === '';
    if (xn || yn) return xn && yn ? a[1] - b[1] : xn ? 1 : -1;
    const c = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), 'id');
    return c ? c * s : a[1] - b[1];
  }).map((p) => p[0]);
}

// ── Salin TSV / baris Excel ─────────────────────────────────────────────────────────────
// columns: [{ key, label, fmt?: 'text'|'int'|'rp', get?: (row) => nilai }]
const cell = (c, row) => (c.get ? c.get(row) : row[c.key]);
const tsvSafe = (v) => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
export function toTSV(columns, rows) {
  const head = columns.map((c) => tsvSafe(c.label)).join('\t');
  return [head, ...rows.map((r) => columns.map((c) => tsvSafe(cell(c, r))).join('\t'))].join('\n');
}
/** Baris untuk writeTableXlsx: array of array sejajar `columns`; angka tetap angka, kosong -> null. */
export function toExcelRows(columns, rows) {
  return rows.map((r) => columns.map((c) => {
    const v = cell(c, r);
    if (v == null || v === '') return null;
    return (c.fmt === 'int' || c.fmt === 'rp') ? (Number.isFinite(Number(v)) ? Number(v) : null) : String(v);
  }));
}
/** Kolom untuk writeTableXlsx dari definisi kolom kita (fmt 'int'|'rp'|'text', lebar bawaan). */
export function toExcelColumns(columns) {
  return columns.map((c) => ({ label: c.label, fmt: c.fmt === 'rp' ? 'rp' : c.fmt === 'int' ? 'int' : 'text', w: c.w || (c.fmt ? 14 : 28) }));
}

// ── Tren bulanan (bar CSS, angka mentah) ────────────────────────────────────────────────
/** Daftar bulan unik terurut dari seluruh deret `tren` ([{bulan, ...}]) semua baris. */
export function daftarBulan(rowsDenganTren) {
  const set = new Set();
  (rowsDenganTren || []).forEach((r) => (r.tren || []).forEach((t) => t && t.bulan && set.add(String(t.bulan).slice(0, 10))));
  return [...set].sort();
}
/** Deret sejajar `bulan` (0 untuk bulan kosong) + tinggi bar 0..100 relatif ke maksimum deret itu sendiri. */
export function trenBars(tren, bulan, field = 'n_rs') {
  const byBulan = new Map((tren || []).map((t) => [String(t.bulan).slice(0, 10), num(t[field])]));
  const vals = bulan.map((b) => byBulan.get(b) || 0);
  const max = Math.max(1, ...vals);
  return bulan.map((b, i) => ({ bulan: b, nilai: vals[i], tinggi: vals[i] > 0 ? Math.max(6, Math.round((vals[i] / max) * 100)) : 0 }));
}
export function lebarBar(nilai, maks) {
  const v = num(nilai), m = num(maks);
  return m > 0 && v > 0 ? Math.max(2, Math.round((v / m) * 100)) : 0;
}

// ── Kuadran kartu 3 ─────────────────────────────────────────────────────────────────────
export const LABEL_KUADRAN = {
  laku: 'Laku & sering diminta', tak_dipesan: 'Sering diminta, tak pernah dipesan',
  jarang_diminta: 'Dipesan tapi jarang diminta', sepi: 'Sepi dua-duanya',
};
export function median(arr) {
  const a = arr.map(Number).filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return 0;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
/** Ambang = median qty di antara baris yang nilainya > 0 (supaya baris nol tidak menekan ambang ke 0). */
export function ambangKuadran(rows) {
  return {
    diminta: median(rows.map((r) => num(r.qty_diminta)).filter((x) => x > 0)),
    dipesan: median(rows.map((r) => num(r.qty_dipesan)).filter((x) => x > 0)),
  };
}
export function kuadran(row, ambang) {
  const d = num(row.qty_diminta), p = num(row.qty_dipesan);
  const sering = d > 0 && d >= ambang.diminta, laku = p > 0 && p >= ambang.dipesan;
  if (sering && laku) return 'laku';
  if (d > 0 && p <= 0) return 'tak_dipesan';
  if (p > 0 && !sering) return 'jarang_diminta';
  if (sering && p > 0) return 'laku';
  return 'sepi';
}
export function hitungKuadran(rows) {
  const ambang = ambangKuadran(rows);
  const hasil = { laku: 0, tak_dipesan: 0, jarang_diminta: 0, sepi: 0 };
  const dengan = rows.map((r) => { const k = kuadran(r, ambang); hasil[k]++; return { ...r, kuadran: k }; });
  return { ambang, hitung: hasil, rows: dengan };
}

// ── Dampak harga (kartu 5) ──────────────────────────────────────────────────────────────
/** Pisah ketikan banyak kode (koma / titik koma / baris baru); buang kosong dan duplikat; maks 20. */
export function pecahKode(text) {
  const out = [];
  String(text || '').split(/[,;\n\r]+/).map((s) => s.trim()).filter(Boolean).forEach((s) => { if (!out.includes(s)) out.push(s); });
  return out.slice(0, 20);
}
/** Parse angka ketikan what-if: "105.535.000", "105535000", "1,5" (koma = desimal bila tak ada titik ribuan). null bila tak sah / <= 0. */
export function parseHargaBaru(text) {
  let s = String(text == null ? '' : text).replace(/[Rr][Pp]\.?|\s/g, '');
  if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
  else if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
/** Hitung ulang what-if di klien (verifikasi tampilan; angka resmi tetap dari RPC): qty × (baru − snapshot). */
export function dampakBaris(row, hargaBaru) {
  if (hargaBaru == null || row.harga_snapshot == null) return null;
  return num(row.qty) * (hargaBaru - num(row.harga_snapshot));
}
export function totalDampak(rows, hargaBaru) {
  let t = 0, ada = false;
  (rows || []).forEach((r) => { const d = dampakBaris(r, hargaBaru); if (d != null) { t += d; ada = true; } });
  return ada ? t : null;
}
export function umurLabel(hari) {
  if (hari == null || hari === '') return '—';
  const h = Number(hari);
  if (!Number.isFinite(h)) return '—';
  return h < 1 ? 'hari ini' : h < 60 ? `${Math.round(h)} hari` : `${Math.round(h / 30)} bln`;
}

// ── Deep link (halaman ini tidak menulis data apa pun; hanya mengarahkan) ──────────────
const NAV_SAH = new Set(['/konversian/dictionary', '/konversian/cari', '/dashboard', '/crud-produk']);
export function deepLink(tujuan) { return NAV_SAH.has(tujuan) ? tujuan : null; }
export const LINK_KAMUS = '/konversian/dictionary';   // aksi tambah alias untuk bucket `kamus`
export const LINK_KATALOG = '/konversian/cari';       // cari kandidat produk untuk bucket `katalog`

// ── Tab & halaman (supaya halaman tidak memanjang tanpa batas) ───────────────────────────
export const TAB_KEY = 'pnm_analytics_tab_v1';
export const TABS = [
  { id: 'demand', label: 'Permintaan', pakaiFilter: true },
  { id: 'miss', label: 'Tidak terpenuhi', pakaiFilter: true },
  { id: 'dvd', label: 'Diminta vs dipesan', pakaiFilter: true },
  { id: 'dampak', label: 'Dampak harga', pakaiFilter: false },
  { id: 'kesiapan', label: 'Kualitas data', pakaiFilter: false, tombol: true },   // dibuka dari topbar, bukan tab
];
export function normalizeTab(t) { return TABS.some((x) => x.id === t) ? t : 'demand'; }
/** Tab berikutnya (delta +1 / -1), memutar. Dipakai tombol panah pada tablist. */
export function tabBerikut(cur, delta) {
  const t = TABS.filter((x) => !x.tombol);
  const i = Math.max(0, t.findIndex((x) => x.id === cur));
  return t[(i + (delta < 0 ? -1 : 1) + t.length) % t.length].id;
}
export const UKURAN_HALAMAN = 15;
/** Potong baris per halaman; nomor halaman dijepit ke rentang sah. */
export function paginate(rows, page, size = UKURAN_HALAMAN) {
  const total = rows.length, ukuran = Math.max(1, Math.floor(size) || UKURAN_HALAMAN);
  const pages = Math.max(1, Math.ceil(total / ukuran));
  const p = Math.min(pages, Math.max(1, Math.floor(Number(page)) || 1));
  const start = (p - 1) * ukuran;
  return { rows: rows.slice(start, start + ukuran), page: p, pages, total, dari: total ? start + 1 : 0, sampai: Math.min(total, start + ukuran) };
}