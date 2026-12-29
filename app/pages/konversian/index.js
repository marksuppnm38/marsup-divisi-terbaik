import { parseLinkV6 } from '../../../shared/kartu-produk.js';
// konversian page module: mount(container, initialSub) / unmount() / setSubroute(sub).
//
// STRUKTUR: mount() adalah satu closure besar. Logic-nya dipecah ke modul-modul
// terpisah (realtime, clipboard, search, converter, converter-bulk, dictionary,
// set-mendekati, shift-select, project, auto-record, permintaan-rs; sph di-lazy-load)
// yang masing-masing mengekspor install*(S). Karena state-nya saling silang antar
// section (clipboard, showToast, sesiFetch, rpc, checklistItems, rt, dst), file-file
// itu TIDAK dipecah pakai import/export per-fungsi (bakal circular). Gantinya satu
// objek `S` (dideklarasi di baris pertama mount(), baru tiap mount()) dioper ke tiap
// install*(S); referensi ke nama yang didefinisikan di file LAIN ditulis S.nama.
// index.js memanggil install*(S) sesuai urutan section aslinya, jadi urutan eksekusi
// runtime sama dengan sebelum dipecah. Bagian yang belum dipecah masih ada langsung
// di file ini.
//
// SCOPING: document.getElementById(...) SENGAJA tidak di-rescope ke container. Aman
// selama cuma SATU halaman yang termount di satu waktu: router.js memanggil unmount()
// halaman lama dan mengosongkan container.innerHTML sebelum mount() halaman baru.
//
// UNMOUNT: handle yang dibutuhkan unmount() dikumpulkan di window.__konvBridge
// (authUnsub, sesiCountCleanup, dismissAcOnOutsideClick, updateOnlineStatus,
// unsubscribeFromSesiRealtime). Selain itu unmount() memanggil
// window.convFlow._cleanup() (MutationObserver, keydown listener, timer) dan melepas
// listener global yang didaftarkan lewat S.onGlobal (_globalOffs). Listener
// document/window baru WAJIB lewat S.onGlobal supaya ikut terlepas.
//
// AUTH: modul ini tidak punya login gate sendiri. router.js baru memanggil mount()
// setelah shared/auth-gate.js lolos (authenticated + whitelisted).
//
// GOTCHA saat memindah/mengubah variabel lintas file: jangan asal rename ke S.nama.
// Pernah ada bug `S.S.nama` (deklarasi ke-rename dobel) yang VALID secara syntax dan
// scope-analysis, jadi lolos semua cek otomatis dan baru meledak (TypeError) di browser.
// Setelah mengubah wiring S, WAJIB smoke-test manual di browser: Cari Cepat, Konversi,
// Kebutuhan RS, Clipboard, Buat SPH, Cari SET Mendekati, Dictionary.

import { KONVERSIAN_MARKUP } from './markup.js';
import { installSesiMachine } from './sesi-machine.js';
import { fitGambar, isLowRes, LOW_RES_PX } from './gambar-fit.js';
import { createSesiPointer, bindSesiPointer, bisaDiResume, decideRestore, withSesiParam } from './sesi-pointer.js';
import { createCariState } from './cari-state.js';
import { buatPenjagaTutup } from './penjaga-tutup.js';
import { createGlobalBindings } from '../crud-produk/siklus-hidup.js'; // registry listener document/window yang bisa dilepas/dipasang lagi (keep-alive)
import { installRealtime } from './realtime.js';
import { installClipboard } from './clipboard.js';
import { installNegoPaket } from './nego-paket.js';
import { installProdukKatalog } from './produk-katalog.js';
import { installSearch } from './search.js';
import { installConverter } from './converter.js';
import { installShortcuts, applyShortcutHints, toggleCheatSheet, isTyping } from '../../../shared/shortcuts.js';
import { installConverterBulk } from './converter-bulk.js';
import { installDictionary } from './dictionary.js';
import { installSetMendekati } from './set-mendekati.js';
import { installSetBanding } from './set-banding.js';
import { picDariEmail } from './pic-login.js';
import { installShiftSelect } from './shift-select.js';
import { installProject } from './project.js';
import { installAutoRecord } from './auto-record.js';
import { installFinishState, hargaRecord } from './finish-state.js';
import { analisisBrand, teksPopupCampur, kenaDikotomi } from './brand-sesi.js';
import { installPermintaanRs } from './permintaan-rs.js';
import { installProsedurDaftar } from './prosedur-daftar.js';
import { installMobileNav } from './mobile.js';
import { installGabungPilih } from './gabung-pilih.js';
import { namaSesiInternal, ringkasIsi } from './sesi-identitas.js';
import { kelompokWaktu } from './riwayat-waktu.js';
import { queryPermintaan, kelompokkanPermintaan, BATAS_PERMINTAAN, frasaRe, pecahSorot, gabungBarang } from './cari-permintaan.js';
// installSph di-lazy-load (dynamic import) -- lihat loadSphLazy() di bawah.

// Independent vendor libs — gak saling bergantung satu sama lain, aman
// di-Promise.all (pola sama kayak kompres-pdf).
//
// FIX (sesi lanjutan, bug ditemukan lewat testing browser beneran):
// /shared/toast.js, /shared/supabase-client.js, dan /shared/auth-session.js
// di bawah ini SEMPET punya suffix `?v=...` (cache-busting) yang GAK ADA di
// 4 modul lain yang juga muat file yang SAMA PERSIS (dashboard/stok/
// export-gambar/crud-produk, semua pakai URL bare tanpa versi). Selama
// navigasi antar-modul SELALU full page reload (window.location.href, cara
// lama "Kembali ke Konversi" dkk kerja), ini gak pernah kelihatan sebagai
// masalah -- tiap reload reset semua state JS dari nol. Begitu nav redesign
// bikin navigasi antar-modul jadi SPA murni (hash-based, TANPA reload),
// loadScript()'s guard (cek `document.querySelector('script[src="..."]')`,
// match STRING PERSIS) gak lagi ngenalin `/shared/toast.js` (dari
// crud-produk) sama `/shared/toast.js?v=20260813a` (dari sini) sebagai file
// yang sama -- keduanya ke-load, `const PNMToast`/`const PNMAuth` di
// declare dua kali di global scope yang sama = SyntaxError
// "Identifier ... has already been declared". Suffix `?v=...` DIHAPUS di
// sini (bukan ditambahin ke 4 modul lain) karena bare URL itu konvensi
// MAYORITAS di codebase ini -- fix yang lebih kecil/lebih aman.
const VENDOR_SCRIPTS_INDEPENDENT = [
  '/shared/toast.js',
];
// Sequential — sama alasan kayak export-gambar: tiap file bergantung ke
// global yang dibikin file sebelumnya (window.supabase -> window.pnmSupabase
// -> window.PNMAuth), gak bisa Promise.all.
const VENDOR_SCRIPTS_SEQUENTIAL = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
  '/shared/supabase-client.js',
  '/shared/auth-session.js',
];


// SECURITY (polishing job, hari ini): parameter kedua opsional `integrity`
// -- SRI hash (Subresource Integrity). Kalau diisi, browser sendiri yang
// nolak nge-eksekusi file itu kalau byte-nya beda dari hash yang
// diharapkan (proteksi kalau CDN-nya suatu saat "salah kirim" versi lain
// dari yang seharusnya, sengaja atau kena kompromi). Sengaja OPSIONAL
// (bukan wajib di semua panggilan `loadScript()`) karena SRI cuma valid
// buat URL yang di-pin ke versi PERSIS (mis. exceljs@4.3.0) -- kalau
// URL-nya masih pakai tag longgar (mis. @supabase/supabase-js@2, yang
// bisa diam-diam resolve ke rilis 2.x manapun kapan saja), nambahin hash
// tetap di sini bakal bikin app ini rusak total begitu paket itu rilis
// versi baru (hash lama gak lagi cocok, browser nolak load, login/semua
// fitur mati) -- itu kenapa 2 vendor lain (`@supabase/supabase-js@2`,
// `docx@8`) masih TANPA integrity di bawah, bukan kelupaan.
function loadScript(src, integrity) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    if (integrity) {
      s.integrity = integrity;
      s.crossOrigin = 'anonymous'; // wajib ada bareng integrity, atau browser blokir scriptnya
    }
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Gagal memuat ' + src));
    document.head.appendChild(s);
  });
}

// exceljs.min.js (lewat dependency regenerator-runtime yang ke-bundle di
// dalamnya) punya pola `try { regeneratorRuntime = i } catch(t) {
// Function("r","regeneratorRuntime = r")(i) }`. Karena bundle-nya jalan di
// strict mode (hasil minifikasi), assignment ke `regeneratorRuntime` yang
// belum pernah dideklarasikan di scope manapun bakal langsung throw
// ReferenceError → jatuh ke catch → fallback-nya pakai `Function(...)`
// (setara eval) buat maksa bikin global. Di CSP yang gak ngizinin
// 'unsafe-eval' (cuma 'wasm-unsafe-eval'), itu diblokir browser dan
// nge-crash separuh jalan lewat inisialisasi bundle-nya, jadi window.ExcelJS
// gak pernah keisi ("ExcelJS is not defined" pas tombol export dipencet).
// Lihat exceljs/exceljs#2345 — bug ini masih terbuka di upstream.
// Fix: predeclare `regeneratorRuntime` sebagai OWN PROPERTY di window
// SEBELUM script exceljs di-load. Begitu property-nya udah ada di objek
// global, assignment bare-identifier `regeneratorRuntime = i` di dalam
// exceljs bisa resolve ke property itu dan berhasil normal — jalur
// try-nya gak pernah gagal, jadi catch/Function(...) gak pernah kepanggil
// sama sekali. Ini BUKAN 'unsafe-eval' dan gak butuh ganti versi/library.
function ensureExceljsEvalWorkaround() {
  if (!('regeneratorRuntime' in window)) {
    window.regeneratorRuntime = undefined;
  }
}

let vendorReady = null;
function ensureVendorScripts() {
  // PERFORMANCE FIX (polishing job -- "web app kerasa lemot", terutama di
  // HP): ini DULU nge-load 5 library berat SEKALIGUS -- exceljs, pdfjs-dist,
  // tesseract.js (OCR, paling berat, ada wasm-nya), jspdf, docx -- setiap
  // kali modul Konversian di-mount, WALAU 90% kunjungan cuma buat search &
  // tambah ke clipboard, gak pernah nyentuh scan gambar/import PDF/export
  // Excel-Word sama sekali. Halaman jadi gak interaktif sampai SEMUA itu
  // kelar didownload+dieksekusi, padahal cuma butuh Supabase (buat search)
  // + toast (buat notifikasi error/sukses) buat mulai jalan.
  // Sekarang ensureVendorScripts() cuma nanggung dua itu -- yang beneran
  // dibutuhin SEMUA orang, tiap kunjungan. Lima library berat lainnya
  // dipindah ke fungsi ensureXxx() masing-masing di bawah (ensureExceljs,
  // ensurePdfJs, ensureTesseract, ensureSphExportLibs), dipanggil (dan
  // baru DI SITU didownload) persis di titik fitur yang butuh -- lihat
  // titik pemanggilannya masing-masing (S.ensureExceljs dkk) di
  // clipboard.js/permintaan-rs.js/sph.js/index.js. Kalau fiturnya emang
  // dipakai, user tetap nunggu download itu -- cuma sekarang NUNGGUNYA pas
  // beneran mau pakai fiturnya, bukan di depan buat semua orang.
  if (window.PNMAuth && window.pnmSupabase && window.PNMToast) {
    return Promise.resolve();
  }
  if (!vendorReady) {
    const independent = Promise.all(VENDOR_SCRIPTS_INDEPENDENT.map(loadScript));
    const sequential = VENDOR_SCRIPTS_SEQUENTIAL.reduce(
      (chain, src) => chain.then(() => loadScript(src)),
      Promise.resolve()
    );
    vendorReady = Promise.all([independent, sequential]);
  }
  return vendorReady;
}

// ══════════════════════════════════════════
// LAZY VENDOR LIBS -- lihat komentar panjang di ensureVendorScripts() di
// atas buat alasannya. Empat fungsi di bawah masing-masing nanggung SATU
// (atau sepasang, kalau memang selalu dipakai bareng) library berat, dan
// masing-masing baru nembak network request PERTAMA KALI dipanggil --
// bukan pas mount(). Semua idempotent (aman dipanggil berkali-kali --
// panggilan kedua dst tinggal balikin promise/cache yang sama, gak
// double-download) dan cache-nya di level MODULE (bukan di S), jadi
// sekali kepanggil di satu sesi buka halaman, gak perlu download ulang
// lagi walau modul ini di-unmount lalu di-mount balik.
// ══════════════════════════════════════════

let exceljsReady = null;
function ensureExceljs() {
  if (window.ExcelJS) return Promise.resolve();
  if (!exceljsReady) {
    ensureExceljsEvalWorkaround(); // HARUS sebelum script-nya keload, lihat komentar di atas fungsi ini
    exceljsReady = loadScript(
      'https://cdn.jsdelivr.net/npm/exceljs@4.3.0/dist/exceljs.min.js',
      'sha384-P7KKlGD3Ng66Ds7oTliLzTnol6DbK+k7PafNYXIBDQ4b5eFWtmqctplDVOxslglR'
    );
  }
  return exceljsReady;
}

let pdfJsReady = null;
function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve();
  if (!pdfJsReady) {
    // workerSrc dulu di-set TELANJANG di top-level module (jalan pas mount(),
    // nunjuk ke pdfjsLib yang cuma ada kalau ensureVendorScripts() udah
    // nge-load-in duluan). Sekarang jadi bagian dari .then() ini -- baru
    // di-set begitu pdf.min.js beneran kelar keload, di titik yang sama
    // dengan pemanggilnya (getPdfPagesBase64/renderPdfFromUrl), bukan lagi
    // diam-diam bergantung ke urutan load vendor scripts yang lain.
    // NOTE: pdf.worker.min.js (di bawah, workerSrc) TIDAK bisa dikasih SRI
    // lewat cara yang sama -- itu bukan <script> tag, tapi di-fetch sendiri
    // sama pdf.js lewat `new Worker(url)` pas dokumen PDF pertama dibuka,
    // dan Web Worker API gak punya atribut `integrity` sama sekali (beda
    // dari <script>/<link>). Ini keterbatasan platform browser, bukan
    // sesuatu yang bisa ditutup dari sisi app ini.
    pdfJsReady = loadScript(
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
      'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e'
    ).then(() => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    });
  }
  return pdfJsReady;
}

let tesseractReady = null;
function ensureTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tesseractReady) tesseractReady = loadScript(
    'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js',
    'sha384-1zP4ZOtlk2FXAOiUArpMuWf7INJJKe/ROfYFAVSeUa11DEfXdKWGiPI3dVma2Gt0'
  );
  return tesseractReady;
}

// jspdf + docx SENGAJA satu paket: keduanya cuma dipakai bareng, di dalam
// satu alur yang sama (sphGenerate() di sph.js -- generate PDF penawaran
// SEKALIGUS versi .docx tabel itemnya, satu tombol "Generate").
let sphExportLibsReady = null;
function ensureSphExportLibs() {
  if (window.jspdf && window.docx) return Promise.resolve();
  if (!sphExportLibsReady) {
    sphExportLibsReady = Promise.all([
      loadScript(
        'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
        'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk'
      ),
      // docx di-pin ke versi persis (8.6.0 = rilis 8.x terbaru yang selama ini
      // di-resolve oleh tag longgar @8), jadi sekarang bisa dikasih SRI.
      loadScript(
        'https://cdn.jsdelivr.net/npm/docx@8.6.0/build/index.umd.js',
        'sha384-4SKfH1E/s1imU9AjjNoxcGV2w4NxAzi4HDrJD7MweJJY+LZrRYDhP05DALqhQ15G'
      ),
    ]);
  }
  return sphExportLibsReady;
}


// pnm-universal.css dulu dianggap "SHARED, tetap nempel selamanya" (biar
// halaman lain yang migrasi belakangan nge-skip re-load) — tapi itu yang
// bikin bug "tema kacau"/"blink aneh" pas balik ke #home atau modul lain:
// begitu di-load sekali, dia gak pernah lepas dari <head> sepanjang sesi
// SPA, dan berisi selector bare/unscoped (header{}, .stat-val, dst) yang
// bocor ke halaman manapun yang kebetulan mount
// setelahnya. Fix: sekarang di-treat sama kayak stylesheet page-scoped
// lainnya (page-konversian-style, kompres-pdf/style.css, dst) — di-load pas
// mount(), DILEPAS pas unmount() (lihat unmount() di bawah). Browser HTTP
// cache bikin re-load ini nyaris instant (URL persis sama, gak berubah),
// jadi gak ada biaya nyata — cuma DOM <link> tag-nya yang gak lagi nempel
// permanen. Kalau nanti crud-produk/dashboard/stok ikut dimigrasi ke SPA
// dan butuh pnm-universal.css juga, mereka pakai pola yang sama: load di
// mount(), lepas di unmount() masing-masing.
const SHARED_LINKS = [
  { id: 'shared-google-fonts', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400&display=swap' },
  // shared-phosphor-icons REMOVED (icon-library convergence pass): every
  // ph-* class in this module -- both markup.js and this file, including
  // the dynamic dark/light knob icon in renderSettingsList() -- was
  // switched to the ti-* (Tabler) set, matching the shared sidebar nav
  // and every other module. This page no longer renders a single
  // Phosphor glyph, so loading that whole second webfont on every mount
  // was pure dead weight.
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
  // Sesi kesepuluh fix (FOUC/blank-then-flash bug — sama kelas bug yang
  // dibenerin di app/pages/home/index.js dan kompres-pdf/export-gambar):
  // dulu ensureStyle() gak nunggu satupun link ini kelar sebelum mount()
  // lanjut ke container.innerHTML — sekarang balikin Promise gabungan biar
  // mount() bisa await-nya duluan.
  return Promise.all([
    ...SHARED_LINKS.map(({ id, href }) => loadLink(id, href)),
    loadLink('page-konversian-style', new URL('./style.css', import.meta.url).href),
    // Lapisan HP: wajib setelah style.css (urutan cascade). Hanya aktif <=640px.
    loadLink('page-konversian-mobile', new URL('./mobile.css', import.meta.url).href),
  ]);
}

let mountedContainer = null;
let _mobileNavCleanup = null;
// Module-level indirection for setSubroute() (real top-level export, near
// the very bottom of this file) to reach switchSubTab(), which stays a
// NESTED function inside mount() -- same pattern/reasoning as
// crud-produk/index.js's _switchView (see that file's comment for the
// full explanation; this is the identical fix for the identical mistake,
// just caught later here because it manifested as a ReferenceError at
// call-time rather than a SyntaxError at parse-time -- the export itself
// WAS correctly placed at top-level already, switchSubTab just wasn't
// reachable from there).
// LAZY-LOAD sph.js (~71KB source): modul ini cuma dibutuhkan begitu user buka
// tab "Buat SPH" di clipboard. Surface ke luar cuma dua global yang SUDAH
// dicek `typeof === 'function'` / `window.sphFlow &&` oleh pemanggilnya
// (clipboard.js switchClipTab, resetChecklistUI) -- jadi sebelum ke-install,
// onSphTabOpen di bawah ini yang jawab, sphFlow belum ada (field SPH memang
// belum pernah terisi, jadi reset() gak ada yang perlu direset).
let _sphMountToken = 0;
function installSphLazyStub(S) {
  const myToken = ++_sphMountToken;
  let loading = null;
  const stub = function () {
    if (!loading) {
      loading = import('./sph.js').then(({ installSph }) => {
        // mount ini sudah di-unmount / diganti mount baru selagi chunk diunduh
        // -> jangan pasang ke DOM lama.
        if (myToken !== _sphMountToken || !mountedContainer) return false;
        installSph(S); // ini menimpa window.onSphTabOpen dengan versi asli
        return true;
      }).catch(err => {
        loading = null; // boleh dicoba lagi pas tab diklik ulang
        console.error('Gagal memuat modul SPH:', err);
        S.showToast?.('Gagal memuat modul SPH, coba klik tab lagi.', 'error');
        return false;
      });
    }
    return loading.then(ok => {
      if (ok && window.onSphTabOpen && window.onSphTabOpen !== stub) window.onSphTabOpen();
    });
  };
  window.onSphTabOpen = stub;
}

let _switchSubTab = null;

// Registry listener global (document/window) yang dipasang selama mount() ini.
// Semua yang lewat S.onGlobal(...) otomatis dilepas di unmount() — termasuk kalau
// mount() crash di tengah jalan (registry-nya di level modul, bukan di bridge).
let _globalOffs = [];

// KEEP-ALIVE (router.js: suspend()/resume()/isDirty()). Rencana: plan-konversian-keepalive-sesi.md, Fase 1-2.
// Registry listener document/window: semua yang lewat S.onGlobal(...) tercatat di sini, jadi bisa
// dilepas saat modul diparkir (suspend) dan dipasang lagi (resume) tanpa menumpuk. `_globalOffs` di atas
// sekarang cuma untuk pembersih NON-listener (ResizeObserver, pembatalan rAF, dst) yang hidup sampai unmount().
const _bindings = createGlobalBindings();
let _suspended = false;
let _lepasSesi = null; // lepas "penahan sesi habis" (PNMGate) saat modul diparkir / dibuang
// Pintu suspend()/resume()/isDirty() level modul ke closure mount() yang aktif (pola sama dengan _syncSesiUrl);
// di-null di unmount(). Modul yang belum selesai mount / sudah dibongkar: isDirty() false, suspend/resume no-op.
let _lifecycle = null;
let _penjagaTutup = null; // handler beforeunload (F5 / tutup tab) selagi ada tulisan sesi yang belum sampai ke server
// Elemen yang menempel ke document.body (bukan container), jadi TIDAK ikut dipindah router ke fragment.
// suspend() mencabutnya dari body dan menyimpannya di sini; resume() memasangnya lagi (listener + isinya utuh).
let _bodyParked = [];

// Angka "generasi" mount. Naik di awal mount() DAN di unmount(), jadi closure lama bisa tanya
// "aku masih mount yang berlaku?" (myMountGen === _mountGen). Dipakai restore sesi + sinkron URL:
// keduanya async / dipicu event, dan bisa kebangun SESUDAH user pindah modul. Tanpa ini mereka
// bisa nulis ?sesi= ke URL modul lain, atau subscribe realtime di modul yang sudah dibongkar.
let _mountGen = 0;
// Pintu setSubroute() (level modul) ke syncSesiUrl() milik mount() yang aktif; di-null di unmount().
let _syncSesiUrl = null;

export async function mount(container, initialSub) {
  const myMountGen = ++_mountGen;
  // Restore sesi (showApp -> restoreSesiIfAny) jalan SESUDAH await auth; kalau modul keburu diparkir, restore-nya
  // ditunda sampai resume(). Dideklarasikan di awal supaya tidak kena TDZ dari fungsi di bawah.
  let _pendingRestore = false;
  const S = {}; // shared cross-module state (hasil pecahan konversian/index.js)
  // Pasang listener ke document/window DAN daftarkan pelepasnya buat unmount().
  // Pakai ini (bukan addEventListener langsung) buat semua listener global baru.
  // Mengembalikan fungsi off() kalau mau dilepas lebih awal.
  S.isParked = () => _suspended; // dibaca realtime.js: jangan subscribe channel sesi selagi modul diparkir
  S.onGlobal = function onGlobal(target, type, fn, opts) {
    _bindings.pasang(target, type, fn, { opsi: opts });
    // Dipanggil saat modul sedang terparkir (mis. modal dibuka oleh kerja async yang telat): jangan sampai
    // listener-nya hidup di modul lain. resume() yang akan memasangnya lagi.
    if (_suspended) _bindings.lepas();
    return () => { _bindings.hapus(target, type, fn); };
  };
  // Pointer "sesi yang lagi kupegang di tab ini" (lihat sesi-pointer.js buat alasan sessionStorage
  // + uid akun). Dibikin SEDINI mungkin di sini, bukan dekat installSesiMachine: listener auth di
  // bawah memakainya, dan itu lebih awal di mount() daripada pemasangan mesin sesi.
  // Akses window.sessionStorage sendiri bisa melempar (mode privat tertentu) → dibungkus.
  const sesiPointer = createSesiPointer({
    storage: (() => { try { return window.sessionStorage; } catch { return null; } })(),
    getUid: () => S.currentUser && S.currentUser.id,
  });
  S.sesiPointer = sesiPointer;
  // Pencarian terakhir di tab ini (tahan F5), sessionStorage + uid akun seperti pointer di atas. Lihat cari-state.js.
  S.cariState = createCariState({
    storage: (() => { try { return window.sessionStorage; } catch { return null; } })(),
    getUid: () => S.currentUser && S.currentUser.id,
  });
  // Konversi Berjalan: kartu mana yang lagi "Lihat isi"-nya kebuka + cache isi per
  // sesi (dibuang kalau updated_at/jumlah item berubah) — biar re-render list
  // (Realtime, refresh) gak nutup isi yang lagi dibaca dan gak fetch ulang terus.
  S.sesiPeekOpen = new Set();
  S.sesiPeekCache = new Map();
  // kode_produk -> link e-Katalog bersih (atau null) buat kolom Link di Copy ke Sheet.
  // Diisi attachLinks(); per mount, jadi link yang baru dibenerin di modul lain ikut
  // ke-refresh begitu halaman ini dibuka lagi.
  S.linkCache = new Map();
  // BUGFIX 2026-09-15: escapeHtmlAttr dulu cuma didefinisikan+ditempel ke S di
  // dalam installPermintaanRs(S) (lihat permintaan-rs.js), yang baru dipanggil
  // MENJELANG AKHIR mount() -- tapi installRealtime(S), yang dipanggil jauh
  // lebih awal, langsung butuh S.escapeHtmlAttr secara SINKRON lewat
  // setClipHeaderCollapsed(...) kalau CLIP_HEADER_COLLAPSE_KEY di sessionStorage
  // udah kesimpen 'collapsed' dari sesi sebelumnya (updateClipHeaderCompact()
  // manggil S.escapeHtmlAttr langsung pas install, bukan nunggu event). Efeknya:
  // "S.escapeHtmlAttr is not a function" throw SINKRON di tengah mount(), yang
  // bikin sisa mount() (termasuk installPermintaanRs/installDictionary yang
  // ngerakit window.__konvBridge) gak pernah kejalanin -- router.js manggil
  // `await mod.mount(...)` tanpa try/catch (lihat router.js render()), jadi
  // currentPage juga gak pernah keisi, dan listener document-level yang udah
  // sempet dipasang installClipboard(S) SEBELUM crash (__konvDismissAcOnOutsideClick)
  // jadi gak pernah kelepas di unmount -- nempel selamanya dan makin lama makin
  // numpuk tiap percobaan buka halaman ini gagal, tiap klik di halaman LAIN pun
  // ikut lempar error karena '.search-wrap' punya halaman ini udah gak ada lagi
  // di DOM. Fix: definisikan escapeHtmlAttr di sini, secepat mungkin setelah S
  // dibikin -- sebelum install* manapun dipanggil -- biar gak lagi bergantung ke
  // urutan install*(S). Definisi lokal di permintaan-rs.js (S.escapeHtmlAttr =
  // escapeHtmlAttr) dibiarkan; dia cuma nimpa ulang fungsi yang identik.
  S.escapeHtmlAttr = function escapeHtmlAttr(s) {
    return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  };
  // Security: field `link`/`link_v6` datang dari database (diisi manual lewat
  // form), bukan sesuatu yang bisa kita percaya begitu aja buat langsung
  // ditaruh di href. Tanpa ini, value seperti "javascript:..." bisa kesimpen
  // dan jalan pas link-nya diklik. Cuma izinkan http(s) -- skema lain (atau
  // string kosong/invalid) dianggap gak aman buat dijadiin href.
  S.isSafeHttpUrl = function isSafeHttpUrl(u) {
    return /^https?:\/\//i.test(String(u == null ? '' : u).trim());
  };
  // Klasifikasi isi kolom link_v6. isSafeHttpUrl di atas cuma ngecek PREFIX
  // http(s)://, jadi value kayak "https://katalog.inaproc.id/.../robust-mayor-s-5
  // UPDATE HARGA TAPI MASIH NYANTOL ORDERAN" (URL + catatan tim yang kebawa
  // dari Google Sheet lewat sync) ikut lolos dan ke-label "Ada di e-Katalog v6".
  // Label/hyperlink/copy/export/SPH cuma boleh nyala buat state 'bersih':
  //   kosong  -> gak ada isi
  //   invalid -> ada teks tapi bukan URL (mis. "-", "N/A")
  //   bersih  -> URL doang, tanpa teks tambahan apa pun
  //   catatan -> ada URL TAPI ada teks lain di sekitarnya (perlu dicek manual)
  S.parseLinkV6 = parseLinkV6;
  // Shortcut: balikin URL-nya HANYA kalau bersih, selain itu null.
  // "Belum firm": link_v6 ada catatan tambahan (mis. "UPDATE HARGA ...", "SINGLE
  // USE") = produk belum final di e-Katalog -> JANGAN dipakai buat konversian.
  // Cuma berlaku di mode e-Katalog (di mode Swasta link_v6 memang gak relevan).
  // `swasta`: true = mode Swasta (gak difilter). Default ikut S.modeSwasta;
  // jalur Converter/Cari SET pakai S.modeSwastaOutput.
  S.isProdukFirm = function isProdukFirm(r) {
    return S.parseLinkV6(r && r.link_v6).state !== 'catatan';
  };
  S.filterFirm = function filterFirm(rows, swasta) {
    const modeSwasta = (swasta === undefined) ? S.modeSwasta : swasta;
    return (modeSwasta || !Array.isArray(rows)) ? rows : rows.filter(S.isProdukFirm);
  };
  S.cleanLinkV6 = function cleanLinkV6(raw) {
    const r = S.parseLinkV6(raw);
    return r.state === 'bersih' ? r.url : null;
  };
  // Lazy vendor-lib loaders (lihat komentar panjang di ensureVendorScripts()/
  // ensureExceljs() dkk di atas file ini) -- ditempel ke S di sini, sepagi
  // mungkin, biar semua install*(S) di bawah (clipboard.js, permintaan-rs.js,
  // sph.js) bisa manggil S.ensureExceljs()/S.ensurePdfJs()/S.ensureTesseract()/
  // S.ensureSphExportLibs() persis di titik fitur beratnya masing-masing
  // dipakai, bukan nunggu semuanya keload di depan buat semua orang.
  S.ensureExceljs = ensureExceljs;
  S.ensurePdfJs = ensurePdfJs;
  S.ensureTesseract = ensureTesseract;
  S.ensureSphExportLibs = ensureSphExportLibs;
  mountedContainer = container;
  await Promise.all([ensureStyle(), ensureVendorScripts()]);
  container.innerHTML = KONVERSIAN_MARKUP;

  // ── theme-init: DIHAPUS dari sini. Dulu tiap halaman menyetel <html data-theme>
  // sendiri saat mount() (fallback ke prefers-color-scheme), sementara halaman
  // lain tidak -> tema "loncat" saat pindah halaman. Sekarang tema dipasang
  // SEKALI, sinkron di <head>, oleh shared/theme-init.js (window.PNMTheme). ──

  // ── inline script #2 (conv-flow-ux) — "menumpang" di atas elemen export/
  // drive modal, gak pernah mengubah konversian.js. Diposisikan sebelum
  // konversian.js jalan, sama seperti urutan aslinya di HTML (elemen yang
  // dia pegang sudah ada di markup yang barusan di-inject, jadi urutan
  // relatif terhadap konversian.js gak masalah — dia cuma nempel listener). ──

/* ============================================================
   CONVERSION FLOW UX — loading → success/error state untuk
   Export ke Excel & Simpan ke Drive, plus nyalain centang di
   stepper #conv-steps.
   ------------------------------------------------------------
   PENTING: script ini SENGAJA gak mengubah konversian.js sama
   sekali — cuma "menumpang" di atas elemen yang sudah ada:
     • Deteksi klik #btn-export / #btn-drive-upload → tau aksi mana
       yang jalan (buat ganti judul modal & step mana yg ditandai).
     • Amati teks #progress-label ("N / N") → tau kapan proses
       selesai, lalu tampilkan state sukses di modal yang sama
       (bukan modal yang tiba-tiba hilang tanpa konfirmasi).
     • Best-effort ambil link Drive dari input #rec-link (field itu
       tampaknya keisi otomatis setelah upload) buat tombol
       "Buka di Drive". Kalau kosong, tombol itu disembunyikan —
       gak ditebak-tebak.
   Kalau mau hasil yang lebih presisi (nama file & link asli dari
   response API, bukan tebakan dari DOM), konversian.js bisa manggil
   langsung setelah request berhasil/gagal:
     window.convFlow.showSuccess('export'|'drive', { filename, driveUrl, subtitle })
     window.convFlow.showError('export'|'drive', 'pesan error')
   ============================================================ */
(function(){
  function ready(fn){ document.readyState==='loading' ? document.addEventListener('DOMContentLoaded',fn) : fn(); }

  ready(function(){
    var overlay = document.getElementById('export-modal');
    var progressLabel = document.getElementById('progress-label');
    var modalTitle = document.getElementById('modal-title');
    var viewLoading = document.getElementById('export-modal-loading');
    var viewSuccess = document.getElementById('export-modal-success');
    var viewError = document.getElementById('export-modal-error');
    if(!overlay || !progressLabel || !viewLoading || !viewSuccess) return;

    var stepExport = document.getElementById('btn-export');
    var stepDrive = document.getElementById('btn-drive-upload');
    var btnRecord = document.getElementById('btn-record');
    var btnClearAll = document.getElementById('btn-clear-all');

    var COPY = {
      export: {
        loadingTitle: 'Menyiapkan Export…',
        successTitle: 'Export berhasil',
        successSub: function(){
          var n = (document.getElementById('clip-total')||{}).textContent || '0';
          return n + ' produk sudah masuk ke file Excel.';
        },
        nextLabel: 'Lanjut: Simpan ke Drive',
        get nextTarget(){ return stepDrive; },
        get step(){ return stepExport; }
      },
      drive: {
        loadingTitle: 'Mengunggah ke Drive…',
        successTitle: 'Tersimpan ke Drive',
        successSub: function(){ return 'File sudah ada di folder Drive sesi ini.'; },
        nextLabel: 'Lanjut: Record Konversi',
        get nextTarget(){ return btnRecord; },
        get step(){ return stepDrive; }
      }
    };

    var currentAction = 'export';
    var watching = false;
    var doneShown = false;
    // Khusus step 'drive': konversian.js sekarang manggil window.convFlow.
    // showSuccess/showError('drive', ...) LANGSUNG di titik yang beneran tau
    // hasilnya (lihat uploadKonversianToDrive) — itu jalur utama & normalnya
    // selalu kepakai dalam beberapa detik. Timer di bawah ini MURNI jaring
    // pengaman kalau ternyata gak ada sinyal apa pun yang pernah datang dalam
    // waktu wajar — itu tandanya proses upload-nya malah GAK PERNAH MULAI
    // (mis. ke-block guard clause di konversian.js sebelum sempat nelpon API,
    // atau error lain yang gak ketangkep) — BUKAN tanda "kemungkinan besar
    // berhasil". Makanya di sini kita tampilin state ERROR yang jujur, bukan
    // sukses palsu.
    var driveTimeoutTimer = null;
    var DRIVE_TIMEOUT_MS = 15000;

    function resetToLoading(action){
      currentAction = action;
      doneShown = false;
      watching = true;
      if(activePollTimer){ clearInterval(activePollTimer); activePollTimer = null; }
      if(driveTimeoutTimer){ clearTimeout(driveTimeoutTimer); driveTimeoutTimer = null; }
      var locBox = document.getElementById('conv-location');
      if(locBox) locBox.style.display = 'none';
      currentLocationPath = null;
      var c = COPY[action];
      if(modalTitle) modalTitle.textContent = c.loadingTitle;
      viewLoading.style.display = '';
      viewSuccess.style.display = 'none';
      if(viewError) viewError.style.display = 'none';
      if(c.step) c.step.classList.add('is-loading');
      if(action === 'drive'){
        driveTimeoutTimer = setTimeout(function(){
          driveTimeoutTimer = null;
          if(watching && currentAction === 'drive' && !doneShown){
            window.convFlow.showError('drive', 'Gak ada konfirmasi dari proses upload setelah 15 detik — kemungkinan prosesnya gak sempat mulai (cek notifikasi toast di pojok layar buat alasannya, mis. sesi ini belum ada Permintaan RS/tanggal, atau sesi login kedaluwarsa), bukan berarti sudah pasti berhasil. Cek folder Drive-nya manual dulu sebelum coba lagi.');
          }
        }, DRIVE_TIMEOUT_MS);
      }
    }

    if(stepExport) stepExport.addEventListener('click', function(){ if(!stepExport.disabled) resetToLoading('export'); });
    if(stepDrive) stepDrive.addEventListener('click', function(){ if(!stepDrive.disabled) resetToLoading('drive'); });
    if(btnClearAll) btnClearAll.addEventListener('click', function(){
      [stepExport, stepDrive].forEach(function(el){ if(el) el.classList.remove('is-done','is-loading','is-nudge'); });
      if(driveTimeoutTimer){ clearTimeout(driveTimeoutTimer); driveTimeoutTimer = null; }
    });

    function ensureOpen(){
      overlay.classList.add('show');
      overlay.classList.add('open');
      overlay.style.display = 'flex';
    }
    // userClosing: dinyalain SEBELUM kita nutup overlay lewat jalur yang kita
    // kontrol sendiri (tombol Tutup, Esc, atau "Lanjut"). overlayObs di bawah
    // pakai flag ini buat bedain "user yang nutup" vs "ke-tutup sendiri" (mis.
    // konversian.js masih punya rutinitas lama yang nutup modal ini begitu
    // proses upload kelar) — kalau bukan dari flag ini, modal dibuka lagi,
    // gak boleh ilang tanpa user yang mutusin nutup.
    var userClosing = false;
    function closeModal(){
      userClosing = true;
      overlay.classList.remove('show','open');
      overlay.style.display = 'none';
      setTimeout(function(){ userClosing = false; }, 0);
    }

    var driveOpenChip = document.getElementById('conv-step-drive-open');
    var driveHintEl = document.getElementById('conv-step-drive-hint');

    // currentLocationPath: path folder yang PASTI, dikirim konversian.js lewat
    // window.convFlow.showSuccess('drive', {locationPath}) tepat pas upload
    // beneran kelar (lihat uploadKonversianToDrive di konversian.js — folder-nya
    // "{tahun dari tanggal Permintaan RS} / {Nama Sales}", BUKAN nama RS/tahun
    // sekarang). buildLocationPath() di bawah cuma fallback KALAU BELUM ADA
    // locationPath asli (mis. modal masih di fase loading, atau timeout jaga-jaga
    // di resetToLoading kepicu tanpa convFlow sempat manggil) — makanya dia juga
    // dibikin sedeket mungkin sama pola aslinya (sales + tahun), bukan RS.
    var currentLocationPath = null;
    function buildLocationPath(){
      var sales = ((document.getElementById('inp-sales')||{}).value || '').trim();
      var year = new Date().getFullYear();
      return sales ? (year + ' / ' + sales) : (year + ' / Konversi');
    }
    function resolveLocationPath(){
      return currentLocationPath || buildLocationPath();
    }

    function setLocationReady(url){
      var box = document.getElementById('conv-location');
      var status = document.getElementById('conv-location-status');
      var actions = document.getElementById('conv-location-actions');
      var openLink = document.getElementById('conv-location-open');
      box.style.display = 'block';
      status.className = 'conv-location-status is-ready';
      status.innerHTML = '<i class="ti ti-circle-check"></i> Link folder ketemu — file ada di sini.';
      actions.style.display = 'flex';
      openLink.href = url;
      if(driveOpenChip){ driveOpenChip.href = url; driveOpenChip.classList.add('show'); }
      if(driveHintEl) driveHintEl.textContent = '✓ Tersimpan · ' + resolveLocationPath();
    }

    function setLocationPending(){
      var box = document.getElementById('conv-location');
      var status = document.getElementById('conv-location-status');
      var actions = document.getElementById('conv-location-actions');
      box.style.display = 'block';
      document.getElementById('conv-location-path').textContent = resolveLocationPath();
      status.className = 'conv-location-status is-pending';
      status.innerHTML = '<i class="ti ti-loader-2"></i> Nyari link folder…';
      actions.style.display = 'none';
    }

    function setLocationUnknown(){
      var status = document.getElementById('conv-location-status');
      var actions = document.getElementById('conv-location-actions');
      status.className = 'conv-location-status is-unknown';
      status.innerHTML = '<i class="ti ti-alert-triangle"></i> Link otomatis belum ketemu — file kemungkinan sudah ada, cek langsung di folder Drive di atas.';
      actions.style.display = 'none';
      if(driveHintEl) driveHintEl.textContent = '✓ Tersimpan · ' + resolveLocationPath() + ' · link belum ketemu';
    }

    var activePollTimer = null;
    function pollForDriveLink(maxTries, intervalMs){
      var tries = 0;
      var recLink = document.getElementById('rec-link');
      if(activePollTimer) clearInterval(activePollTimer);
      activePollTimer = setInterval(function(){
        tries++;
        var val = recLink ? (recLink.value || '') : '';
        if(/^https?:\/\//.test(val)){
          clearInterval(activePollTimer); activePollTimer = null;
          setLocationReady(val);
        } else if(tries >= maxTries){
          clearInterval(activePollTimer); activePollTimer = null;
          setLocationUnknown();
        }
      }, intervalMs);
    }

    var copyBtn = document.getElementById('conv-location-copy');
    if(copyBtn) copyBtn.addEventListener('click', function(){
      var url = document.getElementById('conv-location-open').href;
      if(!url) return;
      var reset = function(){ copyBtn.classList.remove('copied'); copyBtn.innerHTML = '<i class="ti ti-copy"></i> Salin link'; };
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
        .then(function(){
          copyBtn.classList.add('copied');
          copyBtn.innerHTML = '<i class="ti ti-check"></i> Tersalin!';
          setTimeout(reset, 1600);
        })
        .catch(function(){ /* clipboard API gak tersedia — link tetap kelihatan & bisa diklik/disalin manual */ });
    });

    function showSuccess(){
      if(doneShown) return;
      doneShown = true;
      watching = false;
      if(driveTimeoutTimer){ clearTimeout(driveTimeoutTimer); driveTimeoutTimer = null; }
      var c = COPY[currentAction];
      if(c.step){ c.step.classList.remove('is-loading'); c.step.classList.add('is-done'); }

      document.getElementById('conv-success-title').textContent = c.successTitle;
      document.getElementById('conv-success-sub').textContent = c.successSub();
      document.getElementById('conv-success-file').style.display = 'none';

      var locBox = document.getElementById('conv-location');
      if(currentAction === 'drive'){
        var recLink = document.getElementById('rec-link');
        var val = recLink ? (recLink.value || '') : '';
        if(/^https?:\/\//.test(val)){
          document.getElementById('conv-location-path').textContent = resolveLocationPath();
          setLocationReady(val);
        } else {
          setLocationPending();
          pollForDriveLink(10, 400); // nyoba ~4 detik sebelum nyerah & bilang jujur
        }
      } else {
        locBox.style.display = 'none';
      }

      var nextBtn = document.getElementById('conv-success-next');
      if(c.nextTarget && !c.nextTarget.disabled){
        nextBtn.style.display = 'flex';
        nextBtn.innerHTML = c.nextLabel + ' <i class="ti ti-arrow-right"></i>';
        if(c.nextTarget === stepDrive){
          // Export -> Simpan ke Drive itu SATU overlay yang sama, cuma ganti
          // tahap. Sebelumnya modal ditutup dulu (closeModal) lalu nunggu
          // 150ms berharap konversian.js buka lagi buat mulai upload — kalau
          // itu telat/gak kejadian, user ngeliatnya modal "ilang abis Lanjut".
          // Sekarang kita pegang kendali penuh: pindah ke state loading di
          // overlay yang SAMA tanpa pernah nutup dulu, baru trigger klik asli
          // biar konversian.js jalanin upload beneran + isi progress-label.
          nextBtn.onclick = function(){
            resetToLoading('drive');
            ensureOpen();
            setTimeout(function(){ c.nextTarget.click(); }, 50);
          };
        } else {
          // Drive -> Record Konversi buka MODAL LAIN (#record-modal), jadi
          // overlay export-modal ini memang harus ditutup dulu.
          nextBtn.onclick = function(){ closeModal(); setTimeout(function(){ c.nextTarget.click(); }, 150); };
        }
      } else {
        nextBtn.style.display = 'none';
      }

      viewLoading.style.display = 'none';
      if(viewError) viewError.style.display = 'none';
      viewSuccess.style.display = 'flex';
      ensureOpen();
      // Fokus ke tombol "Lanjut" supaya langkah berikutnya (Drive → Record) cukup tekan Enter.
      if(nextBtn && nextBtn.style.display !== 'none'){ setTimeout(function(){ try{ nextBtn.focus(); }catch(e){} }, 60); }
    }

    var closeBtn = document.getElementById('conv-success-close');
    if(closeBtn) closeBtn.addEventListener('click', closeModal);
    var errCloseBtn = document.getElementById('conv-error-close');
    if(errCloseBtn) errCloseBtn.addEventListener('click', function(){
      var c = COPY[currentAction];
      if(c && c.step) c.step.classList.remove('is-loading');
      closeModal();
    });

    // Esc cuma boleh nutup pas lagi nunjukin state sukses/error — di state
    // loading sengaja gak ada cara nutup (gak ada tombol Tutup juga di situ),
    // biar user gak ninggalin proses yang masih jalan ngerasa udah kelar.
    function __convFlowEscHandler(e){
      if(e.key !== 'Escape') return;
      var isOpen = overlay.style.display !== 'none' && (overlay.classList.contains('show') || overlay.classList.contains('open'));
      if(!isOpen) return;
      var onSuccess = viewSuccess.style.display !== 'none';
      var onError = viewError && viewError.style.display !== 'none';
      if(onSuccess || onError) closeModal();
    }
    S.onGlobal(document, 'keydown', __convFlowEscHandler); // dilepas saat diparkir / di-unmount (registry S.onGlobal)

    // Deteksi progres selesai lewat teks "N / N" di #progress-label
    var obs = new MutationObserver(function(){
      if(!watching) return;
      var m = (progressLabel.textContent||'').trim().match(/^(\d+)\s*\/\s*(\d+)$/);
      if(m && m[2] !== '0' && m[1] === m[2]){
        setTimeout(showSuccess, 350); // jeda dikit biar 100% kelihatan dulu
      }
    });
    obs.observe(progressLabel, {childList:true, characterData:true, subtree:true});

    // Jaring pengaman: modal ini CUMA boleh ilang lewat closeModal() kita
    // sendiri (tombol Tutup, Esc, atau "Lanjut" — semuanya set userClosing).
    // Kalau overlay ke-hide dari jalur lain (mis. konversian.js masih punya
    // rutinitas lama yang nutup modal begitu request kelar — baik SEBELUM
    // showSuccess sempat kepanggil, MAUPUN SESUDAH state sukses/error udah
    // ditampilkan), buka lagi. User yang mutusin kapan modal ini nutup, bukan
    // proses async yang kelar duluan.
    var overlayObs = new MutationObserver(function(){
      if(userClosing) return; // ini emang kita yang nutup, biarin
      var hidden = overlay.style.display === 'none' || (!overlay.classList.contains('show') && !overlay.classList.contains('open'));
      if(!hidden) return;
      if(doneShown){
        // Udah nunjukin sukses/error, tapi ke-tutup sendiri — buka lagi apa
        // adanya, jangan reset ke loading.
        ensureOpen();
        return;
      }
      if(watching){
        var m = (progressLabel.textContent||'').trim().match(/^(\d+)\s*\/\s*(\d+)$/);
        if(m && m[2] !== '0' && m[1] === m[2]) showSuccess();
      }
    });
    overlayObs.observe(overlay, {attributes:true, attributeFilter:['class','style']});

    // API publik buat konversian.js panggil langsung — INI JALUR UTAMA sekarang
    // buat step 'drive', karena gak ada sinyal DOM yang bisa dipercaya buat tau
    // kapan upload-nya kelar (lihat komentar di driveTimeoutTimer di atas).
    // opts.locationPath = path folder ASLI ("{tahun} / {namaSales}", sesuai
    // struktur folder yang beneran dipakai uploadKonversianToDrive), bukan
    // tebakan — pakai ini kalau ada, baru fallback ke buildLocationPath().
    window.convFlow = {
      showSuccess: function(action, opts){
        opts = opts || {};
        currentAction = action; watching = false; doneShown = false;
        if(opts.locationPath) currentLocationPath = opts.locationPath;
        if(opts.subtitle) COPY[action].successSub = function(){ return opts.subtitle; };
        showSuccess();
        if(opts.filename){
          document.getElementById('conv-success-filename').textContent = opts.filename;
          document.getElementById('conv-success-file').style.display = 'flex';
        }
        if(opts.driveUrl){
          if(activePollTimer){ clearInterval(activePollTimer); activePollTimer = null; } // udah tau linknya pasti, gak perlu nunggu poll rec-link lagi kelar (biar gak ke-overwrite jadi 'unknown' beberapa detik kemudian)
          document.getElementById('conv-location-path').textContent = resolveLocationPath();
          setLocationReady(opts.driveUrl);
        }
      },
      showError: function(action, message){
        currentAction = action; watching = false; doneShown = false;
        var c = COPY[action]; if(c && c.step) c.step.classList.remove('is-loading');
        var errSub = document.getElementById('conv-error-sub');
        if(errSub) errSub.textContent = message || 'Terjadi kendala saat memproses. Cek koneksi lalu ulangi.';
        viewLoading.style.display = 'none';
        viewSuccess.style.display = 'none';
        if(viewError) viewError.style.display = 'flex';
        ensureOpen();
      },
      // BUGFIX: sebelumnya stepper Export/Drive (centang is-done, teks "✓
      // Tersimpan · path", link "Buka di Drive") CUMA direset pas klik "Hapus
      // Semua" (lihat btnClearAll listener di atas) — gak pernah direset pas
      // Selesaikan Sesi / Mulai Sesi Baru / buka sesi lain / hapus sesi, jadi
      // begitu pindah ke sesi berikutnya, stepper masih nunjukin status
      // "Tersimpan" dari sesi SEBELUMNYA (lihat screenshot laporan bug).
      // reset() dipanggil dari konversian.js di titik reset terpusat yang
      // sudah ada (resetChecklistUI() — dipakai jua sama resetSsReferences()
      // & unsubscribeFromSesiRealtime()), bukan bikin titik reset baru lagi.
      reset: function(){
        currentAction = 'export';
        watching = false;
        doneShown = false;
        if(activePollTimer){ clearInterval(activePollTimer); activePollTimer = null; }
        if(driveTimeoutTimer){ clearTimeout(driveTimeoutTimer); driveTimeoutTimer = null; }
        currentLocationPath = null;
        [stepExport, stepDrive].forEach(function(el){ if(el) el.classList.remove('is-done','is-loading','is-nudge'); });
        var locBox = document.getElementById('conv-location');
        if(locBox) locBox.style.display = 'none';
        if(driveOpenChip){ driveOpenChip.classList.remove('show'); driveOpenChip.removeAttribute('href'); }
        if(driveHintEl) driveHintEl.textContent = 'Aktif setelah Export selesai';
        if(modalTitle) modalTitle.textContent = COPY.export.loadingTitle;
        closeModal(); // jaga-jaga kalau kepanggil pas modal masih kebuka
      },
      // Dipanggil saat export dibatalkan di tengah jalan (dialog pre-flight → "Kembali & lengkapi"):
      // bersihkan spinner langkah 1 & tutup overlay progres tanpa menandai sukses/error.
      cancelPending: function(){
        watching = false; doneShown = false;
        [stepExport, stepDrive].forEach(function(el){ if(el) el.classList.remove('is-loading'); });
        closeModal();
      },
      // Ditambahin buat SPA migration (bukan bagian asli) — dipanggil dari
      // unmount() di index.js biar observer/listener modul ini gak nyisa
      // nempel ke document/elemen yang udah kehapus pas ganti route.
      _cleanup: function(){
        obs.disconnect();
        overlayObs.disconnect();
        if(activePollTimer){ clearInterval(activePollTimer); activePollTimer = null; }
        if(driveTimeoutTimer){ clearTimeout(driveTimeoutTimer); driveTimeoutTimer = null; }
      }
    };
  });
})();


  // ── inline script #3 (theme toggle bind) — posisi asli di HTML ada
  // SEBELUM <script src="konversian.js">, jadi urutannya dipertahankan
  // di sini juga (gak bergantung ke apapun dari konversian.js, cuma bind
  // tombol #theme-toggle). ──

/* Theme toggle — tombol #theme-toggle halaman ini cuma "remote control".
   Semua state/penyimpanan tema ada di window.PNMTheme (shared/theme-init.js),
   SATU-SATUNYA sumber kebenaran, yang menulis <html data-theme> + localStorage
   'theme'. Penting: bind() dulu memanggil applyTheme(currentTheme()) saat
   mount, yang diam-diam MENULIS tema hasil fallback sistem ke localStorage
   sebagai "pilihan manual" -- hanya dengan membuka Konversian, preferensi
   "ikut sistem" pengguna hilang. Sekarang bind() cuma menyinkronkan ikon,
   tanpa menulis apa pun. */
(function(){
  function syncIcon(theme){
    var icon = document.getElementById('theme-icon');
    if (icon) {
      icon.className = theme === 'dark' ? 'ti ti-sun' : 'ti ti-moon';
    }
  }
  function bind(){
    var btn = document.getElementById('theme-toggle');
    if (!btn || btn.dataset.themeBound) return;
    btn.dataset.themeBound = '1';
    var T = window.PNMTheme;
    syncIcon(T ? T.get() : document.documentElement.getAttribute('data-theme'));
    // ikut berubah kalau toggle di sidebar/tab lain/OS yang mengganti tema.
    // Berhenti langganan yang lama dulu: bind() jalan lagi tiap Konversian di-mount ulang.
    if (T) {
      if (window.__konvThemeUnsub) window.__konvThemeUnsub();
      window.__konvThemeUnsub = T.subscribe(syncIcon);
    }
    btn.addEventListener('click', function(e){
      e.preventDefault();
      if (T) T.toggle();
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();

  // ── konversian.js + sph-module.js (urutan asli: konversian.js dulu, baru
  // sph-module.js — sph-module.js baca fungsi/variabel dari konversian.js
  // lewat shared scope, lihat komentar di kepala sph-module.js sendiri). ──
// ═══ COORD LOG (baca dulu sebelum edit — file ini kepakai/kesentuh 2+ sesi Claude paralel) ═══
// 2026-12-10: EXPORT EXCEL — kolom "Pagu" di sheet KEBUTUHAN RS (clipboard.js + kebutuhan-kolom.js baru + tesnya). Kolom (pagu_satuan item, basis sama dgn kolom Harga) disisipkan setelah Qty Diminta HANYA kalau minimal satu item di sheet itu punya pagu; kalau tak ada pagu, layout identik export lama. Kolom Pagu ikut di-merge vertikal utk kebutuhan bundle & tampil juga di baris "Tidak tersedia". Nomor kolom sheet ini sekarang dari kolomKebutuhan(), bukan hardcode. SPH (sph.js) TIDAK tersentuh — SPH baca S.clipboard, bukan file Excel hasil export — Claude
// 2026-11-25: REDESAIN PANEL KONVERSI Fase 4 (kepadatan & tata letak, front-end saja; markup.js + clipboard.js + permintaan-rs.js + style.css) — (a) header panel: Minta Bantuan, Ubah RS/Sales/PIC (#clip-header-toggle), Keluar dari Sesi (#btn-leave-sesi) dan Hapus semua (#btn-clear-all, tetap berkonfirmasi) pindah ke menu ⋯ (#clip-more-btn/#clip-more-menu, position:fixed, placeClipMore di clipboard.js); ID & handler lama TIDAK diubah, cuma pindah DOM; tombol ⋯ bertitik amber saat sesi "butuh bantuan"; Selesaikan Sesi tetap kelihatan. (b) badge tab Kebutuhan RS = jumlah PENDING (bukan total) + tooltip, centang hijau bila 0. (c) baris clipboard (renderClipItemHtml): nama+ikon verified/stok | harga+stepper, kode di baris 2; tag SET hanya bila campuran (#clip-list.is-mixed); chip "N stok belum lengkap" (#clip-stok-chip, klik = saring .only-stok-warn) menggantikan label berulang; stokKelas()/stokIkonHtml(). (d) baris Kebutuhan RS: ikon peringatan stok di baris ringkas (stokWarnIconKb), "Ubah produk"/"Batal" jadi <button class=kb-link-btn> (Batal netral); .mi tidak lagi mono. (e) footer: Record Konversi penuh lebar di atas, Export→Drive baris sekunder (CSS saja). Lebar panel/drag divider SUDAH ada (CLIP_WIDTH_KEY) — tidak dibuat ulang — Claude
// 2026-11-25: REDESAIN PANEL Fase 1a — KOREKSI: CTA #btn-sesi-empty-start di empty state dihapus (dobel dengan #btn-sesi-baru di toolbar yang kini selalu tampil, dan gaya .pr-add-clip-btn jadi tile vertikal). Teks empty state menunjuk ke tombol toolbar; handler/referensi btnSesiEmptyStart di clipboard.js dibuang — Claude
// 2026-11-25: REDESAIN PANEL KONVERSI Fase 3 (Picker produk, permintaan-rs.js + style.css + picker-relevansi.js baru, front-end saja) — baris picker tetap <label class="kb-picker-row"> (seluruh baris = toggle); checkbox asli disembunyikan SECARA VISUAL (class kb-picker-cb, opacity:0 — JANGAN display:none, shift-select.js menyaring lewat getClientRects). Terpilih = tint (.is-sel) + centang kanan, qty cuma di baris terpilih, chip produk terpilih di atas daftar (× = lepas centang lewat event change). Urutan/grup Cocok·Lainnya dari picker-relevansi.js (token nama kebutuhan vs kode+nama produk; Lainnya ciut, state di pickerMoreOpen; mengetik di kolom cari = daftar datar). Ringkasan "→ KODE" di atas picker dihapus saat mode pilih. Markup tombol "Centang yang tampil" (data-picker-selvis) dipulihkan — handler di shift-select.js masih ada tapi markup-nya hilang sejak clipboardPickerHtml pindah dari dictionary.js. Payload pick-confirm TIDAK berubah (atribut data-picker-check/data-kode/data-produk-id/data-picker-qty sama) — Claude
// 2026-11-25: FIX popover lonceng aktivitas realtime (#rt-feed-wrap) terpotong/ketimpa di tepi kiri panel — jadi position:fixed, posisi dihitung dari tombol lonceng & dijepit ke viewport (realtime.js placeFeedPopover/setFeedOpen; style.css .rt-feed-collapsible). Tambahan: klik di luar & Esc menutup popover. Tanpa perubahan data — Claude
// 2026-11-25: REDESAIN PANEL KONVERSI Fase 2 (Pagu, permintaan-rs.js + style.css, front-end saja) — baris kebutuhan: chip "Pagu 150jt" (button data-action=copy-pagu; klik = salin angka mentah, Shift+klik = isi #pagu-input; menggantikan teks " · pagu satuan Rp …") + "sisa/lebih" per baris untuk produk terpilih. Header #kb-summary: "Rp harga / Pagu Rp … · sisa …", bar progres mengikuti pagu (merah bila lebih), "Pagu —" = isi cepat pagu total (apiUpdatePermintaanPagu; kalau ada section → buka modal Edit). Rollup per section (sm) tidak diubah — Claude
// 2026-11-25: REDESAIN PANEL KONVERSI Fase 1a — tombol "Mulai Sesi Baru" (#btn-sesi-baru) tampil lagi di Konversi Berjalan (aturan sembunyi 2026-11-17 dicabut karena S.switchSubTab sudah routed; pill #session-indicator.empty tetap disembunyikan di luar Cari Produk). CTA yang sama (#btn-sesi-empty-start) ditambahkan di empty state #sesi-list-empty, handler tetap startNewSesi (clipboard.js), tidak ada logika baru. Fase 1b: placeholder picker "Cari di clipboard…" — Claude
// 2026-11-17: UX sesi baru — S.switchSubTab sekarang ROUTED (goSubTab: layar pindah + pnm:navigate biar URL & sorotan sidebar ikut; dulu dari Converter pencet "Mulai sesi baru" layar ke Cari Produk tapi sidebar tetap Converter); S.switchSubTabLocal = versi tanpa sinkron URL; setSubroute skip kalau tab sama (activeSubTab). "Mulai sesi baru" (pill idle + tombol di Konversi Berjalan) disembunyiin di luar Cari Produk lewat #app-root[data-subtab]; sesi aktif yang masih kosong gak dibikinin sesi kosong baru — Claude
// 2026-11-12: SESI MACHINE (sesi-machine.js baru) — lifecycle sesi yang tadinya implisit (S.currentSesiId ditulis di 9 tempat, 5 salinan blok reset, ensureSesi() bisa bikin sesi dobel) jadi mesin fase eksplisit idle/creating/active/closed. Semua transisi lewat S.sesi.ensure/attach/close/detach; S.currentSesiId tinggal accessor BACA. Yang kesentuh: index.js (import+install, openSesi→attach, Record→close, resetLayarKalauSesiAktif→detach), clipboard.js (ensureSesi, Sesi Baru/Keluar/Selesaikan), dictionary.js (Muat Revisi), realtime.js (applySesiRow→close, seedKnownState). Fix ikutan: pagu sesi lama gak lagi kebawa ke sesi baru; ensureSesi gak lagi bikin sesi dobel — Claude
// 2026-11-09: fix urutan "Paling relevan" — hit Dictionary (search_dictionary_hits, semua skor 1000) dulu selalu dipaksa ke atas, jadi cari "minor" menaruh MAYOR S. (dari riwayat customer) di atas MINOR S. Sekarang di mergeDictHits() (search.js) kalau pencarian biasa sudah punya kecocokan penuh (score >= 80), hit Dictionary tetap dapat badge tapi gak menyalip; yang belum ada di hasil utama ditaruh di bawah. Perilaku lama (naik ke atas) cuma jalan kalau hasil utama lemah/kosong — Claude
// 2026-10-27: REORG checklist Kebutuhan RS — ±1000 baris (renderChecklist, tab section, rollup, picker produk, reconcileClipboardQty, autoFinalizePermintaan, callUpdatePermintaanItemMulti, normalizeMatchedItems) dipindah dari dictionary.js ke permintaan-rs.js. dictionary.js sekarang cuma Dictionary (saran inline + tab Dictionary) + modal generik + Riwayat SPH/Konversi (itu menyusul di langkah berikutnya). Tambahan ekspor: S.renderDictSuggestionHtml. Urutan install tidak berubah.
// 2026-10-27: REORG search — mesin pencarian produk (runSearch/renderResults/applySort/paginasi/autocomplete + wiring input & filter) dipindah dari clipboard.js ke search.js (installSearch); search.js LAMA (switchDoor, exact-by-kode, proses Converter) diganti nama jadi converter.js (installConverter). Urutan install: Clipboard -> Search -> Converter -> ConverterBulk. Plus fix: Dictionary dicek saat hasil katalog kosong (kasus "korentang").
// 2026-10-20: SHIFT-SELECT (shift-select.js baru): Shift+klik pilih rentang di .conv-check / picker Kebutuhan RS / .ek-cb Riwayat, + tombol "Centang yang tampil" di picker (dictionary.js: clipboardPickerHtml). Di file ini cuma: import+installShiftSelect(S) dan S.setKlikEkatMany (jalur batch buat ek-cb, karena toggleKlikEkat nge-refresh semua checkbox tiap panggilan). Logic centang lama TIDAK diubah — Claude
// 2026-10-13: AUTO-RECORD + "Perlu tindakan" (auto-record.js): Record tahap database dibuat otomatis saat Export / Record SPH / sesi mandek ditutup sweep (cuma kalau sesi belum punya Record; sumber='auto_*'), Sheet tetap 1 ketukan manual. Sweep sekarang juga jalan saat app dibuka (sweepOnOpen). "Selesaikan Sesi" SENGAJA tidak auto-record. Perlu migration-auto-record.sql — Claude
// 2026-10-12: FITUR BARU tab "Project" (project.js) — ngelompokin beberapa konversi satu instansi + catat item yang di-klik di e-Kat di level project, asal klik ditebak dari bukti (tanpa primary key). Perubahan di file ini cuma: import+installProject(S), subtab 'project' di switchSubTab/SUBTAB_LABELS, ref S.subtabProject/S.panelBodyProject. Perlu migration-project-konversi.sql dulu (tabel konversi_project, konversi_project_klik, kolom sesi_konversi.project_id) — Claude
// 2026-09-25: AUDIT — badge jumlah sesi aktif (S.sesiBadge) diganti dari poll setInterval 30 detik ke channel Realtime (realtime.js: initSesiCountLive/handleSesiCountChange, channel 'konv-sesi-count', TIDAK difilter per sesi karena butuh total lintas tim) + resync REST tiap 5 menit sebagai fallback. Aman dari bug DELETE postgres_changes yang sudah didokumentasikan di file ini karena sesi 'berjalan' cuma pernah di-UPDATE (bukan di-DELETE) sampai statusnya 'selesai'. Bridge unmount() ikut berubah: heartbeatTimer -> sesiCountCleanup — Claude
// 2026-08-18: SECURITY — RLS produk/produk_harga/produk_set_item/akd/produk_akd/master_produk diketatin dari publik jadi allowed_users-only (harga_swasta sempat bisa dibaca siapa aja tanpa login). getProdukId/rpc()/getSetItems/enrichStok diganti dari ANON_KEY mentah ke sesiFetch(token sesi). Login gate sekarang juga checkWhitelist() ke allowed_users (dulu cuma cek kredensial valid, gak cek whitelist) — Claude
// 2026-08-13(7): 3 behavior fix fundamental (per diskusi manual): (a) isian tab Buat SPH nempel ke SPH terakhir — sph-module.js sekarang expose window.sphFlow.reset() dipanggil dari resetChecklistUI(); (b) nambah tombol "Keluar dari Sesi" (btn-leave-sesi) — beda dari Selesaikan Sesi, cuma bersihin tampilan lokal, GAK ngubah status server, sesi tetap 'berjalan'; (c) badge "Jadi Order"/"Ditutup Tanpa Order" di kartu riwayat dulu auto-derived dari ada-gaknya konversi_record (keliru — itu nunjukin "Record diklik", bukan "beneran jadi order"), sekarang dropdown manual hasil_order (kolom BARU sesi_konversi, perlu migration SQL manual dulu, lihat catatan terpisah), default null = "Menunggu Feedback Sales" — Claude
// 2026-08-13(6): fix "notif kolaborator (mode harga, dll) kadang muncul kadang enggak" — syncRealtimeAuth() dulu baca stokAccessToken (cache) langsung buat auth socket Realtime, dan cuma kepanggil pas event TOKEN_REFRESHED/(re)subscribe channel. Kalau tab di-background lama, timer refresh SDK bisa ke-throttle, socket kepasang token basi, dan RLS DIAM-DIAM nge-filter postgres_changes tanpa error apapun (beda dari REST yang minimal 401 kelihatan). Sekarang syncRealtimeAuth() ambil token fresh (getFreshToken()) + dipaksa kepanggil ulang pas tab balik visible (bukan cuma nunggu TOKEN_REFRESHED) — Claude
// 2026-08-13(5): fix "mode harga (Swasta/E-Katalog) gak ikut realtime" — modeSwastaOutput dulu variabel lokal per-tab doang, gak pernah ditulis/dibaca dari sesi_konversi, jadi kolaborator yang buka sesi yang sama selalu mulai dari default E-Katalog walau pembuat sesi udah set Swasta (bisa keluar harga salah di Record/Export/SPH tanpa tanda apapun). Sekarang persisted ke kolom BARU sesi_konversi.mode_harga_swasta (perlu migration SQL manual dulu sebelum dipush, lihat catatan terpisah) + disinkron lewat handleSesiRowChange() sama kayak pagu/butuh_bantuan — Claude
// 2026-08-13(4): fix duplikasi search-by-kode — matchOneKode() (Converter, ada retry timeout) dan addSetKodeToClip() (Cari SET Mendekati, TANPA retry) tadinya 2 salinan terpisah dari logika "exact match by kode via search_produk_dengan_harga", plus gak ada cache jadi kode duplikat dalam 1 batch paste = RPC berulang. Disatukan ke findProdukByKodeExact() + kodeExactCache (cache cuma hasil sukses, error tetap fresh-retry) — Claude
// 2026-08-13(3): fix "kekick ke login padahal masih kerja" — sesiFetch()/rpc-manual-berautentikasi/upload/openPrModal dulu baca variabel stokAccessToken langsung (bisa basi kalau tab sempat di-background), sekarang lewat getFreshToken() (panggil PNMAuth.getAccessToken() -> cek-dan-refresh di momen request, bukan nunggu timer) — Claude
// 2026-08-13(2): fix stepper Export/Simpan ke Drive di konversian.html nyangkut nunjukin status sesi SEBELUMNYA pas Selesaikan Sesi/Mulai Sesi Baru/buka sesi lain — window.convFlow.reset() (baru) sekarang dipanggil dari resetChecklistUI(), plus lastExportBlob dkk ikut dikosongin di titik yang sama — Claude
// 2026-08-13: fix bug "Sesi ini belum ada Permintaan RS (atau tanggalnya belum tercatat)" muncul palsu — startChecklistSession() gak pernah ngisi checklistTanggal pas Permintaan RS BARU disubmit (cuma loadChecklistForSesi yang ngisi, buat sesi yang DIBUKA ULANG). Sekarang startChecklistSession terima parameter tanggal & set checklistTanggal dari situ — Claude
// 2026-08-12: shared auth layer + navigasi konversian<->crud-produk + theme-fix (single <html data-theme>) + cache-busting — Claude (sesi arsitektur)
// Kalau kamu Claude/sesi lain yang mau edit file ini: tambahin baris baru di atas (jangan hapus riwayatnya), ringkas 1 baris apa yang berubah + tanggal.
// ═══════════════════════════════════════════════════════════════════════════
const SUPABASE_URL = window.PNM_CONFIG.SUPABASE_URL;
S.SUPABASE_URL = SUPABASE_URL;
const ANON_KEY = window.PNM_CONFIG.SUPABASE_ANON_KEY;
S.ANON_KEY = ANON_KEY;

// ── AUTO-UPLOAD KE GOOGLE DRIVE (via Edge Function proxy, BUKAN langsung ke
// Apps Script dari client) ──
// SECURITY FIX 2026-08-14: DRIVE_UPLOAD_URL & DRIVE_UPLOAD_TOKEN dulu ada di
// sini sebagai string hardcoded — artinya siapapun yang buka devtools/view
// source bisa nyomot token itu dan manggil Apps Script langsung, bypass
// login aplikasi ini sepenuhnya. Sekarang browser cuma manggil Edge Function
// upload-drive-proxy (nempel SUPABASE_URL yg sudah ada di atas), yang baru
// verify user beneran login (JWT) lalu die-yang nempelin token rahasia ke
// Apps Script dari sisi server — token gak pernah nyampe ke client lagi.
// Rahasia yang lama (919c5bac...) SUDAH di-rotate di Code.gs, jadi walau
// masih ada di git history versi lama, sudah gak berguna lagi.
const DRIVE_PROXY_URL = `${SUPABASE_URL}/functions/v1/upload-drive-proxy`;
S.DRIVE_PROXY_URL = DRIVE_PROXY_URL;

// ══════════════════════════════════════════
// AUTH — MIGRATED TO THE SHARED GATE. This module used to own a full
// second copy of the app's login flow (own #auth-gate markup, own
// checkWhitelist() query, own onAuthStateChange handling for logout) —
// kept separate from router.js's shared/auth-gate.js because this was the
// largest/most delicate file in the app and there was no browser access to
// verify a change to its auth-critical path at the time .
// Consolidated now, same pattern
// crud-produk/dashboard/stok/export-gambar already use: router.js never
// mount()s this module until the ONE shared gate confirms a session that
// is both authenticated AND allowed_users-whitelisted — so by the time
// this line runs, login (AND the whitelist check) is already done, once,
// for the whole app. "Most proper auth" here means exactly one place that
// owns that policy, not two copies of it that can silently drift apart —
// see the auth block a bit further down (was initAuth()/checkWhitelist()/
// showGate(), now just reads the session the shared gate already vetted).
// ══════════════════════════════════════════
S.stokAccessToken = null; // dipakai di seluruh app buat panggil RPC yang butuh role 'authenticated'
S.currentUser = null; // { id, email } dari Supabase Auth — basis identitas Presence/Realtime (BUKAN pic_marsup yang teks bebas)

// ══════════════════════════════════════════
// REALTIME CLIENT: cuma dipakai buat channel (postgres_changes/presence/broadcast).
// Query data TETAP lewat sesiFetch()/REST kayak biasa — SDK ini gak gantiin itu.
// `window.supabase` global dari CDN ketimpa nama var lokal manapun, makanya
// instance-nya dipegang di `rt` biar gak collide sama apa-apa yang udah ada.
// ══════════════════════════════════════════
const rt = (typeof window.supabase !== 'undefined' && window.supabase.createClient)
  ? window.supabase.createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      // POLA "THIRD-PARTY AUTH": kita login manual (fetch ke /auth/v1/token
      // langsung, bukan lewat rt.auth.signIn...), jadi rt.auth gak pernah punya
      // sesi. Realtime SDK ini manggil ULANG fungsi accessToken ini sendiri tiap
      // heartbeat/reconnect buat narik token TERBARU — beda sama rt.realtime.setAuth()
      // manual yang cuma nembak sekali terus ketiban balik ke ANON_KEY tiap heartbeat
      // jalan (itu penyebab kenapa role-nya selalu balik jadi 'anon'). Callback ini
      // baca stokAccessToken langsung dari closure, jadi otomatis dapet nilai
      // terbaru kapan pun dipanggil — gak perlu manual re-sync di titik lain lagi.
      // Tanpa fallback ke ANON_KEY: kalau belum ada sesi, kembalikan null (bukan kunci anon
      // yang diam-diam dipakai sebagai Bearer). Akses tabel/channel tetap dijaga RLS di server.
      accessToken: async () => S.stokAccessToken || null
    })
  : null;
S.rt = rt;
if (!rt) console.warn('Supabase Realtime SDK gagal dimuat — kolaborasi live gak aktif, app tetap jalan pakai REST biasa.');

// saveAuthSession/readAuthSession/clearAuthSession versi manual (localStorage
// langsung) SUDAH DIGANTIKAN oleh shared/auth-session.js (PNMAuth), yang
// baca-tulis via window.pnmSupabase.auth — tapi tetap ke localStorage key
// yang SAMA (pnm_auth_session, lihat shared/supabase-client.js), jadi sesi
// yang lagi aktif gak ke-invalidate pas file ini di-deploy.
// Realtime (postgres_changes yang difilter RLS + presence) butuh token user yang
// sama kayak dipakai sesiFetch() — kalau enggak, channel subscribe tapi gak pernah
// nerima row apapun (RLS nge-filter diem-diem). Dipanggil tiap kali token baru
// didapat/direfresh, sejalur sama titik-titik stokAccessToken diisi.
// FIX "notif kolaborator kadang muncul kadang enggak": dulu baca stokAccessToken
// (cache) langsung — sama kelasnya sama bug "kekick ke login" di getFreshToken()
// bawah, tapi di sini akibatnya lebih diam-diam: token basi bukan bikin error,
// cuma bikin RLS nge-filter update orang lain tanpa tanda apapun, jadi kerasanya
// "kadang jalan kadang enggak" tergantung sempat-gaknya tab di-background pas
// token mepet expired. Sekarang ambil token fresh tiap dipanggil.
async function syncRealtimeAuth() {
  if (!rt) return;
  const token = await getFreshToken();
  if (token) rt.realtime.setAuth(token);
}
S.syncRealtimeAuth = syncRealtimeAuth;

// FIX "kekick ke login padahal masih kerja": sesiFetch()/rpc-manual/upload di
// bawah dulu baca stokAccessToken (variabel cache) langsung, yang cuma
// keupdate lewat event TOKEN_REFRESHED punya SDK di background. Kalau tab ini
// sempat di-background (browser nge-throttle timer refresh SDK — kejadian
// wajar pas tab konversian dibiarin nganggur sambil kerja di Excel), token
// bisa expired duluan sebelum event itu sempat jalan, jadi request pertama
// abis balik ke tab kena 401 palsu walau sesi sebenarnya masih bisa direfresh.
// getFreshToken() manggil PNMAuth.getAccessToken() -> sb.auth.getSession(),
// yang ngecek-dan-refresh DI MOMEN ini juga (bukan nunggu timer) — sama
// persis kayak yang otomatis dilakuin sb.from()/sb.rpc() di crud-produk.js.
// Fallback ke stokAccessToken HANYA kalau PNMAuth error (belum siap). Kalau sesi memang
// sudah tidak ada, JANGAN lanjut sebagai anon (dulu: list kosong / error aneh tanpa
// penjelasan) -- langsung tampilkan layar login lewat showGate() dan hentikan request.
async function getFreshToken() {
  let t = null;
  let authErr = false;
  try { t = await PNMAuth.getAccessToken(); } catch { authErr = true; }
  if (t) return t;
  if (authErr && S.stokAccessToken) return S.stokAccessToken;
  // Banyak request paralel bisa gagal bareng -> kick ke login cukup sekali per 5 detik.
  if (!S._sessionKickAt || Date.now() - S._sessionKickAt > 5000) {
    S._sessionKickAt = Date.now();
    if (typeof S.showGate === 'function') S.showGate('Sesi kamu habis, silakan masuk lagi.');
  }
  throw new Error('Sesi login habis');
}
S.getFreshToken = getFreshToken;
function showApp() {
  restoreSesiIfAny();
  loadSalesOptions();
  restoreNavContext();
  sweepOnOpen();
}

// Sweep sesi mandek TIDAK lagi cuma jalan pas tab Konversi Berjalan dibuka (yang lupa justru yang jarang buka
// tab itu): sekarang jalan pas app dibuka oleh SIAPA PUN di tim — database-nya dipakai bareng, jadi sesi
// si pelupa ikut ketutup. Maks 1x / 3 jam per browser; optimistic lock di sweepSesiMandek jaga dua klien
// gak saling timpa. Tanpa cron/infra tambahan.
async function sweepOnOpen() {
  try {
    const last = Number(localStorage.getItem('sweep_on_open_at') || 0);
    if (Date.now() - last < 3 * 3600 * 1000) { if (S.loadTodoInbox) S.loadTodoInbox(true); return; }
    const res = await S.sesiFetch(`${S.SESI_TABLE}?status=eq.berjalan&select=id,updated_at,${S.SESI_ITEM_TABLE}(count)&order=updated_at.asc&limit=300`);
    if (!res.ok) return;
    localStorage.setItem('sweep_on_open_at', String(Date.now()));
    const rows = await res.json();
    if (await sweepSesiMandek(rows)) { loadSesiList._swept = false; loadSesiList(); }
    if (S.loadTodoInbox) S.loadTodoInbox(true);
  } catch { /* sweep opsional */ }
}

// Isi datalist "Nama Sales" dari tabel master `sales` (via RPC get_sales_aktif,
// security definer — bukan select langsung ke tabel, karena tabel sales pakai
// RLS dan query REST langsung lewat token user bisa kefilter kosong tanpa
// error kalau belum ada policy buat role 'authenticated'). Tujuannya nyegah
// varian ejaan/kapitalisasi baru (mis. "LEO" vs "Leo") terbentuk di
// konversi_record.pic_sales / sesi_konversi.nama_sales: user masih bisa ketik
// bebas, tapi begitu nama yang benar sudah terdaftar, browser akan
// menyarankan ejaan itu duluan lewat autocomplete <datalist>.
async function loadSalesOptions() {
  try {
    const { data, error } = await S.rpc('get_sales_aktif', {});
    if (error || !Array.isArray(data)) return; // gagal diam-diam, gak boleh blocking alur konversi
    const dl = document.getElementById('sales-datalist');
    if (!dl) return;
    dl.innerHTML = data.map(r => `<option value="${S.escapeHtmlAttr(r.nama)}">`).join('');
  } catch {
    // koneksi gagal / token belum siap — biarkan, field tetap bisa dipakai manual
  }
}
// Pasang lagi sesi yang tadinya kepegang, saat mount segar. Dua sumber (keputusan di
// decideRestore(), sesi-pointer.js):
//  - ?sesi=<id> di URL: link "Minta Bantuan" WhatsApp, balik dari crud-produk (?resume=1), atau URL hasil
//    F5 (syncSesiUrl menulisnya). Perilaku LAMA dipertahankan: dibuka apa pun statusnya, gagal = toast.
//  - pointer sessionStorage (kita pindah modul lalu balik, kena TTL/LRU keep-alive): auto-resume DIAM-DIAM,
//    cuma sesi 'berjalan' yang di-resume, basi = pointer dibuang tanpa suara (lihat openSesi({restore})).
// Sub-tab: URL yang sudah punya sub (/konversian/cari) atau pointer → tetap di tempat, sesi cuma dipasang
// ke panel kanan. Cuma URL polos tanpa sub (/konversian?sesi=...) yang lewat jalan lama: mampir ke tab sesi
// (ujungnya openSesi() menendang ke 'cari'), biar temen yang klik link gak perlu cari-cari manual dulu.
function restoreSesiIfAny() {
  if (myMountGen !== _mountGen) return; // showApp() jalan sesudah await auth; user bisa sudah pindah modul
  if (_suspended) { _pendingRestore = true; return; } // diparkir selagi menunggu auth: resume() yang melanjutkan
  if (S.restoreCari) S.restoreCari().catch(() => {}); // pencarian terakhir tab ini (cari-state.js); gagal = mulai kosong, bukan error
  const params = new URLSearchParams(window.location.search);
  const plan = decideRestore({
    urlSesi: params.get('sesi'),
    storedSesi: sesiPointer.read(),
    initialSub,
  });
  if (!plan.id) return;
  if (!plan.stayOnSub) {
    if (window.innerWidth <= 860 && typeof S.switchTab === 'function') S.switchTab('search');
    switchSubTab('sesi');
  }
  openSesi(plan.id, { restore: plan.source === 'pointer', stay: plan.stayOnSub });
}
function buildSesiShareUrl(id) {
  return `${window.location.origin}${window.location.pathname}?sesi=${encodeURIComponent(id)}`;
}
function shareSesiToWhatsApp(id, namaRs) {
  const link = buildSesiShareUrl(id);
  const label = namaRs && namaRs.trim() ? namaRs.trim() : '(Nama RS belum diisi)';
  const text = `🙋 Butuh bantuan untuk sesi konversi "${label}":\n${link}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}
S.shareSesiToWhatsApp = shareSesiToWhatsApp;
// Dipanggil clipboard.js/permintaan-rs.js kalau sesiFetch() balikin 401 di
// tengah kerja (token akhirnya expired, mis. tab lama nganggur). Dulu ini
// nampilin gate BAWAAN MODUL INI dengan pesan custom. Modul ini gak lagi
// punya gate sendiri — showGate() sekarang cuma toast pesannya lalu
// logout() lewat PNMAuth, yang otomatis: (1) nembak /auth/v1/logout buat
// revoke refresh token di server, (2) trigger onAuthStateChange(null) yang
// didengarkan shared/auth-gate.js (nampilin gate lagi) DAN router.js's
// onLoggedOut (unmount modul ini + bersihin container, jadi gak ada UI
// konversian basi ketinggalan di belakang gate) — pola identik 401
// handling di dashboard/index.js dan stok/index.js.
function showGate(msg) {
  // Login ulang di tempat: modul tetap terpasang, isian & modal tidak hilang (lihat PNMGate di shared/auth-gate.js).
  if (window.PNMGate?.sessionExpired()) return;
  S.stokAccessToken = null;
  S.currentUser = null;
  if (typeof S.unsubscribeFromSesiRealtime === 'function') S.unsubscribeFromSesiRealtime();
  if (msg && typeof S.showToast === 'function') S.showToast(msg, 'error');
  PNMAuth.logout();
}
S.showGate = showGate;

let barLogin = null;
const penahanSesi = {
  onLost() {
    S.stokAccessToken = null;
    const root = document.getElementById('app-root');
    if (!root || barLogin) return;
    barLogin = document.createElement('div');
    barLogin.className = 'konv-relogin';
    barLogin.setAttribute('role', 'alert');
    barLogin.innerHTML = '<span>Sesi login habis. Isian kamu masih ada.</span><button type="button">Masuk lagi</button>';
    barLogin.querySelector('button').addEventListener('click', () => window.PNMGate.openLogin());
    root.appendChild(barLogin);
  },
  onRestored() {
    barLogin?.remove();
    barLogin = null;
    S._sessionKickAt = 0;
    setTimeout(syncRealtimeAuth, 0); // jangan panggil SDK dari dalam callback auth
    S.showToast?.('Sudah masuk lagi', 'success', { detail: 'Ulangi aksi yang tadi gagal.' });
  },
};
S.tahanSesi = () => { _lepasSesi = window.PNMGate?.hold(penahanSesi) || null; };
S.tahanSesi();

// checkWhitelist() (dulu di sini, lihat "SECURITY FIX 2026-08-18" di git
// history) SUDAH DIHAPUS — itu adalah query allowed_users KEDUA untuk
// modul ini doang, dari jaman sebelum ada gate bersama. shared/auth-gate.js
// (dipasang router.js, SEBELUM modul manapun di-mount()) sekarang sudah
// ngecek allowed_users itu untuk SETIAP modul, satu kali, sebelum routing
// bahkan dimulai — versi lokal di sini cuma nambah 1 round-trip network
// redundan tiap kali halaman ini dibuka, bukan lapisan keamanan tambahan
// (RLS server-side tetap satu-satunya pengaman beneran; ini murni UX).
// Satu kebijakan whitelist, satu tempat — bukan dua salinan yang bisa
// diam-diam beda kalau salah satu lupa diupdate.

// initAuth() disederhanakan: session yang dibalikin PNMAuth.getSession() di
// sini SUDAH PASTI ada dan SUDAH PASTI whitelisted — router.js gak akan
// pernah manggil mount() modul ini kalau belum (lihat router.js/
// shared/auth-gate.js). Jadi baris di bawah murni "ambil token/user dari
// sesi yang shared gate udah vetted", bukan verifikasi baru.
async function initAuth() {
  const session = await PNMAuth.getSession();
  S.stokAccessToken = session ? session.access_token : null;
  S.currentUser = session && session.user ? { id: session.user.id, email: session.user.email } : null;
  if (S.applyPicLogin) S.applyPicLogin(); // PIC Marsup ikut akun login
  syncRealtimeAuth();
  showApp();
}

// PNMAuth.onAuthStateChange di sini sekarang cuma buat 1 kasus (dulu 2):
// token di-refresh otomatis oleh SDK di background -> stokAccessToken
// (dipakai seluruh sesiFetch()/rpc()/upload di file ini) otomatis
// ke-update juga, gak perlu nunggu initAuth() jalan ulang lagi. Kasus
// "sesi habis/di-signOut" TIDAK ditangani di sini lagi — itu sekarang
// jatah shared/auth-gate.js (nampilin gate) + router.js's onLoggedOut
// (manggil unmount() modul ini), sama persis kayak modul lain di app ini.
// Konversian gak perlu nge-gate dirinya sendiri lagi buat kasus itu.
const __konvAuthUnsub = PNMAuth.onAuthStateChange((event, session) => {
  if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
    if (session) S.stokAccessToken = session.access_token;
    syncRealtimeAuth();
  }
  // Logout (termasuk dari tab lain, atau 401 → showGate): pointer sesi akun ini jangan terbawa ke
  // akun berikutnya di tab yang sama. Ini cuma separuh pengamannya: listener ini mati begitu modul
  // di-unmount, jadi logout dari modul lain ditangkap oleh uid yang ikut disimpan di pointer.
  if (event === 'SIGNED_OUT' && !window.PNMGate?.isLost()) { sesiPointer.clear(); S.cariState.clear(); }
});
S.__konvAuthUnsub = __konvAuthUnsub;

// Login form (#gate-email/#gate-password/#gate-login-btn/#gate-status) DAN
// listener-listenernya DIHAPUS bareng markup-nya (markup.js) — login
// sekarang cuma lewat SATU form, milik shared/auth-gate.js, untuk seluruh
// app. #btn-logout (tombol "Keluar" di .konv-legacy-controls, disembunyikan
// lewat CSS — lihat markup.js) SENGAJA DIBIARKAN apa adanya: dia sudah
// manggil PNMAuth.logout() langsung, pintu yang SAMA dipakai tombol logout
// di sidebar global (app/pages/nav/) — jadi cuma dua tombol (satu di
// antaranya disembunyikan) yang manggil fungsi identik, bukan dua cara
// logout yang bisa berbeda perilaku.
const btnLogout = document.getElementById('btn-logout');
if (btnLogout) {
  btnLogout.addEventListener('click', async () => {
    btnLogout.disabled = true;
    try { await PNMAuth.logout(); }
    finally { btnLogout.disabled = false; }
  });
}

initAuth();
// SECURITY FIX (bucket 'thumbnails' jadi private): THUMB_BASE (URL public
// deterministik) DIHAPUS. Semua tempat yang dulu pakai THUMB_BASE + kode + '.png'
// sekarang lewat window.PNM_getSignedUrl()/window.PNM_getSignedUrls() (shared/
// supabase-client.js) -- lihat openGambarModal(), handleGambarFileDropped(),
// thumbKeyForItem()/resolveThumbUrls() di bawah, dan pemakainya di dictionary.js/
// converter.js (S.thumbKeyForItem/S.resolveThumbUrls, dulu S.THUMB_BASE).
//
// SECURITY FIX (bucket 'lampiran-unit' jadi private, sama kayak 'thumbnails'):
// LAMPIRAN_BASE di bawah SEKARANG CUMA PENANDA/PREFIX, BUKAN URL yang boleh
// langsung dibuka -- URL public-nya sudah mati begitu bucket di-flag private.
// Dua fungsi dipakai buat itu:
//   - lampiranPath(x)      : URL lama (public/signed) ATAU nama file -> path
//                            di bucket. Penting karena produk_media.url di DB
//                            masih berisi URL public penuh dari sebelum bucket
//                            diprivate-kan; format itu SENGAJA dipertahankan
//                            (gak perlu migrasi data, rollback tinggal flip
//                            bucket jadi public lagi).
//   - lampiranSignedUrl(x) : path -> signed URL via window.PNM_getSignedUrl
//                            (shared/supabase-client.js, cache + TTL 1 jam).
// URL non-lampiran-unit (mis. link eksternal yang diisi manual di crud-produk)
// dikembalikan apa adanya, gak disentuh.
const LAMPIRAN_BUCKET = 'lampiran-unit';
const LAMPIRAN_BASE = SUPABASE_URL + '/storage/v1/object/public/lampiran-unit/';

function lampiranPath(fileOrUrl) {
  const v = String(fileOrUrl || '');
  if (!/^https?:\/\//i.test(v)) return v; // sudah berupa nama file/path
  const m = v.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/lampiran-unit\/([^?#]+)/);
  if (!m) return null; // URL ke tempat lain
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

async function lampiranSignedUrl(fileOrUrl) {
  const path = lampiranPath(fileOrUrl);
  if (path === null) return String(fileOrUrl); // link eksternal, biarkan
  return window.PNM_getSignedUrl(LAMPIRAN_BUCKET, path);
}

// Regex resmi dari storage-api Supabase buat validasi object key (S3-safe chars).
// Nama file dari WA/HP sering nyelundupin karakter unicode "siluman" (nbsp,
// smart quotes, dash khusus, dll) yang kelihatan normal tapi bikin request
// upload ditolak dgn error "InvalidKey". Makanya path yg dikirim ke Storage
// WAJIB disanitasi dulu, jangan pakai file.name mentah-mentah.
function isValidStorageKey(key) {
  return /^(\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/.test(key);
}

// SECURITY FIX: this page uploads product thumbnails using the product's
// own kode_asli/kode_produk AS the storage key ('thumbnails' bucket, see
// handleGambarFileDropped() below), unlike lampiran uploads which go
// through sanitizeStorageFileName(). That key isn't free-typed here (it
// comes from an existing product row, set back in crud-produk -- which
// now validates this itself, see that page's thumbnailKeyError()) but
// this is a second, independent check at the point of upload: older
// product rows saved before that crud-produk fix could still carry an
// unsafe kode_asli, and this page has no visibility into whether that
// validation ran. Reserved key = TEMPLATE_THUMBNAIL_ROBUST, the shared
// template export-gambar builds every merge on top of -- overwriting it
// breaks that feature for every product, not just this one.
const RESERVED_THUMBNAIL_KEYS = new Set(['TEMPLATE_THUMBNAIL_ROBUST']);
function thumbnailKeyError(kode) {
  if (!kode) return 'Kode produk kosong.';
  if (!isValidStorageKey(kode) || /[\/\\]/.test(kode) || kode.includes('..')) {
    return 'Kode produk mengandung karakter yang tidak aman untuk nama file.';
  }
  if (RESERVED_THUMBNAIL_KEYS.has(kode.toUpperCase())) {
    return `"${kode}" adalah nama file reserved (dipakai fitur lain) -- tidak bisa dipakai sebagai kode gambar.`;
  }
  return null;
}

function sanitizeStorageFileName(name) {
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > -1 ? name.slice(0, dotIdx) : name;
  const rawExt = dotIdx > -1 ? name.slice(dotIdx) : '';
  const cleanBase = base
    .normalize('NFKC')                              // normalisasi variasi unicode
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')    // hapus control char tak terlihat
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')    // nbsp & zero-width -> spasi biasa
    .replace(/\s+/g, '_')                            // spasi (termasuk ganda) -> underscore
    .replace(/[^a-zA-Z0-9._-]/g, '')                 // buang sisa char di luar whitelist aman
    .replace(/_+/g, '_')                             // rapikan underscore berulang
    .replace(/^_+|_+$/g, '');                        // trim underscore di ujung
  // SECURITY FIX: dulu ekstensi (rawExt) dipakai mentah tanpa filter sama sekali —
  // kalau nama file kebetulan punya titik lain + karakter aneh/slash setelah titik
  // terakhir, itu lolos apa adanya ke storage key. Sekarang ekstensi juga disaring
  // whitelist yang sama, cuma dibolehin alnum (buat jaga-jaga kalau ada ekstensi
  // ganda semacam .tar.gz, walau di app ini praktiknya cuma .pdf/.png dst).
  const cleanExt = rawExt.toLowerCase().replace(/[^a-z0-9.]/g, '');
  let finalName = (cleanBase || 'file') + cleanExt;
  // SECURITY FIX: isValidStorageKey() sebelumnya didefinisikan tapi TIDAK PERNAH
  // dipanggil di manapun (dead code) — jadi validasi whitelist karakter S3-safe yang
  // dimaksud gak pernah benar-benar dieksekusi. Sekarang dipakai sebagai pengecekan
  // akhir; kalau karena suatu hal hasil sanitasi di atas masih lolos karakter yang
  // gak aman, fallback ke nama generik + timestamp biar upload tetap gak gagal diam-diam
  // tapi juga gak pernah kirim key yang gak divalidasi ke Storage.
  if (!isValidStorageKey(finalName)) {
    finalName = 'file_' + Date.now() + cleanExt;
  }
  return finalName;
}

// Batas ukuran file upload lampiran/gambar (client-side, defense-in-depth —
// idealnya bucket/Edge Function juga membatasi ini di sisi server).
const MAX_UPLOAD_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
function formatFileSizeMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// SECURITY: cek magic bytes PDF (%PDF di awal file), bukan cuma percaya
// file.type/nama ekstensi yang gampang dispoof (rename file apa saja jadi .pdf).
async function looksLikePdf(file) {
  try {
    const head = await file.slice(0, 5).arrayBuffer();
    const bytes = new Uint8Array(head);
    const sig = String.fromCharCode(...bytes);
    return sig.startsWith('%PDF');
  } catch {
    return false;
  }
}

// upload file ke Supabase Storage bucket (dipakai fitur drag & drop brosur/gambar).
// x-upsert:true supaya kalau nama file sama, langsung ditimpa (gak perlu hapus manual dulu).
async function uploadToSupabaseStorage(bucket, path, fileOrBlob, contentType) {
  // PENTING: Authorization pakai token sesi user yg login (stokAccessToken), BUKAN ANON_KEY.
  // Kalau pakai ANON_KEY, Supabase Storage nganggep request datang dari role 'anon',
  // jadi kalau policy RLS bucket-nya butuh role 'authenticated', request selalu ditolak
  // dgn error "new row violates row-level security policy" walau bucket-nya sendiri udah bener.
  const uploadToken = await getFreshToken();
  if (!uploadToken || uploadToken === ANON_KEY) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${encodeURIComponent(path)}`, {
    method: 'POST',
    headers: {
      'apikey': ANON_KEY,
      'Authorization': 'Bearer ' + uploadToken,
      'Content-Type': contentType || fileOrBlob.type || 'application/octet-stream',
      'x-upsert': 'true'
    },
    body: fileOrBlob
  });
  if (!r.ok) throw new Error(await r.text());
  return true;
}

// bikin dropzone (klik utk browse + drag&drop) manggil callback dgn File yg dipilih/di-drop
// Class 'drag' = yang diberi gaya oleh pnm-universal.css (.dropzone.drag). Dulu 'dragover' -> tanpa gaya.
function setupDropzone(zoneEl, inputEl, onFile) {
  if (!zoneEl || !inputEl) return;
  zoneEl.addEventListener('click', () => inputEl.click());
  inputEl.addEventListener('change', () => {
    if (inputEl.files && inputEl.files[0]) onFile(inputEl.files[0]);
    inputEl.value = '';
  });
  ['dragenter', 'dragover'].forEach(evt => zoneEl.addEventListener(evt, (e) => {
    e.preventDefault(); e.stopPropagation(); zoneEl.classList.add('drag');
  }));
  ['dragleave', 'dragend'].forEach(evt => zoneEl.addEventListener(evt, (e) => {
    e.preventDefault(); e.stopPropagation(); zoneEl.classList.remove('drag');
  }));
  zoneEl.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    zoneEl.classList.remove('drag');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) onFile(f);
  });
}

// convert file gambar apapun (jpg/webp/screenshot dll) jadi PNG blob,
// biar konsisten sama konvensi penamaan thumbnail (kode_produk.png)
// HEMAT STORAGE: sisi terpanjang dibatasi THUMB_UPLOAD_MAX_PX (gak pernah di-upscale).
// Gambar cuma ditampilin kecil (sheet ±80x65px, thumbnail Excel 240px, modal max 70vh),
// tapi foto HP/screenshot mentah bisa belasan MB sebagai PNG -- itu yang bikin bucket
// gratisan cepat penuh, BUKAN file lama (upload selalu nimpa kode.png yang sama).
const THUMB_UPLOAD_MAX_PX = 900;
// Dimensi file ASLI (sebelum dikecilkan imageFileToPngBlob). Gagal baca = null: jangan menghalangi upload,
// pesan galat yang benar tetap datang dari imageFileToPngBlob().
function readImageSize(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth, h: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}
let gambarSizeChecking = false; // lagi menunggu konfirmasi "gambar kecil" -> tempel/seret berikutnya diabaikan
function imageFileToPngBlob(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, THUMB_UPLOAD_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Gagal memproses gambar')), 'image/png');
      };
      img.onerror = () => reject(new Error('File gambar tidak valid'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

// pdfjsLib.GlobalWorkerOptions.workerSrc dipindah ke dalam ensurePdfJs()
// (lihat di atas, dekat ensureVendorScripts) -- baris ini dulu jalan
// TELANJANG di sini, diam-diam bergantung ke pdfjsLib yang cuma ada kalau
// ensureVendorScripts() kebetulan udah nge-load-in duluan. Sekarang pdf.js
// baru didownload lazy pas fitur Lampiran PDF beneran dipakai (lihat
// getPdfPagesBase64/renderPdfFromUrl di bawah), jadi baris ini gak lagi
// boleh diam-diam ngarep pdfjsLib udah ada di titik ini.

const lampiranModal = document.getElementById('lampiran-modal');
const lampiranTitle = document.getElementById('lampiran-title');
const lampiranBrand = document.getElementById('lampiran-brand');
const lampiranSub = document.getElementById('lampiran-sub');
const lampiranStatus = document.getElementById('lampiran-status');
const lampiranPages = document.getElementById('lampiran-pages');
const lampiranPicker = document.getElementById('lampiran-picker');
const lampiranSearchInput = document.getElementById('lampiran-search-input');
const lampiranSuggestList = document.getElementById('lampiran-suggest-list');
const lampiranSaveRow = document.getElementById('lampiran-save-row');
const lampiranSaveBtn = document.getElementById('lampiran-save-btn');
const lampiranGantiBtn = document.getElementById('lampiran-ganti-btn');
const lampiranDropzone = document.getElementById('lampiran-dropzone');
const lampiranFileInput = document.getElementById('lampiran-file-input');
const lampiranUploadStatus = document.getElementById('lampiran-upload-status');
const lampiranSetRincian = document.getElementById('lampiran-set-rincian');
const lampiranToggleBtn = document.getElementById('lampiran-toggle-btn');
document.getElementById('lampiran-close').addEventListener('click', () => lampiranModal.classList.remove('show'));
lampiranModal.addEventListener('click', (e) => { if (e.target === lampiranModal) lampiranModal.classList.remove('show'); });

// MODAL PREVIEW GAMBAR PRODUK (dipicu tombol mata di kartu hasil pencarian)
const gambarModal = document.getElementById('gambar-modal');
const gambarTitle = document.getElementById('gambar-title');
const gambarStatus = document.getElementById('gambar-status');
const gambarImg = document.getElementById('gambar-img');
const gambarGantiBtn = document.getElementById('gambar-ganti-btn');
const gambarDropzone = document.getElementById('gambar-dropzone');
const gambarFileInput = document.getElementById('gambar-file-input');
const gambarUploadStatus = document.getElementById('gambar-upload-status');
const gambarBatalBtn = document.getElementById('gambar-batal-btn');
const gambarMeta = document.getElementById('gambar-meta');
// Ukuran tampil + info resolusi (aturannya di gambar-fit.js). Dipanggil tiap gambar selesai dimuat -- lewat
// addEventListener, BUKAN gambarImg.onload, karena properti onload ditimpa di beberapa tempat (preview upload dst.).
function resetGambarStage() {
  gambarImg.style.width = '';
  gambarImg.style.height = '';
  gambarMeta.hidden = true;
  gambarMeta.textContent = '';
  gambarMeta.classList.remove('low');
}
function applyGambarStage() {
  if (!gambarImg.naturalWidth) { gambarMeta.hidden = true; return; }
  const fit = fitGambar(gambarImg.naturalWidth, gambarImg.naturalHeight);
  // Gambar kecil diperbesar ke ukuran panggung (maks 3x); object-fit:contain di markup menjaga rasio
  // walau max-height/max-width CSS ikut membatasi. Gambar besar dibiarkan, CSS yang membatasi.
  gambarImg.style.width = fit.upscaled ? fit.width + 'px' : '';
  gambarImg.style.height = fit.upscaled ? fit.height + 'px' : '';
  gambarMeta.classList.toggle('low', fit.lowRes);
  gambarMeta.textContent = fit.lowRes
    ? `Resolusi rendah · ${fit.label} — bisa tampak buram di PDF / Excel. Ganti dengan gambar yang lebih besar.`
    : fit.label;
  gambarMeta.hidden = false;
}
gambarImg.addEventListener('load', applyGambarStage);
document.getElementById('gambar-close').addEventListener('click', () => gambarModal.classList.remove('show'));
gambarModal.addEventListener('click', (e) => { if (e.target === gambarModal) gambarModal.classList.remove('show'); });

// ══════════════════════════════════════════
// REFERENSI SCREENSHOT PERMINTAAN RS: dipicu tiap kali OCR (Tesseract) berhasil
// baca gambar di modal Catat Permintaan RS. Gambarnya DISIMPEN CUMA DI MEMORY TAB
// INI (object URL dari File asli) — sengaja gak diupload ke Supabase Storage,
// biar user masih bisa cek balik ke sumber kalau parsing OCR meleset (sering
// kejadian), tanpa nambah beban storage tiap konversi. Konsekuensinya: ilang
// begitu tab ditutup/direfresh — itu trade-off yang disengaja buat v1, bukan bug.
// Ditampilin di 2 tempat pake container beda (renderSsRefStrip loop keduanya):
// 1) pr-ss-ref-strip — di modal intake, biar kecek pas ngedit hasil parse.
// 2) kb-ss-ref-strip — di panel Kebutuhan RS, karena OCR yang meleset biasanya
//    baru ketauan pas proses matching, bukan pas upload.
// ══════════════════════════════════════════
let ssReferences = []; // [{id, url, filename}]
let ssRefLightboxIndex = 0;
const prSsRefStrip = document.getElementById('pr-ss-ref-strip');
const kbSsRefStrip = document.getElementById('kb-ss-ref-strip');
const ssRefModal = document.getElementById('ss-ref-modal');
const ssRefImg = document.getElementById('ss-ref-img');
const ssRefCounter = document.getElementById('ss-ref-counter');
const ssRefPrevBtn = document.getElementById('ss-ref-prev');
const ssRefNextBtn = document.getElementById('ss-ref-next');

function addSsReference(file) {
  const ref = { id: 'ss_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), url: URL.createObjectURL(file), filename: file.name };
  ssReferences.push(ref);
  renderSsRefStrip();
  return ref;
}
S.addSsReference = addSsReference;

// Dipanggil pas ganti/keluar konteks sesi (mulai sesi baru, sesi selesai, sesi
// dihapus, pindah buka sesi lain) — lihat resetChecklistUI(). Object URL WAJIB
// di-revoke di sini, kalau enggak nyangkut di memory browser sampai tab ditutup.
function resetSsReferences() {
  ssReferences.forEach(r => URL.revokeObjectURL(r.url));
  ssReferences = [];
  renderSsRefStrip();
}

function ssRefStripHtml() {
  const chips = ssReferences.map((r, idx) => `<button type="button" class="ss-ref-chip" data-idx="${idx}" title="Lihat screenshot ${idx + 1} dari ${ssReferences.length}" style="flex-shrink:0;padding:0;border:1.5px solid var(--border-strong);border-radius:8px;overflow:hidden;cursor:pointer;width:48px;height:48px;background:var(--surface-2)">
    <img src="${S.escapeHtmlAttr(r.url)}" alt="Screenshot ${idx + 1}" style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none"/>
  </button>`).join('');
  return `<div style="display:flex;align-items:center;gap:8px;padding:6px 2px 10px">
    <span style="font-size:11px;color:var(--text-muted);flex-shrink:0;white-space:nowrap"><i class="ti ti-photo"></i> Referensi:</span>
    <div style="display:flex;gap:6px;overflow-x:auto">${chips}</div>
  </div>`;
}

function renderSsRefStrip() {
  [prSsRefStrip, kbSsRefStrip].forEach(el => {
    if (!el) return;
    if (!ssReferences.length) { el.style.display = 'none'; el.innerHTML = ''; return; }
    el.innerHTML = ssRefStripHtml();
    el.style.display = 'block';
    el.querySelectorAll('.ss-ref-chip').forEach(btn => {
      btn.addEventListener('click', () => openSsRefLightbox(parseInt(btn.dataset.idx, 10)));
    });
  });
}

function openSsRefLightbox(idx) {
  if (!ssReferences.length) return;
  ssRefLightboxIndex = Math.max(0, Math.min(idx, ssReferences.length - 1));
  renderSsRefLightbox();
  ssRefModal.classList.add('show');
}

function renderSsRefLightbox() {
  const ref = ssReferences[ssRefLightboxIndex];
  if (!ref) return;
  ssRefImg.src = ref.url;
  ssRefCounter.textContent = ssReferences.length > 1 ? `Gambar ${ssRefLightboxIndex + 1} dari ${ssReferences.length}` : '';
  const multi = ssReferences.length > 1;
  ssRefPrevBtn.style.visibility = multi ? 'visible' : 'hidden';
  ssRefNextBtn.style.visibility = multi ? 'visible' : 'hidden';
}

document.getElementById('ss-ref-close').addEventListener('click', () => ssRefModal.classList.remove('show'));
ssRefModal.addEventListener('click', (e) => { if (e.target === ssRefModal) ssRefModal.classList.remove('show'); });
ssRefPrevBtn.addEventListener('click', () => { ssRefLightboxIndex = (ssRefLightboxIndex - 1 + ssReferences.length) % ssReferences.length; renderSsRefLightbox(); });
ssRefNextBtn.addEventListener('click', () => { ssRefLightboxIndex = (ssRefLightboxIndex + 1) % ssReferences.length; renderSsRefLightbox(); });

let gambarCurrentKodeForUrl = null;
// Token buat guard race condition: openGambarModal() sekarang async (nunggu
// signed URL) -- kalau user buka produk A lalu langsung buka produk B sebelum
// signed URL punya A kelar, respons telat punya A gak boleh nimpa modal B.
let gambarModalReqId = 0;
let gambarHasImage = false;   // modal lagi punya gambar yang valid buat ditampilkan (dipakai tombol Batal)
let gambarBusy = false;       // lagi upload -> abaikan paste/drop/klik berikutnya (cegah upload dobel)
let gambarPreviewObjUrl = null; // object URL preview lokal gambar yang baru diunggah
function revokeGambarPreview() {
  if (gambarPreviewObjUrl) { URL.revokeObjectURL(gambarPreviewObjUrl); gambarPreviewObjUrl = null; }
}

// SECURITY FIX: dulu sync (URL public deterministik langsung ditaruh di
// img.src, 404 ditangani img.onerror). Sekarang perlu minta signed URL dulu
// (async) -- kalau gagal DIBUAT (mis. file belum pernah diupload -> Supabase
// balikin error di createSignedUrl, bukan nunggu <img> gagal load), diperlakukan
// SAMA PERSIS kayak dulu 404: tampilin dropzone upload. img.onerror tetap
// dipasang juga sebagai jaring pengaman kedua (mis. signed URL kebentuk tapi
// fetch-nya sendiri gagal karena alasan lain).
async function openGambarModal(kode_asli, kode_produk, nama_produk) {
  const kodeForUrl = (kode_asli && kode_asli.trim()) ? kode_asli.trim() : kode_produk;
  gambarCurrentKodeForUrl = kodeForUrl;
  const myReq = ++gambarModalReqId;
  gambarTitle.textContent = nama_produk || 'Gambar Produk';
  revokeGambarPreview();
  gambarHasImage = false;
  gambarBusy = false;
  gambarImg.style.opacity = '1';
  gambarImg.style.display = 'none';
  resetGambarStage(); // gambar produk sebelumnya jangan mewariskan ukuran / label resolusinya
  gambarDropzone.style.display = 'none';
  gambarUploadStatus.style.display = 'none';
  gambarGantiBtn.style.display = 'none';
  gambarBatalBtn.style.display = 'none';
  gambarStatus.style.display = 'block';
  gambarStatus.style.color = 'var(--text-muted)';
  gambarStatus.textContent = 'Memuat gambar…';
  gambarModal.classList.add('show');

  gambarImg.onload = () => { gambarHasImage = true; gambarStatus.style.display = 'none'; gambarImg.style.display = 'block'; gambarDropzone.style.display = 'none'; gambarBatalBtn.style.display = 'none'; gambarGantiBtn.style.display = 'inline-block'; };
  gambarImg.onerror = () => {
    if (myReq !== gambarModalReqId) return;
    gambarHasImage = false;
    gambarStatus.style.display = 'none';
    gambarGantiBtn.style.display = 'none';
    showGambarDropzone();
  };

  let url;
  try {
    url = await window.PNM_getSignedUrl('thumbnails', kodeForUrl + '.png');
  } catch (e) {
    if (myReq !== gambarModalReqId) return; // user udah buka produk lain / tutup modal selama nunggu
    gambarStatus.style.display = 'none';
    gambarGantiBtn.style.display = 'none';
    showGambarDropzone();
    return;
  }
  if (myReq !== gambarModalReqId) return;
  gambarImg.src = url;
}
S.openGambarModal = openGambarModal;

function showGambarDropzone() {
  gambarImg.style.display = 'none';
  gambarMeta.hidden = true;
  gambarStatus.style.display = 'none';
  gambarUploadStatus.style.display = 'none';
  gambarDropzone.style.display = 'flex';
  // Kalau masih ada gambar lama yang valid, kasih jalan balik (Batal) -- dulu klik
  // "Ganti Gambar" langsung nyembunyiin gambar lama tanpa opsi kembali.
  gambarBatalBtn.style.display = gambarHasImage ? 'inline-block' : 'none';
  gambarGantiBtn.style.display = 'none';
}
gambarGantiBtn.addEventListener('click', () => { if (!gambarBusy) showGambarDropzone(); });
gambarBatalBtn.addEventListener('click', () => {
  if (gambarBusy || !gambarHasImage) return;
  gambarDropzone.style.display = 'none';
  gambarBatalBtn.style.display = 'none';
  gambarUploadStatus.style.display = 'none';
  gambarImg.style.display = 'block';
  gambarGantiBtn.style.display = 'inline-block';
  applyGambarStage(); // load tidak menyala lagi untuk gambar yang sama, jadi label resolusi dipasang ulang manual
});

setupDropzone(gambarDropzone, gambarFileInput, handleGambarFileDropped);

// PASTE GAMBAR (Ctrl+V) — alternatif ke drag&drop/klik-pilih-file di atas, gak
// gantiin, cuma nambahin jalur ketiga. Aktif selama modal gambar produk lagi
// kebuka, baik posisi masih nunjukin dropzone kosong MAUPUN udah ada gambar
// lama ketampil (user gak perlu klik "Ganti Gambar" dulu — paste langsung
// jalan, sama kayak reflex umum "copy gambar dari WA/browser lalu Ctrl+V").
// Listener dipasang di document (bukan di gambarDropzone) karena elemen
// dropzone-nya sendiri kadang disembunyikan (display:none) pas gambar lama
// lagi ketampil, dan elemen yang disembunyikan gak bisa nerima focus/paste.
S.onGlobal(document, 'paste', (e) => {
  if (!gambarModal.classList.contains('show')) return;
  const items = e.clipboardData && e.clipboardData.items;
  if (!items || !items.length) return;
  let imageItem = null;
  for (const item of items) {
    if (item.kind === 'file' && item.type && item.type.startsWith('image/')) { imageItem = item; break; }
  }
  // bukan gambar di clipboard (mis. user paste teks) — biarin lewat begitu
  // aja, jangan preventDefault supaya paste teks normal (kalau ada input
  // lain di modal) tetap jalan seperti biasa.
  if (!imageItem) return;
  e.preventDefault();
  const pastedFile = imageItem.getAsFile();
  if (!pastedFile) return;
  if (!gambarCurrentKodeForUrl) return;
  // Clipboard paste gak punya nama file asli (browser kasih nama generik
  // kayak "image.png") — di-rename dulu jadi kode_barang.<ext> (sama kayak
  // nama akhir file gambar produk ini di Storage) SEBELUM dilempar ke
  // handleGambarFileDropped, biar teks status upload ("Mengunggah ...")
  // nampilin kode barangnya, bukan "image.png" yang gak informatif.
  const ext = (pastedFile.type && pastedFile.type.split('/')[1]) || 'png';
  const namedFile = new File([pastedFile], `${gambarCurrentKodeForUrl}.${ext}`, { type: pastedFile.type });
  handleGambarFileDropped(namedFile);
});

async function handleGambarFileDropped(file) {
  if (!gambarCurrentKodeForUrl || gambarBusy) return;
  const keyError = thumbnailKeyError(gambarCurrentKodeForUrl);
  if (keyError) {
    S.showToast(keyError, 'error');
    return;
  }
  if (!file.type.startsWith('image/')) {
    S.showToast('File harus berupa gambar (foto/screenshot).', 'error');
    return;
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    S.showToast(`File terlalu besar (${formatFileSizeMb(file.size)}). Maksimal ${formatFileSizeMb(MAX_UPLOAD_SIZE_BYTES)}.`, 'error');
    return;
  }
  // Validasi isi file "beneran gambar" terjadi otomatis di imageFileToPngBlob()
  // (didekode via <img>/<canvas>, di-re-encode jadi PNG asli).
  const kode = gambarCurrentKodeForUrl;          // snapshot: modal bisa pindah produk selagi upload jalan
  const myReq = gambarModalReqId;
  const stillHere = () => myReq === gambarModalReqId && gambarCurrentKodeForUrl === kode;
  const finalFilename = kode + '.png';
  const prevSrc = (gambarHasImage && gambarImg.src && !gambarImg.src.startsWith('blob:')) ? gambarImg.src : ''; // buat rollback kalau upload gagal

  // Gambar terlalu kecil -> kasih tahu SEKARANG (bukan nanti pas PDF/Excel-nya sudah terkirim ke RS). Sengaja cuma
  // peringatan, bukan blokir: kadang memang itu satu-satunya sumber yang ada. Batal = tidak ada yang berubah.
  if (gambarSizeChecking) return;
  gambarSizeChecking = true;
  let lanjut = true;
  try {
    const dim = await readImageSize(file);
    if (dim && isLowRes(dim.w, dim.h)) {
      lanjut = await S.showConfirmModal({
        title: 'Gambar ini kecil',
        text: `Ukurannya hanya ${dim.w} × ${dim.h} px. Di PDF / Excel lampiran gambarnya akan tampak buram. Disarankan sisi terpanjang minimal ${LOW_RES_PX} px.`,
        okText: 'Tetap unggah',
        cancelText: 'Batal',
      });
    }
  } finally {
    gambarSizeChecking = false;
  }
  if (!lanjut || !stillHere()) return; // batal, atau viewer sudah pindah produk selagi menunggu konfirmasi
  gambarBusy = true;
  gambarDropzone.style.display = 'none';
  gambarBatalBtn.style.display = 'none';
  gambarGantiBtn.style.display = 'none';
  gambarStatus.style.display = 'none';
  gambarUploadStatus.style.display = 'block';
  gambarUploadStatus.textContent = `Mengunggah "${file.name}"…`;
  try {
    const pngBlob = await imageFileToPngBlob(file);

    // Preview LANGSUNG dari file lokal yang barusan dipilih -- user langsung lihat gambar
    // barunya tanpa nunggu server/signed URL, dan gak mungkin kebalik ke gambar lama.
    if (stillHere()) {
      revokeGambarPreview();
      gambarPreviewObjUrl = URL.createObjectURL(pngBlob);
      gambarImg.onload = () => { gambarHasImage = true; gambarImg.style.display = 'block'; gambarImg.style.opacity = '0.45'; };
      gambarImg.onerror = null;
      gambarImg.src = gambarPreviewObjUrl;
      gambarImg.style.display = 'block';
      gambarImg.style.opacity = '0.45'; // diredupin = "lagi nyimpen"
    }

    await uploadToSupabaseStorage('thumbnails', finalFilename, pngBlob, 'image/png');

    // ROOT CAUSE bug "ganti gambar balik ke gambar lama": file ditimpa di path yang SAMA,
    // sementara PNM_getSignedUrl nge-cache signed URL 1 jam, dan lampiranThumbCache nyimpen
    // thumbnail rincian set yang sudah diproses. Dua-duanya harus dibuang, kalau enggak,
    // semua tempat (modal ini, Copy+Gambar, export Excel, rincian set) tetap ngambil yang lama.
    if (typeof window.PNM_invalidateSignedUrl === 'function') window.PNM_invalidateSignedUrl('thumbnails', finalFilename);
    lampiranThumbCache.delete(finalFilename);
    try { rincianRefreshThumb?.(finalFilename); } catch (err) { console.error('refresh thumbnail Rincian Set gagal', err); }

    if (stillHere()) {
      gambarImg.style.opacity = '1';
      gambarImg.style.display = 'block';
      gambarHasImage = true;
      gambarUploadStatus.style.display = 'none';
      gambarGantiBtn.style.display = 'inline-block';
    }
    S.showToast(`Gambar produk tersimpan sebagai "${finalFilename}" ✓`, 'success');
  } catch (e) {
    const errMsg = 'Gagal mengunggah "' + finalFilename + '": ' + (e.message || e);
    S.showToast(errMsg, 'error');
    if (stillHere()) {
      revokeGambarPreview();
      gambarImg.style.opacity = '1';
      gambarUploadStatus.style.display = 'block';
      gambarUploadStatus.textContent = errMsg;
      if (prevSrc) {
        // Rollback: gambar lama balik ditampilkan (preview lokal yang gagal disimpan dibuang),
        // tombol Ganti Gambar tersedia lagi buat coba ulang.
        gambarImg.onload = () => { gambarHasImage = true; gambarImg.style.display = 'block'; gambarGantiBtn.style.display = 'inline-block'; };
        gambarImg.src = prevSrc;
        gambarImg.style.display = 'block';
        gambarDropzone.style.display = 'none';
        gambarGantiBtn.style.display = 'inline-block';
      } else {
        gambarHasImage = false;
        gambarImg.style.display = 'none';
        gambarDropzone.style.display = 'flex';
      }
    }
  } finally {
    if (myReq === gambarModalReqId) gambarBusy = false;
  }
}

let lampiranBucketFiles = null; // cache daftar file di bucket
let lampiranCurrentProdukId = null;
let lampiranCurrentKode = null;
let lampiranCurrentFilename = null;

// id + nama produk dalam SATU request (nama dipakai judul modal Lampiran).
async function getProdukInfo(kode_produk) {
  const r = await S.sesiFetch(`produk?kode_produk=eq.${encodeURIComponent(kode_produk)}&select=id,nama_produk&limit=1`);
  const data = await r.json();
  return (data && data.length) ? data[0] : null;
}
async function getProdukId(kode_produk) {
  const info = await getProdukInfo(kode_produk);
  return info ? info.id : null;
}

async function getSavedBrosurUrl(produk_id) {
  // Dulu sengaja pakai ANON_KEY karena policy anon_select brosur mengizinkan itu.
  // Sekarang policy-nya sudah disempitkan ke `authenticated` saja, jadi wajib
  // pakai token sesi user yang login, konsisten sama fungsi lain di file ini.
  const token = await getFreshToken();
  if (!token) return null; // belum/nggak login — anggap saja belum ada brosur tersimpan
  const rows = await getBrosurRows(produk_id, token);
  return rows.length ? rows[0].url : null;
}

// Semua baris brosur produk ini, URUTAN PASTI: yang paling baru disimpan di atas (id desc). Dulu `limit=1` tanpa order -> kalau
// produk punya >1 baris brosur (mis. satu basi/rusak dari dulu + satu yang baru dipilih), baris mana yang terbaca tidak menentu,
// dan sering yang basi: export bilang "lampiran belum ada / gagal dimuat" padahal file yang benar sudah dipilih & disimpan.
async function getBrosurRows(produk_id, tokenIn) {
  const token = tokenIn || await getFreshToken();
  if (!token) return [];
  const r = await fetch(`${SUPABASE_URL}/rest/v1/produk_media?produk_id=eq.${produk_id}&jenis=eq.brosur&select=id,url&order=id.desc&limit=20`, {
    headers: {'apikey':ANON_KEY,'Authorization':'Bearer '+token}
  });
  if (!r.ok) return [];
  const data = await r.json();
  if (!Array.isArray(data)) return [];
  // Baris yang menunjuk file di bucket lampiran-unit didahulukan; link eksternal (mis. Google Drive yang diisi manual di Product
  // Manager) ditaruh di belakang. Link eksternal TIDAK PERNAH bisa dimuat di sini (CSP connect-src hanya mengizinkan Supabase),
  // jadi tidak boleh menutupi file bucket yang valid. Urutan di dalam tiap kelompok tetap id desc (stabil).
  const bucket = (x) => lampiranPath(x.url) !== null;
  return [...data.filter(bucket), ...data.filter(x => !bucket(x))];
}

async function listLampiranBucket() {
  if (lampiranBucketFiles) return lampiranBucketFiles;
  // SECURITY FIX: dulu pakai ANON_KEY buat list SELURUH isi bucket — karena
  // ANON_KEY public (ada di bundle JS), ini artinya siapapun tanpa login bisa
  // enumerasi semua nama file lampiran tanpa buka aplikasi sama sekali. Bucket ini
  // memang punya URL publik utk file individual (by design), tapi listing massal
  // gak perlu ikut dibuka ke non-user — sekarang pakai token sesi user yang login.
  const listToken = await getFreshToken();
  // SECURITY FIX (round 2): fallback `|| ANON_KEY` di sini sebenarnya membatalkan
  // fix di comment lama di atas — kalau getFreshToken() balikin null (sesi habis),
  // request tetep jalan pakai anon key, jadi listing bucket bisa diakses ulang tanpa
  // login. Sekarang wajib ada token sesi; kalau nggak ada, gagal terang-terangan.
  if (!listToken) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/list/lampiran-unit`, {
    method: 'POST',
    headers: {'apikey':ANON_KEY,'Authorization':'Bearer '+listToken,'Content-Type':'application/json'},
    body: JSON.stringify({prefix:'', limit:1000, offset:0, sortBy:{column:'name',order:'asc'}})
  });
  const data = await r.json().catch(() => null);
  // FIX: dulu response non-OK (400/403, mis. RLS nolak) diam-diam dianggap daftar
  // kosong DAN ke-cache sebagai [] -> picker bilang "Tidak ada file yang cocok"
  // tanpa error apa pun. Sekarang error-nya dilempar biar kelihatan di UI, dan
  // daftar kosong gak di-cache (biar bisa dicoba lagi tanpa reload).
  if (!r.ok || !Array.isArray(data)) {
    throw new Error((data && (data.message || data.error)) || ('Gagal list bucket (HTTP ' + r.status + ')'));
  }
  const names = data.map(f => f.name).filter(n => n && n.toLowerCase().endsWith('.pdf'));
  console.debug('[lampiran] list bucket:', data.length, 'objek,', names.length, 'pdf');
  if (names.length) lampiranBucketFiles = names;
  return names;
}

function renderSuggestList(filterText) {
  const q = (filterText||'').toLowerCase().trim();
  const files = lampiranBucketFiles || [];
  const matches = q ? files.filter(f => f.toLowerCase().includes(q)) : files;
  if (!matches.length) {
    lampiranSuggestList.innerHTML = `<div style="padding:10px;font-size:12px;color:var(--text-muted)">Tidak ada file yang cocok.</div>`;
    lampiranSuggestList.style.display = 'block';
    return;
  }
  lampiranSuggestList.innerHTML = matches.slice(0, 50).map(f =>
    `<div class="lampiran-suggest-item" data-file="${f.replace(/"/g,'&quot;')}" style="padding:8px 10px;font-size:13px;cursor:pointer;border-bottom:1px solid var(--border)">${f}</div>`
  ).join('');
  lampiranSuggestList.style.display = 'block';
  lampiranSuggestList.querySelectorAll('.lampiran-suggest-item').forEach(el => {
    el.addEventListener('mouseenter', () => el.style.background = 'var(--surface-2)');
    el.addEventListener('mouseleave', () => el.style.background = '');
    el.addEventListener('click', () => selectLampiranFile(el.dataset.file));
  });
}

async function selectLampiranFile(filename) {
  lampiranCurrentFilename = filename;
  lampiranSearchInput.value = filename;
  lampiranSuggestList.style.display = 'none';
  try {
    const url = await lampiranSignedUrl(filename);
    await renderPdfFromUrl(url);
    lampiranSaveRow.style.display = 'flex';
    lampiranGantiBtn.style.display = 'inline-block';
  } catch (e) {
    lampiranStatus.style.display = 'block';
    lampiranStatus.textContent = 'Gagal buka file itu: ' + (e.message||e);
    return;
  }
  // Memilih / mengunggah file = memasangnya ke produk ini. Dulu masih perlu klik "Simpan" terpisah; kalau modal ditutup tanpa itu,
  // Export & SPH tidak tahu file-nya (mereka hanya membaca brosur TERSIMPAN) dan melaporkan "lampiran belum ada".
  await simpanBrosurTerpilih({ otomatis: true });
}

lampiranSearchInput.addEventListener('input', () => renderSuggestList(lampiranSearchInput.value));
lampiranSearchInput.addEventListener('focus', () => renderSuggestList(lampiranSearchInput.value));

async function renderPdfFromUrl(pdfUrl) {
  lampiranPages.innerHTML = '';
  lampiranStatus.style.display = 'block';
  lampiranStatus.textContent = 'Memuat PDF…';
  await ensurePdfJs(); // lazy: pdf.js baru didownload di sini, pas fitur ini beneran dipakai
  const pdf = await pdfjsLib.getDocument({ url: pdfUrl, isEvalSupported: false }).promise; // CVE-2024-4367: matikan eksekusi JS pdf.js 3.x
  lampiranStatus.textContent = `Merender ${pdf.numPages} halaman…`;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const img = document.createElement('img');
    img.src = canvas.toDataURL('image/jpeg', 0.85);
    img.style.cssText = 'width:100%;border:1px solid var(--border);border-radius:8px;display:block';
    lampiranPages.appendChild(img);
    lampiranStatus.textContent = `Merender halaman ${p} / ${pdf.numPages}…`;
  }
  lampiranStatus.style.display = 'none';
}

// versi headless (tanpa render ke DOM) buat dipakai di export Excel
async function getPdfPagesBase64(pdfUrl, scale = 1.5) {
  await ensurePdfJs(); // lazy: sama seperti renderPdfFromUrl() di atas
  const pdf = await pdfjsLib.getDocument({ url: pdfUrl, isEvalSupported: false }).promise; // CVE-2024-4367: matikan eksekusi JS pdf.js 3.x
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push({
      base64: canvas.toDataURL('image/jpeg', 0.85).split(',')[1],
      width: viewport.width,
      height: viewport.height
    });
  }
  return pages;
}

// ambil halaman lampiran (PDF) suatu kode produk, pakai prioritas yg sama dgn modal: saved url -> auto match -> kosong
async function getLampiranPagesForKode(kode_produk) {
  function filenameFromUrl(url) {
    try {
      const last = url.split('/').pop().split('?')[0];
      return decodeURIComponent(last).replace(/\.pdf$/i, '');
    } catch (e) { return kode_produk; }
  }
  // alasan (dipakai peringatan Export): 'tersimpan-gagal' = ada brosur tersimpan tapi tidak satu pun bisa dimuat;
  // 'tersimpan-eksternal' = brosur tersimpan hanya berupa link luar (mis. Google Drive) yang tidak bisa dimuat aplikasi;
  // 'tidak-ada' = tidak ada brosur tersimpan dan kode.pdf tidak ketemu di bucket.
  let tersimpanGagal = [];
  const tersimpanEksternal = [];
  try {
    const produk_id = await getProdukId(kode_produk);
    if (produk_id) {
      // Coba SEMUA baris brosur, terbaru dulu: satu baris basi tidak boleh menutupi baris yang benar.
      for (const row of await getBrosurRows(produk_id)) {
        if (lampiranPath(row.url) === null) { tersimpanEksternal.push(row.url); continue; } // link Drive dll: diblokir CSP, jangan dicoba
        try {
          const pages = await getPdfPagesBase64(await lampiranSignedUrl(row.url));
          if (pages.length) return { filename: filenameFromUrl(row.url), pages };
          tersimpanGagal.push(row.url);
        } catch (e) { tersimpanGagal.push(row.url); /* lanjut baris berikutnya / auto */ }
      }
    }
  } catch (e) { /* sengaja diam: lookup lampiran tersimpan gagal → jatuh ke pencarian otomatis di bawah */ }
  try {
    const pages = await getPdfPagesBase64(await lampiranSignedUrl(kode_produk + '.pdf'));
    return { filename: kode_produk, pages };
  } catch (e) {
    if (tersimpanGagal.length || tersimpanEksternal.length) console.warn('[lampiran] brosur tersimpan tidak bisa dimuat', kode_produk, { gagal: tersimpanGagal, eksternal: tersimpanEksternal });
    return { filename: kode_produk, pages: [], alasan: tersimpanGagal.length ? 'tersimpan-gagal' : (tersimpanEksternal.length ? 'tersimpan-eksternal' : 'tidak-ada') };
  }
}
S.getLampiranPagesForKode = getLampiranPagesForKode;

let lampiranCurrentIsSet = false; // dipakai toggle-btn buat tau mode "kembali" yang bener

// Brand dari awalan kode: AD... = ADLER, RB... = ROBUST (kode produk SET & komponennya sama-sama begitu).
const LAMPIRAN_BRANDS = {
  robust: { label: 'ROBUST', logo: '/assets/robust-logo.png', ratio: 2048 / 243, h: 13 },
  adler: { label: 'ADLER', logo: '/assets/adler-logo.png', ratio: 750 / 196, h: 17 },
};
function lampiranBrandOf(kode) {
  const k = String(kode || '').toUpperCase();
  return k.startsWith('AD') ? 'adler' : k.startsWith('RB') ? 'robust' : null;
}
// Nama set tanpa awalan "SET"/nama brand (brand sudah tampil sebagai logo di kepala modal).
function lampiranCleanName(nama, kode) {
  const n = String(nama || '').trim().replace(/^(SET\s+)?(ROBUST|ADLER)\s+/i, '').replace(/^SET\s+/i, '').trim();
  return n || kode;
}
function setLampiranBrand(kode_produk) {
  const b = lampiranBrandOf(kode_produk);
  const def = b && LAMPIRAN_BRANDS[b];
  if (!def) { lampiranModal.removeAttribute('data-brand'); lampiranBrand.hidden = true; lampiranBrand.replaceChildren(); return; }
  lampiranModal.dataset.brand = b;
  const mark = document.createElement('i');
  mark.className = 'lp-brand-mark';
  mark.style.cssText = `--logo:url(${def.logo});--ar:${def.ratio};--h:${def.h}px`;
  const name = document.createElement('span');
  name.className = 'sr-only';
  name.textContent = def.label;
  lampiranBrand.replaceChildren(mark, name);
  lampiranBrand.hidden = false;
}

async function openLampiranModal(kode_produk, isSet) {
  lampiranTitle.textContent = 'Lampiran — ' + kode_produk;
  lampiranSub.hidden = true;
  lampiranSub.replaceChildren();
  setLampiranBrand(isSet ? kode_produk : null);
  lampiranPages.innerHTML = '';
  lampiranSetRincian.innerHTML = '';
  lampiranSetRincian.style.display = 'none';
  lampiranPicker.style.display = 'none';
  lampiranSuggestList.style.display = 'none';
  lampiranSearchInput.value = '';
  lampiranSaveRow.style.display = 'none';
  lampiranGantiBtn.style.display = 'none';
  lampiranToggleBtn.style.display = 'none';
  lampiranUploadStatus.style.display = 'none';
  lampiranDropzone.classList.remove('dragover');
  lampiranSaveBtn.disabled = false;
  lampiranSaveBtn.textContent = 'Simpan';
  lampiranStatus.style.display = 'block';
  lampiranStatus.textContent = 'Memuat lampiran…';
  lampiranModal.classList.add('show');
  lampiranCurrentKode = kode_produk;
  lampiranCurrentProdukId = null; // jangan bawa id produk sebelumnya selagi lookup baru jalan
  lampiranCurrentFilename = null;
  lampiranCurrentIsSet = !!isSet;

  // getProdukId() dijalankan SEKALI dan promise-nya dibagi ke getSetItems()
  // (dulu: lookup id ini dikerjakan dua kali, berurutan, sebelum rincian set
  // mulai di-fetch -- 2 round-trip sia-sia, terasa banget di jaringan HP).
  const produkInfoPromise = getProdukInfo(kode_produk);
  const produkIdPromise = produkInfoPromise.then(p => (p ? p.id : null));

  if (lampiranCurrentIsSet) {
    produkIdPromise.then(id => {
      if (lampiranCurrentKode === kode_produk) lampiranCurrentProdukId = id; // jangan timpa kalau modal sudah ganti produk
    }).catch(() => {});
    // Default buat SET: rincian isi set + gambar — "lampiran" SET pada
    // dasarnya emang dari isi komponennya (persis sheet per-set di export
    // Excel), bukan brosur terpisah yang perlu dicari/diupload. Pintu upload
    // PDF manual TETAP dibuka lewat toggle-btn, buat kasus SET yang beneran
    // punya brosur paket dari vendor.
    await renderSetRincianInLampiranModal(kode_produk, produkIdPromise, produkInfoPromise);
    lampiranToggleBtn.textContent = 'Upload Lampiran PDF';
    lampiranToggleBtn.style.display = 'inline-block';
    // pastikan lampiranCurrentProdukId sudah terisi sebelum alur PDF jalan
    lampiranToggleBtn.onclick = async () => { await produkIdPromise.catch(() => {}); runPdfLookupFlow(kode_produk); };
    return;
  }

  lampiranCurrentProdukId = await produkIdPromise;
  await runPdfLookupFlow(kode_produk);
}
S.openLampiranModal = openLampiranModal;

// Rincian isi set + gambar, ditampilkan sebagai tabel di modal Lampiran —
// data & foto diambil dari sumber yang SAMA dengan sheet per-set di export
// Excel (get_set_items via getSetItems + fetchImageBase64/removeBackground),
// jadi apa yang keliatan di sini bakal konsisten sama isi file export nanti.
// Cache thumbnail yang SUDAH diproses (downscale + removeBackground) per key bucket,
// selama modul konversian ini hidup -- buka ulang lampiran set yang sama = gambar
// langsung ada, nol fetch. Dibatasi 200 entri (FIFO) biar memori HP gak membengkak.
const lampiranThumbCache = new Map();
let rincianRefreshThumb = null; // diisi renderSetRincianInLampiranModal(); dipanggil handleGambarFileDropped() sesudah gambar diganti
const LAMPIRAN_THUMB_CACHE_MAX = 200;
const LAMPIRAN_IMG_CONCURRENCY = 4; // dulu tak terbatas (semua item sekaligus) -> HP tersedak decode+canvas paralel
async function getRincianThumb(it) {
  const key = thumbKeyForItem(it);
  if (lampiranThumbCache.has(key)) return lampiranThumbCache.get(key);
  const raw = await S.fetchImageBase64(it.kode_asli, it.kode_produk);
  const out = raw ? await S.removeBackground(raw) : null;
  if (out) {
    lampiranThumbCache.set(key, out);
    if (lampiranThumbCache.size > LAMPIRAN_THUMB_CACHE_MAX) lampiranThumbCache.delete(lampiranThumbCache.keys().next().value);
  }
  return out; // null (gagal/gak ada gambar) sengaja gak di-cache, biar bisa dicoba lagi
}

async function renderSetRincianInLampiranModal(kode_produk, produkIdPromise, produkInfoPromise) {
  lampiranPages.innerHTML = '';
  lampiranPicker.style.display = 'none';
  lampiranSaveRow.style.display = 'none';
  lampiranGantiBtn.style.display = 'none';
  lampiranSetRincian.style.display = 'none';
  lampiranStatus.style.display = 'block';
  lampiranStatus.textContent = 'Memuat rincian set…';

  let items;
  try {
    items = await S.getSetItems(kode_produk, produkIdPromise);
  } catch (e) {
    lampiranStatus.textContent = 'Gagal memuat rincian set: ' + (e.message || e);
    return;
  }
  if (!items.length) {
    lampiranStatus.textContent = 'Rincian isi set tidak ditemukan buat produk ini.';
    return;
  }
  // Jumlah item set ikut tampil di judul modal, dan masuk cache yang dipakai label tombol
  // "Lihat Lampiran · N item" (satu sumber angka, gak mungkin beda antara tombol & isi modal).
  S.setItemCountCache.set(kode_produk, items.length);

  // Gambar TIDAK lagi ditunggu semuanya sebelum tabel muncul: tabel (kode/nama/qty)
  // dirender dulu, gambar nyusul satu-satu (pool terbatas) -- lihat blok setelah
  // innerHTML di bawah. imgs[] diprefill dari cache supaya buka-ulang instan.
  const imgs = items.map(it => lampiranThumbCache.get(thumbKeyForItem(it)) || null);

  lampiranStatus.style.display = 'none';
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  // Ringkasan: jenis item unik (kode_produk berbeda) + total qty (jumlah pcs semua
  // baris). qty null dihitung 1 -- sama dengan yang ditampilkan di kolom Qty.
  const uniqueCount = new Set(items.map(it => it.kode_produk)).size;
  const totalQty = items.reduce((sum, it) => sum + (Number(it.qty ?? 1) || 0), 0);
  const fmtNum = (n) => n.toLocaleString('id-ID');
  const imgTag = (b64) => `<img src="data:image/png;base64,${b64}" alt="">`;
  // Isi sel Gambar: SELALU dibungkus tombol, termasuk saat masih "…" / gagal "—" (klik di situ membuka
  // viewer yang sama dengan ikon mata di kartu produk, dan kalau gambarnya belum ada viewer menampilkan
  // dropzone upload). Dipakai render awal, pemuatan progresif, dan refresh sesudah ganti gambar.
  const imgCell = (b64, fallback = '…') => `<button type="button" class="lp-img-btn" title="Lihat gambar" aria-label="Lihat gambar">${b64 ? imgTag(b64) : `<span class="lp-img-wait">${fallback}</span>`}</button>`;
  const rows = items.map((it, i) => {
    const q = Number(it.qty ?? 1) || 0;
    return `
    <tr>
      <td class="lp-no">${it.urutan || i + 1}</td>
      <td class="lp-name">
        <div class="lp-name-main">${esc(it.nama_produk)}</div>
        <button type="button" class="lp-kode" data-kode="${esc(it.kode_produk)}" title="Klik untuk copy kode">${esc(it.kode_produk)}</button>
      </td>
      <td class="lp-qty">${q > 1 ? `<span class="lp-qty-multi">${q}</span>` : q}</td>
      <td class="lp-img" data-i="${i}">${imgCell(imgs[i])}</td>
    </tr>`;
  }).join('');

  // Kepala modal: nama set (bukan kode) + kode kecil + ringkasan angka.
  produkInfoPromise = produkInfoPromise || Promise.resolve(null);
  const info = await produkInfoPromise.catch(() => null);
  if (lampiranCurrentKode !== kode_produk) return; // modal sudah ganti isi selagi menunggu
  lampiranTitle.textContent = lampiranCleanName(info && info.nama_produk, kode_produk);
  lampiranSub.innerHTML = `
    <span class="lp-sub-kode">${esc(kode_produk)}</span>
    <span class="lp-sub-stat"><b>${fmtNum(uniqueCount)}</b> jenis item</span>
    <span class="lp-sub-stat"><b>${fmtNum(totalQty)}</b> pcs</span>`;
  lampiranSub.hidden = false;

  lampiranSetRincian.innerHTML = `
    <div class="lp-toolbar">
      <button id="lampiran-copy-gambar-btn" class="lp-btn lp-btn-primary" title="Copy sebagai tabel HTML — gambarnya ikut kalau di-paste ke Excel / Word. Di Google Sheet, paste pakai Ctrl+Shift+V biar dapat rumus =IMAGE()">
        <i class="ti ti-photo"></i><span>Copy + Gambar</span>
      </button>
      <button id="lampiran-copy-sheet-btn" class="lp-btn" title="Copy kode, deskripsi, qty — teks doang, paling aman ke mana pun">
        <i class="ti ti-copy"></i><span>Copy Teks</span>
      </button>
      <button id="lampiran-xlsx-btn" class="lp-btn" title="Download .xlsx — gambar beneran nempel di cell (paling pasti, tinggal copy range-nya ke file kamu)">
        <i class="ti ti-file-spreadsheet"></i><span>.xlsx</span>
      </button>
      <button id="lampiran-pdf-btn" class="lp-btn" title="Download PDF Lampiran Set — layout sama persis dengan tab Lampiran Set di Document Maker">
        <i class="ti ti-file-type-pdf"></i><span>PDF</span>
      </button>
    </div>
    <table class="lp-table">
      <thead>
        <tr><th class="lp-no">No</th><th>Nama produk</th><th class="lp-qty">Qty</th><th class="lp-img">Gambar</th></tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="2" class="lp-foot-label">Total ${fmtNum(uniqueCount)} jenis item</td>
          <td class="lp-qty">${fmtNum(totalQty)}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>`;
  lampiranSetRincian.style.display = 'block';

  // Tombol copy: kode + deskripsi (nama_produk) + qty aja, format TSV (tab-separated)
  // biar pas di-paste ke Google Sheet langsung kepisah otomatis per kolom — gambar
  // sengaja gak diikutkan karena gambar gak bisa ditempel lewat clipboard teks biasa.
  const copyBtn = document.getElementById('lampiran-copy-sheet-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => copySetRincianToClipboard(items, copyBtn));
  }
  // Dua jalur tambahan buat bawa GAMBAR ikut kecopy — lihat komentar panjang
  // di atas copySetRincianWithImages() soal kenapa harus dua-duanya, bukan
  // cuma nambahin kolom gambar di TSV yang udah ada.
  const copyImgBtn = document.getElementById('lampiran-copy-gambar-btn');
  if (copyImgBtn) {
    copyImgBtn.addEventListener('click', () => copySetRincianWithImages(items, imgs, copyImgBtn, kode_produk));
  }
  const xlsxBtn = document.getElementById('lampiran-xlsx-btn');
  if (xlsxBtn) {
    // .xlsx menanam gambar -> tunggu pemuatan gambar selesai kalau user klik terlalu cepat.
    // (Copy+Gambar sengaja TIDAK menunggu: dia pakai signed URL, bukan imgs[], dan
    // menahan klik bisa bikin Safari menganggap user-gesture-nya sudah hangus.)
    xlsxBtn.addEventListener('click', async () => { await imgsReady; downloadSetRincianXlsx(kode_produk, items, imgs, xlsxBtn); });
  }

  const pdfBtn = document.getElementById('lampiran-pdf-btn');
  if (pdfBtn) {
    // Sama seperti .xlsx: tunggu gambar selesai dimuat, supaya PDF tidak keluar dengan kotak gambar kosong.
    pdfBtn.addEventListener('click', async () => { await imgsReady; downloadSetRincianPdf(kode_produk, items, imgs, pdfBtn); });
  }

  // ── Muat gambar progresif ──
  // 1) SATU request createSignedUrls utk semua item (mengisi cache PNM_getSignedUrl),
  //    bukan N request createSignedUrl terpisah dari tiap fetchImageBase64().
  // 2) Pool 4 worker: fetch -> downscale -> removeBackground, tiap gambar langsung
  //    di-paint begitu selesai. Berhenti sendiri kalau modal sudah ganti isi.
  const tbody = lampiranSetRincian.querySelector('tbody');
  tbody.addEventListener('click', async (e) => {
    // Klik gambar = sama persis dengan ikon mata di kartu produk (S.openGambarModal). Modal gambar
    // z-index-nya sama (70) tapi lebih belakang di DOM, jadi tampil di atas modal Rincian Set ini.
    const g = e.target.closest('.lp-img-btn');
    if (g) {
      const it = items[Number(g.closest('td')?.dataset.i)];
      if (it) S.openGambarModal(it.kode_asli, it.kode_produk, it.nama_produk);
      return;
    }
    const k = e.target.closest('.lp-kode');
    if (!k) return;
    try { await navigator.clipboard.writeText(k.dataset.kode); } catch (err) { return; }
    k.classList.add('copied');
    setTimeout(() => k.classList.remove('copied'), 900);
  });
  const imgsReady = (async () => {
    try { await window.PNM_getSignedUrls('thumbnails', items.map(thumbKeyForItem)); } catch (e) { /* fetchImageBase64 punya jalur sign sendiri */ }
    let next = 0;
    const worker = async () => {
      while (tbody && tbody.isConnected) {
        const i = next++;
        if (i >= items.length) return;
        if (imgs[i]) continue; // sudah dari cache
        let out = null;
        try { out = await getRincianThumb(items[i]); } catch (e) { out = null; }
        imgs[i] = out;
        const cell = tbody.rows[i] && tbody.rows[i].cells[3];
        if (cell) cell.innerHTML = imgCell(out, '—');
      }
    };
    await Promise.all(Array.from({ length: Math.min(LAMPIRAN_IMG_CONCURRENCY, items.length) }, worker));
  })();

  // Gambar diganti/diunggah lewat viewer (handleGambarFileDropped) selagi tabel ini masih terbuka di
  // belakangnya: muat ulang thumbnail baris yang kodenya sama supaya tabel (dan Copy+Gambar / .xlsx / PDF
  // yang membaca imgs[]) tidak memakai gambar lama. Cache & signed URL-nya sudah dibuang pemanggil.
  rincianRefreshThumb = (key) => {
    if (!tbody.isConnected || lampiranCurrentKode !== kode_produk) return;
    items.forEach((it, i) => {
      if (thumbKeyForItem(it) !== key) return;
      imgs[i] = null;
      const cell = () => tbody.rows[i] && tbody.rows[i].cells[3];
      if (cell()) cell().innerHTML = imgCell(null);
      getRincianThumb(it).catch(() => null).then((out) => {
        imgs[i] = out;
        if (tbody.isConnected && cell()) cell().innerHTML = imgCell(out, '—');
      });
    });
  };
}

// Nama object (path) di bucket 'thumbnails' buat satu komponen set/produk.
// Sama aturannya kayak fetchImageBase64() di clipboard.js (pakai kode_asli
// kalau ada, fallback ke kode_produk). Ini path MENTAH buat storage API
// (bukan bagian URL yang perlu di-encode -- SDK Supabase yang urus encoding-
// nya sendiri pas createSignedUrl(s) dipanggil).
function thumbKeyForItem(it) {
  const kode = (it.kode_asli && String(it.kode_asli).trim()) ? String(it.kode_asli).trim() : it.kode_produk;
  return kode + '.png';
}
// SECURITY FIX (bucket 'thumbnails' privat): dulu ada thumbUrlForSetItem()
// yang sync nge-build URL public MENTAH ('.../object/public/thumbnails/KODE.png')
// buat langsung ditaruh ke <img src> / rumus =IMAGE() di clipboard export --
// Excel & Google Sheet yang nge-download gambarnya sendiri, makanya dulu gak
// butuh fetch apa pun di sisi app ini. Sekarang bucket privat, jadi Excel/Sheet
// (yang sama sekali gak punya sesi login app ini) CUMA bisa download gambar itu
// kalau URL-nya SUDAH berupa signed URL (token akses ada di URL-nya sendiri,
// bukan di header Authorization yang gak bisa dikirim <img>/=IMAGE()).
// resolveThumbUrls() di bawah minta signed URL buat SEMUA item sekaligus
// (satu request createSignedUrls, bukan N request createSignedUrl) SEBELUM
// baris-baris HTML/TSV dibangun -- lihat copySetRincianWithImages() & pemakai
// lain (converter.js: Copy+Gambar) yang sekarang await ini duluan.
async function resolveThumbUrls(items) {
  return window.PNM_getSignedUrls('thumbnails', items.map(thumbKeyForItem));
}
S.thumbKeyForItem = thumbKeyForItem;
S.resolveThumbUrls = resolveThumbUrls;

// Tulis beberapa "rasa" (flavor) sekaligus ke clipboard: text/html DAN
// text/plain. Aplikasi tujuan yang milih mau pakai yang mana — Excel & Word
// ambil text/html (jadi gambar ikut), Notepad/paste-as-plain ambil text/plain.
// Fallback buat browser tanpa ClipboardItem (atau konteks non-HTTPS): bikin
// div contenteditable tak terlihat, isi HTML-nya, select, execCommand('copy')
// — cara lama ini juga kebawa sebagai rich text, bukan cuma teks polos.
async function writeRichClipboard(html, plain) {
  if (navigator.clipboard && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' })
      })]);
      return true;
    } catch (e) { /* lanjut ke fallback di bawah */ }
  }
  const holder = document.createElement('div');
  holder.contentEditable = 'true';
  holder.innerHTML = html;
  holder.style.position = 'fixed';
  holder.style.left = '-9999px';
  holder.style.top = '0';
  holder.style.opacity = '0';
  document.body.appendChild(holder);
  const range = document.createRange();
  range.selectNodeContents(holder);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  sel.removeAllRanges();
  document.body.removeChild(holder);
  return ok;
}
S.writeRichClipboard = writeRichClipboard;

// GAMBAR PASTE (WPS/Word). HASIL UJI (wps-paste-lab.html): di WPS, <img src="https://..."> SELALU
// tampil kecil & seragam -- atribut, style px/pt/cm, bahkan diperbesar 3,3x semuanya diabaikan.
// Sebaliknya gambar TERTANAM (data URI) ukurannya DIHORMATI. Jadi gambar sekarang diunduh dulu
// (signed URL -> blob), diperkecil ke maks 2x kotak lewat canvas (tajam tapi clipboard tidak bengkak),
// lalu ditanam sebagai data URI di flavor text/html. Ukuran tampil dihitung dari rasio asli (tidak gepeng).
// Kalau unduh gagal: pakai base64 hasil modal (fallbackB64, kalau ada), terakhir balik ke URL lama.
// Catatan: Excel desktop dulu tidak mau render data URI saat paste -- kalau itu terjadi pakai tombol .xlsx
// (gambar tertanam beneran). Flavor text/plain (=IMAGE) buat Google Sheets tidak berubah.
const PASTE_IMG_BOX = 130;
function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(u); reject(new Error('decode gagal')); };
    im.src = u;
  });
}
async function embedOne(url, fallbackB64, B) {
  const fit = (w, h) => { const k = Math.min(B / w, B / h); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; };
  const fromImg = (im, srcFallback) => {
    const nw = im.naturalWidth, nh = im.naturalHeight;
    const k = Math.min(1, (B * 2) / Math.max(nw, nh));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return Object.assign({ src: c.toDataURL('image/png'), embedded: true }, fit(nw, nh));
  };
  if (url) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(url, { signal: ctl.signal }); clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return fromImg(await blobToImage(await r.blob()));
    } catch (e) { /* lanjut ke fallback */ }
  }
  if (fallbackB64) {
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + fallbackB64; });
      return fromImg(im);
    } catch (e) { /* lanjut */ }
  }
  return { src: url || '', embedded: false, w: B, h: B };
}
// urls: array url (boleh kosong); fallbacks: array base64 opsional. Return [{src,w,h,embedded}]
async function preparePasteImages(urls, fallbacks) {
  const out = new Array(urls.length);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++;
      out[i] = (urls[i] || (fallbacks && fallbacks[i]))
        ? await embedOne(urls[i], fallbacks && fallbacks[i], PASTE_IMG_BOX)
        : { src: '', embedded: false, w: PASTE_IMG_BOX, h: PASTE_IMG_BOX };
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, worker));
  return out;
}
S.PASTE_IMG_BOX = PASTE_IMG_BOX;
S.preparePasteImages = preparePasteImages;

// COPY + GAMBAR.
// Kenapa gak cukup nambahin kolom gambar ke TSV yang udah ada: clipboard teks
// (text/plain) secara definisi cuma bisa bawa karakter — gambar gak punya
// representasi di situ. Jadi dipakai dua jalur sekaligus dalam SATU kali copy:
//
//   text/html  → tabel HTML lengkap sama <img src="https://…/object/sign/thumbnails/KODE.png?token=…">.
//                Excel (desktop) ngebaca flavor ini pas paste, nge-download
//                gambarnya, dan naruh sebagai picture di atas cell-nya. URL-nya
//                BUKAN data:base64 hasil removeBackground(), karena Excel gak
//                mau nge-render data-URI pas paste HTML — konsekuensinya
//                gambar di sini masih ada background aslinya.
//   text/plain → TSV yang kolom terakhirnya rumus =IMAGE("url"). Google Sheet
//                (dan Excel 365, yang udah punya fungsi IMAGE) bakal nge-render
//                rumus ini jadi gambar di DALAM cell. Di Google Sheet pastikan
//                paste-nya Ctrl+Shift+V (paste teks polos), soalnya kalau paste
//                biasa Sheet milih flavor HTML di atas dan <img>-nya dibuang.
// SECURITY FIX: bucket 'thumbnails' sekarang PRIVATE -- URL di atas BUKAN lagi
// URL public permanen, tapi signed URL (resolveThumbUrls(), lihat komentarnya)
// yang kadaluarsa (lihat SIGNED_URL_TTL_SECONDS di shared/supabase-client.js).
// Konsekuensi yang harus disadari tim: kalau sheet/file Excel hasil paste ini
// dibuka LAGI setelah token itu kadaluarsa DAN aplikasi tujuan coba fetch ulang
// gambarnya (Google Sheet's =IMAGE() bisa begitu), gambarnya bakal gagal muat.
// Ini trade-off yang DISENGAJA (itu tujuannya bucket di-private-kan) -- kalau
// kejadian di lapangan, solusi PALING PASTI adalah tombol .xlsx di bawah
// (downloadSetRincianXlsx), yang nge-embed gambar BENERAN ke file (bukan link),
// gak kena masalah token expired sama sekali.
async function copySetRincianWithImages(items, imgs, btnEl, kodeSet) {
  const theme = await S.setBrandTheme(kodeSet, items); // ROBUST biru / ADLER merah
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clean = (s) => String(s ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ').trim();

  // SECURITY FIX: signed URL buat SEMUA item di set ini diminta SEKALIGUS
  // (satu request), sebelum baris HTML/TSV dibangun -- lihat komentar panjang
  // di resolveThumbUrls() di atas soal kenapa ini gak bisa lagi sync kayak dulu.
  let urlMap;
  try {
    urlMap = await resolveThumbUrls(items);
  } catch (e) {
    S.showToast('Gagal menyiapkan URL gambar: ' + (e.message || e), 'error');
    return;
  }

  // UKURAN EKSPLISIT (WPS/Word): paste versi lama (atribut width/height saja, kolom & baris "auto")
  // tampil di WPS dengan gambar ±1/8 ukuran asli dan pucat. Dugaan: importer HTML Word-family
  // menurunkan ukuran gambar dari sel kalau lebar kolom/tinggi baris tidak ditetapkan (belum bisa
  // dites langsung di WPS). Jadi ukuran sekarang ditetapkan di semua lapis sekaligus: atribut + style pada <img>, <colgroup> dengan lebar tetap,
  // table-layout:fixed, dan tinggi baris. Total lebar 600px (±16cm) muat di halaman A4 dengan
  // margin normal. Excel/Sheets juga membaca lebar & tinggi ini, jadi kolom gambarnya ikut rapi.
  const BOX = PASTE_IMG_BOX, ROW_H = BOX + 14;
  const COL_W = [38, 140, 240, 46, BOX + 14]; // NO, KODE, DESKRIPSI, QTY, GAMBAR
  const TABLE_W = COL_W.reduce((a, b) => a + b, 0);
  const TD = 'border:1px solid #000;padding:2px 4px;vertical-align:middle;background:#fff';
  const TH = `border:1px solid #000;padding:2px 4px;vertical-align:middle;background:${theme.hex};color:#fff;text-align:center`;
  S.showToast('Menyiapkan gambar…');
  const dims = await preparePasteImages(items.map((it) => urlMap.get(thumbKeyForItem(it)) || ''), imgs || []);

  const rowsHtml = items.map((it, i) => {
    const url = urlMap.get(thumbKeyForItem(it)) || '';
    const gambarCell = dims[i].src
      ? `<img src="${esc(dims[i].src)}" width="${dims[i].w}" height="${dims[i].h}" style="width:${dims[i].w}px;height:${dims[i].h}px" alt="${esc(it.kode_produk)}">`
      : ''; // kode ini belum ada gambarnya di bucket -- sel dibiarkan kosong (dulu: <img> 404/broken)
    return `<tr style="height:${ROW_H}px">` +
      `<td width="${COL_W[0]}" height="${ROW_H}" valign="middle" align="center" bgcolor="#FFFFFF" style="${TD};text-align:center">${it.urutan || i + 1}</td>` +
      `<td width="${COL_W[1]}" valign="middle" bgcolor="#FFFFFF" style="${TD}">${esc(it.kode_produk)}</td>` +
      `<td width="${COL_W[2]}" valign="middle" bgcolor="#FFFFFF" style="${TD}">${esc(it.nama_produk)}</td>` +
      `<td width="${COL_W[3]}" valign="middle" align="center" bgcolor="#FFFFFF" style="${TD};text-align:center">${it.qty ?? 1}</td>` +
      `<td width="${COL_W[4]}" valign="middle" align="center" bgcolor="#FFFFFF" style="${TD};text-align:center">${gambarCell}</td>` +
      `</tr>`;
  }).join('');

  const html =
    `<table border="1" cellspacing="0" cellpadding="0" width="${TABLE_W}" style="border-collapse:collapse;table-layout:fixed;width:${TABLE_W}px">` +
    `<colgroup>${COL_W.map(w => `<col width="${w}" style="width:${w}px">`).join('')}</colgroup>` +
    `<thead><tr>` +
    ['NO', 'KODE', 'DESKRIPSI BARANG', 'QTY', 'GAMBAR']
      .map((h, c) => `<th width="${COL_W[c]}" bgcolor="${theme.hex}" style="${TH}">${h}</th>`).join('') +
    `</tr></thead><tbody>${rowsHtml}</tbody></table>`;

  const plain = items.map((it) => {
    const url = urlMap.get(thumbKeyForItem(it)) || '';
    return [
      clean(it.kode_produk),
      clean(it.nama_produk),
      it.qty ?? 1,
      url ? `=IMAGE("${url}")` : ''
    ].join('\t');
  }).join('\n');

  const ok = await writeRichClipboard(html, plain);
  if (!ok) {
    S.showToast('Gagal copy ke clipboard — coba tombol .xlsx aja', 'error');
    return;
  }
  S.showToast(`Tersalin ${items.length} baris + gambar`, 'success', { detail: 'Excel: tempel biasa. Google Sheets: Ctrl+Shift+V.' });
  if (btnEl) {
    const original = btnEl.innerHTML;
    btnEl.innerHTML = '<i class="ti ti-check"></i><span>Tersalin!</span>';
    setTimeout(() => { btnEl.innerHTML = original; }, 1800);
  }
}

// Download PDF "Lampiran Set" dari rincian set yang lagi dibuka. Layout dibangun oleh
// buildLampiranPdf() milik Document Maker (spek-maker/lampiran-pdf.js) lewat
// lampiran-pdf-download.js -- JANGAN bikin layout PDF baru di sini.
async function downloadSetRincianPdf(kodeSet, items, imgs, btnEl) {
  const originalHtml = btnEl ? btnEl.innerHTML : null;
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<i class="ti ti-loader-2"></i><span>Menyiapkan…</span>'; }
  try {
    const { buatLampiranPdfRincian } = await import('./lampiran-pdf-download.js');
    const { blob, filename, tanpaGambar } = await buatLampiranPdfRincian({
      kodeSet,
      judul: lampiranTitle.textContent,
      brand: lampiranBrandOf(kodeSet) || lampiranBrandOf((items[0] || {}).kode_produk) || 'robust',
      items,
      imgs,
      loadJsPdf: () => loadScript(
        'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
        'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk'
      ),
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    if (tanpaGambar) S.showToast(`PDF terunduh, tapi ${tanpaGambar} gambar belum ada`, 'warning');
    else S.showToast('PDF terunduh');
  } catch (e) {
    console.error(e);
    S.showToast('Gagal membuat PDF: ' + (e && e.message ? e.message : e), 'error');
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = originalHtml; }
  }
}

// JALUR PALING PASTI: bikin file .xlsx kecil isi rincian set ini doang, dengan
// gambar BENERAN ke-embed di dalam file (bukan link, bukan rumus) — persis
// mekanisme yang dipakai sheet per-set di Export Excel (wb.addImage + ws.addImage).
// Dipakai kalau Excel-nya rewel sama paste HTML, atau kalau butuh gambar yang
// udah ke-removeBackground (base64 `imgs` di sini hasil proses itu, beda sama
// jalur copy di atas yang cuma bisa nunjuk URL mentah).
// Layout & border sengaja disamain sama sheet per-set biar user tinggal blok
// range-nya dan copy ke file konversian mereka tanpa ngerapiin ulang.
async function downloadSetRincianXlsx(kodeSet, items, imgs, btnEl) {
  const originalHtml = btnEl ? btnEl.innerHTML : null;
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = '<i class="ti ti-loader-2"></i><span>Menyiapkan…</span>'; }
  try {
    // lazy: ExcelJS baru didownload di sini, pas tombol export ini beneran
    // dipencet -- dulu ada guard "kalau belum ke-load, suruh user refresh
    // halaman", padahal ExcelJS dulu emang udah pasti keload duluan pas
    // mount() (makanya lemot). Sekarang tinggal await di sini.
    await ensureExceljs();
    const GRID_BORDER = {
      top: { style: 'thin', color: { argb: 'FF000000' } },
      left: { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF000000' } }
    };
    const theme = await S.setBrandTheme(kodeSet, items); // ROBUST biru / ADLER merah
    const wb = new ExcelJS.Workbook();
    wb.creator = 'PT Pionir Nusantara Manufacturing';
    wb.created = new Date();
    const ws = wb.addWorksheet(String(kodeSet).replace(/[\\/?*[\]:]/g, '').substring(0, 31) || 'RINCIAN SET');

    ws.getRow(1).getCell(1).value = `RINCIAN SET — ${kodeSet}`;
    ws.getRow(1).getCell(1).font = { bold: true, size: 13, color: { argb: theme.argb } };
    ws.getRow(1).getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.lightArgb } };
    ws.mergeCells('A1:E1');
    ws.getRow(1).height = 30;

    const hdrRow = ws.getRow(2);
    ['NO', 'KODE', 'DESKRIPSI BARANG', 'QTY', 'GAMBAR'].forEach((h, i) => {
      const cell = hdrRow.getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.argb } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = GRID_BORDER;
    });
    hdrRow.height = 22;
    ws.columns = [{ width: 6 }, { width: 24 }, { width: 45 }, { width: 8 }, { width: 18 }];

    items.forEach((it, idx) => {
      const dataRow = 3 + idx;
      const row = ws.getRow(dataRow);
      row.height = 70;
      row.getCell(1).value = it.urutan || idx + 1;
      row.getCell(2).value = it.kode_produk;
      row.getCell(3).value = it.nama_produk;
      row.getCell(4).value = it.qty ?? 1;
      [1, 2, 3, 4, 5].forEach(c => {
        row.getCell(c).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        row.getCell(c).border = GRID_BORDER;
        if (idx % 2 === 0) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F6F8' } };
      });
      if (imgs[idx]) {
        try {
          const imgId = wb.addImage({ base64: imgs[idx], extension: 'png' });
          S.placeImageFit(wb, ws, imgId, imgs[idx], dataRow, 5, 80, 65);
        } catch (e) { /* satu gambar gagal jangan bikin seluruh file batal */ }
      }
    });

    const totalRow = ws.getRow(3 + items.length);
    totalRow.getCell(3).value = 'TOTAL';
    totalRow.getCell(3).font = { bold: true };
    totalRow.getCell(4).value = items.reduce((s, i) => s + (i.qty || 0), 0);
    totalRow.getCell(4).font = { bold: true };

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RINCIAN-SET-${String(kodeSet).replace(/[^a-zA-Z0-9-]/g, '')}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    S.showToast('File rincian set siap — gambar sudah nempel di dalamnya ✓');
  } catch (e) {
    S.showToast('Gagal bikin file: ' + (e.message || e), 'error');
    console.error(e);
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = originalHtml; }
  }
}

async function copySetRincianToClipboard(items, btnEl) {
  const clean = (s) => String(s ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ').trim();
  const tsv = items.map((it) => [clean(it.kode_produk), clean(it.nama_produk), it.qty ?? 1].join('\t')).join('\n');

  try {
    await navigator.clipboard.writeText(tsv);
  } catch (e) {
    // Fallback buat browser/context yang gak dukung Clipboard API (misal non-HTTPS)
    const ta = document.createElement('textarea');
    ta.value = tsv;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e2) {
      S.showToast('Gagal copy ke clipboard: ' + (e2.message || e2), 'error');
      document.body.removeChild(ta);
      return;
    }
    document.body.removeChild(ta);
  }

  S.showToast(`Tersalin ${items.length} baris (kode, deskripsi, qty)`, 'success', { detail: 'Siap ditempel ke Google Sheets.' });
  if (btnEl) {
    const original = btnEl.innerHTML;
    btnEl.innerHTML = '<i class="ti ti-check"></i><span>Tersalin!</span>';
    setTimeout(() => { btnEl.innerHTML = original; }, 1500);
  }
}

// Flow cari/render/upload PDF — sama persis kayak isi openLampiranModal yang
// lama, cuma dipisah jadi fungsi sendiri biar bisa dipanggil ULANG lewat
// toggle-btn dari mode Rincian Set (item SET) tanpa perlu buka ulang modal
// dari awal / fetch produk_id lagi.
async function runPdfLookupFlow(kode_produk) {
  lampiranPages.innerHTML = '';
  lampiranSetRincian.style.display = 'none';
  lampiranPicker.style.display = 'none';
  lampiranSuggestList.style.display = 'none';
  lampiranSaveRow.style.display = 'none';
  lampiranGantiBtn.style.display = 'none';
  lampiranStatus.style.display = 'block';
  lampiranStatus.textContent = 'Memuat lampiran…';

  if (lampiranCurrentIsSet) {
    lampiranToggleBtn.textContent = 'Lihat Rincian Set';
    lampiranToggleBtn.style.display = 'inline-block';
    lampiranToggleBtn.onclick = () => renderSetRincianInLampiranModalAndResetToggle(kode_produk);
  }

  // 1. Cek apakah sudah ada link tersimpan manual di produk_media
  if (lampiranCurrentProdukId) {
    const savedUrl = await getSavedBrosurUrl(lampiranCurrentProdukId);
    if (savedUrl) {
      try {
        await renderPdfFromUrl(await lampiranSignedUrl(savedUrl));
        lampiranGantiBtn.style.display = 'inline-block';
        return;
      }
      catch (e) { /* lanjut coba cara lain */ }
    }
  }

  // 2. Coba auto-match kode_produk.pdf
  try {
    await renderPdfFromUrl(await lampiranSignedUrl(kode_produk + '.pdf'));
    lampiranGantiBtn.style.display = 'inline-block';
    return;
  } catch (e) {
    // 3. Gagal — tampilkan picker dengan daftar suggestion
    await showLampiranPicker();
  }
}

// Dipanggil dari toggle-btn pas lagi di mode PDF (item SET) buat balik ke
// tabel rincian — sekalian nyiapin toggle-btn lagi ke arah sebaliknya.
async function renderSetRincianInLampiranModalAndResetToggle(kode_produk) {
  await renderSetRincianInLampiranModal(kode_produk);
  lampiranToggleBtn.textContent = 'Upload Lampiran PDF';
  lampiranToggleBtn.style.display = 'inline-block';
  lampiranToggleBtn.onclick = () => runPdfLookupFlow(kode_produk);
}

async function showLampiranPicker() {
  lampiranPages.innerHTML = '';
  lampiranGantiBtn.style.display = 'none';
  lampiranUploadStatus.style.display = 'none';
  lampiranStatus.style.display = 'block';
  lampiranStatus.textContent = 'Pilih file lampiran PDF:';
  lampiranPicker.style.display = 'block';
  lampiranSearchInput.value = '';
  try {
    lampiranBucketFiles = await listLampiranBucket();
    renderSuggestList('');
  } catch (e2) {
    lampiranStatus.textContent = 'Gagal mengambil daftar file dari bucket: ' + (e2.message||e2);
  }
}

lampiranGantiBtn.addEventListener('click', () => { showLampiranPicker(); });

setupDropzone(lampiranDropzone, lampiranFileInput, handleLampiranFileDropped);

// upload brosur baru (dari WA/HP/dll, belum ada di bucket) lalu langsung dipakai sbg lampiran
async function handleLampiranFileDropped(file) {
  // SECURITY FIX: dulu cuma cek file.type/nama ekstensi — nilai itu ditentukan
  // browser dari EKSTENSI NAMA FILE, bukan isi asli, jadi gampang dilewati (rename
  // file apapun jadi ".pdf"). Sekarang dicek juga magic bytes (%PDF di awal file)
  // sebelum diupload ke bucket lampiran dengan Content-Type dipaksa application/pdf.
  const extLooksLikePdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!extLooksLikePdf) {
    S.showToast('File harus berupa PDF.', 'error');
    return;
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    S.showToast(`File terlalu besar (${formatFileSizeMb(file.size)}). Maksimal ${formatFileSizeMb(MAX_UPLOAD_SIZE_BYTES)}.`, 'error');
    return;
  }
  if (!(await looksLikePdf(file))) {
    S.showToast('File ini bukan PDF asli (isi file tidak cocok) — cek lagi atau ganti nama file yang benar.', 'error');
    return;
  }
  lampiranSuggestList.style.display = 'none';
  lampiranUploadStatus.style.display = 'block';
  lampiranUploadStatus.textContent = `Mengunggah "${file.name}"…`;

  // Nama asli dari WA/HP bisa ngandung karakter unicode "siluman" (nbsp, smart
  // quote, dash khusus, dll) yang bikin Supabase Storage nolak dgn "InvalidKey".
  // Jadi key yg dikirim ke Storage WAJIB versi yang sudah disanitasi;
  // nama asli (file.name) cuma dipakai buat teks status yg dilihat user.
  const safeName = sanitizeStorageFileName(file.name);

  try {
    await uploadToSupabaseStorage('lampiran-unit', safeName, file, 'application/pdf');
    lampiranBucketFiles = null; // reset cache biar file baru ikut muncul di daftar lain kali
    lampiranUploadStatus.textContent = safeName === file.name
      ? `Berhasil diunggah: ${file.name}`
      : `Berhasil diunggah sbg "${safeName}" (nama asli: ${file.name})`;
    await selectLampiranFile(safeName); // pakai safeName krn itu key sebenarnya di bucket
  } catch (e) {
    lampiranUploadStatus.textContent = 'Gagal mengunggah: ' + (e.message || e);
  }
}

// Simpan file lampiran terpilih sebagai brosur produk ini (produk_media, jenis 'brosur').
// Kalau produk sudah punya baris brosur -> GANTI isinya (PATCH baris terbaru, yang juga dibaca getBrosurRows); kalau belum / tidak
// bisa diganti -> tambah baris baru (id lebih besar = menang). Jadi hasil pilihan terakhir selalu yang dipakai Export / SPH.
let simpanBrosurJalan = null;
async function simpanBrosurTerpilih({ otomatis = false } = {}) {
  if (simpanBrosurJalan) return simpanBrosurJalan;
  const kode = lampiranCurrentKode;
  const filename = lampiranCurrentFilename;
  if (!filename) return false;
  simpanBrosurJalan = (async () => {
    lampiranSaveBtn.disabled = true;
    lampiranSaveBtn.textContent = 'Menyimpan…';
    try {
      // id produk bisa belum terisi (lookup masih jalan / gagal sebelumnya): coba ambil lagi, jangan diam-diam batal.
      if (!lampiranCurrentProdukId && kode) lampiranCurrentProdukId = await getProdukId(kode);
      const produkId = lampiranCurrentProdukId;
      if (!produkId) throw new Error('ID produk belum terbaca. Tutup modal lalu buka lagi.');
      // SECURITY FIX: dulu pakai ANON_KEY (public, ada di bundle JS) buat Authorization
      // di POST ini — artinya SIAPAPUN tanpa login bisa nembak endpoint ini langsung
      // (bypass auth-gate total) dan set produk_media.url bebas ke domain manapun kalau
      // RLS tabel ini kebetulan mengizinkan role anon nulis. Sekarang wajib pakai token
      // sesi user yang beneran login, sejalan sama uploadToSupabaseStorage() di atas.
      const writeToken = await getFreshToken();
      if (!writeToken || writeToken === ANON_KEY) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
      // Format URL lama dipertahankan (lihat komentar LAMPIRAN_BASE) -- dibaca balik
      // lewat lampiranPath(), BUKAN dibuka langsung.
      const url = LAMPIRAN_BASE + encodeURIComponent(filename);
      const headers = {'apikey':ANON_KEY,'Authorization':'Bearer '+writeToken,'Content-Type':'application/json'};
      let tersimpan = false;
      const ada = await getBrosurRows(produkId, writeToken);
      // Hanya baris yang sudah menunjuk file bucket yang DIGANTI. Link eksternal (Drive) yang diisi manual tidak ditimpa: baris baru
      // ditambahkan, dan getBrosurRows mendahulukan baris bucket.
      if (ada.length && lampiranPath(ada[0].url) !== null) {
        // return=representation: PATCH yang ditolak RLS membalas 200 + [] (bukan error), jadi harus dicek isinya.
        const r = await fetch(`${SUPABASE_URL}/rest/v1/produk_media?id=eq.${ada[0].id}`, {
          method: 'PATCH', headers: { ...headers, 'Prefer': 'return=representation' },
          body: JSON.stringify({ url, judul: filename, is_primary: true, urutan: 1 })
        });
        if (r.ok) { const d = await r.json().catch(() => []); tersimpan = Array.isArray(d) && d.length > 0; }
      }
      if (!tersimpan) {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/produk_media`, {
          method: 'POST', headers: { ...headers, 'Prefer': 'return=minimal' },
          body: JSON.stringify({ produk_id: produkId, jenis: 'brosur', judul: filename, url, is_primary: true, urutan: 1 })
        });
        if (!r.ok) throw new Error(await r.text());
      }
      // Pastikan yang TERBACA sekarang memang file ini (bukan baris lain yang menutupinya).
      const cek = await getBrosurRows(produkId, writeToken);
      if (!cek.length || lampiranPath(cek[0].url) !== filename) throw new Error('Tersimpan, tapi baris brosur lain masih terbaca lebih dulu. Hapus brosur lama produk ini di Product Manager.');
      lampiranSaveBtn.textContent = 'Tersimpan ✓';
      if (otomatis) S.showToast('Lampiran tersimpan untuk ' + (kode || 'produk ini'), 'success', { detail: filename });
      return true;
    } catch (e) {
      lampiranSaveBtn.disabled = false;
      lampiranSaveBtn.textContent = 'Simpan';
      S.showToast('Gagal simpan lampiran: ' + (e.message||e), 'error', { detail: 'Lampiran ini BELUM terpasang ke produk, jadi Export belum membacanya. Klik Simpan untuk mencoba lagi.' });
      return false;
    } finally { simpanBrosurJalan = null; }
  })();
  return simpanBrosurJalan;
}
lampiranSaveBtn.addEventListener('click', () => { simpanBrosurTerpilih({ otomatis: false }); });

// STATE
S.clipboard = [];
S.acItems = [], S.acIndex = -1, S.onlyAkd = false, S.selectedTipe = null, S.acTimer = null;
S.lastResults = [];
// Cache produk untuk jalur NON-pencarian (auto-pasang Auto-Match, Cari SET, "Pakai" saran Dictionary): Clipboard butuh baris
// produk lengkap, tapi baris itu BUKAN hasil pencarian staff. JANGAN diakses langsung — baca lewat S.getProduk(), tulis lewat
// S.simpanProduk(), muat+pasang lewat S.pasangKeClipboard() (produk-katalog.js). Dulu jalur ini menyelipkannya ke S.lastResults, sehingga produk
// yang dipasang otomatis ikut tampil sebagai kartu di panel Cari Produk (bahkan saat kolom cari kosong, dan tetap ada setelah
// sesi dihapus). lastResults = HANYA apa yang ditampilkan panel pencarian; produkLookup = tempat cari data, tidak pernah dirender.
S.produkLookup = new Map();
S.modeSwasta = false; // toggle "Harga Swasta" di panel PENCARIAN — cuma preferensi quick lookup (harga & link_v6 yang ditampilin pas browsing hasil cari). JANGAN dipakai buat nentuin harga output (clipboard/record/export/SPH) — lihat modeSwastaOutput.
S.modeSwastaOutput = false; // mode harga yang BENERAN dipakai buat Clipboard total & Pagu, Record Konversi, Export ke Excel, dan Generate SPH. Sengaja dipisah dari modeSwasta di atas biar user gak kepaksa ngubah tampilan pencarian cuma buat ganti mode output — lihat toggle #com-ekat/#com-swasta di clip-output-mode-row.
S.sortMode = 'relevance';
let prioritizeLink = true; // produk yang ada link_v6 diprioritaskan (hanya berlaku saat mode e-katalog)
S.prioritizeLink = prioritizeLink;
const RESULTS_PER_PAGE = 20;
S.RESULTS_PER_PAGE = RESULTS_PER_PAGE;
S.currentPage = 1;

// ELEMENTS
const searchInput = document.getElementById('search-input');
S.searchInput = searchInput;
const clearBtn = document.getElementById('clear-btn');
S.clearBtn = clearBtn;
const acBox = document.getElementById('autocomplete');
S.acBox = acBox;
const resultsEl = document.getElementById('results');
S.resultsEl = resultsEl;
const paginationEl = document.getElementById('pagination');
S.paginationEl = paginationEl;
const metaEl = document.getElementById('meta');
S.metaEl = metaEl;
const loadingEl = document.getElementById('loading');
S.loadingEl = loadingEl;
const emptyEl = document.getElementById('empty');
S.emptyEl = emptyEl;
const hintEl = document.getElementById('hint');
S.hintEl = hintEl;
const errEl = document.getElementById('err');
S.errEl = errEl;
const tipeBtns = document.querySelectorAll('.tipe-btn');
S.tipeBtns = tipeBtns;
const takd = document.getElementById('takd');
S.takd = takd;
S.tverif = document.getElementById('tverif');
const tswasta = document.getElementById('tswasta');
S.tswasta = tswasta;
const comEkatBtn = document.getElementById('com-ekat');
S.comEkatBtn = comEkatBtn;
const comSwastaBtn = document.getElementById('com-swasta');
S.comSwastaBtn = comSwastaBtn;
const sortSelect = document.getElementById('sort-select');
S.sortSelect = sortSelect;
const clipList = document.getElementById('clip-list');
S.clipList = clipList;
const clipEmpty = document.getElementById('clip-empty');
S.clipEmpty = clipEmpty;
const clipTotal = document.getElementById('clip-total');
S.clipTotal = clipTotal;
const hdrCount = document.getElementById('hdr-count');
S.hdrCount = hdrCount;
const btnExport = document.getElementById('btn-export');
S.btnExport = btnExport;
const btnClearAll = document.getElementById('btn-clear-all');
S.btnClearAll = btnClearAll;
const inpRs = document.getElementById('inp-rs');
S.inpRs = inpRs;
const inpLabel = document.getElementById('inp-label');
S.inpLabel = inpLabel;
const inpSales = document.getElementById('inp-sales');
S.inpSales = inpSales;
const inpMarsup = document.getElementById('inp-marsup');
S.inpMarsup = inpMarsup;
const btnRecord = document.getElementById('btn-record');
S.btnRecord = btnRecord;
const clipHeader = document.getElementById('clip-header');
S.clipHeader = clipHeader;
const clipHeaderToggle = document.getElementById('clip-header-toggle');
S.clipHeaderToggle = clipHeaderToggle;
const clipHeaderCompact = document.getElementById('clip-header-compact');
S.clipHeaderCompact = clipHeaderCompact;
const clipTotalHarga = document.getElementById('clip-total-harga');
S.clipTotalHarga = clipTotalHarga;
const clipBudget = document.getElementById('clip-budget');
S.clipBudget = clipBudget;

// ══════════════════════════════════════════
// RESIZE PANEL CLIPBOARD — responsif terhadap layar, bukan angka tetap.
//
// Prinsip:
//  1. "Lebar yang DIMAU user" (clipPreferred, disimpan) dipisah dari "lebar yang
//     DIPAKAI sekarang" (hasil clamp ke ruang yang ada). Jendela dikecilin lalu
//     dibesarin lagi → preferensi user balik sendiri, gak ke-overwrite clamp.
//  2. Panel pencarian dijaga minimal CLIP_SEARCH_MIN px — clipboard gak boleh
//     melebar sampai area cari (alur utama) kepepet. Laptop 1366px ngerasain ini.
//  3. Default mengikuti viewport (28%, 360–460px), bukan 340px fixed.
//  4. Tiap perubahan lebar menulis data-clip-size (sm/md/lg) di #app-root, supaya
//     CSS bisa ngatur isi panel berdasarkan LEBAR PANEL, bukan lebar layar
//     (media query layar gak tau panelnya lagi diseret kecil/besar).
//  5. Selama drag: transisi width dimatiin (kalau nggak, panel "ngejar" kursor
//     250ms) + kelas clip-resizing buat cursor/user-select.
//  6. Keyboard: handle bisa difokus, ←/→ geser 16px, Home = reset (a11y + WCAG 2.1.1).
//  Dobel klik handle = reset ke default responsif (hapus preferensi tersimpan).
// ══════════════════════════════════════════
const CLIP_WIDTH_KEY = 'pnm_clip_width';
const CLIP_WIDTH_MIN = 320;
const CLIP_WIDTH_HARD_MAX = 720;
const CLIP_SEARCH_MIN = 520;
const CLIP_KEY_STEP = 16;
const CLIP_LIST_MIN = 360;    // lebar minimum daftar sesi (tab Konversi Berjalan)
const CLIP_OVERLAY_BELOW = 680; // workspace lebih sempit: clipboard menimpa daftar, bukan berdampingan
const clipResizeHandle = document.getElementById('clip-resize-handle');
const clipWorkspaceEl = document.getElementById('workspace');
const clipRootEl = document.getElementById('app-root');

let clipPreferred = (() => {
  const v = parseInt(localStorage.getItem(CLIP_WIDTH_KEY), 10);
  return Number.isFinite(v) ? v : null;
})();

// Default = 36% dari lebar WORKSPACE (bukan layar): split-screen (±720–1000px) dapet panel kecil
// (>=320), monitor penuh dapet panel lega (maks 460). Sebelumnya 28% layar → di split-screen
// clipboard 360px+ menelan hampir separuh area kerja.
function clipDefaultWidth() {
  return Math.round(Math.min(460, Math.max(CLIP_WIDTH_MIN, clipWorkspaceWidth() * 0.36)));
}
// Ruang minimum panel cari: 520px di layar lega, tapi maksimal separuh workspace di layar sempit
// (kalau tidak, di split-screen batas ini lebih besar dari ruang yang ada).
function clipSearchMin() {
  const min = Math.min(CLIP_SEARCH_MIN, Math.round(clipWorkspaceWidth() * 0.5));
  if (clipRootEl?.dataset.subtab !== 'sesi') return min;
  return Math.max(min, CLIP_LIST_MIN + (clipResizeHandle?.offsetWidth || 0));
}
function clipWorkspaceWidth() {
  const w = clipWorkspaceEl ? clipWorkspaceEl.getBoundingClientRect().width : 0;
  return w || window.innerWidth;
}
function clipMaxWidth() {
  return Math.max(CLIP_WIDTH_MIN, Math.min(CLIP_WIDTH_HARD_MAX, clipWorkspaceWidth() - clipSearchMin()));
}
function clampClipWidth(px) {
  return Math.min(clipMaxWidth(), Math.max(CLIP_WIDTH_MIN, Math.round(px)));
}
function clipSizeBucket(w) { return w < 380 ? 'sm' : w < 480 ? 'md' : 'lg'; }

// Tulis lebar ke CSS var + atribut turunan. TIDAK menyentuh preferensi tersimpan.
function paintClipWidth(px) {
  const w = clampClipWidth(px);
  document.documentElement.style.setProperty('--clip-width', w + 'px');
  if (clipRootEl) {
    clipRootEl.dataset.clipSize = clipSizeBucket(w);
    clipRootEl.toggleAttribute('data-clip-overlay', clipRootEl.dataset.subtab === 'sesi' && clipWorkspaceWidth() < CLIP_OVERLAY_BELOW);
  }
  if (clipResizeHandle) {
    clipResizeHandle.setAttribute('aria-valuenow', String(w));
    clipResizeHandle.setAttribute('aria-valuemin', String(CLIP_WIDTH_MIN));
    clipResizeHandle.setAttribute('aria-valuemax', String(clipMaxWidth()));
  }
  return w;
}
// Terapkan preferensi user (atau default responsif) ke ruang yang ada sekarang.
function applyClipLayout() { return paintClipWidth(clipPreferred ?? clipDefaultWidth()); }
// Dipakai drag/keyboard: ini yang MENGUBAH preferensi (persist=true di akhir gesture).
function setClipWidth(px, persist = true) {
  const w = paintClipWidth(px);
  if (persist) { clipPreferred = w; localStorage.setItem(CLIP_WIDTH_KEY, String(w)); }
  return w;
}
function resetClipWidth() {
  clipPreferred = null;
  localStorage.removeItem(CLIP_WIDTH_KEY);
  applyClipLayout();
}

if (clipResizeHandle) {
  clipResizeHandle.setAttribute('role', 'separator');
  clipResizeHandle.setAttribute('aria-orientation', 'vertical');
  clipResizeHandle.setAttribute('aria-label', 'Ubah lebar clipboard');
  clipResizeHandle.setAttribute('tabindex', '0');
}
applyClipLayout();

// Mode ringkas (split-screen, <=1100px): tab Cari/Berjalan/Riwayat/… tampil sebagai strip ikon di header
// panel (sidebar jadi rail). Ikon butuh tooltip — ambil dari teks tombolnya.
document.querySelectorAll('#app-root .subtab-btn').forEach(b => {
  if (!b.title) b.title = (b.textContent || '').replace(/\s+\d+\s*$/, '').replace(/\s+/g, ' ').trim();
});

let clipDragPointerId = null; // dideklarasi sebelum dipakai scheduleClipLayout (hindari TDZ)
// Re-clamp tiap ruang berubah: resize jendela DAN sidebar ciut/buka (yang gak
// memicu window resize). rAF-throttled; dilepas di unmount() lewat _globalOffs.
let clipLayoutRaf = 0;
const scheduleClipLayout = () => {
  if (clipLayoutRaf) return;
  clipLayoutRaf = requestAnimationFrame(() => { clipLayoutRaf = 0; if (clipDragPointerId === null) applyClipLayout(); });
};
S.onGlobal(window, 'resize', scheduleClipLayout);
if (clipWorkspaceEl && typeof ResizeObserver === 'function') {
  const clipRo = new ResizeObserver(scheduleClipLayout);
  clipRo.observe(clipWorkspaceEl);
  _globalOffs.push(() => { try { clipRo.disconnect(); } catch {} if (clipLayoutRaf) cancelAnimationFrame(clipLayoutRaf); });
}

// Drag: panel di sisi kanan → lebar baru = jarak kursor ke tepi kanan WORKSPACE
// (bukan window.innerWidth, supaya akurat walau ada scrollbar/sidebar).
let clipDragRaf = 0;
let clipDragX = 0;
let clipDragMoved = false; // klik tanpa geser tidak boleh menyimpan lebar hasil clamp
function onClipResizeMove(e) {
  if (clipDragPointerId === null || e.pointerId !== clipDragPointerId) return;
  clipDragX = e.clientX;
  clipDragMoved = true;
  if (clipDragRaf) return;
  clipDragRaf = requestAnimationFrame(() => {
    clipDragRaf = 0;
    const right = clipWorkspaceEl ? clipWorkspaceEl.getBoundingClientRect().right : window.innerWidth;
    paintClipWidth(right - clipDragX);
  });
}
function endClipResize(e) {
  if (clipDragPointerId === null) return;
  if (e && e.pointerId !== undefined && e.pointerId !== clipDragPointerId) return;
  const id = clipDragPointerId;
  clipDragPointerId = null;
  if (clipDragRaf) { cancelAnimationFrame(clipDragRaf); clipDragRaf = 0; }
  clipResizeHandle.classList.remove('dragging');
  clipRootEl?.classList.remove('clip-resizing');
  document.body.style.userSelect = '';
  try { clipResizeHandle.releasePointerCapture(id); } catch {}
  document.removeEventListener('pointermove', onClipResizeMove);
  document.removeEventListener('pointerup', endClipResize);
  document.removeEventListener('pointercancel', endClipResize);
  // persist SEKALI di akhir gesture (bukan tiap pixel). Kalau gesture dibatalin
  // (pointercancel), tetap simpan lebar terakhir yang kelihatan — bukan lompat balik.
  const current = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--clip-width'), 10);
  if (clipDragMoved) setClipWidth(Number.isFinite(current) ? current : clipDefaultWidth(), true);
}
// Dipanggil suspend(): gesture drag yang masih berjalan dihentikan (lebar terakhir tetap disimpan), supaya
// listener pointermove/up di document tidak tinggal hidup di modul lain.
S.abortClipResize = () => { if (clipDragPointerId !== null) endClipResize(); };
// unmount() (TTL / LRU / logout / pindah modul tanpa keep-alive) yang kejadian SELAGI drag: tanpa ini listener
// pointermove/up di document tertinggal, dan document.body.style.userSelect tetap 'none' di modul lain
// (teks tidak bisa diseleksi). Jalan lewat _globalOffs, yang dieksekusi unmount() sebelum registry dibuang.
_globalOffs.push(() => { try { S.abortClipResize(); } catch (err) { console.warn('unmount konversian: abort drag gagal', err); } });
if (clipResizeHandle) {
  clipResizeHandle.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return; // klik kanan/tengah bukan resize
    e.preventDefault();
    clipDragPointerId = e.pointerId;
    clipDragMoved = false;
    clipResizeHandle.classList.add('dragging');
    clipRootEl?.classList.add('clip-resizing');
    document.body.style.userSelect = 'none';
    try { clipResizeHandle.setPointerCapture(e.pointerId); } catch {}
    document.addEventListener('pointermove', onClipResizeMove);
    document.addEventListener('pointerup', endClipResize);
    document.addEventListener('pointercancel', endClipResize);
  });
  clipResizeHandle.addEventListener('lostpointercapture', endClipResize);
  clipResizeHandle.addEventListener('dblclick', resetClipWidth);
  clipResizeHandle.addEventListener('keydown', (e) => {
    const cur = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--clip-width'), 10) || clipDefaultWidth();
    // panel di kanan: ← melebarkan, → menyempitkan (arah sama dengan drag)
    if (e.key === 'ArrowLeft') { e.preventDefault(); setClipWidth(cur + CLIP_KEY_STEP * (e.shiftKey ? 4 : 1)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setClipWidth(cur - CLIP_KEY_STEP * (e.shiftKey ? 4 : 1)); }
    else if (e.key === 'Home') { e.preventDefault(); resetClipWidth(); }
  });
}

// ══════════════════════════════════════════
// COLLAPSE PANEL PENCARIAN: kalau lagi fokus nyocokin clipboard, panel kiri
// bisa diciutkan jadi rail tipis biar area clipboard dapat ruang penuh.
// Status ciutan/enggak disimpan per sesi browser (sessionStorage), bukan
// selamanya — biar gak bikin bingung kalau lain kali buka lagi dari awal.
// ══════════════════════════════════════════
const PANEL_SEARCH_COLLAPSE_KEY = 'pnm_panel_search_collapsed';
const panelSearchEl = document.getElementById('panel-search');
S.panelSearchEl = panelSearchEl;
const panelSearchCollapseBtn = document.getElementById('panel-search-collapse-btn');
const panelSearchRail = document.getElementById('panel-search-rail');
function setPanelSearchCollapsed(collapsed, persist = true) {
  panelSearchEl.classList.toggle('collapsed', collapsed);
  panelSearchRail.title = 'Buka panel pencarian';
  if (persist) sessionStorage.setItem(PANEL_SEARCH_COLLAPSE_KEY, collapsed ? '1' : '0');
}
S.setPanelSearchCollapsed = setPanelSearchCollapsed;
if (panelSearchCollapseBtn && panelSearchRail) {
  panelSearchCollapseBtn.addEventListener('click', () => setPanelSearchCollapsed(true));
  panelSearchRail.addEventListener('click', () => setPanelSearchCollapsed(false));
  panelSearchRail.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPanelSearchCollapsed(false); }
  });
  setPanelSearchCollapsed(sessionStorage.getItem(PANEL_SEARCH_COLLAPSE_KEY) === '1', false);
}

// ══════════════════════════════════════════
// PREFERENSI / SETTINGS: dirancang biar gampang nambah setting baru — tinggal
// push satu entry ke SETTINGS_SCHEMA (key, label, deskripsi, default, dan
// callback onChange kalau perlu efek langsung), modal otomatis nge-render
// togglenya. Tema (Light/Dark) tetap pakai sistem localStorage yang sudah
// ada di bawah (biar gak duplikat/nabrak), tapi tetap ditampilkan sebagai
// baris pertama di modal ini biar semua preferensi ada di satu tempat.
// ══════════════════════════════════════════
const PNM_SETTINGS_KEY = 'pnm_settings';
// amYakin / amRagu: lihat "KEBIJAKAN AUTO-MATCH" di permintaan-rs.js. Default = preset Seimbang.
const PNM_SETTINGS_DEFAULT = { autoComplete: false, outputVerified: false, amYakin: 'tombol', amRagu: 'ringkas' };
function loadPnmSettings() {
  try {
    return Object.assign({}, PNM_SETTINGS_DEFAULT, JSON.parse(localStorage.getItem(PNM_SETTINGS_KEY) || '{}'));
  } catch {
    return Object.assign({}, PNM_SETTINGS_DEFAULT);
  }
}
let pnmSettings = loadPnmSettings();
S.pnmSettings = pnmSettings;
function savePnmSettings() {
  localStorage.setItem(PNM_SETTINGS_KEY, JSON.stringify(pnmSettings));
}

// Tambah setting baru di sini nanti — tidak perlu ubah HTML modal.
const SETTINGS_SCHEMA = [
  {
    key: 'autoComplete',
    label: 'Auto Complete',
    desc: 'Tampilkan saran ejaan otomatis di bawah kolom pencarian sambil mengetik.',
    onChange: (val) => { if (!val) { acBox.style.display = 'none'; acBox.innerHTML = ''; } }
  },
  {
    key: 'outputVerified',
    label: 'Tandai Verified di output',
    desc: 'Teks link e-Katalog di Export Excel dan hasil Copy produk ikut ditambah "Verified" untuk produk centang biru INAPROC. Mati = output sama seperti biasa. (SPH tidak terpengaruh.)'
  }
];

const settingsModal = document.getElementById('settings-modal');
const settingsToggleBtn = document.getElementById('settings-toggle');
const settingsModalClose = document.getElementById('settings-modal-close');
const settingsListEl = document.getElementById('settings-list');

function isDarkThemeActive() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

// ── Preferensi Auto-Match: preset + dua sumbu. Nilai disimpan di pnmSettings (amYakin, amRagu); permintaan-rs.js membacanya
// lewat S.pnmSettings setiap render, jadi perubahan langsung berlaku (S.amSettingsChanged). Tanpa <select>/<input>:
// semua kontrol = <button role="radio"> memakai ulang token & pola chip yang sudah ada.
const AM_PREF_UI = {
  presets: [
    { key: 'lengkap',  nama: 'Lengkap',  desc: 'Semua usulan tampil. Kamu yang memasang satu per satu.' },
    { key: 'seimbang', nama: 'Seimbang', desc: 'Produk belum siap jual dilipat. Yang cocok dipasang dengan satu klik.' },
    { key: 'agresif',  nama: 'Agresif',  desc: 'Yang yakin langsung dipasang. Sisanya tidak ditampilkan.' }
  ],
  yakin: {
    judul: 'Kalau sistem yakin',
    opsi: [
      { v: 'tombol', t: 'Lewat tombol', d: 'Item “Cocok” dipasang saat kamu klik “Pakai N yang cocok”.' },
      { v: 'pasang', t: 'Otomatis', d: 'Item “Cocok” langsung dipasang begitu pencocokan selesai. Tiap item bisa dibatalkan dari barisnya.' }
    ]
  },
  ragu: {
    judul: 'Kalau kurang yakin',
    opsi: [
      { v: 'semua', t: 'Tampilkan semua', d: 'Cek dulu dan Tidak ketemu tampil lengkap, termasuk produk yang belum siap dijual.' },
      { v: 'ringkas', t: 'Ringkas', d: 'Produk belum siap dijual (AKD, link V6, belum firm) dilipat jadi satu baris dan tidak dianggap usulan.' },
      { v: 'sembunyi', t: 'Sembunyikan', d: 'Item yang tidak yakin tampil tanpa usulan. Bisa diintip dari bar kalau perlu.' }
    ]
  }
};

function amPrefHtml() {
  const preset = S.AM_PRESET || {};
  const yakin = pnmSettings.amYakin === 'pasang' ? 'pasang' : 'tombol';
  const ragu = ['semua', 'ringkas', 'sembunyi'].includes(pnmSettings.amRagu) ? pnmSettings.amRagu : 'ringkas';
  const aktif = Object.keys(preset).find(k => preset[k].amYakin === yakin && preset[k].amRagu === ragu) || null;
  const presetBtns = AM_PREF_UI.presets.map(p => `
    <button type="button" role="radio" aria-checked="${aktif === p.key}" tabindex="${aktif === p.key || (!aktif && p.key === 'seimbang') ? 0 : -1}" class="pref-am-preset${aktif === p.key ? ' on' : ''}" data-am-preset="${p.key}">
      <span class="pref-am-preset-name">${p.nama}</span><span class="pref-am-preset-desc">${p.desc}</span>
    </button>`).join('');
  const axis = (id, def, cur) => `
    <div class="pref-am-axis">
      <div class="pref-am-axis-label" id="pref-am-${id}">${def.judul}</div>
      <div class="pref-seg" role="radiogroup" aria-labelledby="pref-am-${id}">${def.opsi.map(o => `
        <button type="button" role="radio" aria-checked="${cur === o.v}" tabindex="${cur === o.v ? 0 : -1}" class="pref-seg-opt${cur === o.v ? ' on' : ''}" data-am-key="${id === 'yakin' ? 'amYakin' : 'amRagu'}" data-am-val="${o.v}">${o.t}</button>`).join('')}
      </div>
      <p class="pref-am-axis-desc" aria-live="polite">${def.opsi.find(o => o.v === cur).d}</p>
    </div>`;
  return `
    <section class="pref-am" aria-labelledby="pref-am-h">
      <div class="pref-row-label" id="pref-am-h">Auto-Match</div>
      <div class="pref-row-desc">Seberapa jauh sistem boleh memutuskan sendiri, dan seberapa banyak usulan yang kamu lihat. Berlaku langsung tanpa mencocokkan ulang.</div>
      <div class="pref-am-presets" role="radiogroup" aria-label="Preset Auto-Match">${presetBtns}</div>
      ${axis('yakin', AM_PREF_UI.yakin, yakin)}
      ${axis('ragu', AM_PREF_UI.ragu, ragu)}
      ${aktif ? '' : '<div class="pref-am-note">Kombinasi kustom — bukan salah satu preset di atas.</div>'}
    </section>`;
}

function amPrefSet(patch) {
  Object.assign(pnmSettings, patch);
  savePnmSettings();
  const keepFocus = document.activeElement && document.activeElement.closest && document.activeElement.closest('#settings-list') ? document.activeElement : null;
  const sel = keepFocus && (keepFocus.dataset.amPreset ? `[data-am-preset="${keepFocus.dataset.amPreset}"]` : (keepFocus.dataset.amKey ? `[data-am-key="${keepFocus.dataset.amKey}"][data-am-val="${keepFocus.dataset.amVal}"]` : null));
  renderSettingsList();
  if (sel) { const el = settingsListEl.querySelector(sel); if (el) el.focus(); }
  if (typeof S.amSettingsChanged === 'function') S.amSettingsChanged();
}

function renderSettingsList() {
  const dark = isDarkThemeActive();
  let html = `
    <div class="pref-row">
      <div>
        <div class="pref-row-label">Tema</div>
        <div class="pref-row-desc">Pilih tampilan terang atau gelap untuk seluruh workspace.</div>
      </div>
      <div class="pref-switch ${dark ? 'on' : ''}" id="pref-theme-switch" role="switch" aria-checked="${dark}" tabindex="0">
        <div class="knob"><i class="ti ${dark ? 'ti-moon' : 'ti-sun'}"></i></div>
      </div>
    </div>
  `;
  html += SETTINGS_SCHEMA.map(s => `
    <div class="pref-row">
      <div>
        <div class="pref-row-label">${s.label}</div>
        <div class="pref-row-desc">${s.desc}</div>
      </div>
      <div class="pref-switch ${pnmSettings[s.key] ? 'on' : ''}" data-pref-key="${s.key}" role="switch" aria-checked="${!!pnmSettings[s.key]}" tabindex="0"><div class="knob"></div></div>
    </div>
  `).join('');
  html += amPrefHtml();
  settingsListEl.innerHTML = html;

  const themeSwitch = document.getElementById('pref-theme-switch');
  themeSwitch.addEventListener('click', () => {
    // Reuse tombol theme-toggle yang sudah ada di header, biar logika
    // penyimpanan tema (localStorage 'theme'/'pnum-theme' + ikon) gak dobel.
    document.getElementById('theme-toggle').click();
    renderSettingsList();
  });

  settingsListEl.querySelectorAll('.pref-switch[data-pref-key]').forEach(el => {
    const toggle = () => {
      const key = el.dataset.prefKey;
      pnmSettings[key] = !pnmSettings[key];
      savePnmSettings();
      el.classList.toggle('on', pnmSettings[key]);
      el.setAttribute('aria-checked', String(pnmSettings[key]));
      const schema = SETTINGS_SCHEMA.find(s => s.key === key);
      if (schema && typeof schema.onChange === 'function') schema.onChange(pnmSettings[key]);
    };
    el.addEventListener('click', toggle);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
}

// Satu listener (delegasi) untuk kontrol Auto-Match; innerHTML dirender ulang tiap perubahan, jadi tidak bisa menempel per elemen.
settingsListEl.addEventListener('click', (e) => {
  const pr = e.target.closest('[data-am-preset]');
  if (pr) { const v = (S.AM_PRESET || {})[pr.dataset.amPreset]; if (v) amPrefSet({ amYakin: v.amYakin, amRagu: v.amRagu }); return; }
  const op = e.target.closest('[data-am-key]');
  if (op) amPrefSet({ [op.dataset.amKey]: op.dataset.amVal });
});
// Panah kiri/kanan memindahkan pilihan di dalam satu radiogroup (pola WAI-ARIA).
settingsListEl.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const cur = e.target.closest('[role="radio"]');
  const grp = cur && cur.closest('[role="radiogroup"]');
  if (!grp) return;
  e.preventDefault();
  const all = [...grp.querySelectorAll('[role="radio"]')];
  const next = all[(all.indexOf(cur) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
  next.focus();
  next.click();
});

function openSettingsModal() { renderSettingsList(); settingsModal.classList.add('show'); }
S.openSettingsModal = openSettingsModal;
function closeSettingsModal() { settingsModal.classList.remove('show'); }
if (settingsToggleBtn) settingsToggleBtn.addEventListener('click', openSettingsModal);
if (settingsModalClose) settingsModalClose.addEventListener('click', closeSettingsModal);
if (settingsModal) settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettingsModal(); });

// ══════════════════════════════════════════
// STATUS KONEKSI: banner + toast saat internet putus/nyambung lagi. Aksi yang
// gagal karena offline (search, simpan sesi, dll) tetap dikasih tau lewat toast
// error masing-masing seperti biasa — banner ini cuma indikator ambient.
// ══════════════════════════════════════════
const offlineBanner = document.getElementById('offline-banner');
function updateOnlineStatus() {
  const isOnline = navigator.onLine;
  offlineBanner.classList.toggle('show', !isOnline);
  if (isOnline && offlineBanner.dataset.wasOffline === '1') {
    S.showToast('Koneksi kembali normal ✓');
  }
  offlineBanner.dataset.wasOffline = isOnline ? '0' : '1';
}
S.updateOnlineStatus = updateOnlineStatus;
S.onGlobal(window, 'online', updateOnlineStatus);
S.onGlobal(window, 'offline', updateOnlineStatus);
updateOnlineStatus();

// BUGFIX 2026-09-15: blok elemen Converter (convInput..btnConvAddAll) di bawah
// ini tadinya ke-taruh jauh di bawah (dekat komentar "MODUL CONVERTER" aslinya,
// setelah installRealtime(S)) — dipindah ke sini karena installConverter(S) (dulu bernama installSearch, baris
// di bawah ini) langsung manggil S.btnConvProses.addEventListener(...) dkk SAAT
// installConverter(S) jalan, padahal deklarasi constnya baru muncul ratusan baris
// kemudian di file yang sama. Sama kelas bug persis kayak clipTabBtnKb/
// kbEmptyCta yang sempat kena fix serupa di clipboard.js/realtime.js. — Claude
const convInput = document.getElementById('conv-input');
S.convInput = convInput;
const convStatus = document.getElementById('conv-status');
S.convStatus = convStatus;
const convResultsEl = document.getElementById('conv-results');
S.convResultsEl = convResultsEl;
const convActions = document.getElementById('conv-actions');
S.convActions = convActions;
const btnConvProses = document.getElementById('btn-conv-proses');
S.btnConvProses = btnConvProses;
const btnConvRetryErr = document.getElementById('btn-conv-retry-err');
S.btnConvRetryErr = btnConvRetryErr;
const btnConvClear = document.getElementById('btn-conv-clear');
S.btnConvClear = btnConvClear;
const btnConvAddAll = document.getElementById('btn-conv-add-all');
S.btnConvAddAll = btnConvAddAll;
const btnConvCopyGambar = document.getElementById('btn-conv-copy-gambar');
S.btnConvCopyGambar = btnConvCopyGambar;
S.convRows = [];

  installSesiMachine(S); // WAJIB sebelum installClipboard: S.currentSesiId jadi accessor milik mesin ini
  S.sesi.on(tandaiSesiAktif); // buka / pulihkan / sesi baru / Keluar / Selesaikan / Hapus: sorotan daftar ikut

  // ── Pointer sesi (lapis 2 keep-alive, lihat sesi-pointer.js) ─────────────────────────────────
  // Tulis ?sesi=<id> ke URL (replaceState: bukan navigasi baru, gak memicu render() router, path/hash
  // gak disentuh). Gunanya F5 dan address bar yang jujur; jalur utamanya tetap pointer sessionStorage.
  //  - onlyAdd: dipakai setSubroute(): klik sub-menu sidebar = pushState ke path polos, jadi ?sesi= ke-drop
  //    dan perlu ditulis lagi. Sengaja TIDAK pernah membuang di jalur itu: ?sesi= yang lagi menunggu
  //    openSesi() (link WhatsApp, fase masih idle) jangan sampai hilang sebelum sempat dipakai.
  //  - Dua pengaman: generasi mount (event async yang kebangun sesudah unmount jangan nyentuh URL modul
  //    lain) dan path (hanya di bawah /konversian).
  function syncSesiUrl({ onlyAdd = false } = {}) {
    if (myMountGen !== _mountGen) return;
    if (!/^\/konversian(\/|$)/.test(window.location.pathname)) return;
    const aktif = S.sesi.phase === 'active' ? S.sesi.id : null;
    if (onlyAdd && !aktif) return;
    const next = withSesiParam(window.location.search, aktif);
    if (next === window.location.search) return;
    try {
      window.history.replaceState(window.history.state, '', window.location.pathname + next + window.location.hash);
    } catch (err) { console.warn('konversian: gagal sinkron ?sesi= ke URL', err); }
  }
  _syncSesiUrl = () => syncSesiUrl({ onlyAdd: true });
  // Mesin sesi sudah punya hook on(); aturan fase → pointer ada di bindSesiPointer() (sesi-pointer.js, dites).
  bindSesiPointer(S.sesi, sesiPointer, syncSesiUrl);

  installClipboard(S);
  installNegoPaket(S); // tombol "Hitung nego" di footer Clipboard + panel hitung paket e-Katalog (murni hitung, tidak menyimpan)
  installProdukKatalog(S); // satu pintu baca/tulis baris produk + pasang ke Clipboard; dipakai Auto-Match, Cari SET, saran Dictionary
  installSearch(S); // mesin pencarian produk (dulu numpang di clipboard.js) — cuma definisi + wiring, gak ada kerja saat install
  installConverter(S); // pintu Cari Cepat/Konversi + exact-by-kode + proses Converter (dulu search.js)
  installConverterBulk(S); // resolver bulk + pemilih varian + Copy Tabel (butuh S.matchOneKode dari converter.js)
// ══════════════════════════════════════════
// NAVIGATION LAYER — konversian.html <-> crud-produk.html
// Murni URL query param, gak pakai sessionStorage sama sekali — ternyata
// ?sesi=<id> buat resume sesi konversi UDAH ADA (dipakai fitur share link
// WhatsApp, lihat restoreSesiIfAny() di atas), jadi tinggal numpang
// pola yang sama, bukan bikin mekanisme baru. Nggak butuh Vite/router,
// nggak ubah cara deploy — tetap static file kayak sekarang.
// ══════════════════════════════════════════

function navigateToEditProduk(kode) {
  // crud-produk sekarang route SPA (/crud-produk). Query string sama pola yang
  // dipakai crud-produk/index.js's handleNavParamsIfAny() (baca
  // window.location.search) dan btnKembaliKonversi buat arah sebaliknya — ini
  // genuine full-page navigation (window.location.href), bukan in-place SPA nav,
  // biar crud-produk's mount() dapat window.location.search yang valid dari fresh
  // page load, sama persis kayak konversian sendiri butuh itu buat
  // restoreNavContext() di atas.
  const url = new URL('/crud-produk', window.location.href);
  url.searchParams.set('edit', kode);
  url.searchParams.set('return_to', 'konversian');
  if (S.currentSesiId) url.searchParams.set('return_sesi', S.currentSesiId);
  window.location.href = url.toString();
}
S.navigateToEditProduk = navigateToEditProduk;

// Dipanggil sekali dari showApp() setelah login sukses. Gak ngapa-ngapain
// kalau bukan hasil balik dari crud-produk (?resume gak ada) — aman
// dipanggil selalu, gak ganggu load biasa/link WhatsApp yang cuma bawa ?sesi=.
async function restoreNavContext() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('resume') !== '1') return;

  // ?sesi= (kalau ada) udah otomatis ke-handle sama restoreSesiIfAny()
  // yang dipanggil showApp() — di sini cuma mastiin door-nya Konversi dulu,
  // soalnya default door pas fresh load itu 'cari' (lihat class awal
  // #app-root di HTML), dan subtab-row disembunyikan total di door itu.
  if (params.get('sesi')) S.switchDoor('konversi');

  const refreshedKode = params.get('refreshed');
  if (refreshedKode) refreshSingleProdukCard(refreshedKode);

  // Bersihkan query string dari address bar SETELAH dipakai, biar reload
  // manual berikutnya gak nyoba resume/refresh ulang ke state basi. Link
  // ?sesi= murni (dari WhatsApp, tanpa resume=1) sengaja gak kena ini,
  // biar tetap bisa di-bookmark/dibagi ulang seperti sebelumnya.
  // CLEAN URLS (sesi lanjutan): dulu ini juga harus nempelin balik
  // window.location.hash ('#konversian') biar gak ke-strip pas replaceState
  // -- gak perlu lagi sekarang, window.location.pathname sendiri SUDAH
  // '/konversian' (real path, bukan '/' + hash), jadi cukup pathname aja.
  window.history.replaceState({}, '', window.location.pathname);
}

// Patch 1 card produk yang lagi tampil di hasil pencarian, tanpa re-search
// semua — dipakai setelah balik dari edit produk di crud-produk (sekarang
// rute SPA #crud-produk, sebelumnya file standalone crud-produk.html).
async function refreshSingleProdukCard(kode) {
  if (!Array.isArray(S.lastResults) || !S.lastResults.some(r => r.kode_produk === kode)) return;
  try {
    const res = await S.sesiFetch(`produk?kode_produk=eq.${encodeURIComponent(kode)}&select=*&limit=1`);
    if (!res.ok) return;
    const rows = await res.json();
    if (rows && rows[0]) {
      S.lastResults = S.lastResults.map(r => r.kode_produk === kode ? rows[0] : r);
      S.renderResults(S.lastResults);
    }
  } catch (e) { console.warn('Gagal refresh kartu produk:', e); }
}

const SUBTAB_LABELS = {
  cari: 'Cari Produk',
  sesi: 'Konversi Berjalan',
  riwayat: 'Riwayat',
  project: 'Project',
  converter: 'Converter',
  setcari: 'Cari SET',
  dictionary: 'Dictionary',
};
// Tutup/buka panel Clipboard (kolom kanan, desktop). Otomatis ketutup pas masuk tab
// Riwayat — di situ user lagi baca arsip, bukan kerja di clipboard — dan otomatis
// dibuka lagi pas keluar dari Riwayat KALAU ketutupnya gara-gara otomatis tadi
// (kalau user nutup sendiri, tetap ketutup sampai dia buka sendiri). Mobile gak
// kena: di sana clipboard udah tab terpisah (lihat switchTab).
function setClipClosed(closed, auto) {
  const root = document.getElementById('app-root');
  if (!root) return;
  root.classList.toggle('clip-closed', !!closed);
  S.clipClosedAuto = !!closed && !!auto;
  const wrap = document.getElementById('hdr-clip-count-wrap');
  const ic = document.getElementById('hdr-clip-toggle-ic');
  if (wrap) wrap.title = closed ? 'Buka clipboard' : 'Tutup clipboard';
  if (ic) ic.className = 'ti ' + (closed ? 'ti-layout-sidebar-right-expand' : 'ti-layout-sidebar-right-collapse');
}
S.setClipClosed = setClipClosed;

// Tab Project (2026-10-12, lihat project.js): ref elemennya ditangkep di sini, bukan di
// clipboard.js bareng subtab lain, biar fitur ini gak nyentuh file itu.
S.subtabProject = document.getElementById('subtab-project');
S.panelBodyProject = document.getElementById('panel-body-project');

let activeSubTab = null; // tab yang lagi tampil — dipakai setSubroute() biar gak render ulang tab yang sama
function switchSubTab(tab) {
  activeSubTab = tab;
  const rootEl = document.getElementById('app-root');
  if (rootEl) rootEl.dataset.subtab = tab; // dipakai CSS: "Mulai sesi baru" cuma tampil di Cari Produk
  applyClipLayout(); // batas lebar clipboard beda di tab Konversi Berjalan
  // Project = tab baca/analisis kayak Riwayat -> clipboard ikut ditutup otomatis.
  if (tab === 'riwayat' || tab === 'project') {
    if (rootEl && !rootEl.classList.contains('clip-closed')) setClipClosed(true, true);
  } else if (S.clipClosedAuto) {
    setClipClosed(false);
  }
  S.subtabCari.classList.toggle('active', tab === 'cari');
  S.subtabSesi.classList.toggle('active', tab === 'sesi');
  S.subtabRiwayat.classList.toggle('active', tab === 'riwayat');
  S.subtabProject.classList.toggle('active', tab === 'project');
  S.subtabConverter.classList.toggle('active', tab === 'converter');
  S.subtabSetcari.classList.toggle('active', tab === 'setcari');
  S.subtabDictionary.classList.toggle('active', tab === 'dictionary');
  S.panelBodyCari.style.display = tab === 'cari' ? 'flex' : 'none'; // flex: .pane-scroll (hasil) scroll sendiri, pagination menempel di dasar; juga bikin #hint/#empty benar-benar di tengah
  S.panelBodySesi.style.display = tab === 'sesi' ? 'flex' : 'none'; // flex: .pane-top diam, .pane-scroll yang scroll
  S.panelBodyRiwayat.style.display = tab === 'riwayat' ? 'flex' : 'none'; // flex: filter diam di atas, daftar + pager scroll
  S.panelBodyProject.style.display = tab === 'project' ? 'block' : 'none';
  S.panelBodyConverter.style.display = tab === 'converter' ? 'flex' : 'none'; // flex: .conv-scroll (input+hasil) scroll sendiri, .conv-actions menempel di dasar
  S.panelBodySetcari.style.display = tab === 'setcari' ? 'flex' : 'none'; // flex: .setcari-top diam, .setcari-scroll yang scroll
  S.panelBodyDictionary.style.display = tab === 'dictionary' ? 'flex' : 'none'; // flex: .dict-scroll scroll sendiri, pagination menempel di dasar
  S.cariControls.style.display = tab === 'cari' ? 'block' : 'none';
  // Keeps the shared .pw-topbar's breadcrumb in sync with whatever's
  // actually on screen, instead of it permanently reading "Conversion
  // Workspace" (a literal copy of the sidebar's own section header for
  // this module -- see markup.js for why that was redundant).
  const crumbEl = document.getElementById('pw-topbar-crumb-text');
  if (crumbEl && SUBTAB_LABELS[tab]) crumbEl.textContent = SUBTAB_LABELS[tab];
  if (tab === 'sesi') loadSesiList();
  if (tab === 'riwayat') {
    // Sales options di-load sekali (guarded internal), lalu titipan filter
    // dari dashboard (kalau ada) diterapkan ke kedua select SEBELUM query
    // list-nya jalan, biar hasil pertama yang muncul sudah kefilter, gak
    // "kedip" nampilin data belum-difilter dulu.
    loadRiwayatSalesOptions().finally(() => {
      applyPendingRiwayatFilter();
      loadRiwayatList();
    });
    return;
  }
  if (tab === 'project' && typeof S.loadProjects === 'function') S.loadProjects();
  if (tab === 'dictionary') S.loadDictionary();
  if (tab === 'setcari') {
    if (typeof S.autoPickSetcariSource === 'function') S.autoPickSetcariSource();
    if (typeof S.updateSetcariSourceCount === 'function') S.updateSetcariSourceCount();
  }
}
// Pindah sub-modul DARI DALAM KODE (Sesi Baru, buka sesi, pill sesi, Muat Revisi, dst).
// Dulu langsung switchSubTab() → isi layar pindah, tapi URL + sorotan sidebar tetap di sub-modul lama
// (mis. di Converter pencet "Mulai sesi baru": layar Cari Produk, sidebar masih "Converter").
// Sekarang layar pindah seketika, lalu URL/sidebar disinkronkan lewat router (pnm:navigate →
// navSetActive → setSubroute, yang dilewati karena activeSubTab sudah sama).
// Klik sidebar TIDAK lewat sini (router → setSubroute → switchSubTab langsung).
const SUBTAB_IDS = ['cari', 'sesi', 'riwayat', 'project', 'converter', 'setcari', 'dictionary'];
function goSubTab(tab) {
  switchSubTab(tab);
  const path = '/konversian/' + tab;
  if (SUBTAB_IDS.includes(tab) && location.pathname.startsWith('/konversian') && location.pathname !== path) {
    window.dispatchEvent(new CustomEvent('pnm:navigate', { detail: { path } }));
  }
}
S.switchSubTab = goSubTab;
S.switchSubTabLocal = switchSubTab; // tanpa sinkron URL (dipakai saat mount / dari router)
S.subtabCari.addEventListener('click', () => switchSubTab('cari'));
S.subtabSesi.addEventListener('click', () => switchSubTab('sesi'));
S.subtabRiwayat.addEventListener('click', () => switchSubTab('riwayat'));
S.subtabProject.addEventListener('click', () => switchSubTab('project'));
S.subtabConverter.addEventListener('click', () => switchSubTab('converter'));
S.subtabSetcari.addEventListener('click', () => switchSubTab('setcari'));
S.subtabDictionary.addEventListener('click', () => switchSubTab('dictionary'));
(function bindClipCloseButtons() {
  const toggle = () => setClipClosed(!document.getElementById('app-root').classList.contains('clip-closed'), false);
  document.getElementById('clip-close-btn')?.addEventListener('click', () => setClipClosed(true, false));
  const wrap = document.getElementById('hdr-clip-count-wrap');
  if (wrap) {
    wrap.addEventListener('click', toggle);
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  }
})();
_switchSubTab = (tab) => { if (tab !== activeSubTab) switchSubTab(tab); }; // expose to the real top-level setSubroute() near the bottom of this file

function sesiTimeAgo(iso) {
  if (!iso) return '-';
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'baru saja';
  if (min < 60) return min + ' menit lalu';
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + ' jam lalu';
  return Math.floor(hr / 24) + ' hari lalu';
}
S.sesiTimeAgo = sesiTimeAgo;

// Tanggal konversi yang STABIL: konversi_record.tanggal (tanggal Record, sama dengan konvensi analytics.sql:
// coalesce(record.tanggal, updated_at::date)). updated_at TIDAK dipakai sebagai tanggal utama karena ikut ter-bump
// tiap ganti status / auto-tag jadi_sph / sesi digabung ke SPH lain.
function tanggalLokal(v) {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
  if (m && String(v).length <= 10) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(v);
  return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function sesiTanggalHtml(s, latest) {
  const dasar = (latest && latest.tanggal) || null;
  const d = tanggalLokal(dasar || s.updated_at);
  if (!d) return '<span class="rc-stat rc-time"><i class="ti ti-clock"></i>Selesai -</span>';
  const hari = Math.round((tanggalLokal(new Date().toISOString()) - d) / 86400000);
  const rel = hari <= 0 ? 'hari ini' : hari === 1 ? 'kemarin' : hari + ' hari lalu';
  const tgl = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const label = dasar ? 'Konversi' : 'Selesai';
  const tip = `${dasar ? 'Tanggal Record konversi' : 'Belum ada Record, memakai waktu sesi terakhir diubah'}. Terakhir diubah: ${new Date(s.updated_at).toLocaleString('id-ID')}`;
  return `<span class="rc-stat rc-time" title="${S.escapeHtmlAttr(tip)}"><i class="ti ti-clock"></i>${label} ${tgl} · ${rel}</span>`;
}

// Sesi yang digabung ke SPH lain. sph_records.sesi_gabungan berisi [{id,nama,produk}] (format lama: [id]).
// Satu query kecil per muat Riwayat; kolom belum ada / gagal = peta kosong (kartu tampil seperti sebelumnya).
const idGabung = (e) => String(e && typeof e === 'object' ? e.id : e);
async function muatPetaGabungan() {
  const asSumber = new Map(), asUtama = new Map();
  try {
    const res = await S.sesiFetch('sph_records?sesi_gabungan=not.is.null&select=id,no_sph,customer,sesi_id,sesi_gabungan&order=created_at.desc&limit=1000');
    if (res.ok) {
      for (const r of await res.json()) {
        if (!Array.isArray(r.sesi_gabungan) || !r.sesi_gabungan.length) continue;
        const u = String(r.sesi_id);
        asUtama.set(u, { n: r.sesi_gabungan.length, no: r.no_sph });
        for (const e of r.sesi_gabungan) { const k = idGabung(e); if (!asSumber.has(k)) asSumber.set(k, { no: r.no_sph, customer: r.customer, utama: u }); }
      }
    }
  } catch (_) { /* opsional */ }
  S.riwayatGabungan = { asSumber, asUtama };
}

// ══════════════════════════════════════════
// SESI MANDEK: sesi 'berjalan' yang gak ada aktivitas > SESI_STALE_DAYS hari.
// "Aktivitas" = sesi_konversi.updated_at (di-bump tiap simpan item, ganti mode
// harga, butuh bantuan, dst — lihat clipboard.js), BUKAN created_at.
// Tahap 1: badge di kartu. Tahap 2: lazy sweep (sweepSesiMandek) yang nutup
// otomatis sesi mandek BERISI PRODUK -> status 'selesai' (masuk Riwayat,
// "Menunggu Feedback Sales"). Sengaja BUKAN Record penuh: Record butuh input
// PIC/kategori/harga + sync Sheets dari modal (belum ada di sesi mandek),
// jadi yang dilakukan sweep = setara tombol "Selesaikan Sesi".
// Butuh kolom: ALTER TABLE sesi_konversi ADD COLUMN auto_closed_at timestamptz;
// ══════════════════════════════════════════
const SESI_STALE_DAYS = 7;
function sesiIdleDays(s) {
  if (!s || !s.updated_at) return 0;
  return Math.floor((Date.now() - new Date(s.updated_at).getTime()) / 86400000);
}
function isSesiStale(s) { return sesiIdleDays(s) >= SESI_STALE_DAYS; }
function sesiItemCountOf(s) {
  return (s.sesi_konversi_item && s.sesi_konversi_item[0] && s.sesi_konversi_item[0].count) || 0;
}
let sesiSweepRunning = false;
// Return true kalau ada baris yang beneran ditutup (caller perlu reload list).
async function sweepSesiMandek(rows) {
  if (sesiSweepRunning) return false;
  const cand = rows.filter(s => isSesiStale(s) && sesiItemCountOf(s) > 0 && s.id !== S.currentSesiId);
  if (!cand.length) return false;
  sesiSweepRunning = true;
  let closed = 0;
  const tanpaRecordBrand = [];
  try {
    for (const s of cand) {
      try {
        // Optimistic lock: cuma PATCH kalau masih 'berjalan' DAN updated_at
        // belum berubah (kalau ada yang barusan edit/dua klien sweep bareng,
        // filter gak match -> 0 baris, aman). updated_at dikirim balik ke
        // nilai lama biar jam "Selesai … lalu" di Riwayat = aktivitas terakhir.
        const res = await S.sesiFetch(
          `${S.SESI_TABLE}?id=eq.${encodeURIComponent(s.id)}&status=eq.berjalan&updated_at=eq.${encodeURIComponent(s.updated_at)}`,
          { method: 'PATCH', headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ status: 'selesai', auto_closed_at: new Date().toISOString(), updated_at: s.updated_at }) }
        );
        if (!res.ok) continue;
        const out = await res.json().catch(() => []);
        if (Array.isArray(out) && out.length) {
          closed++;
          // Sesi yang ditutup sweep ikut dibuatkan Record (tahap database SAJA, bukan Sheet) — lihat auto-record.js.
          // Kalau brand campur / tidak terbaca, Record TIDAK dibuat (tidak ada yang bisa ditanya saat sweep) dan itu dilaporkan di toast.
          try { if (S.autoRecordSesiById) await S.autoRecordSesiById(s.id, 'mandek'); }
          catch (e) {
            if (e && (e.kode === 'brand_campur' || e.kode === 'brand_tidak_diketahui')) { tanpaRecordBrand.push(s.id); console.warn('[sweep] Record otomatis tidak dibuat', s.id, e.message); }
          }
        }
      } catch { /* satu sesi gagal jangan matiin yang lain */ }
    }
  } finally { sesiSweepRunning = false; }
  if (closed) S.showToast(`${closed} sesi mandek otomatis ditutup`, 'info', { detail: `Tidak aktif lebih dari ${SESI_STALE_DAYS} hari. Lihat di Riwayat.` });
  if (tanpaRecordBrand.length) S.showToast(`${tanpaRecordBrand.length} sesi mandek tidak dibuatkan Record`, 'warning', { detail: 'Isinya campur brand atau brand belum terbaca, jadi perlu keputusan manual. Buka dari Riwayat lalu Record.' });
  return closed > 0;
}

// Sorot kartu sesi yang lagi dipegang panel clipboard (daftar tidak selalu dimuat ulang saat ganti sesi).
function tandaiSesiAktif() {
  const aktif = String(S.currentSesiId || '');
  S.sesiList.querySelectorAll('.sesi-card').forEach((card) => {
    const on = !!aktif && card.dataset.id === aktif;
    card.classList.toggle('is-active', on);
    if (on) card.setAttribute('aria-current', 'true'); else card.removeAttribute('aria-current');
  });
}

// Satu sesi = satu baris ringkas; aksi sekunder ada di menu ⋯ (.sb-menu).
function nilaiSesi(s) {
  const f = s.mode_harga_swasta ? 'harga_swasta' : 'harga_ekat';
  let total = 0, kosong = 0;
  (s.nilai || []).forEach((i) => { const h = Number(i[f]); if (h > 0) total += h * (Number(i.qty) || 0); else kosong++; });
  return { total, title: (s.mode_harga_swasta ? 'harga swasta' : 'harga e-Katalog') + (kosong ? ` · ${kosong} item tanpa harga` : '') };
}

function renderSesiCard(s) {
  const itemCount = sesiItemCountOf(s);
  // nama_rs/pic_marsup/nama_sales/label = free-text yang disebar ke semua kolaborator: WAJIB di-escape (stored XSS).
  const e = S.escapeHtmlAttr;
  const namaSafe = e(s.nama_rs || '(Nama RS belum diisi)');
  const internalSafe = e(namaSesiInternal(s));
  const pic = s.pic_marsup || '-';
  const sales = s.nama_sales || '-';
  const picLain = pic.toLowerCase() !== String(S.picLogin || '').toLowerCase();
  const isi = ringkasIsi(s.contoh, itemCount);
  const tip = e([namaSesiInternal(s), `Sales: ${sales} · PIC: ${pic}`, isi].filter(Boolean).join('\n'));
  // Ambang sama dengan kotak "Perlu tindakan" (auto-record.js): mandek 2+ hari, kosong 7+ hari.
  const hari = sesiIdleDays(s);
  const label = [
    s.butuh_bantuan ? '<span class="sb-bantuan">butuh bantuan</span>' : '',
    itemCount > 0 && hari >= 2 ? `<span class="sb-mandek" title="Tidak ada aktivitas ${hari} hari. Ditutup otomatis di hari ke-${SESI_STALE_DAYS}.">mandek ${hari} hari</span>` : '',
    itemCount === 0 && hari >= SESI_STALE_DAYS ? `<span class="sb-mandek">kosong ${hari} hari</span>` : ''
  ].join('');
  const p = s._permintaan;
  const produk = `<span data-f="produk">${itemCount} produk</span>`;
  const tengah = p
    ? `<span title="Permintaan RS: ${p.items_terpenuhi}/${p.items_total} terpenuhi">${p.items_terpenuhi}/${p.items_total} cocok${p.items_pending > 0 ? ` · ${p.items_pending} belum dicek` : ''}</span><small>${produk}</small>`
    : produk;
  const n = nilaiSesi(s);
  const peekOpen = S.sesiPeekOpen.has(String(s.id));
  const menu = [
    `<button type="button" class="rc-act sb-buka" role="menuitem"><i class="ti ti-folder-open"></i><span>Buka sesi</span></button>`,
    itemCount > 0 ? `<button type="button" class="rc-act sesi-peek-btn${peekOpen ? ' on' : ''}" role="menuitem" data-id="${s.id}"><i class="ti ${peekOpen ? 'ti-eye-off' : 'ti-eye'}"></i><span>${peekOpen ? 'Tutup isi' : 'Lihat isi'}</span></button>
      <button type="button" class="rc-act sesi-copy-btn" role="menuitem" data-id="${s.id}" title="Copy isi sesi ini — tinggal paste di Google Sheets"><i class="ti ti-table-export"></i><span>Copy ke Sheet</span></button>` : '',
    S.tombolGabung(s, itemCount, namaSesiInternal(s)).replace('<button ', '<button role="menuitem" '),
    s.butuh_bantuan ? `<button type="button" class="rc-act sesi-wa-btn" role="menuitem" data-id="${s.id}" data-nama="${internalSafe}"><i class="ti ti-brand-whatsapp"></i><span>Kirim ke WhatsApp</span></button>` : '',
    `<button type="button" class="rc-act sesi-delete-btn" role="menuitem" data-id="${s.id}" data-nama="${internalSafe}"><i class="ti ti-trash"></i><span>Hapus sesi</span></button>`
  ].join('');
  const box = itemCount > 0
    ? `<div class="riwayat-peek sesi-peek" data-id="${s.id}" data-loaded="0" data-stamp="${e(sesiPeekStamp(s, itemCount))}" style="display:${peekOpen ? 'block' : 'none'}"></div>`
    : '';
  return `<div class="rcard sesi-card" data-id="${s.id}" tabindex="0" role="article" aria-label="Sesi ${namaSafe} — Enter untuk buka">
    <div class="sb-row">
      <div class="sb-info"><div class="sb-grid">
        <div class="sb-utama" title="${tip}">
          <div class="rcard-name">${internalSafe}</div>
          <div class="sb-sub">${label}<span class="sb-dipilih">dipilih untuk gabung</span><span>Sales: <span data-f="sales">${e(sales)}</span></span><span data-f="waktu">${sesiTimeAgo(s.updated_at)}</span>${picLain ? `<span>PIC: ${e(pic)}</span>` : ''}</div>
        </div>
        <div class="sb-tengah">${tengah}</div>
        <div class="sb-nilai" title="${n.title}">${n.total ? 'Rp ' + n.total.toLocaleString('id-ID') : '—'}</div>
      </div></div>
      <div class="sb-menu-wrap">
        <button type="button" class="sb-titik" aria-haspopup="menu" aria-expanded="false" aria-label="Menu sesi" title="Menu sesi"><i class="ti ti-dots"></i></button>
        <div class="sb-menu" role="menu">${menu}</div>
      </div>
    </div>
    ${box}
  </div>`;
}

// Menu ⋯ dipakai daftar sesi dan kotak "Perlu tindakan" (.todo-row).
function tutupMenuSesi(list, kembalikanFokus) {
  list.querySelectorAll('.sb-buka-menu').forEach((card) => {
    const titik = card.querySelector('.sb-titik');
    const diDalam = card.querySelector('.sb-menu').contains(document.activeElement);
    card.classList.remove('sb-buka-menu', 'sb-naik');
    titik.setAttribute('aria-expanded', 'false');
    if (kembalikanFokus || diDalam) titik.focus({ preventScroll: true });
  });
}

function bukaMenuSesi(card, lewatKeyboard) {
  const menu = card.querySelector('.sb-menu'), titik = card.querySelector('.sb-titik');
  card.classList.add('sb-buka-menu');
  titik.setAttribute('aria-expanded', 'true');
  // Baris bawah: buka ke atas kalau di bawah tidak muat (HP: sisakan ruang bar bawah).
  const area = card.closest('.pane-scroll')?.getBoundingClientRect() || { top: 0, bottom: innerHeight };
  const bawah = Math.min(area.bottom, innerHeight - (matchMedia('(max-width: 640px)').matches ? 150 : 8));
  const m = menu.getBoundingClientRect(), t = titik.getBoundingClientRect();
  if (m.bottom > bawah && t.top - m.height - 6 >= Math.max(area.top, 0)) card.classList.add('sb-naik');
  else if (m.bottom > bawah) menu.scrollIntoView({ block: 'nearest' });
  if (lewatKeyboard) menu.querySelector('.rc-act')?.focus();
}

// Dipasang sekali per daftar. Capture di document: jalan sebelum listener gabung-pilih (yang stopPropagation).
function pasangMenuSesi(list = S.sesiList) {
  if (list.dataset.menuSiap) return;
  list.dataset.menuSiap = '1';
  const klik = (ev) => {
    if (!list.isConnected) return document.removeEventListener('click', klik, true);
    const wrap = ev.target.closest('.sb-menu-wrap');
    if (!wrap || !list.contains(wrap)) return tutupMenuSesi(list);
    const titik = ev.target.closest('.sb-titik');
    if (titik) {
      const card = titik.closest('.sesi-card, .todo-row'), buka = !card.classList.contains('sb-buka-menu');
      tutupMenuSesi(list);
      if (buka) bukaMenuSesi(card, ev.detail === 0);
    } else {
      const it = ev.target.closest('.rc-act');
      if (it && !it.matches('.sesi-copy-btn')) tutupMenuSesi(list); // Copy: menu tetap terbuka buat status "tersalin"
    }
  };
  document.addEventListener('click', klik, true);
  const tombol = (ev) => {
    if (!list.isConnected) return document.removeEventListener('keydown', tombol, true);
    const card = list.querySelector('.sb-buka-menu');
    if (!card || !['Escape', 'ArrowDown', 'ArrowUp'].includes(ev.key)) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.key === 'Escape') return tutupMenuSesi(list, true);
    const its = [...card.querySelectorAll('.sb-menu .rc-act')], i = its.indexOf(document.activeElement);
    its[i < 0 ? 0 : Math.min(Math.max(i + (ev.key === 'ArrowDown' ? 1 : -1), 0), its.length - 1)].focus();
  };
  document.addEventListener('keydown', tombol, true);
  list.addEventListener('focusout', (ev) => {
    const wrap = ev.target.closest('.sb-menu-wrap');
    if (wrap && ev.relatedTarget && !wrap.contains(ev.relatedTarget)) tutupMenuSesi(list);
  });
}

// ===== Konversi Berjalan: Lihat isi + Copy ke Sheet =====
// Sama kayak "Lihat isi" di Riwayat, tapi sumbernya isi clipboard sesi yang lagi
// jalan (sesi_konversi_item) — belum ada Record, jadi harga = harga e-Katalog.
function sesiPeekStamp(s, itemCount) { return `${s.updated_at || ''}|${itemCount}`; }

async function fetchSesiItems(sesiId, stamp) {
  const key = String(sesiId);
  // Sesi yang lagi kebuka di clipboard: isi di layar (S.clipboard) itulah yang benar.
  // Tulis dulu qty yang masih nunggu debounce, jangan pakai cache, dan samakan hasil
  // baca server dengan qty di layar (sekaligus nyembuhin DB kalau sempat tertinggal).
  const isCurrent = String(S.currentSesiId || '') === key;
  if (isCurrent && typeof S.flushQtySaves === 'function') {
    try { await S.flushQtySaves(); } catch (_) { /* lanjut, ditimpa qty layar di bawah */ }
  }
  const hit = S.sesiPeekCache.get(key);
  if (!isCurrent && hit && hit.stamp === stamp) return hit.items;
  const res = await S.sesiFetch(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${encodeURIComponent(sesiId)}&select=kode_produk,nama_produk,qty,harga_ekat,tipe&order=nama_produk.asc`);
  if (!res.ok) throw new Error('Gagal memuat isi sesi.');
  const items = (await res.json()).map(i => ({ kode: i.kode_produk, nama: i.nama_produk, qty: i.qty, harga: i.harga_ekat, tipe: i.tipe }));
  if (isCurrent && Array.isArray(S.clipboard)) {
    const mem = new Map(S.clipboard.map(c => [c.kode_produk, c]));
    items.forEach(i => {
      const c = mem.get(i.kode);
      if (c && c.qty != null && Number(c.qty) !== Number(i.qty)) {
        i.qty = c.qty;
        if (c._sesiItemId && typeof S.persistUpdateQty === 'function') S.persistUpdateQty(c);
      }
    });
  }
  S.sesiPeekCache.set(key, { stamp, items });
  return items;
}

async function loadSesiPeek(sesiId, box) {
  const cached = S.sesiPeekCache.get(String(sesiId));
  if (!(cached && cached.stamp === box.dataset.stamp)) {
    box.innerHTML = '<div style="padding:8px;color:var(--text-muted);font-size:11.5px"><i class="ti ti-loader-2"></i> Memuat isi…</div>';
  }
  try {
    const items = await fetchSesiItems(sesiId, box.dataset.stamp);
    if (!items.length) {
      box.innerHTML = '<div style="padding:8px;color:var(--text-muted);font-size:11.5px">Sesi ini belum punya item.</div>';
      box.dataset.loaded = '1';
      return;
    }
    attachLinks(items).catch(() => {}); // prefetch link e-Katalog biar Copy ke Sheet langsung jalan
    const total = items.reduce((a, i) => a + ((i.harga != null && i.qty != null) ? Number(i.harga) * Number(i.qty) : 0), 0);
    const rowsHtml = items.map((i, ix) => `<tr data-i="${ix}" data-q="${S.escapeHtmlAttr(`${i.kode || ''} ${i.nama || ''}`.toLowerCase())}">
        <td class="kode">${S.escapeHtmlAttr(i.kode || '')}</td><td>${S.escapeHtmlAttr(i.nama || '')}</td>
        <td class="num">${i.qty ?? '-'}</td>
        <td class="num">${riwayatRp(i.harga)}</td>
        <td class="num">${(i.harga != null && i.qty != null) ? riwayatRp(Number(i.harga) * Number(i.qty)) : '-'}</td></tr>`).join('');
    box.innerHTML = `<div class="riwayat-peek-head">
        <span>Isi clipboard sesi · <b style="color:var(--text)">${items.length}</b> produk${total ? ' · ' + riwayatRp(total) : ''}</span>
        <span class="riwayat-peek-tools">
          ${items.length > 6 ? '<input type="text" class="riwayat-peek-filter" placeholder="Filter isi…" autocomplete="off"/>' : ''}
          <button type="button" class="rc-act riwayat-peek-copy" title="Copy tabel ini (sesuai filter) — tinggal paste di Google Sheets"><i class="ti ti-table-export"></i><span>Copy ke Sheet</span></button>
        </span>
      </div>
      <div class="riwayat-peek-wrap"><table><thead><tr><th>Kode</th><th>Produk</th><th class="num">Qty</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
    const f = box.querySelector('.riwayat-peek-filter');
    if (f) f.addEventListener('input', () => {
      const q = f.value.trim().toLowerCase();
      box.querySelectorAll('tbody tr').forEach(tr => { tr.style.display = !q || tr.dataset.q.includes(q) ? '' : 'none'; });
    });
    // Copy = baris yang lagi kelihatan (ikut filter isi), bukan selalu semua.
    box.querySelector('.riwayat-peek-copy').addEventListener('click', async (e) => {
      e.stopPropagation();
      const btn = e.currentTarget;
      const vis = [...box.querySelectorAll('tbody tr')].filter(tr => tr.style.display !== 'none').map(tr => items[Number(tr.dataset.i)]);
      try { await attachLinks(vis); } catch (_) { S.showToast('Link e-Katalog gagal dimuat — di-copy tanpa kolom Link', 'error'); }
      copyItemsToSheet(vis, btn);
    });
    box.dataset.loaded = '1';
  } catch (err) {
    box.innerHTML = `<div style="padding:8px;color:var(--danger);font-size:11.5px">${S.escapeHtmlAttr(err.message)}</div>`;
  }
}

function toggleSesiPeek(btn) {
  const box = btn.closest('.sesi-card')?.querySelector('.sesi-peek');
  if (!box) return;
  const id = String(btn.dataset.id);
  const open = box.style.display !== 'none';
  box.style.display = open ? 'none' : 'block';
  btn.classList.toggle('on', !open);
  btn.querySelector('i').className = open ? 'ti ti-eye' : 'ti ti-eye-off';
  btn.querySelector('span').textContent = open ? 'Lihat isi' : 'Tutup isi';
  if (open) { S.sesiPeekOpen.delete(id); return; }
  S.sesiPeekOpen.add(id);
  if (box.dataset.loaded !== '1') loadSesiPeek(id, box);
}

// Copy langsung dari kartu, tanpa harus buka isinya dulu.
async function copySesiToSheet(btn) {
  const box = btn.closest('.sesi-card')?.querySelector('.sesi-peek');
  if (!box) return;
  btn.disabled = true;
  try {
    const items = await fetchSesiItems(btn.dataset.id, box.dataset.stamp);
    try { await attachLinks(items); } catch (_) { S.showToast('Link e-Katalog gagal dimuat — di-copy tanpa kolom Link', 'error'); }
    await copyItemsToSheet(items, btn);
  } catch (err) {
    S.showToast('Gagal copy: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

// Kartu riwayat: sesi yang statusnya 'selesai', apapun hasilnya.
// hasil_order itu field MANUAL (bukan diturunin dari ada-gaknya konversi_record):
// null = "Menunggu feedback sales" -> 'jadi_sph' -> 'klik_ekat' (lingo tim). Sekarang dipilih lewat
// pill + menu kecil (ikon tabler), bukan <select> native yang gak bisa berikon.
const RO_STATES = {
  '':          { icon: 'ti-hourglass-empty', label: 'Menunggu feedback sales', cls: 'ro-nunggu' },
  jadi_sph:    { icon: 'ti-file-invoice',    label: 'Jadi SPH',                cls: 'ro-sph' },
  klik_ekat:   { icon: 'ti-click',           label: 'Klik e-Kat',              cls: 'ro-ekat' },
  // Nilai lama (sebelum lingo diganti) — tetap tampil kalau ada di data, tapi gak ada di menu pilihan.
  jadi_order:  { icon: 'ti-circle-check',    label: 'Jadi order (lama)',       cls: 'ro-jadi', legacy: true },
  tanpa_order: { icon: 'ti-circle-x',        label: 'Tidak jadi (lama)',       cls: 'ro-tanpa', legacy: true }
};
function roApplyState(root, value) {
  const v = value || '';
  const st = RO_STATES[v] || RO_STATES[''];
  root.dataset.value = v;
  const pill = root.querySelector('.ro-pill');
  pill.className = 'ro-pill ' + st.cls;
  pill.querySelector('.ro-ico').className = 'ti ' + st.icon + ' ro-ico';
  pill.querySelector('.ro-label').textContent = root.dataset.pendek ? RB_PENDEK[RO_STATES[v] ? v : ''] : st.label;
  root.querySelectorAll('.ro-item').forEach(b => b.classList.toggle('active', b.dataset.v === v));
  const sel = root.closest('.riwayat-baris')?.querySelector('.rb-status');
  if (sel) sel.innerHTML = rbStatusHtml(v);
}
// Status ringkas di baris hasil pencarian.
const RB_PENDEK = { '': 'Menunggu', jadi_sph: 'Jadi SPH', klik_ekat: 'Klik e-Kat', jadi_order: 'Jadi order', tanpa_order: 'Tidak jadi' };
function rbStatusHtml(v) {
  const k = RO_STATES[v] ? v : '';
  return `<span class="rb-dot ${RO_STATES[k].cls.replace('ro-', 'rb-')}">${RB_PENDEK[k]}</span>`;
}
function roStatusHtml(id, value, pendek) {
  const v = value || '';
  const st = RO_STATES[v] || RO_STATES[''];
  const items = Object.entries(RO_STATES).filter(([, x]) => !x.legacy).map(([k, x]) =>
    `<button type="button" class="ro-item ${k === v ? 'active' : ''} ${x.cls}" role="menuitem" data-v="${k}"><i class="ti ${x.icon}"></i><span>${x.label}</span><i class="ti ti-check ro-tick"></i></button>`).join('');
  return `<div class="ro-status" data-id="${id}" data-value="${v}"${pendek ? ' data-pendek="1"' : ''}>
      <button type="button" class="ro-pill ${st.cls}" aria-haspopup="menu" title="Hasil order diisi manual — nunggu feedback sales"><i class="ti ${st.icon} ro-ico"></i><span class="ro-label">${pendek ? RB_PENDEK[RO_STATES[v] ? v : ''] : st.label}</span><i class="ti ti-chevron-down ro-caret"></i></button>
      <div class="ro-menu" role="menu">${items}</div>
    </div>`;
}

function riwayatBagian(s) {
  const itemCount = (s.sesi_konversi_item && s.sesi_konversi_item[0] && s.sesi_konversi_item[0].count) || 0;
  // SECURITY FIX 2026-08-14: escape free-text sebelum masuk innerHTML (stored XSS).
  const namaSafe = S.escapeHtmlAttr(s.nama_rs || '(Nama RS belum diisi)');
  const picSafe = S.escapeHtmlAttr(s.pic_marsup || '-');
  const salesSafe = S.escapeHtmlAttr(s.nama_sales || '-');
  const records = s.konversi_record || [];
  const latest = records.length ? records.reduce((a, b) => (b.revisi > a.revisi ? b : a)) : null;
  const sphCount = (s.sph_records && s.sph_records[0] && s.sph_records[0].count) || 0;
  // Item yang di-klik di e-Kat (kode_produk) — disimpan di sesi_konversi.klik_ekat_items (jsonb).
  // Cuma relevan kalau status = klik_ekat; bisa semua item konversi atau cuma sebagian.
  const isEkat = s.hasil_order === 'klik_ekat';
  const klikArr = Array.isArray(s.klik_ekat_items) ? s.klik_ekat_items : [];
  const klikSet = isEkat ? new Set(klikArr) : null;

  // Sesi yang ditutup otomatis oleh sweep (auto_closed_at) tapi belum pernah
  // di-Record -> kasih penanda + tombol "Buka & Record" (lihat handler di bawah).
  const perluRecord = !!s.auto_closed_at && records.length === 0 && itemCount > 0;
  const peta = S.riwayatGabungan || { asSumber: new Map(), asUtama: new Map() };
  const sumberGabung = peta.asSumber.get(String(s.id)) || null;   // sesi ini sudah dilebur ke SPH sesi lain
  const utamaGabung = peta.asUtama.get(String(s.id)) || null;     // sesi ini pemilik SPH hasil gabungan
  const stats = [
    `<span class="rc-stat"><i class="ti ti-package"></i>${itemCount} produk${ringkasIsi(s.contoh, itemCount) ? ': ' + S.escapeHtmlAttr(ringkasIsi(s.contoh, itemCount)) : ''}</span>`,
    perluRecord ? `<span class="rc-stat" style="background:var(--warning-bg,#fff7e6);color:var(--warning,#b45309);border-radius:6px;padding:1px 6px" title="Ditutup otomatis karena mandek, belum pernah di-Record"><i class="ti ti-alert-triangle"></i>Belum di-Record</span>` : '',
    latest ? `<span class="rc-stat"><i class="ti ti-file-text"></i>${latest.revisi > 0 ? 'REV' + latest.revisi : 'Ada record'}</span>` : '',
    (latest && String(latest.sumber || '').startsWith('auto')) ? `<span class="rc-stat" title="Record dibuat otomatis (Export / SPH / sesi mandek)"><i class="ti ti-wand"></i>Record otomatis</span>` : '',
    (latest && latest.synced_to_sheet === false) ? `<span class="rc-stat" style="background:var(--warning-bg,#fff7e6);color:var(--warning,#b45309);border-radius:6px;padding:1px 6px"><i class="ti ti-cloud-off"></i>Belum ke Sheet</span>` : '',
    (latest && latest.grand_total != null) ? `<span class="rc-stat rc-total"><i class="ti ti-cash"></i>${S.rupiah(latest.grand_total)}</span>` : '',
    `<span class="rc-stat rc-klik${klikArr.length ? '' : ' empty'}" ${isEkat ? '' : 'hidden'}><i class="ti ti-click"></i><span>${klikArr.length ? klikArr.length + ' item di-klik' : 'Item yang di-klik belum dipilih'}</span></span>`,
    sumberGabung ? `<span class="rc-stat rc-gabung" title="Isi sesi ini sudah masuk ke SPH ${S.escapeHtmlAttr(sumberGabung.no || '')} (${S.escapeHtmlAttr(sumberGabung.customer || '')}). Nilainya jangan dihitung lagi sebagai SPH sendiri."><i class="ti ti-git-merge"></i>Digabung ke SPH ${S.escapeHtmlAttr(sumberGabung.no || 'sesi lain')}</span>` : '',
    sesiTanggalHtml(s, latest)
  ].join('');

  // stopPropagation di listener (lihat loadRiwayatList) biar klik aksi gak ikut buka sesi.
  const actions = [
    perluRecord ? `<button type="button" class="rc-act riwayat-record-btn" data-id="${s.id}"><i class="ti ti-file-export"></i><span>Buka &amp; Record</span></button>` : '',
    (!sumberGabung && records.length === 0 && itemCount > 0 && (perluRecord || isEkat || s.hasil_order === 'jadi_sph')) ? `<button type="button" class="rc-act riwayat-qrec-btn" data-id="${s.id}" data-sheet="0" title="Simpan Record sekarang, tanpa isi modal"><i class="ti ti-file-check"></i><span>Record cepat</span></button><button type="button" class="rc-act riwayat-qrec-btn" data-id="${s.id}" data-sheet="1" title="Simpan Record lalu langsung kirim ke Sheet"><i class="ti ti-cloud-upload"></i><span>Record &amp; Sheet</span></button>` : '',
    (latest && latest.synced_to_sheet === false) ? `<button type="button" class="rc-act riwayat-sheet-btn" data-rec="${latest.id}"><i class="ti ti-cloud-upload"></i><span>Kirim ke Sheet</span></button>` : '',
    `<button type="button" class="rc-act riwayat-peek-btn" data-id="${s.id}"><i class="ti ti-eye"></i><span>Lihat isi</span></button>`,
    S.tombolGabung(s, itemCount, namaSesiInternal(s)),
    records.length > 1 ? `<button type="button" class="rc-act konversi-riwayat-btn" data-id="${s.id}" data-nama="${namaSafe}"><i class="ti ti-versions"></i><span>${records.length} versi</span></button>` : '',
    sphCount > 0 ? `<button type="button" class="rc-act sph-riwayat-btn" data-id="${s.id}" data-nama="${namaSafe}"><i class="ti ti-file-invoice"></i><span>${sphCount} SPH${utamaGabung ? ` · gabungan ${utamaGabung.n + 1} sesi` : ''}</span></button>` : '',
    (latest && latest.link && S.isSafeHttpUrl(latest.link)) ? `<a class="rc-act record-link-chip" href="${S.escapeHtmlAttr(latest.link)}" target="_blank" rel="noopener"><i class="ti ti-external-link"></i><span>Buka file</span></a>` : '',
    `<button type="button" class="rc-act riwayat-del-btn" data-id="${s.id}" data-nama="${S.escapeHtmlAttr(namaSesiInternal(s))}" title="Hapus riwayat ini (beserta Record/SPH-nya)" style="color:var(--danger);border-color:var(--danger-border);background:var(--danger-bg)"><i class="ti ti-trash"></i><span>Hapus</span></button>`
  ];

  return { itemCount, namaSafe, picSafe, salesSafe, latest, records, isEkat, klikSet, perluRecord, sumberGabung, stats, actions };
}

// Daftar default (tanpa kata pencarian): satu sesi = satu baris. Klik baris = buka/tutup isi, aksi lain di menu ⋯.
function renderRiwayatDaftar(s) {
  const b = riwayatBagian(s);
  const id = S.escapeHtmlAttr(s.id);
  const nama = S.escapeHtmlAttr(s.nama_rs || 'Tanpa nama RS') + (s.label ? ' · ' + S.escapeHtmlAttr(s.label) : '');
  const rec = b.latest && b.latest.grand_total != null ? Number(b.latest.grand_total) : null;
  const dariIsi = (s.isi || []).reduce((a, i) => a + (Number(i.harga_ekat) || 0) * (Number(i.qty) || 0), 0);
  const nilai = rec != null ? S.rupiah(Math.round(rec))
    : dariIsi ? `<span title="Dihitung dari isi sesi (belum ada Record)">${S.rupiah(Math.round(dariIsi))}</span>` : '—';
  const isi = ringkasIsi(s.contoh, b.itemCount);
  const klik = Array.isArray(s.klik_ekat_items) ? s.klik_ekat_items.length : 0;
  const g = b.sumberGabung;
  const d = tanggalLokal((b.latest && b.latest.tanggal) || s.updated_at);
  const tip = d ? `${b.latest && b.latest.tanggal ? 'Konversi' : 'Selesai'} ${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
  const sub = [
    `<span>${b.salesSafe}</span>`,
    `<span>${b.picSafe}</span>`,
    b.perluRecord ? '<span class="rb-warn" title="Ditutup otomatis karena mandek, belum pernah di-Record">Belum di-Record</span>' : '',
    b.latest && b.latest.synced_to_sheet === false ? '<span class="rb-warn">Belum ke Sheet</span>' : '',
    g ? `<span title="Isi sesi ini sudah masuk ke SPH ${S.escapeHtmlAttr(g.no || '')} (${S.escapeHtmlAttr(g.customer || '')}). Nilainya jangan dihitung lagi sebagai SPH sendiri.">Digabung ke SPH ${S.escapeHtmlAttr(g.no || 'sesi lain')}</span>` : ''
  ].filter(Boolean).join(' · ');
  const chipKlik = `<span class="rc-klik${klik ? '' : ' empty'}"${b.isEkat ? '' : ' hidden'}><i class="ti ti-click"></i> <span>${klik ? klik + ' item di-klik' : 'Item yang di-klik belum dipilih'}</span></span>`;
  const menu = [
    `<button type="button" class="rc-act rb-buka" data-id="${id}"><i class="ti ti-folder-open"></i><span>Buka sesi</span></button>`,
    ...b.actions.filter(x => x.includes('record-link-chip')),
    ...b.actions.filter(x => !/record-link-chip|riwayat-peek-btn|gabung-pilih-btn/.test(x))
  ].join('');
  return `<div class="riwayat-card riwayat-baris rd" data-id="${id}" tabindex="0" role="article" aria-label="Sesi ${S.escapeHtmlAttr(s.nama_rs || '')} — Enter untuk buka">
    <div class="rb-row">
      <div class="rd-cek">${S.centangGabung(s, b.itemCount, namaSesiInternal(s))}</div>
      <div class="rb-rs" title="${tip}"><div class="rb-nama">${nama}</div><div class="rb-sub">${sub} ${chipKlik}</div></div>
      <div class="rd-barang"><button type="button" class="rd-isi" aria-expanded="false" title="${S.escapeHtmlAttr(isi)}">${b.itemCount} produk${isi ? ' · ' + S.escapeHtmlAttr(isi) : ''}</button></div>
      <div class="rb-nilai">${nilai}</div>
      <div class="rd-status">${roStatusHtml(s.id, s.hasil_order, true)}</div>
      <div class="rd-menu-wrap">
        <button type="button" class="rd-titik" aria-haspopup="menu" aria-expanded="false" aria-label="Menu sesi" title="Menu sesi"><i class="ti ti-dots"></i></button>
        <div class="rd-menu" role="menu">${menu}</div>
      </div>
    </div>
    <div class="riwayat-peek${b.isEkat ? ' ek-on' : ''}" data-id="${id}" data-loaded="0" style="display:none"></div>
  </div>`;
}

// Hanya satu isi terbuka di daftar default. paksa: true = buka, false = tutup.
function bukaIsiRiwayat(card, tokens, paksa) {
  const box = card.querySelector('.riwayat-peek');
  const buka = paksa ?? box.style.display === 'none';
  if (buka) S.riwayatList.querySelectorAll('.riwayat-card.rd.buka').forEach(c => { if (c !== card) bukaIsiRiwayat(c, tokens, false); });
  box.style.display = buka ? 'block' : 'none';
  card.classList.toggle('buka', buka);
  card.querySelector('.rd-isi').setAttribute('aria-expanded', String(buka));
  if (buka) S.riwayatBuka = card.dataset.id;
  else if (S.riwayatBuka === card.dataset.id) S.riwayatBuka = null;
  if (buka && box.dataset.loaded !== '1' && box.dataset.loading !== '1') {
    box.dataset.loading = '1';
    loadRiwayatPeek(card.dataset.id, box, tokens).finally(() => { delete box.dataset.loading; });
  }
}

// Tutup menu status dan menu ⋯ (semua baris).
function tutupMenuRiwayat() {
  document.querySelectorAll('.riwayat-card.ro-open').forEach(c => c.classList.remove('ro-open'));
  document.querySelectorAll('.riwayat-card.rd-menu-open').forEach(c => {
    c.classList.remove('rd-menu-open');
    c.querySelector('.rd-titik').setAttribute('aria-expanded', 'false');
  });
}

// Satu sesi = satu baris (mode pencarian). Semua aksi lama ada di panel "Lihat isi" (.rb-detail).
function renderRiwayatBaris(s, tokens, minta, barang) {
  const berjalan = s.status === 'berjalan';
  const b = riwayatBagian(s);
  const re = frasaRe(tokens);
  const isi = s.isi || [];
  const petaIsi = new Map(isi.map(i => [i.kode_produk, { nama: i.nama_produk, qty: i.qty }]));
  const entri = gabungBarang(minta, barang, petaIsi, re);
  const e = entri[0];
  let tengah, qty = null;
  if (e) {
    qty = e.qty;
    const nama = e.nama ? riwayatHl(e.nama, tokens) : '';
    const kode = e.kode && e.nama !== e.kode && re && re.test(e.kode) ? `<span class="rb-kode">${riwayatHl(e.kode, tokens)}</span> ` : '';
    tengah = (e.diminta ? `<span class="rb-muted">Diminta:</span> ${riwayatHl(e.diminta, tokens)}${nama ? ' → ' : ''}` : '') + kode + nama
      + (entri.length > 1 ? ` <span class="rb-muted">+${entri.length - 1}</span>` : '');
  } else {
    // Cocok di nama RS / PIC / sales / keyword saja: tampilkan cuplikan isi.
    tengah = `<span class="rb-muted">${isi.length ? S.escapeHtmlAttr(isi[0].nama_produk || isi[0].kode_produk) + (isi.length > 1 ? ` +${isi.length - 1}` : '') : 'Belum ada produk'}</span>`;
  }
  const dariIsi = isi.reduce((a, i) => a + (Number(i.harga_ekat) || 0) * (Number(i.qty) || 0), 0);
  const rec = b.latest && b.latest.grand_total != null ? Number(b.latest.grand_total) : null;
  const nilai = rec != null ? S.rupiah(rec)
    : dariIsi ? `<span title="Dihitung dari isi sesi (belum ada Record)">${S.rupiah(dariIsi)}</span>` : '—';
  const d = berjalan ? null : tanggalLokal((b.latest && b.latest.tanggal) || s.updated_at);
  const sub = [
    s.nama_sales ? riwayatHl(s.nama_sales, tokens) : '',
    d ? d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '',
    s.pic_marsup && re && re.test(s.pic_marsup) ? 'PIC ' + riwayatHl(s.pic_marsup, tokens) : '',
    !berjalan && b.perluRecord ? '<span class="rb-warn">Belum di-Record</span>' : '',
    !berjalan && b.sumberGabung ? '<span>Digabung</span>' : ''
  ].filter(Boolean).join(' · ');
  const nama = riwayatHl(s.nama_rs || 'Tanpa nama RS', tokens) + (s.label ? ' · ' + riwayatHl(s.label, tokens) : '');
  const id = S.escapeHtmlAttr(s.id);
  const tombol = berjalan
    ? `<button type="button" class="rc-act rb-buka" data-id="${id}">Buka</button>`
    : `<button type="button" class="rc-act riwayat-peek-btn" data-id="${id}"><i class="ti ti-eye"></i><span>Lihat isi</span></button>`;
  const detail = berjalan ? '' : `<div class="rb-detail">
      <div class="rb-detail-head"><span class="rc-sub"><span><i class="ti ti-user"></i>${b.picSafe}</span><span><i class="ti ti-users"></i>${b.salesSafe}</span></span>${roStatusHtml(s.id, s.hasil_order)}</div>
      <div class="rc-stats">${b.stats}</div>
      <div class="rc-actions"><button type="button" class="rc-act rb-buka" data-id="${id}"><i class="ti ti-folder-open"></i><span>Buka sesi</span></button>${b.actions.filter(x => !x.includes('riwayat-peek-btn')).join('')}</div>
    </div>
    <div class="riwayat-peek${b.isEkat ? ' ek-on' : ''}" data-id="${id}" data-loaded="0" style="display:none"></div>`;
  return `<div class="riwayat-card riwayat-baris" data-id="${id}" tabindex="0" role="article" aria-label="Sesi ${S.escapeHtmlAttr(s.nama_rs || '')} — Enter untuk buka">
    <div class="rb-row">
      <div class="rb-rs"><div class="rb-nama">${nama}</div><div class="rb-sub">${sub}</div></div>
      <div class="rb-barang">${tengah}</div>
      <div class="rb-qty">${qty != null ? '×' + S.escapeHtmlAttr(qty) : '—'}</div>
      <div class="rb-nilai">${nilai}</div>
      <div class="rb-status">${berjalan ? '<span class="rb-dot rb-jalan">Berjalan</span>' : rbStatusHtml(s.hasil_order)}</div>
      <div class="rb-aksi">${tombol}</div>
    </div>
    ${detail}
  </div>`;
}

// ===== Riwayat: pencarian per BARANG + peek isi =====
// Sumber data item ada dua, dan dua-duanya dicari:
//  - konversi_item      : snapshot yang beneran di-Record (ada harga + REV)
//  - sesi_konversi_item : isi clipboard sesinya (fallback buat sesi yang
//                         di-Selesaikan tanpa Record)
// Tanpa migration/RPC baru — cuma PostgREST ilike per token (AND antar
// token, tiap token cocok ke kode ATAU nama).
function riwayatTokens(term) {
  return String(term || '')
    .split(/\s+/)
    .map(t => t.replace(/[,()*%\\"']/g, '').trim())
    .filter(Boolean)
    .slice(0, 6);
}
function riwayatHl(text, tokens) {
  return pecahSorot(text, tokens).map((part, i) => (i % 2 ? `<mark class="riwayat-hl">${S.escapeHtmlAttr(part)}</mark>` : S.escapeHtmlAttr(part))).join('');
}
// Copy isi konversi ke clipboard sebagai TSV → tinggal Ctrl+V di Google Sheets/Excel
// (tiap kolom masuk sel sendiri). Angka mentah tanpa titik ribuan biar kebaca
// sebagai angka di Sheet; tab/newline di teks dibuang biar kolom gak geser.
// Dipakai juga sama modal Riwayat Konversi (dictionary.js) lewat S.copyItemsToSheet.
async function copyItemsToSheet(items, btn) {
  if (!items || !items.length) { S.showToast('Gak ada item buat dicopy', 'error'); return; }
  // Gerbang brand yang sama dengan Export/Record (brand-sesi.js): isi yang disalin dibaca dari server (bukan dari layar), jadi bisa
  // memuat produk yang tidak terlihat. Brand dibaca ULANG; tidak terbaca = tidak disalin; campur brand = tanya sekali. Item tanpa
  // tipe (baris konversi_item) diperlakukan sebagai Instrumen/Set (ketat).
  {
    const dasar = items.map(i => ({ kode_produk: i.kode, nama_produk: i.nama, tipe: i.tipe }));
    try { await S.segarkanBrand(dasar.filter(kenaDikotomi).map(i => i.kode_produk)); } catch (_) { /* tetap tidak diketahui -> diblokir */ }
    const a = analisisBrand({ items: dasar, brandOf: (k) => S.brandTahu(k) });
    if (!a.ok) {
      S.showToast('Copy dibatalkan: brand belum bisa dipastikan', 'error', { detail: `Belum terbaca dari server: ${a.tidakDiketahui.slice(0, 5).join(', ')}. Coba lagi sebentar.` });
      return;
    }
    if (a.campur) {
      const lanjut = await S.showConfirmModal({ title: 'Ada brand lain di isi yang disalin', text: teksPopupCampur(a, { label: 'Copy' }), okText: 'Lanjut Copy', cancelText: 'Batal', danger: true, multiline: true });
      if (!lanjut) return;
    }
  }
  const clean = (v) => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
  const num = (v) => (v != null && v !== '' && !isNaN(Number(v))) ? String(Number(v)) : '';
  const withKlik = items.some(i => typeof i.klik === 'boolean');
  // Kolom Link: isinya URL e-Katalog kalau ada, kalau gak ada diisi catatannya
  // (lihat linkInfoFromProduk). Cuma muncul di mode e-Katalog — di mode Swasta
  // link memang gak relevan (sama kayak Export Excel).
  const withLink = !S.modeSwastaOutput && items.some(i => i.link || i.linkNote);
  const lines = [['Kode', 'Produk', 'Qty', 'Harga', 'Subtotal'].concat(withLink ? ['Link'] : []).concat(withKlik ? ['Klik e-Kat', 'Qty Klik'] : []).join('\t')];
  items.forEach(i => {
    const sub = (i.harga != null && i.qty != null) ? Number(i.harga) * Number(i.qty) : null;
    lines.push([clean(i.kode), clean(i.nama), num(i.qty), num(i.harga), num(sub)].concat(withLink ? [clean(i.link || i.linkNote || '')] : []).concat(withKlik ? [i.klik ? 'Ya' : '', i.klik ? num(i.klikQty) : ''] : []).join('\t'));
  });
  const text = lines.join('\n');
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      ok = document.execCommand('copy'); ta.remove();
    } catch (__) { ok = false; }
  }
  if (!ok) { S.showToast('Gagal copy — browser nolak akses clipboard', 'error'); return; }
  S.showToast(`${items.length} produk dicopy — tinggal paste di Sheet`, 'success');
  if (btn) {
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="ti ti-check"></i><span>Tercopy</span>';
    setTimeout(() => { btn.innerHTML = orig; }, 1600);
  }
}
S.copyItemsToSheet = copyItemsToSheet;

// Info link e-Katalog per produk buat kolom "Link" di Copy ke Sheet — logikanya
// sama persis kayak badge e-Katalog di kartu produk (katalogBadgeHtml):
//  - link bersih                          -> URL-nya
//  - link ada catatan / bukan URL         -> isi catatannya (belum firm)
//  - kosong + status INAPROC "Disetujui"  -> "Disetujui, bisa dibuatkan link e-Kat"
//  - kosong lainnya                       -> "Belum ada link"
function linkInfoFromProduk(p) {
  const L = S.parseLinkV6(p && p.link_v6);
  if (L.state === 'bersih') return { link: L.url, note: '' };
  if (L.state === 'catatan' || L.state === 'invalid') return { link: null, note: L.catatan };
  return { link: null, note: (p && p.status_inaproc === 'Disetujui') ? 'Disetujui, bisa dibuatkan link e-Kat' : 'Belum ada link' };
}

// Lengkapi item[].link + item[].linkNote buat Copy ke Sheet. Snapshot Record
// (konversi_item) dan item sesi gak nyimpen status INAPROC, jadi semuanya diambil
// dari katalog `produk` per kode_produk (batch 80, hasilnya di-cache di
// S.linkCache). Aman dipanggil berkali-kali (idempotent, cuma fetch kode yang belum
// ada di cache) — dipakai juga buat prefetch pas isi dibuka, biar pas klik Copy
// datanya udah siap. Mode Swasta: dilewati (kolom Link gak dipakai).
// Throw kalau fetch gagal; pemanggil sebaiknya tetap lanjut copy tanpa link.
async function attachLinks(items) {
  if (!items || !items.length || S.modeSwastaOutput) return items;
  const miss = [...new Set(items.filter(i => i && i.kode && i.link === undefined).map(i => i.kode))]
    .filter(k => !S.linkCache.has(k));
  let failed = false;
  for (let n = 0; n < miss.length; n += 80) {
    const chunk = miss.slice(n, n + 80);
    const inList = chunk.map(k => `"${String(k).replace(/"/g, '')}"`).join(',');
    const base = `produk?kode_produk=in.(${encodeURIComponent(inList)})&select=kode_produk,link_v6`;
    try {
      // status_inaproc dicoba dulu (buat catatan "Disetujui…"); kalau kolom itu gak bisa
      // di-select langsung dari tabel produk, ulang tanpa dia biar link tetap kebawa.
      let res = await S.sesiFetch(base + ',status_inaproc');
      if (!res.ok) res = await S.sesiFetch(base);
      if (!res.ok) { failed = true; continue; }
      (await res.json()).forEach(p => S.linkCache.set(p.kode_produk, linkInfoFromProduk(p)));
      chunk.forEach(k => { if (!S.linkCache.has(k)) S.linkCache.set(k, { link: null, note: '' }); }); // kode gak ada di katalog
    } catch (_) { failed = true; }
  }
  items.forEach(i => {
    if (i && i.link === undefined && S.linkCache.has(i.kode)) {
      const c = S.linkCache.get(i.kode);
      i.link = c.link; i.linkNote = c.note;
    }
  });
  if (failed) throw new Error('Gagal memuat link e-Katalog');
  return items;
}
S.attachLinks = attachLinks;

function riwayatRp(n) { return n != null && n !== '' ? Number(n).toLocaleString('id-ID') : '-'; }

async function fetchRiwayatItemMatches(tokens) {
  const out = new Map(); // String(sesiId) -> [{kode,nama,qty,harga,revisi,src}]
  if (!tokens.length) return { map: out, capped: false };
  const LIMIT = 800;
  const cond = 'and=' + encodeURIComponent('(' + tokens.map(t => `or(kode_produk.ilike.*${t}*,nama_produk.ilike.*${t}*)`).join(',') + ')');
  const [recRes, sesiRes] = await Promise.allSettled([
    S.sesiFetch(`konversi_item?${cond}&select=kode_produk,nama_produk,qty,harga,konversi_record!inner(sesi_id,revisi)&limit=${LIMIT}`),
    S.sesiFetch(`${S.SESI_ITEM_TABLE}?${cond}&select=sesi_id,kode_produk,nama_produk,qty,harga_ekat&limit=${LIMIT}`)
  ]);
  let capped = false, okCount = 0;
  const put = (sesiId, m) => {
    if (sesiId == null) return;
    const k = String(sesiId);
    const arr = out.get(k) || [];
    const ex = arr.find(x => x.kode === m.kode);
    if (!ex) { arr.push(m); }
    else if (m.src === 'record' && (ex.src !== 'record' || (m.revisi || 0) > (ex.revisi || 0))) { Object.assign(ex, m); }
    out.set(k, arr);
  };
  if (recRes.status === 'fulfilled' && recRes.value.ok) {
    okCount++;
    const rows = await recRes.value.json();
    if (rows.length >= LIMIT) capped = true;
    rows.forEach(r => {
      const rec = r.konversi_record || {};
      put(rec.sesi_id, { kode: r.kode_produk, nama: r.nama_produk, qty: r.qty, harga: r.harga, revisi: rec.revisi || 0, src: 'record' });
    });
  } else console.warn('Riwayat: cari barang di konversi_item gagal', recRes.reason || recRes.value);
  if (sesiRes.status === 'fulfilled' && sesiRes.value.ok) {
    okCount++;
    const rows = await sesiRes.value.json();
    if (rows.length >= LIMIT) capped = true;
    rows.forEach(r => put(r.sesi_id, { kode: r.kode_produk, nama: r.nama_produk, qty: r.qty, harga: r.harga_ekat, revisi: null, src: 'sesi' }));
  } else console.warn('Riwayat: cari barang di sesi item gagal', sesiRes.reason || sesiRes.value);
  if (!okCount) throw new Error('Gagal mencari barang di riwayat (cek koneksi / akses tabel konversi_item).');
  return { map: out, capped };
}

async function fetchPermintaanMatches(tokens) {
  if (!tokens.length) return { map: new Map(), capped: false };
  let res = await S.sesiFetch(queryPermintaan(tokens));
  // Relasi tautan produk tidak bisa di-embed: cari teksnya saja (tanpa "→ produk").
  if (!res.ok) res = await S.sesiFetch(queryPermintaan(tokens, { tautan: false }));
  if (!res.ok) throw new Error('Gagal mencari di Permintaan RS.');
  const rows = await res.json();
  return { map: kelompokkanPermintaan(rows), capped: rows.length >= BATAS_PERMINTAAN };
}

// Isi konversi satu sesi, dimuat lazy pas "Lihat isi konversi" diklik.
// Prioritas: record TERBARU (ada harga + REV); kalau gak ada record / item-nya
// kosong, fallback ke isi clipboard sesi (qty aja, harga = harga_ekat).
async function loadRiwayatPeek(sesiId, box, tokens) {
  const daftar = !!box.closest('.riwayat-card.rd'); // daftar default punya kepala panel + baris total sendiri
  box.innerHTML = '<div style="padding:8px;color:var(--text-muted);font-size:11.5px"><i class="ti ti-loader-2"></i> Memuat isi…</div>';
  try {
    const idSafe = encodeURIComponent(sesiId);
    let items = [], head = '', headDaftar = '';
    const recRes = await S.sesiFetch(`konversi_record?sesi_id=eq.${idSafe}&select=revisi,tanggal,grand_total,konversi_item(kode_produk,nama_produk,qty,harga)&order=revisi.desc,created_at.desc&limit=1`);
    if (recRes.ok) {
      const rec = (await recRes.json())[0];
      if (rec && (rec.konversi_item || []).length) {
        items = rec.konversi_item.map(i => ({ kode: i.kode_produk, nama: i.nama_produk, qty: i.qty, harga: i.harga }));
        head = `REV${rec.revisi || 0}${rec.tanggal ? ' · ' + S.escapeHtmlAttr(rec.tanggal) : ''} (record terbaru)`;
        const tgl = tanggalLokal(rec.tanggal);
        headDaftar = `REV${rec.revisi || 0}${tgl ? ' · ' + tgl.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : ''} · record terbaru`;
      }
    }
    if (!items.length) {
      const sRes = await S.sesiFetch(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${idSafe}&select=kode_produk,nama_produk,qty,harga_ekat,tipe&order=nama_produk.asc`);
      if (!sRes.ok) throw new Error('Gagal memuat isi sesi.');
      items = (await sRes.json()).map(i => ({ kode: i.kode_produk, nama: i.nama_produk, qty: i.qty, harga: i.harga_ekat, tipe: i.tipe }));
      head = 'Isi clipboard sesi (belum ada Record tersimpan)';
      headDaftar = 'Isi clipboard sesi · belum ada Record';
    }
    if (!items.length) { box.innerHTML = '<div style="padding:8px;color:var(--text-muted);font-size:11.5px">Sesi ini gak punya item tersimpan.</div>'; box.dataset.loaded = '1'; return; }
    const total = items.reduce((a, i) => a + ((i.harga != null && i.qty != null) ? Number(i.harga) * Number(i.qty) : 0), 0);
    attachLinks(items).catch(() => {}); // prefetch link e-Katalog biar Copy ke Sheet langsung jalan
    const isHit = (i) => tokens.length && tokens.every(t => (`${i.kode || ''} ${i.nama || ''}`).toLowerCase().includes(t.toLowerCase()));
    const rowsHtml = items.map((i, ix) => `<tr class="${isHit(i) ? 'hit' : ''}" data-i="${ix}" data-kode="${S.escapeHtmlAttr(i.kode || '')}" data-qty="${i.qty ?? ''}" data-q="${S.escapeHtmlAttr(`${i.kode || ''} ${i.nama || ''}`.toLowerCase())}">
        <td class="ek-col"><input type="checkbox" class="ek-cb" ${i.kode ? '' : 'disabled'} aria-label="Di-klik di e-Kat"/></td>
        <td class="kode">${riwayatHl(i.kode, tokens)}</td><td>${riwayatHl(i.nama, tokens)}</td>
        <td class="num">${i.qty ?? '-'}</td>
        <td class="ek-col ek-qty-col"><input type="number" min="1" step="1" inputmode="numeric" class="ek-qty" disabled aria-label="Qty yang di-klik di e-Kat" title="Qty yang beneran di-klik di e-Kat (default = qty konversi)"/></td>
        <td class="num">${riwayatRp(i.harga)}</td>
        <td class="num">${(i.harga != null && i.qty != null) ? riwayatRp(Number(i.harga) * Number(i.qty)) : '-'}</td></tr>`).join('');
    const latest = daftar ? riwayatLatestRecord(ekatRow(sesiId) || {}) : null;
    const link = latest && latest.link && S.isSafeHttpUrl(latest.link) ? latest.link : '';
    const copyBtn = '<button type="button" class="rc-act riwayat-peek-copy" title="Copy tabel ini (sesuai filter) — tinggal paste di Google Sheets"><i class="ti ti-table-export"></i><span>Copy ke Sheet</span></button>';
    const info = daftar
      ? `<span>${headDaftar}${latest && String(latest.sumber || '').startsWith('auto') ? ' · otomatis' : ''}</span>`
      : `<span>${head} · <b style="color:var(--text)">${items.length}</b> produk${total ? ' · ' + riwayatRp(total) : ''}</span>`;
    const bukaBtns = daftar ? `<button type="button" class="rc-act rd-buka"><i class="ti ti-folder-open"></i><span>Buka sesi</span></button>${link ? `<a class="rc-act rd-file" href="${S.escapeHtmlAttr(link)}" target="_blank" rel="noopener"><i class="ti ti-external-link"></i><span>Buka file</span></a>` : ''}` : '';
    const kaki = daftar ? `<tfoot><tr><td class="ek-col"></td><td></td><td>Total · ${items.length} produk</td><td class="num">${riwayatRp(items.reduce((a, i) => a + (Number(i.qty) || 0), 0))}</td><td class="ek-col ek-qty-col"></td><td></td><td class="num">${total ? riwayatRp(total) : '-'}</td></tr></tfoot>` : '';
    box.innerHTML = `<div class="riwayat-peek-head">
        ${info}
        <span class="riwayat-peek-tools">
          <span class="ek-tools"><span class="ek-count"></span><button type="button" class="rc-act ek-all"><i class="ti ti-checks"></i><span>Semua item</span></button><button type="button" class="rc-act ek-none"><i class="ti ti-square-off"></i><span>Kosongkan</span></button></span>
          ${items.length > 6 ? '<input type="text" class="riwayat-peek-filter" placeholder="Filter isi…" autocomplete="off"/>' : ''}
          ${bukaBtns}${copyBtn}
        </span>
      </div>
      <div class="riwayat-peek-wrap"><table><thead><tr><th class="ek-col" title="Di-klik di e-Kat">e-Kat</th><th>Kode</th><th>Produk</th><th class="num">Qty</th><th class="ek-col ek-qty-col" title="Qty yang di-klik di e-Kat (bisa beda dari qty konversi)">Qty Klik</th><th class="num">Harga</th><th class="num">Subtotal</th></tr></thead><tbody>${rowsHtml}</tbody>${kaki}</table></div>`;
    box.querySelector('.rd-buka')?.addEventListener('click', () => openSesi(sesiId));
    const f = box.querySelector('.riwayat-peek-filter');
    if (f) f.addEventListener('input', () => {
      const q = f.value.trim().toLowerCase();
      box.querySelectorAll('tbody tr').forEach(tr => { tr.style.display = !q || tr.dataset.q.includes(q) ? '' : 'none'; });
    });
    // Copy = baris yang lagi kelihatan (ikut filter isi), bukan selalu semua.
    box.querySelector('.riwayat-peek-copy').addEventListener('click', async (e) => {
      e.stopPropagation();
      const vis = [...box.querySelectorAll('tbody tr')].filter(tr => tr.style.display !== 'none').map(tr => items[Number(tr.dataset.i)]);
      const ekOn = box.classList.contains('ek-on');
      const sel = ekatSelected(sesiId);
      const btn = e.currentTarget;
      const rows = ekOn ? vis.map(i => ({ ...i, klik: sel.has(i.kode), klikQty: sel.has(i.kode) ? ekatQtyFor(sesiId, i.kode, i.qty) : null })) : vis;
      try { await attachLinks(rows); } catch (_) { S.showToast('Link e-Katalog gagal dimuat — di-copy tanpa kolom Link', 'error'); }
      copyItemsToSheet(rows, btn);
    });
    // Checklist "di-klik di e-Kat" — simpen otomatis tiap centang berubah.
    const cardEl = box.closest('.riwayat-card');
    box.addEventListener('change', (e) => {
      const qi = e.target.closest && e.target.closest('.ek-qty');
      if (qi) { setKlikEkatQty(sesiId, qi.closest('tr').dataset.kode, qi.value, cardEl); return; }
      const cb = e.target.closest && e.target.closest('.ek-cb');
      if (!cb) return;
      toggleKlikEkat(sesiId, cb.closest('tr').dataset.kode, cb.checked, cardEl);
    });
    box.querySelector('.ek-all').addEventListener('click', () => setKlikEkatAll(sesiId, items.map(i => i.kode).filter(Boolean), cardEl));
    box.querySelector('.ek-none').addEventListener('click', () => setKlikEkatAll(sesiId, [], cardEl));
    if (cardEl) refreshEkatUI(cardEl);
    box.dataset.loaded = '1';
  } catch (err) {
    box.innerHTML = `<div style="padding:8px;color:var(--danger);font-size:11.5px">${S.escapeHtmlAttr(err.message)}</div>`;
  }
}

// ===== Item yang di-klik di e-Kat =====
// Konversi bisa di-klik SEMUA itemnya atau cuma sebagian, jadi disimpen per item:
// sesi_konversi.klik_ekat_items = jsonb array kode_produk (bukan per-revisi, biar
// tetap nempel walau ada REV baru). Autosave tiap centang, debounce 350ms.
function ekatRow(sesiId) { return (S.riwayatDataCache || []).find(x => String(x.id) === String(sesiId)); }
function ekatSelected(sesiId) {
  const row = ekatRow(sesiId);
  return new Set(row && Array.isArray(row.klik_ekat_items) ? row.klik_ekat_items : []);
}
// Qty yang beneran di-klik per item: sesi_konversi.klik_ekat_qty = jsonb {kode: qty}.
// Cuma disimpen kalau BEDA dari qty konversi; gak ada entri = di-klik sebanyak qty konversi.
function ekatQtyMap(sesiId) {
  const row = ekatRow(sesiId);
  const m = row && row.klik_ekat_qty;
  return (m && typeof m === 'object' && !Array.isArray(m)) ? { ...m } : {};
}
function ekatQtyFor(sesiId, kode, defaultQty) {
  const v = ekatQtyMap(sesiId)[kode];
  return (v != null && Number(v) > 0) ? Number(v) : (defaultQty != null ? Number(defaultQty) : null);
}
function refreshEkatUI(card) {
  if (!card) return;
  const id = card.dataset.id;
  const sel = ekatSelected(id);
  const isEkat = (card.querySelector('.ro-status')?.dataset.value || '') === 'klik_ekat';
  const box = card.querySelector('.riwayat-peek');
  let total = 0;
  if (box) {
    box.classList.toggle('ek-on', isEkat);
    box.querySelectorAll('tbody tr').forEach(tr => {
      total++;
      const on = sel.has(tr.dataset.kode);
      tr.classList.toggle('ek-yes', on && isEkat);
      const cb = tr.querySelector('.ek-cb'); if (cb) cb.checked = on;
      const qi = tr.querySelector('.ek-qty');
      if (qi) {
        qi.disabled = !on;
        if (on) {
          if (document.activeElement !== qi) qi.value = ekatQtyFor(id, tr.dataset.kode, tr.dataset.qty === '' ? null : tr.dataset.qty) ?? '';
          const def = tr.dataset.qty === '' ? null : Number(tr.dataset.qty);
          qi.classList.toggle('diff', def != null && Number(qi.value) !== def);
        } else { qi.value = ''; qi.classList.remove('diff'); }
      }
    });
    const cnt = box.querySelector('.ek-count');
    if (cnt) cnt.textContent = `${sel.size}/${total} di-klik`;
  }
  const chip = card.querySelector('.rc-klik');
  if (chip) {
    chip.hidden = !isEkat;
    chip.classList.toggle('empty', sel.size === 0);
    chip.querySelector('span').textContent = sel.size === 0 ? 'Item yang di-klik belum dipilih'
      : (total && sel.size === total) ? `Semua ${total} item di-klik` : `${sel.size}${total ? ' dari ' + total : ''} item di-klik`;
  }
}
const ekatTimers = {};
function persistKlikEkat(sesiId, card) {
  clearTimeout(ekatTimers[sesiId]);
  ekatTimers[sesiId] = setTimeout(async () => {
    const row = ekatRow(sesiId);
    if (!row) return;
    const arr = Array.isArray(row.klik_ekat_items) ? row.klik_ekat_items : [];
    const qmap = ekatQtyMap(sesiId);
    const body = { klik_ekat_items: arr };
    // Kolom klik_ekat_qty baru dikirim kalau memang ada isinya (atau perlu dikosongin),
    // jadi centang biasa tetap jalan walau migration kolom barunya belum dijalankan.
    if (Object.keys(qmap).length || (row._klikSavedQty && Object.keys(row._klikSavedQty).length)) body.klik_ekat_qty = qmap;
    try {
      const res = await S.sesiFetch(`${S.SESI_TABLE}?id=eq.${encodeURIComponent(sesiId)}`, {
        method: 'PATCH', body: JSON.stringify(body)
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw Object.assign(new Error(e.message || e.hint || ('HTTP ' + res.status)), { code: e.code });
      }
      row._klikSaved = arr.slice();
      row._klikSavedQty = { ...qmap };
    } catch (err) {
      console.error('Simpan klik_ekat_items gagal:', err);
      row.klik_ekat_items = Array.isArray(row._klikSaved) ? row._klikSaved.slice() : [];
      row.klik_ekat_qty = { ...(row._klikSavedQty || {}) };
      refreshEkatUI(card);
      renderRiwayatSummary(S.riwayatDataCache);
      const missingCol = err.code === 'PGRST204' || err.code === '42703' || /klik_ekat_(items|qty)/i.test(err.message);
      if (missingCol) S.showToast('Item yang di-klik belum bisa disimpan', 'error', { detail: 'Kolom klik_ekat_items/klik_ekat_qty belum ada di sesi_konversi. Jalankan migration SQL terbaru.' });
      else S.showToast('Gagal menyimpan item yang di-klik', 'error', { detail: err.message });
    }
  }, 350);
}
function toggleKlikEkat(sesiId, kode, checked, card) {
  const row = ekatRow(sesiId); if (!row || !kode) return;
  if (!Array.isArray(row._klikSaved)) row._klikSaved = Array.isArray(row.klik_ekat_items) ? row.klik_ekat_items.slice() : [];
  if (!row._klikSavedQty) row._klikSavedQty = { ...ekatQtyMap(sesiId) };
  const set = ekatSelected(sesiId);
  if (checked) set.add(kode); else { set.delete(kode); const qm = ekatQtyMap(sesiId); delete qm[kode]; row.klik_ekat_qty = qm; }
  row.klik_ekat_items = [...set];
  refreshEkatUI(card); renderRiwayatSummary(S.riwayatDataCache);
  persistKlikEkat(sesiId, card);
}
function setKlikEkatAll(sesiId, kodes, card) {
  const row = ekatRow(sesiId); if (!row) return;
  if (!Array.isArray(row._klikSaved)) row._klikSaved = Array.isArray(row.klik_ekat_items) ? row.klik_ekat_items.slice() : [];
  if (!row._klikSavedQty) row._klikSavedQty = { ...ekatQtyMap(sesiId) };
  row.klik_ekat_items = [...new Set(kodes)];
  const keep = new Set(row.klik_ekat_items), qm = ekatQtyMap(sesiId);
  Object.keys(qm).forEach(k => { if (!keep.has(k)) delete qm[k]; });
  row.klik_ekat_qty = qm;
  refreshEkatUI(card); renderRiwayatSummary(S.riwayatDataCache);
  persistKlikEkat(sesiId, card);
}
// Tambah/cabut banyak kode sekaligus (dipakai shift-select.js) — lewat setKlikEkatAll biar
// bersih-bersih qty override + autosave-nya tetap satu jalur.
function setKlikEkatMany(sesiId, kodes, on, card) {
  const cur = ekatSelected(sesiId);
  kodes.forEach(k => { if (on) cur.add(k); else cur.delete(k); });
  setKlikEkatAll(sesiId, [...cur], card);
}
S.setKlikEkatMany = setKlikEkatMany;
// Edit qty yang di-klik untuk satu item (event 'change' = Enter/blur). Angka kosong/<1
// dianggap batal -> balik ke nilai sebelumnya. Sama dengan qty konversi -> override dihapus.
function setKlikEkatQty(sesiId, kode, raw, card) {
  const row = ekatRow(sesiId); if (!row || !kode) return;
  const tr = card && [...card.querySelectorAll('.riwayat-peek tbody tr')].find(t => t.dataset.kode === kode);
  const n = Math.floor(Number(raw));
  if (!raw || !isFinite(n) || n < 1) { refreshEkatUI(card); return; }
  if (!Array.isArray(row._klikSaved)) row._klikSaved = Array.isArray(row.klik_ekat_items) ? row.klik_ekat_items.slice() : [];
  if (!row._klikSavedQty) row._klikSavedQty = { ...ekatQtyMap(sesiId) };
  const def = tr && tr.dataset.qty !== '' ? Number(tr.dataset.qty) : null;
  const qm = ekatQtyMap(sesiId);
  if (def != null && n === def) delete qm[kode]; else qm[kode] = n;
  row.klik_ekat_qty = qm;
  refreshEkatUI(card);
  persistKlikEkat(sesiId, card);
}

// Nulis hasil_order ke server. Optimistic UI — pill udah berubah duluan — kalau
// gagal dibalikin ke value lama. Alasan gagal SEKARANG ditampilin (toast +
// console), bukan "PATCH gagal" doang, biar kelihatan kalau penyebabnya kolom
// hasil_order belum ada di sesi_konversi / kena CHECK constraint / RLS.
// updated_at SENGAJA gak ikut di-PATCH: itu jam "Selesai … lalu" + urutan
// daftar; ganti feedback sales gak boleh ngubah kapan sesi selesai.
async function persistHasilOrder(sesiId, value, root) {
  const prev = root.dataset.value || '';
  const next = value || '';
  if (next === prev) return;
  roApplyState(root, next);
  const cardEl = root.closest('.riwayat-card');
  root.classList.add('busy');
  try {
    const res = await S.sesiFetch(`${S.SESI_TABLE}?id=eq.${encodeURIComponent(sesiId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ hasil_order: next || null })
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      const err = new Error(e.message || e.hint || ('HTTP ' + res.status));
      err.code = e.code;
      throw err;
    }
    const row = (S.riwayatDataCache || []).find(x => String(x.id) === String(sesiId));
    if (row) { row.hasil_order = next || null; renderRiwayatSummary(S.riwayatDataCache); }
    if (cardEl) {
      refreshEkatUI(cardEl);
      // Pilih "Klik e-Kat" → langsung buka isi konversi biar bisa centang item mana aja yang di-klik.
      if (next === 'klik_ekat') {
        const box = cardEl.querySelector('.riwayat-peek');
        if (box && box.style.display === 'none') {
          if (cardEl.classList.contains('rd')) bukaIsiRiwayat(cardEl, [], true);
          else cardEl.querySelector('.riwayat-peek-btn')?.click();
        }
      }
    }
  } catch (err) {
    roApplyState(root, prev);
    if (cardEl) refreshEkatUI(cardEl);
    console.error('Simpan hasil_order gagal:', err);
    const missingCol = err.code === 'PGRST204' || err.code === '42703' || /hasil_order/i.test(err.message);
    const badValue = err.code === '23514';
    S.showToast(
      missingCol ? 'Kolom hasil_order belum ada di sesi_konversi — jalankan migration SQL-nya dulu'
      : badValue ? 'Nilai hasil_order ditolak constraint database — jalankan migration SQL terbaru (jadi_sph / klik_ekat)'
      : `Gagal simpan hasil order: ${err.message}`, 'error');
  } finally {
    root.classList.remove('busy');
  }
}
// Satu listener global buat nutup menu status pas klik di luar.
S.onGlobal(document, 'click', () => tutupMenuRiwayat());

// Filter periode "Riwayat" — dihitung di client (bukan RPC baru), karena
// sesi_konversi.updated_at sudah cukup buat semua opsi di bawah dan gak ada
// query berat yang perlu didorong ke server. 'bulanini'/'bulanlalu' beneran
// kalender (bukan rolling N hari), beda dari leaderboard dashboard yang
// masih pakai p_days rolling (lihat daysToRiwayatPeriodKey di dashboard/index.js
// buat pemetaan pas datang dari sana).
function riwayatPeriodRange(key) {
  const now = new Date();
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  if (key === '7hari') {
    const start = new Date(now); start.setDate(start.getDate() - 6);
    return { start: startOfDay(start), end: endOfDay(now) };
  }
  if (key === '30hari') {
    const start = new Date(now); start.setDate(start.getDate() - 29);
    return { start: startOfDay(start), end: endOfDay(now) };
  }
  if (key === '90hari') {
    const start = new Date(now); start.setDate(start.getDate() - 89);
    return { start: startOfDay(start), end: endOfDay(now) };
  }
  if (key === 'bulanini') {
    return { start: startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)), end: endOfDay(now) };
  }
  if (key === 'bulanlalu') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: startOfDay(start), end: endOfDay(end) };
  }
  return null; // 'semua' atau value gak dikenal
}

// Populate dropdown Sales dari nilai nama_sales yang beneran ada di
// sesi_konversi selesai — nama_sales itu free-text (ketikan manual di form,
// bukan FK ke tabel `sales`), jadi dropdown-nya diisi dari distinct value
// yang sudah kepakai, bukan dari daftar master. Dipanggil sekali (guard via
// dataset.loaded) tiap kali tab Riwayat pertama kali dibuka.
function normalizeSalesKey(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}
// Alias buat typo/ejaan beda yang orangnya sama (bukan cuma beda huruf besar/kecil).
// Format: kunci kanonik (lowercase) -> daftar ejaan lain (lowercase).
// Tambah baris baru di sini kalau ada sales lain yang ejaannya kebelah.
const SALES_ALIASES = {
  freddy: ['fredy'],
};
const SALES_ALIAS_LOOKUP = {};
for (const [canon, alts] of Object.entries(SALES_ALIASES)) {
  for (const a of alts) SALES_ALIAS_LOOKUP[a] = canon;
}
function canonicalSalesKey(s) {
  const k = normalizeSalesKey(s);
  return SALES_ALIAS_LOOKUP[k] || k;
}
function salesVariants(key) {
  return [key, ...(SALES_ALIASES[key] || [])];
}
// Escape wildcard ilike PostgREST (* % _ \) biar nama dicocokkan apa adanya,
// tapi tetap case-insensitive.
function salesIlikePattern(key) {
  return key.replace(/[\\%_*]/g, '\\$&');
}
async function loadRiwayatSalesOptions() {
  if (!S.riwayatSalesFilter || S.riwayatSalesFilter.dataset.loaded === '1') return;
  try {
    const res = await S.sesiFetch(`${S.SESI_TABLE}?select=nama_sales&status=eq.selesai&nama_sales=not.is.null`);
    if (!res.ok) return;
    const rows = await res.json();
    // Gabung ejaan yang beda cuma huruf besar/kecil (mis. "Bidang" / "BIDANG" /
    // "bidang") jadi SATU opsi. value = kunci ternormalisasi (lowercase + spasi
    // dirapikan), label = ejaan yang paling sering dipakai.
    const groups = new Map(); // key -> Map(ejaan -> jumlah)
    for (const r of rows) {
      const raw = (r.nama_sales || '').trim().replace(/\s+/g, ' ');
      if (!raw) continue;
      const key = canonicalSalesKey(raw);
      if (!groups.has(key)) groups.set(key, new Map());
      const spell = groups.get(key);
      spell.set(raw, (spell.get(raw) || 0) + 1);
    }
    const opts = [...groups.entries()].map(([key, spell]) => {
      const label = [...spell.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'))[0][0];
      return { key, label };
    }).sort((a, b) => a.label.localeCompare(b.label, 'id', { sensitivity: 'base' }));
    const prevVal = S.riwayatSalesFilter.value;
    S.riwayatSalesFilter.innerHTML = '<option value="">Semua Sales</option>'
      + opts.map(o => `<option value="${S.escapeHtmlAttr(o.key)}">${S.escapeHtmlAttr(o.label)}</option>`).join('');
    if (prevVal) S.riwayatSalesFilter.value = canonicalSalesKey(prevVal);
    S.riwayatSalesFilter.dataset.loaded = '1';
  } catch (e) { console.warn('Gagal memuat daftar sales buat filter Riwayat:', e); }
}

// Titipan filter dari Dashboard (leaderboard sales, lihat
// RIWAYAT_PENDING_FILTER_KEY di app/pages/dashboard/index.js) — key sengaja
// disamain string-nya persis di kedua file. Dibaca sekali tiap tab Riwayat
// dibuka lalu langsung dihapus, biar buka tab Riwayat manual berikutnya gak
// ketiban filter basi dari kunjungan dashboard yang lama.
const RIWAYAT_PENDING_FILTER_KEY = 'pnm_riwayat_pending_filter';
function applyPendingRiwayatFilter() {
  let pending = null;
  try {
    const raw = sessionStorage.getItem(RIWAYAT_PENDING_FILTER_KEY);
    if (!raw) return;
    sessionStorage.removeItem(RIWAYAT_PENDING_FILTER_KEY);
    pending = JSON.parse(raw);
  } catch (e) { return; }
  if (!pending) return;
  if (typeof pending.sales === 'string' && S.riwayatSalesFilter) S.riwayatSalesFilter.value = canonicalSalesKey(pending.sales);
  if (typeof pending.period === 'string' && S.riwayatPeriodFilter) S.riwayatPeriodFilter.value = pending.period;
}

// Rekap ringkas buat baris hasil Riwayat yang lagi ditampilin (bukan query
// agregat terpisah ke server — dihitung dari `data` yang sama yang sudah
// kefetch buat render kartu, jadi zero cost tambahan). Sengaja pisah
// "jadi order" dari "total nilai tercatat": grand_total record ada di
// SEMUA sesi yang pernah di-Record, gak peduli hasil_order-nya apa (masih
// nunggu feedback sales, jadi order, atau enggak) — nyampur semuanya jadi
// satu angka "total" bakal kebaca kayak omzet padahal sebagian besar masih
// potensi/belum pasti. Ditampilin kepisah biar gak nyesatin.
function riwayatLatestRecord(s) {
  const records = s.konversi_record || [];
  return records.length ? records.reduce((a, b) => (b.revisi > a.revisi ? b : a)) : null;
}
function renderRiwayatSummary(data) {
  if (!S.riwayatSummary) return;
  S.riwayatSummary.classList.toggle('cari', !!S.riwayatCari);
  if (S.riwayatCari) {
    // Saat mencari, kartu statistik disembunyikan; sisakan hitungan + pelepas filter status.
    const { persis, mirip, capped } = S.riwayatCari, sf = S.riwayatStatusFilter;
    S.riwayatSummary.innerHTML = `${sf ? `<span class="rsum-note"><i class="ti ti-filter"></i>Difilter: <b>${RIWAYAT_STATUS_LABEL[sf]}</b><button type="button" class="rsum-clear" data-rfilter="">Hapus filter</button></span>` : ''}
      <span class="rb-hitung">${persis} persis · ${mirip} mirip${capped ? ' · mungkin belum lengkap, persempit kata kunci' : ''}</span>`;
    S.riwayatSummary.style.display = 'flex';
    return;
  }
  // Baris yang ditampilin dipaginasi (RIWAYAT_PAGE_SIZE per halaman), tapi ringkasan harus ngitung SEMUA sesi yang cocok
  // filter (S.riwayatSummaryAll, query ringan terpisah). Data cache (yang bisa di-edit user:
  // status / centang e-Kat) menimpa baris yang sama biar perubahan tetap kerasa langsung.
  if (Array.isArray(S.riwayatSummaryAll) && S.riwayatSummaryAll.length >= data.length) {
    const live = new Map(data.map(x => [String(x.id), x]));
    data = S.riwayatSummaryAll.map(x => live.get(String(x.id)) || x);
  }
  if (!data.length && !S.riwayatStatusFilter) { S.riwayatSummary.style.display = 'none'; S.riwayatSummary.innerHTML = ''; return; }
  const f = S.riwayatStatusFilter;
  let sphCount = 0, sphDigabung = 0, sphValue = 0, ekatCount = 0, ekatItems = 0, nungguCount = 0, totalRecorded = 0, recordedCount = 0;
  data.forEach(s => {
    const latest = riwayatLatestRecord(s);
    const val = (latest && latest.grand_total != null) ? Number(latest.grand_total) : null;
    // Nilai tercatat ngikutin filter status yang aktif (chip lain tetap ngitung semua, biar bisa diklik buat pindah filter).
    if (val != null && riwayatStatusMatch(s)) { totalRecorded += val; recordedCount++; }
    if (s.hasil_order === 'jadi_sph') { sphCount++; if (val != null) sphValue += val; if ((S.riwayatGabungan?.asSumber || new Map()).has(String(s.id))) sphDigabung++; }
    else if (s.hasil_order === 'klik_ekat') { ekatCount++; if (Array.isArray(s.klik_ekat_items)) ekatItems += s.klik_ekat_items.length; }
    else if (!s.hasil_order) nungguCount++;
  });
  const chip = (key, label, n, tip) => `<button type="button" class="rsum-chip${f === key ? ' active' : ''}" data-rfilter="${key}" aria-pressed="${f === key}" title="${S.escapeHtmlAttr(tip)}">${label} <b>${n}</b></button>`;
  const tipSph = ['Filter: jadi SPH', sphValue ? `Nilai ${S.rupiah(Math.round(sphValue))}` : '', sphDigabung ? `${sphDigabung} sesi isinya sudah digabung ke SPH sesi lain` : ''].filter(Boolean).join(' · ');
  // Nilai per status dipisah dari total: grand_total ada di SEMUA sesi yang pernah di-Record apa pun statusnya.
  S.riwayatSummary.innerHTML = `
    <div class="rsum-chips" role="group" aria-label="Filter status">
      ${chip('', 'Semua', data.length, 'Tampilkan semua status')}
      ${chip('menunggu', 'Menunggu', nungguCount, 'Filter: menunggu feedback sales')}
      ${chip('jadi_sph', 'Jadi SPH', sphCount, tipSph)}
      ${chip('klik_ekat', 'Klik e-Kat', ekatCount, `Filter: klik e-Kat · ${ekatItems} item di-klik`)}
    </div>
    <span class="rsum-nilai">Tercatat${f ? ` (${RIWAYAT_STATUS_LABEL[f]})` : ''} <b>${S.rupiah(Math.round(totalRecorded))}</b> · ${recordedCount} sesi ada record</span>
    ${S.riwayatBarangNote || ''}
  `;
  S.riwayatSummary.style.display = 'flex';
}

const RIWAYAT_PAGE_SIZE = 20;
// Filter status dari klik tile ringkasan: '' (semua) | 'menunggu' | 'jadi_sph' | 'klik_ekat'.
// 'menunggu' = hasil_order NULL (sama persis dengan cara tile Menunggu ngitung).
S.riwayatStatusFilter = '';
const RIWAYAT_STATUS_LABEL = { menunggu: 'Menunggu', jadi_sph: 'Jadi SPH', klik_ekat: 'Klik e-Kat' };
function riwayatStatusMatch(row) {
  const f = S.riwayatStatusFilter;
  if (!f) return true;
  return f === 'menunggu' ? !row.hasil_order : row.hasil_order === f;
}
function renderRiwayatPager(total, rowsOnPage) {
  let el = document.getElementById('riwayat-pager');
  if (!el) {
    el = document.createElement('div');
    el.id = 'riwayat-pager';
    el.className = 'riwayat-pager';
    S.riwayatList.insertAdjacentElement('afterend', el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-page]');
      if (!b || b.disabled) return;
      S.riwayatPage = Number(b.dataset.page);
      S.riwayatFocusFirst = true;
      S.riwayatList.scrollIntoView({ block: 'start', behavior: 'smooth' });
      loadRiwayatList(true);
    });
  }
  const cur = S.riwayatPage;
  const known = total != null;
  const pages = known ? Math.max(1, Math.ceil(total / RIWAYAT_PAGE_SIZE)) : null;
  const hasNext = known ? cur < pages - 1 : rowsOnPage === RIWAYAT_PAGE_SIZE;
  if (cur === 0 && !hasNext) { el.style.display = 'none'; el.innerHTML = ''; return; }
  const btn = (label, page, opts = {}) =>
    `<button type="button" class="rp-btn${opts.active ? ' active' : ''}" data-page="${page}"${opts.disabled ? ' disabled' : ''}${opts.active ? ' aria-current="page"' : ''}>${label}</button>`;
  let html = btn('<i class="ti ti-chevron-left"></i> Sebelumnya', cur - 1, { disabled: cur === 0 });
  if (known) {
    const set = new Set([0, pages - 1, cur - 1, cur, cur + 1]);
    let prev = -1;
    [...set].filter(n => n >= 0 && n < pages).sort((a, b) => a - b).forEach(n => {
      if (prev !== -1 && n - prev > 1) html += '<span class="rp-gap">…</span>';
      html += btn(n + 1, n, { active: n === cur });
      prev = n;
    });
  } else {
    html += `<span class="rp-gap">Hal. ${cur + 1}</span>`;
  }
  html += btn('Berikutnya <i class="ti ti-chevron-right"></i>', cur + 1, { disabled: !hasNext });
  if (known) {
    const from = cur * RIWAYAT_PAGE_SIZE + 1, to = cur * RIWAYAT_PAGE_SIZE + rowsOnPage;
    html += `<span class="rp-info">${from}–${to} dari ${total} sesi · ← → ganti halaman · j/k pindah baris · / cari</span>`;
  }
  el.innerHTML = html;
  el.style.display = 'flex';
}
S.riwayatPage = 0;
// keepPage === true -> tetap di halaman sekarang (pindah halaman / refresh realtime).
// Pemanggilan lain (ganti filter, search, tombol refresh, listener event) balik ke halaman 1.
async function loadRiwayatList(keepPage) {
  if (keepPage !== true) { S.riwayatPage = 0; S.riwayatBuka = null; }
  const pager0 = document.getElementById('riwayat-pager');
  if (pager0) pager0.style.display = 'none';
  S.riwayatListLoading.style.display = 'block';
  S.riwayatListError.style.display = 'none';
  S.riwayatListEmpty.style.display = 'none';
  S.riwayatList.innerHTML = '';
  S.riwayatCari = null;
  // Baris filter ada di atas daftar: biarkan tampil selama memuat, sembunyikan hanya saat ganti mode (cari <-> status).
  const panel = document.getElementById('panel-body-riwayat');
  const adaKata = !!S.riwayatSearchInput?.value.trim();
  if (S.riwayatSummary && panel?.classList.contains('ada-kata') !== adaKata) S.riwayatSummary.style.display = 'none';
  panel?.classList.toggle('ada-kata', adaKata);
  // "Cari di" tersembunyi saat kotak cari kosong: kembalikan ke Semua supaya tidak ada pilihan tersembunyi yang tertinggal.
  if (!adaKata && S.riwayatScopeVal && S.riwayatScopeVal !== 'semua') S.riwayatScope.querySelector('[data-scope="semua"]').click();
  try {
    // Search: scope "transaksi" = header sesi (nama RS/PIC/Sales, perilaku lama),
    // "barang" = isi konversi (kode/nama produk), "semua" = gabungan (OR).
    const term = S.riwayatSearchInput ? S.riwayatSearchInput.value.trim() : '';
    const scope = S.riwayatScopeVal || 'semua';
    const tokens = riwayatTokens(term);
    let searchFilter = '';
    let itemMatches = new Map(), itemCapped = false;
    let mintaMatches = new Map(), mintaCapped = false;
    if (term) {
      const orParts = [];
      if (scope === 'semua' || scope === 'transaksi') {
        const esc = term.replace(/[,()]/g, ' ').trim();
        const e = encodeURIComponent(esc);
        orParts.push(`nama_rs.ilike.*${e}*`, `pic_marsup.ilike.*${e}*`, `nama_sales.ilike.*${e}*`, `label.ilike.*${e}*`);
      }
      const ids = new Set();
      if (scope === 'semua' || scope === 'permintaan') {
        try {
          const r = await fetchPermintaanMatches(tokens);
          mintaMatches = r.map; mintaCapped = r.capped;
          mintaMatches.forEach((_, k) => ids.add(k));
        } catch (e) {
          if (scope === 'permintaan') throw e;
          console.warn(e); // scope Semua: sumber lain tetap jalan
        }
      }
      if (scope === 'semua' || scope === 'barang') {
        const r = await fetchRiwayatItemMatches(tokens);
        itemMatches = r.map; itemCapped = r.capped;
        itemMatches.forEach((_, k) => ids.add(k));
      }
      const idAman = [...ids].filter(k => /^[\w-]+$/.test(k));
      if (idAman.length > 150) mintaCapped = true;
      if (idAman.length) orParts.push(`id.in.(${idAman.slice(0, 150).join(',')})`);
      // Scope "barang" tanpa hasil → paksa kosong (jangan jatuh ke semua sesi).
      searchFilter = orParts.length ? `&or=(${orParts.join(',')})` : '&id=eq.-1';
    }
    const salesVal = S.riwayatSalesFilter ? S.riwayatSalesFilter.value : '';
    // ilike (bukan eq) supaya "Bidang"/"BIDANG"/"bidang" dianggap sales yang sama.
    let salesFilter = '';
    if (salesVal) {
      const variants = salesVariants(canonicalSalesKey(salesVal));
      salesFilter = variants.length === 1
        ? `&nama_sales=ilike.${encodeURIComponent(salesIlikePattern(variants[0]))}`
        : `&and=(${encodeURIComponent(`or(${variants.map(v => `nama_sales.ilike.${salesIlikePattern(v)}`).join(',')})`)})`;
    }
    const periodVal = S.riwayatPeriodFilter ? S.riwayatPeriodFilter.value : '';
    const range = riwayatPeriodRange(periodVal);
    const dateFilter = range ? `&updated_at=gte.${range.start.toISOString()}&updated_at=lte.${range.end.toISOString()}` : '';
    const sf = S.riwayatStatusFilter;
    const statusFilter = sf === 'menunggu' ? '&hasil_order=is.null'
      : (sf && RIWAYAT_STATUS_LABEL[sf]) ? `&hasil_order=eq.${sf}` : '';
    const anyFilterActive = !!(term || salesVal || range || sf);
    const re = term ? frasaRe(tokens) : null;
    document.getElementById('panel-body-riwayat')?.classList.toggle('mencari', !!re);
    if (re) {
      await tampilRiwayatCari({ term, tokens, re, filter: searchFilter + salesFilter + dateFilter, itemMatches, mintaMatches, capped: itemCapped || mintaCapped });
      return;
    }
    // Kolom konversi_record.sumber (migration-auto-record.sql) belum tentu sudah ada: kalau belum, muat ulang tanpa itu
    // supaya Riwayat TIDAK ikut rusak gara-gara fitur Record otomatis.
    const res = await ambilRiwayat(`status=eq.selesai${searchFilter}${salesFilter}${dateFilter}${statusFilter}&order=updated_at.desc&limit=${RIWAYAT_PAGE_SIZE}&offset=${S.riwayatPage * RIWAYAT_PAGE_SIZE}`, `,isi:${S.SESI_ITEM_TABLE}(qty,harga_ekat)`);
    const data = await res.json();
    // Query ringan buat ringkasan: semua sesi yang cocok filter, tanpa limit 100.
    S.riwayatSummaryAll = null;
    {
      try {
        const all = [];
        for (let off = 0; off < 10000; off += 1000) {
          const r2 = await S.sesiFetch(`${S.SESI_TABLE}?status=eq.selesai${searchFilter}${salesFilter}${dateFilter}&select=id,hasil_order,klik_ekat_items,konversi_record(grand_total,revisi)&order=updated_at.desc&limit=1000&offset=${off}`);
          if (!r2.ok) throw new Error('summary fetch gagal');
          const part = await r2.json();
          all.push(...part);
          if (part.length < 1000) break;
        }
        S.riwayatSummaryAll = all;
      } catch (e) { console.warn('Ringkasan semua sesi gagal, fallback ke halaman ini aja:', e); }
    }
    if (data.length === 0 && S.riwayatPage > 0) { S.riwayatPage = 0; return await loadRiwayatList(true); }
    if (data.length === 0) {
      S.riwayatListEmpty.querySelector('p').innerHTML = anyFilterActive
        ? `Gak ada riwayat yang cocok dengan filter ini${term ? ` ("${term.replace(/</g, '&lt;')}")` : ''}${sf ? ` · status ${RIWAYAT_STATUS_LABEL[sf] || ''}` : ''}.`
        : 'Belum ada sesi yang selesai.<br>Sesi yang di-Record atau di-Selesaikan bakal muncul di sini.';
      S.riwayatListEmpty.style.display = 'block';
      S.riwayatDataCache = [];
      renderRiwayatSummary([]); // tile tetap tampil (kalau ada data ringkasan) biar filter status bisa dilepas
      return;
    }
    S.riwayatDataCache = data;
    S.riwayatBarangNote = '';
    if (mintaMatches.size) {
      const semua = new Set((S.riwayatSummaryAll || data).map(sx => String(sx.id)));
      const n = [...mintaMatches.keys()].filter(k => semua.has(k)).length;
      S.riwayatBarangNote = `<div class="rsum-note"><i class="ti ti-clipboard-text"></i>Kata itu diminta RS di <b>${n}</b> sesi${mintaCapped ? ' · mungkin belum lengkap, persempit kata kunci' : ''}</div>`;
    }
    if (itemMatches.size) {
      const allIds = new Set((S.riwayatSummaryAll || data).map(sx => String(sx.id)));
      const shown = [...itemMatches.keys()].filter(k => allIds.has(String(k)));
      const totalQty = shown.reduce((a, k) => a + itemMatches.get(String(k)).reduce((b, m) => b + (Number(m.qty) || 0), 0), 0);
      S.riwayatBarangNote += `<div class="rsum-note"><i class="ti ti-package"></i>Barang cocok muncul di <b>${shown.length}</b> sesi · total qty <b>${totalQty}</b>${itemCapped ? ' <span title="Hasil pencarian barang dibatasi 800 baris per sumber">· mungkin belum lengkap, persempit kata kunci</span>' : ''}</div>`;
    }
    await muatPetaGabungan();
    const grup = [];
    data.forEach(sx => {
      const judul = kelompokWaktu(sx.updated_at);
      if (!grup.length || grup[grup.length - 1].judul !== judul) grup.push({ judul, isi: [] });
      grup[grup.length - 1].isi.push(sx);
    });
    S.riwayatList.innerHTML = grup.map(g => `<div class="rb-grup rd-grup"><div class="rb-judul">${g.judul}</div>${g.isi.map(renderRiwayatDaftar).join('')}</div>`).join('');
    renderRiwayatSummary(data);
    renderRiwayatPager(S.riwayatSummaryAll ? S.riwayatSummaryAll.filter(riwayatStatusMatch).length : null, data.length);
    pasangAksiRiwayat(tokens);
    const terbuka = S.riwayatBuka && [...S.riwayatList.querySelectorAll('.riwayat-card.rd')].find(c => c.dataset.id === S.riwayatBuka);
    if (terbuka) bukaIsiRiwayat(terbuka, tokens, true); // muat ulang di halaman yang sama: isi tetap terbuka
  } catch (err) {
    S.renderListError(S.riwayatListError, err.message, loadRiwayatList);
    S.riwayatListError.style.display = 'block';
  } finally {
    S.riwayatListLoading.style.display = 'none';
  }
}

// Sesi lengkap untuk kartu/baris. extra = kolom embed tambahan.
async function ambilRiwayat(filter, extra = '') {
  const q = (recCols) => `${S.SESI_TABLE}?${filter}&select=*,${S.SESI_ITEM_TABLE}(count),contoh:${S.SESI_ITEM_TABLE}(nama_produk),konversi_record(${recCols}),sph_records(count)${extra}&contoh.limit=3`;
  let res = await S.sesiFetch(q('id,grand_total,kategori,revisi,link,synced_to_sheet,sumber,tanggal'));
  if (!res.ok) {
    const probe = await res.clone().json().catch(() => ({}));
    if (/sumber/i.test(probe.message || '')) res = await S.sesiFetch(q('id,grand_total,kategori,revisi,link,synced_to_sheet,tanggal'));
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || errData.hint || 'Gagal memuat riwayat (cek relasi konversi_record.sesi_id → sesi_konversi.id di Supabase).');
  }
  return res;
}

// Mode pencarian: kelompok "Persis" di atas, "Hasil mirip" (bisa dibuka-tutup) di bawah.
// Sesi selesai dipaginasi (persis dulu); sesi berjalan tampil di halaman pertama.
async function tampilRiwayatCari({ term, tokens, re, filter, itemMatches, mintaMatches, capped }) {
  const r0 = await S.sesiFetch(`${S.SESI_TABLE}?status=in.(berjalan,selesai)${filter}&select=id,status,hasil_order,nama_rs,pic_marsup,nama_sales,label&order=updated_at.desc&limit=1000`);
  if (!r0.ok) throw new Error('Gagal mencari sesi.');
  const semua = await r0.json();
  const cocok = (...v) => v.some(x => re.test(String(x || '')));
  const isPersis = (x) => {
    const id = String(x.id);
    return cocok(x.nama_rs, x.pic_marsup, x.nama_sales, x.label)
      || (mintaMatches.get(id) || []).some(m => cocok(m.teks))
      || (itemMatches.get(id) || []).some(m => cocok(m.kode, m.nama));
  };
  const sf = S.riwayatStatusFilter;
  // Filter status hanya berlaku untuk sesi selesai; saat aktif, yang berjalan disembunyikan.
  const lolos = semua.filter(x => (x.status === 'berjalan' ? !sf : riwayatStatusMatch(x)));
  const persis = lolos.filter(isPersis);
  const persisId = new Set(persis.map(x => String(x.id)));
  const mirip = lolos.filter(x => !persisId.has(String(x.id)));
  const buka = S.riwayatMirip && S.riwayatMirip.term === term ? S.riwayatMirip.buka : !persis.length;
  const tampil = buka ? persis.concat(mirip) : persis;
  const selesai = tampil.filter(x => x.status === 'selesai');
  if (S.riwayatPage * RIWAYAT_PAGE_SIZE >= selesai.length) S.riwayatPage = 0;
  const halaman = selesai.slice(S.riwayatPage * RIWAYAT_PAGE_SIZE, (S.riwayatPage + 1) * RIWAYAT_PAGE_SIZE);
  const jalan = S.riwayatPage === 0 ? tampil.filter(x => x.status === 'berjalan').slice(0, 50) : [];
  const ids = halaman.concat(jalan).map(x => x.id);
  let data = [];
  if (ids.length) {
    const res = await ambilRiwayat(`id=in.(${ids.join(',')})&order=updated_at.desc`, `,isi:${S.SESI_ITEM_TABLE}(kode_produk,nama_produk,qty,harga_ekat)`);
    data = await res.json();
    await muatPetaGabungan();
  }
  S.riwayatCari = { persis: persis.length, mirip: mirip.length, capped: capped || semua.length >= 1000 };
  S.riwayatDataCache = data.filter(x => x.status === 'selesai');
  S.riwayatSummaryAll = null;
  renderRiwayatSummary(S.riwayatDataCache);
  if (!lolos.length) {
    S.riwayatListEmpty.querySelector('p').textContent = `Gak ada riwayat yang cocok dengan "${term}"${sf ? ` · status ${RIWAYAT_STATUS_LABEL[sf] || ''}` : ''}.`;
    S.riwayatListEmpty.style.display = 'block';
    return;
  }
  const baris = (x) => renderRiwayatBaris(x, tokens, mintaMatches.get(String(x.id)), itemMatches.get(String(x.id)));
  const grup = (judul, isiGrup) => (isiGrup.length ? `<div class="rb-grup"><div class="rb-judul">${judul}</div>${isiGrup.map(baris).join('')}</div>` : '');
  // Sesi berjalan dulu, lalu selesai.
  const urut = data.slice().sort((a, b) => (b.status === 'berjalan') - (a.status === 'berjalan'));
  const q = S.escapeHtmlAttr(term);
  let html = grup(`Persis “${q}”`, urut.filter(x => persisId.has(String(x.id))));
  if (mirip.length) {
    html += `<div class="rb-mirip-head"><b>Hasil mirip (${mirip.length})</b><span>${persis.length ? `kata cocok, tapi bukan sebagai frasa “${q}”` : `tidak ada yang persis “${q}”`}</span>
      <button type="button" class="rb-toggle" aria-expanded="${buka}">${buka ? 'Sembunyikan' : 'Tampilkan'}</button></div>`;
    if (buka) {
      const m = urut.filter(x => !persisId.has(String(x.id)));
      const nJalan = mirip.filter(x => x.status === 'berjalan').length;
      html += grup(`Masih berjalan · ${nJalan}`, m.filter(x => x.status === 'berjalan'))
        + grup(`Selesai · ${mirip.length - nJalan}`, m.filter(x => x.status === 'selesai'));
    }
  }
  S.riwayatList.innerHTML = html;
  renderRiwayatPager(selesai.length, halaman.length);
  S.riwayatList.querySelector('.rb-toggle')?.addEventListener('click', () => {
    S.riwayatMirip = { term, buka: !buka };
    loadRiwayatList();
  });
  pasangAksiRiwayat(tokens);
}

// Listener untuk semua kartu/baris di #riwayat-list (dipanggil setiap habis render).
function pasangAksiRiwayat(tokens) {
  S.riwayatList.querySelectorAll('.riwayat-peek-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const box = btn.closest('.riwayat-card').querySelector('.riwayat-peek');
      const open = box.style.display !== 'none';
      box.style.display = open ? 'none' : 'block';
      btn.closest('.riwayat-card').classList.toggle('buka', !open);
      btn.classList.toggle('on', !open);
      btn.querySelector('i').className = open ? 'ti ti-eye' : 'ti ti-eye-off';
      btn.querySelector('span').textContent = open ? 'Lihat isi' : 'Tutup isi';
      if (!open && box.dataset.loaded !== '1') loadRiwayatPeek(btn.dataset.id, box, tokens);
    });
  });
  S.riwayatList.querySelectorAll('.riwayat-peek, .riwayat-match-strip').forEach(el => {
    el.addEventListener('click', (e) => e.stopPropagation());
  });
  S.riwayatList.querySelectorAll('.ro-status').forEach(root => {
    const card = root.closest('.riwayat-card');
    root.addEventListener('click', (e) => e.stopPropagation());
    root.querySelector('.ro-pill').addEventListener('click', () => {
      const wasOpen = card.classList.contains('ro-open');
      tutupMenuRiwayat();
      if (!wasOpen) {
        card.classList.add('ro-open');
        // dipicu keyboard (detail 0) -> fokus ke item aktif biar bisa langsung panah + Enter
        setTimeout(() => (root.querySelector('.ro-item.active') || root.querySelector('.ro-item'))?.focus(), 0);
      }
    });
    root.addEventListener('keydown', (e) => {
      if (!card.classList.contains('ro-open')) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const its = [...root.querySelectorAll('.ro-item')];
      const i = its.indexOf(document.activeElement);
      const n = e.key === 'ArrowDown' ? Math.min(i + 1, its.length - 1) : Math.max(i - 1, 0);
      e.preventDefault();
      its[i < 0 ? 0 : n]?.focus();
    });
    root.querySelectorAll('.ro-item').forEach(it => it.addEventListener('click', () => {
      card.classList.remove('ro-open');
      persistHasilOrder(root.dataset.id, it.dataset.v, root);
    }));
  });
  S.riwayatList.querySelectorAll('.riwayat-card').forEach(card => {
    // Klik di panel detail tidak membuka sesi.
    // Daftar default: klik baris = buka/tutup isi. Hasil pencarian: klik = buka sesi.
    card.addEventListener('click', (e) => {
      if (!card.classList.contains('rd')) { if (!e.target.closest('.rb-detail')) openSesi(card.dataset.id); return; }
      if (!e.target.closest('.riwayat-peek, .rd-menu-wrap, input, a, button:not(.rd-isi)')) bukaIsiRiwayat(card, tokens);
    });
    card.addEventListener('keydown', (e) => {
      if (e.target !== card || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      openSesi(card.dataset.id);
    });
  });
  S.riwayatList.querySelectorAll('.rd-menu-wrap').forEach(wrap => {
    const card = wrap.closest('.riwayat-card'), titik = wrap.querySelector('.rd-titik'), menu = wrap.querySelector('.rd-menu');
    const items = () => [...menu.querySelectorAll('.rc-act')];
    items().forEach(it => it.setAttribute('role', 'menuitem'));
    wrap.addEventListener('click', (e) => e.stopPropagation());
    // Capture: tombol aksi memanggil stopPropagation sendiri. Aksi yang punya status "sedang proses": menu tetap terbuka.
    wrap.addEventListener('click', (e) => {
      const it = e.target.closest('.rc-act');
      if (it && !it.matches('.riwayat-qrec-btn, .riwayat-sheet-btn, .riwayat-record-btn')) tutupMenuRiwayat();
    }, true);
    titik.addEventListener('click', (e) => {
      const buka = !card.classList.contains('rd-menu-open');
      tutupMenuRiwayat();
      if (!buka) return;
      card.classList.add('rd-menu-open');
      titik.setAttribute('aria-expanded', 'true');
      menu.scrollIntoView({ block: 'nearest' });
      if (e.detail === 0) items()[0]?.focus(); // dibuka lewat keyboard
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const its = items(), i = its.indexOf(document.activeElement);
      its[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), its.length - 1)]?.focus();
    });
    wrap.addEventListener('focusout', (e) => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) tutupMenuRiwayat(); });
  });
  // Setelah pindah halaman lewat pager/keyboard: fokus ke kartu pertama (bukan cuma scroll).
  if (S.riwayatFocusFirst) {
    S.riwayatFocusFirst = false;
    S.riwayatList.querySelector('.riwayat-card')?.focus({ preventScroll: true });
  }
  S.riwayatList.querySelectorAll('.rb-buka').forEach(b => {
    b.addEventListener('click', (e) => { e.stopPropagation(); openSesi(b.dataset.id); });
  });
  // Dulu inline onclick="event.stopPropagation()" di linkChip -- tanpa ini klik "Buka file"
  // bakal ikut buka kartu sesi (bubbling ke card.addEventListener('click', openSesi) di atas).
  S.riwayatList.querySelectorAll('.record-link-chip').forEach(a => {
    a.addEventListener('click', (e) => e.stopPropagation());
  });
  // Buka & Record: buka sesi lewat openSesi() yang sudah ada (PIC terisi dari
  // sesi.pic_marsup, kategori & total dihitung computeKonversiSummary() dari
  // isi clipboard), lalu langsung buka modal Record. Sisanya (catatan, link
  // Drive, sync Sheet) lewat alur normal. Status sesi sudah 'selesai', PATCH
  // 'selesai' lagi saat Record submit itu aman (idempoten).
  S.riwayatList.querySelectorAll('.riwayat-record-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      btn.disabled = true;
      try {
        await openSesi(id);
        if (S.currentSesiId === id) openRecordModal(); // gagal buka sesi -> openSesi sudah kasih pesan error
      } finally { btn.disabled = false; }
    });
  });
  // Record cepat / kirim ke Sheet tanpa modal (auto-record.js) — 2026-10-13.
  S.riwayatList.querySelectorAll('.riwayat-qrec-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const withSheet = btn.dataset.sheet === '1';
      const restore = S.btnBusy(btn, withSheet ? 'Mengirim ke Sheet…' : 'Menyimpan Record…');
      if (withSheet) S.showToast('Mengirim ke Sheet… (bisa beberapa detik)');
      try {
        const { sheetError } = await S.quickRecord(btn.dataset.id, { sheet: withSheet });
        if (sheetError) S.showToast('Record tersimpan, tapi Sheet gagal', 'warning', { detail: sheetError });
        else S.showToast(withSheet ? 'Record tersimpan dan terkirim ke Sheet' : 'Record tersimpan');
        loadRiwayatList(true);
        if (S.loadTodoInbox) S.loadTodoInbox(true);
      } catch (err) { if (err && err.kode === 'dibatalkan') S.showToast('Record dibatalkan'); else S.showToast('Gagal Record: ' + err.message, 'error'); restore(); }
    });
  });
  S.riwayatList.querySelectorAll('.riwayat-sheet-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const restore = S.btnBusy(btn, 'Mengirim ke Sheet…');
      S.showToast('Mengirim ke Sheet… (bisa beberapa detik)');
      try {
        await S.sendRecordToSheetById(btn.dataset.rec);
        S.showToast('Terkirim ke Sheet ✓');
        loadRiwayatList(true);
        if (S.loadTodoInbox) S.loadTodoInbox(true);
      } catch (err) { S.showToast('Gagal kirim ke Sheet: ' + err.message, 'error'); restore(); }
    });
  });
  S.riwayatList.querySelectorAll('.sph-riwayat-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.openSphRiwayatModal(btn.dataset.id, btn.dataset.nama);
    });
  });
  // Hapus riwayat (bersih-bersih sesi tes/junk) — 2026-10-16. Konfirmasi + cascade ada di deleteSesi().
  S.riwayatList.querySelectorAll('.riwayat-del-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteSesi(btn.dataset.id, btn.dataset.nama, btn);
    });
  });
  S.riwayatList.querySelectorAll('.konversi-riwayat-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.openKonversiRiwayatModal(btn.dataset.id, btn.dataset.nama);
    });
  });
}

// Klik tile ringkasan = filter status (klik lagi / klik tile Sesi / "Hapus filter" = lepas).
// Delegasi di container karena innerHTML tile di-render ulang tiap kali.
// ===== Keyboard (shared/shortcuts.js) =====
// Definisi kombinasi/deskripsi/ruang lingkup ada di registry shared/shortcuts.js (id "konv.*"); di sini cuma handler.
// Handler yang return false = "bukan urusan saya": event dilepas lewat, jadi mis. "/" di tab yang gak punya
// kolom cari tetap jatuh ke pencarian sidebar (nav.js). Alt+Shift+M (Sesi Baru) masih dipasang di clipboard.js; panah/Enter/Esc di kolom
// Cari Produk di search.js (keduanya `external` di registry). Record/Hapus/Logout SENGAJA tanpa pintasan. Selesaikan Sesi (Alt+Shift+S) & Keluar dari Sesi (Alt+Shift+L) cuma mengklik tombolnya, jadi dialog konfirmasi Selesaikan Sesi tetap muncul.
// Dulu tab Riwayat punya listener bubble sendiri (window.__konvRiwayatKeydown) yang kalah dari nav.js untuk "/";
// sekarang semuanya lewat engine (fase capture). Pelepasnya didaftarkan ke _globalOffs -> ikut lepas di unmount().
const KONV_FOCUS_BY_TAB = {
  cari: 'search-input', riwayat: 'riwayat-search-input', converter: 'conv-input',
  setcari: 'setcari-paste-input', dictionary: 'dict-search-input',
};
// Elemen yang punya semantik panah sendiri: panah di sini BUKAN pindah halaman Riwayat.
const KONV_OWN_ARROWS = '[role="separator"],[role="slider"],[role="radiogroup"],[role="tablist"],[role="listbox"],[role="menu"],input[type="radio"],input[type="range"],#clip-resize-handle';
const konvShown = (el) => !!el && el.offsetParent !== null;

// Daftar yang bisa dijelajahi dengan j/k. closest = selektor kartu/baris untuk mencari posisi fokus sekarang.
function konvListCfg() {
  switch (activeSubTab) {
    case 'sesi':
      return { items: () => (S.sesiList ? [...S.sesiList.querySelectorAll('.sesi-card')] : []), closest: '.sesi-card' };
    case 'riwayat':
      return { items: () => (S.riwayatList ? [...S.riwayatList.querySelectorAll('.riwayat-card')] : []), closest: '.riwayat-card' };
    case 'project': {
      const root = document.getElementById('prj-root');
      // Di tampilan detail project tidak ada daftar kartu -> j/k dilepas.
      return { items: () => (root && !root.querySelector('.prj-detail') ? [...root.querySelectorAll('.prj-card')] : []), closest: '.prj-card' };
    }
    case 'dictionary':
      return { items: () => [...document.querySelectorAll('#dict-table-body tr')], closest: 'tr' };
    case 'converter':
      // Hanya baris yang cocok ke katalog (yang punya kotak centang aktif).
      return { items: () => (S.convResultsEl ? [...S.convResultsEl.querySelectorAll('.conv-row')] : []), closest: '.conv-row' };
    default:
      return null;
  }
}
function konvMoveListItem(step) {
  const cfg = konvListCfg();
  if (!cfg) return false;
  const items = cfg.items();
  if (!items.length) return false;
  const a = document.activeElement;
  const cur = items.indexOf(a && a.closest ? a.closest(cfg.closest) : null);
  const n = cur < 0 ? 0 : Math.min(Math.max(cur + step, 0), items.length - 1);
  const el = items[n];
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); // baris Converter belum fokusable
  el.focus();
  el.scrollIntoView({ block: 'nearest' });
  return true;
}
// Baris Converter yang sedang difokus -> kotak centangnya.
function konvConvFocusedCheck() {
  const a = document.activeElement;
  const row = a && a.closest ? a.closest('.conv-row') : null;
  const chk = row && row.querySelector('.conv-check');
  return chk && !chk.disabled ? { row, chk } : null;
}
function konvRiwayatPage(step, e) {
  if (activeSubTab !== 'riwayat' || (e.target.closest && e.target.closest(KONV_OWN_ARROWS))) return false;
  const btn = document.querySelector(`#riwayat-pager button[data-page="${S.riwayatPage + step}"]`);
  if (!btn || btn.disabled) return false; // gak ada halaman tujuan: panah dilepas (scroll biasa tetap jalan)
  btn.click();
  return true;
}

// Klik tombol kalau kelihatan. Disabled = pintasan ditelan (tidak jatuh ke browser), sama dengan klik tombol mati.
function konvClickIfShown(sel) {
  const btn = typeof sel === 'string' ? document.getElementById(sel) : sel;
  // Chip yang disembunyikan di balik tombol Filter tetap bisa dipencet lewat shortcut.
  const acuan = btn && btn.matches('#tlink,#takd') ? btn.closest('.filters') : btn;
  if (!konvShown(acuan)) return false;
  if (!btn.disabled) btn.click();
  return true;
}

// Dialog -> tombol Simpan/Kirim-nya. Untuk dialog bertahap (Permintaan RS) dipilih tombol pertama yang
// SEDANG tampil. Sengaja TIDAK ada: confirm-modal ("Ya, Lanjutkan" sering untuk hapus), export-modal, dst.
const KONV_DIALOG_PRIMARY = {
  'record-modal': ['record-submit-btn'],
  'record-sph-modal': ['record-sph-submit-btn'],
  'pr-modal': ['pr-edit-save-btn', 'pr-review-save-btn', 'pr-submit-btn'],
  'lampiran-modal': ['lampiran-save-btn'],
  'section-name-modal': ['section-name-modal-ok'],
};
function konvDialogSubmit() {
  const open = [...document.querySelectorAll('.modal-overlay.show, .modal-overlay.open')].filter(konvShown);
  const top = open[open.length - 1]; // dialog paling atas = yang terakhir di DOM
  if (!top) return false;
  const ids = KONV_DIALOG_PRIMARY[top.id];
  if (!ids) return false; // dialog lain (konfirmasi, viewer gambar, ...): Ctrl+Enter tidak berarti apa-apa
  const btn = ids.map((id) => document.getElementById(id)).find(konvShown);
  if (!btn) return false;
  if (!btn.disabled) btn.click();
  return true;
}

// Panel clipboard: Kebutuhan RS <-> Clipboard <-> Buat SPH.
const KONV_CLIP_TABS = ['kb', 'list', 'sph'];
function konvClipStep(step) {
  if (!konvShown(document.getElementById('clip-tab-row'))) return false;
  const cur = KONV_CLIP_TABS.indexOf(document.querySelector('.clip-tab-btn.active')?.dataset.tab);
  const next = KONV_CLIP_TABS[Math.min(Math.max((cur < 0 ? 1 : cur) + step, 0), KONV_CLIP_TABS.length - 1)];
  if (typeof S.switchClipTab === 'function') S.switchClipTab(next);
  return true;
}

const konvHandlers = {
  'konv.help': () => { toggleCheatSheet('konversian'); return true; },
  'konv.search': () => {
    const id = KONV_FOCUS_BY_TAB[activeSubTab];
    const input = id && document.getElementById(id);
    if (!input) return false; // tab Konversi Berjalan / Project: gak ada kolom cari -> biar jatuh ke sidebar
    // Panel pencarian Cari Produk bisa lagi dilipat: buka dulu, sama seperti klik rail-nya.
    if (activeSubTab === 'cari' && !konvShown(input)) setPanelSearchCollapsed(false);
    if (!konvShown(input)) return false;
    input.focus();
    if (typeof input.select === 'function') input.select();
    return true;
  },
  'konv.list.next': () => konvMoveListItem(1),
  'konv.list.prev': () => konvMoveListItem(-1),
  'konv.list.reload': () => {
    switch (activeSubTab) {
      case 'sesi': loadSesiList(); return true;
      case 'riwayat': loadRiwayatList(true); return true; // true = tetap di halaman yang sama
      case 'project':
        if (document.querySelector('#prj-root .prj-detail') || typeof S.loadProjects !== 'function') return false;
        S.loadProjects(); return true;
      case 'dictionary': S.loadDictionary(); return true;
      default: return false;
    }
  },
  'konv.riwayat.pageNext': (e) => konvRiwayatPage(1, e),
  'konv.riwayat.pagePrev': (e) => konvRiwayatPage(-1, e),
  'konv.riwayat.closeMenu': (e) => {
    if (activeSubTab !== 'riwayat') return false;
    if (e.target === S.riwayatSearchInput) return false; // Esc di kolom cari = kosongkan/blur (handler kolomnya sendiri)
    const open = document.querySelector('.riwayat-card.ro-open, .riwayat-card.rd-menu-open');
    if (!open) return false;
    const asal = open.querySelector(open.classList.contains('ro-open') ? '.ro-pill' : '.rd-titik');
    tutupMenuRiwayat();
    asal?.focus();
    return true;
  },
  // Converter: x = centang/lepas baris yang difokus (pakai .click() supaya semua handler centang yang ada ikut jalan).
  'konv.conv.check': () => {
    const f = konvConvFocusedCheck();
    if (!f) return false;
    const idx = f.row.dataset.idx;
    f.chk.click();
    // Render ulang hasil bisa membuang fokus; kembalikan ke baris yang sama.
    setTimeout(() => {
      const row = S.convResultsEl && S.convResultsEl.querySelector(`.conv-row[data-idx="${idx}"]`);
      if (row && !row.contains(document.activeElement)) { row.setAttribute('tabindex', '-1'); row.focus(); }
    }, 0);
    return true;
  },
  // Ctrl/Cmd+C di Converter: salin yang dicentang, TAPI hanya kalau user tidak sedang menyalin teks biasa.
  'konv.conv.copy': (e) => {
    if (isTyping(e.target)) return false;
    if (String(window.getSelection && window.getSelection()).length) return false;
    return konvClickIfShown(S.btnConvCopyGambar);
  },
  // Mod+Enter = KLIK tombol aksi utama tab, jadi guard "lagi memproses" (disabled) tetap berlaku.
  'konv.primary': () => {
    // Fokus di dalam panel Buat SPH -> Generate SPH menang atas tab di kiri.
    const sphPanel = document.getElementById('clip-tab-panel-sph');
    if (sphPanel && konvShown(sphPanel) && sphPanel.contains(document.activeElement)) return konvClickIfShown('sph-generate-btn');
    if (activeSubTab === 'converter') return konvClickIfShown(S.btnConvProses);
    if (activeSubTab === 'setcari') return konvClickIfShown('setcari-search-btn');
    if (sphPanel && konvShown(sphPanel)) return konvClickIfShown('sph-generate-btn');
    return false;
  },
  'konv.dialog.submit': () => konvDialogSubmit(),
  'konv.dict.add': () => {
    if (activeSubTab !== 'dictionary') return false;
    return konvClickIfShown('btn-dict-tambah');
  },
  // Filter Cari Produk (Alt+Shift, jalan sambil mengetik). Panel pencarian lagi dilipat -> tombolnya tidak tampil -> dilepas.
  'konv.filter.instrument': () => activeSubTab === 'cari' && konvClickIfShown('ti-instrument'),
  'konv.filter.set': () => activeSubTab === 'cari' && konvClickIfShown('ti-set'),
  'konv.filter.unit': () => activeSubTab === 'cari' && konvClickIfShown('ti-unit'),
  'konv.filter.akd': () => activeSubTab === 'cari' && konvClickIfShown('takd'),
  'konv.filter.verified': () => activeSubTab === 'cari' && konvClickIfShown('tverif'),
  'konv.filter.swasta': () => activeSubTab === 'cari' && konvClickIfShown('tswasta'),
  // Panel clipboard & output.
  'konv.clip.toggle': () => konvClickIfShown('hdr-clip-count-wrap'),
  'konv.clip.prev': () => konvClipStep(-1),
  'konv.clip.next': () => konvClipStep(1),
  'konv.export': () => konvClickIfShown('btn-export'),
  // Selesaikan / Keluar dari Sesi = KLIK tombolnya (bukan memanggil logikanya langsung), jadi konfirmasi "Ya, Selesaikan"
  // dan guard "export belum masuk Drive" tetap jalan. Tombol mati (belum ada sesi aktif) = pintasan ditelan, sama dengan klik.
  'konv.sesi.selesai': () => {
    // Tombolnya sekarang di menu ⋯ (tersembunyi), jadi syaratnya panel kelihatan, bukan tombolnya.
    const btn = document.getElementById('btn-end-sesi');
    if (!btn || btn.disabled || !konvShown(document.getElementById('panel-clip'))) return false;
    btn.click();
    return true;
  },
  // Keluar dari Sesi (strip header, sebelah Selesaikan Sesi). Sengaja TIDAK disyaratkan kelihatan seperti konvClickIfShown,
  // supaya pintasan tetap jalan walau panel clipboard lagi ditutup -- cukup ada dan tidak disabled. Klik tombolnya tetap
  // jalan lewat handler aslinya (guard Drive dll).
  'konv.sesi.keluar': () => {
    const btn = document.getElementById('btn-leave-sesi');
    if (!btn) return false;
    if (!btn.disabled) btn.click();
    return true;
  },
  'konv.drive': () => {
    const btn = document.getElementById('btn-drive-upload');
    if (!konvShown(btn)) return false;
    if (btn.disabled) { S.showToast('Simpan ke Drive belum aktif', 'warning', { detail: 'Export ke Excel dulu, dan pastikan sesi punya Permintaan RS.' }); return true; }
    btn.click();
    return true;
  },
};
// 1..7 = pindah tab, urutan sama dengan sidebar (SUBTAB_IDS). Lewat S.switchSubTab (routed) supaya URL + sorotan sidebar ikut.
for (const tab of SUBTAB_IDS) {
  konvHandlers['konv.tab.' + tab] = () => { if (tab !== activeSubTab) S.switchSubTab(tab); return true; };
}
// Pintasan layar Periksa item (konv.rv.*): handler-nya hidup di permintaan-rs.js dan baru terpasang SETELAH baris ini
// (S.prReviewKeys), jadi dicari saat tombol ditekan. Return false = bukan urusan kita, biarkan jatuh ke pintasan lain.
['next', 'prev', 'set1', 'set2', 'set3', 'clear', 'accept', 'fillDown', 'select', 'extendDown', 'extendUp', 'selectAll', 'undo', 'edit']
  .forEach((k) => { const id = 'konv.rv.' + k; konvHandlers[id] = (e) => { const h = S.prReviewKeys && S.prReviewKeys[id]; return h ? h(e) : false; }; });
// Disposer disimpan supaya suspend() bisa melepasnya dan resume() memasangnya lagi (installShortcuts dipanggil ulang).
let _shortcutOff = installShortcuts('konversian', konvHandlers);
_globalOffs.push(() => { if (_shortcutOff) { _shortcutOff(); _shortcutOff = null; } });
// Tooltip + aria-keyshortcuts diambil dari registry, bukan diketik manual di markup.
applyShortcutHints({
  '#btn-sesi-baru': { ids: ['konv.sesiBaru'], base: 'Mulai Sesi Baru' },
  '#btn-end-sesi': 'konv.sesi.selesai',
  '#btn-leave-sesi': 'konv.sesi.keluar',
  '#search-input': { ids: ['konv.search'], base: 'Cari produk' },
  '#riwayat-search-input': { ids: ['konv.search'], base: 'Cari riwayat' },
  '#dict-search-input': { ids: ['konv.search'], base: 'Cari di dictionary' },
  '#btn-conv-proses': { ids: ['konv.primary'], base: 'Cocokkan ke katalog' },
  '#setcari-search-btn': { ids: ['konv.primary'], base: 'Cari SET Mendekati' },
  '#sph-generate-btn': { ids: ['konv.primary'], base: 'Generate SPH' },
  '#btn-dict-tambah': { ids: ['konv.dict.add'], base: 'Tambah istilah' },
  '#btn-conv-copy-gambar': { ids: ['konv.conv.copy'], base: 'Salin baris yang dicentang' },
  '#ti-instrument': { ids: ['konv.filter.instrument'], base: 'Instrumen' },
  '#ti-set': { ids: ['konv.filter.set'], base: 'Set' },
  '#ti-unit': { ids: ['konv.filter.unit'], base: 'Unit' },
  '#takd': { ids: ['konv.filter.akd'], base: 'AKD' },
  '#tverif': { ids: ['konv.filter.verified'], base: 'Hanya produk Verified (centang biru INAPROC)' },
  '#tswasta': { ids: ['konv.filter.swasta'], base: 'Harga Swasta' },
  '#hdr-clip-count-wrap': { ids: ['konv.clip.toggle'], base: 'Buka/tutup clipboard' },
  '#btn-export': { ids: ['konv.export'], base: 'Export ke Excel' },
  '#btn-drive-upload': { ids: ['konv.drive'], base: 'Simpan ke Drive' },
  '#record-submit-btn': { ids: ['konv.dialog.submit'], base: 'Record & selesaikan sesi' },
  '#record-sph-submit-btn': { ids: ['konv.dialog.submit'], base: 'Kirim ke Sheet' },
  '#pr-submit-btn': { ids: ['konv.dialog.submit'], base: 'Lanjut: review item' },
  '#pr-review-save-btn': { ids: ['konv.dialog.submit'], base: 'Simpan & mulai sesi' },
  '#pr-edit-save-btn': { ids: ['konv.dialog.submit'], base: 'Simpan perubahan' },
  '#lampiran-save-btn': { ids: ['konv.dialog.submit'], base: 'Simpan' },
  '#section-name-modal-ok': { ids: ['konv.dialog.submit'], base: 'Simpan' },
}, container);
if (S.riwayatSearchInput) {
  S.riwayatSearchInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (S.riwayatSearchInput.value) S.riwayatClearBtn.click(); else S.riwayatSearchInput.blur();
  });
}

function riwayatApplyTileFilter(el) {
  const v = el.dataset.rfilter || '';
  S.riwayatStatusFilter = (v && v === S.riwayatStatusFilter) ? '' : v;
  loadRiwayatList();
}
if (S.riwayatSummary) {
  S.riwayatSummary.addEventListener('click', (e) => {
    const t = e.target.closest('[data-rfilter]');
    if (t) riwayatApplyTileFilter(t);
  });
}

// Search realtime, di-debounce biar gak nembak Supabase tiap ketikan huruf.
S.riwayatSearchInput.addEventListener('input', () => {
  S.riwayatClearBtn.style.display = S.riwayatSearchInput.value ? 'block' : 'none';
  clearTimeout(S.riwayatSearchDebounce);
  S.riwayatSearchDebounce = setTimeout(loadRiwayatList, 300);
});
S.riwayatClearBtn.addEventListener('click', () => {
  S.riwayatSearchInput.value = '';
  S.riwayatClearBtn.style.display = 'none';
  loadRiwayatList();
});
S.riwayatScope.addEventListener('click', (e) => {
  const b = e.target.closest('.riwayat-scope-btn');
  if (!b) return;
  S.riwayatScopeVal = b.dataset.scope;
  S.riwayatScope.querySelectorAll('.riwayat-scope-btn').forEach(x => x.classList.toggle('active', x === b));
  S.riwayatSearchInput.placeholder = S.riwayatScopeVal === 'barang' ? 'Cari kode / nama barang…'
    : S.riwayatScopeVal === 'permintaan' ? 'Cari kata di Permintaan RS…'
    : S.riwayatScopeVal === 'transaksi' ? 'Cari nama RS, keyword, PIC, atau sales…' : 'Cari barang, permintaan, RS, keyword…';
  if (S.riwayatSearchInput.value.trim()) loadRiwayatList();
});
S.riwayatSalesFilter.addEventListener('change', () => loadRiwayatList());
S.riwayatPeriodFilter.addEventListener('change', () => loadRiwayatList());


// buat seluruh daftar), lalu tempel ke masing-masing baris sesi sebagai _permintaan.
// Gagal di sini gak boleh gagalin daftar sesi — badge-nya optional.
async function attachPermintaanSummary(sesiRows) {
  if (!sesiRows.length) return sesiRows;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_permintaan_summary_by_sesi_ids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': ANON_KEY,
        'Authorization': 'Bearer ' + (await getFreshToken())
      },
      body: JSON.stringify({ p_sesi_ids: sesiRows.map(s => s.id) })
    });
    if (!res.ok) return sesiRows;
    const summaries = await res.json();
    const bySesiId = {};
    (summaries || []).forEach(s => { bySesiId[s.sesi_id] = s; });
    sesiRows.forEach(s => { s._permintaan = bySesiId[s.id] || null; });
  } catch { /* badge permintaan opsional, diamkan kalau gagal */ }
  return sesiRows;
}

async function loadSesiList() {
  S.sesiListLoading.style.display = 'block';
  S.sesiListError.style.display = 'none';
  S.sesiListEmpty.style.display = 'none';
  S.sesiList.innerHTML = '';
  try {
    const res = await S.sesiFetch(`${S.SESI_TABLE}?status=eq.berjalan&select=*,${S.SESI_ITEM_TABLE}(count),contoh:${S.SESI_ITEM_TABLE}(nama_produk),nilai:${S.SESI_ITEM_TABLE}(qty,harga_ekat,harga_swasta)&contoh.limit=3&order=updated_at.desc`);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || errData.hint || 'Tabel sesi_konversi belum tersedia di Supabase — jalankan dulu SQL setup-nya.');
    }
    let data = await res.json();
    // Lazy sweep: tutup sesi mandek berisi produk, lalu muat ulang SEKALI.
    if (!loadSesiList._swept) {
      loadSesiList._swept = true;
      try {
        if (await sweepSesiMandek(data)) { loadSesiList._swept = false; return loadSesiList(); }
      } catch { /* sweep opsional */ }
      setTimeout(() => { loadSesiList._swept = false; }, 60000); // maks 1x/menit per tab
    }
    S.sesiBadge.textContent = data.length;
    S.sesiBadge.style.display = data.length > 0 ? 'inline-block' : 'none';
    // Buang state "Lihat isi" + cache buat sesi yang udah gak ada di daftar (selesai/dihapus).
    const liveIds = new Set(data.map(x => String(x.id)));
    [...S.sesiPeekOpen].forEach(id => { if (!liveIds.has(id)) S.sesiPeekOpen.delete(id); });
    [...S.sesiPeekCache.keys()].forEach(id => { if (!liveIds.has(id)) S.sesiPeekCache.delete(id); });
    if (typeof S.loadTodoInbox === 'function') S.loadTodoInbox();
    if (data.length === 0) { S.sesiListEmpty.style.display = 'block'; return; }
    await attachPermintaanSummary(data);
    S.sesiList.innerHTML = data.map(renderSesiCard).join('');
    tandaiSesiAktif();
    S.sesiList.querySelectorAll('.sesi-card').forEach(card => {
      card.addEventListener('click', () => openSesi(card.dataset.id));
      // Sama seperti kartu Riwayat: Enter / Spasi di kartu yang difokus = buka (tombol di dalam kartu tidak ikut).
      card.addEventListener('keydown', (e) => {
        if (e.target !== card || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        openSesi(card.dataset.id);
      });
    });
    S.sesiList.querySelectorAll('.sesi-delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation(); // jangan sampai ikut buka sesinya
        deleteSesi(btn.dataset.id, btn.dataset.nama, btn);
      });
    });
    S.sesiList.querySelectorAll('.sesi-wa-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        shareSesiToWhatsApp(btn.dataset.id, btn.dataset.nama);
      });
    });
    pasangMenuSesi();
    S.sesiList.querySelectorAll('.sb-buka').forEach(btn => btn.addEventListener('click', () => openSesi(btn.closest('.sesi-card').dataset.id)));
    // Klik di menu / isi jangan ikut buka sesinya.
    S.sesiList.querySelectorAll('.sb-menu-wrap, .sesi-peek').forEach(el => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });
    S.sesiList.querySelectorAll('.sesi-peek-btn').forEach(btn => btn.addEventListener('click', () => toggleSesiPeek(btn)));
    S.sesiList.querySelectorAll('.sesi-copy-btn').forEach(btn => btn.addEventListener('click', () => copySesiToSheet(btn)));
    // Isi yang tadi lagi kebuka sebelum re-render: muat lagi (dari cache kalau belum berubah).
    S.sesiList.querySelectorAll('.sesi-peek').forEach(box => {
      if (box.style.display !== 'none') loadSesiPeek(box.dataset.id, box);
    });
  } catch (err) {
    S.renderListError(S.sesiListError, err.message, loadSesiList);
  } finally {
    S.sesiListLoading.style.display = 'none';
  }
}
S.loadSesiList = loadSesiList;
// Dipakai auto-record.js (kotak "Perlu tindakan" + Record cepat) — 2026-10-13.
S.openSesi = openSesi;
S.deleteSesi = deleteSesi;
S.pasangMenuBaris = pasangMenuSesi;
S.loadRiwayatList = loadRiwayatList;

// Hapus sesi konversi secara permanen.
//
// 2026-10-16 (fix "sesi test gak bisa dihapus"): Record bisa muncul TANPA sengaja dibuat user — Export /
// Record SPH / sesi mandek membuat Record otomatis (auto-record.js, sumber = 'auto_*'). Dulu sesi yang punya
// Record dikunci selamanya (FK konversi_record_sesi_id_fkey tanpa cascade), jadi sesi tes pun nyangkut.
// Sekarang dibedakan berdasarkan ISI Record-nya:
//   - tanpa Record                           -> hapus biasa
//   - cuma Record OTOMATIS, belum ke Sheet,
//     belum ada SPH                          -> hapus sesi + Record-nya (konfirmasi ringan)
//   - ada Record manual / sudah ke Sheet / SPH -> tetap bisa dihapus (buat bersih-bersih), tapi konfirmasi
//                                              keras yang menyebut apa saja yang ikut hilang
// Urutan hapus: dari anak ke induk (sph_record_items -> sph_records -> konversi_item -> konversi_record ->
// sesi_konversi_item -> sesi_konversi), dan sesi_konversi_item dihapus TERAKHIR sebelum sesi — jadi kalau satu
// langkah ditolak DB, isi sesi belum keburu hilang.
async function delRows(path) {
  const res = await S.sesiFetch(path, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || errData.hint || ('HTTP ' + res.status));
  }
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

async function inspectSesiRecords(id) {
  const idSafe = encodeURIComponent(id);
  const get = async (path) => {
    const res = await S.sesiFetch(path);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json().catch(() => []);
    return Array.isArray(rows) ? rows : [];
  };
  const [records, sph] = await Promise.all([
    get(`konversi_record?sesi_id=eq.${idSafe}&select=id,revisi,sumber,synced_to_sheet`).catch(async () =>
      // kolom `sumber` belum ada (migration-auto-record.sql belum jalan) -> anggap semua Record manual (lebih hati-hati)
      get(`konversi_record?sesi_id=eq.${idSafe}&select=id,revisi,synced_to_sheet`)),
    get(`sph_records?sesi_id=eq.${idSafe}&select=id`).catch(() => [])
  ]);
  const manual = records.filter(r => !String(r.sumber || '').startsWith('auto'));
  const synced = records.filter(r => r.synced_to_sheet);
  return { records, sph, manual, synced, onlyAuto: records.length > 0 && !manual.length && !synced.length && !sph.length };
}

// Hapus permanen sesi + semua turunannya. Lempar error kalau sesinya sendiri gagal terhapus
// (mis. kebijakan DELETE di Supabase belum mengizinkan) — jangan pura-pura sukses.
async function purgeSesi(id) {
  const idSafe = encodeURIComponent(id);
  const recs = await S.sesiFetch(`konversi_record?sesi_id=eq.${idSafe}&select=id`).then(r => r.ok ? r.json() : []).catch(() => []);
  const recIds = (recs || []).map(r => r.id).filter(x => /^[\w-]+$/.test(String(x)));
  const sphs = await S.sesiFetch(`sph_records?sesi_id=eq.${idSafe}&select=id`).then(r => r.ok ? r.json() : []).catch(() => []);
  const sphIds = (sphs || []).map(r => r.id).filter(x => /^[\w-]+$/.test(String(x)));
  // SPH (header + item) dulu: sph_records bisa menunjuk ke konversi_record.
  if (sphIds.length) await delRows(`sph_record_items?sph_record_id=in.(${sphIds.join(',')})`);
  if (sphIds.length) await delRows(`sph_records?sesi_id=eq.${idSafe}`);
  if (recIds.length) {
    await delRows(`sph_records?konversi_record_id=in.(${recIds.join(',')})`).catch(() => {});
    await delRows(`konversi_item?konversi_record_id=in.(${recIds.join(',')})`);
    const gone = await delRows(`konversi_record?sesi_id=eq.${idSafe}`);
    if (gone.length < recIds.length) throw new Error('Akunmu belum diizinkan menghapus riwayat (Record/SPH). Hubungi admin, atau minta akun yang berwenang menghapusnya.');
  }
  // Tautan project (tab Project) ke sesi ini dilepas; gagal/kolom gak ada = abaikan.
  await S.sesiFetch(`konversi_project_klik?pinned_sesi_id=eq.${idSafe}`, { method: 'PATCH', body: JSON.stringify({ pinned_sesi_id: null }) }).catch(() => {});
  await S.sesiFetch(`konversi_project_klik?riwayat_sesi_id=eq.${idSafe}`, { method: 'PATCH', body: JSON.stringify({ riwayat_sesi_id: null }) }).catch(() => {});
  await delRows(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${idSafe}`);
  const gone = await delRows(`${S.SESI_TABLE}?id=eq.${idSafe}`);
  if (!gone.length) throw new Error('Sesi tidak terhapus (sudah hilang, atau akunmu tidak diizinkan menghapus sesi yang sudah punya Record/SPH).');
}

function resetLayarKalauSesiAktif(id) {
  if (S.currentSesiId !== id) return;
  S.sesi.detach('deleted');
}

async function deleteSesi(id, nama, btn) {
  let info = null;
  try { info = await inspectSesiRecords(id); } catch (_) { /* gagal cek -> konfirmasi hati-hati di bawah */ }
  let title = 'Hapus Sesi', text, okText = 'Ya, Hapus';
  if (!info) {
    text = `Hapus sesi "${nama}"? Semua produk di dalamnya ikut terhapus. Kalau sesi ini sudah punya Record/SPH, itu juga ikut terhapus. Tidak bisa dikembalikan.`;
  } else if (!info.records.length && !info.sph.length) {
    text = `Hapus sesi "${nama}"? Semua produk di dalamnya ikut terhapus dan tidak bisa dikembalikan.`;
  } else if (info.onlyAuto) {
    text = `Sesi "${nama}" punya ${info.records.length} Record otomatis (dibuat saat Export / SPH / sesi mandek) yang belum dikirim ke Sheet. Hapus sesi beserta Record-nya? Tidak bisa dikembalikan.`;
  } else {
    title = 'Hapus Sesi + Riwayat';
    const bagian = [];
    if (info.manual.length) bagian.push(`${info.manual.length} Record manual`);
    if (info.records.length - info.manual.length > 0) bagian.push(`${info.records.length - info.manual.length} Record otomatis`);
    if (info.sph.length) bagian.push(`${info.sph.length} SPH`);
    text = `Sesi "${nama}" punya ${bagian.join(', ')}. Semuanya ikut terhapus PERMANEN.`
      + (info.synced.length ? ' Baris di Google Sheet TIDAK ikut terhapus — hapus manual di Sheet kalau perlu.' : '')
      + ' Lanjutkan?';
    okText = 'Ya, hapus semuanya';
  }
  if (!(await S.showConfirmModal({ title, text, okText, danger: true }))) return;
  if (btn) btn.disabled = true;
  try {
    await purgeSesi(id);
    resetLayarKalauSesiAktif(id);
    S.showToast(`Sesi "${nama}" dihapus.`);
    await loadSesiList();
    if (S.subtabRiwayat && S.subtabRiwayat.classList.contains('active')) loadRiwayatList(true);
    if (typeof S.loadTodoInbox === 'function') S.loadTodoInbox(true);
  } catch (err) {
    S.showToast('Gagal hapus sesi: ' + err.message, 'error');
    if (btn) btn.disabled = false;
  }
}

// opts (cuma diisi restoreSesiIfAny(); klik kartu / Buka & Record memanggil tanpa opts = perilaku lama):
//  - restore: auto-resume dari pointer sessionStorage. Beda dengan buka biasa: VALIDASI DULU baru sentuh layar
//    (sesi hilang / ditolak RLS / sudah selesai = pointer dibuang, TANPA toast, layar tetap seperti mount
//    segar), dan gagal apa pun juga diam. Auto-resume itu bonus yang tidak diminta user, jadi tidak boleh
//    bikin error muncul atau layar loncat.
//  - stay: jangan pindahkan user ke sub 'cari' / tab clipboard HP; cuma pasang sesi ke panel kanan.
// Segarkan item Clipboard dari data produk di latar belakang (tanpa menahan UI, tanpa toast: kalau ada yang berubah, daftar
// digambar ulang diam-diam). Dipanggil saat sesi dibuka / di-refresh dan saat kembali ke Konversian dari modul lain (mis. habis
// memperbaiki nama / mengisi link / mengubah harga di Product Manager). Isi Clipboard dinamis: nama, link, AKD/KFA, harga.
// Mode penuh (harga, 1 RPC per kode) dibatasi 1x per 45 detik supaya bolak-balik antar modul tidak menembak RPC terus;
// Export punya penyegaran penuh sendiri di gerbang keluarnya (ambilSnapshotKeluar, dengan toast). Sesi selesai = beku, dilewati.
// Mode Swasta: link dilewati (tidak dipakai di output).
function segarkanLinkClipboardDiam() {
  if (!S.clipboard || !S.clipboard.length || typeof S.segarkanDariMaster !== 'function') return;
  const sesiId = S.currentSesiId || null;
  const penuh = !S._penuhTs || (Date.now() - S._penuhTs) > 45000;
  if (penuh) S._penuhTs = Date.now();
  S.segarkanDariMaster(S.clipboard, { link: !S.modeSwastaOutput, nama: true, penuh }).then((h) => {
    if (h.perubahan.length && (S.currentSesiId || null) === sesiId && typeof S.updateClipboard === 'function') S.updateClipboard();
  }).catch(() => { /* latar belakang: gagal = dicoba lagi di gerbang Export */ });
}
S.segarkanLinkClipboardDiam = segarkanLinkClipboardDiam;

async function openSesi(id, opts) {
  const restore = !!(opts && opts.restore);
  const stay = !!(opts && opts.stay);
  try {
    if (restore && S.sesi.phase !== 'idle') return; // user keburu kerja di sesi lain selagi mount
    if (!restore) {
      resetChecklistUI(); // buang checklist Permintaan RS dari sesi sebelumnya (kalau ada) dulu
      if (typeof S.switchDoor === 'function') S.switchDoor('konversi'); // buka sesi = jelas-jelas mau lanjut kerjaan konversi
    }
    // encodeURIComponent(id): `id` di sini bisa datang dari ?sesi=... di URL (link share
    // WhatsApp, lihat restoreSesiIfAny()) -- link yang dibikin orang lain, bukan dari
    // DB. Tanpa di-encode, string berisi karakter PostgREST filter (mis. `&or=(...)`) bisa
    // menyisipkan kondisi tambahan ke query yang jalan pakai token si korban.
    const idSafe = encodeURIComponent(id);
    const [sesiRes, itemsRes] = await Promise.all([
      S.sesiFetch(`${S.SESI_TABLE}?id=eq.${idSafe}&select=*`),
      S.sesiFetch(`${S.SESI_ITEM_TABLE}?sesi_id=eq.${idSafe}&select=*`)
    ]);
    if (!sesiRes.ok || !itemsRes.ok) throw new Error('Gagal memuat sesi dari server');
    const [sesiRows, items] = await Promise.all([sesiRes.json(), itemsRes.json()]);
    const sesi = sesiRows[0];
    // User pindah modul selagi fetch jalan: modul ini sudah dibongkar, jangan attach / subscribe realtime
    // ke layar yang gak ada (channel-nya bakal yatim, dan "online" di sesi itu padahal orangnya sudah pergi).
    if (myMountGen !== _mountGen) return;
    if (_suspended) { if (restore) _pendingRestore = true; return; } // diparkir selagi fetch: layar belum disentuh; resume() mengulang restore, buka manual cukup diklik ulang
    if (restore) {
      // Cuma sesi 'berjalan' yang di-resume diam-diam (yang selesai tetap bisa dibuka dari daftar).
      if (!bisaDiResume(sesi)) { sesiPointer.clear(); return; }
      if (S.sesi.phase !== 'idle') return; // user keburu bikin / buka sesi lain selagi fetch
      // Baru sekarang layar disentuh (di jalur biasa dua baris ini ada di awal fungsi).
      resetChecklistUI();
      if (typeof S.switchDoor === 'function') S.switchDoor('konversi');
    } else if (!sesi) throw new Error('Sesi tidak ditemukan (mungkin sudah dihapus/selesai)');

    S.sesi.attach(sesi); // fase active/closed ngikut sesi.status
    S.currentButuhBantuan = !!sesi.butuh_bantuan;
    inpRs.value = sesi.nama_rs || '';
    inpLabel.value = sesi.label || '';
    inpSales.value = sesi.nama_sales || '';
    inpMarsup.value = sesi.pic_marsup || S.picLogin || inpMarsup.value; // sesi tanpa PIC → akun login; sesi yang sudah punya PIC tetap PIC-nya
    S.checklistPagu = (sesi.pagu != null) ? sesi.pagu : null;
    S.updateEndSesiBtnState();

    S.clipboard = items.map(S.mapSesiItemRowToClipItem);
    if (typeof S.muatGrubSetClip === 'function') S.muatGrubSetClip(S.clipboard).catch(() => {}); // chip grub set; tidak menunda tampilan sesi
    S._campurDikonfirmasi = ''; // sesi lain = konfirmasi campur brand sebelumnya tidak berlaku

    // Mode harga ikut sesi (ditetapkan pembuatnya), bukan default lokal —
    // setModeSwastaOutput() di bawah juga manggil updateClipboard().
    S.setModeSwastaOutput(!!sesi.mode_harga_swasta);
    if (S.lastResults.length) S.renderResults(S.lastResults);
    S.renderButuhBantuanBtn();
    S.setClipHeaderCollapsed(!!S.inpRs.value.trim(), false);
    S.updateClipHeaderCompact();
    S.setSesiSavedStatus('Sesi dimuat ✓');
    segarkanLinkClipboardDiam(); // snapshot link di sesi bisa lebih tua dari data produk
    const mobile = window.innerWidth <= 860 && typeof S.switchTab === 'function';
    if (!stay) {
      goSubTab('cari');
      if (mobile) S.switchTab('clip');
    } else {
      // switchDoor('konversi') (perlu: pintu 'cari' menyembunyikan panel clipboard, jadi tanpa itu sesi yang
      // di-resume gak kelihatan) sudah membuka panel clipboard dan, di HP, menaruh user di tab clipboard.
      // Tapi user dibiarkan di sub yang lagi dibuka, jadi dua efek itu dikembalikan seperti switchSubTab():
      // Riwayat/Project sengaja menutup clipboard (lagi baca arsip); di HP tetap di tab Cari Produk.
      if (activeSubTab === 'riwayat' || activeSubTab === 'project') setClipClosed(true, true);
      if (mobile) S.switchTab('search');
    }

    // Permintaan RS yang nempel di sesi ini (kalau ada) ikut dimuat & ditampilin,
    // jadi siapa pun yang buka sesi ini liat daftar permintaannya — bukan cuma
    // orang yang pertama nyatetnya.
    await S.loadChecklistForSesi(sesi.id);
    if (myMountGen !== _mountGen) return; // dibongkar selagi checklist dimuat: jangan subscribe (lihat catatan di atas)
    if (_suspended) return; // diparkir selagi checklist dimuat: sesi sudah ter-attach, resume() yang subscribe realtime
    if (typeof S.subscribeToSesiRealtime === 'function') S.subscribeToSesiRealtime(S.currentSesiId);
  } catch (err) {
    if (restore) {
      // Diam. Pointer cuma dibuang kalau sesinya memang belum terpegang; kalau sudah ter-attach lalu ada
      // langkah akhir yang gagal, sesinya TETAP kepegang dan pointer-nya harus tetap ada.
      if (myMountGen === _mountGen && String(S.sesi.id) !== String(id)) sesiPointer.clear();
      console.warn('konversian: auto-resume sesi gagal', err);
      return;
    }
    S.showToast('Gagal membuka sesi: ' + err.message, 'error');
  }
}

// Reset state checklist "Kebutuhan RS" di layar (dipanggil sebelum ganti sesi,
// biar gak nyisa data dari sesi yang lain).
function resetChecklistUI() {
  // Sesi ganti total → link Drive sesi sebelumnya gak relevan lagi buat sesi
  // yang baru dibuka/dimulai (lihat lastDriveUrl & openRecordModal()).
  S.lastDriveUrl = null;
  S.checklistItems = [];
  S.checklistSections = [];
  S.activeSectionTab = null;
  S.checklistPermintaanId = null;
  S.checklistTanggal = null;
  S.checklistExpandedId = null;
  S.checklistPickingId = null;
  // Cache saran Dictionary di-key pakai item.id — item.id sesi lama gak relevan
  // lagi (dan secara teori bisa collide sama id sesi baru), buang aja.
  Object.keys(S.dictSuggestionCache).forEach(k => delete S.dictSuggestionCache[k]);
  if (typeof S.kbRefreshStatus !== 'undefined' && S.kbRefreshStatus) S.kbRefreshStatus.textContent = '';
  if (typeof S.updateKbTabState === 'function') S.updateKbTabState();
  if (typeof S.updateClipSummaryStrip === 'function') S.updateClipSummaryStrip();
  if (typeof S.switchClipTab === 'function') S.switchClipTab('list');
  // Referensi screenshot nempel ke konteks Permintaan RS yang lagi dibuka —
  // begitu pindah/tutup/hapus sesi, referensi lama gak relevan lagi.
  if (typeof resetSsReferences === 'function') resetSsReferences();
  // Channel realtime nempel ke satu sesi doang — begitu pindah/tutup/hapus sesi,
  // channel yang lama WAJIB diputus dulu (lihat subscribeToSesiRealtime di bawah).
  if (typeof S.unsubscribeFromSesiRealtime === 'function') S.unsubscribeFromSesiRealtime();
  // Konteks sesi ganti total — kalau ada penolakan "Mulai Konversi Baru?" dari
  // form sebelumnya, itu gak relevan lagi buat konteks yang baru ini.
  S.headerFieldsSesiDeclined = false;
  // BUGFIX: file Excel hasil export & status stepper "Export ✓ / Simpan ke
  // Drive ✓" nempel ke sesi SEBELUMNYA — begitu pindah/tutup/hapus sesi,
  // itu semua gak relevan lagi (mirip logika lastDriveUrl/resetSsReferences
  // di atas), tapi sebelumnya gak pernah dibersihin sampai reload halaman
  // manual. lastExportBlob dikosongin biar "Simpan ke Drive" gak bisa
  // reupload file Excel sesi lama tanpa export ulang dulu; window.convFlow.
  // reset() (konversian.html) yang beresin tampilan steppernya sendiri.
  S.lastExportBlob = null;
  S.lastExportFilename = null;
  S.lastExportNamaSales = null;
  S.exportDrivePending = false;
  if (typeof S.btnDriveUpload !== 'undefined' && S.btnDriveUpload) S.btnDriveUpload.disabled = true;
  if (window.convFlow && typeof window.convFlow.reset === 'function') window.convFlow.reset();
  // BUGFIX: isian tab "Buat SPH" (RS/Sales/Tanggal/Nomor/preview) nempel ke sesi
  // SEBELUMNYA — sphPrefillFromSession() di sph-module.js sengaja cuma ngisi field
  // kosong (biar gak nimpa ketikan manual DALAM 1 sesi yang sama), tapi itu bikin
  // isian gak pernah kereset begitu pindah/tutup/buka sesi lain. sphFlow.reset()
  // kosongin dulu di sini, biar sphPrefillFromSession() ngisi ulang FRESH dari
  // sesi yang baru begitu tab SPH dibuka.
  if (window.sphFlow && typeof window.sphFlow.reset === 'function') window.sphFlow.reset();
}
S.resetChecklistUI = resetChecklistUI;

  installRealtime(S);
// ══════════════════════════════════════════
// RECORD KONVERSI → GOOGLE SHEETS (Apps Script webhook)
// ══════════════════════════════════════════

// SECURITY FIX 2026-08-14: dulu manggil GAS_WEBHOOK_URL langsung dari
// browser tanpa proteksi apapun (bukan cuma token doang yang gak ada — URL
// Apps Script-nya sendiri jadi satu-satunya "kunci", padahal itu keliatan
// telanjang di bundle JS publik). Sekarang lewat Edge Function
// sheets-webhook-proxy, yang wajib verify JWT user login dulu sebelum
// nembak ke Apps Script — orang yang gak login gak bisa nyuntik baris palsu
// ke Sheet lagi. URL Apps Script asli sekarang cuma disimpan di server
// (Supabase secret), gak pernah nyampe ke client.
const SHEETS_PROXY_URL = `${SUPABASE_URL}/functions/v1/sheets-webhook-proxy`;
S.SHEETS_PROXY_URL = SHEETS_PROXY_URL;

// PIC Marsup = akun yang login (bagian email sebelum '@', sama dengan nama di Presence), bukan teks bebas lagi:
// dikunci (readonly) supaya Record, Sheet, dan sesi baru selalu atas nama orang yang benar, dan tidak kosong di browser baru.
// Sesi yang SUDAH punya PIC tetap menampilkan PIC-nya (lihat openSesi) — tidak diam-diam diambil alih.
S.picLogin = '';
function applyPicLogin() {
  const pic = picDariEmail(S.currentUser && S.currentUser.email);
  S.picLogin = pic;
  if (!pic || !S.inpMarsup) return; // belum login / elemen belum siap: biarkan, dipanggil lagi dari initAuth
  S.inpMarsup.readOnly = true;
  S.inpMarsup.title = 'Otomatis dari akun login (' + S.currentUser.email + ')';
  if (!S.inpMarsup.value.trim()) S.inpMarsup.value = pic;
  if (typeof S.updateClipHeaderCompact === 'function') S.updateClipHeaderCompact();
}
S.applyPicLogin = applyPicLogin;
applyPicLogin();

// Hitung kategori (Instrumen / Set / Unit / Campuran) + total value dari clipboard
// Hanya untuk PRATINJAU di modal Record. Rumusnya SATU (S.summarizeItems di auto-record.js; dulu ada dua salinan yang bisa menyimpang).
// Angka yang benar-benar disimpan/dikirim dihitung dari potret gerbang keluar di handler Record.
function computeKonversiSummary() {
  return S.summarizeItems(S.clipboard, S.modeSwastaOutput);
}

function openRecordModal() {
  const namaRs = inpRs.value.trim() || 'RS';
  const namaSales = inpSales.value.trim() || 'Sales';
  const { kategori, grandTotal } = computeKonversiSummary();

  // Soft-gate: cuma nudge, gak nge-block. checklistPermintaanId keisi kalau
  // sesi ini udah pernah ada Permintaan RS (baru diisi ATAU dimuat ulang
  // lewat loadChecklistForSesi pas openSesi). Kalau kosong, kemungkinan besar
  // emang belum dicatat — 1x reminder di titik final ini nangkep kasus lupa.
  document.getElementById('pr-nudge').classList.toggle('show', !S.checklistPermintaanId);

  S.recTanggal.textContent = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  S.recRs.textContent = namaRs;
  S.recSales.textContent = namaSales;
  S.recKategori.textContent = kategori;
  S.recValue.textContent = S.rupiah(grandTotal);
  S.recNotes.value = '';
  // Auto-filled dari link Drive sesi ini kalau udah pernah diupload (lihat
  // uploadKonversianToDrive) — JANGAN di-reset ke kosong, itu bikin link yang
  // baru aja didapat ilang lagi pas modal ini dibuka.
  S.recLink.value = S.lastDriveUrl || '';
  S.recordStatus.textContent = '';
  S.recordStatus.style.color = '';
  S.recordSubmitBtn.disabled = false;
  S.recordSubmitBtn.textContent = 'Record & selesaikan sesi';
  S.recordSubmitBtn.dataset.retryRecordId = ''; // sesi/record baru — pastiin gak kebawa retry ID lama

  S.recordModal.classList.add('show');
}
S.openRecordModal = openRecordModal;

btnRecord.addEventListener('click', openRecordModal);
S.recordCancelBtn.addEventListener('click', () => S.recordModal.classList.remove('show'));
S.recordModal.addEventListener('click', (e) => { if (e.target === S.recordModal) S.recordModal.classList.remove('show'); });

// Klik "Isi Permintaan RS dulu" dari dalam nudge: pindah ke modal Permintaan RS,
// tandain biar abis submit balik lagi ke Record modal (bukan ilang ke layar lain).
S.resumeRecordAfterPr = false;
document.getElementById('pr-nudge-btn').addEventListener('click', () => {
  S.resumeRecordAfterPr = true;
  S.recordModal.classList.remove('show');
  S.openPrModal();
});

// ══════════════════════════════════════════
// DUAL WRITE: Supabase (konversi_record + konversi_item, granular, source
// of truth buat insight) dulu, baru Google Sheet (mirror, format lama tetap
// dipertahankan persis karena ada laporan lain yang gantung ke situ).
// Urutannya sengaja gak paralel: kalau Supabase gagal, seluruh operasi
// dianggap gagal (data belum "resmi" tercatat). Kalau cuma Sheet yang gagal,
// data tetap dianggap tersimpan — user bisa retry sync ke Sheet aja tanpa
// harus input ulang semuanya dari nol.
// ══════════════════════════════════════════
S.recordSubmitBtn.addEventListener('click', async () => {
  if (!inpMarsup.value.trim()) {
    S.recordStatus.textContent = 'Isi dulu nama PIC Marsup di panel clipboard.';
    S.recordStatus.style.color = 'var(--danger)';
    return;
  }

  // Gerbang keluar yang sama dengan Export: SATU potret imutabel (layar==data, brand sesi) untuk Record ini. Tombol belum dimatikan
  // di sini, jadi batal = bisa klik lagi. Retry (Tahap 1 sudah sukses) TIDAK membaca clipboard lagi: angka Sheet = angka Record tersimpan.
  const snapRecord = S.recordSubmitBtn.dataset.retryRecordId ? null : await S.ambilSnapshotKeluar('Record');
  if (!S.recordSubmitBtn.dataset.retryRecordId && !snapRecord) return;

  const namaRs = inpRs.value.trim() || 'RS';
  const namaSales = inpSales.value.trim() || 'Sales';
  const ringkasan = snapRecord
    ? S.summarizeItems(snapRecord, S.modeSwastaOutput)
    : { kategori: S.recordSubmitBtn.dataset.retryKategori || '-', grandTotal: Number(S.recordSubmitBtn.dataset.retryTotal || 0) };
  const { kategori, grandTotal } = ringkasan;
  const tanggalIso = new Date().toISOString().slice(0, 10);

  S.recordSubmitBtn.disabled = true;
  S.recordSubmitBtn.textContent = 'Menyimpan…';
  S.recordStatus.textContent = '';
  S.finishState?.(true);

  // ── FIX bug lama: "Coba Sync ke Sheet Lagi" dulu selalu lari ulang dari
  // Tahap 1, jadi tiap klik retry bikin konversi_record + konversi_item
  // BARU (duplikat), padahal cuma Tahap 2 (Sheet) yang gagal. Sekarang:
  // kalau retryRecordId udah keisi (dari kegagalan Tahap 2 sebelumnya),
  // Tahap 1 di-SKIP total — reuse ID lama, langsung lanjut Tahap 2 aja. ──
  const retryRecordId = S.recordSubmitBtn.dataset.retryRecordId || '';
  let newRecordId = retryRecordId || null;
  let reuseSynced = false; // RPC bilang: isi identik dgn Record terakhir yang SUDAH di Sheet -> gak ada yang dikirim

  if (!retryRecordId) {
  // ---- Tahap 1: Supabase (fondasi, wajib sukses) ----
  try {
    // SATU RPC transaksional (record_konversi, lihat record_konversi_migration.sql): server yang memutuskan
    // created / adopted (ambil alih Record auto) / reused (isi identik -> gak dibuat ulang) / revision (REV+1),
    // diserialkan per sesi + unique(sesi_id, revisi). Gak ada lagi insert header -> insert item -> patch status
    // dari browser, jadi gak ada race/duplikat walau diklik dobel atau bareng auto-record Export.
    if (S.currentSesiId && S.settleAutoRecord) await S.settleAutoRecord(S.currentSesiId); // auto-record Export yang masih jalan: tunggu dulu
    const { data: rec, error: recErr } = await S.rpc('record_konversi', {
      p_sesi_id: S.currentSesiId || null,
      p_permintaan_id: S.checklistPermintaanId || null,
      p_tanggal: tanggalIso,
      p_nama_rs: namaRs,
      p_pic_sales: namaSales,
      p_pic_marsup: inpMarsup.value.trim(),
      p_pagu_total: (typeof S.checklistPagu !== 'undefined' ? S.checklistPagu : null),
      p_kategori: kategori,
      p_grand_total: grandTotal,
      p_notes: S.recNotes.value.trim(),
      p_link: S.recLink.value.trim(),
      p_items: snapRecord.map(item => ({
        produk_id: item.produk_id || null,
        kode_produk: item.kode_produk,
        nama_produk: item.nama_produk,
        qty: item.qty || 1,
        harga: hargaRecord(item, S.modeSwastaOutput)
      })),
      p_sumber: 'manual',
      p_close_sesi: true
    });
    if (recErr || !rec || rec.record_id == null) {
      throw new Error((recErr && (recErr.message || recErr.hint)) || 'Gagal menyimpan record (cek RPC record_konversi sudah dijalankan)');
    }
    newRecordId = rec.record_id;
    // Baca balik isi Record yang tersimpan: harus SAMA dengan potret yang dikirim (RPC bisa mengadopsi Record auto / menambah baris sendiri).
    const verif = await S.verifikasiRecord(newRecordId, snapRecord);
    if (!verif.ok) {
      console.error('[record] isi tersimpan TIDAK sama dengan potret', newRecordId, verif);
      S.recordStatus.textContent = 'PERINGATAN: Record tersimpan tidak sama dengan isi Clipboard. ' + S.ringkasSelisihRecord(verif) + ' Jangan kirim ke pelanggan sebelum dicek di Riwayat.';
      S.recordStatus.style.color = 'var(--danger)';
      S.showToast('Record tidak sama dengan Clipboard', 'error', { detail: S.ringkasSelisihRecord(verif) });
    }
    const revisiKe = Number(rec.revisi) || 0;
    reuseSynced = rec.mode === 'reused' && !!rec.synced_to_sheet;

    // Sesi ini selesai → keluar dari daftar "Konversi Berjalan". Kalau ada
    // checklist Permintaan RS yang nempel, rekap pemenuhannya ikut
    // dipastikan tersimpan di langkah yang sama.
    if (S.currentSesiId) {
      // (status sesi -> 'selesai' sudah dikerjakan RPC record_konversi lewat p_close_sesi)
      // currentSesiId SENGAJA tetap dipertahankan (bukan di-null-in) — kalau
      // langsung di-null, Export yang diklik tepat setelah Record kehilangan
      // pegangan buat ngecek nomor revisi (jadi filename-nya balik polos tanpa
      // -REVx). Sesi tetap "kepegang" di layar sampai user eksplisit klik
      // "Mulai Sesi Baru" atau buka sesi lain — statusnya sendiri udah 'selesai'
      // di server, jadi tetap gak nyangkut di daftar "Konversi Berjalan".
      S.sesi.close('record'); // fase closed (tetap kepegang, lihat komentar di atas); listener mesin yang update tombol
      loadSesiList();
      if (S.subtabRiwayat.classList.contains('active')) loadRiwayatList(true);
    }
    if (S.checklistPermintaanId) {
      S.autoFinalizePermintaan().catch(() => {});
    }

    S.recordStatus.textContent = (revisiKe > 0 ? `Tersimpan sebagai REV${revisiKe} ✓` : 'Tersimpan ✓') + ' — menyinkronkan ke Sheet…';
    S.recordStatus.style.color = 'var(--success)';
  } catch (err) {
    S.recordStatus.textContent = 'Gagal: ' + err.message;
    S.recordStatus.style.color = 'var(--danger)';
    S.recordSubmitBtn.disabled = false;
    S.recordSubmitBtn.textContent = 'Record & selesaikan sesi';
    S.finishState?.(false);
    return; // stop total — fondasi gagal, jangan lanjut ke sheet
  }
  } else {
    // Retry: Tahap 1 udah pernah sukses (record id: newRecordId), langsung
    // lompat ke Tahap 2 tanpa insert apa pun lagi.
    S.recordStatus.textContent = 'Menyinkronkan ulang ke Sheet…';
    S.recordStatus.style.color = 'var(--success)';
  }

  // Record identik yang SUDAH ada di Sheet -> gak ada yang perlu dikirim lagi.
  if (reuseSynced) {
    S.finishState?.(false);
    S.recordStatus.textContent = 'Record ini sudah tercatat & sudah di Sheet — isinya sama, tidak dibuat ulang ✓';
    S.recordStatus.style.color = 'var(--success)';
    S.recordSubmitBtn.dataset.retryRecordId = '';
    S.recordSubmitBtn.disabled = false;
    S.recordSubmitBtn.textContent = 'Record & selesaikan sesi';
    setTimeout(() => S.recordModal.classList.remove('show'), 1800);
    return;
  }

  // ---- Tahap 2: Google Sheet (mirror, format tetap sama persis) ----
  // keyword/rekanan/customer/distributor sengaja diisi nilai yang sama —
  // itu format yang sudah dipakai sheet lain yang gantung ke kolom ini,
  // jadi TIDAK diubah.
  const sheetPayload = {
    tanggal: tanggalIso,
    pic_marsup: inpMarsup.value.trim(),
    pic_sales: namaSales,
    keyword: namaRs,
    rekanan: namaRs,
    customer: namaRs,
    distributor: namaRs,
    kategori: kategori,
    value: grandTotal,
    notes: S.recNotes.value.trim(),
    link: S.recLink.value.trim(),
    // Idempotency key buat dedupe di sisi Apps Script (lihat RecordKonversi.gs).
    // newRecordId STABIL di seluruh percobaan retry sesi ini — "Coba Sync ke
    // Sheet Lagi" reuse ID yang sama, gak pernah insert record baru ke
    // Supabase (lihat retryRecordId di atas), jadi aman dipakai buat nyocokin
    // "request ini udah pernah beneran nyampe & keproses di Sheet apa belum".
    record_id: newRecordId || null
  };

  try {
    const uploadToken = await getFreshToken();
    if (!uploadToken || uploadToken === ANON_KEY) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
    const res = await fetch(SHEETS_PROXY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + uploadToken
      },
      body: JSON.stringify({ target: 'konversi', data: sheetPayload })
    });
    if (res.status === 401) { showGate('Sesi kamu habis, silakan masuk lagi.'); throw new Error('Sesi login habis.'); }
    // Apps Script kadang balikin halaman HTML (bukan JSON) walau row-nya SUDAH
    // kesimpen di Sheet — biasanya karena ada kode SETELAH appendRow() di
    // doPost yang throw exception gak ke-catch, jadi Google keburu ngasih
    // halaman error bawaan sebelum sempat return JSON. Makanya res.json()
    // langsung dipanggil bisa gagal padahal datanya udah nyangkut. Baca
    // sebagai text dulu biar bisa kasih pesan yang jujur soal ini, bukan
    // "Unexpected token" yang bikin orang kira datanya ilang.
    const rawText = await res.text();
    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      const looksLikeHtml = /^\s*<(!doctype|html)/i.test(rawText);
      throw new Error(
        (looksLikeHtml
          ? 'Apps Script balikin halaman HTML, bukan JSON (kemungkinan besar ada error di script SETELAH baris tersimpan — cek Apps Script > Executions buat lihat detail errornya).'
          : 'Respons Apps Script gak valid: ' + rawText.slice(0, 120))
        + ' PENTING: baris ini kemungkinan SUDAH masuk ke Sheet meski response-nya error — cek Sheet dulu sebelum klik "Coba Sync ke Sheet Lagi", biar gak ke-duplikat.'
      );
    }
    if (!result.ok) throw new Error(result.error || 'Gagal menyimpan ke sheet');

    if (newRecordId) {
      S.sesiFetch(`konversi_record?id=eq.${newRecordId}`, {
        method: 'PATCH',
        body: JSON.stringify({ synced_to_sheet: true })
      }).catch(() => {});
    }

    S.finishState?.(false);
    S.recordStatus.textContent = 'Berhasil dicatat & disinkronkan ke Sheet ✓';
    S.recordStatus.style.color = 'var(--success)';
    S.recordSubmitBtn.dataset.retryRecordId = '';
    setTimeout(() => S.recordModal.classList.remove('show'), 1200);
  } catch (err) {
    S.finishState?.(false);
    // Sheet gagal BUKAN berarti semuanya gagal — data sudah aman di Supabase.
    S.recordStatus.textContent = 'Tersimpan di sistem ✓, tapi gagal sync ke Sheet: ' + err.message;
    S.recordStatus.style.color = 'var(--danger)';
    S.recordSubmitBtn.disabled = false;
    S.recordSubmitBtn.textContent = 'Coba Sync ke Sheet Lagi';
    S.recordSubmitBtn.dataset.retryRecordId = newRecordId || '';
    S.recordSubmitBtn.dataset.retryKategori = kategori; // retry memakai angka yang sama dengan Record tersimpan, bukan hitung ulang dari layar
    S.recordSubmitBtn.dataset.retryTotal = String(grandTotal);
  }
});

// ══════════════════════════════════════════
// MODUL STOK: login ringan, parse Excel, upload (full replace),
// dan integrasi tampilan/sort stok ke hasil search
// ══════════════════════════════════════════

// Upload/timpa stok sekarang jadi modul mandiri di stok.html (Modul 03 di
// index) — divisi lain gak perlu lagi buka Konversian buat update stok
// harian. Konversian tetap butuh status stok buat badge READY/INDENT di
// hasil search, jadi bagian read-only (enrichResultsWithStok) di bawah ini
// TETAP ada, cuma bagian upload/timpa-nya yang dipindah.

// ---- Ambil status stok buat semua kode_asli yang muncul di hasil search ----
// NOTE: SET gak punya baris di stok_produk (stoknya ditentukan dari komponen),
// makanya dipisah query-nya: item biasa pakai v_stok_status (kode_asli), SET
// pakai v_stok_status_set (kode_produk milik SET itu sendiri), lalu digabung
// balik ke object `results` yang sama supaya badge/sort/export di hilir gak
// perlu tau bedanya — cukup baca r.stok_status & r.stok_qty seperti biasa.
async function enrichResultsWithStok(results) {
  const nonSet = results.filter(r => !(r.tipe && r.tipe.toUpperCase() === 'SET'));
  const setItems = results.filter(r => r.tipe && r.tipe.toUpperCase() === 'SET');

  await Promise.all([
    enrichNonSetStok(nonSet),
    enrichSetStok(setItems)
  ]);
}
S.enrichResultsWithStok = enrichResultsWithStok;

async function enrichNonSetStok(results) {
  const kodeAsliList = [...new Set(results.map(r => r.kode_asli).filter(Boolean))];
  if (kodeAsliList.length === 0) return;

  try {
    const inList = kodeAsliList.map(k => `"${k.replace(/"/g,'')}"`).join(',');
    const res = await S.sesiFetch(`v_stok_status?kode_asli=in.(${inList})&select=kode_asli,qty,status`);
    if (!res.ok) return; // kalau gagal, biarin badge stok gak muncul, jangan blokir search
    const stokData = await res.json();
    const stokMap = new Map(stokData.map(s => [s.kode_asli, s]));

    results.forEach(r => {
      const s = r.kode_asli ? stokMap.get(r.kode_asli) : null;
      r.stok_qty = s ? s.qty : null;
      // Hasil search/Converter belum punya qty diminta → dianggap 1 (stok >= 1 = READY), bukan ambang
      // tetap dari view. Item Clipboard menghitung ulang dengan qty-nya sendiri (S.stokStatusUntukQty).
      r.stok_status = s ? S.stokStatusUntukQty({ stok_status: s.status, stok_qty: s.qty }, 1) : null; // null = belum ada data stok sama sekali buat kode ini
    });
  } catch { /* diamkan, stok cuma nice-to-have di tampilan search */ }
}

// ---- Ambil status stok rakitan buat semua produk tipe SET (bottleneck komponen) ----
async function enrichSetStok(results) {
  const kodeSetList = [...new Set(results.map(r => r.kode_produk).filter(Boolean))];
  if (kodeSetList.length === 0) return;

  try {
    const inList = kodeSetList.map(k => `"${k.replace(/"/g,'')}"`).join(',');
    const res = await S.sesiFetch(`v_stok_status_set?kode_produk=in.(${inList})&select=kode_produk,buildable_qty,status,jumlah_komponen,jumlah_komponen_terdata`);
    if (!res.ok) return;
    const stokData = await res.json();
    const stokMap = new Map(stokData.map(s => [s.kode_produk, s]));

    results.forEach(r => {
      const s = stokMap.get(r.kode_produk);
      r.stok_qty = s ? s.buildable_qty : null;         // dipakai bareng field yang sama kayak item biasa
      // Sama seperti item biasa: tanpa qty diminta → 1 (bisa rakit >= 1 set = READY).
      r.stok_status = s ? S.stokStatusUntukQty({ stok_status: s.status, stok_qty: s.buildable_qty }, 1) : 'DATA_TIDAK_LENGKAP'; // gak ada baris di view = komponen blm ke-cek sama sekali
      r.stok_komponen_terdata = s ? s.jumlah_komponen_terdata : 0;
      r.stok_komponen_total = s ? s.jumlah_komponen : null;
    });
  } catch { /* diamkan, stok cuma nice-to-have di tampilan search */ }
}

// ══════════════════════════════════════════
// MODUL CONVERTER: paste daftar "kode<TAB>nama" (kode asli & deskripsi dari RS),
// dicocokkan EXACT ke katalog (lewat RPC search_produk_dengan_harga per kode —
// gak perlu RPC baru, tinggal exact-filter hasilnya di JS), lalu produk yang
// cocok langsung bisa ditambahkan ke clipboard sesi aktif seperti klik hasil
// pencarian biasa. Ujungnya tetap pakai alur Export/Record yang sudah ada.
// (Elemen convInput..btnConvAddAll & S.convRows dideklarasikan lebih awal,
// sebelum installConverter(S) (dulu installSearch) — lihat BUGFIX 2026-09-15 di atas dekat
// installClipboard(S)/installConverter(S).)
// ══════════════════════════════════════════

// ══════════════════════════════════════════
// RESOLVE MANUAL BUAT BARIS YANG GAK KETEMU (2026-08-22): sebelum ini, baris
// "❌ Tidak ditemukan" / "🔄 Error" itu dead-end — checkbox-nya disabled dan
// gak ada jalan lain selain pindah tab buat cari manual, kehilangan konteks
// batch paste yang lagi dikerjain. Sekarang baris begitu jadi accordion
// (reuse .kb-item/.kb-item-header dari Kebutuhan RS, biar konsisten & gak
// nambah CSS baru buat struktur), auto-expanded pas hasil pertama kali keluar,
// isinya search manual ke katalog (RPC yang sama kayak search utama) — pilih
// hasil langsung nge-update row itu jadi 'manual_matched' tanpa keluar dari
// Converter. — Claude
// ══════════════════════════════════════════
S.convExpandedIdx = new Set();   // idx baris yang accordion-nya lagi kebuka
S.convManualResults = {};        // idx -> null | {loading:true} | {items:[...]} | {error:msg}
S.convManualQuery = {};          // idx -> teks yang lagi diketik, biar gak ilang pas re-render
S.convManualTimers = {};         // idx -> setTimeout handle (debounce input)
S.convManualSeq = {};            // idx -> counter, buang response basi kalau user ngetik cepat

function parseConverterLine(line) {
  const idx = line.indexOf('\t');
  if (idx !== -1) {
    return { kode: line.slice(0, idx).trim(), nama_input: line.slice(idx + 1).trim() };
  }
  // Fallback kalau tab kepencet jadi spasi pas paste (1 spasi pun cukup) —
  // aman karena kode produk kita gak pernah punya spasi di dalamnya.
  const m = line.match(/^(\S+)\s+(.+)$/);
  if (m) return { kode: m[1].trim(), nama_input: m[2].trim() };
  return { kode: line.trim(), nama_input: '' };
}
S.parseConverterLine = parseConverterLine;

// Label dan nada per status. Satu titik dipakai baris compact (produk ketemu) dan
// baris accordion (produk tidak ketemu), supaya teksnya tidak ditulis ulang di dua
// tempat. Nada (ok/warn/bad) jadi titik warna di CSS (.conv-dot); artinya selalu
// dibawa juga oleh label teksnya, jadi tidak bergantung pada warna saja.
function convStatusMeta(r) {
  if (r.status === 'exact') return { label: 'Cocok', tone: 'ok' };
  if (r.status === 'manual_matched') return { label: 'Dipilih manual', tone: 'ok' };
  if (r.status === 'code_found_name_diff') return { label: 'Kode ada, nama berbeda', tone: 'warn' };
  if (r.status === 'ambiguous') return { label: `${r.alternatives.length} kode produk untuk kode ini, pilih satu`, tone: 'warn' };
  if (r.status === 'error') return { label: 'Belum dicek (error atau timeout)', tone: 'warn' };
  if (r.notFirm) return { label: 'Belum firm (link V6 ada catatan), tidak dipakai', tone: 'bad' };
  return { label: 'Tidak ditemukan', tone: 'bad' };
}

// Hasil pencarian manual buat baris ke-i, dirender di dalam accordion.
function convManualResultsHtml(i) {
  const st = S.convManualResults[i];
  if (!st) return '';
  if (st.loading) return `<div class="conv-manual-status">Mencari…</div>`;
  if (st.error) return `<div class="conv-manual-status">Gagal mencari: ${S.escapeHtmlAttr(st.error)}</div>`;
  if (!st.items.length) return `<div class="conv-manual-status">Tidak ada hasil. Coba kata kunci lain atau sebagian kode.</div>`;
  return st.items.map(p => `<div class="conv-manual-row">
    <div class="conv-manual-row-info">
      <span class="conv-manual-row-nama">${S.escapeHtmlAttr(p.nama_produk)}</span>
      <span class="conv-manual-row-kode">${S.escapeHtmlAttr(p.kode_produk)}</span>
    </div>
    <button type="button" class="conv-manual-pick" data-idx="${i}" data-kode="${S.escapeHtmlAttr(p.kode_produk)}">Pilih</button>
  </div>`).join('');
}

// Satu baris hasil Converter. Kalau produk-nya ketemu (exact/nama beda/manual),
// tampil compact. Kalau tidak (not_found/error), jadi accordion (.kb-item, reuse
// style dari Kebutuhan RS) yang bisa dibuka buat search manual.
function convRowHtml(r, i) {
  const meta = convStatusMeta(r);
  const nama = r.produk ? r.produk.nama_produk : (r.nama_input || '(tanpa nama)');
  // Badge stok cuma relevan buat baris yang sudah cocok ke katalog. Datanya sudah ada
  // sejak finishConvBatch() memanggil enrichResultsWithStok() (converter.js);
  // stokBadgeHtml() sama dengan yang dipakai Cari Cepat (clipboard.js), jadi paste
  // daftar kode di sini sekaligus jadi cek stok bulk.
  const isSet = r.produk && r.produk.tipe && r.produk.tipe.toUpperCase() === 'SET';
  const stokBadge = r.produk ? S.stokBadgeHtml(r.produk, isSet) : '';
  const metaLine = `<div class="clip-item-meta">
    <span class="clip-item-code">${S.escapeHtmlAttr(r.kode)}</span>
    ${S.isVerified(r.produk) ? '<i class="ti ti-rosette-discount-check-filled conv-verified" title="Verified Product, tayang di INAPROC"></i>' : ''}
    <span class="conv-state" data-tone="${meta.tone}"><span class="conv-dot" aria-hidden="true"></span>${S.escapeHtmlAttr(meta.label)}</span>
    ${stokBadge}
  </div>`;

  if (r.produk) {
    const sub = r.status === 'code_found_name_diff'
      ? `<dl class="conv-namediff"><div><dt>Input</dt><dd>${S.escapeHtmlAttr(r.nama_input)}</dd></div><div><dt>Katalog</dt><dd>${S.escapeHtmlAttr(r.produk.nama_produk)}</dd></div></dl>`
      : '';
    // converter-bulk.js: kode_asli yang dobel di produk -> auto-pick + chip untuk menukar varian.
    const nAlt = (r.alternatives || []).length;
    const altOpen = S.convAltOpen && S.convAltOpen.has(i);
    const altChip = nAlt
      ? `<button type="button" class="conv-alt-toggle" data-idx="${i}" aria-expanded="${altOpen ? 'true' : 'false'}"><i class="ti ti-arrows-exchange"></i> ${nAlt} varian lain${r.konflik ? ', deskripsi berbeda' : ''}<i class="ti ti-chevron-${altOpen ? 'up' : 'down'}"></i></button>`
      : '';
    const altList = (nAlt && altOpen && S.convAltListHtml) ? S.convAltListHtml(i, r) : '';
    return `<div class="clip-item conv-row" data-idx="${i}">
      <input type="checkbox" class="conv-check" data-idx="${i}" checked aria-label="Pilih ${S.escapeHtmlAttr(nama)}"/>
      <div class="clip-item-info">
        <div class="clip-item-name">${S.escapeHtmlAttr(nama)}</div>
        ${metaLine}
        ${sub}
        ${altChip}
        ${altList}
      </div>
    </div>`;
  }

  const isExpanded = S.convExpandedIdx.has(i);
  const cls = 'kb-item tidak-terpenuhi' + (isExpanded ? ' expanded' : ' collapsed');
  const errSub = r.status === 'error' ? `<div class="kb-item-sub">${S.escapeHtmlAttr(r.errMsg || '')}</div>` : '';
  const headerHtml = `<div class="kb-item-header" data-action="conv-toggle" data-idx="${i}">
    <input type="checkbox" class="conv-check" data-idx="${i}" disabled aria-label="Belum bisa dipilih: produk belum cocok"/>
    <div class="kb-item-header-text">
      <div class="kb-item-text">${S.escapeHtmlAttr(nama)}</div>
      ${metaLine}
    </div>
    <i class="ti ti-chevron-down kb-item-chevron"></i>
  </div>`;
  const detailHtml = isExpanded ? `<div class="kb-item-detail">
    ${errSub}
    ${(r.status === 'ambiguous' && S.convAltListHtml) ? S.convAltListHtml(i, r) : ''}
    <div class="conv-manual-search">
      <input type="text" class="conv-manual-input" data-idx="${i}" placeholder="Cari produk yang benar di katalog" aria-label="Cari produk yang benar di katalog" value="${S.escapeHtmlAttr(S.convManualQuery[i] || '')}" autocomplete="off"/>
      <div class="conv-manual-results" data-idx="${i}">${convManualResultsHtml(i)}</div>
    </div>
  </div>` : '';

  return `<div class="${cls}" data-idx="${i}">${headerHtml}${detailHtml}</div>`;
}

function renderConvResults(rows) {
  convResultsEl.innerHTML = rows.map((r, i) => convRowHtml(r, i)).join('');
}
S.renderConvResults = renderConvResults;

// Patch 1 baris aja (dipanggil abis toggle expand / hasil search manual masuk
// / pilih produk manual) — gak perlu re-render seluruh daftar tiap kali,
// dan kalau lagi ngetik di search manual, inputnya gak kehilangan fokus tiap
// hasil baru datang. Mirip pola patchChecklistItem() di Kebutuhan RS.
function patchConvRow(i, opts = {}) {
  const old = convResultsEl.querySelector(`[data-idx="${i}"]`);
  if (!old || !S.convRows[i]) { renderConvResults(S.convRows); return; }
  const temp = document.createElement('div');
  temp.innerHTML = convRowHtml(S.convRows[i], i);
  const fresh = temp.firstElementChild;
  old.replaceWith(fresh);
  if (opts.keepFocus) {
    const inp = fresh.querySelector('.conv-manual-input');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
}
S.patchConvRow = patchConvRow;

// Ringkasan hasil (hitungan per status + tombol Tambah/Ulangi), dipisah dari
// finishConvBatch() supaya bisa dipanggil ulang setelah user menyelesaikan satu
// baris lewat search manual, tanpa mencocokkan ulang semua baris. Hitungan
// dirender sebagai daftar bertitik nada (bukan satu kalimat panjang); hanya status
// yang jumlahnya > 0 yang tampil.
function updateConvSummary() {
  const rows = S.convRows;
  const foundProduk = rows.filter(r => r.produk).map(r => r.produk);
  const count = (fn) => rows.filter(fn).length;
  const nErr = count(r => r.status === 'error');
  const tally = [
    [count(r => r.status === 'exact'), 'cocok', 'ok'],
    [count(r => r.status === 'manual_matched'), 'dipilih manual', 'ok'],
    [count(r => r.status === 'code_found_name_diff'), 'nama berbeda', 'warn'],
    [count(r => r.status === 'ambiguous'), 'perlu dipilih (kode produk ganda)', 'warn'],
    [count(r => r.produk && (r.alternatives || []).length), 'punya varian lain', 'warn'],
    [nErr, 'error atau timeout', 'warn'],
    [count(r => r.status === 'not_found'), 'tidak ditemukan', 'bad']
  ].filter(([n]) => n > 0)
   .map(([n, label, tone]) => `<span class="conv-tally-item" data-tone="${tone}"><span class="conv-dot" aria-hidden="true"></span><b>${n}</b> ${label}</span>`)
   .join('');
  // Ringkasan stok: paste daftar kode lalu langsung kelihatan mana yang Ready/Indent.
  // Cuma menghitung baris yang sudah cocok; baris not_found/error tidak punya data stok.
  const nReady = foundProduk.filter(p => p.stok_status === 'READY').length;
  const nIndent = foundProduk.filter(p => p.stok_status === 'INDENT').length;
  const nTanpaStok = foundProduk.length - nReady - nIndent;
  const stokSummary = foundProduk.length
    ? `<span class="conv-tally-stok">Stok: ${nReady} ready, ${nIndent} indent${nTanpaStok ? `, ${nTanpaStok} belum ada data` : ''}</span>`
    : '';
  const retryHint = nErr ? `<span class="conv-tally-stok">Klik "Ulangi yang error" untuk mencoba lagi baris yang gagal dicek.</span>` : '';
  convStatus.innerHTML = `<div class="conv-tally">${tally}${stokSummary}${retryHint}</div>`;
  convActions.style.display = rows.length ? 'flex' : 'none'; // Copy Tabel berguna juga kalau sebagian/semua tidak ketemu (baris tetap sejajar input)
  btnConvRetryErr.style.display = nErr ? 'inline-flex' : 'none';
}
S.updateConvSummary = updateConvSummary;

// Cari manual ke katalog buat baris ke-i, RPC sama kayak search utama biar
// hasilnya konsisten (harga/stok/link_v6 dst ikut ke-resolve pas dipilih).
async function convManualSearch(i, qRaw) {
  const q = qRaw.trim();
  if (!q) { S.convManualResults[i] = null; patchConvRow(i, { keepFocus: true }); return; }
  const mySeq = (S.convManualSeq[i] = (S.convManualSeq[i] || 0) + 1);
  S.convManualResults[i] = { loading: true };
  patchConvRow(i, { keepFocus: true });
  const manualArgs = { q, p_tipe: null, only_akd: false, only_kfa: false };
  let { data, error } = await S.rpc('search_produk_dengan_harga', manualArgs);
  // Dictionary: produk yang cocok istilah naik ke atas (di-cache & dilewati untuk query yang gak perlu — lihat clipboard.js)
  if (!error && data && S.getDictHits && q.length >= 3 && !(!/\s/.test(q) && /\d/.test(q)) && !data.some(r => r.score >= 1000)) {
    const hits = await S.getDictHits(q, manualArgs);
    if (hits.length) data = [...hits, ...data.filter(r => !hits.some(h => h.kode_produk === r.kode_produk))];
  }
  if (mySeq !== S.convManualSeq[i]) return; // udah ada ketikan baru nyusul, buang hasil basi ini
  S.convManualResults[i] = error
    ? { error: error.message || JSON.stringify(error) }
    : { items: S.filterFirm(data || [], S.modeSwastaOutput).slice(0, 6) }; // sinyal kontekstual, bukan halaman browse penuh
  patchConvRow(i, { keepFocus: true });
}
S.convManualSearch = convManualSearch;

  installPermintaanRs(S);
  installDictionary(S);
  installSetMendekati(S);
  installSetBanding(S); // tombol "Bandingkan" di kartu SET (Cari Produk): SET vs Clipboard side-by-side + draft SET baru
  installProsedurDaftar(S); // modal review hasil urai prosedur (tombol di tab Dictionary); baca-saja
  installShiftSelect(S); // Shift+klik rentang + Centang yang tampil (conv-check, picker Kebutuhan RS, ek-cb Riwayat)
  installProject(S);
  installAutoRecord(S);
  installFinishState(S); // footer "Konversi selesai"
  installGabungPilih(S); // pilih beberapa sesi dari daftar -> 1 SPH
  _mobileNavCleanup = installMobileNav(S); // bar navigasi bawah HP (mobile.js)
  installSphLazyStub(S);
  // Dulu dikerjakan di ujung installSph() (sph.js) -- dipindah ke sini supaya
  // gak ikut ke-lazy-load. Inline handler mobile tab switcher di markup:
  window.switchTab = S.switchTab;

  // Restore the sub-tab the URL asked for (e.g. a refresh/direct-link on
  // /konversian/dictionary) -- mount() used to accept `initialSub` but never
  // actually applied it, so a fresh mount always landed on whatever
  // switchSubTab defaults to (Cari Produk), same class of bug crud-produk's
  // mount() already guards against via `switchView(initialSub || 'produk')`.
  // ── KEEP-ALIVE: suspend() / resume() / isDirty() (kontrak router.js; rencana Fase 2) ────────────────
  // router.js memanggil suspend() SEBELUM memindahkan DOM container ke fragment, dan resume() SESUDAH DOM
  // dipasang lagi. Yang HARUS dijaga: state utuh (S.clipboard, sesi kepegang, hasil cari, filter, scroll, panel).
  // Karena itu suspend() tidak memanggil S.sesi.detach(), tidak mereset S.clipboard, dan tidak menghapus
  // window.__konvBridge / window.switchTab / handler inline lain (markup memakainya) — itu urusan unmount().
  //
  // Yang dilepas saat diparkir: listener document/window (registry S.onGlobal + shortcut), channel realtime
  // sesi (rekan tidak melihatmu "online" di sesi itu) + channel & timer badge hitungan sesi, drag resize yang
  // masih jalan, dan 3 elemen yang menempel ke <body> (router hanya memindahkan container).
  // Sengaja TIDAK dihentikan: debounce simpan qty/header (cuma 0,4-0,7 dtk, harus selesai, bukan dibatalkan);
  // polling link Drive di convFlow (membaca elemen yang sudah dipegang, berhenti sendiri sesudah N percobaan);
  // listener auth (token tetap segar selagi diparkir; SIGNED_OUT -> router membuang modul + pointer dibersihkan).
  const BODY_ELEMENT_IDS = ['sph-riwayat-modal', 'konversi-riwayat-modal', 'set-stok-pop'];
  function suspendKonversian() {
    if (_suspended) return;
    _suspended = true;
    _lepasSesi?.(); _lepasSesi = null;
    // 1. Popup kecil ditutup dulu (selagi DOM masih terpasang), supaya tidak muncul terbuka saat balik.
    try { S.setClipMoreOpen?.(false); } catch (err) { console.warn('konversian suspend: tutup menu more gagal', err); }
    try { if (S.acBox) S.acBox.style.display = 'none'; } catch { /* acBox belum ada */ }
    try { document.getElementById('rt-feed-wrap')?.classList.add('rt-feed-collapsed'); } catch { /* feed belum ada */ }
    // 2. Listener document/window + shortcut + drag resize yang mungkin sedang berjalan.
    try { S.abortClipResize?.(); } catch (err) { console.warn('konversian suspend: abort drag gagal', err); }
    try { _bindings.lepas(); } catch (err) { console.error('konversian suspend: lepas listener gagal', err); }
    if (_shortcutOff) { try { _shortcutOff(); } catch (err) { console.error('konversian suspend: lepas shortcut gagal', err); } _shortcutOff = null; }
    // 3. Realtime: channel sesi (sesi-db-*, sesi-presence-*) + timer "editing"/away, lalu channel & timer badge hitungan.
    //    S.currentSesiId / S.sesi TIDAK disentuh: resume() subscribe lagi memakainya.
    try { S.unsubscribeFromSesiRealtime?.(); } catch (err) { console.error('konversian suspend: unsubscribe realtime gagal', err); }
    try { S.__konvSesiCountCleanup?.(); } catch (err) { console.error('konversian suspend: cleanup badge sesi gagal', err); }
    // 4. Elemen di <body>: dicabut (bukan dihapus) supaya listener + isinya utuh saat resume().
    //    CSS modul ikut diparkir router (media="not all"), jadi kalau dibiarkan mereka tampil tanpa style di modul lain.
    _bodyParked = [];
    BODY_ELEMENT_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('show');
      if (id === 'set-stok-pop') el.style.display = 'none';
      el.remove();
      _bodyParked.push(el);
    });
  }

  // Sesi yang kepegang waktu diparkir masih layak dilanjutkan? Cek ke server (event realtime yang lewat selagi
  // diparkir TIDAK dikirim ulang), lalu subscribe lagi; subscribe memicu resyncSesi() yang menarik item/header terbaru.
  async function rehidrasiSesiSetelahResume() {
    const id = S.sesi.id;
    if (id == null || S.sesi.phase === 'idle') return;
    const masihBerlaku = () => !_suspended && myMountGen === _mountGen && S.sesi.id != null && String(S.sesi.id) === String(id);
    // Cuma fase 'active' yang divalidasi. 'closed' (habis Record, masih dipegang buat Export -REVx) dibiarkan.
    if (S.sesi.phase === 'active') {
      try {
        const res = await S.sesiFetch(`${S.SESI_TABLE}?id=eq.${encodeURIComponent(id)}&select=id,status`);
        if (!masihBerlaku()) return;
        if (res.ok) {
          const rows = await res.json();
          if (!masihBerlaku()) return;
          // Hilang (dihapus / RLS menolak) atau sudah selesai (ditutup rekan): lepas diam-diam, layar kembali ke empty state.
          if (!bisaDiResume(rows[0])) { S.sesi.detach('stale'); return; }
        }
        // !res.ok (offline, token): sesi tetap dipegang; realtime + resync berikutnya yang menyusul.
      } catch (err) {
        console.warn('konversian resume: validasi sesi gagal', err);
        if (!masihBerlaku()) return;
      }
    }
    if (typeof S.subscribeToSesiRealtime === 'function') S.subscribeToSesiRealtime(S.currentSesiId);
  }

  async function resumeKonversian() {
    if (!_suspended) return;
    _suspended = false;
    S.tahanSesi?.();
    try { _bindings.sambung(); } catch (err) { console.error('konversian resume: pasang listener gagal', err); }
    if (!_shortcutOff) { try { _shortcutOff = installShortcuts('konversian', konvHandlers); } catch (err) { console.error('konversian resume: pasang shortcut gagal', err); } }
    _bodyParked.forEach((el) => document.body.appendChild(el));
    _bodyParked = [];
    window.switchTab = S.switchTab; // handler inline markup; di-set ulang jaga-jaga (modul lain tidak boleh menimpa namanya)
    try { _syncSesiUrl?.(); } catch (err) { console.warn('konversian resume: sinkron URL gagal', err); } // klik sidebar membuka URL polos: tulis ?sesi= lagi
    try { S.__konvSesiCountInit?.(); } catch (err) { console.error('konversian resume: hidupkan badge sesi gagal', err); }
    if (_pendingRestore) { _pendingRestore = false; restoreSesiIfAny(); return; } // diparkir sebelum restore mount sempat jalan
    segarkanLinkClipboardDiam(); // balik dari modul lain (mis. Product Manager): link yang baru diisi di sana harus ikut
    await rehidrasiSesiSetelahResume();
  }

  // isDirty() SENGAJA sempit: true hanya kalau ada yang BENAR-BENAR belum tersimpan (sesi sedang dibuat, atau
  // penulisan qty / item / header ke DB masih menggantung). Bukan sekadar "ada sesi aktif": sesinya aman di server
  // dan dipulihkan lapis 2 (pointer), jadi Konversian boleh dibuang TTL / LRU.
  function isDirtyKonversian() {
    if (S.sesi.phase === 'creating') return true;
    return !!(S.hasPendingSesiWrites && S.hasPendingSesiWrites());
  }

  _lifecycle = { suspend: suspendKonversian, resume: resumeKonversian, isDirty: isDirtyKonversian };
  // Peringatan F5 / tutup tab HANYA saat isDirtyKonversian() (lihat penjaga-tutup.js). Sengaja dipasang langsung ke window,
  // BUKAN lewat S.onGlobal / _bindings: itu dilepas saat modul diparkir, padahal tulisan yang menggantung tetap harus
  // dilindungi dari F5 selagi Konversian terparkir (pola yang sama dengan tetapSaatDraft di crud-produk). Dilepas di unmount().
  if (_penjagaTutup) window.removeEventListener('beforeunload', _penjagaTutup);
  _penjagaTutup = buatPenjagaTutup(isDirtyKonversian);
  window.addEventListener('beforeunload', _penjagaTutup);

  switchSubTab(initialSub || 'cari');
}

/** Dipanggil router.js tiap kali URL sub-route berubah TANPA modul-nya
 * ikut berubah (user klik dari satu sub-tab konversian ke sub-tab lain
 * LEWAT sidebar accordion global, bukan lewat baris subtab bawaan
 * halaman ini yang tetap ada) -- lihat router.js's render() + switchView()
 * yang sama persis di crud-produk/index.js buat pola yang identik. */
export function setSubroute(sub) {
  _switchSubTab?.(sub || 'cari');
  // Klik sub-menu sidebar / goSubTab() = pushState ke path polos, jadi ?sesi= di address bar ke-drop.
  // Ditulis lagi di sini (render() memanggil ini SETELAH pushState). Cuma menambah, tidak pernah membuang.
  _syncSesiUrl?.();
}

// ── Kontrak keep-alive router.js (suspend + resume wajib berpasangan; isDirty opsional) ──────────
// Implementasinya ada di mount() (closure state); ini cuma pintunya. Lihat blok "KEEP-ALIVE" di mount().
export function suspend() { _lifecycle?.suspend(); }
export function resume() { return _lifecycle?.resume(); }
export function isDirty() { try { return _lifecycle ? _lifecycle.isDirty() : false; } catch { return true; } }

export function unmount() {
  // Paling awal: sejak baris ini, restore sesi / sinkron URL milik mount ini yang masih menggantung
  // (fetch belum kelar, event async) tahu dirinya sudah basi. Pointer SENGAJA tidak disentuh di sini:
  // pindah modul bukan alasan melupakan sesi (itulah gunanya pointer).
  _mountGen++;
  _syncSesiUrl = null;
  if (_penjagaTutup) { window.removeEventListener('beforeunload', _penjagaTutup); _penjagaTutup = null; }
  _lepasSesi?.(); _lepasSesi = null;
  _lifecycle = null; // unmount() boleh jalan SETELAH suspend() dan saat DOM terlepas (TTL / LRU / logout): semua langkah di bawah harus tahan itu
  _suspended = false;
  _bodyParked = []; // elemen <body> yang dicabut suspend() ikut dibuang (mereka tidak lagi ada di dokumen)
  try { _mobileNavCleanup?.(); } catch (err) { console.error('unmount konversian: mobile nav cleanup gagal', err); }
  _mobileNavCleanup = null;
  // Lepas semua listener global yang didaftarkan lewat S.onGlobal (paste, klik
  // menu riwayat, Escape modal link-gen, dst). Dijalankan paling awal supaya
  // tetap jalan walau bridge belum kebentuk (mount() crash di tengah).
  const offs = _globalOffs;
  _globalOffs = [];
  offs.forEach(off => { try { off(); } catch (err) { console.error('unmount konversian: lepas listener global gagal', err); } });
  try { _bindings.buang(); } catch (err) { console.error('unmount konversian: buang registry listener gagal', err); }

  const bridge = window.__konvBridge;
  if (bridge) {
    try { bridge.authUnsub?.(); } catch (err) { console.error('unmount konversian: authUnsub gagal', err); }
    try { bridge.sesiCountCleanup?.(); } catch (err) { console.error('unmount konversian: sesiCountCleanup gagal', err); }
    if (bridge.dismissAcOnOutsideClick) document.removeEventListener('click', bridge.dismissAcOnOutsideClick);
    if (bridge.updateOnlineStatus) {
      window.removeEventListener('online', bridge.updateOnlineStatus);
      window.removeEventListener('offline', bridge.updateOnlineStatus);
    }
    try { bridge.unsubscribeFromSesiRealtime?.(); } catch (err) { console.error('unmount konversian: unsubscribeFromSesiRealtime gagal', err); }
  }
  try { window.convFlow?._cleanup?.(); } catch (err) { console.error('unmount konversian: convFlow cleanup gagal', err); }

  // Dua modal ini di-inject langsung ke document.body (bukan container) oleh
  // setupSphRiwayatModal()/setupKonversiRiwayatModal() — kalau gak dihapus
  // di sini, mereka nyisa nempel ke body walau halaman ini udah di-unmount.
  document.getElementById('sph-riwayat-modal')?.remove();
  document.getElementById('konversi-riwayat-modal')?.remove();
  document.getElementById('set-stok-pop')?.remove();
  document.getElementById('set-stok-pop-style')?.remove();

  // pnm-universal.css TIDAK dilepas di sini: itu permanent <link>
  // (id shared-pnm-universal-css) yang dimuat sekali oleh index.html dan dipakai
  // semua halaman yang di-route. Dulu dilepas tiap unmount() karena selector
  // bare/unscoped-nya (header{}, .stat-val, tr/td) bisa bocor ke halaman lain;
  // sekarang semua halaman memang memakai stylesheet itu, dan remove-lalu-reload
  // di tiap navigasi malah bikin halaman lama sempat kehilangan style selama
  // jeda async mount() halaman baru (terbaca sebagai "zoom" kecil tiap pindah
  // modul).

  delete window.__konvBridge;
  delete window.switchTab;
  delete window.openLinkGenModal;
  delete window.convFlow;
  delete window.sphFlow;
  delete window.onSphTabOpen;
  _sphMountToken++; // batalkan install SPH yang masih menunggu chunk
  _switchSubTab = null; // avoid a stale closure over this mount's DOM being callable after teardown
  mountedContainer = null;
}