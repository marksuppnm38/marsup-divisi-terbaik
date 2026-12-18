// crud-produk page module: mount(container) / unmount().
// Pendekatan sama kayak konversian's index.js (lihat komentar di file
// itu): body ASLI crud-produk.js TIDAK di-rescope dari
// document.getElementById(...) ke container.querySelector(...) di ratusan
// titik pemanggilan -- itu berisiko tinggi buat file sebesar ini tanpa test
// browser end-to-end. Aman karena document.getElementById tetap nemu elemen
// yang benar selama cuma SATU halaman yang termount di satu waktu (dijamin
// router.js: container.innerHTML dikosongin SEBELUM halaman baru di-mount).
//
// Yang BEDA dari konversian (yang "murni bungkus doang, auth udah PNMAuth
// penuh"): file ini SEBELUMNYA masih "setengah jalan" kayak export-gambar
// dulu -- sudah pakai window.pnmSupabase (shared client), tapi masih manggil
// sb.auth.signInWithPassword/signOut/onAuthStateChange langsung, bukan
// PNMAuth.*. Sekarang sudah diganti penuh ke PNMAuth.login/logout/
// onAuthStateChange (lihat 4 titik bertanda "SPA migration" di bawah).
// sb.auth.refreshSession() di tombol "Proses" Bulk INAPROC Tracker SENGAJA
// TETAP dipakai langsung (bukan lewat PNMAuth) -- itu forced server-verify
// sebelum batch panjang, beda dari getSession()/getAccessToken() yang cuma
// baca cache lokal; PNMAuth belum punya wrapper buat ini, sama seperti
// export-gambar sengaja mempertahankan sb.from('allowed_users') langsung.
//
// 4 patch bedah kecil lain (semua ditandai komentar "SPA migration" di
// titik masing-masing):
//   1. Listener document click (filter popover outside-click) dan window
//      resize di-nama-in + ditangkep ke var module-scope, biar unmount()
//      bisa lepas -- beda dari listener yang nempel di elemen DALAM
//      container (otomatis ke-GC pas container.innerHTML dikosongin).
//   2. Listener document keydown (Ctrl+K command palette) sama, di-nama-in.
//   3. Listener window beforeunload (warning "ada perubahan belum
//      disimpan") sama, di-nama-in -- WAJIB dilepas, kalau kebiarin bakal
//      ngecek elemen modal yang udah detached dari DOM begitu user pindah
//      ke halaman SPA lain.
//   4. `window.openEdit = async function(...)` (monkey-patch buat nyisipin
//      logic sembunyi-tab-kalau-SET) diubah jadi `openEdit = ...` tanpa
//      `window.` -- classic-script sloppy-mode ngalias `window.foo` <->
//      binding lokal `foo` buat top-level function declarations, tapi alias
//      itu HILANG begitu kode ini pindah ke dalam function scope (mount()).
//      Reassign binding lokal langsung balik kerja sama persis kayak
//      sebelumnya, karena semua pemanggil `openEdit(...)` lain sekarang satu
//      function scope yang sama.

import { CRUD_PRODUK_MARKUP } from './markup.js';
import { showToast, crudConfirm, crudAlert, renderPgBar, parseLinkV6, isAkdPlaceholder, sembunyikanAkdPlaceholder, guardHapus, barisTerhapus } from './ui-utils.js';
import { createGlobalBindings, perluSegarkan, adaDraft } from './siklus-hidup.js';
import { bolehHapusPaksa, teksDampak, pesanKonfirmasi, pesanErrorHapusPaksa } from './hapus-paksa.js';
import { installAkdMaster } from './akd-master.js';
import { installKfa } from './kfa.js';
import { installBulk } from './bulk.js';
import { installOrphan } from './orphan.js';
import { installFamily } from './family.js';
import { createCopyKit } from './copy.js';
import { teksSumber, bisaDisalin, angkaPolos, pesanTersalin } from './salin.js';
import { createAtributUi } from './atribut-ui.js';
import { muatManual, resetManual } from './atribut.js';
import { createTableColumns, TABLE_COLS } from './kolom-tabel.js';
import { createHeaderMenu, punyaMenuHeader, KOLOM_MENU, urutkan, urutButuhKlas, deskripsiUrut, cocokIsi, butuhJalurLangsung, opsiIsi, DIM_TEKS_ISI } from './urut-header.js';
import { muatHanyaPlaceholder, tanpaAkdAsli } from './akd-placeholder.js';
import { bagiFilter, ambilHalamanLangsung, ambilSemuaLangsung, ambilIdStok, saringKlienLaluUrut, cocokTerakhir } from './daftar-langsung.js';
import { fetchKeluargaOptions, fetchKeluargaMap, fetchRowsByKeluarga, pesanKeluarga, urutKeluarga } from './keluarga.js';
import { muatKlasifikasi, resetKlasifikasi, opsiKlasifikasi, cocokKlas, fetchRowsByKlas, attachKlas, simpanKlasDariBaris, KLAS_COLS, pesanKlasifikasi, isKlasDim } from './klasifikasi.js';
import { OPSI_GRUB, cocokGrub, lengkapiGrub } from './grub.js';
import { installKalkulatorHarga } from './kalkulator-harga.js';
import { createStaleTracker } from './kesegaran.js';
import { peringatanBrand, opsiBrand } from './brand-awalan.js';
import { FIELD_PERUBAHAN, hitungPerubahan, labelSimpan, catatanSebelumnya, perbaruiSnapshot } from './perubahan-form.js';
import { masaBerlakuInfo } from './akd-masa.js';
import { orIlike } from '../../../shared/api.js';
import { kunciBrand, logoBrand } from '../../../shared/brand-identitas.js';
import { fetchHargaLatestMap as fetchHargaLatestMapShared } from '../../../shared/exports/pricelist.js';
import { writeTableXlsx } from '../../../shared/exports/tabel-xlsx.js';
import { installShortcuts, applyShortcutHints, toggleCheatSheet, isTyping } from '../../../shared/shortcuts.js';
import { UUID_RE } from '../../route-params.js';
import { produkPath, isProdukDetailPath, tokenQuery } from './produk-route.js';

import { loadMobileShellCss } from '../../mobile-shell.js';
import { installCrudMobile } from './mobile.js';
// supabase-js CDN -> shared/supabase-client.js -> shared/auth-session.js
// harus berurutan (tiap file bergantung ke global yang dibikin file
// sebelumnya, sama kayak export-gambar/konversian). xlsx (buat Excel export)
// dan shared/toast.js sama-sama independen dari chain itu DAN dari satu sama
// lain -- makanya dijalankan paralel, bukan ikut dirantai.
const AUTH_CHAIN_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  '/shared/supabase-client.js',
  '/shared/auth-session.js',
];
//
// xlsx-js-style (BUKAN 'xlsx' polos) -- fork MIT/gratis dari SheetJS yang
// SAMA PERSIS API-nya (masih nempelin global window.XLSX yang sama, semua
// pemanggilan XLSX.utils.*/XLSX.writeFile di bawah gak perlu diubah), tapi
// beda dari 'xlsx' community biasa: fork ini BENERAN nulis cell style
// (font.bold, fill warna) ke file .xlsx-nya. 'xlsx' versi polos diam-diam
// BUANG properti `ws[cell].s` pas nulis -- dites langsung (bikin file .xlsx
// pake keduanya, unzip, cek xl/styles.xml): versi polos cellXfs-nya cuma 1
// entry default, gak ada font bold/fill custom sama sekali biarpun
// di-set eksplisit di kode. Baru ketauan kalau file jadinya dibuka di Excel,
// bukan dari error apapun -- exportTampilanIni() di bawah butuh header
// bold+background biar "siap konsumsi sales" beneran, bukan cuma klaim.
const XLSX_SRC = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
// PERF: xlsx-js-style (bundle besar) cuma dibutuhkan pas klik Download Excel /
// Export Pricelist -> dimuat lazy lewat ensureXlsx(), TIDAK lagi nahan mount().
const INDEPENDENT_SCRIPTS = [
  '/shared/toast.js',
];

const SRI_BY_SRC = {
  'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js':
    'sha384-OUW9euuUyxyHcAhTqbhI+Iyb8LMssXt/cpz0yXhs9UWG2/R/uaWdakx/4cfww7Vb',
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    if (SRI_BY_SRC[src]) { s.integrity = SRI_BY_SRC[src]; s.crossOrigin = 'anonymous'; } // SRI: browser tolak file yang byte-nya beda
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Gagal memuat ' + src));
    document.head.appendChild(s);
  });
}

let xlsxReady = null;
function ensureXlsx() {
  if (window.XLSX) return Promise.resolve();
  if (!xlsxReady) xlsxReady = loadScript(XLSX_SRC).catch((e) => { xlsxReady = null; throw e; });
  return xlsxReady;
}

let vendorReady = null;
function ensureVendorScripts() {
  if (window.PNMAuth && window.pnmSupabase && window.PNMToast) return Promise.resolve();
  if (!vendorReady) {
    const chain = AUTH_CHAIN_SCRIPTS.reduce(
      (p, src) => p.then(() => loadScript(src)),
      Promise.resolve()
    );
    vendorReady = Promise.all([chain, ...INDEPENDENT_SCRIPTS.map(loadScript)]);
  }
  return vendorReady;
}

// pnm-universal.css: sama seperti fix di konversian/index.js (sesi
// kesembilan/kesepuluh) -- di-load pas mount(), DILEPAS pas unmount(), bukan
// "shared selamanya", biar gak bocor ke halaman lain. tabler-icons id+href
// SAMA PERSIS kayak punya konversian (versi 3.31.0) -- sengaja disamakan
// biar dua halaman ini beneran share satu <link> yang sama, bukan cuma
// kebetulan mirip. JetBrains Mono di sini beda subset weight dari yang
// dipakai konversian (400;500 vs cuma 400), jadi id-nya SENGAJA dibedain
// (shared-jetbrains-mono-crud, bukan reuse shared-google-fonts) supaya gak
// ada dua halaman yang rebutan satu <link> buat href yang beda.
const SHARED_LINKS = [
  { id: 'shared-jetbrains-mono-crud', href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap' },
  { id: 'shared-tabler-icons', href: 'https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.31.0/dist/tabler-icons.min.css' },
  { id: 'shared-pnm-universal-css', href: '/pnm-universal.css?v=20260813b' },
];

function loadLink(id, href) {
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => resolve(); // don't block forever if a CDN is down
    document.head.appendChild(link);
  });
}

function ensureStyle() {
  // PERF: Google Fonts (JetBrains Mono) cuma kosmetik -> fire-and-forget,
  // jangan nahan mount() kalau CDN-nya lambat. Sisanya tetap ditunggu.
  const blocking = SHARED_LINKS.filter(l => l.id !== 'shared-jetbrains-mono-crud');
  SHARED_LINKS.filter(l => l.id === 'shared-jetbrains-mono-crud').forEach(({ id, href }) => { loadLink(id, href); });
  return Promise.all([
    ...blocking.map(({ id, href }) => loadLink(id, href)),
    loadLink('page-crud-produk-style', new URL('./style.css', import.meta.url).href),
    // Lapisan HP (<=640px): cangkang bersama + kerangka halaman. Wajib setelah style.css (urutan cascade).
    loadMobileShellCss(),
    loadLink('page-crud-produk-mobile', new URL('./mobile.css', import.meta.url).href),
  ]);
}

// ---- Konstanta daftar Produk di level modul: dipakai prefetch yang jalan SEBELUM badan mount() dieksekusi.
// (Kalau dideklarasikan di dalam mount() lagi, prefetch di awal kena TDZ -- kasus yang sama dengan komentar di handleNavParamsIfAny.)
const PRODUK_PAGE_SIZE = 30;
// BASE = kolom yang pasti ada di view / RPC lain (v_produk_keluarga, dll.); PRODUK_LIST_COLUMNS = BASE + kategori & spesialisasi, hanya untuk .from('produk').
const PRODUK_LIST_COLUMNS_BASE = 'id, kode_produk, nama_produk, tipe, golongan, brand, is_active, status_akd, status_inaproc, link_v6, updated_at';
const PRODUK_LIST_COLUMNS = PRODUK_LIST_COLUMNS_BASE + ', ' + KLAS_COLS + ', grub_set';

// ---- Pengukuran waktu load tab Produk. Selalu tersimpan di window.__produkPerf (ms sejak mount() mulai);
// tabelnya dicetak ke console kalau URL punya ?perf atau localStorage pnm_perf = '1'.
// Tanda pertama menang (idempotent) supaya loadProduk berikutnya (ganti halaman / filter) tidak menimpa angka load awal.
let produkPerfT0 = 0;
let produkPerfMarks = {};
let produkPerfDone = false;
function perfReset(){
  produkPerfT0 = performance.now();
  produkPerfMarks = { 'nav-sampai-mount': Math.round(produkPerfT0) };
  produkPerfDone = false;
  window.__produkPerf = produkPerfMarks;
}
function perfMark(name){
  if (name in produkPerfMarks) return;
  produkPerfMarks[name] = Math.round(performance.now() - produkPerfT0);
  try { performance.mark('produk:' + name); } catch (e) { /* abaikan */ }
}
function perfReport(){
  if (produkPerfDone) return;
  produkPerfDone = true;
  let on = false;
  try { on = new URLSearchParams(location.search).has('perf') || localStorage.getItem('pnm_perf') === '1'; } catch (e) { /* abaikan */ }
  if (on) console.table(produkPerfMarks);
}

// ---- Prefetch load awal tab Produk -----------------------------------------------------------------
// Dulu request data baru berangkat di UJUNG mount() (setelah CSS CDN, markup 63KB, dan pemasangan seluruh listener).
// Data tidak bergantung pada semua itu, jadi daftar halaman 1 + set Verified diminta begitu klien Supabase siap,
// berjalan paralel dengan sisa mount(). loadProduk() memakai hasilnya SEKALI, hanya untuk keadaan awal yang persis sama
// (halaman 1, chip Semua, tanpa pencarian / filter). Kalau gagal atau kedaluwarsa (>20 dtk) ia query ulang seperti biasa,
// jadi kebenaran data tidak bergantung pada prefetch ini.
let produkPrefetch = null; // { t, list, verified }
function startProdukPrefetch(sb){
  if (!sb) return;
  perfMark('prefetch-mulai');
  const safe = (builder, mark) => Promise.resolve(builder).then(
    (r) => { perfMark(mark); return r; },
    (e) => ({ data: null, error: e, count: null })
  );
  produkPrefetch = {
    t: Date.now(),
    list: safe(sb.from('produk').select(PRODUK_LIST_COLUMNS, { count: 'exact' }).order('updated_at', { ascending: false }).range(0, PRODUK_PAGE_SIZE - 1), 'prefetch-daftar-selesai'),
    verified: safe(sb.rpc('get_verified_produk_ids'), 'prefetch-verified-selesai'),
  };
}
function takeProdukPrefetch(kind){
  const p = produkPrefetch;
  if (!p || !p[kind]) return null;
  const v = p[kind];
  p[kind] = null; // sekali pakai
  return (Date.now() - p.t > 20000) ? null : v;
}

// Set Verified: satu request yang sama dipakai bersama (dedup), dan hasil request yang lahir sebelum invalidasi dibuang.
let _verifiedInflight = null;
let _verifiedGen = 0;

let mountedContainer = null;
let _mobileCleanup = null; // header kaca + dock HP (mobile.js)
let filterPopOutsideClickHandler = null;
let resizeHandler = null;
let cmdkKeydownHandler = null;
let exportMenuDocHandler = null;
// Menggambar ulang panel Export kalau sedang terbuka (total hasil / kolom / filter berubah). Diisi di blok "Menu Export";
// dideklarasi di sini supaya loadProduk() dan colKit.onChange aman memanggilnya sebelum blok itu dijalankan.
let exportPanelRepaint = null;
// Module-level indirection for setSubroute() (real top-level export, see
// far below near unmount()) to reach switchView(), which stays a NESTED
// function inside mount() -- see switchView()'s own comment for why.
let _switchView = null;
// Sama seperti _switchView: pegangan ke fungsi Set Management yang nested di dalam mount(), dipakai
// setSubroute() (top-level) waktu URL berubah dari luar halaman (Back/Forward, refresh, klik sidebar).
// { show(id, kode), open(id), close(), isOpen() } -- diisi di bagian SET MANAGEMENT, dikosongkan di unmount().
let _setRoute = null;
// Hasil terakhir resolveRoute() ({ id, kode }): router sudah memverifikasi set ini ada, jadi
// openSetFromRoute() tidak perlu query ulang.
let resolvedSet = null;
// Pegangan ke fungsi modal edit produk (nested di mount()) untuk setSubroute() top-level, pola sama dengan _setRoute.
// { open(token), isTracked(), requestClose() } -- diisi di bagian STATE MACHINE MODAL, dikosongkan di unmount().
let _produkRoute = null;
// Hasil terakhir resolveRoute('produk', ...) ({ id, kode, token }); pola sama dengan resolvedSet.
let resolvedProduk = null;

// Minta router pindah ke `path` (URL + sorotan sidebar ikut). Mengembalikan true kalau event dikirim,
// false kalau tidak perlu (sudah di path itu, atau halaman ini tidak sedang di bawah /crud-produk).
// Pola yang sama dengan goSubTab() di konversian/index.js.
function routeTo(path) {
  if (!location.pathname.startsWith('/crud-produk') || location.pathname === path) return false;
  window.dispatchEvent(new CustomEvent('pnm:navigate', { detail: { path } }));
  return true;
}
let beforeUnloadHandler = null;
// KEEP-ALIVE (router.js bagian 9): semua listener document/window modul ini dipasang lewat daftar ini, supaya suspend() bisa
// melepas dan resume() memasangnya lagi tanpa menyentuh mount(). Variabel handler bernama di bawah tetap dipakai (diisi mount()).
const globalBindings = createGlobalBindings();
let suspended = false;     // true selama diparkir router (suspend() sampai resume()/unmount())
let _shortcutHandlers = null; // objek handler pintasan (dibuat mount()), dipakai resume() untuk installShortcuts ulang
let _lifecycle = null;     // { isDirty, suspend, resume } -- closure di dalam mount(), pola sama dengan _switchView / _produkRoute
let dataFreshAt = 0;       // Date.now() saat daftar Produk terakhir selesai dimuat (resume() menyegarkan kalau lebih tua dari BATAS_SEGAR_MS)
let copyKitDestroy = null; // copy.js: tutup popover salin + buang cache saat halaman di-unmount
let shortcutsDispose = null; // shared/shortcuts.js: lepas listener keydown pintasan + tutup daftar pintasan (?)

// ═══ COORD LOG (baca dulu sebelum edit — file ini kepakai/kesentuh 2+ sesi Claude paralel) ═══
// 2026-11-29: lapisan HP (<=640px) DESIGN.md: header kaca + [≡] + dock kaca (Products/Sets/AKD/KFA + Lainnya) lewat app/mobile-shell.js + crud-produk/mobile.js/.css; di index.js hanya import, 2 link di ensureStyle, installCrudMobile() setelah markup dipasang, dan cleanup di unmount. switchView()/state view tidak disentuh; pindah view = event pnm:navigate seperti accordion rail — Claude
// 2026-11-23: edit produk dari DAFTAR (goToProdukEdit / openProdukFromRoute) tampil sebagai HALAMAN detail: .modal-card yang sama dipindah (appendChild) ke #produkPageWrap, modalMode 'page' vs 'overlay'; state machine & form tidak disentuh. Tambah Produk / Edit Info Dasar dari Set / ?edit= tetap modal. shared/shortcuts.js: [data-page-dialog="open"] dihitung dialog — Claude
// 2026-11-23: modal edit produk UNIT/INSTRUMENT punya URL sendiri /crud-produk/produk/<url_token> (pola sama dengan detail set): goToProdukEdit, openProdukFromRoute, resolveRoute('produk'), modalRoute + releaseProdukUrl di closeModal, Back browser lewat guard "belum disimpan" — Claude
// 2026-11-17: pintasan keyboard lewat registry shared/shortcuts.js: Ctrl+S / Ctrl+Enter = Simpan di modal Produk/AKD/KFA, "/" fokus kolom cari tiap tab (mengalahkan "/" sidebar di halaman ini), j/k pindah baris list Produk, Alt+Shift+P Tambah Produk, Alt+Shift+F Tambah Filter (+ Esc nutup panelnya), "?" = daftar pintasan; kartu Produk jadi bisa difokus keyboard — Claude
// 2026-11-12: alur "salin dulu" di list Produk (copy.js): ikon salin Kode/Nama, menu Salin per baris, centang + salin TSV ke Excel/Sheets,
//   kolom aksi baru (colspan 6 -> 7), kotak pilih muncul saat hover, kolom AKD menampilkan nomor AKD (list, kartu, modal, set, export: istilah status AKD jadi "sudah ada AKD / belum"), fetchAkdNoMap dapat opsi {silent}, klik baris diabaikan saat teks sedang diblok — Claude
// 2026-11-11: baris "Cari produk" di sidebar global dihapus (kembar sama searchbar Produk); hint Ctrl K pindah ke dalam searchbar Produk,
//   dan Ctrl K di view Produk sekarang fokus ke searchbar itu (palette tetap kebuka di view lain / saat modal terbuka) — Claude
// 2026-08-14: fix dedup bulk INAPROC tracker — status "Disetujui" menang duluan atas nomor
//   permohonan duplikat, tanggal cuma dipakai buat tie-break (dulu murni tanggal terbaru,
//   ada edge case "Disetujui" ketiban "Ditolak" dari baris duplikat bertanggal lebih baru) — Claude
// 2026-08-12: shared auth layer + navigasi konversian<->crud-produk + theme-fix + cache-busting — Claude (sesi arsitektur)
// Kalau kamu Claude/sesi lain yang mau edit file ini: tambahin baris baru di atas (jangan hapus riwayatnya), ringkas 1 baris apa yang berubah + tanggal.
// ═══════════════════════════════════════════════════════════════════════════
const SUPABASE_URL = 'https://ptkkbsemihcyndisjoor.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB0a2tic2VtaWhjeW5kaXNqb29yIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI0Njc4MzgsImV4cCI6MjA5ODA0MzgzOH0.QsCqmcqQcXvz1f8bLkagvMbAGUBbBP-3Wa5Aore5OMo';
// Instance client SEKARANG dari shared/supabase-client.js (satu client, satu
// storageKey pnm_auth_session, dipakai semua modul) -- bukan bikin baru lagi
// di sini. sb.from/sb.rpc/sb.storage/sb.auth di bawah SEMUA tetap jalan sama
// persis, gak ada titik lain di file ini yang perlu diubah.
// SPA migration FIX: `const sb = window.pnmSupabase` TIDAK BOLEH di module
// scope (di sini) -- module ini di-import() router.js SEBELUM
// ensureVendorScripts() sempat jalan, jadi window.pnmSupabase masih undefined
// pas baris ini dieksekusi (beda dari classic-script asli, di mana urutan
// <script> tag di <head> udah menjamin shared/supabase-client.js kelar duluan
// sebelum crud-produk.js ini dievaluasi). Sekarang di-assign di DALAM mount(),
// SETELAH await ensureVendorScripts() -- lihat di bawah.
// SECURITY FIX (bucket 'thumbnails' jadi private): dulu ada THUMB_BASE
// (URL public deterministik) di sini, dipakai buat preview di
// checkGambarInstrumen(). Sekarang preview-nya lewat window.PNM_getSignedUrl()
// (shared/supabase-client.js) -- lihat pemakaiannya di checkGambarInstrumen().

// Istilah status AKD sekarang cuma satu pertanyaan: sudah punya AKD atau belum.
// Yang sudah punya ditampilkan sebagai NOMOR AKD-nya (bukan kata "Terhubung"); label di bawah
// hanya dipakai kalau nomornya tidak tersedia (belum termuat) atau untuk teks export/salin.
// Nilai status_akd di DB (belum_diajukan / belum_firm / di_luar_cakupan) TIDAK diubah.
const SEAL_LABELS = {
  terhubung: 'Sudah ada AKD',
  belum_diajukan: 'Belum ada AKD',
  belum_firm: 'Belum ada AKD',
  di_luar_cakupan: 'Belum ada AKD'
};
let akdLookup = () => []; // diisi mount(): produk_id -> [no_akd] dari cache copy.js
// akdList (opsional) = nomor AKD yang sudah diketahui pemanggil (mis. modal edit); kalau kosong dicari lewat akdLookup(produkId).
function sealHtml(status, produkId, akdList){
  const list = Array.isArray(akdList) ? akdList : (produkId != null ? akdLookup(produkId) : []);
  if (list.length) {
    return `<span class="seal seal-terhubung seal-akd" title="${escapeHtml(list.join(', '))}">${escapeHtml(list[0])}${list.length > 1 ? ` <small>+${list.length - 1}</small>` : ''}</span>`;
  }
  if (status === 'terhubung') return `<span class="seal seal-terhubung">${SEAL_LABELS.terhubung}</span>`;
  return `<span class="seal seal-null">${SEAL_LABELS[status] || 'Belum ada AKD'}</span>`;
}
const TIPE_TO_AKD = { INSTRUMENT: 'satuan', SET: 'set', UNIT: 'unit' };

// Centang biru "Verified Product" INAPROC (data dari tabel produk_verified, diisi lewat
// Bulk Edit > Verified Product). Cuma ikon — styling .vbadge ada di style.css.
function verifiedBadgeHtml(isVerified){
  return isVerified ? ' <i class="ti ti-rosette-discount-check-filled vbadge" title="Verified Product — tayang di INAPROC"></i>' : '';
}
// Tiga keadaan: set Verified belum tiba (null) = skeleton, BUKAN "tidak verified". Baru setelah set ada, badge muncul atau tidak.
const SK_BADGE = ' <span class="sk sk-badge" aria-hidden="true"></span>';


// (Label "Baru diubah" di baris/kartu dihapus -- Product Manager, 2026-11: muncul di hampir semua baris = noise.
// Urutan bawaan (terakhir diubah dulu) dan kolom opsional "Terakhir Diubah" tetap ada; filter "Terakhir diubah" menyusul di patch a2-02.)

// BUGFIX (sesi keamanan, 15 September 2026): escapeHtml() dulu cuma
// dideklarasikan di dalam mount()'s closure (baris jauh di bawah), padahal
// renderInaprocIndikator() ini -- pemanggilnya -- ada di scope MODUL (luar
// mount()). ReferenceError: escapeHtml is not defined tiap buka detail
// produk yang punya status INAPROC. Dipindah ke sini (scope modul) supaya
// kepanggil dari mana aja, termasuk dari dalam mount() (closure bisa lihat
// ke luar, bukan sebaliknya).
function escapeHtml(s){
  return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

// Hint live di bawah field Link V6: kuning kalau isinya bukan URL bersih.
// Cuma peringatan (gak ngeblok simpan) — data lama/sync dari Sheet bisa aja
// udah kebawa catatan, dan tim mungkin memang sengaja nandain begitu.
function renderLinkV6Hint(){
  const el = document.getElementById('linkV6Hint');
  const inp = document.getElementById('f_link_v6');
  if (!el || !inp) return;
  const L = parseLinkV6(inp.value);
  if (L.state === 'catatan') {
    el.innerHTML = '<i class="ti ti-alert-circle"></i> Link ini ada catatan tambahan (<b>' + escapeHtml(L.catatan.slice(0, 80)) + '</b>) — di Konversian TIDAK akan dilabeli "Ada di e-Katalog". Isi URL-nya doang kalau memang sudah bersih.';
    el.style.display = '';
  } else if (L.state === 'invalid') {
    el.innerHTML = '<i class="ti ti-alert-circle"></i> Isi bukan URL — dianggap belum ada link.';
    el.style.display = '';
  } else {
    el.style.display = 'none';
  }
}

function renderInaprocIndikator(statusInaproc, linkV6, isVerified){
  const el = document.getElementById('inaprocIndikator');
  if (!statusInaproc && !isVerified) { el.style.display = 'none'; return; }
  el.style.display = 'flex';
  if (!statusInaproc) {
    el.innerHTML = `<span class="ind-label">Status pengajuan</span><span class="seal seal-terhubung">Verified Product</span>`;
    return;
  }
  let cls = 'seal-null', label = statusInaproc;
  if (statusInaproc === 'Disetujui') cls = 'seal-terhubung';
  else if (statusInaproc === 'Ditolak') cls = 'seal-belum_diajukan';
  else if (statusInaproc === 'Menunggu Persetujuan') cls = 'seal-belum_firm';
  let extra = '';
  if (statusInaproc === 'Disetujui' && !linkV6) {
    extra = '<span class="ind-note">Sudah disetujui INAPROC, tinggal isi Link V6.</span>';
  }
  el.innerHTML = `<span class="ind-label">Status pengajuan</span><span class="seal ${cls}">${escapeHtml(label)}</span>${extra}`;
}

export async function mount(container, initialSub, initialParam) {
  mountedContainer = container;
  suspended = false;
  dataFreshAt = 0;
  perfReset();
  perfMark('mount-mulai');
  const stylesReady = ensureStyle();
  const vendorsReady = ensureVendorScripts();
  // Prefetch data berangkat begitu klien Supabase siap, TANPA menunggu CSS CDN (tidak saling bergantung).
  // Hanya kalau tab Produk yang dibuka; deep link ke tab lain tidak perlu menarik daftar Produk.
  vendorsReady.then(() => { perfMark('vendor-siap'); if (!initialSub || initialSub === 'produk') startProdukPrefetch(window.pnmSupabase); }, () => { /* error dilempar oleh await di bawah */ });
  await Promise.all([stylesReady, vendorsReady]);
  perfMark('css-siap');
  // sb baru bisa di-assign DI SINI, bukan module scope -- lihat catatan
  // panjang di komentar THUMB_BASE di atas. window.pnmSupabase dijamin ada
  // di titik ini karena baris di atas sudah nunggu ensureVendorScripts().
  const sb = window.pnmSupabase;
  // S: shared state buat modul hasil breakup (akd-master.js dkk), pola sama
  // kayak konversian/index.js -- installXxx(S) dipanggil di bawah, modul
  // baca/tulis ke S buat apa pun yang lintas-file (bukan window global).
  const S = { sb, escapeHtml, pasangGlobal: (target, type, fn, opts) => globalBindings.pasang(target, type, fn, opts) };
  container.innerHTML = CRUD_PRODUK_MARKUP;
  try { _mobileCleanup = installCrudMobile(container); } catch (err) { console.error('crud-produk: lapisan HP gagal dipasang', err); }
  perfMark('markup-siap');

  // ── theme-init: DIHAPUS dari halaman ini. Tema dipasang sekali, sinkron di
  // <head>, oleh shared/theme-init.js (window.PNMTheme). ──

// ---- Theme ----
// NOTE: data-theme attribute is already set as early as possible by the
// inline script right after <body> (prevents flash of light theme before
// this external file loads). The toggle control itself now lives ONLY in
// the shared sidebar nav (app/pages/nav/nav.js) -- it already reads/writes
// the same "theme" localStorage key and the same <html data-theme>
// attribute this page's own CSS reacts to, so removing this page's own
// duplicate toggle (was: #themeToggle/#themeIcon in the topbar) needed no
// other change here. Single source of truth: <html data-theme>, not
// <body> — pnm-universal.css only reacts to the attribute on <html>.

// ---- Sidebar nav (stub views) ----
// UPDATE (sesi lanjutan -- "double nav" fix): this page's own <aside
// class="sidebar"> (5 data-view buttons + brand/collapse/user/logout) is
// GONE from markup.js -- those 5 views now live in the GLOBAL sidebar's
// accordion instead (app/pages/nav/, expands under crud-produk's item
// automatically since crud-produk/subnav.js registers them). This was
// the literal "double nav" complaint: two sidebars rendering side by
// side, one from the shared shell and one from this page. switchView()
// itself is UNCHANGED in what it does (still just toggles which
// #view<Name> block is visible) -- only the "how do I get called" side
// changed: previously a click listener on THIS page's own buttons,
// now setSubroute() (module-level, see far below) is called by router.js
// when the URL's sub-route changes, and an initial call happens at the
// bottom of mount(). See crud-produk/subnav.js + router.js for the other
// half of this.
//
// switchView() itself stays a NESTED function inside mount() (unchanged
// from before this session) rather than moving to module top-level -- it
// closes over DOM references cached earlier in mount()'s body, moving it
// out would risk breaking those. Instead, mount() hands a reference to it
// to `_switchView` (declared at true module top-level, above mount()) so
// the real top-level `export function setSubroute` below can reach it.
// (Fix: an EARLIER version of this edit put `export function setSubroute`
// directly here, nested INSIDE mount()'s body -- invalid ES module syntax,
// `export` must be top-level. node --check didn't catch it; a browser or
// any real module-aware parser -- including the TS language server, which
// is how this got caught -- does. This comment + the top-level
// `_switchView`/`setSubroute` pair below is the fix.)
// Same "Module / Page" breadcrumb pattern as konversian's switchSubTab()
// -- see that function's comment for the reasoning. Keys match
// CRUD_PRODUK_SUBNAV's ids (subnav.js) since both drive off the same
// switchView(view) values.
const CRUD_VIEW_LABELS = {
  produk: 'Products',
  set: 'Sets',
  akd: 'AKD',
  kfa: 'KFA',
  bulk: 'Bulk Edit',
  sync: 'Sheet Sync',
  orphan: 'Drift Check',
  family: 'Family',
};
function switchView(view){
  ['produk','set','akd','kfa','bulk','sync','orphan','family'].forEach(v => {
    document.getElementById('view' + v.charAt(0).toUpperCase() + v.slice(1)).style.display = (v === view) ? 'block' : 'none';
  });
  const crumbEl = document.getElementById('pw-topbar-crumb-text');
  if (crumbEl && CRUD_VIEW_LABELS[view]) crumbEl.textContent = CRUD_VIEW_LABELS[view];
  document.getElementById('appWrap').dataset.view = view;  // CSS: search topbar cuma relevan di view Produk
  document.getElementById('addBtn').style.display = (view === 'produk') ? '' : 'none';
  document.querySelector('.view-toggle').style.display = (view === 'produk') ? '' : 'none';
  if (view === 'produk' && !produkLoadedOnce) { produkLoadedOnce = true; loadProduk(''); refreshProdukFilterCounts(); }
  if (view === 'akd' && !akdLoadedOnce) { akdLoadedOnce = true; stale.settle('akd'); S.loadAkdDistinctValues(); S.loadAkd(); }
  if (view === 'kfa' && !kfaLoadedOnce) { kfaLoadedOnce = true; S.loadKfa(); S.refreshKfaFilterCounts(); }
  // 'sync' RELOAD tiap kali masuk (bukan sekali doang kayak akd/kfa) --
  // daftar ini berubah tiap pollAndSync jalan di background (tiap 5
  // menit), jadi data basi kalau cuma dimuat sekali per mount().
  if (view === 'sync') S.loadSyncUnmatched();
  // 'orphan' juga RELOAD tiap masuk: snapshot manifest diperbarui tiap jam di background.
  if (view === 'orphan') S.loadOrphan();
  if (view === 'family') S.loadFamily();
  // 'set' punya semantik beda dari akd/kfa's "sekali doang" -- dipindah
  // dari listener terpisah yang tadinya nempel di tombol sidebar sendiri
  // (`.sb-item[data-view="set"]`, gak ada lagi): reload SETIAP kali masuk
  // view Set, KECUALI lagi ada detail panel yang lagi kebuka (biar gak
  // ilang begitu aja). Behavior persis sama kayak sebelumnya, cuma
  // tempat manggilnya yang pindah.
  if (view === 'set' && document.querySelector('.set-tab[data-tab="info"].active') && setDetailOpen() && !embedTerbuka()) switchSetTab('info'); // kartu form dipakai tempat lain selagi view lain terbuka
  if (view === 'set' && (!document.getElementById('setDetailWrap') || document.getElementById('setDetailWrap').style.display === 'none')) {
    loadSetList();
  }
  // Tampilan Produk / AKD yang sudah termuat sebelumnya tidak dimuat ulang tiap dibuka, KECUALI ada aksi yang mengubah datanya
  // sejak terakhir terlihat (markProdukStale). Modal edit yang masih terbuka menunda reload sampai ditutup (closeModal).
  stale.flush(view, modalState !== 'closed');
}
let produkLoadedOnce = false;
let akdLoadedOnce = false;
let kfaLoadedOnce = false;
// Penanda data basi (kesegaran.js). Aksi yang menulis ke DB dari luar list Produk (modal edit: harga & AKD, Set Management,
// Sync dari Sheet, edit AKD, Bulk Edit) cukup memanggil markProdukStale(); list dimuat ulang saat tampilannya kembali
// terlihat (modal ditutup / pindah tab) -- sekali saja, dengan halaman + kata kunci pencarian yang sama (loadProduk tanpa argumen).
const stale = createStaleTracker({
  invalidate: () => invalidateProdukStackCache(),
  reloadProduk: () => { loadProduk(); refreshProdukFilterCounts(true); },
  reloadDistinct: () => { try { sessionStorage.removeItem(PW_CACHE_PREFIX + 'distinct_filters_v2'); } catch (e) { /* abaikan */ } loadProdukDistinctValues(); },
  reloadAkd: () => { if (S.loadAkdDistinctValues) S.loadAkdDistinctValues(); if (S.loadAkd) S.loadAkd(); },
});
const markProdukStale = (opts) => stale.mark(opts); // opts: { akd, distinct }
const viewAktif = () => ((document.getElementById('appWrap') || {}).dataset || {}).view || '';
_switchView = switchView; // expose to the real top-level setSubroute() far below

// Pindah view DARI DALAM KODE (bukan klik sidebar). Dulu langsung switchView() -> isi layar pindah tapi
// URL + sorotan sidebar tetap di view lama (mis. dari modal produk "lompat ke KFA": layar KFA, sidebar
// masih "Produk"). Sekarang layar pindah seketika, lalu URL/sidebar disinkronkan lewat router
// (pnm:navigate -> navSetActive + setSubroute, yang cuma memanggil switchView() lagi = tidak berbahaya).
function goView(view) {
  switchView(view);
  if (view === 'produk' && location.pathname.replace(/\/+$/, '') === '/crud-produk') return; // /crud-produk = Produk
  routeTo('/crud-produk/' + view);
}

// ---- Auth ----
// Sesi kesembilan belas: per-page gate (gateWrap/loginFormWrap/gateMsg,
// checkWhitelistAndShowApp(), local onAuthStateChange subscription for
// gate purposes) DIHAPUS SELURUHNYA. router.js gak pernah mount() modul
// ini sampai shared/auth-gate.js konfirmasi sesi valid + whitelisted
// duluan -- jadi begitu mount() jalan, sesi SUDAH PASTI ada dan SUDAH
// PASTI whitelisted.
//
// UPDATE (sesi lanjutan): userEmailLabel/logoutBtn (+ the PNMAuth.getUser()
// call that filled the former) DIHAPUS -- keduanya cuma dupliat dari apa
// yang GLOBAL nav udah tampilin (.pw-nav-user-name/.pw-nav-logoutBtn di
// app/pages/nav/), sekarang satu-satunya sumber begitu sidebar page ini
// sendiri dibongkar (lihat komentar switchView() di atas). Tetep langsung
// load konten seperti biasa.
//
// FIX (koreksi lagi): 3 baris ini SEMPET ditaro persis di sini (posisi
// paling awal, niatnya "fire secepat mungkin, paralel sama setup
// lainnya" -- sama kayak sebelum sesi lanjutan) -- TAPI `loadProduk()`
// baca/nulis `lastQuery`, sebuah `let` yang baru DIDEKLARASIKAN ratusan
// baris di bawah sini (lihat dekat `topSearchInput`). Manggil fungsi yang
// butuh binding `let` itu SEBELUM baris deklarasinya sendiri sempet
// jalan = `ReferenceError: Cannot access 'lastQuery' before
// initialization` (temporal dead zone) -- persis error yang user laporan
// dari browser beneran. Dipindah ke UJUNG mount() (tepat sebelum
// `switchView(initialSub || 'produk')` yang udah ada di situ) supaya
// SEMUA `let`/`const` di seluruh body mount() udah pasti kejalanin
// duluan -- satu-satunya titik yang dijamin aman dari TDZ tanpa harus
// nelusurin semua dependency loadProduk()/refreshProdukFilterCounts()/
// handleNavParamsIfAny() satu-satu. Delay-nya gak berarti (masih di
// dalam pemanggilan mount() yang sama, sinkron, bukan nunggu event loop
// balik dulu).
// ?edit=<kode_produk> otomatis buka modal edit produk itu. ?return_to=konversian
// (+ opsional &return_sesi=<id>) nampilin tombol balik yang bawa user ke
// konversian.html?resume=1&refreshed=<kode>&sesi=<id> — refresh 1 kartu +
// resume sesi lewat mekanisme ?sesi= yang emang udah ada di sana (dipakai
// fitur share WhatsApp). Semua opt-in lewat query param; kalau halaman ini
// diakses langsung (bukan dari alur ini), gak ada bedanya sama sekarang.
// ══════════════════════════════════════════
let pnmReturnCtx = null; // {to, sesi, kode} — null kalau bukan hasil navigasi dari modul lain

async function handleNavParamsIfAny() {
  const params = new URLSearchParams(window.location.search);
  const returnTo = params.get('return_to');
  const editKode = params.get('edit');

  if (returnTo === 'konversian') {
    pnmReturnCtx = { to: 'konversian', sesi: params.get('return_sesi') || null, kode: editKode || null };
    const btn = document.getElementById('btnKembaliKonversi');
    btn.style.display = 'inline-flex';
    btn.addEventListener('click', () => {
      // SPA migration: '/index.html' -> '/' (root jadi shell; /app/shell.html
      // sudah dihapus). CLEAN URLS: target sekarang '/konversian'
      // langsung (real path), bukan '/' + '#konversian' lagi. Ini genuine
      // full-page navigation (bukan in-place SPA nav) — sama persis pola
      // yang dipakai navigateToEditProduk() di konversian/index.js buat
      // arah sebaliknya.
      const url = new URL('/konversian', window.location.href);
      url.searchParams.set('resume', '1');
      if (pnmReturnCtx.kode) url.searchParams.set('refreshed', pnmReturnCtx.kode);
      if (pnmReturnCtx.sesi) url.searchParams.set('sesi', pnmReturnCtx.sesi);
      window.location.href = url.toString();
    });
  }

  if (editKode) {
    const { data, error } = await sb.from('produk').select('id').eq('kode_produk', editKode).maybeSingle();
    if (error || !data) {
      showToast('Produk dengan kode ' + editKode + ' tidak ditemukan', true);
      return;
    }
    openEdit(data.id);
  }
}

// ---- Log Aktivitas ----
const LOG_ACTION_LABELS = { INSERT: 'Tambah', UPDATE: 'Ubah', DELETE: 'Hapus' };
// Kalau diisi { id, kode }, modal log dibatasi ke aktivitas set itu aja (dibuka dari tab History
// di Set Detail). null = log global. Di-reset tiap modal dibuka dari tombol "Log Aktivitas" header.
let logSetScope = null;
const LOG_TABLE_LABELS = { produk: 'Produk', produk_harga: 'Harga', produk_media: 'Media', master_produk: 'Master Produk', produk_akd: 'Relasi AKD', produk_set_item: 'Komposisi Set', akd: 'AKD' };
const logModalOverlay = document.getElementById('logModalOverlay');
document.getElementById('logToggle').addEventListener('click', () => { logSetScope = null; logModalOverlay.classList.add('open'); loadLog(1); });
document.getElementById('logModalCloseBtn').addEventListener('click', () => logModalOverlay.classList.remove('open'));
logModalOverlay.addEventListener('click', e => { if (e.target === logModalOverlay) logModalOverlay.classList.remove('open'); });
document.getElementById('log_refresh').addEventListener('click', () => loadLog(1));
document.getElementById('log_tanggal').addEventListener('change', () => loadLog(1));
document.getElementById('log_table').addEventListener('change', () => loadLog(1));
document.getElementById('log_action').addEventListener('change', () => loadLog(1));

let logPage = 1;
const LOG_PAGE_SIZE = 30;

async function loadLog(page){
  logPage = page || logPage || 1;
  const logList = document.getElementById('logList');
  renderLogScopeBar();
  logList.innerHTML = '<div style="color:var(--text-muted);padding:14px;">Memuat log...</div>';
  let query = sb.from('audit_log').select('*', { count: 'exact' }).order('changed_at', { ascending: false });
  const tgl = document.getElementById('log_tanggal').value;
  const tbl = document.getElementById('log_table').value;
  const act = document.getElementById('log_action').value;
  if (tgl) query = query.gte('changed_at', tgl + 'T00:00:00').lte('changed_at', tgl + 'T23:59:59');
  if (tbl) query = query.eq('table_name', tbl);
  if (act) query = query.eq('action', act);
  if (logSetScope) query = query.or(buildSetAuditOrFilter(logSetScope.id, logSetScope.kode));
  const from = (logPage - 1) * LOG_PAGE_SIZE;
  const to = from + LOG_PAGE_SIZE - 1;
  query = query.range(from, to);

  const { data, error, count } = await query;
  if (error) { logList.innerHTML = `<div style="color:var(--rust);padding:14px;">Gagal memuat log: ${escapeHtml(error.message)}</div>`; return; }
  const total = count || 0;
  renderPgBar(document.getElementById('logPagination'), {
    page: logPage, pageSize: LOG_PAGE_SIZE, total,
    onPageChange: (p) => loadLog(p)
  });
  if (!data || data.length === 0) { logList.innerHTML = '<div style="color:var(--text-muted);padding:14px;">Tidak ada aktivitas.</div>'; return; }

  const itemMap = logSetScope ? await resolveSetItemNames(data) : new Map();
  logList.innerHTML = '';
  data.forEach((row, idx) => {
    const el = document.createElement('div');
    el.className = 'log-entry';
    const jam = new Date(row.changed_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    el.innerHTML = `
      <div class="log-entry-top">
        <span class="log-action ${row.action}">${LOG_ACTION_LABELS[row.action] || row.action}</span>
        <span class="log-table">${LOG_TABLE_LABELS[row.table_name] || row.table_name}</span>
        <span class="log-meta">${jam} · ${escapeHtml(row.changed_by || 'tidak diketahui')}</span>
      </div>
      <div class="log-summary">${logSetScope ? buildSetHistorySummary(row, itemMap) : buildLogSummary(row)}</div>
      <button class="log-diff-toggle" data-idx="${idx}">Lihat detail</button>
      <div class="log-diff" id="logdiff-${idx}">${escapeHtml(JSON.stringify({ before: row.old_data, sesudah: row.new_data }, null, 2))}</div>
    `;
    el.querySelector('.log-diff-toggle').addEventListener('click', e => {
      const diffEl = document.getElementById('logdiff-' + idx);
      diffEl.classList.toggle('open');
      e.target.textContent = diffEl.classList.contains('open') ? 'Sembunyikan detail' : 'Lihat detail';
    });
    logList.appendChild(el);
  });
}
function buildLogSummary(row){
  const label = LOG_TABLE_LABELS[row.table_name] || row.table_name;
  const idText = row.record_id ? `<span class="kode-cell">${escapeHtml(row.record_id)}</span>` : '';
  if (row.action === 'INSERT') {
    const nama = row.new_data?.nama_produk || row.new_data?.judul || row.new_data?.deskripsi_vendor || '';
    return `Menambahkan ${label} ${idText}${nama ? ' — ' + escapeHtml(nama) : ''}`;
  }
  if (row.action === 'DELETE') {
    const nama = row.old_data?.nama_produk || row.old_data?.judul || '';
    return `Menghapus ${label} ${idText}${nama ? ' — ' + escapeHtml(nama) : ''}`;
  }
  const before = row.old_data || {}, after = row.new_data || {};
  const changed = Object.keys(after).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]) && k !== 'updated_at');
  const fieldsText = changed.length ? changed.slice(0, 4).join(', ') + (changed.length > 4 ? `, +${changed.length - 4} lainnya` : '') : 'tidak ada field berubah';
  return `Mengubah ${label} ${idText} — field: ${escapeHtml(fieldsText)}`;
}

// ================================================================
// PRODUK LIST — search pakai RPC search_produk_dengan_harga
// ================================================================
let currentProdukId = null;
let masterExists = false;
let hargaRows = [];
let mediaRows = [];
let currentAkdLinks = [];
let currentView = localStorage.getItem('produkView') || 'table';

// showToast/crudConfirm/crudAlert/renderPgBar DIPINDAH ke ./ui-utils.js
// (breakup sesi ini — 4 fungsi ini gak nyimpen/baca state apa pun selain
// parameter + document.getElementById + window.PNMToast, jadi aman
// diekspor langsung tanpa pola installXxx(S) kayak modul konversian).
// Logic-nya TIDAK diubah, cuma dipindah lokasi + jadi named export.

const tableBody = document.getElementById('tableBody');
// Kolom kode (sticky) dapat bayangan tipis hanya saat isi tabel memang sedang tergeser ke kanan.
{
  const vb = tableBody.closest('.vbody');
  if (vb) vb.addEventListener('scroll', () => vb.classList.toggle('is-scrolled-x', vb.scrollLeft > 4), { passive: true });
}
const cardWrap = document.getElementById('cardWrap');
const tableWrap = document.getElementById('tableWrap');
const produkPgEl = document.getElementById('produkPagination'); // di-cache: loadProduk yang selesai saat modul terparkir tidak boleh query ke dokumen (DOM-nya terlepas -> null)
const produkHasil = document.getElementById('produkHasil');     // "Hasil: N produk" di bar pintasan (mengikuti search + semua token)
const produkTotalSub = document.getElementById('produkCount');  // subjudul: total seluruh katalog
const viewTableBtn = document.getElementById('viewTableBtn');
const viewCardBtn = document.getElementById('viewCardBtn');

function setView(v){
  currentView = v;
  localStorage.setItem('produkView', v);
  viewTableBtn.classList.toggle('active', v === 'table');
  viewCardBtn.classList.toggle('active', v === 'card');
  tableWrap.style.display = v === 'table' ? 'block' : 'none';
  cardWrap.style.display = v === 'card' ? 'grid' : 'none';
  const colsBtn = document.getElementById('produkColsBtn');
  if (colsBtn) colsBtn.style.display = v === 'table' ? '' : 'none';
}
viewTableBtn.addEventListener('click', () => setView('table'));
viewCardBtn.addEventListener('click', () => setView('card'));
setView(currentView);

// Alur salin (copy.js). Semua akses ke state index.js lewat closure (dibaca saat dipanggil, bukan saat dibuat).
const copyKit = createCopyKit({
  sb, tableBody, cardWrap, showToast,
  fetchAkdNoMap: (ids, opts) => fetchAkdNoMap(ids, opts),
  stokOf: (id) => produkStokCache.get(id),
  ensureStok: (ids) => ensureStokForIds(ids),
  get stokLabel() { return STOK_LABEL; }, // getter: STOK_LABEL (const) baru dideklarasi di bawah
  sealLabel: (s) => SEAL_LABELS[s] || 'Belum ada AKD',
  // Salin baris / salin banyak = kolom yang TAMPIL di tabel (WYSIWYG, kolom dinamis dari filter ikut). colKit dibuat sesudah copyKit,
  // jadi semua akses lewat closure dan baru dibaca saat dipanggil.
  table: {
    labels: () => colKit.visibleLabels(),
    prepare: (rows) => siapkanSalinan(rows),
    tsv: (rows, header) => colKit.copyTsv(rows, { header, extraCtx: (p) => ({ flagsText: produkFlagsText(p) }) }),
  },
  // Dari popover "Kolom yang disalin": buka pilihan kolom tabel. Tombol "Kolom" di toolbar tersembunyi di tampilan kartu -> pakai pemicu salin.
  openTableColumns: (anchor) => { const b = document.getElementById('produkColsBtn'); colKit.openPicker(b && b.offsetParent ? b : anchor); },
  // Aksi cepat di menu klik kanan / tombol Salin (sama dengan yang ada di modal edit; hapus tetap lewat cek relasi + konfirmasi).
  rowActions: (p) => [
    { key: 'edit', label: p.tipe === 'SET' ? 'Buka set' : 'Edit produk', icon: 'pencil', run: () => { if (p.tipe === 'SET') goToSetDetail(p.id); else goToProdukEdit(p.id); } },
    ...(window.PNMAuth?.can?.('hapus') === false ? [] : [{ key: 'hapus', label: 'Hapus produk…', icon: 'trash', danger: true, run: () => deleteProdukInner(p.id, p.kode_produk) }]),
  ],
});
// Verified tiga keadaan: set belum tiba (null) = skeleton, bukan "tidak verified". Satu scope dengan produkVerifiedIdSet (mount).
function verifiedBadgeFor(id){
  return produkVerifiedIdSet ? verifiedBadgeHtml(produkVerifiedIdSet.has(id)) : SK_BADGE;
}
// Urutan satu kolom dari menu header (urut-header.js); null = urutan bawaan (terakhir diubah dulu). Sengaja dideklarasikan
// SEBELUM colKit: header pertama digambar saat colKit dibuat dan membaca nilai ini (dideklarasikan di bawah = TDZ).
let produkSort = null; // { key, dir: 'asc' | 'desc' }
let headMenuSiap = false; // true setelah produkActiveFilters dideklarasikan (di bawah); sebelum itu header digambar tanpa penanda filter
const labelKolomProduk = (key) => (TABLE_COLS.find((c) => c.key === key) || {}).label || key;
// Kolom tabel Produk yang bisa diatur (kolom-tabel.js): tampil/sembunyi, urutan, preset. Disimpan di localStorage.
const colKit = createTableColumns({
  headMenu: {
    punya: (k) => punyaMenuHeader(k),
    arah: (k) => (produkSort && produkSort.key === k ? produkSort.dir : ''),
    filterAktif: (k) => headMenuSiap && !!(KOLOM_MENU[k] && KOLOM_MENU[k].dim) && produkActiveFilters.some((f) => f.dim === KOLOM_MENU[k].dim),
    buka: (k, el) => headMenuCtl.buka(k, el), // headMenuCtl dibuat tepat setelah colKit; hanya dipanggil saat klik
  },
  sb,
  headRow: document.getElementById('produkHeadRow'),
  tableBody,
  helpers: {
    btn: (key, label) => copyKit.btn(key, label),
    moreCell: (p) => copyKit.moreCell(p),
    verified: (id) => verifiedBadgeFor(id),
    seal: (p) => sealHtml(p.status_akd, p.id),
    akdNoOf: (id) => copyKit.akdOf(id),
    extraOf: (id) => copyKit.extraOf(id),
    stokCell: (id) => stokCellHtml(id),
    // data mentah untuk export (kolom-tabel.js exportRow)
    stokOf: (id) => produkStokCache.get(id),
    get stokLabel() { return STOK_LABEL; }, // getter: STOK_LABEL (const) baru dideklarasi di bawah
    sealLabel: (s) => SEAL_LABELS[s] || 'Belum ada AKD',
    isVerified: (id) => !!produkVerifiedIdSet && produkVerifiedIdSet.has(id),
  },
  onChange: () => { applyProdukColumns(); copyKit.refresh(); if (exportPanelRepaint) exportPanelRepaint(); },
  // Preset Pricelist menyalakan "Hanya produk siap jual" (link kotor/bercatatan + tanpa harga dibuang), Audit mematikannya.
  onPreset: (pr) => {
    if (typeof pr.siapJual !== 'boolean') return;
    const cb = document.getElementById('produkExportSiapJual');
    if (cb) { cb.checked = pr.siapJual; cb.dispatchEvent(new Event('change')); }
  },
});
colKit.renderHead();
// Menu header kolom (klik judul -> urutkan + saring). Hanya pintu masuk: filter dari menu memakai state & chip yang sama
// dengan "+ Tambah Filter" (addProdukFilter / removeProdukFilter), jadi export dan chip otomatis konsisten.
const headMenuCtl = createHeaderMenu({
  getSort: () => produkSort,
  setSort: (s) => setProdukSort(s),
  getFilters: () => produkActiveFilters,
  labelKolom: labelKolomProduk,
  setFilter: (dim, value, label) => { const d = PRODUK_FILTER_DIMS.find((x) => x.key === dim); addProdukFilter(dim, value, (d ? d.label : dim) + ': ' + label); },
  removeFilter: (dim) => removeProdukFilter(dim),
  openValuePicker: (dim) => bukaPilihNilaiFilter(dim),
});
document.getElementById('produkColsBtn').addEventListener('click', (e) => colKit.openPicker(e.currentTarget));
// Kontrol klasifikasi (atribut-ui.js): bagian "Klasifikasi" di modal edit + dialog "Atur klasifikasi" dari bar produk terpilih.
// Koreksi manual menimpa nilai otomatis; setelah berubah, opsi filter Keluarga dan daftar dimuat ulang (setelahAtributBerubah).
const atributUi = createAtributUi({
  sb, showToast,
  ensureKlas: () => ensureKlas(),
  keluargaNames: async () => { await ensureKeluargaOptions(); return produkDistinct.keluarga; },
  getSelectedRows: () => copyKit.selectedRows(),
  onChanged: () => setelahAtributBerubah(),
});
copyKitDestroy = () => { copyKit.destroy(); colKit.destroy(); headMenuCtl.destroy(); atributUi.destroy(); akdLookup = () => []; };
akdLookup = (id) => copyKit.akdOf(id);

let lastQuery = '';
let topSearchTimer = null;
const topSearchInput = document.getElementById('topSearchInput');
const topSearchClear = document.getElementById('topSearchClear');
let topSearchPending = false; // true = ketikan terakhir belum dieksekusi (debounce 300 ms jalan); suspend() menahannya, resume() menjalankannya
function runTopSearch(){
  topSearchPending = false;
  goView('produk');
  loadProduk(topSearchInput.value);
}
topSearchInput.addEventListener('input', () => {
  clearTimeout(topSearchTimer);
  topSearchClear.style.display = topSearchInput.value ? 'block' : 'none';
  syncTopSearchKbd();
  topSearchPending = true;
  topSearchTimer = setTimeout(runTopSearch, 300);
});
topSearchClear.addEventListener('click', () => {
  topSearchInput.value = '';
  topSearchClear.style.display = 'none';
  syncTopSearchKbd();
  loadProduk('');
  topSearchInput.focus();
});

let produkPage = 1;
let produkSearchCtl = null; // AbortController RPC search terakhir: search baru / search dikosongkan membatalkan yang lama
let produkSearchSeq = 0;    // hanya naik saat search BERUBAH (bukan saat ganti halaman) -> hasil search basi dibuang
let produkSearchRawRows = []; // hasil lengkap dari RPC search_produk_dengan_harga, BELUM difilter status
let produkLoadSeq = 0; // nomor urut loadProduk: respons yang lebih lambat dari panggilan yang lebih baru dibuang, gak boleh nimpa tampilan
let produkSearchRawQuery = null; // kata kunci yang dipakai untuk mengisi produkSearchRawRows (null = belum ada / search dikosongkan)
let produkSearchDirty = false; // true = data berubah (hapus/simpan/bulk/verified): hasil search yang di-cache di produkSearchRawRows sudah basi, wajib query ulang
let produkSearchAllRows = []; // produkSearchRawRows setelah difilter status_akd/link, di-page di client

// ---- Filter status (chip bar di atas list Produk) ----
// 'all' gak butuh kondisi tambahan. Sisanya map ke kolom status_akd, kecuali
// 'disetujui_tanpa_link' yang kondisinya gabungan status_inaproc + link_v6 kosong
// (logic-nya sama persis kayak renderInaprocIndikator() di modal edit, cuma di sini
// dipakai buat nyaring list, bukan cuma nampilin di satu produk).
const PRODUK_FILTERS = {
  all: null,
  belum_diajukan: p => p.status_akd === 'belum_diajukan',
  belum_firm: p => p.status_akd === 'belum_firm',
  di_luar_cakupan: p => p.status_akd === 'di_luar_cakupan',
  terhubung: p => p.status_akd === 'terhubung',
  disetujui_tanpa_link: p => p.status_inaproc === 'Disetujui' && !p.link_v6,
  verified: p => !!produkVerifiedIdSet && produkVerifiedIdSet.has(p.id),
};
// Slot chip status LAMA (7 chip dihapus di Product Manager, 2026-11): sekarang SELALU 'all'. Semua kondisi adalah token di produkActiveFilters;
// slot ini dipertahankan hanya supaya jalur lama (p_status_filter RPC, applyProdukFilterToQuery) tetap utuh tanpa operasi besar.
const produkActiveFilter = 'all';
// Token Verified: jalur client memuat cache baris berbadge (ensureVerifiedRows) lalu menyaring token lain di client.
const verifiedAktif = () => produkActiveFilters.some(f => f.dim === 'verified');
function applyProdukFilterToQuery(query, filterKey){
  if (filterKey === 'disetujui_tanpa_link') return query.eq('status_inaproc', 'Disetujui').is('link_v6', null);
  if (filterKey && filterKey !== 'all') return query.eq('status_akd', filterKey);
  return query;
}

// Brand (2026-11-20): produk.brand text nullable, nilai disimpan UPPERCASE (ROBUST, ADLER, ...). Filter "Tanpa brand"
// memakai nilai khusus ini (harus sama dengan yang dikenali RPC get_produk_list -> sql/02_brand_produk.sql).
const BRAND_NONE = '__NONE__';

// ---- Filter bertumpuk ("+ Tambah Filter") — di-AND-kan di atas chip status di atas
// DAN di atas search yang lagi aktif. Sengaja dipasang di sini (Produk), bukan di
// halaman AKD, karena semua dimensinya adalah properti produk (golongan, tipe,
// is_active, status_inaproc, ketersediaan harga) — bukan properti AKD.
let produkActiveFilters = []; // [{ dim, value, label }]
headMenuSiap = true;
// Urutan kolom dan filter "Sudah / Belum diisi" (golongan, status INAPROC, brand terisi) tidak dikenal RPC get_produk_list:
// daftar yang memakainya dibaca langsung dari tabel produk (daftar-langsung.js).
const perluJalurLangsung = () => !!produkSort || produkActiveFilters.some(butuhJalurLangsung);
let produkDistinct = { tipe: [], golongan: [], status_inaproc: [], brand: [], keluarga: [] };
// Keluarga set (2026-11-20): nama dasar set tanpa nomor varian (MAYOR S. 2 -> MAYOR S). Sumber: view v_keluarga_set /
// v_produk_keluarga (supabase/03_keluarga_set.sql). Opsi filter dimuat sekali saat dimensi dibuka (cache sessionStorage 30 menit),
// filternya sendiri dikerjakan di jalur client (lihat loadProduk) karena RPC get_produk_list tidak mengenal keluarga.
let produkKeluargaN = new Map(); // nama keluarga -> jumlah varian (label opsi filter)
const keluargaAktif = () => produkActiveFilters.some(f => f.dim === 'keluarga');
// Kategori & Spesialisasi (2026-11-21; menggantikan sub-modul Kategori & Spesialisasi): atribut produk dari cache klasifikasi
// seluruh katalog (klasifikasi.js, dimuat sekali). Dimensi filternya (kategori, spes, klas_cek) hanya dikenal client --
// RPC get_produk_list tidak mengenalnya -- jadi punya jalur client sendiri di loadProduk (pola sama dengan Keluarga set).
const klasAktif = () => produkActiveFilters.some(f => isKlasDim(f.dim));
let produkVerifiedIdSet = null; // Set<produk_id> berbadge Verified (RPC get_verified_produk_ids, 1 baris jsonb)
let produkVerifiedRows = null;  // cache baris produk berbadge (dipakai chip "Verified" — ~700 baris, cukup ditarik sekali)
let produkHargaIdSet = null; // Set<produk_id> yang SUDAH punya baris produk_harga, dimuat lazy pas dimensi "harga" dipakai
let produkLastTotal = 0; // jumlah hasil filter terakhir -> ringkasan di menu Export
let produkAkdPlaceholderIds = null; // Set<produk_id> yang hanya tertaut placeholder "TIDAK ADA" (null = belum dimuat); dibuang invalidateProdukStackCache()
let _akdPhInflight = null;
async function ensureAkdPlaceholder(){
  if (produkAkdPlaceholderIds) return true;
  if (!_akdPhInflight) _akdPhInflight = muatHanyaPlaceholder(sb).finally(() => { _akdPhInflight = null; });
  const r = await _akdPhInflight;
  if (r.error) { console.warn('muatHanyaPlaceholder gagal:', r.error.message || r.error); return false; }
  produkAkdPlaceholderIds = r.ids;
  return true;
}
// Filter server untuk jalur langsung: filter AKD membawa daftar id placeholder (lihat pasangFilterServer di daftar-langsung.js).
function bagiFilterProduk(){
  const { server, klien } = bagiFilter(produkActiveFilters);
  const ph = produkAkdPlaceholderIds ? [...produkAkdPlaceholderIds] : [];
  return { server: server.map(f => f.dim === 'akd' ? { ...f, idsTanpaAsli: ph } : f), klien };
}
let produkCatalogTotal = 0; // total seluruh katalog (RPC get_produk_filter_counts.all) -> subjudul + keterangan paging
function paintProdukTotalSub(){ if (produkTotalSub && produkCatalogTotal) produkTotalSub.textContent = produkCatalogTotal.toLocaleString('id-ID') + ' produk'; }
// Total daftar biasa (chip status, tanpa search / filter tambahan). Dipakai ulang HANYA saat user cuma pindah halaman
// (tombol paging), dan dibuang oleh invalidateProdukStackCache() (simpan / hapus / bulk / verified) serta berumur maks. 5 menit.
let produkTotalCache = null; // { key, total, t }
const PRODUK_TOTAL_TTL_MS = 5 * 60 * 1000;
let produkCurrentFilteredFull = null; // hasil filter lengkap dari jalur search (client-side match) -> sumber Download Excel pas search aktif

const PRODUK_FILTER_DIMS = [
  { key: 'tipe', label: 'Tipe', icon: 'ti-category-2', dynamic: 'tipe', multi: true },
  { key: 'grub', label: 'Grub set', icon: 'ti-tags', multi: true, options: OPSI_GRUB },
  { key: 'golongan', label: 'Golongan', icon: 'ti-tag', dynamic: 'golongan' },
  { key: 'brand', label: 'Brand', icon: 'ti-building-factory-2', dynamic: 'brand' },
  // Keluarga set: pilih banyak keluarga sekaligus (ada ratusan, jadi ada kotak cari). Hanya menyaring SET.
  { key: 'keluarga', label: 'Keluarga set', icon: 'ti-folders', dynamic: 'keluarga', multi: true, searchable: true },
  // Kategori & Spesialisasi: opsi dari cache klasifikasi (klasifikasi.js), cakupan produk AKTIF.
  // Klasifikasi "perlu dicek" = dugaan sistem / belum ada petunjuk / golongan belum dipetakan (penanda ⚠ di tab lama).
  { key: 'kategori', label: 'Kategori', icon: 'ti-layout-grid', klas: true, multi: true },
  { key: 'spes', label: 'Spesialisasi', icon: 'ti-stethoscope', klas: true, multi: true, searchable: true },
  { key: 'klas_cek', label: 'Klasifikasi', icon: 'ti-alert-triangle', options: [
      { value: 'ya', label: 'Perlu dicek' },
      { value: 'tidak', label: 'Sudah terpetakan' },
  ]},
  { key: 'is_active', label: 'Status Aktif', icon: 'ti-toggle-right', options: [
      { value: 'aktif', label: 'Aktif' },
      { value: 'nonaktif', label: 'Nonaktif' },
  ]},
  { key: 'status_inaproc', label: 'Status INAPROC', icon: 'ti-shield-check', dynamic: 'status_inaproc' },
  { key: 'harga', label: 'Ketersediaan Harga', icon: 'ti-currency-dollar', options: [
      { value: 'ada', label: 'Sudah ada harga' },
      { value: 'kosong', label: 'Belum ada harga' },
  ]},
  { key: 'link_v6', label: 'Link V6', icon: 'ti-link', options: [
      { value: 'ada', label: 'Sudah diisi' },
      { value: 'kosong', label: 'Belum diisi' },
  ]},
  // AKD: pertanyaan yang sama dengan chip "Sudah ada AKD" / "Perlu AKD" -- status_akd = 'terhubung' atau bukan --
  // tapi bisa ditumpuk dengan filter lain (mis. Sudah ada AKD + Link V6 Belum diisi). Dikerjakan server lewat jalur langsung.
  { key: 'akd', label: 'AKD', icon: 'ti-file-certificate', options: [
      { value: 'ada', label: 'Sudah ada AKD' },
      { value: 'kosong', label: 'Belum ada AKD' },
  ]},
  // Status (2026-11): nilai status_akd selain 'terhubung' (itu sudah "AKD: Sudah ada AKD"). Nilai DB tidak berubah, hanya labelnya.
  { key: 'status', label: 'Status', icon: 'ti-flag', options: [
      { value: 'belum_firm', label: 'Belum firm' },
      { value: 'di_luar_cakupan', label: 'Di luar cakupan' },
      { value: 'belum_diajukan', label: 'Belum diajukan' },
  ]},
  // Verified: centang biru INAPROC (set id dari get_verified_produk_ids). Hanya "Ya": produk tanpa badge = tidak memakai filter ini.
  { key: 'verified', label: 'Verified', icon: 'ti-rosette-discount-check', options: [
      { value: 'ya', label: 'Ya' },
  ]},
  // Terakhir diubah: updated_at dalam 24 jam / 7 hari / 30 hari terakhir. Pasangan urutan bawaan (terakhir diubah dulu).
  { key: 'terakhir', label: 'Terakhir diubah', icon: 'ti-clock', options: [
      { value: '24j', label: '24 jam terakhir' },
      { value: '7h', label: '7 hari terakhir' },
      { value: '30h', label: '30 hari terakhir' },
  ]},
  // Stok = atribut produk, sama kayak Harga & Link V6: bisa ditumpuk dengan filter lain
  // (mis. Stok Siap + Link V6 Sudah ada = "siap tayang"; Stok Siap + Harga Belum ada = "ada stok, belum ada harga").
  // Sumber: view v_produk_stok_ringkas (sql/01_stok_filter_produk.sql). Definisi status SAMA dengan v_siap_tayang.
  { key: 'stok', label: 'Stok', icon: 'ti-packages', options: [
      { value: 'READY', label: 'Siap' },
      { value: 'INDENT', label: 'Indent (stok kosong / tidak tercatat)' },
      { value: 'DATA_TIDAK_LENGKAP', label: 'Set: data stok komponen belum lengkap' },
  ]},
];

// ---- Stok per produk (untuk chip di baris, filter jalur client, dan kolom Excel) ----
// Cache per produk_id dengan TTL pendek: stok bisa berubah kapan saja lewat upload di halaman Stok,
// tapi gak perlu tarik ulang tiap ganti halaman. Gagal ambil (mis. SQL migrasi belum jalan) TIDAK
// boleh mematikan halaman Produk -- cukup chip/kolom stok kosong.
const STOK_TTL_MS = 2 * 60 * 1000;
const STOK_LABEL = { READY: 'Siap', INDENT: 'Indent', DATA_TIDAK_LENGKAP: 'Data tidak lengkap' };
const STOK_PILL = { READY: 'ok', INDENT: 'neutral', DATA_TIDAK_LENGKAP: 'warn' };
const produkStokCache = new Map(); // produk_id -> { t, status, qty }
async function ensureStokForIds(ids){
  const now = Date.now();
  const need = ids.filter(id => { const c = produkStokCache.get(id); return !c || (now - c.t) > STOK_TTL_MS; });
  if (!need.length) return true;
  const CHUNK = 150, jobs = []; // 1 baris per produk_id -> aman dari limit 1000 baris PostgREST
  for (let i = 0; i < need.length; i += CHUNK) {
    jobs.push(sb.from('v_produk_stok_ringkas').select('produk_id,stok_status,qty_ready').in('produk_id', need.slice(i, i + CHUNK)));
  }
  const results = await Promise.all(jobs);
  let ok = true;
  results.forEach(res => {
    if (res.error) { ok = false; console.warn('v_produk_stok_ringkas gagal:', res.error.message); return; }
    (res.data || []).forEach(r => produkStokCache.set(r.produk_id, { t: now, status: r.stok_status, qty: r.qty_ready == null ? null : Number(r.qty_ready) }));
  });
  return ok;
}
function stokTitle(sk){
  const qty = Number(sk.qty);
  const showQty = sk.status === 'READY' && Number.isFinite(qty);
  return sk.status === 'READY' ? 'Stok siap' + (showQty ? ': ' + qty.toLocaleString('id-ID') : '')
    : sk.status === 'INDENT' ? 'Stok kosong / belum tercatat di file stok'
    : 'Data stok sebagian komponen set belum ada';
}
// Isi sel kolom "Stok" di tabel: READY = angka (tabular, rata kanan), INDENT / data kurang = teks.
function stokCellHtml(id){
  const sk = produkStokCache.get(id);
  if (!sk || !STOK_LABEL[sk.status]) return '<span class="stok stok-none">—</span>';
  const qty = Number(sk.qty);
  const title = escapeHtml(stokTitle(sk));
  if (sk.status === 'READY') {
    return Number.isFinite(qty)
      ? `<span class="stok stok-ready" title="${title}"><b>${qty.toLocaleString('id-ID')}</b> siap</span>`
      : `<span class="stok stok-ready" title="${title}">Siap</span>`;
  }
  if (sk.status === 'INDENT') return `<span class="stok stok-indent" title="${title}">Indent</span>`;
  return `<span class="stok stok-warn" title="${title}">Data kurang</span>`;
}
// Versi satu baris buat kartu (tampilan grid).
function stokPillHtml(id){
  if (produkPhase.stok === 'loading') return '<span class="sk sk-pill" aria-hidden="true"></span>';
  if (produkPhase.stok === 'error') return '<button type="button" class="sk-fail" data-retry title="Stok gagal dimuat. Klik untuk mencoba lagi">Stok gagal dimuat</button>';
  const sk = produkStokCache.get(id);
  if (!sk || !STOK_LABEL[sk.status]) return '';
  const qty = Number(sk.qty);
  const showQty = sk.status === 'READY' && Number.isFinite(qty);
  const text = sk.status === 'DATA_TIDAK_LENGKAP' ? 'Data stok kurang' : (showQty ? qty.toLocaleString('id-ID') + ' siap' : STOK_LABEL[sk.status]);
  return `<span class="stok stok-${sk.status === 'READY' ? 'ready' : sk.status === 'INDENT' ? 'indent' : 'warn'}" title="${escapeHtml(stokTitle(sk))}">Stok: ${escapeHtml(text)}</span>`;
}

// ---- Cache kecil di sessionStorage (hemat IO DB free tier) ----
// Opsi filter (tipe/golongan/status) hampir tidak pernah berubah, jadi tidak perlu
// di-scan ulang tiap load halaman. Angka chip lebih dinamis -> TTL pendek + bisa dipaksa.
const PW_CACHE_PREFIX = 'pnm_crud_cache:';
function pwCacheGet(key, maxAgeMs){
  try {
    const raw = sessionStorage.getItem(PW_CACHE_PREFIX + key);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o.t !== 'number') return null;
    return { data: o.d, fresh: (Date.now() - o.t) <= maxAgeMs };
  } catch (e) { return null; }
}
function pwCacheSet(key, data){
  try { sessionStorage.setItem(PW_CACHE_PREFIX + key, JSON.stringify({ t: Date.now(), d: data })); } catch (e) {}
}

// Datalist brand di form Edit Produk: saran dari brand yang sudah ada, supaya ketikan gak melenceng
// ("Adler" vs "ADLER" vs "Adler "). Disimpan UPPERCASE di saveProdukInner.
function syncBrandDatalist(){ isiBrandSelect(); } // nama lama dipertahankan: dipanggil dari beberapa tempat

// Brand sekarang SELECT (bukan teks bebas): isinya brand yang ada di data + "Tanpa brand". Nilai produk yang dibuka
// selalu ikut jadi opsi, jadi brand yang belum ada di cache tetap tampil benar dan tidak terhapus diam-diam saat Simpan.
function isiBrandSelect(nilai){
  const sel = document.getElementById('f_brand');
  if (!sel) return;
  const cur = nilai !== undefined ? nilai : sel.value;
  const opsi = opsiBrand(produkDistinct.brand, cur);
  sel.innerHTML = '<option value="">Tanpa brand</option>' + opsi.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
  sel.value = String(cur ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}
function setBrandValue(v){ isiBrandSelect(v == null ? '' : v); renderBrandHint(); }

// Peringatan non-blokir: awalan kode (AD / RB) vs brand terpilih. Awalan lain tidak ditegur.
function renderBrandHint(){
  const box = document.getElementById('brandHint');
  if (!box) return;
  const w = peringatanBrand(document.getElementById('f_kode_produk').value, document.getElementById('f_brand').value);
  box.hidden = !w;
  if (!w) return;
  document.getElementById('brandHintText').textContent = w.pesan;
  const btn = document.getElementById('brandHintBtn');
  btn.textContent = 'Pakai ' + w.saran;
  btn.dataset.saran = w.saran;
}
document.getElementById('brandHintBtn').addEventListener('click', (e) => {
  const saran = e.currentTarget.dataset.saran;
  if (!saran) return;
  setBrandValue(saran);
  document.getElementById('f_brand').dispatchEvent(new Event('change', { bubbles: true })); // ikut jalur dirty yang sama
});
document.getElementById('f_brand').addEventListener('change', renderBrandHint);
document.getElementById('f_kode_produk').addEventListener('input', renderBrandHint);

// Identitas dikunci untuk produk yang sudah tersimpan. Inputnya tetap ada di DOM (nilainya tetap dibaca saveProdukInner),
// hanya tidak bisa diedit. Produk baru: kode & tipe tetap field biasa karena belum ada yang bergantung padanya.
function kunciIdentitas(kunci){
  document.getElementById('f_kode_produk').readOnly = !!kunci;
  document.getElementById('f_tipe').disabled = !!kunci;
  document.getElementById('identitasKunci').hidden = !kunci;
}
// Zona berbahaya (hapus): hanya untuk produk tersimpan dan akun yang punya izin hapus.
function tampilkanHapus(tampil){
  const boleh = !!tampil && window.PNMAuth?.can?.('hapus') !== false;
  deleteBtn.style.display = boleh ? 'inline-flex' : 'none';
  const zona = document.getElementById('zonaBahaya');
  zona.hidden = !boleh;
  if (!boleh) zona.open = false;
  document.getElementById('hapusKonfirmasi').value = '';
  document.getElementById('hapusKodeLabel').textContent = boleh ? document.getElementById('f_kode_produk').value.trim() : '';
}

let _distinctInflight = null;
async function loadProdukDistinctValues(){
  // DISTINCT dihitung penuh di Postgres (tanpa limit baris). Hasilnya di-cache 30 menit
  // di sessionStorage supaya tidak scan tabel produk tiap halaman dibuka.
  const applyData = data => {
    produkDistinct.tipe = data?.tipe || [];
    produkDistinct.golongan = data?.golongan || [];
    produkDistinct.status_inaproc = data?.status_inaproc || [];
    produkDistinct.brand = data?.brand || [];
    syncBrandDatalist();
  };
  const cached = pwCacheGet('distinct_filters_v2', 30 * 60 * 1000);
  if (cached) { applyData(cached.data); if (cached.fresh) return; }
  if (_distinctInflight) return _distinctInflight;
  _distinctInflight = (async () => {
    const { data, error } = await sb.rpc('get_produk_distinct_filters');
    if (error) {
      // masih punya cache (walau basi) -> pakai saja, jangan ganggu user dengan toast
      if (!cached) showToast('Gagal memuat opsi filter: ' + error.message, true);
      return;
    }
    applyData(data);
    pwCacheSet('distinct_filters_v2', data);
  })();
  try { await _distinctInflight; } finally { _distinctInflight = null; }
}

async function ensureProdukHargaSet(){
  if (produkHargaIdSet) return;
  // RPC balikin SATU baris array (bukan ribuan baris satu-satu), jadi gak
  // kena limit baris PostgREST berapapun besar produk_harga nanti tumbuh
  // -- beda dari .select('produk_id').limit(20000) yang dulu kepotong diam-diam
  // pas produk_harga sudah 22 ribu baris (2 ribu produk salah kelihatan "belum ada harga").
  const { data, error } = await sb.rpc('get_produk_harga_ids');
  if (error) {
    showToast('Gagal cek ketersediaan harga: ' + error.message, true);
    produkHargaIdSet = new Set();
    return;
  }
  produkHargaIdSet = new Set(data || []);
}
// PERF: dulu loadProduk()/loadSetList() nunggu SELURUH set produk_id berharga
// (ribuan UUID) diunduh dulu sebelum tabel bisa tampil. Sekarang cukup tanya
// DB untuk ID yang ada di halaman (<= 30) lewat RPC get_produk_harga_exist.
// Kalau RPC belum dimigrasi -> fallback ke cara lama (set global).
async function fetchHargaExistForIds(ids){
  if (!ids.length) return new Set();
  const { data, error } = await sb.rpc('get_produk_harga_exist', { p_ids: ids });
  if (!error && Array.isArray(data)) return new Set(data);
  console.warn('get_produk_harga_exist gagal, fallback ke set global:', error && error.message);
  await ensureProdukHargaSet();
  return produkHargaIdSet;
}
async function ensureVerifiedSet(){
  // Maksimal 3 putaran: kalau invalidasi terjadi saat request jalan, hasil lamanya dibuang dan diminta ulang.
  for (let i = 0; i < 3 && !produkVerifiedIdSet; i++) {
    if (!_verifiedInflight) {
      const gen = _verifiedGen;
      const job = (async () => {
        let res = null;
        const pre = takeProdukPrefetch('verified');
        if (pre) res = await pre;
        if (!res || res.error) {
          try { res = await sb.rpc('get_verified_produk_ids'); } catch (e) { res = { data: null, error: e }; }
        }
        if (gen !== _verifiedGen) return; // ada invalidasi (simpan/hapus/bulk) selagi request jalan: hasil ini basi
        if (res.error) {
          // tabel/RPC belum dimigrasi -> badge cukup gak muncul, halaman lain tetap jalan
          console.warn('get_verified_produk_ids gagal:', res.error.message || res.error);
          produkVerifiedIdSet = new Set();
          return;
        }
        produkVerifiedIdSet = new Set(res.data || []);
      })();
      _verifiedInflight = job;
      job.finally(() => { if (_verifiedInflight === job) _verifiedInflight = null; });
    }
    await _verifiedInflight;
  }
  if (!produkVerifiedIdSet) produkVerifiedIdSet = new Set(); // jaring terakhir: jangan pernah null saat baris dilukis
}
// Chip "Verified": tarik baris produknya sekali (chunk .in() 150 id, paralel), lalu filter
// tambahan + paging dikerjakan di client — sama pola jalur search. Aman dari limit baris
// PostgREST karena tiap chunk <= 150 baris.
async function ensureVerifiedRows(){
  await ensureVerifiedSet();
  if (produkVerifiedRows) return produkVerifiedRows;
  const ids = [...produkVerifiedIdSet];
  const CHUNK = 150, jobs = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    jobs.push(sb.from('produk').select(PRODUK_LIST_COLUMNS).in('id', ids.slice(i, i + CHUNK)));
  }
  const res = await Promise.all(jobs);
  const bad = res.find(r => r.error);
  if (bad) { showToast('Gagal memuat produk Verified: ' + bad.error.message, true); return null; }
  produkVerifiedRows = res.flatMap(r => r.data || [])
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return produkVerifiedRows;
}
// ---- Keluarga set: opsi filter + keluarga per baris ----
// Opsi (nama keluarga + jumlah varian) dimuat sekali dan di-cache 30 menit, sama pola loadProdukDistinctValues.
// Gagal (mis. migrasi supabase/03_keluarga_set.sql belum dijalankan) TIDAK mengganggu halaman: dimensi Keluarga saja
// yang kosong, dengan toast yang menjelaskan.
let _keluargaOptInflight = null;
// Setelah koreksi atribut berubah: opsi filter Keluarga (cache 30 menit) dan hasil list harus dihitung ulang.
function setelahAtributBerubah(){
  produkDistinct.keluarga = [];
  try { sessionStorage.removeItem(PW_CACHE_PREFIX + 'keluarga_opsi_v2'); } catch (e) { /* abaikan */ }
  invalidateProdukStackCache();
  loadProduk();
}
async function ensureKeluargaOptions(){
  if (produkDistinct.keluarga.length) return;
  await muatManual(sb); // jumlah varian per keluarga dikoreksi dengan koreksi manual (keluarga.js)
  const apply = rows => {
    produkDistinct.keluarga = rows.map(r => r.keluarga);
    produkKeluargaN = new Map(rows.map(r => [r.keluarga, r.n]));
  };
  const cached = pwCacheGet('keluarga_opsi_v2', 30 * 60 * 1000);
  if (cached && cached.fresh && Array.isArray(cached.data) && cached.data.length) { apply(cached.data); return; }
  if (!_keluargaOptInflight) {
    _keluargaOptInflight = (async () => {
      const { rows, error } = await fetchKeluargaOptions(sb);
      if (error) { showToast(pesanKeluarga(error), true); if (cached && Array.isArray(cached.data)) apply(cached.data); return; }
      apply(rows);
      pwCacheSet('keluarga_opsi_v2', rows);
    })();
  }
  try { await _keluargaOptInflight; } finally { _keluargaOptInflight = null; }
}
// Isi row.keluarga untuk baris yang belum punya (jalur search / chip Verified: barisnya datang dari RPC lain yang tidak
// membawa keluarga). Non-SET dapat '' supaya tidak ditanya ulang. false = gagal (toast sudah ditampilkan).
async function attachKeluarga(rows){
  const need = rows.filter(r => r.keluarga === undefined);
  if (!need.length) return true;
  const { map, error } = await fetchKeluargaMap(sb, need.map(r => r.id));
  if (error) { showToast(pesanKeluarga(error), true); return false; }
  need.forEach(r => { r.keluarga = map.get(r.id) || ''; });
  return true;
}
let _keluargaNeedsToastAt = 0;
function toastKeluargaNeeds(ok){
  const msg = ok === false && colKit.needsError();
  if (!msg || Date.now() - _keluargaNeedsToastAt < 15000) return; // sekali per 15 detik, jangan spam tiap ganti halaman
  _keluargaNeedsToastAt = Date.now();
  showToast(msg, true);
}
// Catatan: toastKeluargaNeeds membaca colKit.needsError() apa adanya, jadi kolom Kategori & Spesialisasi yang gagal dimuat ikut ditoast di sini.

// ---- Kategori & Spesialisasi: kolom di tabel produk; yang dimuat di sini hanya OPSI filter (jumlah per kategori / spesialisasi) ----
// Gagal (migrasi supabase/2026-11-22_klasifikasi_kolom_produk.sql belum dijalankan) TIDAK mengganggu halaman: hanya kolom & filter
// klasifikasi yang kosong, dengan pesan yang menjelaskan. -> { ok, message }
async function ensureKlas(){
  const r = await muatKlasifikasi(sb);
  if (!r.ok) return { ok: false, message: pesanKlasifikasi(r.error) };
  return { ok: true, message: '' };
}
// Jalur filter di client (search / Verified / Keluarga) butuh klasifikasi tiap baris kandidat: lengkapi yang belum membawanya.
async function lengkapiKlas(rows){
  const r = await attachKlas(sb, rows);
  if (!r.ok) showToast(pesanKlasifikasi(r.error), true);
}

function invalidateProdukStackCache(){
  produkSearchDirty = true; // search lagi aktif? loadProduk berikutnya harus ambil ulang dari DB, bukan pakai hasil lama
  produkHargaIdSet = null;
  produkAkdPlaceholderIds = null; // AKD produk bisa berubah (hubungkan / lepas AKD): muat ulang saat filter AKD dipakai lagi
  produkVerifiedIdSet = null;
  produkVerifiedRows = null;
  produkPrefetch = null; // hasil prefetch lahir sebelum edit ini
  produkTotalCache = null; // total lama bisa salah setelah tulis
  _verifiedGen++; _verifiedInflight = null;
  resetKlasifikasi(); // klasifikasi yang dibaca per baris + opsi filter (jumlah per kategori / spesialisasi) ikut berubah setelah edit
}

// ---- Tandai Verified MANUAL (jalur cadangan buat produk yang gak kebaca dari bulk TSV) ----
// Langsung tulis ke produk_verified (matched_by='manual') begitu checkbox diubah — bukan bagian
// dari tombol Simpan produk. Baris manual dilindungi dari sync snapshot (lihat verified_manual.sql).
let modalInaprocCtx = { status: null, link: null };
async function refreshVerifiedRow(){
  const row = document.getElementById('verifiedRow');
  if (!row) return;
  if (!currentProdukId) { row.style.display = 'none'; return; }
  const idAtCall = currentProdukId;
  row.style.display = '';
  const cb = document.getElementById('f_verified');
  const src = document.getElementById('verifiedSrc');
  cb.disabled = true; src.textContent = '';
  const { data, error } = await sb.from('produk_verified').select('matched_by').eq('produk_id', idAtCall).maybeSingle();
  if (idAtCall !== currentProdukId) return; // modal sudah pindah produk
  if (error) { src.textContent = '(gagal cek status)'; return; }
  cb.checked = !!data;
  src.textContent = data ? (data.matched_by === 'manual' ? '· ditandai manual' : '· dari sync TSV (' + data.matched_by + ')') : '';
  cb.disabled = false;
}
document.getElementById('f_verified').addEventListener('change', async (e) => {
  if (!currentProdukId) return;
  const cb = e.target, want = cb.checked, id = currentProdukId;
  if (!want && !guardHapus()) { cb.checked = true; return; } // melepas Verified = DELETE baris produk_verified
  cb.disabled = true;
  let error = null;
  if (want) {
    ({ error } = await sb.from('produk_verified').insert({ produk_id: id, matched_by: 'manual' }));
  } else {
    // .select() = minta baris yang BENAR-BENAR terhapus. Delete yang ditolak RLS balik tanpa error.
    const delRes = await sb.from('produk_verified').delete().eq('produk_id', id).select('produk_id');
    error = delRes.error;
    if (!error && !barisTerhapus(delRes)) {
      showToast('Badge Verified tidak terlepas', true, { detail: 'Akun ini tidak punya izin, atau badge-nya sudah hilang.' });
      cb.checked = !want; cb.disabled = false;
      await refreshVerifiedRow();
      return;
    }
  }
  if (error && error.code !== '23505') { // 23505 = sudah ada (mis. keburu ditandai sync) -> anggap sukses
    showToast('Gagal mengubah status Verified: ' + error.message, true);
    cb.checked = !want; cb.disabled = false;
    return;
  }
  showToast(want ? 'Ditandai Verified' : 'Badge Verified dilepas');
  invalidateProdukStackCache();
  renderInaprocIndikator(modalInaprocCtx.status, modalInaprocCtx.link, want);
  await refreshVerifiedRow();
  loadProduk(lastQuery, produkPage);
  refreshProdukFilterCounts(true);
});

function produkRowMatchesFilter(row, filt){
  const isi = cocokIsi(row, filt); // golongan / brand / status INAPROC: pasangan Sudah / Belum diisi
  if (isi !== null) return isi;
  switch (filt.dim) {
    case 'tipe': return filt.values ? filt.values.includes(row.tipe) : row.tipe === filt.value;
    case 'grub': return cocokGrub(row, filt);
    case 'golongan': return row.golongan === filt.value;
    case 'brand': return filt.value === BRAND_NONE ? !String(row.brand || '').trim() : String(row.brand || '').trim().toUpperCase() === filt.value;
    case 'is_active': return filt.value === 'aktif' ? !!row.is_active : !row.is_active;
    case 'status_inaproc': return row.status_inaproc === filt.value;
    case 'harga': {
      const has = produkHargaIdSet.has(row.id);
      return filt.value === 'ada' ? has : !has;
    }
    case 'link_v6': return filt.value === 'ada' ? !!row.link_v6 : !row.link_v6;
    // AKD mengikuti definisi sheet: placeholder "TIDAK ADA" = tanpa AKD (akd-placeholder.js). Himpunannya dimuat ensureAkdPlaceholder() di loadProduk.
    case 'akd': return filt.value === 'ada' ? !tanpaAkdAsli(row, produkAkdPlaceholderIds) : tanpaAkdAsli(row, produkAkdPlaceholderIds);
    case 'stok': { const sk = produkStokCache.get(row.id); return !!sk && sk.status === filt.value; }
    case 'status': return row.status_akd === filt.value;
    case 'verified': return !!produkVerifiedIdSet && produkVerifiedIdSet.has(row.id);
    case 'terakhir': return cocokTerakhir(row, filt.value);
    case 'keluarga': return (filt.values || [filt.value]).includes(row.keluarga); // row.keluarga diisi attachKeluarga() / view v_produk_keluarga
    case 'kategori': case 'spes': case 'klas_cek': return cocokKlas(filt, row); // cache klasifikasi dimuat ensureKlas() di loadProduk
    default: return true;
  }
}

// Konversi produkActiveFilters (dipilih lewat "+ Tambah Filter") jadi parameter
// bernama buat RPC get_produk_list -- filternya dihitung penuh di Postgres
// (join EXISTS ke produk_harga buat dimensi "harga", bukan lagi cross-check
// manual ke produkHargaIdSet di client).
function buildProdukDimParams(){
  const params = { p_tipe: null, p_golongan: null, p_is_active: null, p_status_inaproc: null, p_harga: null, p_link_v6: null };
  produkActiveFilters.forEach(f => {
    if (f.dim === 'tipe') params.p_tipe = f.values || (f.value ? [f.value] : null);
    else if (f.dim === 'golongan') params.p_golongan = f.value;
    else if (f.dim === 'is_active') params.p_is_active = f.value === 'aktif';
    else if (f.dim === 'status_inaproc') params.p_status_inaproc = f.value;
    else if (f.dim === 'harga') params.p_harga = f.value;
    else if (f.dim === 'link_v6') params.p_link_v6 = f.value;
    else if (f.dim === 'brand') params.p_brand = f.value; // sama kayak p_stok: sengaja tanpa default null, RPC lama (sebelum SQL brand) gak kenal p_brand
    else if (f.dim === 'stok') params.p_stok = f.value; // sengaja gak ada default null: RPC lama (sebelum SQL migrasi) gak kenal p_stok
  });
  return params;
}

// Kolom dinamis: token filter yang sedang aktif meminta kolom yang relevan.
// Hanya menambah di atas pilihan kolom user -- lihat kolom-tabel.js.
const FILTER_COLS_DIM = {
  tipe: ['tipe'],
  grub: ['grub'],
  golongan: ['golongan'],
  brand: ['brand'],
  keluarga: ['keluarga'],
  kategori: ['kategori'],
  spes: ['spes'],
  klas_cek: ['spes', 'klas_sumber'],
  is_active: ['aktif'],
  status_inaproc: ['status_inaproc', 'link'],
  harga: ['ekat', 'swasta', 'tahun'],
  link_v6: ['link'],
  akd: ['no_akd', 'nama_akd'],
  stok: ['stok'],
  status: ['akd'],
  verified: ['status_inaproc', 'link'],
  terakhir: ['updated'],
};
function produkAutoCols(){
  const keys = [];
  produkActiveFilters.forEach(f => (FILTER_COLS_DIM[f.dim] || []).forEach(k => keys.push(k)));
  return [...new Set(keys)];
}

// Semua baris yang lolos chip status + filter (+ urutan) lewat jalur langsung. Dipakai daftar (ada filter Harga / Stok) dan export.
async function muatSemuaLangsung(){
  if (produkActiveFilters.some(f => f.dim === 'akd')) await ensureAkdPlaceholder(); // bisa dibuang invalidate sejak load terakhir (mis. export setelah edit)
  const { server, klien } = bagiFilterProduk();
  const res = await ambilSemuaLangsung(sb, { columns: PRODUK_LIST_COLUMNS, chipFn: (q) => applyProdukFilterToQuery(q, produkActiveFilter), server, sort: produkSort });
  if (res.error) return { rows: [], error: res.error };
  const ctx = { hargaIds: new Set(), stokIds: new Map() };
  if (klien.some(f => f.dim === 'harga')) { await ensureProdukHargaSet(); ctx.hargaIds = produkHargaIdSet || new Set(); }
  for (const f of klien.filter(x => x.dim === 'stok')) {
    const st = await ambilIdStok(sb, f.value);
    if (st.error) return { rows: [], error: st.error };
    ctx.stokIds.set(f.value, st.ids);
  }
  simpanKlasDariBaris(res.rows);
  return { rows: saringKlienLaluUrut(res.rows, klien, produkSort, ctx), error: null };
}
function setProdukSort(s){
  produkSort = s;
  renderProdukFilterChips();
  loadProduk(lastQuery, 1);
}

async function loadProduk(q, page, opts){
  const pageOnly = !!(opts && opts.pageOnly); // true hanya dari tombol paging: filter / search tidak berubah, total boleh dipakai ulang
  // silent = penyegaran di latar saat modul dilanjutkan (resume): baris lama tetap tampil sampai data baru siap -- tanpa skeleton,
  // tanpa "Memuat...", sel tidak dikembalikan ke keadaan memuat. Kalau gagal, tampilan lama dipertahankan (bukan diganti pesan galat).
  const silent = !!(opts && opts.silent);
  const gagalMuat = (html) => { if (!silent) tableBody.innerHTML = html; else console.warn('crud-produk: penyegaran di latar gagal, tampilan lama dipertahankan'); };
  const labelHasil = (t) => { if (!silent) produkHasil.textContent = t; };
  const newQ = (q ?? lastQuery ?? '').trim();
  const searchChanged = newQ !== (lastQuery ?? '').trim();
  // Query ulang ke DB kalau: kata kunci berganti, data baru berubah (dirty), atau dipanggil tanpa argumen
  // (= "muat ulang" dari simpan/hapus/bulk/orphan). Ganti halaman & filter chip cukup dari hasil di memori.
  const refetchSearch = produkSearchRawQuery !== newQ || produkSearchDirty || q === undefined;
  const mySeq = ++produkLoadSeq;
  stale.settle('produk'); // muat ulang penuh dimulai sekarang: tanda basi terlayani (opsi dropdown tetap menunggu)
  if (!newQ) produkSearchRawQuery = null; // search dikosongkan: ketik kata yang sama lagi nanti = query ulang, bukan pakai hasil lama
  lastQuery = newQ;
  produkPage = searchChanged ? 1 : (page || produkPage || 1);
  const qq = newQ;
  copyKit.invalidate(); // harga/AKD hasil salin selalu diambil ulang (bisa baru diedit)
  colKit.invalidate();
  if (!silent) { copyKit.setPage([]); produkPageRows = []; }
  colKit.setAuto(produkAutoCols()); // kolom ikut filter yang aktif
  colKit.renderHead();

  if (!silent) {
    tableBody.innerHTML = produkSkeletonRows();
    cardWrap.innerHTML = '';
    produkHasil.textContent = 'Memuat...';
  }

  const needsHarga = produkActiveFilters.some(f => f.dim === 'harga');
  if (needsHarga) await ensureProdukHargaSet();
  if (produkActiveFilters.some(f => f.dim === 'akd') && !(await ensureAkdPlaceholder())) {
    showToast('Penanda AKD "TIDAK ADA" gagal dimuat: hitungan Tanpa AKD bisa kurang dari sebenarnya.', true);
  }
  // Verified dimulai SEKARANG tapi tidak ditunggu di sini: dulu ia berurutan di depan query daftar (1 putaran jaringan sia-sia).
  // Hanya dipakai buat badge + matcher chip Verified, jadi ditunggu tepat sebelum dibutuhkan (lihat clientSideMatch & Promise.all di bawah).
  perfMark('load-mulai');
  const verifiedP = ensureVerifiedSet();
  const manualP = muatManual(sb); // koreksi manual atribut (atribut.js): ikut paralel, ditunggu hanya oleh jalur yang membacanya (di bawah) dan pemuat kolom. Tidak pernah melempar.
  if (mySeq !== produkLoadSeq) return; // sudah ada loadProduk yang lebih baru
  if (klasAktif()) {
    // Filter klasifikasi butuh cache seluruh katalog SEBELUM jalur manapun memasang filter (search / Verified / Keluarga / client).
    const k = await ensureKlas();
    if (mySeq !== produkLoadSeq) return;
    if (!k.ok) { labelHasil('Gagal memuat'); gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">${escapeHtml(k.message)}</td></tr>`); return; }
  }
  const needsStok = produkActiveFilters.some(f => f.dim === 'stok');
  // Jalur yang menyaring di client (search / chip Verified / Keluarga / klasifikasi) membaca produkVerifiedIdSet lewat matcher,
  // jadi set-nya harus sudah ada. Jalur server (daftar biasa & RPC get_produk_list) tidak, dan menunggu di Promise.all akhir.
  if (qq || verifiedAktif() || keluargaAktif() || klasAktif()) {
    await Promise.all([verifiedP, manualP]); // jalur client membaca koreksi manual (klasOf / fetchRowsByKeluarga / fetchKeluargaMap)
    if (mySeq !== produkLoadSeq) return;
  }

  let rows = [];
  let total = 0;
  if (!qq && produkSearchCtl) { produkSearchCtl.abort(); produkSearchCtl = null; produkSearchSeq++; } // search dikosongkan: jangan sampai hasil search lama menimpa list biasa
  if (qq) {
    // pakai RPC search yang sudah ranked (token search + trigram + fast-path exact match)
    // RPC ini ambil SEMUA hasil match sekaligus (gak dukung limit/offset dan gak dukung
    // filter status tambahan), jadi paging DAN filter status dilakukan di client dari
    // produkSearchRawRows — bukan query ulang tiap ganti halaman/filter.
    if (refetchSearch) {
      // PERF: search_produk_list = pembungkus RPC search (ranking sama) yang langsung
      // balikin kolom list -> 1 round trip, bukan 2. Fallback ke jalur lama kalau belum ada.
      if (produkSearchCtl) produkSearchCtl.abort();
      produkSearchCtl = new AbortController();
      const mySearchSeq = ++produkSearchSeq;
      const { data: listData, error: listErr } = await sb.rpc('search_produk_list', { q: qq }).abortSignal(produkSearchCtl.signal);
      if (mySearchSeq !== produkSearchSeq) return; // sudah ada search lebih baru -- buang hasil/abort ini
      const fastSearchOk = !listErr && Array.isArray(listData);
      if (fastSearchOk) produkSearchRawRows = listData;
      if (!fastSearchOk) {
      if (listErr) console.warn('search_produk_list gagal, fallback ke 2 langkah:', listErr.message);
      const { data: rpcData, error: rpcErr } = await sb.rpc('search_produk_dengan_harga', { q: qq, p_tipe: null, only_akd: false, only_kfa: false });
      if (rpcErr) { gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal mencari: ${escapeHtml(rpcErr.message)}</td></tr>`); return; }
      const kodeList = (rpcData || []).map(r => r.kode_produk);
      if (kodeList.length === 0) { produkSearchRawRows = []; }
      else {
        const { data: fullRows, error: fullErr } = await sb.from('produk')
          .select(PRODUK_LIST_COLUMNS)
          .in('kode_produk', kodeList);
        if (fullErr) { gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal memuat: ${escapeHtml(fullErr.message)}</td></tr>`); return; }
        const byKode = Object.fromEntries((fullRows || []).map(r => [r.kode_produk, r]));
        produkSearchRawRows = kodeList.map(k => byKode[k]).filter(Boolean);
      }
      } // end if (!fastSearchOk)
      produkSearchDirty = false; // hasil search sudah segar lagi
      produkSearchRawQuery = qq;
    }
    if (needsStok && !(await ensureStokForIds(produkSearchRawRows.map(r => r.id)))) {
      showToast('Gagal memuat status stok — pastikan SQL migrasi stok sudah dijalankan.', true);
    }
    if (keluargaAktif()) await attachKeluarga(produkSearchRawRows); // search_produk_list tidak membawa keluarga
    if (produkActiveFilters.some(f => f.dim === 'grub') && !(await lengkapiGrub(sb, produkSearchRawRows))) showToast('Gagal memuat grub set.', true);
    if (klasAktif()) await lengkapiKlas(produkSearchRawRows);          // ... dan tidak membawa kategori / spesialisasi
    const matcher = PRODUK_FILTERS[produkActiveFilter];
    let filtered = matcher ? produkSearchRawRows.filter(matcher) : produkSearchRawRows;
    produkActiveFilters.forEach(f => { filtered = filtered.filter(r => produkRowMatchesFilter(r, f)); });
    if (produkSort) { if (urutButuhKlas(produkSort)) await lengkapiKlas(filtered); filtered = urutkan(filtered, produkSort); } // urutan pilihan user menggantikan urutan relevansi search
    produkSearchAllRows = filtered;
    produkCurrentFilteredFull = filtered;
    total = filtered.length;
    rows = filtered.slice((produkPage - 1) * PRODUK_PAGE_SIZE, produkPage * PRODUK_PAGE_SIZE);
  } else if (verifiedAktif()) {
    // Token "Verified" tanpa search: semua baris berbadge diambil dari cache, filter tambahan
    // ("+ Tambah Filter") dipasang di client pakai produkRowMatchesFilter yang sama dgn jalur
    // search — get_produk_list sengaja TIDAK dipakai (gak kenal status "verified").
    const all = await ensureVerifiedRows();
    if (all === null) { gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal memuat produk Verified.</td></tr>`); return; }
    let filtered = all;
    if (needsStok && !(await ensureStokForIds(all.map(r => r.id)))) {
      showToast('Gagal memuat status stok — pastikan SQL migrasi stok sudah dijalankan.', true);
    }
    if (keluargaAktif()) await attachKeluarga(all);
    if (klasAktif()) await lengkapiKlas(all);
    produkActiveFilters.forEach(f => { filtered = filtered.filter(r => produkRowMatchesFilter(r, f)); });
    if (produkSort) { if (urutButuhKlas(produkSort)) await lengkapiKlas(filtered); filtered = urutkan(filtered, produkSort); }
    else if (keluargaAktif()) filtered = [...filtered].sort(urutKeluarga); // dikelompokkan per keluarga, bukan per waktu ubah
    produkCurrentFilteredFull = filtered;
    total = filtered.length;
    rows = filtered.slice((produkPage - 1) * PRODUK_PAGE_SIZE, produkPage * PRODUK_PAGE_SIZE);
  } else if (keluargaAktif()) {
    // Filter Keluarga set tanpa search. RPC get_produk_list tidak mengenal keluarga, jadi set di keluarga yang dipilih
    // dimuat dari view v_produk_keluarga (belasan baris per keluarga, paling banyak beberapa ratus untuk banyak keluarga
    // sekaligus), lalu chip status + filter lain dipasang di client dengan matcher yang sama dengan jalur search / Verified.
    // Hasil sudah urut per keluarga lalu nomor varian, jadi MAYOR S., MAYOR S. 2, MAYOR S. 3 berkumpul.
    const kf = produkActiveFilters.find(f => f.dim === 'keluarga');
    const { rows: kRows, error: kErr } = await fetchRowsByKeluarga(sb, kf.values || [kf.value], PRODUK_LIST_COLUMNS_BASE + ', keluarga');
    if (kErr) { gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">${escapeHtml(pesanKeluarga(kErr))}</td></tr>`); return; }
    if (needsStok && !(await ensureStokForIds(kRows.map(r => r.id)))) {
      showToast('Gagal memuat status stok — pastikan SQL migrasi stok sudah dijalankan.', true);
    }
    if (produkActiveFilters.some(f => f.dim === 'grub') && !(await lengkapiGrub(sb, kRows))) showToast('Gagal memuat grub set.', true);
    if (klasAktif()) await lengkapiKlas(kRows);
    const matcher = PRODUK_FILTERS[produkActiveFilter];
    let filtered = matcher ? kRows.filter(matcher) : kRows;
    produkActiveFilters.forEach(f => { filtered = filtered.filter(r => produkRowMatchesFilter(r, f)); });
    if (produkSort) { if (urutButuhKlas(produkSort)) await lengkapiKlas(filtered); filtered = urutkan(filtered, produkSort); } // tanpa urutan pilihan: tetap berkelompok per keluarga
    produkCurrentFilteredFull = filtered;
    total = filtered.length;
    rows = filtered.slice((produkPage - 1) * PRODUK_PAGE_SIZE, produkPage * PRODUK_PAGE_SIZE);
  } else if (klasAktif()) {
    // Filter Kategori / Spesialisasi / Klasifikasi tanpa search, tanpa chip Verified, tanpa filter Keluarga.
    // RPC get_produk_list tidak mengenal dimensi ini (kalau dilempar ke sana, filternya diam-diam hilang), jadi: baris produk
    // diambil langsung dari tabel produk (kolom kategori / spes ada di baris itu; server mempersempit, 1.000 baris per request),
    // lalu chip status + SEMUA filter lain dipasang di client dengan matcher yang sama dengan jalur search / Verified / Keluarga.
    // Urut sama dengan list biasa (terakhir diubah dulu).
    const { rows: kRows, error: kErr } = await fetchRowsByKlas(sb, produkActiveFilters, PRODUK_LIST_COLUMNS);
    if (mySeq !== produkLoadSeq) return;
    if (kErr) { labelHasil('Gagal memuat'); gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal memuat: ${escapeHtml(kErr.message || String(kErr))}</td></tr>`); return; }
    if (needsStok && !(await ensureStokForIds(kRows.map(r => r.id)))) {
      showToast('Gagal memuat status stok — pastikan SQL migrasi stok sudah dijalankan.', true);
    }
    const matcher = PRODUK_FILTERS[produkActiveFilter];
    let filtered = matcher ? kRows.filter(matcher) : kRows;
    produkActiveFilters.forEach(f => { filtered = filtered.filter(r => produkRowMatchesFilter(r, f)); });
    filtered = produkSort ? urutkan(filtered, produkSort) : [...filtered].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    produkCurrentFilteredFull = filtered;
    total = filtered.length;
    rows = filtered.slice((produkPage - 1) * PRODUK_PAGE_SIZE, produkPage * PRODUK_PAGE_SIZE);
  } else if (perluJalurLangsung()) {
    // Urutan kolom (menu header) dan / atau filter Sudah / Belum diisi: get_produk_list tidak punya parameter urutan dan tidak
    // mengenal nilai filter itu, jadi baca langsung dari tabel produk (pola sama dengan jalur klasifikasi).
    // Semua filter bisa di server -> satu halaman per request; ada Harga / Stok -> baca yang dipersempit server lalu saring di client.
    const { server, klien } = bagiFilterProduk();
    if (!klien.length) {
      const res = await ambilHalamanLangsung(sb, {
        columns: PRODUK_LIST_COLUMNS, chipFn: (q) => applyProdukFilterToQuery(q, produkActiveFilter),
        server, sort: produkSort, page: produkPage, pageSize: PRODUK_PAGE_SIZE,
      });
      if (mySeq !== produkLoadSeq) return;
      if (res.error) { labelHasil('Gagal memuat'); gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal memuat: ${escapeHtml(res.error.message || String(res.error))}</td></tr>`); return; }
      rows = res.rows;
      total = res.total;
      produkCurrentFilteredFull = null; // export menarik ulang lewat muatSemuaLangsung (lihat getRowsToExport)
    } else {
      const all = await muatSemuaLangsung();
      if (mySeq !== produkLoadSeq) return;
      if (all.error) { labelHasil('Gagal memuat'); gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal memuat: ${escapeHtml(all.error.message || String(all.error))}</td></tr>`); return; }
      produkCurrentFilteredFull = all.rows;
      total = all.rows.length;
      rows = all.rows.slice((produkPage - 1) * PRODUK_PAGE_SIZE, produkPage * PRODUK_PAGE_SIZE);
    }
  } else if (produkActiveFilters.length > 0) {
    // Ada filter tambahan aktif ("+ Tambah Filter") tapi gak lagi search.
    // Dulu: full-fetch .limit(20000) sekali lalu filter+slice manual di JS --
    // sama persis pola yang pernah bikin produk_harga undercount pas datanya
    // tembus batas limit. Sekarang chip status + semua dimensi filter dihitung
    // & dipaging penuh di Postgres lewat satu RPC.
    const { data, error } = await sb.rpc('get_produk_list', {
      p_status_filter: produkActiveFilter,
      ...buildProdukDimParams(),
      p_page: produkPage,
      p_page_size: PRODUK_PAGE_SIZE,
    });
    if (error) {
      const stokBelumMigrasi = needsStok && (error.code === 'PGRST202' || /p_stok/.test(error.message || ''));
      gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">${stokBelumMigrasi
        ? 'Filter Stok belum aktif di database. Jalankan <code>sql/01_stok_filter_produk.sql</code> di Supabase SQL Editor, lalu muat ulang.'
        : 'Gagal memuat: ' + escapeHtml(error.message)}</td></tr>`);
      return;
    }
    rows = data?.rows || [];
    total = data?.total || 0;
    produkCurrentFilteredFull = null; // gak lagi nyimpen array penuh di client -> export narik ulang lewat RPC (lihat exportTampilanIni)
  } else {
    produkCurrentFilteredFull = null;
    const from = (produkPage - 1) * PRODUK_PAGE_SIZE;
    const to = from + PRODUK_PAGE_SIZE - 1;
    // Keadaan awal (halaman 1, chip Semua) bisa memakai hasil prefetch yang berangkat di awal mount(); selain itu / kalau gagal: query biasa.
    let res = (produkPage === 1 && produkActiveFilter === 'all') ? await (takeProdukPrefetch('list') || Promise.resolve(null)) : null;
    const reuseTotal = pageOnly && !!produkTotalCache && produkTotalCache.key === produkActiveFilter && (Date.now() - produkTotalCache.t) < PRODUK_TOTAL_TTL_MS;
    if (!res || res.error) {
      let query = sb.from('produk')
        .select(PRODUK_LIST_COLUMNS, reuseTotal ? undefined : { count: 'exact' }); // pindah halaman: lewati hitung total
      query = applyProdukFilterToQuery(query, produkActiveFilter);
      res = await query
        .order('updated_at', { ascending: false })
        .range(from, to);
    }
    const { data, error, count } = res;
    if (error) { gagalMuat(`<tr class="state-row"><td colspan="${colKit.span()}">Gagal memuat: ${escapeHtml(error.message)}</td></tr>`); return; }
    rows = data || [];
    if (count == null && reuseTotal) total = produkTotalCache.total;
    else { total = count || 0; produkTotalCache = { key: produkActiveFilter, total, t: Date.now() }; }
  }

 // FIX: loadProduk() ini async dengan beberapa await ke Supabase di atas --
  // kalau user pindah halaman (menu lain) SEBELUM salah satu await itu
  // resolve, container udah dikosongin router.js dan mountedContainer di-null-
  // kan di unmount() sebelum kode di bawah ini sempet lanjut. Tanpa guard ini,
  // produkHasil.textContent/tableBody.innerHTML masih "aman" (nunjuk elemen
  // lama yang cuma detached, gak throw), TAPI
  // document.getElementById('produkPagination') query FRESH dan balik null ->
  // renderPgBar(null, ...) throw. Bail out di sini daripada nunggu ketauan di
  // renderPgBar.
  if (!mountedContainer) return;
  if (mySeq !== produkLoadSeq) return; // panggilan lebih baru sudah jalan: jangan timpa tampilannya
  simpanKlasDariBaris(rows); // baris dari .from('produk') sudah membawa kategori / spesialisasi: kolom tabel tidak perlu request lagi
  produkLastTotal = Number(total) || 0;
  if (exportPanelRepaint) exportPanelRepaint();
  dataFreshAt = Date.now(); // daftar yang tampil sekarang segar; resume() membandingkan umurnya dengan BATAS_SEGAR_MS
  produkHasil.textContent = 'Hasil: ' + Number(total).toLocaleString('id-ID') + ' produk' + (qq ? ` untuk "${qq}"` : '');
  // Subjudul = total katalog. Kalau hitungan katalog (RPC) belum / gagal datang dan ini daftar polos, pakai total daftar ini.
  if (!produkCatalogTotal && !qq && !produkActiveFilters.length && Number(total) > 0) { produkCatalogTotal = Number(total); paintProdukTotalSub(); }
  const tabTotal = produkCatalogTotal; // total katalog (tanpa search / token), untuk keterangan "dari N" di paging
  renderPgBar(produkPgEl, {
    page: produkPage, pageSize: PRODUK_PAGE_SIZE, total, ofTotal: tabTotal,
    onPageChange: (p) => loadProduk(qq, p, { pageOnly: true })
  });

  // Hapus item terakhir di halaman 2+ -> halaman ini kosong padahal masih ada data di halaman sebelumnya: mundur otomatis.
  if (rows.length === 0 && total > 0 && produkPage > 1) {
    loadProduk(qq, Math.max(1, Math.ceil(total / PRODUK_PAGE_SIZE)), silent ? { silent: true } : undefined);
    return;
  }
  if (rows.length === 0) {
    tableBody.innerHTML = `<tr class="state-row"><td colspan="${colKit.span()}">Tidak ada produk ditemukan.</td></tr>`;
    cardWrap.innerHTML = `<div class="stub-box" style="grid-column:1/-1;">Tidak ada produk ditemukan.</div>`;
    return;
  }

  // FIX (urgent — "harga mismatch crud vs konversi"): this used to be a raw
  // `sb.from('produk_harga').select('produk_id').in('produk_id', idsOnPage)`.
  // produk_harga stores one row per (tahun x jenis) -- every price write
  // inserts 3 rows (EKATALOG/SWASTA/UPLOAD, see upsertHargaDariEkat) -- so
  // for a page of 20-50 products with any meaningful price history, that
  // query could return hundreds of rows with no .limit()/pagination.
  // PostgREST caps unbounded selects like that around 1000 rows by default,
  // so on unlucky pages the response got silently truncated and the last
  // few products' rows dropped out, making them wrongly show "belum ada
  // harga" even though konversian (which gets harga_ekat/harga_swasta
  // pre-resolved one-per-product from search_produk_dengan_harga, never a
  // raw multi-row pull) showed the price fine. This is the EXACT bug class
  // already diagnosed & fixed once in this file for the filter-dimension
  // case (see ensureProdukHargaSet()'s comment above, get_produk_harga_ids
  // RPC) -- just never applied here. Reusing that same cached, RPC-backed
  // Set instead of a fresh row-limited query fixes it the same way.
  perfMark('daftar-diterima');
  // Baris langsung dilukis begitu daftar tiba. Harga, stok, No. AKD, Verified, dan kolom tambahan menyusul LEWAT PATCH SEL
  // (per data-id): sebelum datanya ada sel berisi skeleton, bukan "—" / "Tanpa harga" yang berarti "kosong". Kalau satu bagian gagal,
  // hanya selnya yang menampilkan "gagal, coba lagi"; tabel tetap tampil.
  if (!mountedContainer) return;
  if (mySeq !== produkLoadSeq) return;
  const ids = rows.map(r => r.id);
  produkPageRows = rows;
  produkRowById = new Map(rows.map(r => [String(r.id), r]));
  if (!silent) {
    produkHargaExistIds = new Set();
    setProdukPhase('harga', 'loading');
    setProdukPhase('stok', ids.every(id => stokFresh(id)) ? 'ok' : 'loading');
    setProdukPhase('extra', ids.every(id => copyKit.extraOf(id)) ? 'ok' : 'loading');
    setProdukPhase('needs', colKit.hasNeeds() ? 'loading' : 'ok');
  } // silent: fase & set harga lama dipertahankan (tanpa kedip skeleton di sel); runProdukExtras di bawah menambal sel yang berubah
  copyKit.setPage(rows);
  paintProdukRows();
  paintProdukCards();
  requestAnimationFrame(() => perfMark('baris-terlihat'));
  await runProdukExtras(ids, mySeq, ['harga', 'stok', 'extra', 'needs', 'verified']);
  if (mySeq !== produkLoadSeq || !mountedContainer) return;
  perfMark('tambahan-selesai');
  perfReport();
}

// ---- Data tambahan baris Produk: tiap jenis jalan sendiri, selesai sendiri, mengisi selnya sendiri. ----
// Fase per jenis: 'ok' | 'loading' | 'error'. produkPhase dipakai kartu + penanda; colKit.setPhase dipakai sel tabel.
const produkPhase = { extra: 'ok', stok: 'ok', harga: 'ok', needs: 'ok' };
let produkRowById = new Map(); // String(id) -> baris halaman yang tampil (untuk patch sel)
function setProdukPhase(kind, state){ produkPhase[kind] = state; colKit.setPhase(kind, state); }
const stokFresh = (id) => { const c = produkStokCache.get(id); return !!c && (Date.now() - c.t) <= STOK_TTL_MS; };

function runProdukExtras(ids, seq, kinds){
  const alive = () => seq === produkLoadSeq && !!mountedContainer;
  // Satu jenis data: jalankan, catat hasil, isi sel yang bergantung padanya. Gagal / melempar = fase 'error', bukan tabel kosong.
  const settle = (kind, job) => Promise.resolve(job).then(
    (ok) => ok !== false,
    (e) => { console.warn('crud-produk: gagal memuat data ' + kind, e); return false; }
  ).then((ok) => {
    if (!alive()) return ok;
    if (kind !== 'verified') setProdukPhase(kind, ok ? 'ok' : 'error');
    patchProdukCells([kind]);
    return ok;
  });
  const jobs = {
    harga: () => fetchHargaExistForIds(ids).then((set) => { if (!set) return false; if (alive()) produkHargaExistIds = set; return true; }),
    stok: () => ensureStokForIds(ids),
    extra: () => copyKit.loadExtra(ids),
    needs: () => muatManual(sb).then(() => colKit.loadNeeds(ids)).then((ok) => { if (alive()) toastKeluargaNeeds(ok); return ok; }),
    verified: () => ensureVerifiedSet(),
  };
  return Promise.all(kinds.map((k) => settle(k, jobs[k]())));
}

// Klik "gagal, coba lagi": ulangi hanya jenis data yang gagal, untuk halaman yang sedang tampil.
function retryProdukPhases(){
  const kinds = ['harga', 'stok', 'extra', 'needs'].filter((k) => produkPhase[k] === 'error');
  if (!kinds.length || !produkPageRows.length) return;
  kinds.forEach((k) => setProdukPhase(k, 'loading'));
  patchProdukCells(kinds);
  runProdukExtras(produkPageRows.map(r => r.id), produkLoadSeq, kinds);
}
tableBody.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-retry]');
  if (!b) return;
  e.stopPropagation(); e.preventDefault(); // jangan ikut membuka modal edit baris
  retryProdukPhases();
}, true);
cardWrap.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-retry]');
  if (!b) return;
  e.stopPropagation(); e.preventDefault();
  retryProdukPhases();
}, true);

// Isi ulang hanya sel / bagian kartu yang bergantung pada `kinds`. Elemen baris & kartu tetap (fokus, hover, centang aman).
function patchProdukCells(kinds){
  colKit.patch(kinds, (id) => produkRowById.get(String(id)), (p) => ({ flags: produkFlagsHtml(p) }));
  if (kinds.some((k) => k !== 'needs')) {
    cardWrap.querySelectorAll('.prod-card').forEach((card) => {
      const p = produkRowById.get(String(card.dataset.id));
      if (p) card.innerHTML = cardInnerHtml(p);
    });
  }
}

function produkSkeletonRows(n = 8){
  const w = [70, 92, 46, 58, 52, 40, 64];
  const span = colKit.span();
  const row = '<tr class="sk-row" aria-hidden="true">' + Array.from({ length: span }, (_, i) => `<td><span class="sk" style="width:${w[i % w.length]}%"></span></td>`).join('') + '</tr>';
  return row.repeat(n);
}

function cardInnerHtml(p){
  const seal = produkPhase.extra === 'loading' ? '<span class="sk sk-pill" aria-hidden="true"></span>' : sealHtml(p.status_akd, p.id);
  return `
    ${copyKit.moreBtnCard(p)}
    <div class="pc-kode">${escapeHtml(p.kode_produk)}</div>
    <div class="pc-nama">${escapeHtml(p.nama_produk || '—')}${verifiedBadgeFor(p.id)}</div>
    <div class="pc-meta"><span class="tipe-cell">${escapeHtml(p.tipe || '—')}${p.brand ? ' · ' + escapeHtml(p.brand) : ''}</span>${seal}</div>
    <div class="pc-foot">${stokPillHtml(p.id)}${produkFlagsHtml(p)}</div>
  `;
}
function paintProdukCards(){
  cardWrap.innerHTML = '';
  produkPageRows.forEach(p => {
    const card = document.createElement('div');
    card.className = 'prod-card';
    card.dataset.id = p.id;
    card.tabIndex = 0; // bisa dijangkau keyboard, sama seperti baris tabel: j/k, Enter/Spasi buka, x pilih
    card.innerHTML = cardInnerHtml(p);
    card.addEventListener('click', () => { if (p.tipe === 'SET') { goToSetDetail(p.id); } else { goToProdukEdit(p.id); } });
    card.addEventListener('keydown', (e) => {
      if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); card.click(); }
    });
    cardWrap.appendChild(card);
  });
}

// ---- Baris tabel Produk. Dipisah dari loadProduk() supaya ganti kolom (tombol "Kolom") cukup
// menggambar ulang baris yang sudah dimuat, tanpa query ulang. ----
let produkPageRows = [];             // baris halaman yang sedang tampil
let produkHargaExistIds = new Set(); // produk_id di halaman ini yang sudah punya harga

// "Perlu dicek": teks berwarna, bukan ikon tanpa label. Satu kata kerja per masalah.
function produkFlagsHtml(p){
  const noLink = p.status_inaproc === 'Disetujui' && !p.link_v6;
  const flags = [];
  if (noLink) flags.push('<span class="flag flag-bad" title="Sudah disetujui INAPROC tapi belum ada Link V6">Belum ada link V6</span>');
  // Tiga keadaan untuk harga: memuat = skeleton, gagal = "belum dicek" (bukan klaim "tanpa harga"), baru setelah data ada boleh "Tanpa harga".
  if (produkPhase.harga === 'loading') flags.push('<span class="sk sk-flag" aria-hidden="true"></span>');
  else if (produkPhase.harga === 'error') flags.push('<button type="button" class="sk-fail" data-retry title="Cek harga gagal. Klik untuk mencoba lagi">Harga belum dicek</button>');
  else if (!produkHargaExistIds.has(p.id)) flags.push('<span class="flag flag-warn" title="Belum ada harga EKATALOG">Tanpa harga</span>');
  if (!p.is_active) flags.push('<span class="flag flag-mute" title="Produk nonaktif">Nonaktif</span>');
  return flags.join('');
}

function paintProdukRows(){
  tableBody.innerHTML = '';
  produkPageRows.forEach(p => {
    const tr = document.createElement('tr');
    tr.className = 'clickable';
    tr.dataset.id = p.id;
    tr.tabIndex = 0; // bisa dijangkau keyboard: Tab lalu Enter/Spasi buka produk
    tr.innerHTML = colKit.rowHtml(p, { flags: produkFlagsHtml(p) });
    tr.addEventListener('click', () => { if (p.tipe === 'SET') { goToSetDetail(p.id); } else { goToProdukEdit(p.id); } });
    tr.addEventListener('keydown', (e) => {
      if (e.target !== tr) return; // Enter / Spasi pada tombol atau tautan di dalam baris (mis. "coba lagi") jangan membuka modal
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tr.click(); }
    });
    tableBody.appendChild(tr);
  });
  copyKit.afterRender();
}

// Dipanggil colKit setelah user mengubah pilihan kolom.
async function applyProdukColumns(){
  colKit.renderHead();
  if (!produkPageRows.length) return; // lagi memuat / kosong / error: tidak ada baris untuk digambar ulang
  const ids = produkPageRows.map(r => r.id);
  const seq = produkLoadSeq;
  // Baris digambar SEKARANG; kolom yang datanya belum ada berisi skeleton lalu diisi lewat patch (dulu: tabel menunggu dulu baru digambar).
  setProdukPhase('needs', colKit.hasNeeds() ? 'loading' : 'ok');
  if (!ids.every(id => copyKit.extraOf(id))) setProdukPhase('extra', 'loading');
  paintProdukRows();
  await runProdukExtras(ids, seq, ['needs', 'extra']);
}

// ---- Pintasan filter (Semua · Tanpa AKD · Menunggu Link · Verified) ----
// Pintasan BUKAN filter tersendiri: klik = mengganti seluruh token dengan isi pintasan (preset bersih), token itu lalu
// bisa diubah / dilepas / ditumpuk lewat "+ Filter". Definisi "Tanpa AKD" = definisi sheet: produk tanpa nomor AKD, tanpa
// menyaring harga / firm / tipe (lihat catatan verifikasi di ringkasan a2-02).
const PRODUK_PINTASAN = {
  semua: [],
  tanpa_akd: [{ dim: 'akd', value: 'kosong', label: 'AKD: Belum ada AKD' }],
  menunggu_link: [
    { dim: 'status_inaproc', value: 'Disetujui', label: 'Status INAPROC: Disetujui' },
    { dim: 'link_v6', value: 'kosong', label: 'Link V6: Belum diisi' },
  ],
  verified: [{ dim: 'verified', value: 'ya', label: 'Verified: Ya' }],
};
const kunciToken = (fs) => fs.map(f => f.dim + '=' + (f.values ? f.values.join('|') : f.value)).sort().join(',');
function pintasanAktif(){
  const sekarang = kunciToken(produkActiveFilters);
  return Object.keys(PRODUK_PINTASAN).find(k => kunciToken(PRODUK_PINTASAN[k]) === sekarang) || null;
}
function paintProdukPintasan(){
  const aktif = pintasanAktif();
  document.querySelectorAll('#produkFilterBar [data-pintasan]').forEach(b => {
    const on = b.dataset.pintasan === aktif;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
document.querySelectorAll('#produkFilterBar [data-pintasan]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.pintasan === pintasanAktif()) return;
    produkActiveFilters = PRODUK_PINTASAN[btn.dataset.pintasan].map(f => ({ ...f }));
    renderProdukFilterChips();
    loadProduk(lastQuery, 1);
  });
});

// ---- Filter builder ("+ Tambah Filter") — sama pola kayak yang dulu ada di AKD,
// cuma dimensinya properti Produk (golongan, tipe, aktif/nonaktif, status INAPROC,
// ketersediaan harga), dan ditumpuk di atas chip status + search yang lagi aktif.
const produkAddFilterBtn = document.getElementById('produkAddFilterBtn');
const produkAddFilterPop = document.getElementById('produkAddFilterPop');
produkAddFilterBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = !produkAddFilterPop.classList.contains('open');
  renderProdukFilterPopStep1();
  produkAddFilterPop.classList.toggle('open');
  if (willOpen) positionAddFilterPop();
});
// SPA migration: listener document/window-level ini di-nama-in (bukan anonymous)
// dan ditangkep ke var module-scope biar unmount() bisa removeEventListener --
// kalau kebiarin anonymous, bakal nyangkut nempel ke document/window walau
// halaman ini udah gak ke-mount lagi (beda dari listener yang nempel di elemen
// dalam container, yang otomatis ke-GC pas container.innerHTML dikosongin).
filterPopOutsideClickHandler = (e) => {
  if (produkAddFilterPop.classList.contains('open') && !produkAddFilterPop.contains(e.target) && e.target !== produkAddFilterBtn) {
    produkAddFilterPop.classList.remove('open');
  }
};
globalBindings.pasang(document, 'click', filterPopOutsideClickHandler);
resizeHandler = () => { if (produkAddFilterPop.classList.contains('open')) positionAddFilterPop(); };
globalBindings.pasang(window, 'resize', resizeHandler);
function positionAddFilterPop(){
  // Popover default nempel rata kiri ke tombol; kalau bakal kepotong tepi kanan
  // layar (misal di layar sempit / tombol deket ujung), balik jadi rata kanan
  // biar seluruh isinya tetap kebaca, gak "mepet".
  produkAddFilterPop.classList.remove('align-right');
  const rect = produkAddFilterPop.getBoundingClientRect();
  if (rect.right > window.innerWidth - 12) {
    produkAddFilterPop.classList.add('align-right');
  }
  // Tinggi panel = sisa layar di bawah posisinya (min 240px): daftar yang scroll, tombol Terapkan selalu kelihatan.
  produkAddFilterPop.style.setProperty('--afp-maxh', Math.max(240, Math.floor(window.innerHeight - rect.top - 16)) + 'px');
}
function renderProdukFilterPopStep1(){
  produkAddFilterPop.innerHTML = `<div class="afp-step">
    <div class="afp-header">
      <div class="afp-header-text">
        <div class="afp-title">Tambah Filter</div>
        <div class="afp-subtitle">Pilih dimensi yang mau difilter</div>
      </div>
      <button class="afp-close" id="produkAfpClose" title="Tutup"><i class="ti ti-x"></i></button>
    </div>
    <div class="afp-list">
      ${PRODUK_FILTER_DIMS.map(d => `<button class="afp-dim-btn" data-dim="${d.key}">
          <span class="afp-dim-icon"><i class="ti ${d.icon || 'ti-filter'}"></i></span>
          <span class="afp-dim-label">${escapeHtml(d.label)}</span>
          <i class="ti ti-chevron-right"></i>
        </button>`).join('')}
    </div>
  </div>`;
  document.getElementById('produkAfpClose').addEventListener('click', (e) => { e.stopPropagation(); produkAddFilterPop.classList.remove('open'); });
  produkAddFilterPop.querySelectorAll('.afp-dim-btn').forEach(b => {
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      await bukaDimensiFilter(b.dataset.dim);
    });
  });
}
async function bukaDimensiFilter(dimKey){
  if (dimKey === 'keluarga') await ensureKeluargaOptions(); // ratusan opsi, dimuat sekali saat dimensi pertama kali dibuka
  if ((PRODUK_FILTER_DIMS.find(d => d.key === dimKey) || {}).klas) { const k = await ensureKlas(); if (!k.ok) showToast(k.message, true); } // opsi Kategori / Spesialisasi dari cache klasifikasi
  renderProdukFilterPopStep2(dimKey);
}
// "Pilih nilai…" di menu header kolom: buka popover "+ Tambah Filter" langsung di dimensi kolom itu (state filter yang sama).
async function bukaPilihNilaiFilter(dimKey){
  produkAddFilterPop.classList.add('open');
  await bukaDimensiFilter(dimKey);
  positionAddFilterPop();
}
function renderProdukFilterPopStep2(dimKey){
  const dim = PRODUK_FILTER_DIMS.find(d => d.key === dimKey);
  let options = dim.options;
  if (dim.klas) {
    // Kategori / Spesialisasi: label opsi memuat jumlah produk aktif (Obgyn (120)); `chip` = nama polos untuk label filter aktif
    options = (opsiKlasifikasi()[dim.key] || []).map(o => ({ value: o.value, label: o.label, n: o.n, chip: o.label }));
    if (!options.length) options = [{ value: '', label: '(belum ada data terisi)' }];
  }
  if (dim.dynamic) {
    options = (produkDistinct[dim.dynamic] || []).map(v => ({ value: v, label: v }));
    if (dim.key in DIM_TEKS_ISI) options = [...opsiIsi(), ...options]; // golongan / brand / status INAPROC: "Sudah diisi" & "Belum diisi" di atas nilai-nilainya (Belum diisi = BRAND_NONE lama)
    // Keluarga: label opsi memuat jumlah varian (MAYOR S (7)); `chip` = nama polos untuk label filter aktif
    if (dim.key === 'keluarga') options = options.map(o => ({ value: o.value, label: o.value, n: produkKeluargaN.get(o.value) || 0, chip: o.value }));
    if (!options.length) options = [{ value: '', label: '(belum ada data terisi)' }];
  }

  if (dim.multi) {
    // Pilih banyak nilai sekaligus dalam satu dimensi (misal Tipe: SET + INSTRUMENT)
    // -> hasil filter di-OR-kan di antara nilai yang dicentang, lalu di-AND-kan
    // seperti biasa dengan dimensi/chip status lain. Prefill centang dari filter
    // yang lagi aktif kalau user buka ulang dimensi yang sama buat diubah.
    const existing = produkActiveFilters.find(f => f.dim === dimKey);
    const selected = new Set(existing?.values || []);
    produkAddFilterPop.innerHTML = `<div class="afp-step">
      <div class="afp-back" id="produkAfpBack"><i class="ti ti-arrow-left"></i> Kembali</div>
      <div class="afp-header" style="border-bottom:none;margin-bottom:6px;padding-bottom:0;">
        <div class="afp-header-text">
          <div class="afp-title">${escapeHtml(dim.label)}</div>
          <div class="afp-subtitle">Bisa pilih lebih dari satu</div>
        </div>
      </div>
      ${dim.searchable ? `<input type="search" class="afp-search" id="produkAfpSearch" placeholder="Cari ${escapeHtml(dim.label.toLowerCase())}…" aria-label="Cari ${escapeHtml(dim.label.toLowerCase())}" autocomplete="off"/>` : ''}
      <div class="afp-list">
        ${options.map(o => `<label class="afp-check-row${o.value === '' ? ' disabled' : ''}">
            <input type="checkbox" data-value="${escapeHtml(o.value)}" ${selected.has(o.value) ? 'checked' : ''} ${o.value === '' ? 'disabled' : ''}/>
            <span class="afp-name">${escapeHtml(o.label)}</span>${o.n != null ? `<span class="afp-n">${Number(o.n).toLocaleString('id-ID')}</span>` : ''}
          </label>`).join('')}
        <div class="afp-empty" id="produkAfpEmpty" hidden>Tidak ada yang cocok</div>
      </div>
      <button class="afp-apply-btn" id="produkAfpApply">Terapkan</button>
    </div>`;
    document.getElementById('produkAfpBack').addEventListener('click', (e) => { e.stopPropagation(); renderProdukFilterPopStep1(); });
    const afpSearch = document.getElementById('produkAfpSearch');
    if (afpSearch) {
      // Kotak cari: sembunyikan opsi yang tidak cocok. Opsi yang sudah dicentang tapi tersembunyi tetap ikut diterapkan.
      afpSearch.addEventListener('click', (e) => e.stopPropagation());
      afpSearch.addEventListener('input', () => {
        const q = afpSearch.value.trim().toLowerCase();
        let tampil = 0;
        produkAddFilterPop.querySelectorAll('.afp-check-row').forEach(r => { r.hidden = !!q && !r.querySelector('.afp-name').textContent.toLowerCase().includes(q); if (!r.hidden) tampil++; });
        const kosong = document.getElementById('produkAfpEmpty'); if (kosong) kosong.hidden = tampil > 0;
      });
      afpSearch.focus();
    }
    const applyBtn = document.getElementById('produkAfpApply');
    const paintApply = () => {
      const n = produkAddFilterPop.querySelectorAll('input[type="checkbox"]:checked').length;
      applyBtn.textContent = n ? `Terapkan ${n} pilihan` : (existing ? 'Hapus filter ini' : 'Pilih minimal satu');
      applyBtn.disabled = !n && !existing;
    };
    produkAddFilterPop.querySelectorAll('input[type="checkbox"]').forEach(c => c.addEventListener('change', paintApply));
    paintApply();
    applyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const values = Array.from(produkAddFilterPop.querySelectorAll('input[type="checkbox"]:checked')).map(c => c.dataset.value);
      if (values.length === 0) {
        removeProdukFilter(dimKey);
      } else {
        const labels = values.map(v => { const o = options.find(x => x.value === v) || {}; return o.chip || o.label || v; });
        // lebih dari 3 pilihan -> ringkas supaya chip filter tidak melebar ("MAYOR S, MINOR S, HECTING S +4 lainnya")
        const ringkas = labels.length > 3 ? `${labels.slice(0, 3).join(', ')} +${labels.length - 3} lainnya` : labels.join(', ');
        addProdukFilterMulti(dimKey, values, dim.label + ': ' + ringkas);
      }
      produkAddFilterPop.classList.remove('open');
    });
    return;
  }

  produkAddFilterPop.innerHTML = `<div class="afp-step">
    <div class="afp-back" id="produkAfpBack"><i class="ti ti-arrow-left"></i> Kembali</div>
    <div class="afp-header" style="border-bottom:none;margin-bottom:6px;padding-bottom:0;">
      <div class="afp-header-text"><div class="afp-title">${escapeHtml(dim.label)}</div></div>
    </div>
    <div class="afp-list">
      ${options.map(o => `<button class="afp-dim-btn" data-value="${escapeHtml(o.value)}" ${o.value === '' ? 'disabled' : ''}><span class="afp-dim-label">${escapeHtml(o.label)}</span>${o.n != null ? `<span class="afp-n">${Number(o.n).toLocaleString('id-ID')}</span>` : ''}</button>`).join('')}
    </div>
  </div>`;
  document.getElementById('produkAfpBack').addEventListener('click', (e) => { e.stopPropagation(); renderProdukFilterPopStep1(); });
  produkAddFilterPop.querySelectorAll('.afp-dim-btn[data-value]:not([disabled])').forEach(b => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const o = options.find(x => x.value === b.dataset.value) || {};
      addProdukFilter(dimKey, b.dataset.value, dim.label + ': ' + (o.chip || o.label || b.textContent.trim()));
      produkAddFilterPop.classList.remove('open');
    });
  });
}
function addProdukFilter(dim, value, label){
  produkActiveFilters = produkActiveFilters.filter(f => f.dim !== dim); // satu dimensi = satu nilai aktif, ganti kalau dipilih ulang
  produkActiveFilters.push({ dim, value, label });
  renderProdukFilterChips();
  loadProduk(lastQuery, 1);
}
function addProdukFilterMulti(dim, values, label){
  produkActiveFilters = produkActiveFilters.filter(f => f.dim !== dim);
  produkActiveFilters.push({ dim, values, label });
  renderProdukFilterChips();
  loadProduk(lastQuery, 1);
}
function removeProdukFilter(dim){
  produkActiveFilters = produkActiveFilters.filter(f => f.dim !== dim);
  renderProdukFilterChips();
  loadProduk(lastQuery, 1);
}
function renderProdukFilterChips(){
  const el = document.getElementById('produkFilterChips');
  // Urutan ikut tampil sebagai chip (bisa dilepas dari sini), supaya tetap kelihatan walau kolomnya disembunyikan.
  const sortChip = produkSort ? `<span class="adv-filter-chip adv-sort-chip" title="Urutan tabel">Urut: ${escapeHtml(deskripsiUrut(produkSort, labelKolomProduk(produkSort.key)))}<button title="Hapus urutan"><i class="ti ti-x"></i></button></span>` : '';
  el.innerHTML = produkActiveFilters.map(f => `<span class="adv-filter-chip" data-dim="${f.dim}" title="${escapeHtml(f.values ? f.values.join(', ') : f.label)}">${escapeHtml(f.label)}<button title="Hapus filter ini"><i class="ti ti-x"></i></button></span>`).join('') + sortChip;
  el.querySelectorAll('.adv-filter-chip[data-dim] button').forEach(btn => {
    btn.addEventListener('click', () => removeProdukFilter(btn.parentElement.dataset.dim));
  });
  const sc = el.querySelector('.adv-sort-chip button');
  if (sc) sc.addEventListener('click', () => setProdukSort(null));
  paintProdukPintasan();
}

// ---- Ambil baris yang mau di-export, respect filter+search yang lagi aktif.
// Dipakai exportTampilanIni --
// biar behavior "ikut filter chip + search yang lagi aktif" konsisten,
// gak keduplikasi/berisiko divergen di 2 tempat.
async function getRowsToExport(){
  let rowsToExport;
  if (lastQuery.trim() || verifiedAktif() || keluargaAktif() || klasAktif()) {
    // Search aktif, token Verified, filter Keluarga set, ATAU filter Kategori / Spesialisasi / Klasifikasi -> hasil match
    // sudah lengkap di client (RPC search gak paging; Verified & Keluarga dimuat penuh dari view; klasifikasi dari cache + baris per id),
    // filter tambahan sudah diterapkan di client -> produkCurrentFilteredFull.
    rowsToExport = produkCurrentFilteredFull || [];
  } else if (perluJalurLangsung()) {
    // Urutan kolom / filter Sudah-Belum diisi: export mengikuti urutan & filter yang sama dengan daftar di layar.
    if (produkCurrentFilteredFull) rowsToExport = produkCurrentFilteredFull;
    else {
      const all = await muatSemuaLangsung();
      if (all.error) { showToast('Gagal export: ' + (all.error.message || all.error), true); return null; }
      rowsToExport = all.rows;
    }
  } else {
    // Gak ada search -> tarik SEMUA baris yang cocok chip status + filter tambahan
    // langsung dari get_produk_list dengan p_page_size null (dihitung & difilter
    // penuh di Postgres). Dulu ini .limit(20000) mentah dari .from('produk'),
    // sekarang gak ada lagi angka ajaib yang bisa diam-diam motong data.
    const { data, error } = await sb.rpc('get_produk_list', {
      p_status_filter: produkActiveFilter,
      ...buildProdukDimParams(),
      p_page: 1,
      p_page_size: null,
    });
    if (error) { showToast('Gagal export: ' + error.message, true); return null; }
    rowsToExport = data?.rows || [];
  }
  return rowsToExport;
}

// ---- Deskripsi filter+search yang lagi aktif, dalam bentuk kalimat/tag pendek.
// Dipakai buat ngasih bukti visual di file export (judul + nama file) bahwa
// export-nya BENERAN ngikut filter yang lagi kepilih di layar (chip status +
// SEMUA token filter -- AKD/Status/Verified/Tipe/Golongan/dll -- + search box),
// bukan cuma "katanya" ngikut. label chip status diambil langsung dari teks
// tombolnya di DOM (bukan map hardcoded terpisah) biar otomatis sinkron kalau
// nanti ada yang nambah/ubah teks chip di markup.js.
function describeActiveFilters(){
  const parts = [];
  produkActiveFilters.forEach(f => { if (f.label) parts.push(f.label); });
  if (produkSort) parts.push('urut: ' + deskripsiUrut(produkSort, labelKolomProduk(produkSort.key)));
  if (lastQuery.trim()) parts.push(`cari "${lastQuery.trim()}"`);
  return parts;
}
// Versi slug buat nama file (dipakai exportTampilanIni) -- sengaja dari raw dim/filter key, bukan dari label
// describeActiveFilters() di atas (label bisa berisi spasi/simbol yang jelek
// buat nama file).
function buildFilterFilenameTag(){
  return (produkActiveFilter !== 'all' ? '_' + produkActiveFilter : '') +
    (produkActiveFilters.length ? '_' + produkActiveFilters.map(f => f.dim).join('-') : '') +
    (produkSort ? '_urut-' + produkSort.key : '') +
    (lastQuery.trim() ? '_search' : '');
}

// ---- Ambil harga EKATALOG & SWASTA (tahun terbaru per produk) buat sekumpulan
// produk_id sekaligus. Dipecah per-chunk (bukan satu .in() raksasa) biar gak
// kena limit panjang query PostgREST kalau id-nya ratusan/ribuan.
async function fetchHargaLatestMap(produkIds){
  try { return await fetchHargaLatestMapShared(sb, produkIds); }
  catch (e) { showToast(e.message, true); return null; }
}

// ---- Ambil No. AKD per produk (bisa >1 AKD per produk -> digabung koma).
// Dipecah per-chunk sama kayak fetchHargaLatestMap biar query .in() gak kepanjangan.
async function fetchAkdNoMap(produkIds, opts = {}){
  const map = new Map(); // produk_id -> [no_akd, ...]
  const CHUNK = 300;
  for (let i = 0; i < produkIds.length; i += CHUNK) {
    const chunk = produkIds.slice(i, i + CHUNK);
    const { data, error } = await sb.from('produk_akd')
      .select('produk_id, akd:akd_id(no_akd)')
      .in('produk_id', chunk);
    if (error) { if (!opts.silent) showToast('Gagal ambil data AKD: ' + error.message, true); return null; }
    (data || []).forEach(l => {
      const no = l.akd && l.akd.no_akd;
      if (!no) return;
      if (!map.has(l.produk_id)) map.set(l.produk_id, []);
      const arr = map.get(l.produk_id);
      if (!arr.includes(no)) arr.push(no);
    });
  }
  // Placeholder "TIDAK ADA" disembunyikan kalau produk sudah punya AKD asli (tabel, badge, salin, export).
  map.forEach((arr, id) => map.set(id, sembunyikanAkdPlaceholder(arr)));
  return map;
}

// Dipanggil setelah AKD ASLI berhasil dihubungkan: lepas relasi placeholder "TIDAK ADA" yang masih menempel.
async function lepasAkdPlaceholder(produkId){
  const { data, error } = await sb.from('produk_akd').select('akd_id, akd:akd_id(no_akd)').eq('produk_id', produkId);
  if (error) return;
  const ids = (data || []).filter(r => r.akd && isAkdPlaceholder(r.akd.no_akd)).map(r => r.akd_id);
  if (!ids.length) return;
  await sb.from('produk_akd').delete().eq('produk_id', produkId).in('akd_id', ids);
}

// ---- Export tampilan ini ----
// SATU export, bukan tiga fitur terpisah: kolom = kolom yang tampil di tabel (tombol "Kolom", termasuk kolom
// yang ditambah otomatis oleh filter), urutan sama; baris = SEMUA hasil filter + pencarian yang aktif (bukan
// cuma halaman yang tampil). Dua kebutuhan lama jadi susunan kolom, bukan tombol lain:
//   - "Pricelist untuk sales"  = preset kolom "Pricelist sales" + opsi "Hanya produk siap jual"
//   - "Excel semua kolom"      = preset kolom "Audit lengkap"
// Definisi kolom Excel ada di kolom-tabel.js (xl), penulis file di shared/exports/tabel-xlsx.js.
// "Hanya produk siap jual": Link V6 bersih DAN harga E-Katalog ada, urut Nama. Ini jaring pengaman
// (baris yang harganya kosong tidak pernah ikut ke sales), jumlah yang dibuang dilaporkan di toast.
const LS_EXPORT_SIAP = 'pnm_crud_export_siapjual';
const produkFlagsText = (p) => {
  const x = copyKit.extraOf(p.id);
  const f = [];
  if (p.status_inaproc === 'Disetujui' && !p.link_v6) f.push('Belum ada link V6');
  if (!x || x.tahun == null) f.push('Tanpa harga');
  if (!p.is_active) f.push('Nonaktif');
  return f.join(', ');
};
// Muat data tambahan yang dibutuhkan kolom yang tampil. Dipakai Export DAN Salin: dua jalur, satu definisi "kolom perlu data apa"
// (colKit.exportUses / copyUses), supaya yang tersalin tidak bisa melenceng dari yang tampil. uses = Set('extra'|'stok'|'akdNama'|'keluarga'|'klas').
async function muatDataKolom(ids, uses){
  const [okExtra, okStok, okNeeds] = await Promise.all([
    uses.has('extra') ? copyKit.loadExtra(ids) : true,
    uses.has('stok') ? ensureStokForIds(ids) : true,
    (uses.has('akdNama') || uses.has('keluarga') || uses.has('klas') || uses.has('grub')) ? muatManual(sb).then(() => colKit.loadNeeds(ids)) : true,
  ]);
  return { okExtra, okStok, okNeeds };
}

// Siapkan baris yang akan disalin: muat data semua kolom yang tampil. Mengembalikan null kalau siap, atau pesan gagal.
// Salinan yang sebagian kolomnya kosong diam-diam menempel seolah-olah lengkap, jadi gagal sebagian = tidak ada yang disalin.
async function siapkanSalinan(rows){
  const ids = rows.map(r => r.id);
  await ensureVerifiedSet(); // kolom "Verified INAPROC" membaca produkVerifiedIdSet
  const { okExtra, okStok, okNeeds } = await muatDataKolom(ids, colKit.copyUses());
  if (!okNeeds && colKit.needsError()) return colKit.needsError() + ' Tidak ada yang disalin.';
  if (!okExtra || !okStok || !okNeeds) return 'Gagal mengambil data kolom (harga / No. AKD / stok / klasifikasi) — tidak ada yang disalin';
  return null;
}

async function exportTampilanIni(){
  try { await ensureXlsx(); } catch (e) { showToast('Gagal memuat library Excel: ' + e.message, true); return; }
  await ensureVerifiedSet(); // kolom "Verified" baca produkVerifiedIdSet
  if (produkActiveFilters.some(f => f.dim === 'harga')) await ensureProdukHargaSet();
  const siapJual = !!document.getElementById('produkExportSiapJual')?.checked;

  let rows = await getRowsToExport();
  if (rows === null) return; // error sudah di-toast di getRowsToExport
  if (!rows.length) { showToast('Tidak ada data untuk diexport', true); return; }

  // Muat hanya data yang dibutuhkan kolom yang tampil (pricelist tidak perlu narik stok / Nama AKD).
  const ids = rows.map(r => r.id);
  const uses = colKit.exportUses();
  if (siapJual) uses.add('extra');
  showToast(`Menyiapkan ${rows.length.toLocaleString('id-ID')} baris…`);
  const { okExtra, okStok, okNeeds } = await muatDataKolom(ids, uses);
  if (!okExtra || !okNeeds) {
    // kolom Keluarga set / Kategori & Spesialisasi kosong diam-diam di file yang akan di-paste ke sheet atau jadi dasar izin edar berbahaya -> batalkan, jelaskan alasannya
    showToast(!okNeeds && colKit.needsError() ? colKit.needsError() + ' Export dibatalkan.' : 'Gagal mengambil harga / AKD — export dibatalkan', true);
    return;
  }
  if (!okStok) showToast('Status stok gagal dimuat', 'warning', { detail: 'Kolom stok dikosongkan. Cek apakah SQL migrasi stok sudah dijalankan.' });

  let skippedNoLink = 0, skippedNoHarga = 0;
  if (siapJual) {
    const withLink = rows.filter(r => parseLinkV6(r.link_v6).state === 'bersih');
    const priced = withLink.filter(r => { const x = copyKit.extraOf(r.id); return x && x.ekatalog != null; });
    skippedNoLink = rows.length - withLink.length;
    skippedNoHarga = withLink.length - priced.length;
    priced.sort((a, b) => (a.nama_produk || '').localeCompare(b.nama_produk || '', 'id'));
    rows = priced;
    if (!rows.length) { showToast('Tidak ada produk yang siap diekspor', true, { detail: 'Hasil filter ini belum punya produk dengan Link V6 bersih dan harga e-Katalog.' }); return; }
  }

  const columns = colKit.exportColumns();
  const data = rows.map(r => colKit.exportRow(r, { flagsText: produkFlagsText(r) }));

  // Total nilai stok: fisik (Instrument + Unit) DIPISAH dari SET -- qty SET = jumlah set yang bisa dirakit dari
  // komponen yang sama, jadi menjumlahkan keduanya = hitung stok dua kali.
  const totals = [];
  const ni = columns.findIndex(c => c.id === 'nilai');
  if (ni >= 0) {
    let fisik = 0, set = 0, ada = false;
    rows.forEach((r, i) => { const v = data[i][ni]; if (typeof v === 'number') { ada = true; if (r.tipe === 'SET') set += v; else fisik += v; } });
    if (ada) {
      totals.push({ label: 'TOTAL NILAI STOK FISIK (Instrument + Unit, semua baris export)', id: 'nilai', value: fisik, bold: true });
      totals.push({ label: 'Nilai SET siap rakit — dari komponen yang sama, JANGAN dijumlahkan dengan total di atas', id: 'nilai', value: set, bold: false });
    }
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const parts = describeActiveFilters();
  if (siapJual) parts.push('siap jual (Link V6 bersih + harga E-Katalog)');
  const subtitle = (parts.length ? parts.join(' · ') : 'Semua produk') + ` — per ${dateStr} — ${rows.length.toLocaleString('id-ID')} produk`;
  writeTableXlsx(XLSX, {
    sheetName: siapJual ? 'Pricelist' : 'Produk',
    title: siapJual ? 'PRICELIST PRODUK' : 'EXPORT PRODUK',
    subtitle, columns, rows: data, totals,
    fileName: `${siapJual ? 'pricelist' : 'produk_export'}_${dateStr}${buildFilterFilenameTag() || '_semua'}.xlsx`,
  });

  let msg = `Excel terdownload — ${rows.length.toLocaleString('id-ID')} baris × ${columns.length} kolom`;
  const note = [];
  if (skippedNoLink) note.push(`${skippedNoLink} dilewati (belum ada Link V6 / link belum bersih)`);
  if (skippedNoHarga) note.push(`${skippedNoHarga} dilewati (belum ada harga E-Katalog)`);
  if (note.length) msg += ' · ' + note.join(', ');
  showToast(msg);
}
document.getElementById('produkExportBtn').addEventListener('click', exportTampilanIni);

// ---- Total katalog (subjudul + keterangan "dari N" di paging), independen dari search / token ----
// Dulu: angka di tiap chip status. Chip dihapus; yang dipakai tinggal `all` dari RPC get_produk_filter_counts.
let _fcInflight = null;
let _fcBackoffUntil = 0;
let _fcTimer = null;
function paintProdukFilterCounts(data){
  const n = Number(data && data.all);
  if (Number.isFinite(n) && n > 0) { produkCatalogTotal = n; paintProdukTotalSub(); }
}
// force=true dipakai setelah simpan/hapus produk (angka memang berubah). Tanpa force:
// pakai cache <= 2 menit. Panggilan beruntun digabung (debounce 1,5 dtk) dan kalau RPC
// timeout, tidak dicoba lagi selama 60 dtk -- supaya DB yang sedang lambat tidak
// dihajar ulang dengan query yang sama.
function refreshProdukFilterCounts(force){
  if (force !== true) {
    const c = pwCacheGet('filter_counts', 2 * 60 * 1000);
    if (c) { paintProdukFilterCounts(c.data); if (c.fresh) return Promise.resolve(); }
  }
  return new Promise(resolve => {
    clearTimeout(_fcTimer);
    _fcTimer = setTimeout(() => { doRefreshProdukFilterCounts().then(resolve, resolve); }, force === true ? 1500 : 0);
  });
}
async function doRefreshProdukFilterCounts(){
  if (_fcInflight) return _fcInflight;
  if (Date.now() < _fcBackoffUntil) return;
  _fcInflight = (async () => {
    const { data, error } = await sb.rpc('get_produk_filter_counts');
    if (error || !data) {
      console.warn('get_produk_filter_counts gagal:', error && error.message);
      const missing = error && (error.code === '42883' || error.code === 'PGRST202');
      if (missing) return refreshProdukFilterCountsLegacy(); // RPC belum dimigrasi
      _fcBackoffUntil = Date.now() + 60 * 1000;               // timeout/500: JANGAN fallback ke query lain
      return;
    }
    paintProdukFilterCounts(data);
    pwCacheSet('filter_counts', data);
  })();
  try { await _fcInflight; } finally { _fcInflight = null; }
}
async function refreshProdukFilterCountsLegacy(){
  const r = await sb.from('produk').select('id', { count: 'exact', head: true });
  if (!r.error) paintProdukFilterCounts({ all: r.count ?? 0 });
}

// debounce search dari topbar? -> topbar sekarang cuma trigger command palette,
// browsing halaman utama pakai default list (tanpa query) + refresh tiap buka.
// PERF: load awal Produk DIPINDAH ke switchView() (sekali per mount, hanya
// kalau tab Produk yang dibuka) -- dulu dipanggil 2x (di sini & di akhir mount()).

// ================================================================
// COMMAND PALETTE (⌘K) — search pakai RPC yang sama
// ================================================================
const cmdkOverlay = document.getElementById('cmdkOverlay');
const cmdkInput = document.getElementById('cmdkInput');
const cmdkList = document.getElementById('cmdkList');
let cmdkResults = [];
let cmdkActiveIdx = -1;
let cmdkTimer = null;

function openCmdk(){
  cmdkOverlay.classList.add('open');
  cmdkInput.value = '';
  cmdkList.innerHTML = '<div class="cmdk-empty">Ketik untuk mencari produk...</div>';
  cmdkResults = []; cmdkActiveIdx = -1;
  setTimeout(() => cmdkInput.focus(), 30);
}
function closeCmdk(){ cmdkOverlay.classList.remove('open'); }

// ---- Pintasan Ctrl K ----
// Di view Produk, Ctrl K langsung fokus ke searchbar Produk (hint pintasannya tampil di dalam searchbar itu).
// Di view lain (Set, AKD, KFA, ...) searchbar Produk disembunyikan, jadi Ctrl K tetap membuka palette pencarian.
// Palette juga tetap dipakai kalau ada modal/dialog yang sedang terbuka, supaya fokus tidak lari ke belakang overlay.
const SPOTLIGHT_KBD = /Mac|iPhone|iPad/i.test(navigator.platform || '') ? '⌘K' : 'Ctrl K';
const topSearchKbd = document.getElementById('topSearchKbd');
if (topSearchKbd) topSearchKbd.textContent = SPOTLIGHT_KBD;
function syncTopSearchKbd(){ if (topSearchKbd) topSearchKbd.hidden = !!topSearchInput.value; }
function focusProdukSearch(){
  const view = document.getElementById('appWrap')?.dataset.view;
  if (view && view !== 'produk') return false;
  if (cmdkOverlay.classList.contains('open')) return false;
  if (document.querySelector('.modal-overlay.open, .confirm-overlay.open') || isProdukPageOpen()) return false;
  topSearchInput.focus();
  topSearchInput.select();
  return true;
}

// ---- Panel Export (Excel hasil filter + Pricelist sales) ----
// Panel menjawab tiga pertanyaan sebelum download, berurutan: BARIS (berapa produk, dari filter apa),
// KOLOM (apa saja, urutan, preset), lalu tombol download yang menyebut ringkasannya. Semua dihitung ulang tiap
// panel dibuka dan tiap total / kolom / opsi berubah, jadi yang tertulis di tombol = yang benar-benar diexport.
const exportToggle = document.getElementById('produkExportToggle');
const exportPop = document.getElementById('produkExportPop');
const exportSiapEl = document.getElementById('produkExportSiapJual');
try { exportSiapEl.checked = localStorage.getItem(LS_EXPORT_SIAP) === '1'; } catch { /* storage diblok */ }
exportSiapEl.addEventListener('change', () => {
  try { localStorage.setItem(LS_EXPORT_SIAP, exportSiapEl.checked ? '1' : '0'); } catch { /* abaikan */ }
  if (exportPanelRepaint) exportPanelRepaint();
});
const fmtId = (n) => Number(n || 0).toLocaleString('id-ID');
function paintExportInfo(){
  const rowsEl = document.getElementById('produkExportRows');
  const colsEl = document.getElementById('produkExportCols');
  const presetsEl = document.getElementById('produkExportPresets');
  const goBtn = document.getElementById('produkExportBtn');
  if (!rowsEl || !colsEl || !presetsEl || !goBtn) return;

  const total = produkLastTotal;
  const siap = exportSiapEl.checked;
  const filters = describeActiveFilters();
  const cols = colKit.exportColumns();
  const auto = new Set(colKit.autoKeys());

  // BARIS
  rowsEl.innerHTML =
    `<div><b>${fmtId(total)}</b> produk</div>` +
    `<small>Semua halaman, bukan hanya yang tampil sekarang. ${filters.length ? 'Mengikuti filter &amp; pencarian yang aktif:' : 'Tidak ada filter aktif.'}</small>` +
    (filters.length ? `<div class="xp-tags">${filters.map((f) => `<span class="xp-tag">${escapeHtml(f)}</span>`).join('')}</div>` : '');
  const siapNote = document.getElementById('produkExportSiapNote');
  if (siapNote) siapNote.textContent = siap
    ? 'Aktif: jumlah akhir bisa lebih sedikit dari angka di atas. Jumlah yang dibuang dilaporkan setelah download.'
    : 'Buang produk tanpa harga E-Katalog atau dengan Link V6 yang kotor, urut Nama. Untuk pricelist sales.';

  // KOLOM
  const countEl = document.getElementById('produkExportColCount');
  if (countEl) countEl.textContent = `${cols.length} kolom`;
  const presets = colKit.presets();
  presetsEl.innerHTML = presets.map((p) =>
    `<button type="button" class="xp-preset${p.active ? ' is-active' : ''}" data-preset="${p.id}" aria-pressed="${p.active}">${escapeHtml(p.label)}</button>`
  ).join('') + (presets.some((p) => p.active) ? '' : '<span class="xp-custom">Susunan kustom</span>');
  colsEl.innerHTML = cols.map((c, i) => {
    const isAuto = auto.has(c.key);
    return `<span class="xp-col${i === 0 ? ' is-first' : ''}${isAuto ? ' is-auto' : ''}"${isAuto ? ' title="Ditambahkan otomatis oleh filter yang aktif"' : ''}>${isAuto ? '<i class="ti ti-filter"></i>' : ''}${escapeHtml(c.label)}</span>`;
  }).join('');
  const noteEl = document.getElementById('produkExportColNote');
  if (noteEl) noteEl.textContent = (auto.size ? 'Kolom bergaris putus ditambahkan otomatis oleh filter aktif. ' : '') +
    'Sama dengan kolom di tabel: mengubahnya di sini juga mengubah tabel.';

  // TOMBOL: ringkasan hasil akhir
  const label = document.getElementById('produkExportGoLabel');
  if (label) label.textContent = total > 0
    ? `Download Excel · ${siap ? 'maks. ' : ''}${fmtId(total)} baris × ${cols.length} kolom`
    : 'Tidak ada baris untuk diexport';
  goBtn.disabled = total <= 0;
}
function setExportMenu(open){
  if (open) paintExportInfo();
  exportPop.hidden = !open;
  exportToggle.setAttribute('aria-expanded', String(open));
}
exportPanelRepaint = () => { if (!exportPop.hidden) paintExportInfo(); };
exportToggle.addEventListener('click', () => setExportMenu(exportPop.hidden));
exportPop.addEventListener('click', (e) => {
  const pr = e.target.closest('[data-preset]');
  if (pr) { colKit.applyPreset(pr.dataset.preset); return; } // tabel + opsi "siap jual" ikut berubah; panel digambar ulang lewat onChange
  if (e.target.closest('#produkExportEditCols')) {
    // Popover Kolom butuh tombolnya terlihat sebagai jangkar; di tampilan kartu tombol itu disembunyikan -> jangkar ke tombol Export.
    const colsBtn = document.getElementById('produkColsBtn');
    const anchor = colsBtn && colsBtn.offsetParent !== null ? colsBtn : exportToggle;
    setExportMenu(false);
    colKit.openPicker(anchor);
    return;
  }
  if (e.target.closest('#produkExportBtn')) setExportMenu(false); // checkbox/teks lain: panel tetap terbuka
});
exportMenuDocHandler = (e) => {
  if (e.type === 'keydown') { if (e.key === 'Escape' && !exportPop.hidden) { setExportMenu(false); exportToggle.focus(); } return; }
  // Klik pada elemen yang baru saja diganti oleh repaint panel (mis. chip preset) sudah lepas dari DOM: itu klik DI DALAM panel.
  if (!e.target.isConnected) return;
  if (!exportPop.hidden && !e.target.closest('#produkExportMenu')) setExportMenu(false);
};
globalBindings.pasang(document, 'click', exportMenuDocHandler);
globalBindings.pasang(document, 'keydown', exportMenuDocHandler);
cmdkOverlay.addEventListener('click', e => { if (e.target === cmdkOverlay) closeCmdk(); });
document.getElementById('cmdkCloseBtn').addEventListener('click', closeCmdk);

cmdkKeydownHandler = e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!focusProdukSearch()) openCmdk(); }
  if (e.key === 'Escape' && cmdkOverlay.classList.contains('open')) closeCmdk();
};
globalBindings.pasang(document, 'keydown', cmdkKeydownHandler);

// ---- Pintasan keyboard ----
// Definisi (kombinasi, deskripsi, ruang lingkup) ada di shared/shortcuts.js: SATU registry buat semua halaman.
// Di sini cuma handler-nya. Handler yang return false = "bukan urusan saya": event dilepas lewat, jadi "/" di
// tab yang gak punya kolom cari tetap jatuh ke pencarian sidebar milik nav.js.
// Ctrl+K (di atas), Enter / x / Ctrl+C di baris (copy.js) masih dipasang di tempatnya; di registry ditandai `external`.
const SEARCH_INPUT_BY_VIEW = {
  produk: 'topSearchInput', set: 'setSearchInput', akd: 'akdSearchBoxInput', kfa: 'kfaSearchBoxInput',
  sync: 'syncSearchInput', orphan: 'orphanSearchInput',
};
const SAVE_BTN_BY_OVERLAY = { modalOverlay: 'saveBtn', akdModalOverlay: 'akdSaveBtn', kfaModalOverlay: 'kfaSaveBtn' };
// Esc = KLIK tombol X dialog paling atas (bukan menutup paksa), jadi guard "perubahan belum disimpan" dan penolakan
// saat sedang menyimpan tetap jalan persis seperti klik biasa. Dialog yang sudah mengurus Esc-nya sendiri (konfirmasi
// generik, hapus orphan, Ctrl+K) dan widget yang sedang terbuka di dalam dialog (dropdown, kolom qty) tidak diganggu.
const CLOSE_BTN_BY_OVERLAY = { modalOverlay: 'modalCloseBtn', akdModalOverlay: 'akdModalCloseBtn', kfaModalOverlay: 'kfaModalCloseBtn', logModalOverlay: 'logModalCloseBtn', klasBulkOverlay: 'klasBulkCloseBtn' };
const activeCrudView = () => document.getElementById('appWrap')?.dataset.view || '';
const isShown = (el) => !!el && el.offsetParent !== null;

// j / k: pindah fokus antar baris (tampilan tabel) atau kartu (tampilan kartu). Enter membuka produknya (handler baris/kartu).
// extend=true (Shift+↑/↓): selain pindah fokus, pilih rentang dari baris awal sampai baris tujuan (lihat copyKit.extendRange).
function moveProdukRow(step, extend = false){
  if (activeCrudView() !== 'produk') return false;
  const a = document.activeElement;
  if (a && a.closest && a.closest('[role="menu"],[role="dialog"]')) return false; // fokus di menu Salin / panel Kolom / panel Export
  const root = [tableBody, cardWrap].find(isShown);
  if (!root) return false;
  const rows = [...root.querySelectorAll('[data-id]:not(.row-leaving)')];
  if (!rows.length) return false;
  const cur = rows.indexOf(a && a.closest ? a.closest('[data-id]') : null);
  const n = cur < 0 ? 0 : Math.min(Math.max(cur + step, 0), rows.length - 1);
  const prev = cur >= 0 ? rows[cur] : null;
  rows[n].focus();
  rows[n].scrollIntoView({ block: 'nearest' });
  if (extend) copyKit.extendRange((prev || rows[n]).dataset.id, rows[n].dataset.id);
  else copyKit.endExtend();
  return true;
}

// Panah ↓/↑ (dan Shift+panah) jalan juga dari kolom cari Produk, seperti Cari Produk di Konversian; di kolom input lain
// panah tetap milik kolomnya. Shift+panah di kolom cari dilepas: itu memperluas blok teks, bukan memilih baris.
function arrowProdukRow(e, step, extend){
  if (isTyping(e.target)) {
    if (e.target.id !== SEARCH_INPUT_BY_VIEW.produk || extend) return false;
  }
  return moveProdukRow(step, extend);
}

const shortcutHandlers = {
  'produk.search': () => {
    const id = SEARCH_INPUT_BY_VIEW[activeCrudView()];
    const input = id && document.getElementById(id);
    if (!isShown(input)) return false; // tab ini gak punya kolom cari (atau lagi tersembunyi)
    input.focus();
    input.select();
    return true;
  },
  'produk.arrowNext': (e) => arrowProdukRow(e, 1, false),
  'produk.arrowPrev': (e) => arrowProdukRow(e, -1, false),
  'produk.extendNext': (e) => arrowProdukRow(e, 1, true),
  'produk.extendPrev': (e) => arrowProdukRow(e, -1, true),
  'produk.nextRow': () => moveProdukRow(1),
  'produk.prevRow': () => moveProdukRow(-1),
  'produk.add': () => {
    const btn = document.getElementById('addBtn');
    if (activeCrudView() !== 'produk' || !isShown(btn) || btn.disabled) return false;
    btn.click(); // sama persis dengan klik tombolnya (termasuk penolakan saat modal sedang menyimpan)
    return true;
  },
  'produk.addFilter': () => {
    if (activeCrudView() !== 'produk' || !isShown(produkAddFilterBtn)) return false;
    produkAddFilterBtn.click(); // toggle, seperti kliknya
    if (produkAddFilterPop.classList.contains('open')) produkAddFilterPop.querySelector('.afp-dim-btn')?.focus();
    return true;
  },
  'produk.filterClose': () => {
    if (!produkAddFilterPop.classList.contains('open')) return false;
    produkAddFilterPop.classList.remove('open');
    produkAddFilterBtn.focus();
    return true;
  },
  'produk.help': () => { toggleCheatSheet('crud-produk'); return true; },
  'produk.closeDialog': (e) => {
    if (document.querySelector('#genericConfirmOverlay.open, #orphDelOverlay.open, .cmdk-overlay.open')) return false;
    if (e.target.closest && e.target.closest('.cr-qty, .is-open, [aria-expanded="true"]')) return false;
    const stay = document.querySelector('#unsavedConfirmOverlay.open');
    if (stay) { document.getElementById('unsavedStayBtn').click(); return true; } // Esc di konfirmasi = Tetap Edit (aman, tidak membuang apa pun)
    const open = document.querySelectorAll('.modal-overlay.open');
    const top = open[open.length - 1];
    // Halaman detail produk bukan .modal-overlay: kalau tidak ada dialog lain di atasnya, Esc = Kembali (lewat guard yang sama dengan X).
    const id = top ? CLOSE_BTN_BY_OVERLAY[top.id] : (isProdukPageOpen() ? 'produkPageBackBtn' : null);
    const btn = id && document.getElementById(id);
    if (!btn) return false; // mis. daftar pintasan (?) yang ada di paling atas: biarkan dia menutup dirinya sendiri
    btn.click();
    return true;
  },
  // Simpan = KLIK tombol Simpan dialog yang paling atas, jadi validasi, penolakan simpan dobel, dan alur
  // "perubahan belum disimpan" jalan persis sama seperti klik biasa. Tombol disabled (lagi memuat/menyimpan) = ditelan.
  'produk.save': () => {
    if (document.querySelector('.confirm-overlay.open, .cmdk-overlay.open')) return false; // konfirmasi/palette di atas dialog
    const open = document.querySelectorAll('.modal-overlay.open');
    const top = open[open.length - 1];
    const id = top ? SAVE_BTN_BY_OVERLAY[top.id] : ((isProdukPageOpen() || embedAktif()) ? 'saveBtn' : null);
    const btn = id && document.getElementById(id);
    if (!btn) return false; // dialog tanpa tombol Simpan (mis. Log Aktivitas)
    if (!btn.disabled) btn.click();
    return true;
  },
};
_shortcutHandlers = shortcutHandlers;
shortcutsDispose = installShortcuts('crud-produk', shortcutHandlers); // resume() memasang lagi dengan handler yang sama
// Tooltip + aria-keyshortcuts tombol diambil dari registry, bukan diketik manual di markup.
applyShortcutHints({
  '#addBtn': 'produk.add',
  '#produkAddFilterBtn': 'produk.addFilter',
  '#saveBtn': 'produk.save',
  '#akdSaveBtn': 'produk.save',
  '#kfaSaveBtn': 'produk.save',
  '#topSearchInput': { ids: ['produk.search', 'produk.cmdk'], base: 'Cari produk' },
  '#modalCloseBtn': 'produk.closeDialog',
  '#akdModalCloseBtn': 'produk.closeDialog',
  '#kfaModalCloseBtn': 'produk.closeDialog',
  '#logModalCloseBtn': 'produk.closeDialog',
}, container);

let cmdkSeq = 0;
let cmdkCtl = null; // AbortController: request lama dibatalkan di jaringan, bukan cuma hasilnya dibuang
cmdkInput.addEventListener('input', () => {
  clearTimeout(cmdkTimer);
  const q = cmdkInput.value.trim();
  cmdkSeq++; // bikin respons RPC yang lebih lama (lebih lambat) gak nimpa hasil yang lebih baru
  if (cmdkCtl) { cmdkCtl.abort(); cmdkCtl = null; }
  if (!q) { cmdkList.innerHTML = '<div class="cmdk-empty">Ketik untuk mencari produk...</div>'; cmdkResults = []; return; }
  // PERF: RPC mengabaikan token < 2 karakter tapi tetap kerja keras (800 kandidat) lalu balikin kosong.
  if (q.length < 2) { cmdkList.innerHTML = '<div class="cmdk-empty">Ketik minimal 2 karakter...</div>'; cmdkResults = []; return; }
  const mySeq = cmdkSeq;
  cmdkTimer = setTimeout(async () => {
    cmdkCtl = new AbortController();
    const { data, error } = await sb.rpc('search_produk_dengan_harga', { q, p_tipe: null, only_akd: false, only_kfa: false }).abortSignal(cmdkCtl.signal);
    if (mySeq !== cmdkSeq) return;
    if (error) { cmdkList.innerHTML = `<div class="cmdk-empty">Gagal mencari: ${escapeHtml(error.message)}</div>`; return; }
    cmdkResults = (data || []).slice(0, 10);
    cmdkActiveIdx = cmdkResults.length ? 0 : -1;
    renderCmdkList();
  }, 300);
});

function renderCmdkList(){
  if (cmdkResults.length === 0) { cmdkList.innerHTML = '<div class="cmdk-empty">Tidak ada produk ditemukan.</div>'; return; }
  cmdkList.innerHTML = '';
  cmdkResults.forEach((r, idx) => {
    const el = document.createElement('div');
    el.className = 'cmdk-item' + (idx === cmdkActiveIdx ? ' active' : '');
    el.innerHTML = `<span class="ci-kode">${escapeHtml(r.kode_produk)}</span><span class="ci-nama">${escapeHtml(r.nama_produk || '—')}</span><span class="tipe-chip">${escapeHtml(r.tipe || '')}</span>`;
    el.addEventListener('click', () => selectCmdkResult(idx));
    cmdkList.appendChild(el);
  });
}
async function selectCmdkResult(idx){
  const r = cmdkResults[idx];
  if (!r) return;
  const { data, error } = await sb.from('produk').select('id').eq('kode_produk', r.kode_produk).single();
  if (error || !data) { showToast('Gagal membuka produk', true); return; }
  closeCmdk();
  if (r.tipe === 'SET') { goToSetDetail(data.id); } else { goToProdukEdit(data.id); }
}
cmdkInput.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); cmdkActiveIdx = Math.min(cmdkActiveIdx + 1, cmdkResults.length - 1); renderCmdkList(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); cmdkActiveIdx = Math.max(cmdkActiveIdx - 1, 0); renderCmdkList(); }
  else if (e.key === 'Enter') { e.preventDefault(); if (cmdkActiveIdx >= 0) selectCmdkResult(cmdkActiveIdx); }
});

// ---- Modal open/close ----
const modalOverlay = document.getElementById('modalOverlay');
const modalTitle = document.getElementById('modalTitle');
const modalSub = document.getElementById('modalSub');
const hargaSection = document.getElementById('hargaSection');
const mediaSection = document.getElementById('mediaSection');
const deleteBtn = document.getElementById('deleteBtn');

// Satu .modal-card dipakai dua tempat: 'overlay' (modal lama) atau 'page' (halaman detail di #viewProduk). Yang dipindah adalah
// NODE-nya, bukan form-nya, jadi semua ID, listener, modalState/modalSession/modalDirty dan guard "belum disimpan" ikut utuh.
let modalMode = 'overlay';
const modalCard = modalOverlay.querySelector('.modal-card'); // ditangkap sekali saat mount; jangan query lewat #modalOverlay lagi (putus setelah dipindah)
const viewProdukEl = document.getElementById('viewProduk');
const produkListWrap = viewProdukEl.querySelector(':scope > .vwrap');
const produkPageWrap = document.getElementById('produkPageWrap');
let pageReturnId = null; // baris daftar yang tadi dibuka, supaya fokus kembali ke sana
const modalHead = modalCard.querySelector('.modal-head');
const modalActions = modalCard.querySelector('.modal-actions');
function setModalMode(mode){
  if (modalMode === mode) return;
  modalMode = mode;
  // 'embed' = Info dasar SET di tab Set Detail (setInfoHost): kartu yang sama, tanpa overlay dan tanpa halaman penuh.
  (mode === 'page' ? produkPageWrap : mode === 'embed' ? document.getElementById('setInfoHost') : modalOverlay).appendChild(modalCard);
  modalCard.classList.toggle('prod-page', mode === 'page' || mode === 'embed');
  modalCard.classList.toggle('prod-embed', mode === 'embed');
  // Halaman / tab: Simpan / Hapus di header (selalu terlihat, dekat judul). Modal: kembali jadi footer. Node yang sama, listener ikut.
  (mode !== 'overlay' ? modalHead : modalCard).appendChild(modalActions);
}
function embedTerbuka(){ return modalMode === 'embed' && modalState !== 'closed'; }
function embedAktif(){ return embedTerbuka() && document.getElementById('tab-info').classList.contains('active'); }

// Header halaman: nama produk sebagai judul, kode + status di bawahnya. Dirender dari form saat data masuk dan sesudah Simpan
// (bukan tiap ketikan: judul / status yang berubah sebelum disimpan akan terbaca seolah sudah tersimpan).
function renderProdukPageHead(){
  // Kartu identitas dipakai di KEDUA mode (halaman dan modal) selama yang dibuka produk yang sudah ada; 'Tambah Produk' tetap judul biasa.
  const identitas = modalMode !== 'embed' && modalState !== 'closed' && modalState !== 'add' && currentProdukId != null; // di tab Set Detail kartu identitas sudah ada di atasnya
  modalCard.classList.toggle('has-identitas', identitas);
  const metaEl = document.getElementById('prodPageMeta');
  const logoEl = document.getElementById('prodBrandLogo');
  if (!identitas) { metaEl.innerHTML = ''; delete modalHead.dataset.brand; logoEl.hidden = true; return; }
  const val = (id) => (document.getElementById(id).value || '').trim();
  // Selagi memuat, form masih kosong: pinjam baris daftar supaya judul langsung terisi.
  const baris = modalState === 'loading' ? produkRowById.get(String(currentProdukId)) : null;
  const memuat = modalState === 'loading' && !baris;
  const kode = baris ? (baris.kode_produk || '') : val('f_kode_produk');
  const nama = baris ? (baris.nama_produk || '') : val('f_nama_produk');
  const tipe = baris ? (baris.tipe || '') : val('f_tipe');
  const brand = baris ? (baris.brand || '') : val('f_brand');
  const verified = !!produkVerifiedIdSet && produkVerifiedIdSet.has(currentProdukId);
  const sealHolder = document.getElementById('akdSealHolder');
  const sealIsi = modalState === 'loading' ? '' : sealHolder.innerHTML; // holder masih berisi produk sebelumnya selagi memuat
  const sealAkd = modalState === 'loading' ? null : sealHolder.querySelector('.seal-akd');
  const noAkdSeal = sealAkd && sealAkd.firstChild ? sealAkd.firstChild.textContent.trim() : '';
  // 2026-12-10: nomor AKD di header bisa diklik untuk salin (sama seperti kode produk), buat isian upload eKat.
  const seal = noAkdSeal
    ? '<button type="button" class="pm-kode pm-akd" data-salin="' + escapeHtml(noAkdSeal) + '" data-salin-label="No. AKD" aria-label="Salin No. AKD ' + escapeHtml(noAkdSeal) + '">' + sealIsi + '<i class="ti ti-copy" aria-hidden="true"></i></button>'
    : sealIsi;
  modalTitle.textContent = memuat ? 'Memuat produk…' : (nama || kode || 'Produk');
  // Warna brand hanya untuk yang sudah punya tema (ROBUST, ADLER); brand lain netral, tanpa logo.
  const brandKey = kunciBrand(brand);
  if (brandKey) modalHead.dataset.brand = brandKey; else delete modalHead.dataset.brand;
  // Logo hanya untuk brand yang punya berkas logo; brand lain tidak diberi logo pengganti.
  const logo = logoBrand(brand);
  logoEl.hidden = !logo;
  logoEl.classList.toggle('is-warna', !!(logo && logo.warna)); // logo dua warna (PICMA) ditampilkan apa adanya, bukan dilebur jadi satu warna
  if (logo) {
    logoEl.firstElementChild.style.cssText = '--logo:url(' + logo.src + ');--ar:' + logo.ratio + ';--h:' + logo.h + 'px';
    logoEl.setAttribute('role', 'img');
    logoEl.setAttribute('aria-label', brand);
  }
  const bagian = [];
  if (kode) bagian.push('<button type="button" class="pm-kode" data-salin="' + escapeHtml(kode) + '" title="Klik untuk menyalin kode" aria-label="Salin kode ' + escapeHtml(kode) + '">' + escapeHtml(kode) + '<i class="ti ti-copy" aria-hidden="true"></i></button>');
  if (brand) bagian.push('<span class="pm-brand' + (brandKey ? ' is-tema' : '') + '">' + escapeHtml(brand) + '</span>');
  if (tipe) bagian.push('<span class="tipe-chip">' + escapeHtml(tipe) + '</span>');
  if (tipe === 'SET' && identitasItem && identitasItem.id === currentProdukId && identitasItem.n != null) {
    bagian.push('<span>' + identitasItem.n + ' item</span>');
  }
  if (seal) bagian.push(seal);
  if (!baris && modalState !== 'loading') {
    const masa = masaBerlakuInfo(val('f_masa_berlaku'));
    // Yang disalin = nilai tersimpan (YYYY-MM-DD), bukan label tampilan "09 Sep 2029".
    if (masa.label) bagian.push('<button type="button" class="pm-kode pm-masa is-' + masa.tone + '" data-salin="' + escapeHtml(val('f_masa_berlaku')) + '" data-salin-label="Masa berlaku" aria-label="Salin masa berlaku ' + escapeHtml(masa.label) + '">Berlaku s/d ' + escapeHtml(masa.label) + (masa.hint ? ' · ' + escapeHtml(masa.hint) : '') + '<i class="ti ti-copy" aria-hidden="true"></i></button>');
  }
  if (verified) bagian.push('<span><i class="ti ti-rosette-discount-check-filled vbadge" aria-hidden="true"></i>Verified</span>');
  metaEl.innerHTML = bagian.join('');
}
// Logo + kunci tema brand: lihat shared/brand-identitas.js (dipakai juga card hasil Konversian).
// Klik kode = salin. Elemen meta dirender ulang lewat innerHTML, jadi pakai delegasi di wadahnya.
async function salinTeks(teks){
  try { await navigator.clipboard.writeText(teks); return true; } catch (e) { /* jatuh ke cara lama */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = teks; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
// 2026-12-10: satu handler untuk SEMUA tombol salin di kartu detail produk (header, label field, nilai read-only, tabel harga).
//   [data-salin]       = nilai tetap yang disalin.
//   [data-salin-from]  = id elemen sumber; nilainya dibaca saat klik (yang tampil / baru diketik).
//   [data-salin-label] = nama field untuk toast ("Nama produk disalin"). Tanpa label = pesan kode lama.
// Kartu dipindah antar host (modal / halaman / embed), jadi listener dipasang di kartunya, bukan di host.
const SALIN_IKON_MS = 1400;
function tandaiTersalin(btn){
  const ic = btn.querySelector('.ti');
  clearTimeout(btn._salinT);
  btn.classList.add('is-ok');
  if (ic) { ic.classList.remove('ti-copy'); ic.classList.add('ti-check'); }
  btn._salinT = setTimeout(() => {
    btn.classList.remove('is-ok');
    if (ic) { ic.classList.remove('ti-check'); ic.classList.add('ti-copy'); }
  }, SALIN_IKON_MS);
}
async function salinKlik(e){
  const btn = e.target.closest('[data-salin], [data-salin-from]');
  if (!btn) return;
  const label = btn.dataset.salinLabel || '';
  const teks = btn.dataset.salinFrom ? teksSumber(document.getElementById(btn.dataset.salinFrom)) : (btn.dataset.salin || '');
  if (!bisaDisalin(teks)) { showToast((label || 'Kolom ini') + ' masih kosong', 'warning', { detail: 'Tidak ada yang disalin.' }); return; }
  if (await salinTeks(teks)) {
    tandaiTersalin(btn);
    const p = pesanTersalin(label, teks);
    showToast(p.judul, false, p.detail ? { detail: p.detail } : undefined);
  } else {
    showToast(label ? 'Gagal menyalin ' + label : 'Gagal menyalin kode', true);
  }
}
modalCard.addEventListener('click', salinKlik);
let identitasItem = null; // { id, n }: jumlah item set untuk kartu identitas (hanya tipe SET)
// Segel AKD diisi ulang oleh alur AKD (hubungkan / lepas): header ikut.
new MutationObserver(renderProdukPageHead).observe(document.getElementById('akdSealHolder'), { childList: true, subtree: true });

function syncDirtyBadge(){
  const el = document.getElementById('prodDirty');
  if (!el) return;
  el.hidden = !(modalDirty && modalState !== 'closed');
  const t = document.getElementById('prodDirtyText');
  const n = perubahanKini ? perubahanKini.jumlah : 0;
  if (t) t.textContent = n > 0 ? n + ' perubahan belum disimpan' : 'Ada perubahan belum disimpan';
}
const isProdukPageOpen = () => modalMode === 'page' && modalState !== 'closed';
// Daftar tidak di-display:none (posisi scroll & layout tabel harus selamat); inert + visibility menutup akses mouse, keyboard, dan pembaca layar.
function syncProdukPage(show){
  if (show === !produkPageWrap.hidden) return;
  produkPageWrap.hidden = !show;
  produkPageWrap.dataset.pageDialog = show ? 'open' : 'closed';
  viewProdukEl.classList.toggle('is-detail', show);
  produkListWrap.inert = show;
  if (show) {
    modalTitle.tabIndex = -1; // heading jadi tujuan fokus saat pindah halaman
    // Ditunda satu frame: openEdit baru mengisi judul tepat setelah state berpindah, dan pembaca layar sebaiknya membaca judul yang sudah benar.
    requestAnimationFrame(() => { if (isProdukPageOpen()) modalTitle.focus({ preventScroll: true }); });
  } else if (pageReturnId != null) {
    const row = viewProdukEl.querySelector('[data-id="' + CSS.escape(String(pageReturnId)) + '"]');
    pageReturnId = null;
    if (row) row.focus({ preventScroll: true });
  }
}
document.getElementById('produkPageBackBtn').addEventListener('click', attemptCloseModal);

document.getElementById('addBtn').addEventListener('click', openAdd);
document.getElementById('cancelBtn').addEventListener('click', attemptCloseModal);
document.getElementById('modalCloseBtn').addEventListener('click', attemptCloseModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) attemptCloseModal(); });

// ================================================================
// STATE MACHINE MODAL PRODUK
// ----------------------------------------------------------------
// Dulu "modal lagi ngapain" cuma ditebak dari kombinasi currentProdukId,
// modalDirty, dan class 'open' di overlay -- tidak ada yang melarang
// transisi aneh. Akibatnya: (1) openEdit(A) lalu openEdit(B) sebelum A
// selesai dimuat bikin form berisi data A padahal currentProdukId = B,
// lalu Simpan menimpa B dengan isi A; (2) Simpan bisa diklik saat form
// masih "Memuat data..."; (3) Simpan bisa jalan dobel (tombol Simpan +
// dialog "belum disimpan"); (4) modal bisa dibuka ulang ke produk lain
// di tengah simpan/hapus.
//
//   closed --openAdd--> add --simpan--> busy --ok--> edit
//   closed --openEdit-> loading --data masuk--> edit --simpan/hapus--> busy
//   add|edit|loading --close--> closed        busy --selesai/gagal--> edit|add
//
// Setiap kali modal "hidup baru" (closed/add/loading) modalSession naik.
// Semua await di alur modal menyimpan session saat mulai dan berhenti kalau
// session-nya sudah beda (hasil fetch basi tidak boleh nulis ke form).
// ================================================================
// URL <-> modal. { id, token } kalau modal yang terbuka SEDANG dicerminkan di address bar sebagai
// /crud-produk/produk/<token>; null kalau modal tidak punya URL (tambah produk, dibuka dari Set Detail / KFA / Orphan, dst).
// Hanya modal yang punya modalRoute yang ditutup oleh Back browser / klik sidebar "Produk" (lihat setSubroute).
let modalRoute = null;
// Modal tertutup: lepas pelacakan dan kembalikan URL ke daftar. Hanya menyentuh URL kalau address bar memang masih di
// /crud-produk/produk/<uuid> -- kalau user sudah pindah view lewat sidebar (/kfa, /set, ...) URL itu tidak boleh ditarik balik.
function releaseProdukUrl(){
  modalRoute = null;
  if (isProdukDetailPath(location.pathname)) routeTo('/crud-produk/produk');
}

const MODAL_TRANSITIONS = {
  closed:  ['add', 'loading'],
  add:     ['add', 'loading', 'busy', 'closed'],
  loading: ['add', 'loading', 'edit', 'closed'],
  edit:    ['add', 'loading', 'busy', 'closed'],
  busy:    ['add', 'edit', 'closed'] // 'busy' = lagi menyimpan atau menghapus
};
let modalState = 'closed';
let modalSession = 0;

function renderModalChrome(){
  modalOverlay.classList.toggle('open', modalState !== 'closed' && modalMode === 'overlay');
  modalOverlay.dataset.state = modalState;
  syncProdukPage(modalState !== 'closed' && modalMode === 'page');
  syncDirtyBadge();
  const locked = modalState === 'loading' || modalState === 'busy';
  deleteBtn.disabled = locked;
  syncSaveBtn();
}
// Simpan: terkunci selagi memuat/menyimpan; di mode edit juga nonaktif kalau tidak ada yang berubah. Produk baru selalu boleh.
function syncSaveBtn(){
  const btn = document.getElementById('saveBtn');
  if (!btn) return;
  const locked = modalState === 'loading' || modalState === 'busy';
  btn.disabled = locked || (modalState === 'edit' && !modalDirty);
  if (modalState === 'busy') return; // label dipegang saveProduk (spinner)
  const n = (modalState === 'edit' && perubahanKini) ? perubahanKini.jumlah : 0;
  const label = labelSimpan(n);
  if (btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = '<i class="ti ti-check"></i> ' + label; }
}
function modalGo(to){
  if (!MODAL_TRANSITIONS[modalState].includes(to)) {
    console.warn('[crud-produk] transisi modal ditolak:', modalState, '->', to);
    return false;
  }
  const from = modalState;
  modalState = to;
  if (from !== 'busy' && (to === 'closed' || to === 'add' || to === 'loading')) modalSession++;
  renderModalChrome();
  return true;
}
// Dipakai di pintu masuk openAdd/openEdit: modal tidak boleh dibuka ulang
// selagi simpan/hapus berjalan (currentProdukId bisa ketimpa di tengah jalan).
function modalRejectIfBusy(){
  if (modalState !== 'busy') return false;
  showToast('Sedang menyimpan/menghapus, tunggu sebentar', true);
  return true;
}

function closeModal(){
  if (modalState === 'closed') return;
  modalDirty = false; formSnap = null; perubahanKini = null; extraDirty = false;
  // Harga / AKD / media di modal langsung tertulis ke DB (bukan menunggu Simpan), jadi list di belakang modal bisa sudah basi.
  if (modalGo('closed')) {
    setModalMode('overlay'); // halaman sudah disembunyikan oleh renderModalChrome; card pulang ke overlay untuk pemanggil berikutnya
    stale.flush(viewAktif(), false);
    releaseProdukUrl();
  }
}

// ---- Unsaved changes guard — dipakai di modal edit produk (form yang sama
// juga dipakai buat "Set Baru" & "Edit Info Dasar" di Set Management, jadi
// otomatis kepakai di sana juga). Composition/Pricing/AKD di tab Set Detail
// TIDAK butuh guard ini karena tiap perubahan di situ sudah auto-save
// langsung ke database (lihat hint "tersimpan otomatis" di UI-nya). ----
let modalDirty = false;
// Penanda perubahan (P4): snapshot isi form sesudah produk selesai dimuat; hitungPerubahan membandingkannya dengan form sekarang.
// formSnap null = belum ada (mode Tambah, atau masih memuat) -> perilaku lama: ketikan apa pun = "belum disimpan".
let formSnap = null;
let perubahanKini = null;  // hasil hitungPerubahan terakhir
let extraDirty = false;    // perubahan di luar field yang dilacak (mis. tab lain di modal) atau field yang snapshot-nya gagal dimuat
const unsavedConfirmOverlay = document.getElementById('unsavedConfirmOverlay');
// Mode halaman menandai Harga / AKD / Media / unggah gambar "Tersimpan otomatis": mengetik di baris tambah harga atau kolom cari AKD
// BUKAN perubahan yang menunggu Simpan (kalau dihitung, indikator dan guard "belum disimpan" berbohong). Modal tetap seperti dulu.
function dirtyFromEvent(e){
  if (modalMode === 'overlay') return true;
  const t = e.target;
  return !(t && (t.type === 'file' || (t.closest && t.closest('#ptab-harga, #ptab-media, #ptab-akd'))));
}
const ID_DILACAK = new Map(FIELD_PERUBAHAN.map((f) => [f.elId, f.key]));
function bacaFormDasar(){
  const v = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  return {
    nama_produk: v('f_nama_produk'), brand: v('f_brand'), berat_gram: v('f_berat_gram'),
    link_v6: v('f_link_v6'), spesifikasi: v('f_spesifikasi'), kode_asli: v('f_kode_asli'),
    m_deskripsi: v('m_deskripsi_vendor'), m_family: v('m_family'),
    ...atributUi.bacaForm(),
  };
}
const KEY_INTI = ['nama_produk', 'brand', 'berat_gram', 'link_v6', 'spesifikasi', 'kode_asli'];
const KEY_MASTER = ['m_deskripsi', 'm_family'];
const KEY_KLAS = ['klas_keluarga', 'klas_kategori', 'klas_spes'];
const ambilBagian = (keys) => { const f = bacaFormDasar(); const o = {}; keys.forEach((k) => { o[k] = f[k]; }); return o; };
// Snapshot per bagian: bagian yang dimuat belakangan (master, klasifikasi) menyusul tanpa menimpa ketikan di bagian lain.
function simpanSnapshot(keys){ formSnap = perbaruiSnapshot(formSnap, ambilBagian(keys)); hitungUlang(); }
function hapusPenanda(){
  modalCard.querySelectorAll('.is-changed').forEach((el) => el.classList.remove('is-changed'));
  modalCard.querySelectorAll('.chg-note').forEach((el) => el.remove());
}
function teksNilai(key, nilai){
  if (key === 'brand') return nilai || 'Tanpa brand';
  if (key === 'klas_keluarga') return nilai || 'Otomatis';
  return nilai;
}
// Pill di judul bagian (Info dasar): hanya muncul bila bagian itu punya perubahan belum disimpan, dengan jumlahnya.
// Semua bagian di tab ini disimpan lewat satu tombol Simpan, jadi label statis "Perlu Simpan" di tiap bagian tidak menambah informasi.
function perbaruiPillBagian(r){
  const panel = document.getElementById('ptab-dasar');
  if (!panel) return;
  const hitung = new Map();
  ((r && r.daftar) || []).forEach((d) => {
    const el = document.getElementById(d.elId);
    const sec = el && el.closest('.fs');
    if (sec) hitung.set(sec, (hitung.get(sec) || 0) + 1);
  });
  panel.querySelectorAll('.fs').forEach((sec) => {
    const pill = sec.querySelector('.fs-head .save-mark-manual');
    if (!pill) return;
    const n = hitung.get(sec) || 0;
    pill.classList.toggle('has-n', n > 0);
    pill.lastChild.textContent = n > 0 ? n + ' diubah' : 'Perlu Simpan';
    const ik = pill.querySelector('i');
    if (ik) ik.className = n > 0 ? 'ti ti-pencil' : 'ti ti-device-floppy';
  });
}
function renderPerubahan(r){
  hapusPenanda();
  perbaruiPillBagian(r);
  if (!r || !r.jumlah) return;
  r.daftar.forEach((d) => {
    const el = document.getElementById(d.elId);
    if (!el) return;
    const wadah = el.closest('.f') || el.parentElement;
    el.classList.add('is-changed');
    if (!d.sensitif) return;
    const note = document.createElement('div');
    note.className = 'chg-note';
    note.setAttribute('role', 'status');
    note.textContent = catatanSebelumnya(teksNilai(d.key, d.sebelum), d.key === 'brand' ? 'Tanpa brand' : (d.key === 'klas_keluarga' ? 'Otomatis' : '(kosong)'));
    wadah.appendChild(note);
  });
}
function hitungUlang(){
  perubahanKini = formSnap ? hitungPerubahan(formSnap, bacaFormDasar()) : null;
  if (formSnap && modalState !== 'closed') modalDirty = perubahanKini.jumlah > 0 || extraDirty;
  renderPerubahan(perubahanKini);
  syncDirtyBadge();
  syncSaveBtn();
}
function tandaiUbah(e){
  if (!dirtyFromEvent(e)) return;
  const t = e.target;
  // Tanpa snapshot (mode Tambah / masih memuat): perilaku lama.
  if (!formSnap) { modalDirty = true; syncDirtyBadge(); syncSaveBtn(); return; }
  if (t && t.closest && t.closest('#zonaBahaya')) return; // mengetik konfirmasi hapus bukan perubahan data
  const key = t && (ID_DILACAK.get(t.id) || (t.id === 'klasSection' ? 'klas_*' : null));
  if (key === 'klas_*' || (key && formSnap[key] !== undefined)) { hitungUlang(); return; }
  // Field di luar yang dilacak, atau yang snapshot-nya belum / gagal dimuat: jangan sampai perubahan tidak terdeteksi.
  extraDirty = true; modalDirty = true; syncDirtyBadge(); syncSaveBtn();
}
modalCard.addEventListener('input', tandaiUbah);
document.getElementById('f_link_v6').addEventListener('input', renderLinkV6Hint);
modalCard.addEventListener('change', tandaiUbah);

function attemptCloseModal(){
  if (modalRejectIfBusy()) return;
  if (modalDirty) { unsavedConfirmOverlay.classList.add('open'); return; }
  closeModal();
}
document.getElementById('unsavedStayBtn').addEventListener('click', () => {
  unsavedConfirmOverlay.classList.remove('open'); // balik ke form, gak jadi nutup
});
document.getElementById('unsavedDiscardBtn').addEventListener('click', () => {
  modalDirty = false;
  unsavedConfirmOverlay.classList.remove('open');
  closeModal(); // buang perubahan, form kebuang pas openAdd/openEdit berikutnya
});
document.getElementById('unsavedSaveBtn').addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  const ok = await saveProduk();
  e.currentTarget.disabled = false;
  unsavedConfirmOverlay.classList.remove('open');
  if (ok) { modalDirty = false; closeModal(); }
  // kalau gagal (mis. validasi kode produk kosong), dialog konfirmasi ketutup
  // tapi modal edit tetap kebuka dengan toast error-nya — user bisa benerin.
});
// Nutup tab/refresh browser padahal masih ada perubahan yang belum disimpan.
// Sengaja tetap window-level (bukan sesuatu yang bisa di-scope ke container) --
// makanya WAJIB dilepas di unmount(), soalnya kalau kebiarin bakal ngecek
// modalOverlay yang udah gak ada di DOM lagi (detached node) begitu user
// pindah ke halaman SPA lain.
beforeUnloadHandler = (e) => {
  if (modalState !== 'closed' && modalDirty) {
    e.preventDefault();
    e.returnValue = '';
  }
};
// tetapSaatDraft: modul terparkir dengan draft tetap memperingatkan F5 / tutup tab (rencana 9.2: beforeunload khusus tab browser).
globalBindings.pasang(window, 'beforeunload', beforeUnloadHandler, { tetapSaatDraft: true });

// ---- Tab bertahap di modal Produk (Info Dasar selalu kebuka; sisanya kekunci
// sampai Info Dasar tersimpan pertama kali, biar form gak kerasa numpuk) ----
document.querySelectorAll('.prod-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.classList.contains('locked')) { showToast('Simpan produk dulu, baru bagian ini terbuka'); return; }
    switchProdTab(btn.dataset.tab);
  });
});
function switchProdTab(tab){
  document.querySelectorAll('.prod-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.prod-tab-panel').forEach(p => p.classList.toggle('active', p.id === 'ptab-' + tab));
}
function setProdTabsLocked(locked){
  document.querySelectorAll('.prod-tab[data-tab]:not([data-tab="dasar"])').forEach(b => {
    b.classList.toggle('locked', locked);
    b.title = locked ? 'Simpan produk dulu' : '';
  });
  const hint = document.getElementById('prodTabsHint');
  if (hint) hint.style.display = locked ? '' : 'none';
  if (locked) switchProdTab('dasar'); // kalau lagi buka tab yang baru dikunci, balik ke Info Dasar
}

function resetForm(){
  modalDirty = false;
  formSnap = null; perubahanKini = null; extraDirty = false; identitasItem = null; hapusPenanda();
  const staleSetNote = document.getElementById('setRedirectNote');
  if (staleSetNote) staleSetNote.remove(); // sisa dari openEdit produk SET sebelumnya
  document.querySelectorAll('.prod-tab.hidden-for-set').forEach(b => b.classList.remove('hidden-for-set'));
  document.getElementById('inaprocIndikator').style.display = 'none';
  ['f_kode_asli','f_kode_produk','f_nama_produk','f_brand','f_no_akd','f_masa_berlaku','f_golongan',
   'f_kode_kfa','f_kode_cangkang','f_nama_cangkang','f_berat_gram','f_link_v6',
   'f_spesifikasi','m_deskripsi_vendor','m_family'
  ].forEach(id => document.getElementById(id).value = '');
  // f_kode_kfa/f_kode_cangkang/f_nama_cangkang sekarang read-only (disabled),
  // sumber datanya produk_kfa -- lihat loadKfaInfoForProduk().
  document.getElementById('f_tipe').value = '';
  kunciIdentitas(false); // default untuk form baru; openEdit mengunci setelah data masuk
  isiBrandSelect('');
  renderBrandHint();
  document.getElementById('masterFields').style.display = 'none';
  document.getElementById('masterLookupMsg').innerHTML = '';
  masterExists = false;
  hargaRows = []; renderHargaTable();
  mediaRows = []; renderMediaTable();
  currentAkdLinks = []; renderAkdCurrent();
  document.getElementById('akdBox').style.display = 'none';
  document.getElementById('akdSearchInput').value = '';
  document.getElementById('akdResults').innerHTML = '';
  document.getElementById('akdSealHolder').innerHTML = '';
  document.getElementById('md_judul').value = '';
  document.getElementById('md_url').value = '';
  document.getElementById('md_urutan').value = 1;
  document.getElementById('md_primary').checked = false;
  document.getElementById('md_jenis').value = 'brosur';
  document.getElementById('gambarInstrumenSection').style.display = 'none';
  document.getElementById('gambarInstrumenPreviewWrap').style.display = 'none';
}

// `prefill` (opsional): { kode_produk, link_v6, nama_produk, tipe, kode_asli, spesifikasi } -- dipakai tab "Sync dari
// Sheet" buat langsung ngisi kode & link pas buka form dari baris
// unmatched, biar gak perlu copy-paste manual. Aman dipanggil tanpa
// argumen kayak sebelumnya (addBtn/addSetBtn's listener manggil
// `openAdd(event)` / `openAdd()` -- `event?.kode_produk` selalu undefined
// jadi gak ke-trigger). link_v6 sengaja tetep di-set walau field-nya ada
// di tab "Lanjutan" yang masih locked di titik ini (setProdTabsLocked
// (true) di bawah) -- .value nempel ke elemen DOM-nya terlepas dari tab
// panel-nya lagi display:none atau enggak, jadi udah otomatis keisi pas
// user nyampe ke tab itu setelah Info Dasar pertama disimpan.
function openAdd(prefill){
  if (modalRejectIfBusy()) return;
  pendingSetLink = null; // tombol "Tambah ke set" (compMissing) mengisinya SETELAH openAdd() dipanggil
  setModalMode('overlay'); // Tambah Produk tetap modal
  modalGo('add'); // naikkan session dulu: load basi dari modal sebelumnya jadi tidak berlaku
  const session = modalSession;
  resetForm();
  currentProdukId = null;
  modalTitle.textContent = 'Tambah Produk';
  modalSub.textContent = 'Isi data produk baru';
  renderProdukPageHead(); // state 'add': kartu identitas dimatikan, judul tetap 'Tambah Produk'
  setProdTabsLocked(true);
  document.getElementById('saveBtn').innerHTML = '<i class="ti ti-check"></i> Simpan';
  tampilkanHapus(false);
  document.getElementById('toggleAkdBoxBtn').style.display = 'none';
  document.getElementById('akdHint').textContent = 'Simpan produk dulu sebelum mengelola relasi AKD.';
  if (prefill?.kode_produk) { document.getElementById('f_kode_produk').value = prefill.kode_produk; renderBrandHint(); }
  if (prefill?.link_v6) document.getElementById('f_link_v6').value = prefill.link_v6;
  if (prefill?.nama_produk) document.getElementById('f_nama_produk').value = prefill.nama_produk;
  if (prefill?.brand) setBrandValue(String(prefill.brand).toUpperCase());
  if (prefill?.spesifikasi) document.getElementById('f_spesifikasi').value = prefill.spesifikasi;
  if (prefill?.kode_asli) {
    document.getElementById('f_kode_asli').value = prefill.kode_asli;
    // cekMaster() mengisi field master dari DB; kalau master belum ada, deskripsi vendor diisi dari spek sheet.
    cekMaster(prefill.kode_asli, true, session).then(() => {
      if (session !== modalSession) return;
      const d = document.getElementById('m_deskripsi_vendor');
      if (prefill.spesifikasi && d && !d.value) d.value = prefill.spesifikasi;
    });
  }
  if (prefill?.tipe) { const ft = document.getElementById('f_tipe'); ft.value = prefill.tipe; ft.dispatchEvent(new Event('change')); }
  renderLinkV6Hint();
  document.getElementById('verifiedRow').style.display = 'none';
  atributUi.lockNew(); // produk baru belum punya id: klasifikasi baru bisa diatur setelah disimpan
}

// Buka modal edit produk (UNIT / INSTRUMENT) DARI DAFTAR / Ctrl+K, dan cerminkan di URL: /crud-produk/produk/<url_token>
// (UUID acak, bukan produk.id / kode yang urut -- alasan lengkap di route-params.js). Modal tampil seketika; query token
// jalan paralel dan URL baru dipasang setelah modal benar-benar terbuka untuk produk ini. Kalau kolom url_token belum ada /
// kosong untuk baris ini, modal tetap berfungsi seperti dulu, hanya tanpa URL (degradasi aman, sama dengan goToSetDetail).
async function goToProdukEdit(produkId){
  const dariBaris = document.activeElement?.closest?.('#tableBody [data-id], #cardWrap [data-id]');
  pageReturnId = dariBaris ? dariBaris.dataset.id : produkId; // baris yang diklik / difokuskan (Ctrl+K: produk yang dibuka)
  const opening = openEdit(produkId, { mode: 'page' });
  const tokenQ = sb.from('produk').select('id, url_token').eq('id', produkId).maybeSingle();
  const [opened, tok] = await Promise.allSettled([opening, tokenQ]);
  if (opened.status === 'rejected') { console.error('openEdit gagal:', opened.reason); return; }
  // Selama menunggu, modal bisa saja ditutup / diganti / ditolak (konfirmasi "belum disimpan" dibatalkan, sedang menyimpan).
  if (modalState === 'closed' || currentProdukId !== produkId) return;
  const token = (tok.status === 'fulfilled' && !tok.value.error && tok.value.data) ? tok.value.data.url_token : null; // error "column url_token does not exist" = null
  if (!token) {
    // Tanpa token modal tetap berfungsi, tapi URL produk SEBELUMNYA (kalau modal baru saja pindah dari produk ber-URL) tidak boleh tertinggal.
    if (isProdukDetailPath(location.pathname)) routeTo('/crud-produk/produk');
    // Halaman detail wajib punya URL; tanpa token form yang sama dipindah kembali ke modal (degradasi aman).
    setModalMode('overlay');
    renderModalChrome();
    return;
  }
  modalRoute = { id: produkId, token };
  routeTo(produkPath(token));
}

// Dari URL (refresh, link dibagikan, Back/Forward): `token` = produk.url_token. resolveRoute() sudah memverifikasi token ini
// milik produk NON-SET yang ada dan menyimpan { id, kode, token } di `resolvedProduk`; query ulang hanya kalau cache tidak cocok.
async function openProdukFromRoute(token){
  let hit = (resolvedProduk && resolvedProduk.token === token) ? resolvedProduk : null;
  if (!hit) {
    const { data: p, error } = await sb.from('produk').select('id, kode_produk, tipe').eq('url_token', token).maybeSingle();
    if (error || !p || p.tipe === 'SET') { showToast('Gagal membuka produk', true); return; }
    hit = { id: p.id, kode: p.kode_produk, token };
  }
  // Sudah terbuka untuk produk ini (klik baris -> goToProdukEdit membukanya lebih dulu, lalu router memanggil ini): cukup tandai.
  if (modalState !== 'closed' && currentProdukId === hit.id) { modalRoute = { id: hit.id, token }; return; }
  const sebelumnya = modalRoute;
  modalRoute = { id: hit.id, token }; // dipasang SEBELUM load: Back saat modal masih memuat harus ikut tertangani
  pageReturnId = hit.id;
  await openEdit(hit.id, { mode: 'page' });
  if (modalState !== 'closed' && currentProdukId === hit.id) return;
  // openEdit menolak (konfirmasi "belum disimpan" dibatalkan / sedang menyimpan) atau gagal memuat: layar tidak berpindah, jadi
  // URL harus kembali menunjuk apa yang benar-benar tampil. (Gagal memuat sudah memanggil closeModal -> releaseProdukUrl.)
  modalRoute = (modalState !== 'closed') ? sebelumnya : null;
  if (modalRoute) routeTo(produkPath(modalRoute.token));
  else if (isProdukDetailPath(location.pathname)) routeTo('/crud-produk/produk');
}

// Back/Forward atau klik sidebar "Produk" saat modal yang URL-nya /produk/<uuid> masih terbuka: tutup lewat guard yang SAMA
// dengan tombol X (perubahan belum disimpan -> dialog konfirmasi; sedang menyimpan -> ditolak). Kalau modal tetap terbuka,
// URL dikembalikan ke produknya supaya address bar tidak berbohong; kalau jadi tertutup, closeModal() sudah membereskan URL.
function requestCloseFromRoute(){
  attemptCloseModal();
  if (modalState !== 'closed' && modalRoute) routeTo(produkPath(modalRoute.token));
}

_produkRoute = {
  open: openProdukFromRoute,
  isTracked: () => !!modalRoute && modalState !== 'closed',
  requestClose: requestCloseFromRoute,
  // Halaman detail tidak ditutupi backdrop seperti modal, jadi sidebar tetap bisa diklik: pindah view harus lewat guard yang sama
  // dengan tombol Kembali. false = halaman tetap terbuka (ada perubahan belum disimpan / sedang menyimpan); URL dikembalikan.
  guardLeave: () => {
    if (embedTerbuka()) { // Info dasar set di Set Detail: tidak punya URL, tapi tetap tidak boleh hilang diam-diam
      attemptCloseModal();
      return !embedTerbuka();
    }
    if (!isProdukPageOpen()) return true;
    attemptCloseModal();
    if (!isProdukPageOpen()) return true;
    if (modalRoute) routeTo(produkPath(modalRoute.token));
    return false;
  },
};

async function openEdit(produkId, opts = {}){
  if (modalRejectIfBusy()) return;
  // Pindah produk saat form lama masih berisi perubahan belum tersimpan (mis. lewat Ctrl+K):
  // dulu perubahan itu hilang diam-diam.
  if (modalState !== 'closed' && modalDirty) {
    const lanjut = await crudConfirm('Perubahan di form ini belum disimpan dan akan dibuang. Lanjut buka produk lain?', { danger: true, okLabel: 'Buang & Lanjut' });
    if (!lanjut) return;
    if (modalRejectIfBusy()) return; // state bisa berubah selama dialog terbuka
  }
  // Modal pindah ke produk lain lewat jalur tanpa URL (mis. dari Set Detail): pelacakan URL produk sebelumnya tidak berlaku lagi.
  // (Jalur daftar / Ctrl+K lewat goToProdukEdit, yang memasang modalRoute produk baru begitu tokennya didapat.)
  if (modalRoute && modalRoute.id !== produkId) modalRoute = null;
  // Hanya jalur daftar / URL (goToProdukEdit, openProdukFromRoute) yang meminta halaman; pemanggil lain (Set Detail, komposisi, ?edit=) tetap modal.
  setModalMode(opts.mode === 'page' ? 'page' : opts.mode === 'embed' ? 'embed' : 'overlay');
  modalGo('loading'); // Simpan/Hapus terkunci sampai data selesai masuk
  const session = modalSession;
  resetForm();
  currentProdukId = produkId;
  modalTitle.textContent = 'Edit Produk';
  modalSub.textContent = 'Memuat data...';
  renderProdukPageHead(); // mode halaman: judul dari baris daftar selagi form memuat
  setProdTabsLocked(false);
  document.getElementById('saveBtn').innerHTML = '<i class="ti ti-check"></i> Simpan';
  tampilkanHapus(false); // muncul lagi setelah data masuk (kode untuk konfirmasi hapus belum ada selagi memuat)
  document.getElementById('toggleAkdBoxBtn').style.display = 'inline-flex';

  const { data: p, error } = await sb.from('produk').select('*').eq('id', produkId).single();
  if (session !== modalSession) return; // modal ditutup / pindah produk selagi memuat -> buang hasil basi
  if (error) { showToast('Gagal memuat produk: ' + error.message, true); closeModal(); return; }

  document.getElementById('f_kode_asli').value = p.kode_asli || '';
  document.getElementById('f_kode_produk').value = p.kode_produk || '';
  document.getElementById('f_nama_produk').value = p.nama_produk || '';
  document.getElementById('f_tipe').value = p.tipe || '';
  setBrandValue(p.brand || '');
  document.getElementById('f_no_akd').value = p.no_akd || '';
  document.getElementById('f_masa_berlaku').value = p.masa_berlaku || '';
  document.getElementById('f_golongan').value = p.golongan || '';
  loadKfaInfoForProduk(produkId, p.kode_produk);
  document.getElementById('f_berat_gram').value = p.berat_gram ?? '';
  document.getElementById('f_link_v6').value = p.link_v6 || '';
  renderLinkV6Hint();
  modalInaprocCtx = { status: p.status_inaproc, link: p.link_v6 };
  renderInaprocIndikator(p.status_inaproc, p.link_v6, !!produkVerifiedIdSet && produkVerifiedIdSet.has(produkId));
  refreshVerifiedRow();
  document.getElementById('f_spesifikasi').value = p.spesifikasi || '';
  document.getElementById('akdSealHolder').innerHTML = sealHtml(p.status_akd, produkId);
  modalSub.textContent = 'Kode: ' + (p.kode_produk || '—');
  kunciIdentitas(true);       // produk tersimpan: kode & tipe dibaca saja
  tampilkanHapus(true);
  applySetModalAdjustments(); // tipe sudah terisi di f_tipe; dulu dikerjakan monkey-patch SETELAH semua fetch selesai
  formSnap = null; extraDirty = false;
  modalGo('edit');            // form sudah berisi data asli -> Simpan/Hapus boleh dipakai
  simpanSnapshot(KEY_INTI);   // snapshot bagian inti sekarang; master dan klasifikasi menyusul begitu selesai dimuat
  if (!p.kode_asli) simpanSnapshot(KEY_MASTER); // tanpa kode asli tidak ada master yang dimuat
  renderProdukPageHead();     // header dari data asli (harus SESUDAH state 'edit'; selagi 'loading' ia meminjam baris daftar)
  if (p.tipe === 'SET') {
    sb.from('produk_set_item').select('id', { count: 'exact', head: true }).eq('set_id', produkId)
      .then(({ count, error }) => { if (session !== modalSession) return; identitasItem = { id: produkId, n: error ? null : count }; renderProdukPageHead(); })
      .catch(() => {});
  }
  // klasifikasi (keluarga / kategori / spesialisasi): dimuat di latar, tidak menunda form; snapshot-nya diambil sesudah form terisi
  atributUi.openFor(produkId, p.tipe).then(() => { if (session === modalSession) simpanSnapshot(KEY_KLAS); }).catch(() => {});

  await Promise.all([
    p.kode_asli ? cekMaster(p.kode_asli, true, session).then(() => { if (session === modalSession) simpanSnapshot(KEY_MASTER); }) : null,
    loadHarga(produkId),
    loadMedia(produkId),
    loadAkdLinks(produkId, p.tipe),
  ]);
}

// ---- Info KFA read-only di Info Dasar (source of truth = produk_kfa) ----
let currentInfoDasarKodeProduk = '';
async function loadKfaInfoForProduk(produkId, kodeProduk){
  currentInfoDasarKodeProduk = kodeProduk || '';
  const { data } = await sb.from('produk_kfa').select('kode_kfa, kode_cangkang, nama_cangkang').eq('produk_id', produkId).maybeSingle();
  if (produkId !== currentProdukId) return; // modal sudah pindah produk
  document.getElementById('f_kode_kfa').value = data?.kode_kfa || '';
  document.getElementById('f_kode_cangkang').value = data?.kode_cangkang || '';
  document.getElementById('f_nama_cangkang').value = data?.nama_cangkang || '';
}
document.getElementById('jumpToKfaLink').addEventListener('click', () => {
  closeModal();
  goView('kfa');
  const input = document.getElementById('kfaSearchBoxInput');
  input.value = currentInfoDasarKodeProduk;
  S.jumpToKfaSearch(currentInfoDasarKodeProduk);
});

// ---- Master produk lookup ----
document.getElementById('cekMasterBtn').addEventListener('click', () => {
  const kode = document.getElementById('f_kode_asli').value.trim();
  if (!kode) { showToast('Isi kode_asli dulu', true); return; }
  cekMaster(kode, false);
});
async function cekMaster(kodeAsli, silent, session){
  const msgEl = document.getElementById('masterLookupMsg');
  const fieldsEl = document.getElementById('masterFields');
  if (!silent) msgEl.innerHTML = `<div class="lookup-msg">Mencari...</div>`;
  const { data, error } = await sb.from('master_produk').select('*').eq('kode_asli', kodeAsli).maybeSingle();
  if (session !== undefined && session !== modalSession) return; // hasil basi dari modal sebelumnya
  if (error) { msgEl.innerHTML = `<div class="lookup-msg notfound">Gagal cek: ${escapeHtml(error.message)}</div>`; return; }
  fieldsEl.style.display = 'block';
  if (data) {
    masterExists = true;
    document.getElementById('m_deskripsi_vendor').value = data.deskripsi_vendor || '';
    document.getElementById('m_family').value = data.family || '';
    msgEl.innerHTML = `<div class="lookup-msg found"><i class="ti ti-check"></i> Ditemukan di master_produk, data terisi otomatis.</div>`;
  } else {
    masterExists = false;
    msgEl.innerHTML = `<div class="lookup-msg notfound"><i class="ti ti-alert-triangle"></i> Belum ada — isi field di bawah untuk buat master baru.</div>`;
  }
  if (formSnap && (session === undefined || session === modalSession)) hitungUlang(); // tombol Cek mengisi field master tanpa event ketik
  await checkGambarInstrumen();
}

// ================================================================
// GAMBAR INSTRUMEN — cek bucket 'thumbnails' by kode_asli.png, upload kalau belum ada.
// SECURITY FIX: bucket ini SEKARANG PRIVATE (dulu public buat DIBACA -- GET file
// langsung tanpa auth, bypass RLS sepenuhnya). List & upload udah dari dulu lewat
// Storage API yang kena RLS storage.objects (perlu policy select/insert/update khusus
// bucket ini, lihat catatan migrasi terpisah) -- itu gak berubah. Yang berubah: preview
// gambar (dulu <img src> langsung ke URL public deterministik) sekarang lewat
// window.PNM_getSignedUrl(), yang juga lewat RLS select policy yang sama.
// ================================================================
const GAMBAR_BUCKET = 'thumbnails';
function gambarInstrumenFilename(kodeAsli){ return `${kodeAsli}.png`; }

// SECURITY FIX: kode_asli is a free-text field the user types in the form
// above and gets used AS-IS as the object key in the shared public
// "thumbnails" bucket (with upsert:true -- silently overwrites whatever
// already has that key). Two concrete risks that used to be completely
// unguarded:
//   1. Reserved filename collision -- "thumbnails" also stores
//      TEMPLATE_THUMBNAIL_ROBUST.png, the shared template every
//      export-gambar merge is built on top of (see that page's
//      EXCLUDED_FILENAMES). Typing kode_asli = "TEMPLATE_THUMBNAIL_ROBUST"
//      here (typo or otherwise) would silently replace it for every
//      product, everyone, no warning.
//   2. "/" or ".." in kode_asli -- the bucket is a flat namespace
//      elsewhere in the app (export-gambar's file list, konversian's
//      THUMB_BASE + kode + '.png' lookups all assume one flat file per
//      kode_asli), so a key containing a path separator creates a nested
//      object other code doesn't expect and can't find by kode_asli
//      anymore, or silently shadows/splits what looks like one product
//      into two different storage objects.
// This does NOT rewrite/sanitize kode_asli itself (it's a real business
// identifier used for lookups elsewhere -- silently transforming it would
// desync the stored code from what's typed) -- it only refuses to build a
// storage key from it when unsafe, with a clear error instead of a silent
// overwrite.
const RESERVED_THUMBNAIL_KEYS = new Set(['TEMPLATE_THUMBNAIL_ROBUST']);
function thumbnailKeyError(kodeAsli){
  if (!kodeAsli) return 'kode_asli kosong.';
  if (/[\/\\]/.test(kodeAsli) || kodeAsli.includes('..')) {
    return 'kode_asli tidak boleh mengandung "/", "\\", atau "..".';
  }
  const bare = kodeAsli.replace(/\.png$/i, '').toUpperCase();
  if (RESERVED_THUMBNAIL_KEYS.has(bare)) {
    return `"${kodeAsli}" adalah nama file reserved (dipakai fitur lain) -- pilih kode_asli lain.`;
  }
  return null; // aman
}

// SECURITY/ROBUSTNESS FIX: tidak ada batas ukuran sebelum ini -- file PNG
// yang sangat besar (screenshot resolusi tinggi tanpa kompresi, dsb.) bisa
// lolos tanpa peringatan dan memperlambat/boroskan storage & bandwidth
// setiap kali thumbnail itu dimuat (export-gambar, konversian, dsb.).
const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB, cukup longgar utk PNG thumbnail

async function checkGambarInstrumen(){
  const tipe = document.getElementById('f_tipe').value;
  const kodeAsli = document.getElementById('f_kode_asli').value.trim();
  const section = document.getElementById('gambarInstrumenSection');
  const badge = document.getElementById('gambarInstrumenBadge');
  const hint = document.getElementById('gambarInstrumenHint');
  const previewWrap = document.getElementById('gambarInstrumenPreviewWrap');
  const uploadBtn = document.getElementById('gambarInstrumenUploadBtn');

  if (tipe !== 'INSTRUMENT' || !kodeAsli) { section.style.display = 'none'; return; }
  section.style.display = 'block';
  badge.className = 'status-pill neutral';
  badge.textContent = 'Mengecek...';
  hint.textContent = '';
  previewWrap.style.display = 'none';

  const keyError = thumbnailKeyError(kodeAsli);
  if (keyError) {
    badge.className = 'status-pill bad';
    badge.textContent = 'kode_asli tidak valid';
    hint.textContent = keyError;
    uploadBtn.innerHTML = '<i class="ti ti-upload"></i> Upload Gambar';
    return;
  }

  const filename = gambarInstrumenFilename(kodeAsli);
  const { data, error } = await sb.storage.from(GAMBAR_BUCKET).list('', { search: kodeAsli });
  if (error) {
    badge.className = 'status-pill bad';
    badge.textContent = 'Gagal cek bucket';
    hint.textContent = error.message;
    uploadBtn.innerHTML = '<i class="ti ti-upload"></i> Upload Gambar';
    return;
  }
  const found = (data || []).some(f => f.name === filename);
  if (found) {
    badge.className = 'status-pill ok';
    badge.innerHTML = '<i class="ti ti-check"></i> Ada di bucket';
    hint.textContent = filename;
    previewWrap.style.display = '';
    // SECURITY FIX: bucket privat -- URL public gak jalan lagi, minta signed URL
    // (sementara, lihat window.PNM_getSignedUrl di shared/supabase-client.js).
    // Cache-busting '?t=' lama gak relevan lagi (tiap signed URL sudah unik/fresh).
    try {
      document.getElementById('gambarInstrumenPreview').src = await window.PNM_getSignedUrl(GAMBAR_BUCKET, filename);
    } catch (e) {
      badge.className = 'status-pill bad';
      badge.textContent = 'Gagal buat URL preview';
      hint.textContent = e.message || String(e);
    }
    uploadBtn.innerHTML = '<i class="ti ti-refresh"></i> Ganti Gambar';
  } else {
    badge.className = 'status-pill warn';
    badge.innerHTML = '<i class="ti ti-alert-triangle"></i> Belum ada gambar';
    hint.textContent = `Bakal disimpan sebagai ${filename}`;
    uploadBtn.innerHTML = '<i class="ti ti-upload"></i> Upload Gambar';
  }
}

document.getElementById('gambarInstrumenUploadBtn').addEventListener('click', () => {
  const kodeAsli = document.getElementById('f_kode_asli').value.trim();
  if (!kodeAsli) { showToast('Isi & cek kode_asli dulu', true); return; }
  const keyError = thumbnailKeyError(kodeAsli);
  if (keyError) { showToast(keyError, true); return; }
  document.getElementById('gambarInstrumenFileInput').click();
});

document.getElementById('gambarInstrumenFileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.type !== 'image/png') { showToast('File harus format PNG', true); return; }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    showToast(`File terlalu besar (${(file.size / 1024 / 1024).toFixed(1)} MB). Maksimal ${MAX_IMAGE_SIZE_BYTES / 1024 / 1024} MB.`, true);
    return;
  }
  const kodeAsli = document.getElementById('f_kode_asli').value.trim();
  if (!kodeAsli) { showToast('Isi & cek kode_asli dulu', true); return; }
  const keyError = thumbnailKeyError(kodeAsli);
  if (keyError) { showToast(keyError, true); return; }
  const filename = gambarInstrumenFilename(kodeAsli);
  const badge = document.getElementById('gambarInstrumenBadge');
  badge.className = 'status-pill neutral';
  badge.textContent = 'Mengupload...';
  const { error } = await sb.storage.from(GAMBAR_BUCKET).upload(filename, file, { upsert: true, contentType: 'image/png' });
  if (error) { showToast('Gagal upload: ' + error.message, true); await checkGambarInstrumen(); return; }
  // File ditimpa di path yang sama -> buang signed URL yang ke-cache, kalau enggak preview
  // (dan semua halaman lain) tetap nampilin gambar lama sampai TTL 1 jam habis.
  if (typeof window.PNM_invalidateSignedUrl === 'function') window.PNM_invalidateSignedUrl(GAMBAR_BUCKET, filename);
  showToast('Gambar instrumen berhasil diupload');
  await checkGambarInstrumen();
});

document.getElementById('f_tipe').addEventListener('change', checkGambarInstrumen);

// ================================================================
// KELOLA AKD — link/unlink produk_akd, cari di tabel akd sesuai tipe
// ================================================================
const toggleAkdBoxBtn = document.getElementById('toggleAkdBoxBtn');
const akdBox = document.getElementById('akdBox');
toggleAkdBoxBtn.addEventListener('click', () => {
  akdBox.style.display = akdBox.style.display === 'none' ? 'block' : 'none';
});

async function loadAkdLinks(produkId, tipe){
  const { data, error } = await sb.from('produk_akd')
    .select('akd_id, akd:akd_id(id, no_akd, nama_akd, tipe_akd)')
    .eq('produk_id', produkId);
  if (produkId !== currentProdukId) return; // hasil basi
  if (error) { document.getElementById('akdHint').textContent = 'Gagal memuat relasi AKD: ' + error.message; return; }
  currentAkdLinks = sembunyikanAkdPlaceholder((data || []).map(r => r.akd).filter(Boolean), a => a.no_akd);
  renderAkdCurrent();
  const mapped = TIPE_TO_AKD[tipe];
  document.getElementById('akdHint').textContent = mapped
    ? `Pencarian dibatasi ke AKD tipe "${mapped}" (sesuai tipe produk "${tipe}").`
    : 'Pilih Tipe produk dulu supaya pencarian AKD terarah.';
}

function renderAkdCurrent(){
  const el = document.getElementById('akdCurrentList');
  const sealHolder = document.getElementById('akdSealHolder');
  if (sealHolder) sealHolder.innerHTML = sealHtml(null, null, currentAkdLinks.map(a => a.no_akd)); // nomor AKD = relasi yang benar-benar ada
  if (currentAkdLinks.length === 0) {
    el.innerHTML = `<div class="akd-empty">Belum ada AKD terhubung ke produk ini.</div>`;
    return;
  }
  el.innerHTML = '';
  currentAkdLinks.forEach(a => {
    const chip = document.createElement('div');
    chip.className = 'akd-chip';
    chip.innerHTML = `<span class="ac-no">${escapeHtml(a.no_akd)}</span><span class="ac-nama">${escapeHtml(a.nama_akd || '')}</span><button title="Lepas relasi"><i class="ti ti-x"></i></button>`;
    chip.querySelector('button').addEventListener('click', () => unlinkAkd(a.id));
    el.appendChild(chip);
  });
}

async function unlinkAkd(akdId){
  if (!currentProdukId) return;
  if (!guardHapus()) return;
  if (!await crudConfirm('Lepas relasi AKD ini dari produk?', { danger: true, okLabel: 'Ya, Lepas' })) return;
  const tipe = document.getElementById('f_tipe').value;
  const delRes = await sb.from('produk_akd').delete().eq('produk_id', currentProdukId).eq('akd_id', akdId).select('akd_id');
  if (delRes.error) { showToast('Gagal melepas relasi: ' + delRes.error.message, true); return; }
  if (!barisTerhapus(delRes)) {
    showToast('Relasi tidak terlepas', true, { detail: 'Akun ini tidak punya izin, atau relasinya sudah hilang.' });
    await loadAkdLinks(currentProdukId, tipe);
    return;
  }
  showToast('Relasi AKD dilepas');
  markProdukStale({ akd: true, distinct: true }); // golongan / status AKD produk bisa berubah
  await loadAkdLinks(currentProdukId, tipe);
  await refreshAkdFieldsFromDb();
}

let akdSearchTimer = null;
document.getElementById('akdSearchInput').addEventListener('input', () => {
  clearTimeout(akdSearchTimer);
  const q = document.getElementById('akdSearchInput').value.trim();
  const resEl = document.getElementById('akdResults');
  if (!q) { resEl.innerHTML = ''; return; }
  akdSearchTimer = setTimeout(async () => {
    const tipe = document.getElementById('f_tipe').value;
    const mapped = TIPE_TO_AKD[tipe];
    let query = sb.from('akd').select('id, no_akd, nama_akd, tipe_akd').or(orIlike(['no_akd', 'nama_akd'], q)).limit(15);
    if (mapped) query = query.eq('tipe_akd', mapped);
    const { data, error } = await query;
    if (error) { resEl.innerHTML = `<div class="akd-empty">Gagal mencari: ${escapeHtml(error.message)}</div>`; return; }
    if (!data || data.length === 0) { resEl.innerHTML = `<div class="akd-empty">Tidak ditemukan.</div>`; return; }
    resEl.innerHTML = '';
    data.forEach(a => {
      const row = document.createElement('div');
      row.className = 'akd-result-row';
      row.innerHTML = `<span class="ar-no">${escapeHtml(a.no_akd)}</span><span class="ar-nama">${escapeHtml(a.nama_akd || '')}</span>`;
      row.addEventListener('click', () => linkAkd(a.id, a.no_akd));
      resEl.appendChild(row);
    });
  }, 250);
});

async function linkAkd(akdId, noAkd){
  if (!currentProdukId) { showToast('Simpan produk dulu sebelum menghubungkan AKD', true); return; }
  const { error } = await sb.from('produk_akd').insert({ produk_id: currentProdukId, akd_id: akdId, is_primary: true });
  if (error) {
    if (error.code === '23505') { showToast('AKD ini sudah terhubung ke produk ini'); return; }
    showToast('Gagal menghubungkan AKD: ' + error.message, true); return;
  }
  if (!isAkdPlaceholder(noAkd)) await lepasAkdPlaceholder(currentProdukId);
  showToast('AKD terhubung');
  markProdukStale({ akd: true, distinct: true });
  document.getElementById('akdSearchInput').value = '';
  document.getElementById('akdResults').innerHTML = '';
  const tipe = document.getElementById('f_tipe').value;
  await loadAkdLinks(currentProdukId, tipe);
  await refreshAkdFieldsFromDb();
}

async function refreshAkdFieldsFromDb(){
  const { data: p, error } = await sb.from('produk').select('no_akd, masa_berlaku, golongan, status_akd').eq('id', currentProdukId).single();
  if (error || !p) return;
  document.getElementById('f_no_akd').value = p.no_akd || '';
  document.getElementById('f_masa_berlaku').value = p.masa_berlaku || '';
  document.getElementById('f_golongan').value = p.golongan || '';
  document.getElementById('akdSealHolder').innerHTML = sealHtml(p.status_akd, null, currentAkdLinks.map(a => a.no_akd));
}

// ---- Harga ----
async function loadHarga(produkId){
  const { data, error } = await sb.from('produk_harga').select('*').eq('produk_id', produkId).order('tahun', { ascending: false });
  if (produkId !== currentProdukId) return; // hasil basi
  if (error) { showToast('Gagal memuat harga: ' + error.message, true); return; }
  hargaRows = data || [];
  renderHargaTable();
}
function renderHargaTable(){
  const tbody = document.getElementById('hargaTableBody');
  renderHargaGroupInto(tbody, hargaRows, () => loadHarga(currentProdukId));
}
// EKATALOG adalah satu-satunya harga yang diinput manual -- SWASTA & UPLOAD cuma hasil rumus
// turunan (lihat upsertHargaDariEkat), jadi ditampilkan grouped per tahun: EKATALOG jadi baris
// utama yang bisa dihapus (hapus trio-nya sekaligus biar gak ada baris turunan yang jadi yatim),
// SWASTA & UPLOAD ditampilkan sebagai info read-only di bawahnya, tanpa tombol hapus sendiri.
function renderHargaGroupInto(tbody, rows, onAfterDelete){
  if (!rows || rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="color:var(--text-muted);padding:14px;">Belum ada data harga</td></tr>`;
    return;
  }
  const byTahun = new Map();
  rows.forEach(h => {
    if (!byTahun.has(h.tahun)) byTahun.set(h.tahun, {});
    byTahun.get(h.tahun)[h.jenis] = h;
  });
  const tahunList = [...byTahun.keys()].sort((a, b) => b - a);
  tbody.innerHTML = '';
  // Tabel harga set ada di luar kartu produk, jadi pasang handler salin sendiri (sekali per tbody).
  if (!modalCard.contains(tbody) && !tbody.dataset.salinBound) { tbody.dataset.salinBound = '1'; tbody.addEventListener('click', salinKlik); }
  tahunList.forEach(tahun => {
    const group = byTahun.get(tahun);
    const ekat = group.EKATALOG;
    const rp = (n) => 'Rp ' + Number(n).toLocaleString('id-ID');
    // 2026-12-10: tombol salin angka polos (tanpa titik) per harga, buat isian upload eKat. Hapus diikat lewat .perm-hapus,
    // bukan "tombol pertama di baris", karena sekarang ada tombol salin sebelum tombol hapus.
    const salinHarga = (n, label) => `<button type="button" class="salin-btn salin-btn-sm" data-salin="${angkaPolos(n)}" data-salin-label="${escapeHtml(label)}" aria-label="Salin ${escapeHtml(label)}" title="Salin angka polos, tanpa titik"><i class="ti ti-copy" aria-hidden="true"></i></button>`;
    const turunan = ['SWASTA', 'UPLOAD'].filter(j => group[j])
      .map(j => `<span class="harga-salin">${j} ${rp(group[j].harga)}${salinHarga(group[j].harga, 'Harga ' + j + ' ' + tahun)}</span>`).join('');
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${tahun}</td>
      <td>${ekat ? `<span class="harga-salin">${rp(ekat.harga)}${salinHarga(ekat.harga, 'Harga EKATALOG ' + tahun)}</span>` : '<span style="color:var(--text-muted);">— belum ada</span>'}</td>
      <td style="color:var(--text-muted);font-size:12px;">${turunan || '—'}</td>
      <td>${ekat ? `<button class="btn btn-danger-ghost btn-sm perm-hapus" title="Hapus EKATALOG, SWASTA & UPLOAD tahun ${tahun}"><i class="ti ti-trash"></i></button>` : ''}</td>
    `;
    const delBtn = tr.querySelector('.perm-hapus');
    if (delBtn) delBtn.addEventListener('click', async () => {
      if (!guardHapus()) return;
      if (!await crudConfirm(`Hapus harga tahun ${tahun} (EKATALOG, SWASTA & UPLOAD sekaligus)?`, { danger: true, okLabel: 'Ya, Hapus' })) return;
      const produkId = ekat.produk_id;
      const delRes = await sb.from('produk_harga').delete().eq('produk_id', produkId).eq('tahun', tahun).select('id');
      if (delRes.error) { showToast('Gagal hapus: ' + delRes.error.message, true); return; }
      if (!barisTerhapus(delRes)) { showToast('Tidak ada yang terhapus', true, { detail: 'Akun ini tidak punya izin, atau harganya sudah hilang.' }); onAfterDelete(); return; }
      // FIX (urgent — harga mismatch): same missing invalidation as
      // addHargaBtn above, but for delete.
      markProdukStale(); // reload list saat modal ditutup / tab Produk dibuka
      showToast('Harga tahun ' + tahun + ' dihapus');
      onAfterDelete();
    });
    tbody.appendChild(tr);
  });
}
// ---- Hitung & simpan 3 jenis harga sekaligus dari Harga EKATALOG ----
// SWASTA = EKATALOG x 1.3 ; UPLOAD = EKATALOG / 1.11 (sesuai rumus yang sudah dipakai tim)
async function upsertHargaDariEkat(produkId, tahun, hargaEkat){
  const rows = [
    { jenis: 'EKATALOG', harga: Math.round(hargaEkat) },
    { jenis: 'SWASTA', harga: Math.round(hargaEkat * 1.3) },
    { jenis: 'UPLOAD', harga: Math.round(hargaEkat / 1.11) }
  ];
  for (const r of rows) {
    const { data: existing, error: findErr } = await sb.from('produk_harga')
      .select('id').eq('produk_id', produkId).eq('tahun', tahun).eq('jenis', r.jenis).maybeSingle();
    if (findErr) { showToast('Gagal cek harga ' + r.jenis + ': ' + findErr.message, true); return false; }
    if (existing) {
      const { error } = await sb.from('produk_harga').update({ harga: r.harga }).eq('id', existing.id);
      if (error) { showToast('Gagal update harga ' + r.jenis + ': ' + error.message, true); return false; }
    } else {
      const { error } = await sb.from('produk_harga').insert({ produk_id: produkId, tahun, jenis: r.jenis, harga: r.harga });
      if (error) { showToast('Gagal tambah harga ' + r.jenis + ': ' + error.message, true); return false; }
    }
  }
  return true;
}

document.getElementById('addHargaBtn').addEventListener('click', async () => {
  if (!currentProdukId) { showToast('Simpan data produk dulu sebelum menambah harga', true); return; }
  const tahun = parseInt(document.getElementById('h_tahun').value, 10);
  const hargaEkat = parseFloat(document.getElementById('h_harga').value);
  if (!tahun || isNaN(hargaEkat)) { showToast('Lengkapi tahun dan harga EKATALOG', true); return; }
  const ok = await upsertHargaDariEkat(currentProdukId, tahun, hargaEkat);
  if (!ok) return;
  // FIX (urgent — harga mismatch): produkHargaIdSet (now also used for the
  // list-page "belum ada harga" badge, see loadProduk() above) was never
  // invalidated after adding a price, so a product could keep showing the
  // stale badge/filter result until some UNRELATED mutation happened to
  // invalidate the cache first.
  markProdukStale(); // reload list saat modal ditutup
  document.getElementById('h_tahun').value = '';
  document.getElementById('h_harga').value = '';
  showToast('Harga EKATALOG, SWASTA & UPLOAD tersimpan');
  loadHarga(currentProdukId);
});
// ---- Media ----
async function loadMedia(produkId){
  const { data, error } = await sb.from('produk_media').select('*').eq('produk_id', produkId).order('urutan', { ascending: true });
  if (produkId !== currentProdukId) return; // hasil basi
  if (error) { showToast('Gagal memuat media: ' + error.message, true); return; }
  mediaRows = data || [];
  renderMediaTable();
}
function renderMediaTable(){
  const tbody = document.getElementById('mediaTableBody');
  if (mediaRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="color:var(--text-muted);padding:14px;">Belum ada media</td></tr>`;
    return;
  }
  tbody.innerHTML = '';
  mediaRows.forEach(m => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(m.jenis)}</td>
      <td>${escapeHtml(m.judul || '—')}</td>
      <td><a class="media-link" href="${escapeHtml(m.url)}" target="_blank" rel="noopener">${escapeHtml(m.url)}</a></td>
      <td>${m.is_primary ? '<span class="badge-primary">Utama</span>' : '—'}</td>
      <td><button class="btn btn-danger-ghost btn-sm perm-hapus" data-id="${m.id}" aria-label="Hapus media" title="Hapus media"><i class="ti ti-trash"></i></button></td>
    `;
    tr.querySelector('button').addEventListener('click', () => deleteMedia(m.id));
    // SECURITY FIX: bucket 'lampiran-unit' private -> URL public di kolom url
    // gak bisa dibuka langsung. Klik link = minta signed URL dulu, baru buka.
    const lm = String(m.url || '').match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/lampiran-unit\/([^?#]+)/);
    if (lm) {
      tr.querySelector('a.media-link').addEventListener('click', async (e) => {
        e.preventDefault();
        const win = window.open('', '_blank'); // dibuka sync dulu biar gak kena popup-blocker
        try {
          let path = lm[1]; try { path = decodeURIComponent(path); } catch {}
          const signed = await window.PNM_getSignedUrl('lampiran-unit', path);
          if (win) { win.opener = null; win.location.href = signed; }
        } catch (err) {
          if (win) win.close();
          showToast('Gagal membuka lampiran: ' + (err.message || err), true);
        }
      });
    }
    tbody.appendChild(tr);
  });
}
document.getElementById('addMediaBtn').addEventListener('click', async () => {
  if (!currentProdukId) { showToast('Simpan data produk dulu sebelum menambah media', true); return; }
  const jenis = document.getElementById('md_jenis').value;
  const judul = document.getElementById('md_judul').value.trim();
  const url = document.getElementById('md_url').value.trim();
  const urutan = parseInt(document.getElementById('md_urutan').value, 10) || 1;
  const is_primary = document.getElementById('md_primary').checked;
  if (!url) { showToast('URL wajib diisi', true); return; }
  const { error } = await sb.from('produk_media').insert({ produk_id: currentProdukId, jenis, judul: judul || null, url, urutan, is_primary });
  if (error) { showToast('Gagal tambah media: ' + error.message, true); return; }
  document.getElementById('md_judul').value = '';
  document.getElementById('md_url').value = '';
  document.getElementById('md_urutan').value = 1;
  document.getElementById('md_primary').checked = false;
  showToast('Media ditambahkan');
  loadMedia(currentProdukId);
});
async function deleteMedia(id){
  if (!guardHapus()) return;
  if (!await crudConfirm('Hapus media ini?', { danger: true, okLabel: 'Ya, Hapus' })) return;
  const delRes = await sb.from('produk_media').delete().eq('id', id).select('id');
  if (delRes.error) { showToast('Gagal hapus: ' + delRes.error.message, true); return; }
  if (!barisTerhapus(delRes)) { showToast('Tidak ada yang terhapus', true, { detail: 'Akun ini tidak punya izin, atau medianya sudah hilang.' }); loadMedia(currentProdukId); return; }
  showToast('Media dihapus');
  loadMedia(currentProdukId);
}

// ---- Save produk ----
async function saveProduk(){
  // Hanya boleh dari 'add' / 'edit'. Menolak simpan dobel (tombol Simpan + dialog
  // "belum disimpan") dan simpan saat form masih memuat data.
  if (modalState === 'loading') { showToast('Data produk masih dimuat, tunggu sebentar', true); return false; }
  if (modalState !== 'add' && modalState !== 'edit') return false;
  const session = modalSession;
  const saveBtn = document.getElementById('saveBtn');
  const saveBtnOriginalHtml = saveBtn.innerHTML;
  modalGo('busy');
  saveBtn.innerHTML = '<span class="spinner"></span> Menyimpan...';
  try {
    return await saveProdukInner(session);
  } finally {
    saveBtn.innerHTML = saveBtnOriginalHtml;
    // Kalau modal sudah ditutup di tengah jalan (mis. SET baru -> closeModal()), jangan disentuh.
    if (session === modalSession && modalState === 'busy') modalGo(currentProdukId ? 'edit' : 'add');
  }
}
async function saveProdukInner(session){
  const kodeAsli = document.getElementById('f_kode_asli').value.trim();
  const kodeProduk = document.getElementById('f_kode_produk').value.trim();
  const tipe = document.getElementById('f_tipe').value;
  if (!kodeProduk || !tipe) { showToast('Kode Produk dan Tipe wajib diisi', true); return false; }
  const wasNew = !currentProdukId; // dicek sebelum currentProdukId ditimpa di bawah
  // Klasifikasi (keluarga / kategori / spesialisasi) ikut Simpan ini: isian yang belum valid menghentikan SEMUA, supaya tidak
  // ada simpan setengah jalan hanya karena keluarga salah ketik.
  if (!wasNew) {
    const cekKlas = atributUi.periksaForm();
    if (!cekKlas.ok) { showToast(cekKlas.pesan, true); return false; }
  }

  if (kodeAsli) {
    const { error: mErr } = await sb.from('master_produk').upsert({
      kode_asli: kodeAsli,
      deskripsi_vendor: document.getElementById('m_deskripsi_vendor').value || null,
      family: document.getElementById('m_family').value || null
      // manufacturer / sub_family / capital sengaja TIDAK dikirim: field-nya sudah dibuang dari form.
      // Upsert cuma menimpa kolom yang dikirim, jadi isi lama di database tetap utuh.
    }, { onConflict: 'kode_asli' });
    if (mErr) { showToast('Gagal menyimpan master_produk: ' + mErr.message, true); return false; }
  }

  // no_akd/masa_berlaku/golongan sengaja TIDAK dikirim -> field itu read-only,
  // dikontrol sepenuhnya lewat relasi produk_akd + trigger sync.
  const payload = {
    kode_asli: kodeAsli || null,
    kode_produk: kodeProduk,
    nama_produk: document.getElementById('f_nama_produk').value || null,
    tipe,
    brand: document.getElementById('f_brand').value.trim().replace(/\s+/g, ' ').toUpperCase() || null, // selalu UPPERCASE biar filter & pill gak pecah (Adler/ADLER)
    // kode_kfa/kode_cangkang/nama_cangkang SENGAJA tidak dikirim dari sini --
    // field itu read-only di Info Dasar, satu-satunya jalur tulis yang sah
    // adalah modal KFA Management (tabel produk_kfa). Trigger DB yang nyinkron
    // kode_kfa balik ke produk.kode_kfa jalan otomatis dari sana.
    berat_gram: document.getElementById('f_berat_gram').value || null,
    // status_v6 sengaja TIDAK dikirim (field dibuang dari form, tidak ada pembacanya) -> nilai lama tetap utuh.
    link_v6: document.getElementById('f_link_v6').value || null,
    spesifikasi: document.getElementById('f_spesifikasi').value || null
    // is_active sengaja TIDAK dikirim saat update: kontrolnya sudah dibuang dari form (hanya label, tidak menyaring apa pun),
    // jadi nilai lama di database tetap utuh. Produk baru diberi true seperti sebelumnya.
  };
  if (!currentProdukId) payload.is_active = true;

  let result;
  if (currentProdukId) {
    result = await sb.from('produk').update(payload).eq('id', currentProdukId).select().single();
  } else {
    result = await sb.from('produk').insert(payload).select().single();
  }
  if (result.error) { showToast('Gagal simpan produk: ' + result.error.message, true); return false; }

  if (payload.brand && !produkDistinct.brand.includes(payload.brand)) { // brand baru: langsung muncul di saran & filter tanpa nunggu cache 30 menit
    produkDistinct.brand = [...produkDistinct.brand, payload.brand].sort();
    syncBrandDatalist();
    try { sessionStorage.removeItem(PW_CACHE_PREFIX + 'distinct_filters_v2'); } catch (e) { /* abaikan */ }
  }
  // Klasifikasi: ditulis SESUDAH produk berhasil diupdate (RPC produk_atribut_manual tidak diubah). Produk baru belum punya
  // klasifikasi di form (terkunci sampai tersimpan), jadi hanya jalur edit.
  let klasHasil = { ok: true, diubah: false };
  if (!wasNew) klasHasil = await atributUi.simpanDariForm();
  if (klasHasil.ok) showToast(wasNew ? 'Produk ditambahkan' : (klasHasil.diubah ? 'Produk dan klasifikasi diperbarui' : 'Produk diperbarui'));
  else showToast('Info dasar tersimpan, klasifikasi gagal: ' + klasHasil.pesan + ' Perbaiki lalu Simpan lagi.', true);
  // Snapshot ikut bagian yang BERHASIL tersimpan (info dasar + master selalu; klasifikasi hanya bila ok). Gagal sebagian: selisih klasifikasi
  // tetap tercatat, jadi penanda "belum disimpan" dan jumlah perubahan tetap menyala untuk bagian itu saja. Produk baru: klasifikasi menyusul via openFor.
  extraDirty = false;
  formSnap = perbaruiSnapshot(formSnap, { ...ambilBagian(KEY_INTI), ...ambilBagian(KEY_MASTER) });
  if (klasHasil.ok && !wasNew) formSnap = perbaruiSnapshot(formSnap, ambilBagian(KEY_KLAS));
  hitungUlang();
  if (!klasHasil.ok) { modalDirty = true; syncDirtyBadge(); }
  renderProdukPageHead(); // header mengikuti data yang baru tersimpan
  currentProdukId = result.data.id;

  // Produk baru yang dibuat dari daftar "belum ada di database" di Composition set:
  // langsung dimasukkan ke komposisi set tsb dengan qty dari sheet.
  if (wasNew && pendingSetLink && pendingSetLink.kode === kodeProduk) {
    await linkNewProdukToSet(result.data.id, tipe);
  }

  // FIX: produk baru yang kode_produk-nya match ke tabel sync_unmatched_produk
  // (kode_produk yg kepantau di Sheet tapi belum ada di DB) sekarang langsung
  // dihapus dari sana pas produknya disimpan -- gak perlu nunggu poll/edge
  // function sync-sheet jalan lagi buat ngilangin dari daftar "Sync dari
  // Sheet". Sengaja fire-and-forget (gak di-await) biar gak nunda alur save
  // form; kalau gagal (mis. RLS) ya biarin aja, edge function tetap jadi
  // jaring pengaman di siklus poll berikutnya. loadSyncUnmatched() sendiri
  // juga udah defensif filter row yang kode_produk-nya udah ada di produk,
  // jadi walau delete ini gak sempet jalan, tab Sync tetap gak nampilin lagi.
  // SET baru yang berasal dari tab Sync: ambil komposisi dari sheet SEBELUM baris
  // sync-nya dihapus di bawah, lalu isi sekarang juga (gak nunggu polling).
  // Baca baris sync SEBELUM dihapus: komposisi (SET) + harga_ekat/tahun (non-SET).
  // BUG LAMA: baris ini dihapus tanpa pernah membaca harga_ekat, jadi produk yang ditambah
  // manual dari tab Sync punya link tapi tidak punya harga sama sekali di produk_harga.
  let seedKomposisi = null;
  let hargaSyncGagal = false;
  let syncRowAda = false;
  if (wasNew) {
    const { data: syncRow } = await sb.from('sync_unmatched_produk').select('komposisi, harga_ekat, tahun, payload').eq('kode_produk', kodeProduk).maybeSingle();
    syncRowAda = !!syncRow;
    if (tipe === 'SET') {
      seedKomposisi = Array.isArray(syncRow?.komposisi) ? syncRow.komposisi : null;
    } else if (syncRow && S.syncHargaOf && S.syncHargaOf(syncRow) > 0) {
      // bulk_upsert_harga: hitung EKATALOG + SWASTA (x1.3) + UPLOAD (/1.11) sekaligus, sama seperti Bulk Harga.
      const { error: hErr } = await sb.rpc('bulk_upsert_harga', { p_items: [{
        produk_id: result.data.id,
        tahun: Number(syncRow.tahun) || new Date().getFullYear(),
        harga_ekat: S.syncHargaOf(syncRow)
      }] });
      if (hErr) { hargaSyncGagal = true; showToast('Produk tersimpan, tapi harga dari sheet gagal ditulis: ' + hErr.message + ' (isi lewat tab Harga / Bulk Harga)', true); }
      else showToast('Harga E-KAT dari sheet ikut ditulis');
    }
  }

  // Kalau harga gagal ditulis, baris sync SENGAJA dibiarkan: loadSyncUnmatched() akan mencoba backfill lagi.
  if (wasNew && syncRowAda && !hargaSyncGagal) {
    sb.from('sync_unmatched_produk').delete().eq('kode_produk', kodeProduk)
      .then(({ error: delErr }) => { if (delErr) console.warn('Gagal bersihin sync_unmatched_produk:', delErr.message); });
  }

  // Daftar tab Sync di memori ikut dibersihkan SEKARANG (tidak menunggu tab dibuka ulang). Dijalankan walau
  // harga gagal ditulis: produknya sudah ada, jadi tombol Tambah tidak boleh tampil lagi; baris di database
  // sengaja dibiarkan dan loadSyncUnmatched() akan membackfill harganya saat tab dibuka.
  if (wasNew && S.dropSyncRow) S.dropSyncRow(kodeProduk);

  // SET baru: Info Dasar-nya cukup disimpan di sini, sisanya (komposisi/harga/AKD)
  // dikelola penuh di Set Management -- langsung lempar ke sana, gak usah nampilin
  // tab Harga/AKD generic di modal ini (bakal langsung dikunci ulang lain kali dibuka
  // lewat monkey-patch openEdit di bagian SET Management di bawah).
  if (wasNew && tipe === 'SET') {
    if (seedKomposisi && seedKomposisi.length) await seedSetKomposisi(currentProdukId, seedKomposisi);
    closeModal();
    invalidateProdukStackCache();
    loadProduk();
    refreshProdukFilterCounts(true);
    goToSetDetail(currentProdukId);
    return true;
  }

  if (session !== modalSession) {
    // Modal sudah ditutup selagi simpan berjalan: data tetap tersimpan, cukup segarkan daftar.
    invalidateProdukStackCache();
    loadProduk();
    refreshProdukFilterCounts(true);
    return true;
  }
  setProdTabsLocked(false);
  document.getElementById('saveBtn').innerHTML = '<i class="ti ti-check"></i> Simpan';
  kunciIdentitas(true); // sudah tersimpan: sejak ini kode & tipe terkunci
  if (modalMode === 'embed') refreshSetHeader(); // judul set di atas tab ikut berubah
  tampilkanHapus(true);
  toggleAkdBoxBtn.style.display = 'inline-flex';
  document.getElementById('akdHint').textContent = '';
  modalTitle.textContent = 'Edit Produk';
  modalSub.textContent = 'Kode: ' + result.data.kode_produk;
  renderProdukPageHead(); // baris di atas menimpa judul dengan 'Edit Produk'; kartu identitas mengembalikannya ke nama produk
  if (wasNew) atributUi.openFor(currentProdukId, tipe).then(() => { if (session === modalSession) simpanSnapshot(KEY_KLAS); }).catch(() => {}); // produk baru sudah punya id: bagian Klasifikasi terbuka
  await loadHarga(currentProdukId);
  await loadMedia(currentProdukId);
  await loadAkdLinks(currentProdukId, tipe);
  invalidateProdukStackCache();
  loadProduk();
  refreshProdukFilterCounts(true);
  refreshVerifiedRow();
  return true;
}
document.getElementById('saveBtn').addEventListener('click', saveProduk);

// ================================================================
// SET MANAGEMENT
// ================================================================
let currentSetId = null;
let currentSetKode = '';
// Diisi saat user klik "Tambah ke set" di daftar instrumen yang belum ada (compMissing).
// openAdd() mereset ini ke null di awal, jadi hanya berlaku untuk modal yang dibuka dari tombol itu.
let pendingSetLink = null; // { setId, kode, qty }
let compRows = [];
let setHargaAcuan = null; // { ekat, tahun } harga EKATALOG terbaru set yang dibuka; dasar diskon di kalkulator nego
let lastAddedItemRowId = null;

// Detail set punya URL sendiri: /crud-produk/set/<uuid> (UUID produk, bukan kode yang urut -> tidak bisa
// ditebak; lihat route-params.js). Layar pindah seketika, lalu URL + sorotan sidebar disinkronkan lewat
// router (pnm:navigate). Router memverifikasi set-nya ada (resolveRoute) lalu memanggil setSubroute('set', id)
// -> showSetDetail() yang melihat detail itu SUDAH terbuka dan tidak memuat ulang.
// Dulu: switchView('set') langsung -> URL tetap /crud-produk/produk, sidebar tidak tahu apa-apa.
function setDetailOpen(){
  const d = document.getElementById('setDetailWrap');
  return !!d && d.style.display === 'block';
}

// Tampilkan detail set `id`. Urutannya sengaja: openSetDetail() dulu (bagian sinkronnya langsung
// menampilkan panel detail), baru switchView('set') -- switchView memuat daftar set HANYA kalau panel
// detail sedang tertutup, jadi daftar tidak ikut diunduh sia-sia.
function showSetDetail(id, kode){
  if (!(setDetailOpen() && currentSetId === id)) openSetDetail(id, kode);
  switchView('set');
}

function closeSetDetail(){
  document.getElementById('setDetailWrap').style.display = 'none';
  document.getElementById('setListWrap').style.display = 'block';
  loadSetList();
}

// Dari URL (refresh, link dibagikan, Back/Forward): `token` = produk.url_token. resolveRoute() sudah
// memverifikasi token ini milik SET yang ada dan menyimpan { id, kode, token } di `resolvedSet`; query
// ulang hanya kalau cache itu tidak cocok.
async function openSetFromRoute(token){
  let hit = (resolvedSet && resolvedSet.token === token) ? resolvedSet : null;
  if (!hit) {
    const { data: p, error } = await sb.from('produk').select('id, kode_produk').eq('url_token', token).eq('tipe', 'SET').maybeSingle();
    if (error || !p) { showToast('Gagal membuka set', true); return; }
    hit = { id: p.id, kode: p.kode_produk, token };
  }
  showSetDetail(hit.id, hit.kode);
}

// URL detail memakai produk.url_token (UUID acak), BUKAN produk.id (angka urut -> /set/1, /set/2, ... gampang
// ditebak) dan bukan kode_produk (U01, U02, ... juga urut). Lihat route-params.js + migrasi url_token.
// `kodeHint` (opsional): kalau pemanggil sudah tahu kodenya (mis. baris daftar set), detail tampil seketika
// tanpa menunggu query token; query-nya cuma buat URL. Tanpa hint, detail tampil setelah query selesai.
async function goToSetDetail(produkId, kodeHint){
  if (kodeHint) showSetDetail(produkId, kodeHint);
  let { data: p, error } = await sb.from('produk').select('id, kode_produk, url_token').eq('id', produkId).single();
  if (error && /url_token/i.test(error.message || '')) {
    // Kolom url_token belum ada di DB (migrasi belum dijalankan): detail tetap terbuka seperti dulu, hanya URL-nya tidak ikut.
    ({ data: p, error } = await sb.from('produk').select('id, kode_produk').eq('id', produkId).single());
  }
  if (error || !p) { if (!kodeHint) showToast('Gagal membuka set', true); return; }
  if (!kodeHint) showSetDetail(p.id, p.kode_produk);
  if (p.url_token) routeTo('/crud-produk/set/' + encodeURIComponent(p.url_token));
}

_setRoute = { show: showSetDetail, open: openSetFromRoute, close: closeSetDetail, isOpen: setDetailOpen };

document.getElementById('addSetBtn').addEventListener('click', () => {
  openAdd();
  document.getElementById('f_tipe').value = 'SET';
});

let setListPage = 1;
let setListQuery = '';   // kata kunci pencarian Set Management (kode / nama set)
let setListReq = 0;      // penanda request terbaru, supaya hasil lama yang telat tiba tidak menimpa
const SET_LIST_PAGE_SIZE = 30;

async function loadSetList(page){
  setListPage = page || setListPage || 1;
  const wrap = document.getElementById('setListBody');
  wrap.innerHTML = '<div style="color:var(--text-muted);padding:14px;">Memuat...</div>';
  const from = (setListPage - 1) * SET_LIST_PAGE_SIZE;
  const to = from + SET_LIST_PAGE_SIZE - 1;
  // PERF: view produk_set_ringkasan menghitung agregat SEMUA set dulu (~1,3 dtk, ~14 rb lookup
  // ke produk) baru di-LIMIT 30. Sekarang: ambil 30 id set halaman ini dari tabel produk (indeks
  // tipe), lalu minta view HANYA untuk id itu (filter set_id di-push ke dalam agregat). Kalau
  // jalur cepat gagal, jatuh ke query lama.
  let data = null, error = null, count = 0;
  const my = ++setListReq;
  // Karakter yang punya arti khusus di filter .or() PostgREST dibuang dari kata kunci.
  const q = (setListQuery || '').replace(/[,()%*\\]/g, ' ').trim();
  const orFilter = q ? `kode_produk.ilike.%${q}%,nama_produk.ilike.%${q}%` : '';
  let idQ = sb.from('produk').select('id', { count: 'exact' }).eq('tipe', 'SET');
  if (orFilter) idQ = idQ.or(orFilter);
  const idRes = await idQ.order('kode_produk').range(from, to);
  if (!idRes.error) {
    const ids = (idRes.data || []).map(r => r.id);
    if (!ids.length) { data = []; count = idRes.count || 0; }
    else {
      const sumRes = await sb.from('produk_set_ringkasan').select('*').in('set_id', ids);
      if (!sumRes.error) {
        const byId = new Map((sumRes.data || []).map(r => [r.set_id, r]));
        data = ids.map(id => byId.get(id)).filter(Boolean);
        count = idRes.count || 0;
      }
    }
  }
  if (data === null) {
    let fbQ = sb.from('produk_set_ringkasan').select('*', { count: 'exact' });
    if (orFilter) fbQ = fbQ.or(orFilter);
    ({ data, error, count } = await fbQ.order('kode_produk').range(from, to));
  }
  if (my !== setListReq) return; // sudah ada pencarian/halaman yang lebih baru
  if (error) { wrap.innerHTML = `<div style="color:var(--rust);padding:14px;">Gagal memuat: ${escapeHtml(error.message)}</div>`; return; }
  const total = count || 0;
  document.getElementById('setListCount').textContent = q ? `${total} set cocok dengan "${q}"` : `${total} set produk`;
  renderPgBar(document.getElementById('setListPagination'), {
    page: setListPage, pageSize: SET_LIST_PAGE_SIZE, total,
    onPageChange: (p) => loadSetList(p)
  });
  if (!data || data.length === 0) {
    wrap.innerHTML = q
      ? `<div class="sl-state">Tidak ada set yang cocok dengan "${escapeHtml(q)}". Coba sebagian kode atau nama set.</div>`
      : '<div class="sl-state">Belum ada produk tipe SET. Klik Set Baru untuk membuat yang pertama.</div>';
    return;
  }

  // FIX (urgent — same row-limit truncation bug as loadProduk() above, see
  // its comment): was a raw .select('produk_id').in('produk_id', ...) query
  // vulnerable to PostgREST's default ~1000-row cap once enough sets on a
  // page have real price history. Switched to the same cached, RPC-backed
  // produkHargaIdSet.
  copyKit.invalidate();
  const [hargaExistIds] = await Promise.all([fetchHargaExistForIds(data.map(s => s.set_id)), copyKit.loadExtra(data.map(s => s.set_id))]);

  wrap.innerHTML = '';
  data.forEach(s => {
    const noHarga = !hargaExistIds.has(s.set_id);
    const noItem = !(s.jumlah_jenis_item > 0); // set kosong (belum ada komposisi) — sama pentingnya kayak belum ada harga
    const row = document.createElement('div');
    row.className = 'set-list-row' + ((noHarga || noItem) ? ' row-attention' : '');
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.innerHTML = `
      <span class="sl-kode"><span>${escapeHtml(s.kode_produk)}</span></span>
      <span class="sl-nama">${escapeHtml(s.nama_produk || '—')}</span>
      <span class="num">${noItem ? '<span class="sl-warn">Kosong</span>' : s.jumlah_jenis_item}</span>
      <span class="num">${noItem ? '<span class="sl-dash">–</span>' : (s.total_qty || 0)}</span>
      <span>${noHarga ? '<span class="sl-warn">Belum ada</span>' : 'Ada'}</span>
      ${sealHtml(s.status_akd, s.set_id)}
    `;
    const openRow = () => goToSetDetail(s.set_id, s.kode_produk); // lewat goToSetDetail: URL + sidebar ikut (bukan openSetDetail langsung)
    row.addEventListener('click', openRow);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRow(); } });
    wrap.appendChild(row);
  });
}

(function wireSetSearch(){
  const inp = document.getElementById('setSearchInput');
  if (!inp) return;
  let t = null;
  inp.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { setListQuery = inp.value; loadSetList(1); }, 300);
  });
})();

// Kembali ke daftar: lewat router (URL jadi /crud-produk/set, sidebar tetap "Set Management", dan tombol
// Back browser jujur). Router lalu memanggil setSubroute('set') -> closeSetDetail(). Kalau URL sudah
// /crud-produk/set (routeTo false), tutup langsung.
document.getElementById('setBackBtn').addEventListener('click', () => {
  if (!routeTo('/crud-produk/set')) closeSetDetail();
});

async function openSetDetail(setId, kodeProduk){
  // Form Info dasar set lain masih terbuka (mis. pindah set lewat Ctrl+K): jangan biarkan tampil di tab set yang baru.
  if (embedTerbuka() && currentProdukId !== setId) {
    if (modalDirty && !(await crudConfirm('Perubahan Info dasar set sebelumnya belum disimpan dan akan dibuang. Lanjut?', { danger: true, okLabel: 'Buang & Lanjut' }))) return;
    closeModal();
  }
  currentSetId = setId;
  currentSetKode = kodeProduk;
  // Kalkulator nego: buang acuan & total komponen milik set sebelumnya (angka input tetap, user mungkin lagi membandingkan).
  setHargaAcuan = null; kalkCtl.resetKomponen(); kalkCtl.refresh();
  document.getElementById('setListWrap').style.display = 'none';
  document.getElementById('setDetailWrap').style.display = 'block';
  switchSetTab('composition');
  await Promise.all([refreshSetHeader(), loadComposition(), loadSetHarga(), loadSetAkd(), loadSetHistory()]);
}

// Logo + garis aksen brand di header Set Detail. Kartu identitas di tab Info dasar dimatikan (mode embed), jadi header ini yang membawanya.
function renderSetBrandHead(brand){
  const head = document.getElementById('setDetailHead');
  const logoEl = document.getElementById('setBrandLogo');
  if (!head || !logoEl) return;
  const nama = String(brand || '').trim().toUpperCase();
  const brandKey = kunciBrand(brand);
  if (brandKey) head.dataset.brand = brandKey; else delete head.dataset.brand;
  const logo = logoBrand(brand);
  logoEl.hidden = !logo;
  logoEl.classList.toggle('is-warna', !!(logo && logo.warna));
  if (logo) {
    logoEl.firstElementChild.style.cssText = '--logo:url(' + logo.src + ');--ar:' + logo.ratio + ';--h:' + logo.h + 'px';
    logoEl.setAttribute('role', 'img');
    logoEl.setAttribute('aria-label', nama);
  } else {
    logoEl.removeAttribute('role'); logoEl.removeAttribute('aria-label');
  }
}

async function refreshSetHeader(){
  // PERF: 3 query ini saling independen -> jalan paralel.
  const [{ data: p }, { data: ring }, { data: hargaRow }] = await Promise.all([
    sb.from('produk').select('*').eq('id', currentSetId).single(),
    sb.from('produk_set_ringkasan').select('*').eq('set_id', currentSetId).maybeSingle(),
    sb.from('produk_harga').select('harga, jenis, tahun').eq('produk_id', currentSetId)
      .eq('jenis', 'EKATALOG').order('tahun', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!p) return;
  document.getElementById('setDetailNama').textContent = p.nama_produk || p.kode_produk;
  document.getElementById('setDetailKode').textContent = p.kode_produk;
  renderSetBrandHead(p.brand);
  copyKit.invalidate();
  await copyKit.loadExtra([currentSetId]);
  document.getElementById('setDetailSeal').innerHTML = sealHtml(p.status_akd, currentSetId);

  document.getElementById('setDetailJumlahItem').textContent = ring?.jumlah_jenis_item || 0;
  document.getElementById('setDetailQty').textContent = ring?.total_qty || 0;

  // EKATALOG adalah source of truth harga -- SWASTA & UPLOAD cuma hasil rumus turunan
  // (lihat upsertHargaDariEkat), jadi subtitle set harus selalu ambil baris EKATALOG,
  // bukan baris pertama apa pun yang kebetulan muncul duluan di urutan tahun.
  document.getElementById('setDetailHarga').textContent = hargaRow ? `Rp ${Number(hargaRow.harga).toLocaleString('id-ID')} (${hargaRow.jenis} ${hargaRow.tahun})` : 'Belum ada harga';
}


// ---- Tabs ----
document.querySelectorAll('.set-tab').forEach(btn => {
  btn.addEventListener('click', () => switchSetTab(btn.dataset.tab));
});
function switchSetTab(tab){
  document.querySelectorAll('.set-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.set-tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab));
  // Info dasar dimuat saat tabnya dibuka. Pindah ke tab lain TIDAK menutup form: isian yang belum disimpan tetap ada waktu kembali.
  if (tab === 'info' && currentSetId && !(embedTerbuka() && currentProdukId === currentSetId)) openEdit(currentSetId, { mode: 'embed' });
}

// ---- Composition ----
async function loadComposition(){
  const { data, error } = await sb.from('produk_set_item')
    .select('id, qty, produk_id, item:produk_id(id, kode_produk, nama_produk, berat_gram)')
    .eq('set_id', currentSetId);
  if (error) { document.getElementById('compList').innerHTML = `<div style="color:var(--rust);">Gagal memuat: ${escapeHtml(error.message)}</div>`; return; }
  compRows = (data || []).sort((a,b) => (a.item?.nama_produk || '').localeCompare(b.item?.nama_produk || ''));
  renderComposition();
  loadCompMissing(); // sengaja tidak di-await: jangan nahan render komposisi
}

// ---- Instrumen yang dibutuhkan set ini (dari sheet RINCIAN SET) tapi belum ada di tabel produk ----
// Sumber: sync_unmatched_produk, diisi edge function sync-sheet (dibutuhkan_oleh / kebutuhan_set).
async function loadCompMissing(){
  const wrap = document.getElementById('compMissing');
  if (!wrap) return;
  const forSetId = currentSetId, forKode = currentSetKode;
  if (!forSetId || !forKode) { wrap.innerHTML = ''; return; }

  const { data, error } = await sb.from('sync_unmatched_produk')
    .select('kode_produk, deskripsi, kebutuhan_set')
    .contains('dibutuhkan_oleh', [forKode]);
  if (forSetId !== currentSetId) return; // user pindah set selagi query jalan
  if (error || !data || !data.length) { wrap.innerHTML = ''; return; }

  // Defensif (sama seperti tab Sync): kalau produknya ternyata sudah ada, jangan ditampilkan.
  const { data: sudahAda } = await sb.from('produk').select('kode_produk').in('kode_produk', data.map(r => r.kode_produk));
  if (forSetId !== currentSetId) return;
  const sudahAdaSet = new Set((sudahAda || []).map(p => p.kode_produk));
  const rows = data.filter(r => !sudahAdaSet.has(r.kode_produk)).sort((a, b) => a.kode_produk.localeCompare(b.kode_produk));
  if (!rows.length) { wrap.innerHTML = ''; return; }

  wrap.innerHTML = `
    <div class="sec-label" style="margin-top:18px;">Belum ada di database (${rows.length})</div>
    <div class="akd-hint" style="margin-bottom:8px;"><i class="ti ti-alert-triangle"></i> Instrumen ini ada di rincian set di sheet, tapi belum terdaftar sebagai produk. Tambah sekalian ke database dan ke komposisi set ini?</div>
    <div id="compMissingRows"></div>`;
  const list = document.getElementById('compMissingRows');
  rows.forEach(r => {
    const qty = (r.kebutuhan_set || []).find(e => e.kode_set === forKode)?.qty || 1;
    const div = document.createElement('div');
    div.className = 'akd-result-row';
    div.style.cursor = 'default';
    div.innerHTML = `
      <span class="ar-no">${escapeHtml(r.kode_produk)}</span>
      <span class="ar-nama">${escapeHtml(r.deskripsi || '—')}</span>
      <span class="tipe-chip">qty ${qty}</span>
      <button class="btn btn-sm btn-accent" style="margin-left:auto;"><i class="ti ti-plus"></i> Tambah ke set</button>`;
    div.querySelector('button').addEventListener('click', () => {
      openAdd({ kode_produk: r.kode_produk, nama_produk: r.deskripsi });
      pendingSetLink = { setId: forSetId, kode: r.kode_produk, qty };
    });
    list.appendChild(div);
  });
}

// Isi komposisi SET yang baru dibuat dari data sheet (sync_unmatched_produk.komposisi).
// Cuma komponen yang SUDAH ada di tabel produk dan bukan SET yang dimasukkan; sisanya
// muncul di blok "Belum ada di database" di halaman Composition. Mode 'gabung' = aman.
async function seedSetKomposisi(setId, komposisi){
  const kodes = [...new Set(komposisi.map(k => k.kode_produk))];
  const idByKode = new Map();
  for (let i = 0; i < kodes.length; i += 200) {
    const { data } = await sb.from('produk').select('id, kode_produk, tipe').in('kode_produk', kodes.slice(i, i + 200));
    (data || []).forEach(p => { if (p.tipe !== 'SET') idByKode.set(p.kode_produk, p.id); });
  }
  const items = komposisi.filter(k => idByKode.has(k.kode_produk)).map(k => ({ produk_id: idByKode.get(k.kode_produk), qty: k.qty || 1 }));
  const belum = komposisi.length - items.length;
  if (items.length) {
    const { error } = await sb.rpc('save_set_composisi', { p_set_id: setId, p_items: items, p_mode: 'gabung' });
    if (error) { showToast('Set dibuat, tapi gagal mengisi komposisi dari sheet: ' + error.message, true); return; }
  }
  showToast(`Komposisi dari sheet: ${items.length} item masuk` + (belum ? `, ${belum} belum ada di database` : ''));
}

// Dipanggil dari saveProdukInner() untuk produk baru yang berasal dari compMissing.
async function linkNewProdukToSet(newProdukId, tipe){
  const link = pendingSetLink;
  pendingSetLink = null;
  if (!link) return;
  if (tipe === 'SET') {
    showToast('Produk tersimpan, tapi tidak masuk komposisi', 'warning', { detail: 'Produk bertipe SET tidak boleh menjadi isi set lain.' });
    return;
  }
  const { error } = await sb.from('produk_set_item').insert({ set_id: link.setId, produk_id: newProdukId, qty: link.qty });
  if (error && error.code !== '23505') {
    showToast('Produk tersimpan, tapi gagal masuk komposisi set: ' + error.message, true);
    return;
  }
  showToast(`Produk ditambahkan ke komposisi set (qty ${link.qty})`);
  if (currentSetId === link.setId) { await loadComposition(); await refreshSetHeader(); }
}
function renderComposition(){
  const wrap = document.getElementById('compList');
  document.getElementById('compJumlahJenis').textContent = compRows.length;
  const totalQty = compRows.reduce((s,r) => s + (r.qty || 0), 0);
  document.getElementById('compTotalQty').textContent = totalQty;
  const estBerat = compRows.reduce((s,r) => s + ((r.item?.berat_gram || 0) * (r.qty || 0)), 0);
  document.getElementById('compEstBerat').textContent = estBerat.toLocaleString('id-ID') + ' g';

  if (compRows.length === 0) { wrap.innerHTML = '<div class="akd-empty">Belum ada item di set ini.</div>'; return; }
  wrap.innerHTML = '';
  compRows.forEach(r => {
    const row = document.createElement('div');
    row.className = 'comp-row';
    row.dataset.rowId = r.id;
    row.innerHTML = `
      <span class="cr-kode">${escapeHtml(r.item?.kode_produk || '—')}</span>
      <span class="cr-nama" data-id="${r.item?.id}">${escapeHtml(r.item?.nama_produk || '—')}</span>
      <input type="number" class="cr-qty" value="${r.qty}" min="1" data-item-row="${r.id}"/>
      <span class="cr-saved-tag" style="display:none;font-size:10.5px;color:var(--teal-ok-text);"><i class="ti ti-check"></i></span>
      <button class="cr-del" data-item-row="${r.id}" title="Hapus item ini">×</button>
    `;
    row.querySelector('.cr-nama').addEventListener('click', () => { if (r.item?.id) openEdit(r.item.id); });
    const qtyInput = row.querySelector('.cr-qty');
    const savedTag = row.querySelector('.cr-saved-tag');
    let lastValue = r.qty;
    let qtyDebounceTimer = null;

    async function commitQty(fromDebounce){
      const val = parseInt(qtyInput.value, 10);
      if (!val || val < 1) {
        if (!fromDebounce) {
          if (await crudConfirm('Qty kosong/0 — hapus item ini dari set?', { danger: true, okLabel: 'Ya, Hapus' })) { deleteCompItem(r.id); }
          else { qtyInput.value = lastValue; }
        }
        return;
      }
      if (val === lastValue) return;
      const { error } = await sb.from('produk_set_item').update({ qty: val }).eq('id', r.id);
      if (error) { showToast('Gagal update qty: ' + error.message, true); qtyInput.value = lastValue; return; }
      lastValue = val;
      r.qty = val;
      markProdukStale(); // stok / ringkasan set di list Produk
      qtyInput.classList.add('saved');
      savedTag.style.display = 'inline';
      setTimeout(() => { qtyInput.classList.remove('saved'); savedTag.style.display = 'none'; }, 1200);
      document.getElementById('compTotalQty').textContent = compRows.reduce((s,x) => s + (x.qty || 0), 0);
      document.getElementById('compEstBerat').textContent = compRows.reduce((s,x) => s + ((x.item?.berat_gram || 0) * (x.qty || 0)), 0).toLocaleString('id-ID') + ' g';
      refreshSetHeader();
    }
    // autosave debounced tiap ketik (jaring pengaman kalau user pindah halaman tanpa blur)
    qtyInput.addEventListener('input', () => {
      clearTimeout(qtyDebounceTimer);
      qtyDebounceTimer = setTimeout(() => commitQty(true), 700);
    });
    qtyInput.addEventListener('blur', () => { clearTimeout(qtyDebounceTimer); commitQty(false); });
    qtyInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { clearTimeout(qtyDebounceTimer); qtyInput.blur(); }
      if (e.key === 'Escape') { clearTimeout(qtyDebounceTimer); qtyInput.value = lastValue; qtyInput.blur(); }
    });
    row.querySelector('.cr-del').addEventListener('click', async () => {
      if (await crudConfirm('Hapus item ini dari set?', { danger: true, okLabel: 'Ya, Hapus' })) deleteCompItem(r.id);
    });
    wrap.appendChild(row);
  });

  if (lastAddedItemRowId) {
    const el = wrap.querySelector(`[data-row-id="${lastAddedItemRowId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.style.transition = 'background .3s ease';
      el.style.background = 'var(--teal-ok-bg)';
      setTimeout(() => { el.style.background = ''; }, 1500);
    }
    lastAddedItemRowId = null;
  }
}
async function deleteCompItem(rowId){
  if (!guardHapus()) return;
  const delRes = await sb.from('produk_set_item').delete().eq('id', rowId).select('id');
  if (delRes.error) { showToast('Gagal hapus item: ' + delRes.error.message, true); return; }
  if (!barisTerhapus(delRes)) {
    showToast('Item tidak terhapus', true, { detail: 'Akun ini tidak punya izin, atau item sudah hilang.' });
    await loadComposition();
    return;
  }
  showToast('Item dihapus dari set');
  markProdukStale();
  await loadComposition();
  await refreshSetHeader();
}

let compSearchTimer = null;
let compSearchCtl = null; // batalkan request lama di jaringan
let compSearchSeq = 0;    // respons lambat dari ketikan lama TIDAK boleh menimpa hasil yang lebih baru
document.getElementById('compSearchInput').addEventListener('input', () => {
  clearTimeout(compSearchTimer);
  const q = document.getElementById('compSearchInput').value.trim();
  const resEl = document.getElementById('compSearchResults');
  compSearchSeq++;
  if (compSearchCtl) { compSearchCtl.abort(); compSearchCtl = null; }
  if (!q) { resEl.innerHTML = ''; return; }
  // RPC mengabaikan token < 2 karakter tapi tetap kerja keras lalu balikin kosong.
  if (q.length < 2) { resEl.innerHTML = '<div class="akd-empty">Ketik minimal 2 karakter...</div>'; return; }
  const mySeq = compSearchSeq;
  compSearchTimer = setTimeout(async () => {
    compSearchCtl = new AbortController();
    const { data, error } = await sb.rpc('search_produk_dengan_harga', { q, p_tipe: null, only_akd: false, only_kfa: false }).abortSignal(compSearchCtl.signal);
    if (mySeq !== compSearchSeq) return;
    if (error) { resEl.innerHTML = `<div class="akd-empty">Gagal mencari: ${escapeHtml(error.message)}</div>`; return; }
    const filtered = (data || []).filter(r => r.tipe !== 'SET').slice(0, 10);
    if (filtered.length === 0) { resEl.innerHTML = '<div class="akd-empty">Tidak ditemukan (SET tidak bisa jadi isi set lain).</div>'; return; }
    resEl.innerHTML = '';
    filtered.forEach(r => {
      const row = document.createElement('div');
      row.className = 'akd-result-row';
      row.innerHTML = `<span class="ar-no">${escapeHtml(r.kode_produk)}</span><span class="ar-nama">${escapeHtml(r.nama_produk || '')}</span><span class="tipe-chip">${escapeHtml(r.tipe)}</span>`;
      row.addEventListener('click', () => addCompItem(r.kode_produk));
      resEl.appendChild(row);
    });
  }, 250);
});
async function addCompItem(kodeProduk){
  const { data: item, error: itemErr } = await sb.from('produk').select('id').eq('kode_produk', kodeProduk).single();
  if (itemErr || !item) { showToast('Gagal menemukan produk', true); return; }
  const { data: inserted, error } = await sb.from('produk_set_item').insert({ set_id: currentSetId, produk_id: item.id, qty: 1 }).select('id').single();
  if (error) {
    if (error.code === '23505') { showToast('Item ini sudah ada di set'); return; }
    showToast('Gagal tambah item: ' + error.message, true); return;
  }
  showToast('Item ditambahkan (qty default 1) — atur angkanya di daftar kalau perlu');
  markProdukStale();
  compSearchSeq++; if (compSearchCtl) { compSearchCtl.abort(); compSearchCtl = null; }
  document.getElementById('compSearchInput').value = '';
  document.getElementById('compSearchResults').innerHTML = '';
  lastAddedItemRowId = inserted?.id ?? null;
  await loadComposition();
  await refreshSetHeader();
}

// ---- Paste Rincian Set (dipindah dari Bulk Edit -- sekarang scoped ke SET yang lagi
// dibuka, bukan lintas-set lagi. Terima format 5-kolom apa adanya dari sheet Rincian Set
// (kode_set/nama_set diabaikan) ATAU format ringkas 2-kolom kode_item + qty. ----
let compPasteRows = [];
function parseSetKompLine(cols){
  if (cols.length >= 5) return { kodeItem: cols[2], namaItem: cols[3], qtyStr: cols[4] };
  if (cols.length >= 2) return { kodeItem: cols[0], namaItem: '', qtyStr: cols[1] };
  return { kodeItem: cols[0] || '', namaItem: '', qtyStr: '' };
}
document.getElementById('compPastePreviewBtn').addEventListener('click', async () => {
  const lines = S.parsePasteLines(document.getElementById('compPasteArea').value);
  if (lines.length === 0) { showToast('Belum ada data yang di-paste', true); return; }
  const kodeItemList = [...new Set(lines.map(l => parseSetKompLine(l).kodeItem).filter(Boolean))];
  const { data: produkRows, error } = await sb.from('produk').select('id, kode_produk, nama_produk, tipe').in('kode_produk', kodeItemList);
  if (error) { showToast('Gagal cek produk: ' + error.message, true); return; }
  const byKode = Object.fromEntries((produkRows || []).map(p => [p.kode_produk, p]));

  compPasteRows = lines.map(l => {
    const { kodeItem, namaItem, qtyStr } = parseSetKompLine(l);
    const qty = parseInt(qtyStr, 10);
    const itemProduk = byKode[kodeItem];
    let status = 'ok', msg = 'Siap diproses';
    if (!kodeItem) { status = 'err'; msg = 'Kode item kosong'; }
    else if (!itemProduk) { status = 'err'; msg = 'Kode item tidak ditemukan'; }
    else if (itemProduk.id === currentSetId) { status = 'err'; msg = 'Item gak boleh set ini sendiri'; }
    else if (itemProduk.tipe === 'SET') { status = 'err'; msg = 'Item tidak boleh SET (nested)'; }
    else if (!qty || qty < 1) { status = 'err'; msg = 'Qty tidak valid'; }
    return { kodeItem, namaItem, qty, itemProduk, status, msg };
  });

  renderCompPastePreview();
});
function renderCompPastePreview(){
  const wrap = document.getElementById('compPastePreviewWrap');
  const body = document.getElementById('compPastePreviewBody');
  const summary = document.getElementById('compPasteSummary');
  const okCount = compPasteRows.filter(r => r.status === 'ok').length;
  const errCount = compPasteRows.length - okCount;
  summary.innerHTML = `<span class="ok">${okCount} baris siap diproses</span>${errCount ? `<span class="warn">${errCount} baris bermasalah (tidak ikut diproses)</span>` : ''}`;
  wrap.style.display = 'block';
  body.innerHTML = '';
  compPasteRows.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="kode-cell">${escapeHtml(r.kodeItem)}</td>
      <td>${escapeHtml(r.namaItem || r.itemProduk?.nama_produk || '—')}</td>
      <td>${r.qty || '—'}</td>
      <td><span class="row-status ${r.status}">${r.status === 'ok' ? 'Siap' : r.msg}</span></td>
    `;
    body.appendChild(tr);
  });
  document.getElementById('compPasteProsesBtn').style.display = okCount > 0 ? 'inline-flex' : 'none';
}
document.getElementById('compPasteProsesBtn').addEventListener('click', async () => {
  const rows = compPasteRows.filter(r => r.status === 'ok');
  if (rows.length === 0) return;
  const timpaMode = document.getElementById('compPasteTimpaMode').checked;
  const btn = document.getElementById('compPasteProsesBtn');
  btn.disabled = true;
  const items = rows.map(r => ({ produk_id: r.itemProduk.id, qty: r.qty }));
  // Satu panggilan RPC = satu transaksi Postgres: kalau ada yang gagal di tengah,
  // semua di-rollback (gak ada kondisi item lama kehapus tapi item baru belum semua masuk).
  const { data, error } = await sb.rpc('save_set_composisi', {
    p_set_id: currentSetId,
    p_items: items,
    p_mode: timpaMode ? 'timpa' : 'gabung',
  });
  btn.disabled = false;
  if (error) { showToast('Gagal simpan komposisi: ' + error.message, true); return; }
  showToast(`${data?.processed ?? items.length} baris komposisi tersimpan`);
  document.getElementById('compPasteArea').value = '';
  document.getElementById('compPastePreviewWrap').style.display = 'none';
  document.getElementById('compPasteSummary').innerHTML = '';
  btn.style.display = 'none';
  compPasteRows = [];
  markProdukStale();
  await loadComposition();
  await refreshSetHeader();
});

// ---- Pricing (tab, terpisah dari modal generic) ----
async function loadSetHarga(){
  const { data, error } = await sb.from('produk_harga').select('*').eq('produk_id', currentSetId).order('tahun', { ascending: false });
  const tbody = document.getElementById('setHargaTableBody');
  if (error) { tbody.innerHTML = `<tr><td colspan="4">Gagal memuat: ${escapeHtml(error.message)}</td></tr>`; return; }
  renderHargaGroupInto(tbody, data || [], () => { loadSetHarga(); refreshSetHeader(); });
  // Acuan kalkulator nego = harga EKATALOG tahun terbaru (data sudah urut tahun menurun).
  const ekatTerbaru = (data || []).find(r => r.jenis === 'EKATALOG');
  setHargaAcuan = ekatTerbaru ? { ekat: Number(ekatTerbaru.harga), tahun: ekatTerbaru.tahun } : null;
  kalkCtl.refresh();
}
// Kalkulator nego: murni hitung. "Pakai ke kotak" cuma mengisi kotak Harga EKATALOG (sh_harga) -- belum menyimpan,
// sama seperti "Hitung dari Komposisi": user tetap klik Tambah sendiri.
// getAcuan = harga EKATALOG tahun terbaru set yang sedang dibuka (dasar hitung diskon);
// getKomponen = total komposisi, baru dihitung saat user minta (satu query), bukan tiap buka set.
const kalkCtl = installKalkulatorHarga(document.getElementById('kalkHarga'), {
  getAcuan: () => setHargaAcuan,
  getKomponen: async () => {
    if (compRows.length === 0) return { kosong: true };
    return hitungTotalKomposisi();
  },
  onPakai: (ekat) => {
    const el = document.getElementById('sh_harga');
    el.value = String(ekat);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
    showToast('Harga EKATALOG diisi ' + Number(ekat).toLocaleString('id-ID') + ' (klik Tambah untuk menyimpan)');
  }
});
// Total komposisi = SUM(harga EKATALOG terbaru tiap item x qty). Dipakai tombol "Hitung dari Komposisi" dan kalkulator nego.
// FIX (perf): satu query batched buat semua produk_id sekaligus (dulu satu-satu per item, N round-trip berurutan).
async function hitungTotalKomposisi(){
  const produkIds = compRows.map(r => r.produk_id);
  const { data: hargaRows, error } = await sb.from('produk_harga').select('produk_id, harga, tahun')
    .in('produk_id', produkIds).eq('jenis', 'EKATALOG').order('tahun', { ascending: false });
  if (error) return { error };

  // Beberapa produk bisa punya harga EKATALOG di lebih dari satu tahun --
  // karena hargaRows udah di-order tahun descending dari query di atas,
  // baris PERTAMA yang ketemu per produk_id otomatis harga tahun terbaru.
  const hargaTerbaruPerProduk = new Map();
  (hargaRows || []).forEach(h => {
    if (!hargaTerbaruPerProduk.has(h.produk_id)) hargaTerbaruPerProduk.set(h.produk_id, h.harga);
  });

  let total = 0;
  const itemTanpaHarga = [];
  for (const r of compRows) {
    const harga = hargaTerbaruPerProduk.get(r.produk_id);
    if (harga != null) { total += harga * r.qty; }
    else { itemTanpaHarga.push(r.item?.nama_produk || r.item?.kode_produk || 'item'); }
  }
  return { total, itemTanpaHarga };
}
document.getElementById('hitungKomposisiBtn').addEventListener('click', async () => {
  if (compRows.length === 0) { showToast('Belum ada item di komposisi set ini', true); return; }
  const btn = document.getElementById('hitungKomposisiBtn');
  const btnHtmlAsal = btn.innerHTML;
  // UX: tombol didisable + spinner + jumlah item selama proses jalan (dulu diam saja, user klik berulang).
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span> Menghitung ${compRows.length} item...`;
  try {
    const hasil = await hitungTotalKomposisi();
    if (hasil.error) { showToast('Gagal ambil harga item: ' + hasil.error.message, true); return; }
    const { total, itemTanpaHarga } = hasil;
    document.getElementById('sh_harga').value = Math.round(total);
    if (itemTanpaHarga.length > 0) {
      showToast(`Dihitung, tapi ${itemTanpaHarga.length} item belum punya harga e-Katalog`, 'warning', { detail: `Tidak ikut terhitung: ${itemTanpaHarga.slice(0,3).join(', ')}${itemTanpaHarga.length>3?', …':''}.` });
    } else {
      showToast('Harga terisi dari total komposisi — masih bisa diedit manual sebelum disimpan');
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = btnHtmlAsal;
  }
});
document.getElementById('addSetHargaBtn').addEventListener('click', async () => {
  const tahun = parseInt(document.getElementById('sh_tahun').value, 10);
  const hargaEkat = parseFloat(document.getElementById('sh_harga').value);
  if (!tahun || isNaN(hargaEkat)) { showToast('Lengkapi tahun dan harga EKATALOG', true); return; }
  const ok = await upsertHargaDariEkat(currentSetId, tahun, hargaEkat);
  if (!ok) return;
  document.getElementById('sh_tahun').value = ''; document.getElementById('sh_harga').value = '';
  showToast('Harga EKATALOG, SWASTA & UPLOAD tersimpan'); markProdukStale(); loadSetHarga(); refreshSetHeader();
});

// ---- AKD (tab, terpisah dari modal generic) ----
let setAkdLinks = [];
async function loadSetAkd(){
  const { data, error } = await sb.from('produk_akd').select('akd_id, akd:akd_id(id, no_akd, nama_akd, tipe_akd)').eq('produk_id', currentSetId);
  if (error) return;
  setAkdLinks = sembunyikanAkdPlaceholder((data || []).map(r => r.akd).filter(Boolean), a => a.no_akd);
  renderSetAkd();
}
function renderSetAkd(){
  const el = document.getElementById('setAkdCurrentList');
  if (setAkdLinks.length === 0) { el.innerHTML = '<div class="akd-empty">Belum ada AKD terhubung ke set ini.</div>'; return; }
  el.innerHTML = '';
  setAkdLinks.forEach(a => {
    const chip = document.createElement('div');
    chip.className = 'akd-chip';
    chip.innerHTML = `<span class="ac-no">${escapeHtml(a.no_akd)}</span><span class="ac-nama">${escapeHtml(a.nama_akd || '')}</span><button title="Lepas relasi"><i class="ti ti-x"></i></button>`;
    chip.querySelector('button').addEventListener('click', async () => {
      if (!guardHapus()) return;
      if (!await crudConfirm('Lepas relasi AKD ini dari set?', { danger: true, okLabel: 'Ya, Lepas' })) return;
      const delRes = await sb.from('produk_akd').delete().eq('produk_id', currentSetId).eq('akd_id', a.id).select('akd_id');
      if (delRes.error) { showToast('Gagal melepas: ' + delRes.error.message, true); return; }
      if (!barisTerhapus(delRes)) {
        showToast('Relasi tidak terlepas', true, { detail: 'Akun ini tidak punya izin, atau relasinya sudah hilang.' });
        loadSetAkd();
        return;
      }
      showToast('Relasi AKD dilepas'); markProdukStale({ akd: true, distinct: true }); loadSetAkd(); refreshSetHeader();
    });
    el.appendChild(chip);
  });
}
let setAkdSearchTimer = null;
document.getElementById('setAkdSearchInput').addEventListener('input', () => {
  clearTimeout(setAkdSearchTimer);
  const q = document.getElementById('setAkdSearchInput').value.trim();
  const resEl = document.getElementById('setAkdResults');
  if (!q) { resEl.innerHTML = ''; return; }
  setAkdSearchTimer = setTimeout(async () => {
    const { data, error } = await sb.from('akd').select('id, no_akd, nama_akd').eq('tipe_akd', 'set').or(orIlike(['no_akd', 'nama_akd'], q)).limit(15);
    if (error) { resEl.innerHTML = `<div class="akd-empty">Gagal mencari: ${escapeHtml(error.message)}</div>`; return; }
    if (!data || data.length === 0) { resEl.innerHTML = '<div class="akd-empty">Tidak ditemukan.</div>'; return; }
    resEl.innerHTML = '';
    data.forEach(a => {
      const row = document.createElement('div');
      row.className = 'akd-result-row';
      row.innerHTML = `<span class="ar-no">${escapeHtml(a.no_akd)}</span><span class="ar-nama">${escapeHtml(a.nama_akd || '')}</span>`;
      row.addEventListener('click', async () => {
        const { error: linkErr } = await sb.from('produk_akd').insert({ produk_id: currentSetId, akd_id: a.id, is_primary: true });
        if (linkErr) { if (linkErr.code === '23505') { showToast('Sudah terhubung'); return; } showToast('Gagal: ' + linkErr.message, true); return; }
        if (!isAkdPlaceholder(a.no_akd)) await lepasAkdPlaceholder(currentSetId);
        showToast('AKD terhubung');
        markProdukStale({ akd: true, distinct: true });
        document.getElementById('setAkdSearchInput').value = ''; resEl.innerHTML = '';
        loadSetAkd(); refreshSetHeader();
      });
      resEl.appendChild(row);
    });
  }, 250);
});

// ---- History (tab) -- SEMUA aktivitas yang nyangkut ke set ini ----
// audit_log itu satu tabel buat semua entitas, jadi filter per set dilakukan
// lewat isi JSON old_data/new_data-nya:
//   produk                    -> record_id = kode_produk set (id-nya dicoba juga, jaga-jaga)
//   produk_set_item           -> set_id di old_data/new_data = set ini (komposisi: tambah/hapus/ubah qty item)
//   produk_harga, produk_akd  -> produk_id di old_data/new_data = set ini
function buildSetAuditOrFilter(id, kode){
  // Buang karakter yang ngerusak sintaks filter PostgREST (koma & kurung).
  const setId = String(id || '').replace(/[(),]/g, '');
  const setKode = String(kode || '').replace(/[(),]/g, '');
  return [
    `and(table_name.eq.produk,record_id.in.(${setKode},${setId}))`,
    `and(table_name.eq.produk_set_item,or(new_data->>set_id.eq.${setId},old_data->>set_id.eq.${setId}))`,
    `and(table_name.in.(produk_harga,produk_akd),or(new_data->>produk_id.eq.${setId},old_data->>produk_id.eq.${setId}))`,
  ].join(',');
}

// Resolve nama item buat baris komposisi (1 query buat semua baris).
async function resolveSetItemNames(rows){
  const itemIds = [...new Set(rows
    .filter(r => r.table_name === 'produk_set_item')
    .map(r => (r.new_data || r.old_data || {}).produk_id)
    .filter(Boolean))];
  const itemMap = new Map();
  if (itemIds.length) {
    const { data: prods } = await sb.from('produk').select('id, kode_produk, nama_produk').in('id', itemIds);
    (prods || []).forEach(p => itemMap.set(p.id, p));
  }
  return itemMap;
}

// Bar kecil di atas daftar log kalau lagi dibatasi ke satu set.
function renderLogScopeBar(){
  let bar = document.getElementById('logSetScopeBar');
  if (!logSetScope) { if (bar) bar.remove(); return; }
  const logList = document.getElementById('logList');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'logSetScopeBar';
    bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 12px;margin:8px 0;border:1px solid var(--border, #e5e5e5);border-radius:8px;font-size:12px;';
    logList.parentNode.insertBefore(bar, logList);
  }
  bar.innerHTML = `<i class="ti ti-filter"></i><span>Dibatasi ke set <span class="kode-cell">${escapeHtml(logSetScope.kode || '')}</span></span><button class="btn btn-ghost btn-sm" id="logSetScopeClear" style="margin-left:auto;">Lihat semua</button>`;
  bar.querySelector('#logSetScopeClear').addEventListener('click', () => { logSetScope = null; loadLog(1); });
}

function buildSetHistorySummary(row, itemMap){
  const b = row.old_data || {}, a = row.new_data || {};
  const fmtRp = v => (v === null || v === undefined || v === '') ? '—' : 'Rp ' + Number(v).toLocaleString('id-ID');

  if (row.table_name === 'produk_set_item') {
    const pid = a.produk_id || b.produk_id;
    const p = itemMap.get(pid);
    const label = p
      ? `<span class="kode-cell">${escapeHtml(p.kode_produk || '')}</span>${p.nama_produk ? ' — ' + escapeHtml(p.nama_produk) : ''}`
      : `<span class="kode-cell">${escapeHtml(String(pid || '?'))}</span>`;
    if (row.action === 'INSERT') return `Tambah item ${label} (qty ${escapeHtml(String(a.qty ?? '?'))})`;
    if (row.action === 'DELETE') return `Hapus item ${label} (qty ${escapeHtml(String(b.qty ?? '?'))})`;
    if (b.qty !== a.qty) return `Ubah qty item ${label}: ${escapeHtml(String(b.qty ?? '?'))} → ${escapeHtml(String(a.qty ?? '?'))}`;
    return `Ubah item ${label}`;
  }

  if (row.table_name === 'produk_harga') {
    const jenis = escapeHtml(String(a.jenis || b.jenis || ''));
    const tahun = escapeHtml(String(a.tahun || b.tahun || ''));
    const tag = `${jenis} ${tahun}`.trim();
    if (row.action === 'INSERT') return `Tambah harga ${tag}: ${fmtRp(a.harga)}`;
    if (row.action === 'DELETE') return `Hapus harga ${tag}: ${fmtRp(b.harga)}`;
    if (b.harga !== a.harga) return `Ubah harga ${tag}: ${fmtRp(b.harga)} → ${fmtRp(a.harga)}`;
    return buildLogSummary(row);
  }

  if (row.table_name === 'produk_akd') {
    if (row.action === 'INSERT') return 'Tambah relasi AKD';
    if (row.action === 'DELETE') return 'Hapus relasi AKD';
    return 'Ubah relasi AKD';
  }

  return buildLogSummary(row);
}

async function loadSetHistory(){
  const wrap = document.getElementById('setHistoryList');
  wrap.innerHTML = '<div style="color:var(--text-muted);">Memuat...</div>';

  const orFilter = buildSetAuditOrFilter(currentSetId, currentSetKode);

  const { data, error } = await sb.from('audit_log').select('*').or(orFilter).order('changed_at', { ascending: false }).limit(50);
  if (error) { wrap.innerHTML = `<div style="color:var(--rust);">Gagal memuat: ${escapeHtml(error.message)}</div>`; return; }
  if (!data || data.length === 0) { wrap.innerHTML = '<div class="akd-empty">Belum ada riwayat aktivitas untuk set ini.</div>'; return; }

  const itemMap = await resolveSetItemNames(data);

  wrap.innerHTML = '';
  data.forEach(row => {
    const el = document.createElement('div');
    el.className = 'log-entry';
    const jam = new Date(row.changed_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    el.innerHTML = `<div class="log-entry-top"><span class="log-action ${row.action}">${LOG_ACTION_LABELS[row.action] || row.action}</span><span class="log-table">${LOG_TABLE_LABELS[row.table_name] || row.table_name}</span><span class="log-meta">${jam} · ${escapeHtml(row.changed_by || 'tidak diketahui')}</span></div>
      <div class="log-summary">${buildSetHistorySummary(row, itemMap)}</div>`;
    wrap.appendChild(el);
  });
}
document.getElementById('openFullLogFromSetBtn').addEventListener('click', () => {
  // Log lengkap, tapi dibatasi ke set yang lagi dibuka (info dasar, komposisi, harga, AKD).
  logSetScope = { id: currentSetId, kode: currentSetKode };
  document.getElementById('log_table').value = '';
  document.getElementById('log_action').value = '';
  document.getElementById('log_tanggal').value = '';
  logModalOverlay.classList.add('open');
  loadLog(1);
});

// ---- Sesuaikan modal generic: sembunyikan Harga & AKD kelola kalau tipe SET ----
// (jalur ini cuma kepakai buat "Edit Info Dasar" dari dalam Set Detail -- SET baru
// sekarang langsung dilempar ke Set Detail begitu Info Dasar tersimpan, lihat
// saveProdukInner, jadi gak pernah nyentuh tab Harga/AKD generic ini lagi)
// SPA migration: dulu `window.openEdit = ...` -- itu ngandelin kebiasaan
// classic-script sloppy-mode di mana `window.foo` dan binding lokal `foo` saling
// nge-alias otomatis buat top-level function declarations, jadi reassign
// `window.openEdit` ikut ngubah semua pemanggilan `openEdit(...)` polos di
// tempat lain di file ini juga. Begitu kode ini pindah ke dalam mount()
// (function scope, bukan lagi top-level classic-script scope), alias otomatis
// itu HILANG -- reassign ke `window.openEdit` doang gak bakal kepakai sama
// pemanggilan `openEdit(...)` yang lain. Fix: reassign binding lokalnya
// langsung (`openEdit = ...`, tanpa `window.`), yang balik kerja sama persis
// kayak sebelumnya karena semua pemanggil sekarang satu function scope yang
// sama (mount()).
function applySetModalAdjustments(){
  const tipe = document.getElementById('f_tipe').value;
  const tabAkdBtn = document.querySelector('.prod-tab[data-tab="akd"]');
  const tabHargaBtn = document.querySelector('.prod-tab[data-tab="harga"]');
  if (tipe === 'SET') {
    toggleAkdBoxBtn.style.display = 'none';
    akdBox.style.display = 'none';
    document.getElementById('akdHint').textContent = '';
    tabAkdBtn.classList.add('hidden-for-set');
    tabHargaBtn.classList.add('hidden-for-set');
    if (document.getElementById('ptab-akd').classList.contains('active') || document.getElementById('ptab-harga').classList.contains('active')) {
      switchProdTab('dasar');
    }
    if (!document.getElementById('setRedirectNote')) {
      const note = document.createElement('div');
      note.id = 'setRedirectNote';
      note.className = 'akd-hint';
      note.style.marginTop = '4px';
      note.innerHTML = 'Harga & AKD untuk SET dikelola di halaman <b>Sets</b>, bukan di sini.';
      toggleAkdBoxBtn.parentElement.appendChild(note);
    }
  } else {
    const note = document.getElementById('setRedirectNote');
    if (note) note.remove();
    toggleAkdBoxBtn.style.display = 'inline-flex';
    tabAkdBtn.classList.remove('hidden-for-set');
    tabHargaBtn.classList.remove('hidden-for-set');
  }
}

// ---- Route klik SET dari Produk list & command palette ke Set Management ----
const _origLoadProdukRowClick = null; // handled inline below via monkey-patch approach not needed; see loadProduk edits

// ---- Muat awal saat pertama masuk view Set (lazy) ----
// UPDATE (sesi lanjutan): logic ini (reload list Set setiap masuk view,
// kecuali detail panel lagi kebuka) SEKARANG hidup di dalam switchView()
// itu sendiri, dipicu dari sana -- listener terpisah yang nempel di sini
// (`.sb-item[data-view="set"]`) DIHAPUS karena tombolnya sendiri udah gak
// ada lagi di halaman ini (lihat switchView()'s komentar buat detail).

  // ---- BULK EDIT (Harga / Link V6 / Inaproc Tracker) ----
  // Dipindah ke ./bulk.js (breakup sesi ini, lanjutan akd-master.js + kfa.js).
  S.invalidateProdukStackCache = invalidateProdukStackCache;
  S.markProdukStale = markProdukStale; // dipakai kfa.js / akd-master.js / bulk*.js / orphan.js
  S.loadProduk = loadProduk;
  S.refreshProdukFilterCounts = refreshProdukFilterCounts;
  installBulk(S);

// ---- Delete produk ----
// Konstraint FK asli (dicek langsung ke Postgres, bukan asumsi):
//  - produk_harga, produk_media, produk_akd, produk_set_item.set_id -> CASCADE.
//    Rincian/komposisi SET, harga, media, & relasi AKD OTOMATIS ikut kehapus
//    barengan produk induknya di satu statement DELETE (atomic, DB yang jamin).
//  - produk_set_item.produk_id (posisi produk ini sbg ITEM di SET LAIN) -> RESTRICT.
//    Wajib dilepas manual dulu di sini, kalau nggak delete produk gagal total.
//  - inaproc_pengajuan.produk_id, permintaan_item.matched_produk_id,
//    konversi_item.produk_id -> NO ACTION. Ini riwayat lintas modul (pengajuan
//    INAPROC, Permintaan RS, konversi) yang SENGAJA kita hormati, bukan di-bypass —
//    bukan wewenang halaman Produk buat hapus diam-diam. Kalau masih ada baris di
//    situ, delete diBLOK dengan pesan jelas, bukan dibiarin gagal error Postgres mentah.
deleteBtn.addEventListener('click', async () => {
  if (modalState !== 'edit' || !currentProdukId) return;
  if (!guardHapus()) return;
  const kodeTersimpan = document.getElementById('hapusKodeLabel').textContent;
  const ketik = document.getElementById('hapusKonfirmasi');
  if (!kodeTersimpan || ketik.value.trim().toUpperCase() !== kodeTersimpan.toUpperCase()) {
    showToast('Ketik kode produk persis untuk menguatkan hapus', true);
    ketik.focus();
    return;
  }
  const session = modalSession;
  modalGo('busy'); // kunci Simpan/Hapus/Tutup selama cek relasi + konfirmasi + delete
  try {
    await deleteProdukInner(currentProdukId);
  } finally {
    if (session === modalSession && modalState === 'busy') modalGo('edit');
  }
});
async function deleteProdukInner(id, label){
  if (!guardHapus()) return;
  if (!label) label = produkPageRows.find(r => r.id === id)?.kode_produk || '';
  if (bolehHapusPaksa(window.PNMAuth) && await hapusProdukViaRpc(id, label)) return; // admin: lewat RPC; false = fungsi belum ada -> alur lama di bawah

  const [hargaR, mediaR, akdR, komposisiSendiriR, dipakaiDiSetLainR, inaprocR, permintaanR, konversiR] = await Promise.all([
    sb.from('produk_harga').select('id', { count: 'exact', head: true }).eq('produk_id', id),
    sb.from('produk_media').select('id', { count: 'exact', head: true }).eq('produk_id', id),
    sb.from('produk_akd').select('id', { count: 'exact', head: true }).eq('produk_id', id),
    sb.from('produk_set_item').select('id', { count: 'exact', head: true }).eq('set_id', id),
    sb.from('produk_set_item').select('id', { count: 'exact', head: true }).eq('produk_id', id),
    sb.from('inaproc_pengajuan').select('id', { count: 'exact', head: true }).eq('produk_id', id),
    sb.from('permintaan_item').select('id', { count: 'exact', head: true }).eq('matched_produk_id', id),
    sb.from('konversi_item').select('id', { count: 'exact', head: true }).eq('produk_id', id),
  ]);
  const hargaCount = hargaR.count || 0, mediaCount = mediaR.count || 0, akdCount = akdR.count || 0,
        komposisiSendiri = komposisiSendiriR.count || 0, dipakaiDiSetLain = dipakaiDiSetLainR.count || 0,
        inaprocCount = inaprocR.count || 0, permintaanCount = permintaanR.count || 0, konversiCount = konversiR.count || 0;

  const blokir = [];
  if (inaprocCount) blokir.push(`${inaprocCount} riwayat pengajuan INAPROC`);
  if (permintaanCount) blokir.push(`${permintaanCount} riwayat Permintaan RS`);
  if (konversiCount) blokir.push(`${konversiCount} riwayat konversi`);
  if (blokir.length) {
    await crudAlert(`Produk ini belum bisa dihapus — masih ada ${blokir.join(', ')} yang menunjuk ke sini. Data riwayat lintas modul ini sengaja tidak dihapus otomatis dari halaman Produk; bersihkan dulu dari sumbernya kalau memang perlu.`);
    return;
  }

  const parts = [];
  if (hargaCount) parts.push(`${hargaCount} baris harga`);
  if (mediaCount) parts.push(`${mediaCount} media`);
  if (akdCount) parts.push(`${akdCount} relasi AKD`);
  if (komposisiSendiri) parts.push(`${komposisiSendiri} item komposisi set ini`);
  let pesan = label ? `Hapus produk ${label}?` : 'Hapus produk ini?';
  if (parts.length) pesan += ' Ikut terhapus otomatis: ' + parts.join(', ') + '.';
  if (dipakaiDiSetLain) pesan += ` ⚠️ Produk ini masih jadi item komposisi di ${dipakaiDiSetLain} SET lain — relasinya di sana akan dilepas dulu (komposisi set-set itu berkurang satu item), baru produknya dihapus.`;
  if (!await crudConfirm(pesan, { danger: true, okLabel: 'Ya, Hapus' })) return;

  if (dipakaiDiSetLain) {
    const detachRes = await sb.from('produk_set_item').delete().eq('produk_id', id).select('id');
    if (detachRes.error) { showToast('Gagal melepas relasi dari set lain: ' + detachRes.error.message, true); return; }
    if (!barisTerhapus(detachRes)) {
      showToast('Relasi dari set lain tidak terlepas', true, { detail: 'Akun ini tidak punya izin, atau relasinya sudah hilang. Produk belum dihapus.' });
      return;
    }
  }

  // Sisanya (harga, media, relasi AKD, komposisi SET ini sendiri) ikut kehapus
  // otomatis lewat CASCADE dalam satu statement ini.
  // .select('id') = minta DB mengembalikan baris yang BENAR-BENAR terhapus. Tanpa itu, delete yang ditolak
  // policy (RLS) atau yang barisnya sudah hilang tetap balik tanpa error, dan toast sukses jadi bohong.
  const { data: gone, error } = await sb.from('produk').delete().eq('id', id).select('id');
  if (error) {
    error.code === '23503'
      ? showToast('Produk belum bisa dihapus', true, { detail: 'Produk masih dipakai data lain.' })
      : showToast('Gagal menghapus produk', true, { detail: error.message });
    return;
  }
  let alreadyGone = false;
  if (!gone || gone.length === 0) {
    const { data: still, error: chkErr } = await sb.from('produk').select('id').eq('id', id).maybeSingle();
    if (chkErr || still) { showToast('Produk tidak terhapus', true, { detail: 'Database menolak tanpa pesan, kemungkinan karena izin akun ini. Tidak ada yang berubah.' }); return; }
    alreadyGone = true; // sudah dihapus pihak lain duluan -> cukup segarkan daftar
  }
  await selesaiHapusProduk(id, label, alreadyGone
    ? `Produk ${label ? label + ' ' : ''}sudah terhapus sebelumnya, daftar disegarkan`
    : `Produk ${label ? label + ' ' : ''}dihapus beserta data terkaitnya`);
}

// Ekor yang SAMA untuk hapus biasa & hapus permanen: toast, tutup modal, bersihkan state, segarkan daftar.
async function selesaiHapusProduk(id, label, pesanToast){
  showToast(pesanToast);
  closeModal();
  copyKit.forget(id); // buang dari centang "N produk dipilih" biar gak ikut tersalin
  markProdukStale({ akd: true, distinct: true }); // relasi AKD ikut terhapus (CASCADE); brand / golongan terakhir bisa hilang dari opsi

  syncSetViewAfterDelete(id);
  await animateProdukRowOut(id); // baris memudar dulu (kelihatan "yang ini hilang"), baru daftar dimuat ulang
  loadProduk();
  refreshProdukFilterCounts(true);
}

// ---- Hapus lewat RPC (admin) ----
// Satu tombol "Hapus produk" untuk semua. Untuk admin, hapus berjalan di RPC hapus_produk_paksa (satu transaksi, izin dicek
// di DB, audit ditulis sebelum delete). Riwayat INAPROC / Permintaan RS / konversi DILEPAS dari produk (barisnya tetap ada);
// kalau kolomnya tidak boleh NULL, ditanya sekali: hapus riwayatnya juga? Return true = sudah ditangani, false = fungsi
// belum terpasang di DB -> pemanggil lanjut ke alur lama.
async function hapusProdukViaRpc(id, label){
  const kode = label || produkPageRows.find(r => r.id === id)?.kode_produk || '';
  if (!kode) { showToast('Kode produk tidak terbaca, muat ulang daftar', true); return true; }
  let mode = 'lepas';
  const panggil = (dryRun) => sb.rpc('hapus_produk_paksa', { p_id: id, p_kode: kode, p_riwayat: mode, p_dry_run: dryRun });
  const galat = (e, re) => re.test(String((e && e.message) || ''));

  let { data, error } = await panggil(true);
  if (error && galat(error, /Could not find the function|PGRST202/i)) return false;
  if (error && galat(error, /HP_NOT_NULLABLE/)) {
    if (!await crudConfirm(`${pesanErrorHapusPaksa(error)} Hapus juga riwayat yang menunjuk ke produk ini?`, { danger: true, okLabel: 'Ya, hapus riwayatnya juga' })) return true;
    mode = 'hapus';
    ({ data, error } = await panggil(true));
  }
  if (error && galat(error, /HP_NOT_FOUND/)) {
    await selesaiHapusProduk(id, kode, `Produk ${kode} sudah terhapus sebelumnya, daftar disegarkan`);
    return true;
  }
  if (error) { showToast('Produk belum bisa dihapus', true, { detail: pesanErrorHapusPaksa(error) }); return true; }

  if (!await crudConfirm(pesanKonfirmasi({ label: kode, dampak: data.dampak }), { danger: true, okLabel: 'Ya, Hapus' })) return true;

  const res = await panggil(false); // dampak dihitung ulang di dalam transaksi ini; yang berlaku = hasil ini
  if (res.error) { showToast('Gagal menghapus produk', true, { detail: pesanErrorHapusPaksa(res.error) }); return true; }
  await selesaiHapusProduk(id, kode, `Produk ${kode} dihapus (${teksDampak(res.data?.dampak)})`);
  return true;
}

// Set Management: kalau detail SET yang barusan dihapus masih terbuka, tutup & balik ke daftar; kalau daftar set lagi tampil, muat ulang.
function syncSetViewAfterDelete(id){
  const detail = document.getElementById('setDetailWrap');
  const detailOpen = !!detail && detail.style.display !== 'none';
  if (detailOpen && String(currentSetId) === String(id)) {
    currentSetId = null;
    document.getElementById('setBackBtn').click(); // sembunyikan detail + loadSetList()
    return;
  }
  const viewSet = document.getElementById('viewSet');
  if (!detailOpen && viewSet && viewSet.style.display !== 'none') loadSetList();
}

// Baris/kartu produk yang baru dihapus memudar dulu sebelum daftar digambar ulang. Hormati prefers-reduced-motion.
function animateProdukRowOut(id){
  const sel = `[data-id="${CSS.escape(String(id))}"]`;
  const els = [...tableBody.querySelectorAll('tr' + sel), ...cardWrap.querySelectorAll(sel)];
  if (!els.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  els.forEach(el => { el.classList.add('row-leaving'); el.setAttribute('aria-hidden', 'true'); });
  return new Promise(res => setTimeout(res, 260));
}

  // ---- AKD MANAGEMENT ----
  // Dipindah ke ./akd-master.js (breakup sesi ini). Fungsi loadAkd/
  // loadAkdDistinctValues yang dulu dipanggil langsung dari switchView()
  // sekarang diakses lewat S.loadAkd()/S.loadAkdDistinctValues() (lihat
  // akd-master.js baris paling bawah, yang nempelin keduanya ke S).
  installAkdMaster(S);
  // ---- KFA MANAGEMENT + SINKRONISASI ----
  // Dipindah ke ./kfa.js (breakup sesi ini, lanjutan akd-master.js). openAdd
  // (masih di index.js -- bagian modal produk belum dipecah) dioper lewat
  // S.openAdd; loadKfa/refreshKfaFilterCounts/loadSyncUnmatched/
  // jumpToKfaSearch diakses balik lewat S (lihat switchView() & tombol
  // jumpToKfaLink di modal produk).
  S.openAdd = openAdd;
  S.openEdit = openEdit;
  installKfa(S);
  installOrphan(S);
  installFamily(S);

  // Kick off the initial data load now -- moved here from near the top of
  // mount() (see the long comment by the old spot, near the auth section)
  // specifically to land after every `let`/`const` this depends on has
  // executed. Still fires synchronously within this same mount() call,
  // same as before.
  // ---- KEEP-ALIVE: bagian yang butuh closure mount() (export suspend/resume/isDirty ada di dekat unmount()) ----
  // Sengaja didefinisikan SETELAH semua let/const mount() terisi (hindari TDZ), dan dikosongkan di unmount().
  _lifecycle = {
    // Hanya membaca state modal (bukan DOM) -> benar juga selagi DOM terparkir. Modal Tambah / Edit / Info Dasar set memakai modalDirty yang sama.
    isDirty: () => adaDraft({ modalState, modalDirty }),
    suspend() {
      // UI sementara yang menempel di document.body atau bergantung pada listener global yang baru dilepas: ditutup,
      // supaya tidak tertinggal tampil di atas modul lain (popover Salin / Kolom / header menempel di <body>).
      copyKit.closePopover();
      colKit.tutupPicker();
      headMenuCtl.tutup();
      produkAddFilterPop.classList.remove('open');
      setExportMenu(false);
      // Palette Ctrl+K: tutup + batalkan pencariannya.
      clearTimeout(cmdkTimer);
      if (cmdkCtl) cmdkCtl.abort();
      cmdkSeq++;
      closeCmdk();
      // Konfirmasi generik (crudConfirm) yang masih terbuka: listener keydown-nya (Enter = OK) menempel di document dan tidak ikut
      // terlepas. Dibatalkan (Batal / Oke untuk alert) supaya Enter di modul lain tidak mengeksekusi aksi yang menunggu (mis. hapus produk).
      const gco = document.getElementById('genericConfirmOverlay');
      if (gco && gco.classList.contains('open')) {
        const batal = document.getElementById('genericConfirmCancelBtn');
        (batal && batal.style.display !== 'none' ? batal : document.getElementById('genericConfirmOkBtn'))?.click();
      }
      // Debounce cari: yang belum jalan ditahan (topSearchPending tetap true), dijalankan lagi di resume().
      clearTimeout(topSearchTimer);
    },
    resume() {
      paintProdukPintasan(); // dilukis lewat query dokumen: selagi terlepas hasilnya kosong, jadi lukis ulang sekarang (idempoten)
      // Ketikan cari yang tertahan saat suspend: jalankan sekarang (muat ulang biasa, ini kata kunci baru).
      if (topSearchPending) { runTopSearch(); return; }
      if (!produkLoadedOnce || !perluSegarkan(dataFreshAt, Date.now())) return; // belum pernah dimuat / masih segar
      // Modal terbuka: daftar di belakangnya jangan diutak-atik; tandai basi, mekanisme stale memuatnya saat modal ditutup.
      if (modalState !== 'closed') { stale.mark(); return; }
      // Penyegaran di latar: filter, kata kunci, halaman, urutan, scroll dan seleksi tetap; baris diganti begitu data baru tiba.
      invalidateProdukStackCache();
      resetManual();
      loadProduk(undefined, undefined, { silent: true });
      refreshProdukFilterCounts();
    },
  };

  loadProdukDistinctValues(); // 1 RPC kecil, aman dipanggil dari tab manapun
  handleNavParamsIfAny();

  // Initial view: whatever sub-route the URL had when this page first
  // mounted (deep link from the sidebar accordion or a bookmark/refresh),
  // defaulting to 'produk' same as before this session (previously the
  // default was implicit -- markup.js's static HTML just happened to
  // start with viewProduk visible and nothing else; now explicit since a
  // direct link to e.g. #crud-produk/kfa needs this to actually land on
  // KFA Management instead of Produk).
  // Deep link ke detail set (/crud-produk/set/<uuid>): router sudah memverifikasi id-nya ada
  // (resolveRoute) sebelum mount(). Dibuka SEBELUM switchView() supaya daftar set tidak ikut dimuat.
  if ((initialSub || 'produk') === 'set' && initialParam) openSetFromRoute(String(initialParam).toLowerCase());
  switchView(initialSub || 'produk');
  // Deep link ke modal edit produk (/crud-produk/produk/<uuid>): router sudah memverifikasi produknya ada & bukan SET (resolveRoute).
  // Dibuka SETELAH switchView('produk') supaya modal muncul di atas daftar yang sedang dimuat.
  if ((initialSub || 'produk') === 'produk' && initialParam) openProdukFromRoute(String(initialParam).toLowerCase());
}

/** Dipanggil router.js tiap kali URL sub-route berubah TANPA modul-nya
 * ikut berubah (misal user klik dari "Produk" ke "KFA Management" di
 * sidebar accordion, keduanya di bawah crud-produk yang sama) -- lihat
 * router.js's render() buat kapan persisnya ini vs mount() penuh yang
 * dipanggil. Ini fungsi TOP-LEVEL beneran (bukan nested di dalam mount()
 * kayak percobaan pertama yang salah) -- lewat `_switchView` (module-level,
 * lihat deklarasinya dekat `mountedContainer`) buat nyampe ke switchView()
 * yang tetep nested di dalam mount(). */
export function setSubroute(sub, param) {
  const view = sub || 'produk';
  if (view !== 'produk' && _produkRoute && !_produkRoute.guardLeave()) return;
  if (view === 'set' && param && _setRoute) {
    // /crud-produk/set/<uuid>: router sudah memverifikasi (resolveRoute). open() menampilkan panel detail
    // dulu (sinkron kalau kodenya sudah di cache), baru view 'set' dinyalakan -> daftar tidak dimuat sia-sia.
    _setRoute.open(String(param).toLowerCase());
    return;
  }
  if (view === 'produk' && param && _produkRoute) {
    // /crud-produk/produk/<uuid>: router sudah memverifikasi (resolveRoute). Daftar produk tetap jadi latar modal.
    _switchView?.('produk');
    _produkRoute.open(String(param).toLowerCase());
    return;
  }
  // View-nya dinyalakan DULU: switchView('set') memuat daftar set hanya kalau panel detail tertutup,
  // jadi untuk detail yang masih terbuka ia tidak memuat apa-apa; close() di bawah yang memuat (sekali).
  _switchView?.(view);
  // /crud-produk/set (tanpa id) = daftar. Back browser / klik sidebar "Set Management" / tombol Kembali
  // dari detail: tutup detail yang masih terbuka supaya layar sama dengan URL.
  if (view === 'set' && _setRoute?.isOpen()) _setRoute.close();
  // /crud-produk/produk (tanpa id) = daftar. Back browser dari /produk/<uuid> -> modal yang URL-nya itu harus ikut tertutup
  // (lewat guard yang sama dengan tombol X). Modal yang tidak punya URL (tambah produk, dari Set Detail) tidak disentuh.
  if (view === 'produk' && _produkRoute?.isTracked()) _produkRoute.requestClose();
}

/**
 * Hook untuk router.js: apakah `param` di /crud-produk/<sub>/<param> benar-benar ada?
 * Dipanggil router SEBELUM mount() (deep link / refresh) maupun saat halaman sudah ter-mount (klik baris,
 * Back/Forward), jadi TIDAK boleh bergantung pada state di dalam mount() -- klien Supabase diambil sendiri.
 *  - true  : ada.
 *  - false : tidak ada, ATAU ada tapi tidak boleh dibaca user ini (RLS menyaringnya jadi 0 baris) --
 *            dari luar keduanya tidak terbedakan, router menampilkan 404 yang sama.
 *  - throw : pemeriksaan gagal (jaringan dll.) -> router menampilkan error biasa, BUKAN 404/logout.
 * Hanya 'set' dan 'produk' yang punya param, yaitu produk.url_token (UUID acak, BUKAN produk.id yang angka urut):
 *  - 'set'    : token harus milik produk bertipe SET.
 *  - 'produk' : token harus milik produk BUKAN SET (UNIT / INSTRUMENT, termasuk tipe kosong pada data lama). Token milik SET di
 *               /produk/<uuid> dianggap tidak ada, simetris dengan /set/<uuid> yang menolak token non-SET.
 * Bentuk UUID sudah dicek router (route-params.js); dicek lagi di sini (pertahanan berlapis) supaya
 * nilai ngawur tidak pernah menyentuh query.
 */
export async function resolveRoute(sub, param) {
  resolvedSet = null;
  resolvedProduk = null;
  if ((sub !== 'set' && sub !== 'produk') || typeof param !== 'string' || !UUID_RE.test(param)) return false;
  await ensureVendorScripts();
  const token = param.toLowerCase();
  const { data, error } = await tokenQuery(window.pnmSupabase, sub, token).maybeSingle();
  if (error) throw error;
  if (!data) return false;
  if (sub === 'set') resolvedSet = { id: data.id, kode: data.kode_produk, token };
  else resolvedProduk = { id: data.id, kode: data.kode_produk, token };
  return true;
}

// ---- KEEP-ALIVE (kontrak router.js, bagian 9): suspend() / resume() / isDirty() ----------------------------------
// Pindah modul TIDAK membongkar halaman ini: router memindahkan DOM-nya ke DocumentFragment dan memanggil suspend();
// kembali ke sini = DOM dipasang lagi + resume(), TANPA mount(). Semua state (kata kunci, token filter, halaman, urutan,
// scroll, seleksi baris, modal terbuka + draft-nya) ada di closure mount() dan di DOM yang sama, jadi utuh dengan sendirinya.
// Pindah sub-menu (Products <-> AKD <-> KFA) tetap lewat setSubroute() -> switchView(): hanya menampilkan/menyembunyikan view.
//
// Daftar "Listener global" (document/window) dan timer:
//   DILEPAS saat suspend, DIPASANG lagi saat resume (lewat globalBindings / installShortcuts):
//     document click   filterPopOutsideClickHandler   tutup popover "+ Filter" saat klik di luar
//     window   resize  resizeHandler                  reposisi popover "+ Filter"
//     document click + keydown  exportMenuDocHandler  tutup panel Export (klik luar / Esc)
//     document keydown cmdkKeydownHandler             Ctrl/Cmd+K, Esc palette
//     document keydown (capture)  shortcutsDispose    registry shared/shortcuts.js (installShortcuts, handler = shortcutHandlers)
//     document keydown orphan.js (Esc hapus orphan)   dulu bocor (tidak pernah dilepas); sekarang lewat S.pasangGlobal
//   TETAP TERPASANG selama modal berdraft (dilepas bila bersih): window beforeunload (beforeUnloadHandler) -- F5 / tutup tab
//     saat draft terparkir tetap diperingatkan (rencana 9.2: beforeunload khusus tab browser; pindah modul tidak ditanya).
//   Dilepas lewat kit masing-masing: copyKit.closePopover(), colKit.tutupPicker(), headMenuCtl.tutup() -- popover ini menempel di
//     <body> dan memasang pointerdown/scroll/resize/mousedown/keydown level document selama terbuka. Ditutup saat suspend.
//   TIMER: topSearchTimer (debounce cari 300 ms) ditahan lalu dijalankan di resume(); cmdkTimer + request palette dibatalkan.
//   SENGAJA DIBIARKAN jalan: debounce kecil yang hanya menyentuh elemen ter-cache (akdSearchTimer, compSearchTimer, setAkdSearchTimer,
//     debounce cari Set, _fcTimer hitungan filter) dan qtyDebounceTimer -- yang terakhir MENULIS ke DB, jangan sampai hilang.
//   copyKitDestroy / resetManual / resetKlasifikasi TIDAK dipanggil saat suspend (itu urusan unmount): cache & seleksi dipertahankan.
export function isDirty() {
  return !!mountedContainer && !!_lifecycle && _lifecycle.isDirty();
}

export function suspend() {
  if (!mountedContainer || suspended) return;
  const draft = isDirty(); // dihitung sebelum apa pun dilepas
  suspended = true;
  // Urutan: listener global dilepas PERTAMA -- kalau langkah closure di bawah melempar, router membongkar modul (unmount) dan
  // tidak ada listener yang tertinggal di document/window.
  globalBindings.lepas({ draft });
  if (shortcutsDispose) { shortcutsDispose(); shortcutsDispose = null; } // juga menutup daftar pintasan (?)
  if (_lifecycle) _lifecycle.suspend();
}

export function resume() {
  if (!suspended) return;
  suspended = false;
  globalBindings.sambung();
  if (_shortcutHandlers && !shortcutsDispose) shortcutsDispose = installShortcuts('crud-produk', _shortcutHandlers);
  if (_lifecycle) _lifecycle.resume();
}

export function unmount() {
  try { _mobileCleanup?.(); } catch (err) { console.error('crud-produk: cleanup lapisan HP gagal', err); }
  _mobileCleanup = null;
  // Dipanggil dalam dua keadaan: (1) halaman aktif yang dibongkar (DOM masih terpasang), (2) modul TERPARKIR yang dibuang
  // router (LRU / TTL 30 menit / logout) -- DOM-nya terlepas dan listener global sudah dilepas suspend(). Keduanya harus aman:
  // melepas listener yang sudah lepas tidak error, dan tidak ada query ke elemen DALAM container di sini (sudah terlepas).
  // Listener yang nempel di elemen DALAM container ikut ke-GC bersama DOM-nya; yang document/window-level ada di globalBindings.
  globalBindings.buang();
  exportPanelRepaint = null;
  if (copyKitDestroy) { copyKitDestroy(); copyKitDestroy = null; }
  resetManual(); // cache koreksi manual atribut (atribut.js), sama siklusnya dengan cache klasifikasi
  resetKlasifikasi(); // cache klasifikasi katalog (klasifikasi.js, level modul): dibuang saat keluar halaman Produk, dimuat ulang kalau dipakai lagi
  if (shortcutsDispose) { shortcutsDispose(); shortcutsDispose = null; }
  filterPopOutsideClickHandler = null;
  resizeHandler = null;
  cmdkKeydownHandler = null;
  exportMenuDocHandler = null;
  beforeUnloadHandler = null;
  suspended = false;
  _shortcutHandlers = null;
  _lifecycle = null;
  dataFreshAt = 0;

  // UPDATE (jank fix): pnm-universal.css NO LONGER removed here. It's now
  // a permanent <link> loaded once by index.html -- see the
  // shared-pnm-universal-css comment in index.html for why (removing
  // and reloading it on every navigation caused a brief unstyled flash
  // that read as a slight "zoom" jump). Same treatment font/tabler-icons
  // already had, noted in the line above.

  // Fix (sesi kedua puluh dua, 28 Agustus 2026): style.css halaman ini
  // (page-crud-produk-style) juga TIDAK PERNAH dilepas -- kelas bug yang
  // sama dengan export-gambar/kompres-pdf, versi lebih ringan (cuma bare
  // `table`/`th`/`td`, bukan `:root`/`body`/`h1`), jadi dampaknya kebatas
  // ke elemen <table> di halaman lain kalau user pernah mampir ke sini
  // duluan. Diflag sejak sesi kedelapan belas, baru sekarang difix.
  document.getElementById('page-crud-produk-style')?.remove();

  _switchView = null; // avoid a stale closure over this mount's DOM being callable after teardown
  _setRoute = null;   // idem untuk fungsi Set Management
  _produkRoute = null; // idem untuk modal edit produk
  // modalMode / pageReturnId SENGAJA tidak di-reset di sini: keduanya `let` di dalam mount() (closure per-mount, mulai bersih di mount berikutnya).
  // Dulu baris `modalMode = 'overlay'` / `pageReturnId = null` ada di sini -> ReferenceError (modul ES = strict) yang menghentikan unmount()
  // sebelum resolvedSet / resolvedProduk / produkPrefetch / mountedContainer sempat dikosongkan.
  resolvedSet = null;
  resolvedProduk = null;
  produkPrefetch = null;
  mountedContainer = null;
}