// Minimal path router. Zero-build: native <script type="module">, native import().
// Each route lazily imports a page module exposing mount(container) / unmount()
// (and optionally setSubroute(sub)). To add a page, register it in ROUTES below.
//
// KEEP-ALIVE (opsional per modul): modul yang juga mengekspor suspend()/resume() (+ isDirty()) tidak
// dibongkar saat pindah modul, melainkan diparkir dan dipasang lagi dengan state utuh. Kontrak lengkap
// dan alasannya ada di blok "KEEP-ALIVE" di bawah; aturan LRU/TTL/draft di keepalive.js. Modul tanpa
// kontrak itu berperilaku seperti biasa (unmount() + mount() ulang).
//
// AUTH: router.js gates ALL routing behind ONE shared login (shared/auth-gate.js) --
// popstate/DOMContentLoaded listeners aren't even attached, and no page module is
// ever mount()ed, until initAuthGate()'s onReady() fires. Page modules have no
// login gate of their own, and the allowed_users whitelist check also lives only
// in the shared gate.
//
// SUB-ROUTES: route format is `/module` OR `/module/sub` (e.g. `/crud-produk/kfa`),
// so the sidebar accordion (app/pages/nav/) can link straight to a module's
// sub-view with a real, bookmarkable, back-button-safe URL. A page opts in by
// exporting an optional `setSubroute(sub)` alongside mount()/unmount() (see
// crud-produk/index.js and konversian/index.js). render() only calls it when it
// exists; for pages without it (dashboard/populasi/stok/kompres-pdf/export-gambar) the sub
// segment is simply ignored.
//
// CLEAN URLS: real path (location.pathname) + History API (pushState/popstate),
// no hash routing. Two things work together so nav clicks don't cause full reloads:
//   1. Deep links / refreshes hit the server for a path that has no real file
//      behind it (e.g. GET /konversian/cari), so vercel.json has a catch-all
//      rewrite back to /index.html (see its own comment); serve.json has the
//      equivalent for local `serve` testing.
//   2. In-app navigation (sidebar + sub-nav + nav search box) uses real
//      <a href="/module"> links. nav.js intercepts clicks on its own links only
//      (this file deliberately does NOT install a blanket document-wide click
//      listener) and dispatches a `pnm:navigate` CustomEvent; this file listens
//      for it and does the pushState + render() itself. Genuine cross-module
//      full-page navigations (konversian's navigateToEditProduk(), crud-produk's
//      "Kembali ke Konversi" button) are real window.location.href navigations on
//      purpose: they need a fresh load so the target page's mount() sees
//      window.location.search cleanly.

import { navMount, navSetActive, navSetDraft } from './pages/nav/nav.js';
// Keep-alive (modul diparkir, bukan dibongkar saat pindah modul): aturan LRU/TTL/draft ada di keepalive.js
// (murni, tanpa DOM, dites di keepalive.test.mjs). Router hanya memegang bagian DOM-nya. Lihat blok
// "KEEP-ALIVE" di bawah.
import { createParkingLot, collectScrollSpots, applyScrollSpots } from './keepalive.js';
import { initAuthGate } from '../shared/auth-gate.js';
// Jaring pengaman biar textbox biasa (search, form field, dst) gak
// disodorin saran password/email tersimpan sama password manager
// browser/extension -- lihat komentar panjang di shared/no-autofill.js
// buat penjelasan root cause-nya. Dipanggil sekali di bawah, sebelum
// initAuthGate() supaya sudah aktif dari gate pertama kali muncul.
import { initNoAutofillGuard } from '../shared/no-autofill.js';
// Versi basi (tab lama vs deploy baru): aset ber-hash yang hilang bikin halaman tampil tanpa CSS sampai
// refresh. Penjelasan lengkap di shared/deploy-skew.js.
import { installDeploySkewGuard, handleStaleBuild, isChunkLoadError } from '../shared/deploy-skew.js';
// Same two registries nav-markup.js already imports to draw the sidebar
// accordion (see app/pages/nav/nav-markup.js's SUBNAV) -- reused here as
// the single source of truth for "is this sub-route real", so router.js
// never has its own separate, driftable copy of the 5/6 valid ids. Any
// module NOT in SUBROUTES below (dashboard/populasi/stok/kompres-pdf/export-gambar)
// simply has no legitimate sub-routes at all -- see isValidSub().
import { CRUD_PRODUK_SUBNAV } from './pages/crud-produk/subnav.js';
import { KONVERSIAN_SUBNAV } from './pages/konversian/subnav.js';
// Aturan segmen ketiga URL (cuma crud-produk/set/<uuid> dan crud-produk/produk/<uuid>) -- lihat route-params.js.
import { splitRest, isValidParam } from './route-params.js';
// Daftar modul (sumber yang sama dengan sidebar): dipakai landingModule() untuk memilih modul pertama yang boleh dibuka akun ini.
import { MODULES } from './pages/home/markup.js';
import { judulHalaman } from './judul-halaman.js';
import { isModuleAllowed, firstAllowedSub, SUBNAV, ADMIN_SUBNAV } from './pages/nav/perm-view.js';

const ROUTES = {
  'kompres-pdf': () => import('./pages/kompres-pdf/index.js'),
  'export-gambar': () => import('./pages/export-gambar/index.js'),
  'uploader-wiki': () => import('./pages/uploader-wiki/index.js'),
  'spek-maker': () => import('./pages/spek-maker/index.js'),
  'rekon-meeting': () => import('./pages/rekon-meeting/index.js'),
  'konversian': () => import('./pages/konversian/index.js'),
  'crud-produk': () => import('./pages/crud-produk/index.js'),
  'dashboard': () => import('./pages/dashboard/index.js'),
  'populasi': () => import('./pages/populasi/index.js'),
  'analytics': () => import('./pages/analytics/index.js'),
  'stok': () => import('./pages/stok/index.js'),
  // Admin saja (is_superuser). Tidak ada di MODULES: sidebar menambahkannya sendiri untuk admin (nav-markup.js).
  'pengaturan': () => import('./pages/pengaturan/index.js'),
};

const SUBROUTES = {
  'crud-produk': CRUD_PRODUK_SUBNAV.map((s) => s.id),
  'konversian': KONVERSIAN_SUBNAV.map((s) => s.id),
  'pengaturan': ADMIN_SUBNAV.pengaturan.map((s) => s.id), // admin saja; dijaga isModuleAllowed, bukan modul_tersembunyi
};

// A sub-route is legitimate only if: no sub was requested at all, OR the
// module has a registry above AND the requested sub is actually in it.
// Anything else -- a module with no sub-routes getting one anyway, or a
// sub id that isn't one of the real ones -- is treated the same as a
// dead top-level route (see `tampered` in render()).
function isValidSub(module, sub) {
  if (!sub) return true;
  const allowed = SUBROUTES[module];
  return !!allowed && allowed.includes(sub);
}

// 'home' RETIRED sesi keenam belas: with the persistent shared nav sidebar
// always showing the module list, home's own page (which was ALSO just a
// grid of the same module list, as cards) was pure duplication — user's own
// words: "pointless to show again the list of the tools". app/pages/home/
// is NOT deleted from disk (still there, unreachable/orphaned — same
// "don't delete until proven fine to" caution applied to old legacy .html
// files earlier in this migration), just disconnected from ROUTES/here.
// Old bookmarks/links to /home redirect to the new default instead of
// hitting the generic "not migrated" fallback message below (that message
// is for routes that were NEVER migrated, not one that was retired).
const RETIRED_REDIRECTS = { 'home': 'dashboard' };

