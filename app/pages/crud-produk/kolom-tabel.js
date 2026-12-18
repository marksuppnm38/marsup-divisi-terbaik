// crud-produk/kolom-tabel.js
// Kolom tabel list Produk yang bisa diatur sendiri: pilih kolom apa yang tampil, atur urutannya,
// atau pakai preset ("Harga & Link", "AKD lengkap", dst). Pilihan disimpan per browser (localStorage).
//
// Pola sama dengan copy.js: tanpa state global index.js. Semua yang butuh data/helper index.js
// dioper lewat `helpers`. Modul ini hanya tahu cara menggambar header, sel baris, dan popover pilihan.
//
// Export ("Export tampilan ini") memakai definisi kolom yang SAMA: tiap kolom punya `xl` (kolom Excel yang
// dihasilkan: label, format, lebar, cara ambil nilai). Satu kolom bisa jadi >1 kolom Excel (Stok -> Status + Qty).
// Jadi yang diexport = persis kolom & urutan yang terlihat di layar; tidak ada daftar kolom kedua yang bisa melenceng.
//
// Kolom "Kode Produk" selalu tampil dan selalu pertama: kotak pilih (checkbox salin) dan penanda
// "baru diubah" menempel di sel itu. Tombol "Salin" di ujung baris juga selalu ada.
//
// Sumber data TIDAK diduplikasi:
//   - kolom yang ada di baris list (kode, nama, tipe, golongan, link_v6, status_inaproc, is_active, updated_at)
//     dibaca langsung dari baris yang sudah dimuat loadProduk()
//   - harga & No. AKD: cache milik copy.js (helpers.extraOf / helpers.akdNoOf), sudah dimuat sebelum render
//   - stok: helpers.stokCell (cache stok index.js)
//   - Nama AKD (deskripsi AKD) dan Keluarga set: data baru, diambil modul ini sendiri HANYA kalau kolomnya tampil.
//     Keluarga set dibaca dari baris kalau sudah ada (jalur filter Keluarga memuat baris dari view v_produk_keluarga),
//     kalau belum dari view yang sama per id halaman (lihat keluarga.js).
//   - Kategori, Spesialisasi, Jenis, Sumber klasifikasi (`needs: 'klas'`): dari kolom produk (klasifikasi.js)
//     (klasifikasi.js, dimuat sekali lalu dibaca per id -- sama dengan yang dipakai filternya).
import { parseLinkV6, sembunyikanAkdPlaceholder } from './ui-utils.js';
import { fetchKeluargaMap, pesanKeluarga } from './keluarga.js';
import { muatKlasIds, klasOf, pesanKlasifikasi, katNama, spesTeks, spesNama, sumberLabel, perluCek } from './klasifikasi.js';
import { grubSetChipHtml, punyaGrubSet, normGrubSet } from '../../../shared/grub-set.js';
import { lengkapiGrub } from './grub.js';

const LS_KEY = 'pnm_crud_produk_tbl_cols_v1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const dash = '<span class="stok stok-none">—</span>';
const rupiah = (v) => (v == null || v === '' || !Number.isFinite(Number(v))) ? dash : 'Rp ' + Number(v).toLocaleString('id-ID');
const tglPendek = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return dash;
  return `<span title="${esc(d.toLocaleString('id-ID'))}">${esc(d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }))}</span>`;
};

const rawNum = (v) => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
// Nilai stok = qty x harga E-Katalog; hanya ada kalau qty > 0 dan harga ada (definisi sama dengan export lama).
const nilaiOf = (p, c) => {
  const sk = c.h.stokOf(p.id), ekat = rawNum(c.x && c.x.ekatalog);
  const qty = sk && sk.qty != null ? Number(sk.qty) : null;
  return qty != null && Number.isFinite(qty) && qty > 0 && ekat != null ? qty * ekat : null;
};

// Teks satu sel salinan: angka polos (tanpa "Rp" / pemisah ribuan) supaya terbaca sebagai angka di Excel / Sheets;
// TAB & newline dibuang supaya kolom di sheet tidak bergeser; kosong -> ''.
export const tsvCell = (v) => (v == null ? '' : typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v).replace(/[\t\r\n]+/g, ' ').trim());

