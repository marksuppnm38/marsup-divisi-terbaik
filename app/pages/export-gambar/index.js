// export-gambar page module: mount(container) / unmount().
// DOM lookups scoped to `container`; auth via PNMAuth.* (sb.from('allowed_users')
// tetap dipanggil langsung lewat pnmSupabase dengan sengaja -- lihat header
// shared/auth-session.js).
//
// AUTH: tidak ada login gate di halaman ini; router.js baru mount() setelah
// shared/auth-gate.js lolos.
//
// STYLE: markup.js/style.css memakai komponen shared pnm-universal.css seperti
// dashboard/stok; style.css hanya berisi bagian spesifik halaman, semuanya di-scope
// di bawah `.eg-page`.
//
// toast() lokal di file ini sekarang pembungkus tipis ke shared/toast.js (PNMToast),
// satu sistem dengan modul lain (dulu implementasi sendiri + #toastRoot).

import { EXPORT_GAMBAR_MARKUP } from './markup.js';
import { mountBulkThumb } from './bulk-thumb.js';
import {
  TEMPLATES, loadImage, loadImageWithRetry, removeBackgroundHighQuality, drawMergedCanvas as coreDrawMergedCanvas,
} from './render-core.js';
import { resolveCodes, stripExtKey } from './resolve-codes.js';

// SECURITY FIX: renderFileList() below renders `f.name` (from File.name,
// the name of a file the user picked/dropped) straight into innerHTML.
// File.name is attacker-controlled the moment a file has been renamed on
// disk to something like `<img src=x onerror=...>` — same class of bug,
// same fix, as kompres-pdf/index.js (see that file's comment for the full
// rationale). Used at every filename interpolation point below.
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const VENDOR_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  '/shared/supabase-client.js',
  '/shared/auth-session.js',
];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Gagal memuat ' + src));
    document.head.appendChild(s);
  });
}

let vendorReady = null;
function ensureVendorScripts() {
  // These are classic (non-module) scripts that build on each other via globals
  // (window.supabase -> window.pnmSupabase -> window.PNMAuth), so they must load
  // strictly in order — unlike kompres-pdf's independent vendor libs, these can't
  // be Promise.all'd.
  if (window.PNMAuth && window.pnmSupabase) return Promise.resolve();
  if (!vendorReady) {
    vendorReady = VENDOR_SCRIPTS.reduce(
      (chain, src) => chain.then(() => loadScript(src)),
      Promise.resolve()
    );
  }
  return vendorReady;
}