// Sub-route yang dipensiunkan (modulnya sendiri tetap ada). /crud-produk/kategori (tab Kategori & Spesialisasi) dilebur ke list
// Produk sebagai kolom + filter (app/pages/crud-produk/klasifikasi.js). Bookmark / link lama dialihkan ke Produk, bukan jatuh ke
// 404 -- yang juga menaikkan penghitung NOT_FOUND_HITS_KEY (lihat escalateMessage) untuk sesuatu yang bukan salah ketik user.
const RETIRED_SUB_REDIRECTS = { 'crud-produk/kategori': 'crud-produk/produk' };

const DEFAULT_ROUTE = 'dashboard';

// IZIN PER-AKUN (shared/auth-session.js, aturan di app/pages/nav/perm-view.js). INI LAPISAN UI -- data tetap
// dikunci RLS di database (supabase/2026-11-26_izin_akun_modul.sql).
//  - Modul/submodul yang disembunyikan untuk akun ini (allowed_users.modul_tersembunyi) tidak bisa dibuka lewat URL.
//  - /pengaturan hanya untuk admin (is_superuser).
// Izin belum termuat -> modul biasa dianggap boleh (UI tidak sok melarang), /pengaturan dianggap tidak boleh.
// Tujuan saat path kosong / tombol "kembali": DEFAULT_ROUTE kalau boleh, kalau tidak modul pertama di
// sidebar yang boleh dibuka akun ini.
function landingModule() {
  if (isModuleAllowed(DEFAULT_ROUTE)) return DEFAULT_ROUTE;
  const first = MODULES.find((m) => ROUTES[m.id] && isModuleAllowed(m.id));
  return first ? first.id : DEFAULT_ROUTE;
}

// "REMEMBER LAST MODULE" (polishing job -- user report: buka app dari tab
// baru/bookmark ke root selalu jatuh ke Dashboard, jadi harus navigasi ulang
// ke modul yang lagi dikerjain tiap kali). Cuma dipakai buat SATU celah: path
// kosong ("/") pas render() pertama kali jalan di load ini (lihat flag
// `hasResolvedInitialRoute` di currentRoute()). Sengaja TIDAK dipakai untuk:
//   - Deep link eksplisit (/konversian/cari, dst) -- itu HARUS selalu apa
//     adanya, gak boleh dioverride riwayat, sama seperti bookmark/share link
//     manapun.
//   - render() sesudahnya dalam sesi yang sama (popstate/klik nav) -- kalau
//     enggak, nge-back ke "/" via tombol back browser bakal nyangkut balik ke
//     modul yang sama, gak pernah beneran nyampe root.
//   - Re-login setelah logout (stopRouting -> startRouting) -- pathname saat
//     itu sudah apa adanya milik sesi user, bukan sesuatu yang perlu ditimpa.
// Sama seperti NOT_FOUND_HITS_KEY di bawah, dibungkus try/catch: localStorage
// bisa gak kebaca (private mode/quota) -- kalau gitu ya cuma gak keinget,
// bukan error yang gagalin routing.
const LAST_ROUTE_KEY = 'pnm_last_route';

function readLastRoute() {
  try { return localStorage.getItem(LAST_ROUTE_KEY) || null; } catch (err) { return null; }
}

function saveLastRoute(module, sub) {
  try { localStorage.setItem(LAST_ROUTE_KEY, module + (sub ? '/' + sub : '')); } catch (err) { /* localStorage unavailable -- gak fatal, ya cuma gak keinget kali ini */ }
}

const container = document.getElementById('app');
const navContainer = document.getElementById('app-nav');
let currentPage = null; // the mounted module, so we can call .unmount()
let currentModule = null; // which top-level module id currentPage is (separate from route's module -- see render())
let routingEnabled = false; // false while the gate is showing (logged out / not yet authed)
const judulParkir = new Map(); // id modul -> document.title saat ditinggalkan (dipulihkan kalau modul terparkir dipasang lagi)
let currentMounted = false; // true hanya setelah mount() halaman aktif selesai (jalur setSubroute tidak boleh menyentuh halaman setengah jadi)
let renderSeq = 0; // penanda render terbaru: render() lama yang tertinggal (klik nav cepat) harus berhenti, bukan ikut mount
let hasResolvedInitialRoute = false; // lihat LAST_ROUTE_KEY di atas -- cuma render() PERTAMA yang boleh substitusi path kosong

// ── PERCEPTED-SPEED: CSS halaman "diparkir", bukan dibuang ───────────────────────────────
// Tiap halaman memasang <link>/<style> miliknya di mount() dan membuangnya di unmount()
// (supaya selector-nya gak bocor ke halaman lain). Akibatnya SETIAP kembali ke modul yang
// pernah dibuka, mount() harus menunggu stylesheet diunduh/di-parse ulang dulu sebelum
// kontennya muncul. Di sini .remove() elemen style halaman, KHUSUS selama unmount() jalan,
// diganti jadi media="not all" (stylesheet tetap ter-parse di memori tapi tidak berlaku ->
// perilaku visual sama persis dengan dibuang). Begitu modul itu di-mount lagi, media
// dikembalikan SEBELUM mount() dipanggil; loadLink() halaman melihat elemennya sudah ada
// dan langsung lanjut -- tanpa fetch, tanpa flash tanpa-gaya. Tidak ada file halaman yang
// perlu diubah. Elemen 'shared-*' tidak pernah disentuh (memang permanen).
// Modul yang punya cangkang HP sendiri (menu ≡). Rail desktop disembunyikan berdasarkan ROUTE, bukan berdasarkan
// ada/tidaknya dock, supaya tidak berkedip di sela unmount modul lama dan mount modul baru. Dihitung ulang tiap render.
const OWN_MOBILE_NAV = new Set(['dashboard', 'konversian', 'stok', 'crud-produk', 'populasi']);
const parkedStyles = new Map(); // moduleId -> elemen <link>/<style> yang diparkir

function isParkableStyle(el) {
  return !!el && el.parentNode === document.head && !!el.id && !el.id.startsWith('shared-') &&
    ((el.tagName === 'LINK' && /stylesheet/i.test(el.rel || '')) || el.tagName === 'STYLE');
}

function unmountPage(page, moduleId, label) {
  if (!page || typeof page.unmount !== 'function') return;
  const nativeRemove = Element.prototype.remove;
  const parked = [];
  Element.prototype.remove = function () {
    if (isParkableStyle(this)) {
      if (!this.hasAttribute('data-pnm-media')) this.setAttribute('data-pnm-media', this.getAttribute('media') || '');
      this.setAttribute('media', 'not all');
      parked.push(this);
      return undefined;
    }
    return nativeRemove.call(this);
  };
  try {
    page.unmount();
  } catch (err) {
    console.error(label || 'unmount gagal:', err);
  } finally {
    Element.prototype.remove = nativeRemove;
  }
  if (moduleId && parked.length) {
    const list = parkedStyles.get(moduleId) || [];
    parked.forEach((el) => { if (!list.includes(el)) list.push(el); });
    parkedStyles.set(moduleId, list);
  }
}