// ctx tiap sel: { h: helpers, x: harga/AKD (atau null), akdNama: [{no, nama}], keluarga, klas: klasifikasi (atau undefined), flags: html "Perlu dicek" }
// td: kelas tambahan sel; num: rata kanan angka; locked: tidak bisa disembunyikan/dipindah.
//
// Salin ("yang terlihat = yang tersalin"): SATU kolom tampil = SATU kolom hasil salin, urut sama, judul = judul kolom di layar.
// Nilainya `cp(p, c)` kalau ada, kalau tidak `xl[0].get` (nilai Excel kolom itu). `cp` hanya dipakai bila isi sel di layar
// BEDA dengan nilai Excel-nya (AKD: layar = nomor AKD, Excel = label status; Stok: layar = angka / label, Excel = 2 kolom).
// cpUses = data tambahan yang dibutuhkan `cp` (kalau beda dengan `uses` untuk export).
const TIPE_LABEL = { INSTRUMENT: 'Instrumen', SET: 'Set', UNIT: 'Unit' };
export const TABLE_COLS = [
  { key: 'kode', label: 'Kode Produk', locked: true, td: 'kode-cell',
    render: (p, c) => `${esc(p.kode_produk)}${c.h.btn('kode', 'Salin kode produk')}`,
    xl: [{ id: 'kode', label: 'Kode Produk', w: 22, get: (p) => p.kode_produk }] },
  { key: 'nama', label: 'Nama Produk', td: 'nama-cell',
    render: (p, c) => `${esc(p.nama_produk || '—')}${c.h.btn('nama', 'Salin nama produk')}${c.h.verified(p.id)}`,
    xl: [{ id: 'nama', label: 'Nama Produk', w: 45, get: (p) => p.nama_produk }] },
  { key: 'tipe', label: 'Tipe', td: 'tipe-cell',
    render: (p) => (p.tipe ? `<span class="tipe-pill tipe-${esc(String(p.tipe).toLowerCase())}">${esc(TIPE_LABEL[p.tipe] || p.tipe)}</span>` : '—'),
    // Di layar: label manusia (Instrumen). Disalin: nilai data aslinya (INSTRUMENT) supaya bisa ditempel balik ke Bulk / sheet.
    cp: (p) => p.tipe || '',
    xl: [{ label: 'Tipe', fmt: 'center', w: 12, get: (p) => p.tipe }] },
  { key: 'grub', label: 'Grub set', td: 'tipe-cell', needs: 'grub',
    // Set / unit tanpa label sengaja ditandai; instrumen memang tidak punya grub set.
    render: (p, c) => !punyaGrubSet(p.tipe) ? '—' : (grubSetChipHtml(c.grub, esc) || '<span class="flag flag-mute">Belum diisi</span>'),
    xl: [{ label: 'Grub Set', fmt: 'center', w: 10, get: (p, c) => (punyaGrubSet(p.tipe) ? normGrubSet(c.grub) : null) }] },
  { key: 'golongan', label: 'Golongan', td: 'tipe-cell',
    render: (p, c) => p.golongan ? `${esc(p.golongan)}${c.h.btn('golongan', 'Salin golongan')}` : '—',
    xl: [{ label: 'Golongan', w: 18, get: (p) => p.golongan }] },
  // Keluarga set = nama dasar set tanpa nomor varian (MAYOR S. 2 -> MAYOR S). Hanya set yang punya keluarga.
  { key: 'keluarga', label: 'Keluarga set', td: 'tipe-cell', needs: 'keluarga',
    render: (p, c) => c.keluarga ? esc(c.keluarga) : '—',
    xl: [{ id: 'keluarga', label: 'Keluarga Set', w: 34, get: (p, c) => c.keluarga || null }] },
  // Kategori / Spesialisasi / Jenis / Sumber klasifikasi: kolom di tabel produk (klasifikasi.js), diisi backfill dari klasifikasi
  // otomatis lalu dikoreksi manual. Produk yang belum punya kategori maupun spesialisasi: "—". Unit & alat tidak punya
  // spesialisasi (sel "—", bukan "Tanpa spesialisasi").
  { key: 'kategori', label: 'Kategori', td: 'tipe-cell', needs: 'klas',
    render: (p, c) => (c.klas ? esc(katNama(c.klas.kategori)) : '—'),
    xl: [{ label: 'Kategori', w: 20, get: (p, c) => (c.klas ? katNama(c.klas.kategori) : null) }] },
  { key: 'spes', label: 'Spesialisasi', td: 'tipe-cell', needs: 'klas',
    render: (p, c) => {
      const t = spesTeks(c.klas);
      if (t == null) return '—';
      return `${esc(t)}${c.klas.mikro ? ' <span class="tipe-chip">mikro</span>' : ''}${perluCek(c.klas) ? ' <span class="flag flag-warn" title="Klasifikasi ini dugaan sistem / belum ada petunjuk — perlu dicek">dicek</span>' : ''}`;
    },
    xl: [{ label: 'Spesialisasi', w: 24, get: (p, c) => spesTeks(c.klas) }] },
  { key: 'jenis', label: 'Jenis (instrumen)', td: 'tipe-cell', needs: 'klas',
    render: (p, c) => (c.klas && c.klas.jenis ? esc(spesNama(c.klas.jenis)) : '—'),
    xl: [{ label: 'Jenis', w: 18, get: (p, c) => (c.klas && c.klas.jenis ? spesNama(c.klas.jenis) : null) }] },
  // Dua kolom Excel: sumbernya + penanda "perlu dicek" (dasar menyaring dugaan sebelum dipakai untuk pengajuan izin edar).
  { key: 'klas_sumber', label: 'Sumber klasifikasi', td: 'tipe-cell', needs: 'klas',
    render: (p, c) => {
      if (!c.klas) return '—';
      const l = sumberLabel(c.klas);
      return l ? (perluCek(c.klas) ? `<span class="flag flag-warn">${esc(l)}</span>` : esc(l)) : '—';
    },
    xl: [
      { label: 'Sumber Klasifikasi', w: 24, get: (p, c) => sumberLabel(c.klas) || null },
      { label: 'Klasifikasi Perlu Dicek', fmt: 'center', w: 14, get: (p, c) => (perluCek(c.klas) ? 'Ya' : null) },
    ] },
  { key: 'brand', label: 'Brand', td: 'tipe-cell',
    render: (p) => p.brand ? esc(p.brand) : '—',
    xl: [{ label: 'Brand', fmt: 'center', w: 12, get: (p) => p.brand || null }] },
  { key: 'akd', label: 'AKD', td: 'akd-cell',
    render: (p, c) => `${c.h.seal(p)}${c.h.akdNoOf(p.id).length ? c.h.btn('akd', 'Salin No. AKD') : ''}`,
    xl: [{ label: 'Status AKD', fmt: 'status', w: 15, get: (p, c) => c.h.sealLabel(p.status_akd) }],
    // Di layar sel ini berisi nomor AKD (label status hanya kalau nomornya belum ada) -> itu juga yang disalin, bukan label-nya.
    cpUses: ['extra'],
    cp: (p, c) => { const l = c.h.akdNoOf(p.id); return l.length ? l.join(', ') : c.h.sealLabel(p.status_akd); } },
  { key: 'no_akd', label: 'No. AKD', td: 'mono-cell', uses: ['extra'],
    render: (p, c) => { const l = c.h.akdNoOf(p.id); return l.length ? `<span title="${esc(l.join(', '))}">${esc(l.join(', '))}</span>${c.h.btn('akd', 'Salin No. AKD')}` : '—'; },
    xl: [{ label: 'No. AKD', w: 24, get: (p, c) => c.h.akdNoOf(p.id).join(', ') }] },
  { key: 'nama_akd', label: 'Nama AKD', td: 'wrap-cell', needs: 'akdNama',
    render: (p, c) => c.akdNama.length ? c.akdNama.map((a) => `<div title="${esc(a.no)}">${esc(a.nama || a.no)}</div>`).join('') : '—',
    xl: [{ label: 'Nama AKD', w: 38, get: (p, c) => c.akdNama.map((a) => a.nama || a.no).join('; ') }] },
  { key: 'ekat', label: 'Harga E-Katalog', num: true, td: 'harga-cell', uses: ['extra'],
    render: (p, c) => { const v = c.x && c.x.ekatalog; return rupiah(v) + (v != null ? c.h.btn('ekat', 'Salin harga E-Katalog') : ''); },
    xl: [{ id: 'ekat', label: 'Harga E-Katalog', fmt: 'rp', w: 16, get: (p, c) => rawNum(c.x && c.x.ekatalog) }] },
  { key: 'swasta', label: 'Harga Swasta', num: true, td: 'harga-cell', uses: ['extra'],
    render: (p, c) => { const v = c.x && c.x.swasta; return rupiah(v) + (v != null ? c.h.btn('swasta', 'Salin harga swasta') : ''); },
    xl: [{ label: 'Harga Swasta', fmt: 'rp', w: 16, get: (p, c) => rawNum(c.x && c.x.swasta) }] },
  { key: 'tahun', label: 'Tahun Harga', td: 'tipe-cell', uses: ['extra'],
    render: (p, c) => (c.x && c.x.tahun != null) ? esc(c.x.tahun) : '—',
    xl: [{ label: 'Tahun Harga', fmt: 'center', w: 11, get: (p, c) => (c.x && c.x.tahun != null ? c.x.tahun : null) }] },
  { key: 'link', label: 'Link E-Katalog (V6)', td: 'link-cell',
    render: (p, c) => {
      const l = parseLinkV6(p.link_v6);
      if (l.state === 'kosong') return '—';
      if (!l.url) return `<span class="link-bad" title="${esc(l.catatan)}">Bukan URL</span>`;
      // Link + catatan (mis. "MIKOM ONLY"): bukan link siap pakai -> jangan tampil sebagai link & tanpa tombol salin.
      if (l.state === 'catatan') return `<span class="link-note" title="${esc(p.link_v6)}"><i class="ti ti-alert-circle"></i> ${esc(l.catatan.slice(0, 40) || 'Ada catatan')}</span>`;
      const label = l.url.replace(/^https?:\/\//i, '');
      return `<a class="link-v6" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(p.link_v6)}">${esc(label)}</a>${c.h.btn('link', 'Salin link V6')}`;
    },
    xl: [{ label: 'Link V6', fmt: 'link', w: 40, get: (p) => p.link_v6 }] },
  { key: 'status_inaproc', label: 'Status INAPROC', td: 'tipe-cell',
    render: (p) => esc(p.status_inaproc || '—'),
    xl: [{ label: 'Status INAPROC', fmt: 'status', w: 16, get: (p) => p.status_inaproc }] },
  { key: 'stok', label: 'Stok', num: true, uses: ['stok'],
    render: (p, c) => c.h.stokCell(p.id),
    xl: [
      { label: 'Status Stok', fmt: 'status', w: 18, get: (p, c) => { const sk = c.h.stokOf(p.id); return (sk && c.h.stokLabel[sk.status]) || null; } },
      { id: 'qty', label: 'Qty Stok', fmt: 'int', w: 10, get: (p, c) => { const sk = c.h.stokOf(p.id); return sk ? rawNum(sk.qty) : null; } },
    ],
    // Di layar: READY = angka qty ("12 siap"), selain itu teks status. Disalin dalam SATU kolom: angka bila READY, selain itu label status.
    cp: (p, c) => {
      const sk = c.h.stokOf(p.id);
      if (!sk || !c.h.stokLabel[sk.status]) return null;
      const q = rawNum(sk.qty);
      return sk.status === 'READY' && q != null ? q : c.h.stokLabel[sk.status];
    } },
  { key: 'nilai', label: 'Nilai Stok', num: true, uses: ['extra', 'stok'],
    render: (p, c) => { const v = nilaiOf(p, c); return v == null ? dash : rupiah(v); },
    // Di Excel jadi rumus Qty x Harga E-Katalog (bisa diaudit) kalau dua kolom itu ikut diexport.
    xl: [{ id: 'nilai', label: 'Nilai Stok', fmt: 'rp', w: 18, get: nilaiOf, f: (L, r) => (L('qty') && L('ekat') ? `${L('qty')}${r}*${L('ekat')}${r}` : null) }] },
  { key: 'flags', label: 'Perlu dicek', td: 'flag-cell', uses: ['extra'],
    render: (p, c) => c.flags,
    xl: [{ label: 'Perlu dicek', w: 34, get: (p, c) => c.flagsText || null }] },
  { key: 'aktif', label: 'Aktif', td: 'tipe-cell',
    render: (p) => p.is_active ? 'Aktif' : '<span class="flag flag-mute">Nonaktif</span>',
    xl: [{ label: 'Aktif', fmt: 'center', w: 8, get: (p) => (p.is_active ? 'Ya' : 'Tidak') }] },
  { key: 'verified', label: 'Verified INAPROC', td: 'tipe-cell',
    render: (p, c) => c.h.verified(p.id) || dash,
    xl: [{ label: 'Verified INAPROC', fmt: 'center', w: 16, get: (p, c) => (c.h.isVerified(p.id) ? 'Ya' : null) }] },
  { key: 'updated', label: 'Terakhir Diubah', td: 'tipe-cell',
    render: (p) => tglPendek(p.updated_at),
    xl: [{ label: 'Terakhir Diubah', fmt: 'center', w: 16, get: (p) => { const d = p.updated_at ? new Date(p.updated_at) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : null; } }] },
];
// Ketergantungan tampilan (beda dengan `uses` yang untuk export):
//   dep  = seluruh isi sel bergantung pada data itu -> selama dimuat sel berisi skeleton, kalau gagal "gagal, coba lagi" (bukan "—" yang artinya kosong).
//   part = hanya sebagian isi sel (badge Verified, penanda "Tanpa harga"); sel tetap tampil dan bagian itu diisi sendiri oleh pemanggil.
// Kunci fase: extra (harga + No. AKD), stok, harga (ada/tidaknya harga, untuk penanda), needs (Nama AKD / Keluarga / klasifikasi), verified.
const DEP = { akd: ['extra'], no_akd: ['extra'], ekat: ['extra'], swasta: ['extra'], tahun: ['extra'], stok: ['stok'], nilai: ['extra', 'stok'] };
const PART = { nama: ['verified'], verified: ['verified'], flags: ['harga'] };
TABLE_COLS.forEach((c) => { c.dep = DEP[c.key] || (c.needs ? ['needs'] : []); c.part = PART[c.key] || []; });
const COL_BY_KEY = Object.fromEntries(TABLE_COLS.map((c) => [c.key, c]));
const MOVABLE = TABLE_COLS.filter((c) => !c.locked).map((c) => c.key);

export const COL_PRESETS = [
  { id: 'standar', label: 'Standar', cols: ['nama', 'tipe', 'akd', 'stok', 'flags'] },
  // siapJual: preset ini menyalakan/mematikan opsi export "Hanya produk siap jual" (lihat index.js onPreset)
  { id: 'harga', label: 'Pricelist sales', cols: ['nama', 'brand', 'ekat', 'swasta', 'tahun', 'verified', 'link'], siapJual: true },
  { id: 'akd', label: 'AKD lengkap', cols: ['nama', 'no_akd', 'nama_akd', 'status_inaproc'] },
  // Per keluarga: set dikelompokkan ke keluarganya (MAYOR S. 2 -> MAYOR S), cocok dikombinasi filter Brand / Link V6 lalu paste ke sheet DB
  { id: 'keluarga', label: 'Per keluarga', cols: ['nama', 'keluarga', 'brand', 'link', 'aktif'], siapJual: false },
  // Kategori & spesialisasi: dasar pengajuan nomor izin edar (pengganti tab lama). Kombinasikan dengan filter Kategori / Spesialisasi.
  { id: 'klasifikasi', label: 'Kategori & spesialisasi', cols: ['nama', 'tipe', 'kategori', 'spes', 'jenis', 'golongan', 'klas_sumber'], siapJual: false },
  { id: 'audit', label: 'Audit lengkap', cols: ['nama', 'tipe', 'golongan', 'brand', 'no_akd', 'akd', 'status_inaproc', 'ekat', 'swasta', 'tahun', 'stok', 'nilai', 'aktif', 'link', 'verified'], siapJual: false },
];
const DEFAULT_VISIBLE = COL_PRESETS[0].cols;

// state = {
//   order  : [key...] semua kolom non-locked (termasuk yang tidak tampil)
//   visible: Set kolom yang dipilih user
//   hidden : Set kolom yang SENGAJA dimatikan user -> tidak akan ditambahkan otomatis oleh filter
//   follow : true = filter aktif boleh menambah kolom yang relevan (kolom dinamis)
// }
function defaultState() { return orderFrom(DEFAULT_VISIBLE, true); }
function orderFrom(visibleKeys, follow) {
  const vis = visibleKeys.filter((k) => MOVABLE.includes(k));
  return { order: [...vis, ...MOVABLE.filter((k) => !vis.includes(k))], visible: new Set(vis), hidden: new Set(), follow };
}
function readState() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (raw && Array.isArray(raw.order) && Array.isArray(raw.visible)) {
      const seen = raw.order.filter((k, i) => MOVABLE.includes(k) && raw.order.indexOf(k) === i);
      // kolom baru (ditambah di versi kode berikutnya) otomatis masuk di ujung, tersembunyi
      const order = [...seen, ...MOVABLE.filter((k) => !seen.includes(k))];
      return {
        order,
        visible: new Set(raw.visible.filter((k) => MOVABLE.includes(k))),
        hidden: new Set((Array.isArray(raw.hidden) ? raw.hidden : []).filter((k) => MOVABLE.includes(k))),
        follow: raw.follow !== false,
      };
    }
  } catch { /* storage diblok / isi rusak -> default */ }
  return defaultState();
}