// Sesi kesembilan belas: sekarang ikut pola dashboard/stok -- load
// pnm-universal.css (buat .page-head/.card/.btn/.field-input/.stat-pill/
// .pw-topbar dkk yang dipakai markup.js yang baru) + Google Fonts (Inter/
// JetBrains Mono, id+href SAMA PERSIS kayak dashboard/konversian/stok biar
// beneran satu <link> kalau kebetulan aktif bareng), keduanya dilepas di
// unmount(). Tabler icons TIDAK perlu di-load di sini -- nav.js udah
// muatin 'shared-tabler-icons' secara global SEBELUM mount() halaman
// manapun dipanggil (lihat router.js's render()). style.css halaman ini
// sendiri (sisa CSS yang bener-bener spesifik: file-list/chip/canvas/
// toast) tetap punya link terpisah, id 'page-export-gambar-style', SEKARANG
// fully scoped di bawah `.eg-page` -- nol bare selector (lihat style.css),
// jadi remove()-nya di unmount() adalah lapis pertahanan kedua, bukan
// satu-satunya (beda dari sebelum sesi ini, waktu itu satu-satunya).
const SHARED_LINKS = [
  { id: 'shared-google-fonts', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400&display=swap' },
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
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
}

function ensureStyle() {
  const ownStyle = new Promise((resolve) => {
    if (document.getElementById('page-export-gambar-style')) return resolve();
    const link = document.createElement('link');
    link.id = 'page-export-gambar-style';
    link.rel = 'stylesheet';
    link.href = new URL('./style.css', import.meta.url).href;
    link.onload = () => resolve();
    link.onerror = () => resolve(); // don't block forever if this fails
    document.head.appendChild(link);
  });
  return Promise.all([ownStyle, ...SHARED_LINKS.map(({ id, href }) => loadLink(id, href))]);
}

let mountedContainer = null;
let activeObserver = null;
let containerHandlers = null;   // listener delegasi di container -- dilepas di unmount()
let docPasteHandler = null;     // listener paste di document (paste jatuh ke elemen fokus, bukan container) -- dilepas di unmount()
// FIX (sesi lanjutan, bug ditemukan lewat testing browser beneran): guard
// buat async operation yang nyambung setelah user udah pindah halaman.
// loadFileList() (dipanggil di bawah, fire-and-forget) nge-fetch dari
// Supabase Storage -- kalau user navigasi PERGI dari export-gambar SEBELUM
// fetch itu kelar (gampang kejadian sekarang, navigasi antar-modul udah
// instant lewat nav baru, beda dari dulu yang full page reload), promise-nya
// tetep resolve belakangan dan nyoba nulis ke DOM yang udah bukan punya
// export-gambar lagi (container.innerHTML-nya udah diganti markup halaman
// lain sama router.js) -- `container.querySelector('#searchInput')`
// balikin null, `.value`-nya throw "Cannot read properties of null". Sama
// buat toast()'s `#toastRoot`. Diset false di unmount(), dicek di titik-
// titik yang nyambung DOM manipulation abis `await` sebelum benar-benar
// nulis apa pun.
let isMounted = false;
let unmountBulkThumbFn = null;  // tab Bulk (bulk-thumb.js)

// Cache daftar file bucket di level modul (bertahan antar mount/unmount halaman). Dulu tiap buka
// halaman me-list SELURUH bucket lagi dari nol -- ribuan file, halaman demi halaman berurutan.
// Dipakai kalau umurnya < FILE_LIST_TTL_MS; reloadFiles() (dipanggil Bulk sebelum memeriksa) selalu
// memaksa ambil baru, jadi data yang dipakai untuk render massal tetap segar.
const FILE_LIST_TTL_MS = 5 * 60 * 1000;
let fileListCache = null; // { files: [{id,name}], at: ms }

export async function mount(container) {
  mountedContainer = container;
  isMounted = true;
  // Sesi kesepuluh fix (FOUC/flash bug — sama kelas bug yang dibenerin di
  // app/pages/home/index.js): ensureStyle() sekarang di-await, paralel
  // sama ensureVendorScripts() (dua-duanya independen, gak saling nunggu).
  await Promise.all([ensureStyle(), ensureVendorScripts()]);
  container.innerHTML = EXPORT_GAMBAR_MARKUP;

      // SECURITY FIX: bucket "thumbnails" SEKARANG PRIVATE (dulu public, key by
      // kode_asli, siapa aja bisa GET langsung tanpa login). URL/anon key project
      // sendiri memang publik (dilindungi RLS di server) dan sudah tersedia dari
      // shared/supabase-client.js — jadi dipakai dari situ langsung, gak perlu
      // dobel-declare di sini. Gambar individual sekarang diambil lewat signed URL
      // (window.PNM_getSignedUrl, lihat getSupabaseImageUrl() di bawah), bukan lagi
      // URL public deterministik.
      const SUPABASE_URL = window.PNM_SUPABASE_URL;
      const THUMBNAILS_BUCKET = "thumbnails";
      // Template per brand. `file` = nama file di bucket "thumbnails" (private,
      // diambil via signed URL). `box` = area kotak putih di template (fraksi
      // 0..1 dari lebar/tinggi kanvas) tempat gambar produk disusun.
      //  - robust: hasil pengukuran piksel kotak putih (persegi panjang).
      //  - adler : kotak putihnya jajargenjang miring, jadi `box` = persegi
      //    panjang terbesar yang muat DI DALAM jajargenjang itu (x 220-858,
      //    y 295-785 dari 1080px) supaya gambar gak keluar dari tepi miring.
      let currentTemplate = "robust";
  
      const sb = window.pnmSupabase;

      // ══════════════════════════════════════════
      // AUTH — sesi kesembilan belas: per-page gate (gateWrap/appWrap/
      // loginFormWrap/checkWhitelistAndShowApp/local onAuthStateChange)
      // DIHAPUS SELURUHNYA. router.js gak pernah mount() modul ini sampai
      // shared/auth-gate.js konfirmasi sesi valid + whitelisted duluan --
      // begitu mount() jalan, sesi SUDAH PASTI ada. Langsung loadFileList().
      // ══════════════════════════════════════════
      // Daftar bucket TIDAK dimuat saat halaman dibuka: tab Satuan tidak membutuhkannya
      // (lihat resolve-codes.js). Dimuat saat "Cari manual" dibuka; tab Bulk memuat sendiri.
      // Input kode (auto, tanpa tombol "Terapkan"): textarea dibaca otomatis
      // setelah paste / berhenti mengetik. Tiap kode dicocokkan ke nama file
      // (kode_asli) lalu, kalau tidak ketemu, ke tabel produk (kode_produk).
      // codeIds = id bucket yang berasal dari textarea, supaya pilihan manual
      // dari daftar & gambar tempel tidak ikut tertimpa waktu textarea berubah.
      let codeIds = [];
      let applyRun = 0;
      let codeTimer = null;
      function setCodeStatus(text, kind) {
          const el = container.querySelector('#codeStatus');
          if (!el) return;
          el.textContent = text || "";
          el.dataset.kind = kind || "";
      }
      async function applyCodes() {
          if (!isMounted) return;
          const run = ++applyRun;
          const raw = container.querySelector('#bulkInput').value;
          const lines = [...new Set(raw.split(/[\s,;+]+/).map(t => t.trim()).filter(Boolean))]
              .filter(t => t.toUpperCase() !== "KODE"); // header kolom ikut ke-paste

          const prev = new Set(codeIds);
          const keep = selectedIds.filter(id => !prev.has(id)); // pilihan manual + gambar tempel
          const commit = (ids) => {
              selectedIds.length = 0;
              keep.forEach(id => selectedIds.push(id));
              ids.forEach(id => selectedIds.push(id));
              codeIds = ids.slice();
              selectionChanged();
          };

          if (!lines.length) { commit([]); setCodeStatus("", ""); return; }
          setCodeStatus("Mencocokkan kode…", "");
          let result;
          try {
              result = await resolveCodes({
                  lines,
                  index: fileIndex,
                  lookupProduk: lookupByKodeProduk,
                  // sekalian mengisi cache signed URL, jadi unduhan gambar tidak sign ulang
                  signPaths: (paths) => window.PNM_getSignedUrls(THUMBNAILS_BUCKET, paths),
                  searchName: searchBucket,
              });
          } catch (err) {
              console.error("[ERROR] Gagal mencocokkan kode:", err);
              if (isMounted && run === applyRun) setCodeStatus("Gagal mencocokkan kode. Coba lagi.", "warn");
              return;
          }
          if (!isMounted || run !== applyRun) return;
          const { byLine, labels, notFound, dbError } = result;
          labels.forEach((kode, id) => { produkLabel[id] = kode; }); // label = kode produk yang diketik
          if (dbError) toast(dbError.message || "Gagal mencocokkan kode produk.", "error");

          const matched = [...new Set(lines.map(l => byLine.get(l)).filter(Boolean))];
          const room = Math.max(0, MAX_IMAGES - keep.length);
          const used = matched.filter(id => !keep.includes(id)).slice(0, room);
          const overflow = matched.filter(id => !keep.includes(id)).length - used.length;
          commit(used);

          const parts = [`${used.length} gambar dipilih`];
          if (overflow > 0) parts.push(`${overflow} kode melebihi batas ${MAX_IMAGES}, diabaikan`);
          if (notFound.length) parts.push(`tidak ditemukan: ${notFound.join(", ")}`);
          setCodeStatus(parts.join(" · "), notFound.length || overflow > 0 ? "warn" : "ok");
      }

      // Pilihan berubah (kode, daftar, gambar tempel) -> segarkan daftar, slot, dan preview otomatis.
      function selectionChanged() {
          renderFileList();
          renderChips();
          prefetchSelected();
          schedulePreview();
      }
      let previewTimer = null;
      function schedulePreview(delay = 200) {
          clearTimeout(previewTimer);
          previewTimer = setTimeout(() => { if (isMounted) mergeAndPreview(); }, delay);
      }
  
      // Toast notification helper — feedback ke user, bukan cuma console.
      // Pembungkus ke shared/toast.js; arg ketiga boleh angka (durasi ms) atau { detail, duration }.
      function toast(message, type = "error", extra) {
          const opts = typeof extra === "number" ? { duration: extra } : extra;
          if (window.PNMToast) { window.PNMToast.show(message, type, opts); return; }
          loadScript('/shared/toast.js')
              .then(() => window.PNMToast && window.PNMToast.show(message, type, opts))
              .catch(() => {});
      }
  
      function setButtonLoading(btn, isLoading, loadingLabel) {
          if (isLoading) {
              btn.dataset.originalHtml = btn.innerHTML;
              btn.disabled = true;
              btn.innerHTML = `<span class="btn-text">${loadingLabel}</span><span class="btn-icon" aria-hidden="true"><span class="spinner"></span></span>`;
          } else {
              btn.disabled = false;
              if (btn.dataset.originalHtml) btn.innerHTML = btn.dataset.originalHtml;
          }
      }
  
      let allFiles = [];       // {id, name} — id & name sama-sama kode_asli (nama file tanpa ekstensi)
      const selectedIds = [];  // max 4
      const MAX_IMAGES = 4;

      // ── KODE PRODUK <-> kode_asli ──
      // File di bucket dinamai kode_asli, tapi user kerjanya pakai kode produk
      // (mis. RB32-KE861-B002-U07). produkLabel: fileId (kode_asli) -> kode_produk,
      // dipakai buat tampilan chip & nama file export. null = tidak ketemu / ambigu
      // (1 kode_asli dipakai >1 produk) -> tampilan & nama file jatuh ke kode_asli.
      const produkLabel = {};
      async function produkRest(query) {
          const session = await PNMAuth.getSession();
          if (!session) throw new Error("Sesi login habis, silakan masuk lagi.");
          const res = await fetch(`${SUPABASE_URL}/rest/v1/produk?${query}`, {
              headers: { apikey: window.PNM_SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
          });
          if (res.status === 401) throw new Error("Sesi login habis, silakan masuk lagi.");
          if (!res.ok) throw new Error(`Gagal mengambil data produk (HTTP ${res.status})`);
          return res.json();
      }
      const inList = (arr) => encodeURIComponent(arr.map(c => '"' + String(c).replace(/["\\]/g, "") + '"').join(","));
      // kode_produk -> {kode_produk, kode_asli}; key Map = kode_produk UPPERCASE
      async function lookupByKodeProduk(codes) {
          const map = new Map();
          for (let i = 0; i < codes.length; i += 50) {
              const part = codes.slice(i, i + 50);
              const rows = await produkRest(`kode_produk=in.(${inList(part)})&select=kode_produk,kode_asli&limit=${part.length}`);
              rows.forEach(r => map.set(String(r.kode_produk).toUpperCase(), r));
          }
          return map;
      }
      // Cari satu nama file di bucket (case-insensitive, difilter di server).
      async function searchBucket(term) {
          const session = await PNMAuth.getSession();
          if (!session) throw new Error("Sesi login habis, silakan masuk lagi.");
          const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${THUMBNAILS_BUCKET}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", apikey: window.PNM_SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
              body: JSON.stringify({ prefix: "", search: term, limit: 20 }),
          });
          if (!res.ok) throw new Error(`Gagal mencari file (HTTP ${res.status})`);
          return (await res.json()).map(o => o.name);
      }
      // isi produkLabel buat id bucket yang belum punya (kode_asli -> kode_produk)
      async function resolveLabels(ids) {
          const need = ids.filter(id => !isCustomId(id) && !(id in produkLabel));
          for (let i = 0; i < need.length; i += 50) {
              const part = need.slice(i, i + 50);
              const rows = await produkRest(`kode_asli=in.(${inList(part)})&select=kode_produk,kode_asli&order=kode_produk.asc&limit=1000`);
              const by = new Map();
              rows.forEach(r => { if (!by.has(r.kode_asli)) by.set(r.kode_asli, []); by.get(r.kode_asli).push(r.kode_produk); });
              part.forEach(id => { const l = by.get(id); produkLabel[id] = l && l.length === 1 ? l[0] : null; });
          }
      }
  
      // Nama file template ini sendiri juga hidup di bucket "thumbnails" yang sama,
      // jadi harus difilter supaya nggak nongol sebagai "produk" di daftar pilihan.
      const EXCLUDED_FILENAMES = new Set(Object.values(TEMPLATES).map(t => t.file));
  
      const LIST_PAGE = 1000;
      const LIST_PARALLEL = 4; // halaman yang diminta bersamaan
      // Ambil SEMUA halaman. Halaman pertama dulu (tahu apakah ada lanjutannya), lalu sisanya dalam
      // gelombang paralel sampai ketemu halaman yang tidak penuh. Dulu: satu-satu berurutan.
      async function fetchAllListPages(url, session) {
          const fetchPage = async (offset) => {
              const response = await fetch(url, {
                  method: "POST",
                  headers: {
                      "Content-Type": "application/json",
                      "apikey": window.PNM_SUPABASE_ANON_KEY,
                      "Authorization": `Bearer ${session.access_token}`,
                  },
                  // prefix wajib diisi walau kosong (artinya: list semua file di root bucket)
                  body: JSON.stringify({ prefix: "", limit: LIST_PAGE, offset, sortBy: { column: "name", order: "asc" } }),
              });
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              return response.json();
          };
          const first = await fetchPage(0);
          if (!Array.isArray(first)) return first;
          let data = first;
          if (first.length < LIST_PAGE) return data;
          for (let next = LIST_PAGE; ; next += LIST_PAGE * LIST_PARALLEL) {
              const offsets = Array.from({ length: LIST_PARALLEL }, (_, i) => next + i * LIST_PAGE);
              const pages = await Promise.all(offsets.map(fetchPage));
              let done = false;
              for (const page of pages) {
                  if (!Array.isArray(page)) { done = true; break; }
                  data = data.concat(page);
                  if (page.length < LIST_PAGE) { done = true; break; }
              }
              if (done) return data;
          }
      }

      const filesFromListing = (data) => data
          .filter(obj => obj.name && !EXCLUDED_FILENAMES.has(obj.name) && obj.id) // obj.id null = folder, bukan file
          .map(obj => {
              const kode = obj.name.replace(/\.[a-z0-9]{2,5}$/i, ""); // buang ekstensi buat display
              return { id: kode, name: kode };
          });

      // Indeks id (tanpa ekstensi, lowercase) -> file. Terisi hanya kalau daftar sudah pernah dimuat.
      let fileIndex = new Map();
      function rebuildFileIndex() {
          fileIndex = new Map();
          allFiles.forEach(f => { const k = stripExtKey(f.id); if (!fileIndex.has(k)) fileIndex.set(k, f); });
      }

      // Satu pemuatan daftar pada satu waktu; semua yang butuh daftar menunggu promise yang sama.
      let filesPromise = null;
      function ensureFiles() {
          if (allFiles.length) return Promise.resolve(true);
          if (!filesPromise) filesPromise = loadFileList({ useCache: true }).finally(() => { filesPromise = null; });
          return filesPromise;
      }

      async function loadFileList({ useCache = false } = {}) {
          if (useCache && fileListCache && Date.now() - fileListCache.at < FILE_LIST_TTL_MS) {
              allFiles = fileListCache.files;
              rebuildFileIndex();
              renderFileList();
              return true;
          }
          console.log("[INFO] Mengambil daftar file dari Supabase Storage...");
          const url = `${SUPABASE_URL}/storage/v1/object/list/${THUMBNAILS_BUCKET}`;
          try {
              // Ambil token fresh tiap request (bukan cached), sama kayak pola getFreshToken()
              // di konversian.js -- kalau tab lama di-background terus token expire, ini tetap benar.
              const session = await PNMAuth.getSession(); // dulu: sb.auth.getSession() langsung
              if (!isMounted) return; // sama alasan (lihat isMounted's komentar) -- await pertama di fungsi ini
              if (!session) { window.PNMAuth.logout(); return; } // trigger shared gate via router.js's onLoggedOut, bukan showGateMsg() lokal (sudah dihapus)
              // Paginasi: bucket bisa > 1000 file. Tanpa ini, file ke-1001 dst dianggap
              // "tidak ada" (fatal buat overview Bulk). sortBy name asc = urutan stabil.
              const data = await fetchAllListPages(url, session);
              if (!isMounted) return; // user udah pindah halaman sebelum fetch ini kelar -- lihat isMounted's komentar di atas
              if (!Array.isArray(data) || !data.length) {
                  toast("Daftar file kosong atau tidak ditemukan.", "error");
                  return;
              }
              allFiles = filesFromListing(data);
              fileListCache = { files: allFiles, at: Date.now() };
              rebuildFileIndex();
              renderFileList();
              // applyCodes() menunggu ensureFiles() sendiri, jadi tidak perlu dipicu ulang dari sini.
              return true;
          } catch (error) {
              console.error("[ERROR] Gagal mengambil daftar file dari Supabase Storage!", error);
              if (!isMounted) return; // sama alasan -- jangan toast() ke halaman yang udah bukan ini lagi
              toast("Gagal memuat daftar file. Coba muat ulang halaman.", "error");
              return false;
          }
      }
  
      const LIST_RENDER_MAX = 200; // ribuan baris DOM per klik bikin UI tersendat
      function renderFileList() {
          if (!container.querySelector('.eg-browse').open) return; // tertutup = tidak perlu digambar
          if (!allFiles.length) {
              container.querySelector('#fileList').innerHTML = `<div class="eg-file-list-empty">${filesPromise ? "Memuat daftar gambar…" : "Daftar belum dimuat."}</div>`;
              return;
          }
          const query = container.querySelector('#' + "searchInput").value.toLowerCase();
          const listEl = container.querySelector('#' + "fileList");
          const filtered = allFiles.filter(f => f.name.toLowerCase().includes(query));
  
          if (filtered.length === 0) {
              listEl.innerHTML = `<div class="eg-file-list-empty">Tidak ada hasil yang cocok.</div>`;
              return;
          }
  
          const more = filtered.length - LIST_RENDER_MAX;
          listEl.innerHTML = filtered.slice(0, LIST_RENDER_MAX).map(f => {
              const isSelected = selectedIds.includes(f.id);
              const isDisabled = !isSelected && selectedIds.length >= MAX_IMAGES;
              return `
                  <div class="eg-file-item ${isSelected ? "selected" : ""} ${isDisabled ? "disabled" : ""}"
                       role="option" aria-selected="${isSelected}"
                       ${isDisabled ? "" : `data-action="toggle-file" data-id="${escapeHtml(f.id)}"`}>
                      <span class="eg-check" aria-hidden="true">${isSelected ? "✓" : ""}</span>
                      <span class="eg-name">${escapeHtml(f.name)}</span>
                  </div>`;
          }).join("") + (more > 0 ? `<div class="eg-file-list-empty">${more} file lagi, ketik untuk mempersempit.</div>` : "");
      }
  
      function toggleFile(id) {
          const idx = selectedIds.indexOf(id);
          if (idx > -1) {
              selectedIds.splice(idx, 1);
              if (isCustomId(id)) { delete customImages[id]; delete imageCache[id]; }
          } else {
              if (selectedIds.length >= MAX_IMAGES) {
                  toast(`Maksimal ${MAX_IMAGES} gambar per template.`, "error");
                  return;
              }
              selectedIds.push(id);
          }
          selectionChanged();
      }
  
      // 4 slot tetap (bukan chip yang melebar): kelihatan jelas "maks 4" dan urutannya.
      const thumbCache = {};   // fileId -> dataURL kecil (diisi setelah overlay selesai diproses)
      function renderChips() {
          const el = container.querySelector('#' + "selectedChips");
          if (!el) return;
          const tiles = [];
          for (let i = 0; i < MAX_IMAGES; i++) {
              const id = selectedIds[i];
              if (id === undefined) {
                  tiles.push(`<div class="eg-slot empty" aria-hidden="true"><span class="eg-slot-n">${i + 1}</span><div class="eg-slot-img"><i class="ti ti-plus"></i></div><span class="eg-slot-name">Kosong</span></div>`);
                  continue;
              }
              const file = allFiles.find(f => f.id === id);
              const custom = customImages[id];
              const raw = custom ? custom.name : (produkLabel[id] || (file ? file.name : id));
              const name = escapeHtml(raw);
              const th = custom ? custom.thumb : thumbCache[id];
              tiles.push(`<div class="eg-slot filled"><span class="eg-slot-n">${i + 1}</span><div class="eg-slot-img">${th ? `<img src="${th}" alt="">` : `<i class="ti ti-photo"></i>`}</div><span class="eg-slot-name" title="${name}${custom ? "" : ` → file: ${escapeHtml(id)}.png`}">${name}</span><button type="button" class="eg-slot-x" aria-label="Hapus ${name}" data-action="toggle-file" data-id="${escapeHtml(id)}"><i class="ti ti-x" aria-hidden="true"></i></button></div>`);
          }
          el.innerHTML = tiles.join("");
      }
      // Cache supaya gambar yang sama tidak difetch ulang ke Google
      const imageCache = {};
  
      function getSupabaseImageUrl(kode) {
          // SECURITY FIX: bucket "thumbnails" sekarang PRIVATE -- URL public
          // deterministik gak jalan lagi. Perlu signed URL (window.PNM_getSignedUrl,
          // shared/supabase-client.js), jadi fungsi ini sekarang ASYNC. Path yang
          // dikirim ke Storage API HARUS mentah (bukan encodeURIComponent) -- SDK-nya
          // sendiri yang urus encoding pas bikin request.
          return window.PNM_getSignedUrl(THUMBNAILS_BUCKET, `${kode}.png`);
      }
  
      // Load gambar dengan retry + exponential backoff, khusus menangani 429
  
      // Ambil overlay (sudah diproses hapus background) dengan cache per fileId
      // Permintaan yang sedang berjalan dibagi: prefetch saat memilih + preview yang memanggil id yang sama
      // tidak lagi mengunduh/memproses gambar dua kali. Gagal = tidak disimpan, jadi bisa dicoba lagi.
      const overlayInflight = new Map();
      function getOverlayCanvasCached(kode) {
          if (imageCache[kode]) return Promise.resolve(imageCache[kode]);
          if (overlayInflight.has(kode)) return overlayInflight.get(kode);
          const p = (async () => {
              const overlaySrc = await getSupabaseImageUrl(kode);
              // cache:'reload' = selalu ambil dari server, bukan salinan HTTP-cache browser: gambar produk
              // sering diganti (Konversi / Product Manager) di path yang sama, dan hasil export tidak boleh basi.
              const overlayImg = await loadImageWithRetry(overlaySrc, 4, 800, { cache: 'reload' });
              const processedOverlay = await removeBackgroundHighQuality(overlayImg);
              imageCache[kode] = processedOverlay;
              thumbCache[kode] = makeThumb(processedOverlay);
              return processedOverlay;
          })().finally(() => overlayInflight.delete(kode));
          overlayInflight.set(kode, p);
          return p;
      }
      // Mulai unduh+proses gambar terpilih SEKARANG (tanpa menunggu debounce preview). Error sengaja
      // ditelan di sini; mergeAndPreview() yang memanggil lagi akan menampilkan galatnya ke user.
      function prefetchSelected() {
          selectedIds.forEach(id => {
              if (isCustomId(id) || !isValidFileId(id) || imageCache[id]) return;
              getOverlayCanvasCached(id).catch(() => {});
          });
      }
  
      // Memotong ruang kosong/transparan di sekeliling objek, supaya saat di-fit ke sel
      // grid, objeknya mengisi ruang secara maksimal (bukan ikut ruang kosong di sekitarnya).
      // Menyusun 1–4 overlay dalam grid, DI DALAM kotak putih template (koordinat
      // diukur langsung dari template: x 16.6%–86.2%, y 22%–65.2% dari kanvas).
      // Zona ini tetap sama untuk semua jumlah gambar — hanya grid di dalamnya yang berubah.
      function drawMergedCanvas(templateImg, overlayCanvases, BOX, targetCanvas) {
          // targetCanvas dipakai tab Bulk (render di luar layar); default = kanvas preview.
          // Logika gambar ada di render-core.js (dipakai bersama modul Uploader Wiki).
          return coreDrawMergedCanvas(templateImg, overlayCanvases, BOX, targetCanvas || container.querySelector('#' + "finalCanvas"));
      }
  
      // ── GAMBAR DARI LUAR BUCKET (paste / drag-drop / pilih file) ──
      // Gambar custom dikasih id "paste:N" dan langsung dimasukkan ke imageCache
      // (sudah lewat removeBackground + trim, sama kayak gambar bucket), jadi
      // getOverlayCanvasCached()/mergeAndPreview() gak perlu tahu bedanya.
      const customImages = {};   // id -> { name, thumb }
      let customCounter = 0;
      function isCustomId(id) { return typeof id === "string" && id.startsWith("paste:"); }

      function makeThumb(canvas) {
          const s = Math.min(1, 40 / Math.max(canvas.width, canvas.height));
          const t = document.createElement("canvas");
          t.width = Math.max(1, Math.round(canvas.width * s));
          t.height = Math.max(1, Math.round(canvas.height * s));
          t.getContext("2d").drawImage(canvas, 0, 0, t.width, t.height);
          return t.toDataURL("image/png");
      }

      async function addImageFiles(files) {
          for (const file of files) {
              if (selectedIds.length >= MAX_IMAGES) {
                  toast(`Maksimal ${MAX_IMAGES} gambar per template.`, "error");
                  break;
              }
              const url = URL.createObjectURL(file);
              try {
                  const img = await loadImage(url);
                  const processed = await removeBackgroundHighQuality(img);
                  if (!isMounted) return;
                  if (selectedIds.length >= MAX_IMAGES) {
                      toast(`Maksimal ${MAX_IMAGES} gambar per template.`, "error");
                      break;
                  }
                  const n = ++customCounter;
                  const id = `paste:${n}`;
                  const base = (file.name || "").replace(/\.[a-z0-9]{2,5}$/i, "");
                  imageCache[id] = processed;
                  customImages[id] = {
                      name: base && base.toLowerCase() !== "image" ? base : `Gambar ${n}`,
                      thumb: makeThumb(processed),
                  };
                  selectedIds.push(id);
                  selectionChanged();
              } catch (err) {
                  console.error("[ERROR] Gagal membaca gambar dari luar bucket:", err);
                  if (isMounted) toast("Gagal membaca gambar itu.", "error");
              } finally {
                  URL.revokeObjectURL(url);
              }
          }
      }

      const imageFilesOf = (list) => [...(list || [])].filter(f => f.type && f.type.startsWith("image/"));

      // kode_asli tervalidasi longgar — cukup pastikan nggak kosong/aneh sebelum dipakai di URL
      function isValidFileId(id) {
          return typeof id === "string" && id.trim().length > 0;
      }
  
      let canvasTemplateKey = "robust"; // template yang sedang tergambar di kanvas (buat nama file export)
      let isMerging = false; // guard supaya tidak ada request bertumpuk

      // Ambil gambar template (cache per nama file, signed URL tiap cache kosong).
      async function getTemplateImage(tpl) {
          if (imageCache[tpl.file]) return imageCache[tpl.file];
          const templateUrl = await window.PNM_getSignedUrl(THUMBNAILS_BUCKET, tpl.file);
          const img = await loadImageWithRetry(templateUrl);
          imageCache[tpl.file] = img;
          return img;
      }

      // Pemanasan: unduh template yang aktif begitu halaman dibuka (paralel dengan daftar file), supaya
      // preview pertama tidak menunggu template. Template satunya menyusul saat browser senggang.
      setTimeout(() => {
          if (!isMounted) return;
          getTemplateImage(TEMPLATES[currentTemplate]).catch(() => {});
          const other = Object.keys(TEMPLATES).find(k => k !== currentTemplate);
          const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 800));
          if (other) idle(() => { if (isMounted) getTemplateImage(TEMPLATES[other]).catch(() => {}); });
      }, 0);

      function setTemplate(key) {
          if (!TEMPLATES[key] || key === currentTemplate) return;
          currentTemplate = key;
          container.querySelectorAll('[data-action="set-template"]').forEach(btn => {
              const on = btn.dataset.template === key;
              btn.classList.toggle("active", on);
              btn.setAttribute("aria-checked", String(on));
          });
          if (selectedIds.length > 0) schedulePreview(0); // preview ikut ganti template otomatis
      }

      // Keadaan panel Hasil: empty | loading | ready | error
      function setPreviewState(kind, text) {
          const stage = container.querySelector('#egStage');
          if (!stage) return;
          stage.classList.toggle("is-empty", kind === "empty" || kind === "error");
          stage.classList.toggle("is-loading", kind === "loading");
          container.querySelector('#egPrevState').textContent = text || "";
          const ex = container.querySelector('#exportBtn');
          ex.disabled = kind !== "ready" && kind !== "loading"; // saat loading, hasil lama masih bisa diunduh
          if (kind === "empty") container.querySelector('#egFileName').textContent = "—";
      }

      // Nama file unduhan = kode produk gambar yang digabung (fallback kode_asli kalau
      // tidak ketemu / ambigu; gambar tempel/upload tidak ikut dipakai).
      async function exportFileName() {
          const ids = selectedIds.filter(id => !isCustomId(id));
          try { await resolveLabels(ids); } catch (err) { console.warn("[WARN] Gagal cari kode produk buat nama file:", err); }
          const base = ids.map(id => produkLabel[id] || id).join("_")
              .normalize("NFKC").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
          return base ? `${base}-${canvasTemplateKey}.png` : `combined-image-${canvasTemplateKey}.png`;
      }

      let previewDirty = false;
      async function mergeAndPreview() {
          if (!isMounted) return;
          if (isMerging) { previewDirty = true; return; } // pilihan berubah saat render jalan -> ulang setelah selesai
          if (selectedIds.length === 0) { setPreviewState("empty", "Belum ada gambar dipilih"); return; }
          if (selectedIds.some(id => !isValidFileId(id))) {
              toast("Ada file ID yang tidak valid.", "error");
              return;
          }
          const tplKey = currentTemplate; // snapshot: user bisa ganti template di tengah proses
          const tpl = TEMPLATES[tplKey];
          const ids = selectedIds.slice();
          isMerging = true;
          previewDirty = false;
          setPreviewState("loading", "Memproses gambar…");

          try {
              // SECURITY FIX: template diambil lewat signed URL (bucket private);
              // cache key-nya nama file template (string tetap). Lihat getTemplateImage().
              // Template & semua overlay diunduh BERSAMAAN (dulu template dulu, baru overlay).
              const overlaysPromise = Promise.all(ids.map(id => getOverlayCanvasCached(id)));
              overlaysPromise.catch(() => {}); // cegah unhandled rejection kalau template gagal duluan
              const labelsPromise = resolveLabels(ids.filter(id => !isCustomId(id))).catch(() => {}); // buat nama file, jalan paralel
              let templateImg;
              try {
                  templateImg = await getTemplateImage(tpl);
              } catch (err) {
                  console.error("[ERROR] Gagal memuat template:", tpl.file, err);
                  if (isMounted) {
                      toast(`Template ${tpl.label} gagal dimuat. Pastikan ${tpl.file} sudah ada di bucket thumbnails.`, "error", 6000);
                      setPreviewState("error", "Template gagal dimuat");
                  }
                  return;
              }

              const overlays = await overlaysPromise;
              if (!isMounted) return;
              drawMergedCanvas(templateImg, overlays, tpl.box);
              canvasTemplateKey = tplKey;
              renderChips(); // thumbnail slot sudah tersedia
              // Preview SIAP sekarang; nama file menyusul begitu label produk selesai dicari (tidak menahan UI).
              setPreviewState("ready", `${ids.length} gambar · ${tpl.label} · PNG latar transparan`);
              labelsPromise.then(() => exportFileName()).then((name) => {
                  const el = isMounted && container.querySelector('#egFileName');
                  if (el && canvasTemplateKey === tplKey && !isMerging) el.textContent = name;
              });
          } catch (error) {
              console.error("[ERROR] Gagal memproses gambar:", error);
              if (isMounted) {
                  setPreviewState("error", "Gagal memproses gambar");
                  toast("Gagal memproses gambar. Coba lagi (bisa karena rate-limit) atau cek apakah file-nya ada.", "error");
              }
          } finally {
              isMerging = false;
              if (previewDirty && isMounted) schedulePreview(0);
          }
      }

      async function exportCanvasAsPNG() {
          const canvas = container.querySelector('#' + "finalCanvas");
          const name = await exportFileName();
          if (!isMounted) return;
          const link = document.createElement("a");
          link.download = name;
          link.href = canvas.toDataURL("image/png");
          link.click();
          toast("Gambar berhasil diunduh.", "success", 2500);
      }
  
      // Sesi kesembilan belas: IntersectionObserver scroll-reveal buat elemen
      // `.bezel` DIHAPUS -- itu bagian dari dark-glass theme yang baru
      // dibuang (lihat markup.js/style.css), gak ada `.bezel` lagi di markup
      // yang baru. activeObserver tetap dideklarasikan (let activeObserver =
      // null; di atas) buat konsistensi shape unmount() sama modul lain,
      // walau sekarang gak pernah diisi -- unmount()'s activeObserver?.disconnect()
      // jadi no-op yang aman.

  // ── DELEGASI EVENT (pengganti inline onclick/oninput + window.* exposure) ──
  // Sama pola kayak dashboard (lihat komentar di sana): satu listener 'click'
  // dan satu 'input' di container, di-lepas di unmount() lewat
  // containerHandlers. Gak ada lagi handler inline di markup, gak ada lagi
  // fungsi nongol di window.* — CSP script-src gak butuh 'unsafe-inline'.
  function switchTab(name) {
    const bulk = name === 'bulk';
    container.querySelector('#egPanelSingle').style.display = bulk ? 'none' : '';
    container.querySelector('#egPanelBulk').style.display = bulk ? '' : 'none';
    container.querySelectorAll('.eg-tab').forEach((t) => {
      const on = t.dataset.tab === (bulk ? 'bulk' : 'single');
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', String(on));
    });
    container.querySelector('#egCrumb').textContent = bulk ? 'Bulk' : 'Satuan';
    container.querySelector('#egHint').textContent = bulk
      ? 'Satu baris = satu thumbnail. Periksa dulu, lalu proses jadi ZIP.'
      : 'Gabungkan sampai 4 gambar produk jadi satu PNG.';
  }

  const ACTIONS = {
    'tab':                (el) => switchTab(el.dataset.tab),
    'export-canvas-png':  () => exportCanvasAsPNG(),
    'toggle-file':        (el) => toggleFile(el.dataset.id),
    'set-template':       (el) => setTemplate(el.dataset.template),
    'pick-image':         () => container.querySelector('#imageFileInput').click(),
  };
  function onContainerClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el || !container.contains(el)) return;
    const action = ACTIONS[el.dataset.action];
    if (action) action(el);
  }
  function onContainerInput(e) {
    if (e.target.id === 'searchInput') renderFileList();
    else if (e.target.id === 'bulkInput') {
      clearTimeout(codeTimer); // auto-terapkan: langsung setelah paste, 450ms setelah berhenti mengetik
      codeTimer = setTimeout(applyCodes, e.inputType === 'insertFromPaste' ? 0 : 450);
    }
  }
  function onContainerChange(e) {
    if (e.target.id !== 'imageFileInput') return;
    const files = imageFilesOf(e.target.files);
    e.target.value = '';
    if (files.length) addImageFiles(files);
  }
  function onContainerDragOver(e) {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
  }
  function onContainerDrop(e) {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    const files = imageFilesOf(e.dataTransfer.files);
    if (files.length) addImageFiles(files);
    else toast("File yang dilepas bukan gambar.", "error");
  }
  containerHandlers = {
    click: onContainerClick, input: onContainerInput, change: onContainerChange,
    dragover: onContainerDragOver, drop: onContainerDrop,
  };
  Object.entries(containerHandlers).forEach(([type, fn]) => container.addEventListener(type, fn));

  // Paste: event-nya jatuh ke elemen yang lagi fokus (bisa body), jadi listener
  // harus di document, bukan container. Teks biasa dibiarkan lewat (gak di-preventDefault).
  docPasteHandler = (e) => {
    if (!isMounted) return;
    const files = imageFilesOf(e.clipboardData && e.clipboardData.files);
    if (!files.length) return;
    e.preventDefault();
    addImageFiles(files);
  };
  document.addEventListener('paste', docPasteHandler);

  // Event 'toggle' tidak bubbling, jadi dipasang langsung (ikut hilang bersama markup).
  container.querySelector('.eg-browse').addEventListener('toggle', (e) => {
    if (!e.target.open) return;
    ensureFiles().then(() => { if (isMounted) renderFileList(); });
    renderFileList(); // tampilkan status "Memuat…" selagi menunggu
  });
  // Daftar dari kunjungan sebelumnya yang masih segar dipakai langsung (tanpa request).
  if (fileListCache && Date.now() - fileListCache.at < FILE_LIST_TTL_MS) ensureFiles();

  // keadaan awal: 4 slot kosong + panel Hasil kosong (preview muncul otomatis begitu ada gambar)
  renderChips();
  setPreviewState('empty', 'Belum ada gambar dipilih');

  // Tab Bulk: logic di bulk-thumb.js, helper render/gambar dipakai ulang dari sini
  // supaya hasilnya identik dengan mode satuan.
  unmountBulkThumbFn = mountBulkThumb(container.querySelector('#egPanelBulk'), {
    toast, TEMPLATES, getTemplateImage, loadImageWithRetry, removeBackgroundHighQuality,
    getImageUrl: getSupabaseImageUrl, drawMergedCanvas,
    getFiles: () => allFiles,
    reloadFiles: () => loadFileList(),
    getSession: () => PNMAuth.getSession(),
    supabaseUrl: SUPABASE_URL, anonKey: window.PNM_SUPABASE_ANON_KEY,
    isMounted: () => isMounted, maxImages: MAX_IMAGES,
  });
}

