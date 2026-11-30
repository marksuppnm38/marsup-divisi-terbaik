// shared/deploy-skew.js
//
// Masalah yang diselesaikan ("deploy skew"): tab / window PWA yang masih terbuka memegang JS versi lama,
// padahal Vercel sudah deploy versi baru. File aset ber-hash (assets/<hash>.css, chunks/*.js) milik versi
// lama sudah tidak ada. Halaman yang jarang dibuka (mis. User Management) belum pernah mengunduh CSS-nya,
// jadi baru ketahuan hilang saat dibuka -> tampil tanpa gaya sampai user refresh.
//
// Cara menanganinya di sini:
//   1. Aset ber-hash yang gagal dimuat (<link rel=stylesheet> / <script> dari /assets/ atau /chunks/)
//      atau import() chunk yang gagal  -> anggap versi basi.
//   2. Versi basi dipulihkan dengan reload SEKALI secara otomatis, kecuali ada draft yang belum disimpan
//      (isBusy) atau baru saja reload (cegah loop). Dalam dua kasus itu: banner "Muat ulang", tidak memaksa.
//   3. Pemeriksaan proaktif: /version.json dibandingkan dengan build id yang tertanam di bundle (dari
//      scripts/build.mjs) tiap tab kembali terlihat + berkala. Beda -> banner (tanpa reload paksa).
//
// Di mode dev (tanpa build) buildId = null: pemeriksaan versi mati, penjaga aset tetap aktif.
// Fungsi murni (tanpa DOM) diekspor terpisah supaya bisa dites: shared/deploy-skew.test.mjs.

const RELOAD_KEY = 'pnm-skew-reload-at';
const RELOAD_COOLDOWN_MS = 60 * 1000;
const VERSION_URL = '/version.json';
const VERSION_POLL_MS = 10 * 60 * 1000;
const BANNER_ID = 'pnm-skew-banner';

const CHUNK_ERROR_RE = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk [\w-]+ failed|Loading CSS chunk/i;

/** true kalau error import() berasal dari chunk yang tidak bisa diunduh (versi basi / koneksi). */
export function isChunkLoadError(err) {
  const msg = err && (err.message || String(err));
  return !!msg && CHUNK_ERROR_RE.test(msg);
}

/** true kalau URL aset itu milik build ber-hash kita sendiri (same-origin, /assets/ atau /chunks/). */
export function isHashedAssetUrl(href, origin) {
  if (!href) return false;
  let u;
  try { u = new URL(href, origin); } catch (_) { return false; }
  if (u.origin !== origin) return false;
  return u.pathname.startsWith('/assets/') || u.pathname.startsWith('/chunks/');
}

/** true kalau elemen yang gagal dimuat adalah stylesheet/script aset ber-hash kita. */
export function isFailedBuildAsset(el, origin) {
  if (!el || !el.tagName) return false;
  const tag = String(el.tagName).toUpperCase();
  if (tag === 'LINK') {
    if (!/stylesheet|modulepreload/i.test(el.rel || '')) return false;
    return isHashedAssetUrl(el.href, origin);
  }
  if (tag === 'SCRIPT') return isHashedAssetUrl(el.src, origin);
  return false;
}

/** Boleh reload otomatis? Tidak kalau ada draft, atau baru saja reload karena alasan yang sama. */
export function canAutoReload({ busy, lastReloadAt, now }) {
  if (busy) return false;
  if (lastReloadAt && now - lastReloadAt < RELOAD_COOLDOWN_MS) return false;
  return true;
}

// ── Bagian DOM ─────────────────────────────────────────────────────────────────────────────

function readLastReload() {
  try { return Number(sessionStorage.getItem(RELOAD_KEY)) || 0; } catch (_) { return 0; }
}

function markReload() {
  try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (_) { /* storage diblokir: cooldown tidak aktif, tidak fatal */ }
}

function showBanner(message) {
  if (typeof document === 'undefined' || document.getElementById(BANNER_ID)) return;
  const bar = document.createElement('div');
  bar.id = BANNER_ID;
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483000;' +
    'display:flex;align-items:center;gap:12px;max-width:calc(100vw - 32px);padding:10px 14px;border-radius:10px;' +
    'background:#111827;color:#fff;font:500 13px/1.4 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);';
  const text = document.createElement('span');
  text.textContent = message;
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.textContent = 'Muat ulang';
  reload.style.cssText = 'border:0;border-radius:6px;padding:6px 10px;background:#fff;color:#111827;font:600 13px Inter,system-ui,sans-serif;cursor:pointer;';
  reload.addEventListener('click', () => { markReload(); location.reload(); });
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Tutup');
  close.textContent = '\u00d7';
  close.style.cssText = 'border:0;background:transparent;color:#9ca3af;font:400 18px/1 sans-serif;cursor:pointer;padding:0 2px;';
  close.addEventListener('click', () => bar.remove());
  bar.append(text, reload, close);
  document.body.appendChild(bar);
}

let installed = false;
let handling = false;
let cfg = { buildId: null, isBusy: () => false };

/**
 * Dipanggil saat ada bukti versi yang terbuka sudah basi (aset hilang / chunk gagal diunduh).
 * Reload otomatis sekali kalau aman; kalau tidak, banner.
 */
export function handleStaleBuild() {
  if (handling) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return; // offline: bukan versi basi, jangan reload
  handling = true;
  let busy = false;
  try { busy = !!cfg.isBusy(); } catch (_) { busy = true; }
  if (canAutoReload({ busy, lastReloadAt: readLastReload(), now: Date.now() })) {
    markReload();
    location.reload();
    return;
  }
  handling = false;
  showBanner(busy
    ? 'Versi baru tersedia. Simpan pekerjaanmu dulu, lalu muat ulang.'
    : 'Sebagian tampilan gagal dimuat karena ada versi baru. Muat ulang untuk memperbaikinya.');
}

async function checkVersion() {
  if (!cfg.buildId) return;
  try {
    const res = await fetch(VERSION_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.build && data.build !== cfg.buildId) {
      showBanner('Versi baru Pionir Workspaces tersedia.');
    }
  } catch (_) { /* offline / gagal: coba lagi di putaran berikutnya */ }
}

/**
 * Pasang penjaga (sekali). Opsi:
 *   buildId  id build yang tertanam di bundle (null di dev -> pemeriksaan versi mati)
 *   isBusy   () => true kalau ada draft belum disimpan (reload otomatis ditahan)
 */
export function installDeploySkewGuard(options = {}) {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  cfg = { buildId: options.buildId || null, isBusy: options.isBusy || (() => false) };

  // Error muat resource tidak bubble, tapi bisa ditangkap di fase capture di window.
  window.addEventListener('error', (ev) => {
    if (isFailedBuildAsset(ev.target, location.origin)) handleStaleBuild();
  }, true);

  window.addEventListener('unhandledrejection', (ev) => {
    if (isChunkLoadError(ev.reason)) handleStaleBuild();
  });

  if (cfg.buildId) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkVersion();
    });
    setInterval(() => { if (document.visibilityState === 'visible') checkVersion(); }, VERSION_POLL_MS);
  }
}