/**
 * opts: {
 *   sb, headRow (<tr> di <thead>), tableBody,
 *   helpers: { btn(key,label), verified(id), seal(p), akdNoOf(id) -> [no],
 *              stokCell(id), moreCell(p),
 *              (khusus export, data mentah:) extraOf(id), stokOf(id) -> {status, qty}, stokLabel {READY:'Siap',..},
 *              sealLabel(status_akd) -> teks, isVerified(id) -> bool },
 *   onPreset(preset): dipanggil setelah user memilih preset kolom (index.js: sinkron opsi export "siap jual")
 *   onChange(): dipanggil setelah pilihan kolom berubah (index.js menggambar ulang header + baris)
 * }
 */
export function createTableColumns(opts) {
  const { sb, headRow, tableBody, helpers: h, onChange, onPreset, headMenu } = opts;
  let state = readState();
  const akdNamaCache = new Map(); // produk_id -> [{ no, nama }]
  const keluargaCache = new Map(); // produk_id -> keluarga (hanya set yang punya)
  const grubCache = new Map(); // produk_id -> grub_set
  let needsError = '';             // pesan kegagalan muat terakhir (kolom tambahan), '' = baik-baik saja
  let pop = null, popAnchor = null, popCleanup = null;

  const save = () => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ order: state.order, visible: [...state.visible], hidden: [...state.hidden], follow: state.follow })); } catch { /* abaikan */ }
  };
  let autoKeys = [];   // kolom yang diminta filter aktif (diisi index.js lewat setAuto)
  // Kolom dinamis: filter menambah kolom yang relevan. Hanya menambah -- pilihan user jadi dasar, kolom yang sengaja
  // dimatikan user tidak dipaksa muncul, dan kolom yang sudah tampil TIDAK berpindah tempat.
  const autoExtra = () => (state.follow ? autoKeys.filter((k) => !state.visible.has(k) && !state.hidden.has(k)) : []);
  const isOn = (k) => state.visible.has(k) || autoExtra().includes(k);
  // Kolom tambahan masuk ke posisi bakunya (urutan TABLE_COLS): tepat setelah kolom tampil terdekat yang urutan bakunya
  // lebih awal. Contoh: Harga E-Katalog sudah tampil, filter Harga meminta Swasta + Tahun -> Ekat, Swasta, Tahun, lalu Link
  // tetap di ujung -- bukan menyelip di depan Harga E-Katalog.
  const CANON = Object.fromEntries(TABLE_COLS.map((c, i) => [c.key, i]));
  const visibleCols = () => {
    const keys = state.order.filter((k) => state.visible.has(k));
    autoExtra().sort((a, b) => CANON[a] - CANON[b]).forEach((k) => {
      let at = 0;
      keys.forEach((v, i) => { if (CANON[v] < CANON[k]) at = i + 1; });
      keys.splice(at, 0, k);
    });
    return [COL_BY_KEY.kode, ...keys.map((k) => COL_BY_KEY[k])];
  };

  // Klik link V6 jangan ikut membuka modal edit baris (listener klik per-baris ada di index.js).
  const onLinkClick = (e) => { if (e.target.closest && e.target.closest('a.link-v6')) e.stopPropagation(); };
  tableBody.addEventListener('click', onLinkClick, true);

  // ---------- data tambahan: Nama AKD ----------
  async function loadAkdNama(ids) {
    const need = ids.filter((id) => !akdNamaCache.has(id));
    const CHUNK = 300;
    for (let i = 0; i < need.length; i += CHUNK) {
      const chunk = need.slice(i, i + CHUNK);
      const { data, error } = await sb.from('produk_akd').select('produk_id, akd:akd_id(no_akd, nama_akd)').in('produk_id', chunk);
      if (error) { console.warn('kolom-tabel: gagal ambil Nama AKD', error.message); return false; }
      chunk.forEach((id) => akdNamaCache.set(id, []));
      (data || []).forEach((l) => {
        if (!l.akd) return;
        akdNamaCache.get(l.produk_id).push({ no: l.akd.no_akd || '', nama: l.akd.nama_akd || '' });
      });
      chunk.forEach((id) => akdNamaCache.set(id, sembunyikanAkdPlaceholder(akdNamaCache.get(id), (a) => a.no)));
    }
    return true;
  }

  // ---------- data tambahan: Keluarga set ----------
  // Baris yang sudah membawa `keluarga` (jalur filter Keluarga) tidak ditanya ulang.
  async function loadKeluarga(ids) {
    const need = ids.filter((id) => !keluargaCache.has(id));
    if (!need.length) return true;
    const { map, error } = await fetchKeluargaMap(sb, need);
    if (error) { console.warn('kolom-tabel: gagal ambil Keluarga set', error.message || error); needsError = pesanKeluarga(error); return false; }
    need.forEach((id) => keluargaCache.set(id, map.get(id) || '')); // '' = bukan set / tidak punya keluarga, jangan ditanya lagi
    return true;
  }

  async function loadGrub(ids) {
    const rows = ids.filter((id) => !grubCache.has(id)).map((id) => ({ id: Number.isNaN(Number(id)) ? id : Number(id) }));
    if (!(await lengkapiGrub(sb, rows))) return false;
    rows.forEach((r) => grubCache.set(r.id, r.grub_set));
    return true;
  }

  // ---------- data tambahan: Kategori & Spesialisasi ----------
  // Kolom kategori / spes ada di baris produk. Baris dari .from('produk') sudah dicatat klasifikasi.js; hanya baris yang
  // belum punya (hasil RPC) ditanya per id, jadi ganti halaman paling banyak 1 request. Gagal (kolom belum ada) -> kolom kosong + pesan.
  async function loadKlas(ids) {
    const r = await muatKlasIds(sb, ids);
    if (!r.ok) { console.warn('kolom-tabel: gagal ambil klasifikasi', r.error && (r.error.message || r.error)); needsError = pesanKlasifikasi(r.error); return false; }
    return true;
  }

  // ---------- fase data tambahan: 'ok' | 'loading' | 'error' ----------
  const phase = { extra: 'ok', stok: 'ok', harga: 'ok', needs: 'ok', verified: 'ok' };
  const SK = '<span class="sk" aria-hidden="true"></span>';
  const FAIL = '<button type="button" class="sk-fail" data-retry title="Data ini gagal dimuat. Klik untuk mencoba lagi">gagal, coba lagi</button>';
  function cellInner(c, p, ctx) {
    if (c.dep.some((k) => phase[k] === 'error')) return FAIL;
    if (c.dep.some((k) => phase[k] === 'loading')) return SK;
    return c.render(p, ctx);
  }
  const tdClass = (c) => [c.num ? 'num' : '', c.td || ''].filter(Boolean).join(' ');

  // ---------- gambar tabel ----------
  // Judul kolom yang punya menu (urutkan / saring, urut-header.js) jadi tombol; sisanya teks biasa seperti dulu.
  // headMenu = { punya(key), arah(key) -> 'asc' | 'desc' | '', filterAktif(key) -> bool, buka(key, tombol) } dari index.js.
  function thHtml(c) {
    const num = c.num ? ' num' : '';
    if (!headMenu || !headMenu.punya(c.key)) return `<th${c.num ? ' class="num"' : ''}>${esc(c.label)}</th>`;
    const arah = headMenu.arah(c.key), filt = headMenu.filterAktif(c.key);
    const ikon = arah === 'asc' ? 'ti-arrow-up' : arah === 'desc' ? 'ti-arrow-down' : 'ti-chevron-down';
    const aria = arah === 'asc' ? 'ascending' : arah === 'desc' ? 'descending' : 'none';
    return `<th class="th-has-menu${num}" aria-sort="${aria}"><button type="button" class="th-btn${arah || filt ? ' on' : ''}" data-col="${c.key}" aria-haspopup="menu" title="Urutkan &amp; saring: ${esc(c.label)}"><span>${esc(c.label)}</span>${filt ? '<i class="ti ti-filter-filled th-fil" role="img" aria-label="Disaring" title="Kolom ini sedang disaring"></i>' : ''}<i class="ti ${ikon} th-ind${arah ? '' : ' th-ind-idle'}"></i></button></th>`;
  }
  function renderHead() {
    headRow.innerHTML = visibleCols().map(thHtml).join('')
      + '<th class="c-act"><span class="sr-only">Salin</span></th>';
  }
  // Satu pendengar di baris header (bukan satu per tombol): tetap jalan walau header digambar ulang tiap loadProduk().
  const onHeadClick = (e) => {
    const b = e.target.closest && e.target.closest('.th-btn');
    if (!b || !headMenu) return;
    e.stopPropagation();
    headMenu.buka(b.dataset.col, b);
  };
  if (headMenu && headRow.addEventListener) headRow.addEventListener('click', onHeadClick);
  const ctxOf = (p, extraCtx) => ({ h, x: h.extraOf(p.id), akdNama: akdNamaCache.get(p.id) || [], keluarga: p.keluarga || keluargaCache.get(p.id) || '', klas: klasOf(p.id), grub: p.grub_set ?? grubCache.get(p.id), flags: '', flagsText: '', ...extraCtx });
  const xcols = () => visibleCols().flatMap((c) => (c.xl || []).map((x) => ({ ...x, key: c.key })));
  function rowHtml(p, extraCtx) {
    const ctx = ctxOf(p, extraCtx);
    return visibleCols().map((c) => `<td data-col="${c.key}" class="${tdClass(c)}">${cellInner(c, p, ctx)}</td>`).join('')
      + h.moreCell(p);
  }

  // ---------- salin: "yang terlihat di tabel = yang tersalin" ----------
  const cpGet = (c) => c.cp || c.xl[0].get;
  /** Teks TSV (kolom dipisah TAB, baris newline) persis kolom & urutan yang tampil sekarang, termasuk kolom dinamis dari filter. */
  function copyTsv(rows, copyOpts) {
    const o = copyOpts || {};
    const cols = visibleCols();
    const lines = rows.map((p) => {
      const ctx = ctxOf(p, o.extraCtx ? o.extraCtx(p) : undefined);
      return cols.map((c) => tsvCell(cpGet(c)(p, ctx))).join('\t');
    });
    if (o.header) lines.unshift(cols.map((c) => tsvCell(c.label)).join('\t'));
    return { text: lines.join('\n'), cols: cols.length };
  }

  // ---------- popover pilihan kolom ----------
  function closePicker(restoreFocus) {
    if (popCleanup) popCleanup();
    if (pop) pop.remove();
    const back = popAnchor;
    if (back) back.setAttribute('aria-expanded', 'false');
    pop = popAnchor = popCleanup = null;
    if (restoreFocus && back && back.isConnected) back.focus({ preventScroll: true });
  }

  function paintList(el, focusSel) {
    const rows = [
      `<div class="col-row is-locked"><label class="cp-check"><input type="checkbox" checked disabled/><span>${esc(COL_BY_KEY.kode.label)}</span></label><i class="ti ti-lock col-lock" title="Selalu tampil, selalu pertama"></i></div>`,
      ...state.order.map((k, i) => {
        const c = COL_BY_KEY[k], on = isOn(k), viaFilter = on && !state.visible.has(k);
        return `<div class="col-row${on ? '' : ' is-off'}"><label class="cp-check"><input type="checkbox" data-key="${k}"${on ? ' checked' : ''}/><span>${esc(c.label)}</span>${viaFilter ? '<em class="col-auto" title="Ditambahkan otomatis oleh filter yang aktif">filter</em>' : ''}</label>`
          + `<span class="col-mv"><button type="button" data-mv="up" data-key="${k}" aria-label="Geser ${esc(c.label)} ke atas" title="Geser ke atas"${i === 0 ? ' disabled' : ''}><i class="ti ti-chevron-up"></i></button>`
          + `<button type="button" data-mv="down" data-key="${k}" aria-label="Geser ${esc(c.label)} ke bawah" title="Geser ke bawah"${i === state.order.length - 1 ? ' disabled' : ''}><i class="ti ti-chevron-down"></i></button></span></div>`;
      }),
    ];
    el.querySelector('.col-list').innerHTML = rows.join('');
    const pr = el.querySelector('.col-presets');
    if (pr) pr.innerHTML = presetsHtml();
    if (focusSel) (el.querySelector(focusSel + ':not(:disabled)') || el.querySelector('.col-list input[data-key]'))?.focus({ preventScroll: true });
  }

  // Preset aktif = urutan kolom pilihan user persis sama dengan susunan preset. Diubah manual -> "Kustom".
  const presetActive = (p) => {
    const cur = state.order.filter((k) => state.visible.has(k));
    return p.cols.length === cur.length && p.cols.every((k, i) => k === cur[i]);
  };
  const presetsHtml = () => COL_PRESETS.map((p) => {
    const on = presetActive(p);
    return `<button type="button" class="col-preset${on ? ' is-active' : ''}" data-preset="${p.id}" aria-pressed="${on}">${esc(p.label)}</button>`;
  }).join('');
  const applyPreset = (preset) => {
    state = orderFrom(preset.cols, state.follow);
    save(); onChange();
    if (onPreset) onPreset(preset);
  };

  const commit = (el, focusSel) => { save(); onChange(); if (el) paintList(el, focusSel); };

  function openPicker(anchor) {
    if (pop && popAnchor === anchor) { closePicker(true); return; }
    closePicker();
    const el = document.createElement('div');
    el.className = 'cp-pop col-pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Kolom tabel Produk');
    el.innerHTML =
      `<div class="cp-title cp-title-txt">Kolom tabel &amp; export</div>` +
      `<div class="col-note">Kolom yang dicentang tampil di tabel dan ikut masuk file Export.</div>` +
      `<div class="col-presets"></div>` +
      `<div class="col-list"></div>` +
      `<div class="cp-sep" role="separator"></div>` +
      `<label class="cp-check" title="Filter yang aktif menambah kolom yang relevan (mis. filter Harga menampilkan kolom harga)"><input type="checkbox" data-follow${state.follow ? ' checked' : ''}/><span>Ikuti filter (kolom ditambah otomatis)</span></label>` +
      `<button type="button" class="cp-item" data-act="reset"><span class="cp-lbl">Kembalikan standar</span></button>`;
    paintList(el);

    el.addEventListener('change', (e) => {
      if (e.target.hasAttribute && e.target.hasAttribute('data-follow')) {
        state.follow = e.target.checked;
        commit(el, 'input[data-follow]');
        return;
      }
      const k = e.target.dataset && e.target.dataset.key;
      if (!k) return;
      if (e.target.checked) { state.visible.add(k); state.hidden.delete(k); }
      else { state.visible.delete(k); state.hidden.add(k); } // dimatikan sengaja -> filter tidak memaksa muncul lagi
      commit(el, `input[data-key="${k}"]`);
    });
    el.addEventListener('click', (e) => {
      const mv = e.target.closest('[data-mv]');
      if (mv) {
        const i = state.order.indexOf(mv.dataset.key), j = mv.dataset.mv === 'up' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= state.order.length) return;
        [state.order[i], state.order[j]] = [state.order[j], state.order[i]];
        commit(el, `[data-mv="${mv.dataset.mv}"][data-key="${mv.dataset.key}"]`);
        return;
      }
      const pr = e.target.closest('[data-preset]');
      if (pr) { const preset = COL_PRESETS.find((p) => p.id === pr.dataset.preset); applyPreset(preset); paintList(el); return; }
      if (e.target.closest('[data-act="reset"]')) { state = defaultState(); commit(el); }
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePicker(true); } });

    document.body.appendChild(el);
    pop = el; popAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
    let top = r.bottom + 4;
    if (top + hh > window.innerHeight - 8) top = Math.max(8, window.innerHeight - hh - 8);
    el.style.left = Math.min(Math.max(8, r.right - w), Math.max(8, window.innerWidth - w - 8)) + 'px';
    el.style.top = top + 'px';

    const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closePicker(); };
    const onResize = () => closePicker();
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', onResize);
    popCleanup = () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('resize', onResize); };
    el.querySelector('input[data-key]')?.focus({ preventScroll: true });
  }

  return {
    renderHead,
    rowHtml,
    /** Ubah fase satu jenis data tambahan. Tidak menggambar apa pun; panggil patch() sesudahnya. */
    setPhase(kind, state) { if (kind in phase) phase[kind] = state; },
    phaseOf(kind) { return phase[kind]; },
    /** Ada kolom tampil yang butuh data `needs` (Nama AKD / Keluarga / klasifikasi)? */
    hasNeeds() { return visibleCols().some((c) => c.needs); },
    /**
     * Isi ulang HANYA sel yang bergantung pada `kinds`, per baris (data-id). Baris, fokus, hover, dan centang tidak disentuh.
     * rowOf(id) -> baris list; ctxOf(p) -> konteks tambahan (mis. { flags }).
     */
    patch(kinds, rowOf, ctxOfRow) {
      const hit = visibleCols().filter((c) => [...c.dep, ...c.part].some((k) => kinds.includes(k)));
      if (!hit.length) return;
      tableBody.querySelectorAll('tr[data-id]').forEach((tr) => {
        const p = rowOf(tr.dataset.id);
        if (!p) return;
        const ctx = ctxOf(p, ctxOfRow ? ctxOfRow(p) : undefined);
        hit.forEach((c) => {
          const td = tr.querySelector(`td[data-col="${c.key}"]`);
          if (td) td.innerHTML = cellInner(c, p, ctx);
        });
      });
    },
    /** jumlah kolom di tabel (kolom data + kolom aksi) -> untuk colspan baris status */
    span() { return visibleCols().length + 1; },
    /** Muat data tambahan yang dibutuhkan kolom yang sedang tampil (Nama AKD, Keluarga set, Kategori & Spesialisasi). false = ada yang gagal (lihat needsError()). */
    async loadNeeds(ids) {
      const cols = visibleCols(), jobs = [];
      needsError = '';
      if (cols.some((c) => c.needs === 'akdNama')) jobs.push(loadAkdNama(ids));
      if (cols.some((c) => c.needs === 'keluarga')) jobs.push(loadKeluarga(ids));
      if (cols.some((c) => c.needs === 'grub')) jobs.push(loadGrub(ids));
      if (cols.some((c) => c.needs === 'klas')) jobs.push(loadKlas(ids));
      return (await Promise.all(jobs)).every(Boolean);
    },
    /** Pesan kegagalan muat kolom tambahan terakhir (Keluarga set / Kategori & Spesialisasi; '' kalau tidak ada / Nama AKD yang gagal). */
    needsError() { return needsError; },
    // ---------- export: "yang terlihat di tabel = yang diexport" ----------
    /** Kolom Excel sesuai kolom yang tampil sekarang (urutan sama): [{ id?, key, label, fmt, w, f? }]. */
    exportColumns() { return xcols().map(({ get, ...rest }) => rest); },
    /** Nilai satu baris, sejajar dengan exportColumns(). extraCtx: { flagsText }. */
    exportRow(p, extraCtx) { const ctx = ctxOf(p, extraCtx); return xcols().map((x) => x.get(p, ctx)); },
    /** Data apa yang harus dimuat dulu supaya semua kolom yang tampil terisi: Set('extra' | 'stok' | 'akdNama' | 'keluarga' | 'klas'). */
    exportUses() {
      const u = new Set();
      visibleCols().forEach((c) => { (c.uses || []).forEach((k) => u.add(k)); if (c.needs) u.add(c.needs); });
      return u;
    },
    /** Label kolom yang tampil (untuk ringkasan di menu Export / Salin). Sama persis dengan judul kolom di layar, kolom Kode di depan. */
    visibleLabels() { return visibleCols().map((c) => c.label); },
    /**
     * Salin: teks TSV dari baris-baris ini. Satu kolom tampil = satu kolom hasil, urutan & judul sama dengan layar.
     * opts: { header: true = baris judul di atas, extraCtx(p): konteks tambahan per baris (mis. { flagsText }) } -> { text, cols }.
     */
    copyTsv,
    /** Data apa yang harus dimuat dulu supaya semua kolom yang tampil bisa disalin utuh: Set('extra' | 'stok' | 'akdNama' | 'keluarga' | 'klas'). */
    copyUses() {
      const u = new Set();
      visibleCols().forEach((c) => { (c.cpUses || c.uses || []).forEach((k) => u.add(k)); if (c.needs) u.add(c.needs); });
      return u;
    },
    /** Preset kolom + mana yang sedang aktif: [{ id, label, active }]. Tidak ada yang aktif = susunan kustom. */
    presets() { return COL_PRESETS.map((p) => ({ id: p.id, label: p.label, active: presetActive(p) })); },
    /** Terapkan preset (sama persis dengan klik di popover Kolom): tabel ikut berubah, onPreset dipanggil. */
    applyPreset(id) {
      const preset = COL_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      closePicker();
      applyPreset(preset);
    },
    /** Key kolom yang muncul karena filter aktif (bukan pilihan user) -> ditandai di panel Export. */
    autoKeys() { return autoExtra(); },
    /** Dibuang tiap loadProduk() supaya Nama AKD tidak basi setelah edit. */
    invalidate() { akdNamaCache.clear(); keluargaCache.clear(); grubCache.clear(); },
    /** Kolom yang diminta filter aktif (urutan = urutan tampil). Panggil sebelum renderHead(). */
    setAuto(keys) { autoKeys = (keys || []).filter((x) => MOVABLE.includes(x)); },
    openPicker,
    /** Tutup panel Kolom kalau terbuka (dipakai suspend(): popover menempel di document.body). */
    tutupPicker() { closePicker(); },
    destroy() { closePicker(); tableBody.removeEventListener('click', onLinkClick, true); if (headMenu && headRow.removeEventListener) headRow.removeEventListener('click', onHeadClick); akdNamaCache.clear(); keluargaCache.clear(); },
  };
}