export function unmount() {
  isMounted = false;
  if (unmountBulkThumbFn) { unmountBulkThumbFn(); unmountBulkThumbFn = null; }
  activeObserver?.disconnect();
  activeObserver = null;
  if (containerHandlers && mountedContainer) {
    Object.entries(containerHandlers).forEach(([type, fn]) => mountedContainer.removeEventListener(type, fn));
  }
  containerHandlers = null;
  if (docPasteHandler) document.removeEventListener('paste', docPasteHandler);
  docPasteHandler = null;

  // style.css halaman ini harus dilepas di sini: versi lamanya punya bare
  // :root/body/h1 yang bocor ke modul lain. Sekarang style.css di-scope penuh di
  // bawah `.eg-page` (nol bare selector), jadi baris remove() ini murni lapis
  // pertahanan kedua.
  // UPDATE (jank fix): shared-pnm-universal-css and shared-google-fonts are
  // NO LONGER removed here. The "remove tiap unmount()" pattern this
  // comment used to describe -- copied from dashboard/stok/crud-produk/
  // konversian -- turned out to be the actual root cause of a reported
  // "jaggy zoom" flicker on every module navigation: unmount() doesn't
  // clear the old page's DOM, so ripping its stylesheet out while it's
  // still on screen (during the async gap before the next mount() reloads
  // it) made the still-visible old content visibly lose its styling and
  // snap back once the new page took over. Both are now permanent <link>s
  // loaded once by index.html instead -- see the
  // shared-pnm-universal-css comment there.
  document.getElementById('page-export-gambar-style')?.remove();

  mountedContainer = null;
}