// Pulihkan satu elemen style yang tadinya diparkir (media="not all").
function unparkEl(el) {
  if (!el.isConnected) return;
  const orig = el.getAttribute('data-pnm-media');
  if (orig) el.setAttribute('media', orig); else el.removeAttribute('media');
  el.removeAttribute('data-pnm-media');
}

// Kembalikan daftar elemen yang dipulihkan (kosong kalau modul ini belum pernah diparkir).
function unparkStyles(moduleId) {
  const list = parkedStyles.get(moduleId);
  if (!list) return [];
  parkedStyles.delete(moduleId);
  list.forEach(unparkEl);
  return list;
}

// ── KEEP-ALIVE: modul diparkir (DOM-nya dilepas ke DocumentFragment), bukan dibongkar ────────
// Rencana: product-manager-design-rebase-plan.md bagian 9. Masalah yang diselesaikan: pindah modul
// (Produk -> Document Maker -> Produk) dulu = unmount() + container.innerHTML = '' + mount() dari nol,
// jadi pencarian, filter, scroll, seleksi, modal terbuka, dan draft form hilang.
//
// KONTRAK MODUL (semua OPSIONAL; modul tanpa kontrak berperilaku PERSIS seperti sebelumnya:
// dibongkar lewat unmount() dan di-mount ulang). Modul ikut keep-alive HANYA kalau mengekspor
// suspend() DAN resume():
//   suspend()  dipanggil saat pindah ke modul lain. Lepas listener tingkat document/window (Ctrl+K,
//              resize, shortcut registry, beforeunload) dan hentikan timer. DOM-nya tidak disentuh:
//              router yang memindahkannya ke fragment. Sinkron.
//   resume()   dipanggil setelah DOM-nya dipasang kembali ke container. Pasang lagi listener tadi;
//              boleh menyegarkan data di latar (boleh async, router TIDAK menunggunya).
//   isDirty()  (opsional) true = ada draft yang belum disimpan. Modul terparkir yang dirty tidak
//              dibuang LRU/TTL dan sidebar menampilkan titik "ada draft".
// Syarat tambahan: unmount() harus tahan dipanggil SETELAH suspend() (listener sudah lepas; hapus ulang
// tidak boleh error) dan saat DOM-nya terlepas dari dokumen, karena modul terparkir yang dibuang
// (LRU/TTL/logout) di-unmount() sungguhan dalam kondisi itu.
//
// Kenapa fragment lepas, bukan display:none: dua modul tidak pernah ada di dokumen bersamaan, jadi tidak
// ada bentrok id (getElementById) maupun kebocoran CSS. Listener yang menempel di elemen dalam tetap hidup.
// CSS modul diparkir dengan cara yang sama seperti parkedStyles di atas (media="not all").
const parkingLot = createParkingLot(); // maks 3 modul, TTL 30 menit, draft tidak dibuang (lihat keepalive.js)
const lastUrl = new Map(); // moduleId -> path+query terakhir modul itu (dipakai klik modul di sidebar)
let activeRoute = { sub: null, param: null }; // sub/param modul AKTIF, disimpan ke entri saat diparkir
let styleBaseline = new Set(); // elemen style yang sudah ada saat modul aktif mulai tampil dan BUKAN miliknya
let sweepTimer = null;
const SWEEP_INTERVAL_MS = 60 * 1000;

const isParkable = (page) => !!page && typeof page.suspend === 'function' && typeof page.resume === 'function';
const pageDirty = (page) => typeof page.isDirty === 'function' && page.isDirty() === true;
const sameRouteValue = (a, b) => (a ?? null) === (b ?? null);
const parkableHeadEls = () => [...document.head.children].filter(isParkableStyle);

function parkEl(el) {
  if (!el.hasAttribute('data-pnm-media')) el.setAttribute('data-pnm-media', el.getAttribute('media') || '');
  el.setAttribute('media', 'not all');
}

// Titik "ada draft" di sidebar mengikuti modul terparkir yang dirty.
function refreshDraftDots() {
  navSetDraft(parkingLot.dirtyIds());
}

// Buang modul terparkir SUNGGUHAN (kena LRU/TTL, atau logout): unmount() dalam kondisi DOM terlepas.
// Style-nya sudah media="not all"; dicatat ke parkedStyles supaya mount() segar berikutnya memulihkannya.
function disposeParked(id, entry) {
  unmountPage(entry.page, id, `unmount gagal (modul terparkir "${id}"):`);
  const list = parkedStyles.get(id) || [];
  entry.styles.forEach((el) => { if (!list.includes(el)) list.push(el); });
  parkedStyles.set(id, list);
  entry.fragment = null;
}

function stopSweepTimerIfIdle() {
  if (!parkingLot.size && sweepTimer) { clearInterval(sweepTimer); sweepTimer = null; }
}

function runSweep() {
  const expired = parkingLot.sweep();
  expired.forEach(({ id, value }) => disposeParked(id, value));
  if (expired.length) refreshDraftDots();
  stopSweepTimerIfIdle();
}

function ensureSweepTimer() {
  if (sweepTimer || !parkingLot.size) return;
  sweepTimer = setInterval(runSweep, SWEEP_INTERVAL_MS);
}

// Keluar dari halaman aktif karena pindah modul: DIPARKIR kalau modulnya ikut kontrak keep-alive dan
// sudah selesai mount; selain itu dibongkar seperti dulu. Sesudahnya `container` selalu kosong.
function parkOrUnmountCurrent() {
  const page = currentPage;
  const id = currentModule;
  const mounted = currentMounted;
  currentPage = null;
  currentModule = null;
  currentMounted = false;
  if (page && id && mounted && isParkable(page)) {
    try {
      page.suspend();
      // Posisi scroll dicatat SEBELUM DOM dilepas: elemen yang dilepas dari dokumen kehilangan scroll-nya,
      // begitu pula #app dan halaman saat isinya tiba-tiba hilang. Pemulihannya di resumeParked().
      const scroll = {
        spots: collectScrollSpots([container, ...container.querySelectorAll('*')]),
        winX: window.scrollX,
        winY: window.scrollY,
      };
      const fragment = document.createDocumentFragment();
      while (container.firstChild) fragment.appendChild(container.firstChild);
      const styles = parkableHeadEls().filter((el) => !styleBaseline.has(el));
      styles.forEach(parkEl);
      const entry = { page, fragment, styles, scroll, sub: activeRoute.sub, param: activeRoute.param };
      const evicted = parkingLot.park(id, entry, { isDirty: () => pageDirty(page) });
      evicted.forEach(({ id: evId, value }) => disposeParked(evId, value));
      ensureSweepTimer();
      refreshDraftDots();
      return;
    } catch (err) {
      console.error(`suspend gagal untuk modul "${id}", dibongkar seperti biasa:`, err);
    }
  }
  unmountPage(page, id);
  container.innerHTML = '';
}

// `entry` = hasil parkingLot.take(moduleId) (diambil caller SEBELUM memarkir halaman aktif, lihat render()).
// Pasang DOM-nya lagi dan resume(), TANPA mount(). false kalau resume() gagal (modul dibongkar dan caller
// mount segar).
function resumeParked(moduleId, entry) {
  entry.styles.forEach(unparkEl);
  container.replaceChildren(entry.fragment);
  // Pulihkan scroll (#app, elemen dalam, halaman) sebelum resume(), supaya modul yang membaca/menggulung
  // sesuatu di resume() melihat posisi yang benar.
  if (entry.scroll) {
    applyScrollSpots(entry.scroll.spots);
    window.scrollTo(entry.scroll.winX, entry.scroll.winY);
  }
  currentPage = entry.page;
  currentModule = moduleId;
  currentMounted = true;
  activeRoute = { sub: entry.sub, param: entry.param };
  // Semua style lain yang ada sekarang (milik modul lain) bukan milik modul ini.
  const own = new Set(entry.styles);
  styleBaseline = new Set(parkableHeadEls().filter((el) => !own.has(el)));
  refreshDraftDots();
  stopSweepTimerIfIdle();
  try {
    const r = entry.page.resume();
    // resume() boleh async (segarkan data di latar): jangan ditunggu, tapi kegagalannya dicatat.
    if (r && typeof r.catch === 'function') r.catch((err) => console.error(`resume (async) gagal untuk "${moduleId}":`, err));
    return true;
  } catch (err) {
    console.error(`resume gagal untuk modul "${moduleId}", di-mount ulang:`, err);
    const page = entry.page;
    currentPage = null;
    currentModule = null;
    currentMounted = false;
    unmountPage(page, moduleId);
    container.innerHTML = '';
    return false;
  }
}

// Logout: semua modul terparkir dibuang (draft pun), supaya data akun sebelumnya tidak tertinggal.
function disposeAllParked() {
  parkingLot.clear().forEach(({ id, value }) => disposeParked(id, value));
  lastUrl.clear();
  stopSweepTimerIfIdle();
  refreshDraftDots();
}

// ── PERCEPTED-SPEED: skeleton instan selama chunk/CSS/data modul baru belum siap ──────────
// Muncul hanya kalau mount() belum menaruh apa-apa setelah 120 ms (navigasi cepat tidak
// berkedip). Otomatis tertimpa oleh container.innerHTML milik halaman.
const SKEL_STYLE_ID = 'pnm-route-skel-style';
function ensureSkelStyle() {
  if (document.getElementById(SKEL_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = SKEL_STYLE_ID;
  st.textContent = '.pnm-route-skel{padding:28px 32px;display:flex;flex-direction:column;gap:14px}' +
    '.pnm-route-skel i{display:block;border-radius:10px;background:var(--border,#e2e4e9);opacity:.45;animation:pnm-skel 1.2s ease-in-out infinite}' +
    '.pnm-route-skel i:nth-child(1){height:28px;width:34%}' +
    '.pnm-route-skel i:nth-child(2){height:84px}' +
    '.pnm-route-skel i:nth-child(n+3){height:44px}' +
    '@keyframes pnm-skel{0%,100%{opacity:.28}50%{opacity:.55}}' +
    '@media (prefers-reduced-motion:reduce){.pnm-route-skel i{animation:none}}';
  document.head.appendChild(st);
}
function scheduleSkeleton(seq) {
  return setTimeout(() => {
    if (seq !== renderSeq || currentMounted || container.childElementCount) return;
    ensureSkelStyle();
    container.innerHTML = '<div class="pnm-route-skel" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>';
  }, 120);
}
function clearSkeleton(timer) {
  clearTimeout(timer);
  container.querySelector(':scope > .pnm-route-skel')?.remove();
}

function currentRoute() {
  let path = location.pathname.replace(/^\/+/, '').replace(/\/+$/, '').trim();
  if (!path && !hasResolvedInitialRoute) {
    const last = readLastRoute();
    if (last) {
      // Validasi dulu sebelum dipakai -- kalau route yang keinget udah gak
      // valid lagi (misal modulnya sempat dibongkar dari ROUTES di rilis
      // berikutnya), mending diam-diam jatuh ke DEFAULT_ROUTE kayak biasa
      // daripada nyeret user ke halaman 404 gara-gara riwayat lama, apalagi
      // itu juga bakal naikin escalateMessage()'s NOT_FOUND_HITS_KEY counter
      // buat sesuatu yang bukan salah ketik user.
      const [lastModule, lastSub] = last.split('/');
      if (ROUTES[lastModule] && isValidSub(lastModule, lastSub || null) && isModuleAllowed(lastModule, lastSub || null)) {
        path = last;
        // Refleksikan balik ke address bar juga (replaceState, bukan
        // pushState -- ini bukan navigasi baru, cuma nunjukin di mana
        // sebenarnya kita "ada") supaya refresh/share URL selanjutnya
        // konsisten sama apa yang kelihatan di layar, bukan diam-diam
        // nunjuk root sementara isinya modul lain.
        history.replaceState({}, '', '/' + path);
      }
    }
  }
  hasResolvedInitialRoute = true;
  const [module, sub, ...rest] = (path || landingModule()).split('/');
  // `rest` is anything past the module/sub pair -- e.g. the
  // "RB999-KE878-B089-U09" in /crud-produk/produk/RB999-KE878-B089-U09.
  // Hampir semua route tidak pernah 3 segmen (lihat ROUTES + SUBROUTES di atas), jadi `rest` yang
  // tidak kosong itu orang yang utak-atik address bar mencari halaman yang tidak ada -- sama seperti
  // modul / sub id yang tidak dikenal, render() menganggap ketiganya `tampered`.
  // PENGECUALIAN: kombinasi modul/sub yang terdaftar di route-params.js (sekarang
  // /crud-produk/set/<uuid> dan /crud-produk/produk/<uuid>) boleh punya TEPAT satu segmen: `param`. Bentuknya dicek sinkron di
  // render() (isValidParam), keberadaannya dicek async lewat hook resolveRoute() milik halaman.
  const { param, extra } = splitRest(rest);
  return { module, sub: sub || null, param, extra };
}

// Single choke point for every in-app path change -- both the internal
// RETIRED_REDIRECTS case below and nav.js's `pnm:navigate` event (see
// listener near the bottom) go through this, so there's exactly one place
// that touches history.*State. `replace: true` swaps the current entry
// (redirects) instead of pushing a new back-button stop; the default push
// is for real navigations (clicking a module/sub-item).
function navigate(path, { replace = false } = {}) {
  if (!routingEnabled) return;
  let target = path.startsWith('/') ? path : '/' + path;
  // KEEP-ALIVE: klik modul di sidebar (path polos satu segmen, mis. "/crud-produk") yang MASIH TERPARKIR
  // membuka URL terakhir modul itu (sub-menu terakhir, modal terakhir), bukan path polos. Klik sub-item
  // (path eksplisit "/modul/sub"), modul yang sedang aktif, dan redirect (replace) tidak diubah.
  if (!replace) {
    const seg = target.replace(/^\/+|\/+$/g, '');
    if (seg && !/[/?#]/.test(seg) && seg !== currentModule && parkingLot.has(seg) && lastUrl.has(seg)) target = lastUrl.get(seg);
  }
  if (!replace && (target === location.pathname || target === location.pathname + location.search)) return; // already there, no-op (avoids a dead history entry)
  if (replace) history.replaceState({}, '', target);
  else history.pushState({}, '', target);
  render();
}

// Route ditolak (tampered / param tidak ada): bongkar halaman aktif lalu tampilkan 404 yang sama
// untuk SEMUA penyebab, supaya dari luar tidak bisa dibedakan "URL ngawur" vs "id-nya tidak ada".
function rejectRoute() {
  unmountPage(currentPage, currentModule);
  currentPage = null;
  currentModule = null;
  currentMounted = false;
  container.innerHTML = '';
  renderNotFound(container);
}

// Modul ada tapi tidak tersedia untuk akun ini (lihat isModuleAllowed). Nav tetap dipasang supaya user bisa
// pindah modul; tidak menyentuh hitungan 404 dan tidak me-logout.
async function renderForbidden(module, sub, seq) {
  unmountPage(currentPage, currentModule);
  currentPage = null;
  currentModule = null;
  currentMounted = false;
  container.innerHTML = '';
  if (navContainer) {
    await navMount(navContainer, module, sub);
    if (seq !== renderSeq) return; // sudah ada navigasi yang lebih baru
    navSetActive(module, sub);
  }
  const tujuan = landingModule();
  const bisaKeTujuan = (tujuan !== module || !!sub) && isModuleAllowed(tujuan);
  const judulTujuan = (MODULES.find((m) => m.id === tujuan) || {}).title || tujuan;
  container.innerHTML = `
    <div class="pnm-403">
      <div class="pnm-403-code">403</div>
      <h1 class="pnm-403-title">Halaman ini tidak tersedia untuk akunmu</h1>
      <p class="pnm-403-msg">Kalau kamu butuh akses, hubungi admin.</p>
      ${bisaKeTujuan ? `<button type="button" class="pnm-403-btn" id="pnm-403-back">Ke ${escapeHtml(judulTujuan)}</button>` : ''}
    </div>
    <style>
      .pnm-403 { max-width: 480px; margin: 90px auto; padding: 40px 32px; text-align: center;
        font-family: 'Inter', system-ui, sans-serif; background: var(--surface, #fff);
        border: 1px solid var(--border, #e2e4e9); border-radius: 16px; }
      .pnm-403-code { font-family: 'JetBrains Mono', monospace; font-size: 64px; font-weight: 700; line-height: 1;
        color: var(--text-muted, #64748b); letter-spacing: -2px; }
      .pnm-403-title { margin: 16px 0 8px; font-size: 18px; font-weight: 600; color: var(--text, #0b1220); }
      .pnm-403-msg { margin: 0 0 20px; font-size: 14px; color: var(--text-secondary, #334155); }
      .pnm-403-btn { padding: 10px 20px; font-size: 14px; font-weight: 600; color: #fff;
        background: var(--accent, #007AFF); border: none; border-radius: 8px; cursor: pointer; }
      .pnm-403-btn:hover { background: var(--accent-hover, #0060df); }
    </style>
  `;
  container.querySelector('#pnm-403-back')?.addEventListener('click', () => navigate('/' + tujuan));
}

// Cek keberadaan param lewat hook opsional `resolveRoute(sub, param)` milik halaman (router sendiri
// tidak punya akses data). Hasil: 'ada' | 'tidak-ada' | 'gagal'.
//  - hook tidak ada / mengembalikan false -> 'tidak-ada' (dianggap tampered).
//  - hook melempar error (jaringan putus, dll.) -> 'gagal': itu BUKAN utak-atik URL, jadi tidak boleh
//    memicu 404 + auto-logout (lihat renderNotFound); cukup pesan error biasa.
async function cekParam(page, sub, param) {
  if (param == null) return 'ada';
  if (typeof page?.resolveRoute !== 'function') return 'tidak-ada';
  try {
    return (await page.resolveRoute(sub, param)) === true ? 'ada' : 'tidak-ada';
  } catch (err) {
    console.error('resolveRoute gagal:', err);
    return 'gagal';
  }
}

function renderParamError() {
  container.innerHTML = `<div style="max-width:520px;margin:60px auto;font-family:sans-serif;">
      <p>Halaman gagal dimuat (tidak bisa memeriksa data). Cek koneksi internet, lalu muat ulang halaman.</p>
    </div>`;
}

// Modul yang sama sudah tampil (ter-mount, atau baru saja dipasang lagi dari parkir) dan hanya sub/param
// yang berubah: biarkan halaman menanganinya di tempat lewat setSubroute(). Pemanggil menjamin
// currentPage punya setSubroute().
async function applyRouteInPlace(sub, param, mySeq) {
  if (param != null) {
    // Halaman sudah ter-mount tapi URL membawa param (klik baris set, tombol Back/Forward browser):
    // tetap cek keberadaannya dulu, supaya id yang sudah dihapus / ngawur tidak lolos lewat jalur cepat ini.
    const page = currentPage;
    const hasil = await cekParam(page, sub, param);
    if (mySeq !== renderSeq) return; // sudah ada navigasi yang lebih baru
    if (hasil === 'tidak-ada') { rejectRoute(); return; }
    if (hasil === 'gagal') {
      // Pemeriksaan gagal (bukan "tidak ada"): halaman dibongkar, pesan error biasa, TANPA hitungan 404 / logout.
      unmountPage(currentPage, currentModule);
      currentPage = null;
      currentModule = null;
      currentMounted = false;
      renderParamError();
      return;
    }
  }
  activeRoute = { sub, param };
  currentPage.setSubroute(sub, param);
}

async function render() {
  if (!routingEnabled) return; // popstate fired while logged out -- ignore, gate owns the screen
  clearPendingKick(); // any earlier "you're about to be logged out" from a previous bad URL no longer applies
  const mySeq = ++renderSeq;
  let { module, sub, param, extra } = currentRoute();
  if (RETIRED_REDIRECTS[module]) {
    module = RETIRED_REDIRECTS[module];
    navigate('/' + module + (sub ? '/' + sub : ''), { replace: true });
    return; // navigate() above already re-runs render() with the new route
  }
  const retiredSub = sub && !extra && param == null && RETIRED_SUB_REDIRECTS[module + '/' + sub];
  if (retiredSub) {
    navigate('/' + retiredSub, { replace: true });
    return;
  }
  const load = ROUTES[module];

  // FIX ("mbalik dengan aman ke crud"): this check used to not exist at
  // all -- an unknown top-level module fell through to the `!load` 404
  // below, but a KNOWN module with a bogus/extra sub-path (e.g.
  // /crud-produk/produk/RB999-KE878-B089-U09) never got that far. It hit
  // the `setSubroute` fast-path right below instead, which only ever reads
  // the module+sub pair and silently ignores anything past it -- so it just
  // quietly re-rendered crud-produk's real "produk" view as if nothing had
  // been typed after it. Checked BEFORE that fast-path (and before nav even
  // mounts) so a tampered URL can never reach it. Same treatment for all
  // three cases -- unknown module, invalid sub, or extra depth -- an
  // unrecognized destination is an unrecognized destination.
  // Segmen ketiga (`param`) cuma sah untuk kombinasi yang terdaftar di route-params.js DAN bentuknya
  // cocok (UUID). Ini baru cek bentuk, sinkron, tanpa database -- keberadaannya dicek di bawah lewat
  // resolveRoute() milik halaman, begitu modulnya tersedia.
  const tampered = !load || extra || !isValidSub(module, sub) || (param != null && !isValidParam(module, sub, param));
  if (tampered) {
    rejectRoute();
    return;
  }

  // Izin per-akun: modul yang disembunyikan untuk akun ini (atau /pengaturan bagi non-admin) tidak dibuka lewat
  // URL. Beda dengan `tampered` di atas: ini bukan URL ngawur, jadi TIDAK menaikkan hitungan 404 dan TIDAK
  // me-logout -- bookmark lama ke modul yang belakangan disembunyikan harus berujung pesan yang jelas, bukan
  // keluar paksa. Dicek SEBELUM saveLastRoute() supaya modul terlarang tidak pernah jadi "modul terakhir".
  if (!isModuleAllowed(module, sub)) {
    document.documentElement.classList.remove('own-mobile-nav'); // halaman "tidak boleh" tak punya menu ≡
    await renderForbidden(module, sub, mySeq);
    return;
  }
  // URL tanpa sub membuka submodul bawaan (yang pertama di registry). Kalau yang itu disembunyikan untuk akun
  // ini, arahkan ke submodul pertama yang boleh, bukan menampilkan yang terlarang.
  if (!sub && module === 'pengaturan') {
    // Pengaturan tidak punya halaman "induk": /pengaturan = User Management, supaya item menu aktifnya jelas.
    navigate('/pengaturan/' + ADMIN_SUBNAV.pengaturan[0].id, { replace: true });
    return;
  }
  if (!sub && SUBNAV[module]) {
    const dest = firstAllowedSub(module);
    if (dest && dest !== SUBNAV[module][0].id) {
      navigate(`/${module}/${dest}`, { replace: true });
      return;
    }
  }

  // module/sub sudah lolos validasi di atas -- titik ini satu-satunya yang
  // kena dua jalur di bawah (setSubroute fast-path MAUPUN mount penuh), jadi
  // paling pas buat "diinget" LAST_ROUTE_KEY. Route 404/tampered di atas
  // sengaja gak pernah nyampe sini -- gak mau nyimpen route yang salah.
  saveLastRoute(module, sub);
  // KEEP-ALIVE: URL terakhir modul ini (path + query), dipakai klik modul di sidebar (lihat navigate()).
  // Sengaja SETELAH validasi/izin di atas: URL ngawur atau terlarang tidak pernah jadi "URL terakhir".
  lastUrl.set(module, location.pathname + location.search);
  runSweep(); // buang modul terparkir yang kedaluwarsa (selain timer berkala)

  document.documentElement.classList.toggle('own-mobile-nav', OWN_MOBILE_NAV.has(module));

  // Nav is mounted ONCE (idempotent — navMount() no-ops on repeat calls with
  // the same container, see nav.js), not per-route like page modules — it's
  // meant to survive across navigations (not per-page). Active-
  // item highlight still updates every render() via navSetActive().
  if (navContainer) {
    await navMount(navContainer, module, sub);
    if (mySeq !== renderSeq) return; // sudah ada navigasi yang lebih baru
    navSetActive(module, sub);
  }

  // Same module already mounted, only the sub-route changed: let the page
  // handle it in place (crud-produk's switchView()/konversian's
  // switchSubTab() are instant, no-refetch tab switches -- a full remount
  // here would needlessly re-fetch everything from Supabase on every
  // sidebar sub-item click, a real perceived-speed regression the whole
  // point of this change shouldn't introduce). Only pages that opted in by
  // exporting setSubroute() take this path; everything else falls through
  // to the normal mount/unmount below exactly as before. `sub` is
  // guaranteed valid for this module by the `tampered` check above.
  if (currentMounted && currentModule === module && currentPage && typeof currentPage.setSubroute === 'function') {
    await applyRouteInPlace(sub, param, mySeq);
    return;
  }

  // KEEP-ALIVE: pindah modul. Halaman aktif DIPARKIR (kalau ikut kontrak) atau dibongkar seperti dulu;
  // setelah baris ini `container` kosong. Kalau modul tujuan masih terparkir, DOM + state-nya dipasang
  // lagi lewat resume() -- TANPA mount(), jadi filter/scroll/seleksi/modal/draft persis seperti ditinggalkan.
  // Modul tujuan DIAMBIL dulu sebelum halaman aktif diparkir: memarkir yang aktif bisa menyingkirkan
  // modul tujuan lewat LRU (kalau kebetulan ia yang bersih tertua), tepat sebelum mau dipasang lagi.
  // JUDUL TAB: ditulis cuma saat PINDAH modul (klik sub-menu di modul yang sama lewat jalur setSubroute di atas tidak
  // menyentuhnya). Judul modul yang ditinggalkan dicatat apa adanya: modul punya hak menulis judulnya sendiri (Konversian
  // memakai nama RS sesi aktif), jadi saat modul terparkir dipasang lagi judul itu yang dipulihkan, bukan judul dasar.
  if (currentModule && currentModule !== module) judulParkir.set(currentModule, document.title);
  const parkedTarget = parkingLot.take(module);
  parkOrUnmountCurrent();
  if (parkedTarget && resumeParked(module, parkedTarget)) {
    document.title = judulParkir.get(module) || judulHalaman(module, MODULES);
    judulParkir.delete(module);
    // Rute yang diminta sama dengan saat diparkir (kasus normal: klik modul -> lastUrl): tidak ada yang
    // perlu dilakukan. Beda (klik sub-item lain, back/forward): arahkan seperti modul yang sudah ter-mount.
    if (!sameRouteValue(sub, activeRoute.sub) || !sameRouteValue(param, activeRoute.param)) {
      if (typeof currentPage.setSubroute === 'function') await applyRouteInPlace(sub, param, mySeq);
    }
    return;
  }
  // Mount segar: judul dasar modul DIPASANG SEBELUM modulnya dimuat, karena Konversian menangkap document.title
  // sebagai judul dasarnya (S.APP_TITLE_BASE) begitu chunk-nya dievaluasi.
  document.title = judulHalaman(module, MODULES);
  judulParkir.delete(module);
  const skelTimer = scheduleSkeleton(mySeq);

  let mod;
  try {
    mod = await load();
  } catch (err) {
    clearSkeleton(skelTimer);
    // Chunk gagal diunduh (koneksi putus / versi baru baru saja dideploy): beri tahu, jangan layar kosong.
    console.error(`gagal memuat modul "${module}":`, err);
    if (isChunkLoadError(err)) handleStaleBuild(); // versi basi: reload sekali (atau banner kalau ada draft)
    if (mySeq === renderSeq) {
      container.innerHTML = `<div style="max-width:520px;margin:60px auto;font-family:sans-serif;">
      <p>Halaman "${module}" gagal diunduh. Cek koneksi internet, lalu muat ulang halaman.</p>
    </div>`;
    }
    return;
  }
  if (mySeq !== renderSeq) { clearTimeout(skelTimer); return; } // user sudah pindah lagi selagi chunk diunduh -> jangan mount halaman ini

  // Param di URL (mis. /crud-produk/set/<uuid> atau /crud-produk/produk/<uuid>, buka langsung / refresh / link dibagikan): cek dulu
  // ke halaman apakah itu benar ada, SEBELUM mount() -- id yang tidak ada tidak pernah sampai ter-mount.
  if (param != null) {
    const hasil = await cekParam(mod, sub, param);
    if (mySeq !== renderSeq) { clearTimeout(skelTimer); return; }
    if (hasil !== 'ada') {
      clearSkeleton(skelTimer);
      if (hasil === 'tidak-ada') renderNotFound(container); else renderParamError();
      return;
    }
  }

  // currentPage/currentModule diisi SEBELUM mount() selesai: kalau user pindah lagi selagi mount() masih
  // berjalan, render() berikutnya bisa meng-unmount halaman ini (dulu: tertinggal terpasang tanpa pegangan).
  currentPage = mod;
  currentModule = module;
  currentMounted = false;
  activeRoute = { sub, param };
  // CSS halaman ini (kalau pernah dibuka) dipasang lagi dari memori, sebelum mount(). Style yang sudah ada
  // SEBELUM mount() dan bukan hasil pemulihan ini milik modul lain: dicatat sebagai baseline supaya saat
  // modul ini diparkir, hanya style miliknya sendiri yang ikut diparkir (lihat parkOrUnmountCurrent).
  const restoredStyles = new Set(unparkStyles(module));
  styleBaseline = new Set(parkableHeadEls().filter((el) => !restoredStyles.has(el)));
  try {
    await mod.mount(container, sub, param);
    if (currentPage === mod) currentMounted = true;
    clearSkeleton(skelTimer);
  } catch (err) {
    clearSkeleton(skelTimer);
    document.documentElement.classList.remove('own-mobile-nav'); // gagal mount = tak ada menu ≡, rail harus kembali
    console.error(`mount gagal untuk modul "${module}":`, err);
    try { mod.unmount?.(); } catch (unmountErr) { console.error('unmount (setelah mount gagal) juga gagal:', unmountErr); }
    if (currentPage === mod) { currentPage = null; currentModule = null; }
    if (mySeq === renderSeq) {
      container.innerHTML = `<div style="max-width:520px;margin:60px auto;font-family:sans-serif;">
      <p>Halaman "${module}" gagal dimuat karena error internal.</p>
      <p>Coba muat ulang halaman. Kalau masih gagal, hubungi admin.</p>
    </div>`;
    }
  }
}

// 404 (sesi lanjutan -- "stop being polite about it"): the old fallback for
// an unrecognized module ("Halaman X belum dipindah ke SPA" + a link to a
// legacy .html that in most cases no longer exists either) read as if the
// app was still mid-migration and apologizing for it. It isn't anymore --
// ROUTES/SUBROUTES above cover every real route. Anything that lands here
// now is either a stale bookmark or someone hand-editing the URL bar to go
// spelunking for hidden pages/IDs, so the message doesn't need to be gentle
// about it -- AND (sesi lanjutan lagi, per report: known module + fake
// sub-path just quietly re-showed the real page, "mbalik dengan aman ke
// crud") it now ends the session instead of just scolding, same rule for
// every module. escalateMessage() keeps a per-browser counter (localStorage,
// survives reloads/new tabs, resets never -- that's the point) and gets
// progressively less patient the more times the SAME browser hits a
// nonexistent route. escapeHtml() exists because the attempted path is
// attacker/user-controlled (comes straight from location.pathname) and the
// old code interpolated it into innerHTML raw.
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

const NOT_FOUND_HITS_KEY = 'pnm_404_hits';
const KICK_SECONDS = 3; // how long the countdown/message shows before logout() actually fires

function escalateMessage(hits) {
  const lines = [
    'Halaman ini tidak ada. Belum pernah ada. Tidak akan pernah ada.',
    'Masih di sini? Sudah dicoba, sudah tidak ada, tetap tidak ada.',
    'Ini percobaan ketiga. URL bar bukan menu rahasia.',
    'Oke, ini mulai personal. Halaman ini benar-benar, sungguh-sungguh tidak ada.',
    'Kita sudah sejauh ini bersama. Halamannya tetap tidak ada.',
  ];
  const idx = Math.min(hits - 1, lines.length - 1);
  return lines[idx];
}

// Single timer pair for the pending auto-logout, so a second bad URL (or a
// real navigation away, via clearPendingKick() at the top of render())
// cancels whatever a PREVIOUS bad URL had scheduled instead of stacking
// multiple logout() calls / countdowns fighting over the same DOM node.
let kickTimeout = null;
let kickInterval = null;

function clearPendingKick() {
  if (kickTimeout) { clearTimeout(kickTimeout); kickTimeout = null; }
  if (kickInterval) { clearInterval(kickInterval); kickInterval = null; }
}

function renderNotFound(container) {
  let hits = 1;
  try {
    hits = (parseInt(localStorage.getItem(NOT_FOUND_HITS_KEY) || '0', 10) || 0) + 1;
    localStorage.setItem(NOT_FOUND_HITS_KEY, String(hits));
  } catch (err) { /* localStorage unavailable (private mode/quota) -- just don't escalate */ }

  const attemptedPath = escapeHtml(location.pathname);
  const attemptNote = hits > 1
    ? `<p class="pnm-404-count">Percobaan ke-${hits} di URL yang gak ada. Sistem mencatat.</p>`
    : '';

  container.innerHTML = `
    <div class="pnm-404">
      <div class="pnm-404-code">404</div>
      <h1 class="pnm-404-title">Tidak ada apa-apa di "${attemptedPath}"</h1>
      <p class="pnm-404-msg">${escalateMessage(hits)}</p>
      ${attemptNote}
      <p class="pnm-404-kick">Karena mengutak-atik URL, kamu bakal di-logout otomatis dalam <span id="pnm-404-countdown">${KICK_SECONDS}</span> detik.</p>
      <button type="button" class="pnm-404-btn" id="pnm-404-back">Kembali ke Dashboard sekarang</button>
    </div>
    <style>
      .pnm-404 {
        max-width: 480px;
        margin: 90px auto;
        padding: 40px 32px;
        text-align: center;
        font-family: 'Inter', system-ui, sans-serif;
        background: var(--surface, #fff);
        border: 1px solid var(--border, #e2e4e9);
        border-radius: 16px;
      }
      .pnm-404-code {
        font-family: 'JetBrains Mono', monospace;
        font-size: 64px;
        font-weight: 700;
        line-height: 1;
        color: var(--danger, #b91c1c);
        letter-spacing: -2px;
      }
      .pnm-404-title {
        margin: 16px 0 8px;
        font-size: 18px;
        font-weight: 600;
        color: var(--text, #0b1220);
        word-break: break-word;
      }
      .pnm-404-msg {
        margin: 0 0 8px;
        font-size: 14px;
        color: var(--text-secondary, #334155);
      }
      .pnm-404-count {
        margin: 0 0 20px;
        font-size: 12px;
        color: var(--text-muted, #64748b);
        font-style: italic;
      }
      .pnm-404-kick {
        margin: 0 0 20px;
        font-size: 13px;
        font-weight: 600;
        color: var(--danger, #b91c1c);
      }
      .pnm-404-btn {
        margin-top: 4px;
        padding: 10px 20px;
        font-size: 14px;
        font-weight: 600;
        color: #fff;
        background: var(--accent, #007AFF);
        border: none;
        border-radius: 8px;
        cursor: pointer;
      }
      .pnm-404-btn:hover { background: var(--accent-hover, #0060df); }
    </style>
  `;

  // Clicking through to Dashboard is a normal navigate() -- render() clears
  // this same pending kick at its top, so choosing to leave cancels the
  // logout. Anyone who just sits on the page (or keeps trying more URLs)
  // still gets thrown out once the countdown below hits zero.
  container.querySelector('#pnm-404-back')?.addEventListener('click', () => {
    navigate('/' + DEFAULT_ROUTE);
  });

  clearPendingKick();
  let remaining = KICK_SECONDS;
  const countdownEl = container.querySelector('#pnm-404-countdown');
  kickInterval = setInterval(() => {
    remaining -= 1;
    if (countdownEl) countdownEl.textContent = String(Math.max(remaining, 0));
  }, 1000);
  kickTimeout = setTimeout(async () => {
    clearPendingKick();
    try {
      await window.PNMAuth?.logout(); // triggers auth-gate's onAuthStateChange -> onLoggedOut -> stopRouting()
    } catch (err) {
      console.error('auto-logout (URL tampering) gagal:', err);
    }
  }, KICK_SECONDS * 1000);
}

let routingStarted = false; // whether the popstate/pnm:navigate listeners have EVER been attached

function startRouting() {
  routingEnabled = true;
  if (navContainer) navContainer.style.display = '';
  if (!routingStarted) {
    routingStarted = true;
    // Back/forward buttons -- pushState (from navigate() above) doesn't
    // fire anything on its own, only the browser's own back/forward does.
    window.addEventListener('popstate', render);
    // Dispatched by nav.js when the user clicks a sidebar/sub-nav/search
    // link -- see this file's header comment ("CLEAN URLS") for why nav.js
    // can't just import navigate() directly (router.js already imports
    // nav.js; going the other way too would make it circular).
    window.addEventListener('pnm:navigate', (e) => navigate(e.detail?.path));
  }
  render(); // covers both first-ever login and re-login after a logout
  startIdlePrefetch();
}

function stopRouting() {
  renderSeq++; // batalkan render() yang masih menunggu (logout di tengah navigasi)
  routingEnabled = false; // render() now no-ops on any popstate/pnm:navigate until startRouting() again
  // Logout while a page was mounted: tear it down and hide nav/content so
  // nothing stale sits behind the gate when it reappears.
  unmountPage(currentPage, currentModule, 'unmount gagal (logout):');
  currentPage = null;
  currentModule = null;
  currentMounted = false;
  container.innerHTML = '';
  // KEEP-ALIVE: modul terparkir ikut dibuang (termasuk yang punya draft) dan URL terakhir dilupakan, supaya
  // akun berikutnya di tab yang sama tidak mewarisi state/DOM/URL akun ini.
  disposeAllParked();
  if (navContainer) navContainer.style.display = 'none';
}

// PREFETCH SPEKULATIF halaman yang hampir pasti dibuka berikutnya. Tanpa ini chunk
// halaman baru mulai diunduh SETELAH gate login + cek allowed_users selesai (rantai
// serial). Di sini import() dipanggil sekarang, paralel dengan proses auth; hasilnya
// di-cache modul-loader, jadi import() di render() nanti langsung selesai. Aman:
// scope modul semua halaman cuma deklarasi (mount() yang bekerja), dan chunk-nya
// file statis publik. Cuma jalan kalau browser ini punya sesi tersimpan (user yang
// akan langsung masuk) -- yang belum login dapat gate login tanpa download ekstra.
function prefetchLikelyRoute() {
  try {
    // Satu sumber kebenaran: shared/boot-hint.js (cek cookie sesi, sinkron di <head>) mengisi <html data-auth>.
    if (document.documentElement.dataset.auth !== 'checking') return;
    let mod = location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
    if (!mod) { const last = readLastRoute(); mod = last ? last.split('/')[0] : DEFAULT_ROUTE; }
    if (RETIRED_REDIRECTS[mod]) mod = RETIRED_REDIRECTS[mod];
    const load = ROUTES[mod];
    if (load) load().catch(() => {});
  } catch (err) { /* prefetch cuma optimasi -- gagal ya diam */ }
}
prefetchLikelyRoute();

// PREFETCH saat hover/fokus/sentuh link sidebar: chunk modul tujuan mulai diunduh sebelum klik
// selesai (import() di-cache modul-loader, jadi render() nanti langsung dapat). Listener
// dipasang di container sidebar saja, bukan document-wide.
function prefetchRoute(mod) {
  if (RETIRED_REDIRECTS[mod]) mod = RETIRED_REDIRECTS[mod];
  const load = ROUTES[mod];
  if (load) load().catch(() => {});
}
function prefetchFromEvent(e) {
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a) return;
  try {
    const u = new URL(a.getAttribute('href'), location.origin);
    if (u.origin !== location.origin) return;
    prefetchRoute(u.pathname.replace(/^\/+/, '').split('/')[0]);
  } catch (err) { /* href aneh -- abaikan */ }
}
if (navContainer) {
  navContainer.addEventListener('pointerover', prefetchFromEvent, { passive: true });
  navContainer.addEventListener('focusin', prefetchFromEvent);
  navContainer.addEventListener('touchstart', prefetchFromEvent, { passive: true });
}

// PREFETCH IDLE: setelah halaman pertama tampil, sisa chunk modul diunduh satu per satu saat
// browser menganggur (modul yang paling sering dipakai duluan). Dilewati di mode hemat data /
// koneksi 2G. Cuma dipanggil setelah login lolos (dari startRouting), bukan untuk tamu.
let idlePrefetchStarted = false;
function startIdlePrefetch() {
  if (idlePrefetchStarted) return;
  idlePrefetchStarted = true;
  try {
    const c = navigator.connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return;
  } catch (err) { /* abaikan */ }
  const first = ['populasi', 'crud-produk', 'konversian', 'dashboard', 'stok'];
  // Modul yang disembunyikan untuk akun ini tidak ikut diunduh di belakang layar.
  const queue = first.concat(Object.keys(ROUTES).filter((m) => !first.includes(m))).filter((m) => ROUTES[m] && isModuleAllowed(m));
  const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 4000 }) : (fn) => setTimeout(fn, 500);
  const step = () => {
    const m = queue.shift();
    if (!m) return;
    ROUTES[m]().catch(() => {});
    idle(step);
  };
  setTimeout(() => idle(step), 1500);
}

window.addEventListener('DOMContentLoaded', () => {
  installDeploySkewGuard({
    // __PNM_BUILD_ID__ diisi scripts/build.mjs lewat esbuild `define`; tidak ada di mode dev.
    buildId: typeof __PNM_BUILD_ID__ !== 'undefined' ? __PNM_BUILD_ID__ : null,
    // Reload otomatis ditahan selagi ada draft belum disimpan (halaman aktif atau modul terparkir).
    isBusy: () => (!!currentPage && pageDirty(currentPage)) || parkingLot.dirtyIds().length > 0,
  });
  initNoAutofillGuard();
  initAuthGate({ onReady: startRouting, onLoggedOut: stopRouting });
});