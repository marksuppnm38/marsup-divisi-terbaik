// shared/auth-gate.js
// ══════════════════════════════════════════
// THE single login gate for the whole app. Mounted ONCE by router.js, BEFORE any
// page module is ever mount()ed. No page module has its own login form or
// whitelist check; every routed module goes through exactly this one gate.
//
// POLICY NOTE: one shared gate can't have a different policy per destination
// module. The allowed_users whitelist check therefore applies to every module,
// including dashboard (whose original standalone page had no whitelist check at
// all -- anyone with valid Supabase credentials got in). A different rule for a
// single module would be a behavior change to request explicitly, not something
// to add silently here.
//
// The whitelist check is `select('email')` only (crud-produk's old per-page
// check also fetched `role`, but it was never read afterwards).
// ══════════════════════════════════════════

import { pesanError } from './pesan-error.js';

const VENDOR_CHAIN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  '/shared/supabase-client.js',
  '/shared/auth-session.js',
];

// Turnstile dimuat terpisah (bukan lewat VENDOR_CHAIN) karena scriptnya
// self-render lewat data-attribute (lihat renderTurnstile() di bawah),
// beda pola dari vendor chain yang cuma nunggu window.* keisi.
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const TURNSTILE_SITE_KEY = '0x4AAAAAAE7ZdN9sD0QXxxlE';

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove(); // tag gagal dibuang: kalau tidak, percobaan ulang menganggapnya "sudah termuat"
      reject(new Error('Gagal memuat ' + src));
    };
    document.head.appendChild(s);
  });
}

let vendorReady = null;
function ensureVendorScripts() {
  if (window.PNMAuth && window.pnmSupabase) return Promise.resolve();
  if (!vendorReady) {
    vendorReady = VENDOR_CHAIN.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve());
    vendorReady.catch(() => { vendorReady = null; }); // kegagalan tidak di-cache: "Coba lagi" harus bisa memuat ulang
  }
  return vendorReady;
}

let turnstileReady = null;
function ensureTurnstileScript() {
  if (window.turnstile) return Promise.resolve();
  if (!turnstileReady) {
    turnstileReady = loadScript(TURNSTILE_SCRIPT_SRC);
    turnstileReady.catch(() => { turnstileReady = null; });
  }
  return turnstileReady;
}

// BUG (dilaporkan user, 28 Agustus 2026): gate tampil TAPI SAMA SEKALI GAK
// KE-STYLE (form polos gaya browser default). Root cause: `.auth-gate`/
// `.auth-gate-box`/`.pr-field` classes yang dipakai GATE_MARKUP di bawah
// datang dari `pnm-universal.css` -- tapi file ini TIDAK PERNAH nge-load
// stylesheet itu sendiri. Sebelum sesi kesembilan belas, ini gak masalah
// karena tiap halaman (dashboard/stok/dst) punya gate-nya SENDIRI di dalam
// markup-nya sendiri, dan halaman itu SENDIRI yang nge-load pnm-universal.css
// di mount()-nya. Begitu gate dipindah ke sini (level shell, sebelum
// halaman MANAPUN pernah di-mount()), gak ada lagi yang nge-load
// pnm-universal.css lebih dulu -- gate nongol duluan, sebelum satupun
// mount() page pernah jalan. id+href SAMA PERSIS kayak yang dipakai tiap
// page's SHARED_LINKS (dashboard/stok/crud-produk/export-gambar/konversian)
// biar dedup otomatis kalau kebetulan udah ke-load duluan.
const GATE_STYLE_LINKS = [
  { id: 'shared-google-fonts', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400&display=swap' },
  // Khusus judul gate (redesign 2026-11-09). Cuma 1 family, 1 weight range, display=swap -> kalau telat/gagal
  // judul jatuh ke Inter, gate tetap kepakai.
  { id: 'pw-gate-title-font', href: 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&display=swap' },
  { id: 'shared-pnm-universal-css', href: '/pnm-universal.css?v=20261231b' },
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

const GATE_CSS = `
#pw-gate,#pw-gate *,#pw-gate *::before,#pw-gate *::after{box-sizing:border-box}
#pw-gate{--g-panel:#e3e7ed;--g-tray:#eef1f5;--g-steel:#8a95a5;--g-steel-hi:#fbfcfd;--g-engrave:#7a8493;
  font-family:'Inter',system-ui,sans-serif;color:var(--text);background:var(--bg);align-items:stretch;justify-content:stretch}
html[data-theme="dark"] #pw-gate{--g-panel:#101112;--g-tray:#17191b;--g-steel:#626d7a;--g-steel-hi:#bcc6d1;--g-engrave:#6e7884}
#pw-gate .pwg-shell{width:100%;height:100%;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);overflow:auto}
#pw-gate .pwg-panel{background:var(--g-panel);border-right:1px solid var(--border);display:flex;align-items:center;justify-content:center;overflow:hidden;padding:4vh 3vw}
#pw-gate .pwg-tray{height:min(88vh,760px);aspect-ratio:3/4;max-width:100%;display:block}
#pw-gate .pwg-main{display:flex;align-items:center;justify-content:center;padding:32px 24px;min-width:0}
#pw-gate .pwg-card{width:100%;max-width:340px;display:flex;flex-direction:column;align-items:stretch;text-align:left}
#pw-gate .pwg-logo{box-sizing:border-box;width:240px;height:auto;align-self:flex-start;margin:0 0 32px}
html[data-theme="dark"] #pw-gate .pwg-logo{background:#fff;padding:12px;border-radius:8px}
#pw-gate .pwg-title{margin:0;font-family:'Bricolage Grotesque','Inter',system-ui,sans-serif;font-size:36px;line-height:1.05;font-weight:700;letter-spacing:-.025em;text-align:left}
#pw-gate .pwg-sub{margin:12px 0 28px;font-size:14px;line-height:1.5;color:var(--text-muted);text-align:left}
#pw-gate .pwg-field{margin:0 0 16px}
#pw-gate .pwg-field label{display:block;margin:0 0 6px;font-size:13px;font-weight:500;color:var(--text-secondary)}
#pw-gate .pwg-input{position:relative}
#pw-gate .pwg-field input{width:100%;height:44px;padding:0 14px;font:inherit;font-size:14px;color:var(--text);background:var(--surface);border:1px solid var(--border-strong);border-radius:10px;outline:none;transition:border-color .15s,box-shadow .15s}
#pw-gate .pwg-field input::placeholder{color:var(--text-muted);opacity:.7}
#pw-gate .pwg-field input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-ring)}
#pw-gate #pw-gate-password{padding-right:84px}
#pw-gate .pwg-peek{position:absolute;right:6px;top:50%;transform:translateY(-50%);height:32px;padding:0 10px;border:0;border-radius:7px;background:none;font:inherit;font-size:12.5px;font-weight:500;color:var(--accent-text);cursor:pointer}
#pw-gate .pwg-peek:hover{background:var(--accent-soft)}
#pw-gate .pwg-peek:focus-visible,#pw-gate .pwg-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#pw-gate #pw-gate-turnstile{margin:4px 0 14px;min-height:65px;display:block;width:100%;max-width:100%;overflow:hidden}
#pw-gate #pw-gate-turnstile iframe{display:block;max-width:100%}
#pw-gate .pwg-btn{width:100%;height:46px;border:0;border-radius:10px;background:var(--accent);color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;transition:background .15s,transform .05s}
#pw-gate .pwg-btn:hover:not(:disabled){background:var(--accent-hover)}
#pw-gate .pwg-btn:active:not(:disabled){transform:translateY(1px)}
#pw-gate .pwg-btn:disabled{background:var(--border-strong);color:var(--text-muted);cursor:not-allowed}
#pw-gate .pwg-status{min-height:20px;margin:12px 0 0;font-size:13px;line-height:1.45;text-align:left;color:var(--text-muted)}
#pw-gate .pwg-retry{margin-top:10px;background:transparent;color:var(--text);border:1px solid var(--border-strong)}
#pw-gate .pwg-retry:hover:not(:disabled){background:var(--surface-2)}
#pw-gate .pwg-retry[hidden]{display:none}
#pw-gate .pwg-help{margin:22px 0 0;padding-top:18px;border-top:1px solid var(--border);font-size:13px;color:var(--text-muted)}
#pw-gate .pwg-s{fill:none;stroke:var(--g-steel);stroke-linecap:round;stroke-linejoin:round}
#pw-gate .pwg-hi{fill:none;stroke:var(--g-steel-hi);stroke-linecap:round;opacity:.85}
#pw-gate .pwg-cut{fill:none;stroke:var(--g-tray);stroke-linecap:round}
@keyframes pwgLay{from{opacity:0;transform:translateY(-24px) rotate(var(--r,0deg))}to{opacity:1;transform:none}}
#pw-gate .pwg-inst{transform-box:fill-box;transform-origin:center;animation:pwgLay .75s cubic-bezier(.2,.7,.2,1) both;animation-delay:calc(var(--i)*120ms + 150ms)}
@media (max-width:860px){
  #pw-gate .pwg-shell{grid-template-columns:minmax(0,1fr)}
  #pw-gate .pwg-panel{display:none}
  #pw-gate .pwg-main{padding:24px 20px}
  #pw-gate .pwg-field input{font-size:16px}  /* cegah auto-zoom Brave/Chrome Android saat fokus */
  #pw-gate .pwg-title{font-size:30px}
}
@media (prefers-reduced-motion:reduce){
  #pw-gate .pwg-inst{animation:none}
  #pw-gate .pwg-field input,#pw-gate .pwg-btn{transition:none}
}
`;

function ensureGateCss() {
  if (document.getElementById('pw-gate-css')) return;
  const st = document.createElement('style');
  st.id = 'pw-gate-css';
  st.textContent = GATE_CSS;
  document.head.appendChild(st); // sesudah <link> universal -> menang urutan; #pw-gate menang spesifisitas
}

function ensureGateStyles() {
  ensureGateCss();
  return Promise.all(GATE_STYLE_LINKS.map(({ id, href }) => loadLink(id, href)));
}

const GATE_MARKUP = `
<div id="pw-gate" class="auth-gate">
  <div class="pwg-shell">
    <aside class="pwg-panel" aria-hidden="true">
      <svg class="pwg-tray" viewBox="0 0 480 640" focusable="false">
        <g transform="rotate(-3 240 320)">
          <rect x="40" y="40" width="400" height="560" rx="24" fill="var(--g-tray)" stroke="var(--border-strong)" stroke-width="2"/>
          <rect x="58" y="58" width="364" height="524" rx="14" fill="none" stroke="var(--border-strong)" stroke-width="1" opacity=".6"/>
          <g transform="rotate(2 96 380)"><g class="pwg-inst" style="--i:0;--r:-6deg">
            <path class="pwg-s" stroke-width="14" d="M96 250V520"/>
            <path class="pwg-hi" stroke-width="3" d="M92 262V508"/>
            <path class="pwg-cut" stroke-width="1.5" d="M89 440h14M89 452h14M89 464h14M89 476h14M89 488h14"/>
            <path class="pwg-s" stroke-width="7" d="M96 250V196"/>
            <path d="M92.5 196H99.5V150Q99.5 112 94 92Q90 118 92.5 150Z" fill="var(--g-steel)"/>
          </g></g>
          <g transform="rotate(-1.5 170 330)"><g class="pwg-inst" style="--i:1;--r:5deg">
            <path class="pwg-s" stroke-width="8" d="M170 540C158 400 152 260 166 120"/>
            <path class="pwg-s" stroke-width="8" d="M170 540C182 400 188 260 174 120"/>
            <path class="pwg-hi" stroke-width="2" d="M168 520C157 400 151 270 164 132"/>
            <path class="pwg-hi" stroke-width="2" d="M172 520C183 400 189 270 176 132"/>
            <path class="pwg-cut" stroke-width="1.5" d="M163 128h14M163 137h14M164 146h12"/>
          </g></g>
          <g transform="rotate(1 262 330)"><g class="pwg-inst" style="--i:2;--r:-4deg">
            <path class="pwg-s" stroke-width="9" d="M246 96L262 330L294 452"/>
            <path class="pwg-s" stroke-width="9" d="M278 96L262 330L230 452"/>
            <path class="pwg-hi" stroke-width="2" d="M248 112L263 322"/>
            <circle class="pwg-s" cx="302" cy="478" r="28" stroke-width="7"/>
            <circle class="pwg-s" cx="222" cy="478" r="28" stroke-width="7"/>
            <circle cx="262" cy="330" r="7" fill="var(--accent)" stroke="var(--g-steel-hi)" stroke-width="2"/>
          </g></g>
          <g transform="rotate(-1 370 380)"><g class="pwg-inst" style="--i:3;--r:6deg">
            <path class="pwg-s" stroke-width="9" d="M370 540V196Q370 176 390 176H410V212"/>
            <path class="pwg-hi" stroke-width="2" d="M366 520V204"/>
          </g></g>
          <text x="240" y="570" text-anchor="middle" font-family="'JetBrains Mono',ui-monospace,monospace" font-size="11" letter-spacing="1.4" fill="var(--g-engrave)">RB999-KE921-B99-U02</text>
        </g>
      </svg>
    </aside>
    <main class="pwg-main">
      <div class="pwg-card">
        <img src="/assets/logo-pnm-full.png" alt="PT. Pionir Nusantara Manufacturing" class="pwg-logo"/>
        <h1 class="pwg-title">Pionir Workspaces</h1>
        <p class="pwg-sub">Masuk dengan email tim yang sudah terdaftar.</p>
        <div class="pwg-field">
          <label for="pw-gate-email">Email</label>
          <input type="email" id="pw-gate-email" placeholder="nama@email.com" autocomplete="email"/>
        </div>
        <div class="pwg-field">
          <label for="pw-gate-password">Password</label>
          <div class="pwg-input">
            <input type="password" id="pw-gate-password" placeholder="Password" autocomplete="current-password"/>
            <button type="button" id="pw-gate-peek" class="pwg-peek" aria-label="Tampilkan password">Lihat</button>
          </div>
        </div>
        <div id="pw-gate-turnstile"></div>
        <button id="pw-gate-login-btn" class="pwg-btn">Masuk</button>
        <div id="pw-gate-status" class="pwg-status" role="status" aria-live="polite"></div>
        <button type="button" id="pw-gate-retry" class="pwg-btn pwg-retry" hidden>Coba lagi</button>
        <p class="pwg-help">Belum bisa masuk? Minta admin menambahkan emailmu.</p>
      </div>
    </main>
  </div>
</div>`;

let gateEl = null;
let authedUserId = null; // guard: cegah onReady() kepanggil dobel buat sesi user yang sama
                          // (SDK bisa nembak INITIAL_SESSION lalu SIGNED_IN buat sesi sama)

// ── STATE BOOT (<html data-auth>) ──
// checking = ada cookie sesi tapi belum diverifikasi (splash, gate login DISEMBUNYIKAN lewat CSS)
// guest    = pasti belum login / verifikasi gagal (gate login tampil)
// ready    = terverifikasi + whitelist lolos (aplikasi)
// Nilai awalnya diisi shared/boot-hint.js (sinkron di <head>); file ini hanya memindahkannya.
// Aturan: SEMUA jalur gagal harus berakhir di showGate() -> 'guest', tidak boleh splash tanpa akhir.
const CHECK_TIMEOUT_MS = 8000;
function authState() { return document.documentElement.dataset.auth; }
function setAuthState(state) { document.documentElement.dataset.auth = state; }
function perfMark(name) { try { performance.mark(name); } catch (_) { /* abaikan */ } }

let watchdogTimer = null;
let retryAction = null;       // dijalankan tombol "Coba lagi" / "Muat ulang"
let afterShow = null;         // diisi initAuthGate: sinkronkan Turnstile setiap gate ditampilkan
let startWatchdog = () => {}; // diganti initAuthGate (butuh closure retry)
function clearWatchdog() {
  if (watchdogTimer) { clearTimeout(watchdogTimer); watchdogTimer = null; }
}

function showRetry(label, action) {
  const btn = document.getElementById('pw-gate-retry');
  if (!btn) return;
  retryAction = action;
  btn.textContent = label;
  btn.hidden = false;
}
function hideRetry() {
  const btn = document.getElementById('pw-gate-retry');
  if (btn) btn.hidden = true;
  retryAction = null;
}

function setStatus(text, isError) {
  const el = document.getElementById('pw-gate-status');
  if (!el) return;
  el.textContent = text;
  el.style.color = isError ? 'var(--danger, #E5484D)' : '';
}

function showGate(message) {
  // 'guest' diset DULU, sebelum gate disentuh: CSS menyembunyikan #pw-gate selama 'checking'.
  setAuthState('guest');
  clearWatchdog();
  hideRetry(); // pemanggil yang butuh tombol memanggil showRetry() SESUDAH showGate()
  const reattach = !!gateEl && !gateEl.isConnected;
  if (gateEl) {
    // Gate dilepas total dari DOM (bukan cuma display:none) tiap kali
    // hideGate() dipanggil -- lihat catatan di hideGate() kenapa. Begitu
    // mau ditampilkan lagi, tempel balik ke <body> dulu kalau memang
    // sudah lepas.
    if (!gateEl.isConnected) document.body.appendChild(gateEl);
    gateEl.style.display = 'flex';
  }
  // Defensive re-load: kalau gate ini muncul lagi SETELAH sempat hilang
  // (logout, misalnya) dan halaman terakhir yang ke-mount() sudah
  // remove()-in 'shared-pnm-universal-css' di unmount()-nya sendiri (pola
  // normal tiap page module -- lihat dashboard/stok/dst), gate bakal
  // balik jadi unstyled lagi kalau ini gak dipanggil ulang di sini.
  // loadLink() di atas dedup otomatis (no-op kalau linknya masih ada).
  ensureGateStyles();
  authedUserId = null;
  if (message) setStatus(message, true);
  if (afterShow) afterShow(reattach);
}

// FIX (laporan user: textbox biasa kayak search box munculin saran
// password/email tersimpan): selama <input type="password"> ini masih
// ada di DOM -- walau cuma disembunyikan lewat display:none -- browser
// (Chromium dkk) tetap mengelompokkannya bareng SEMUA input lain yang
// gak dibungkus <form> di halaman ini jadi satu "unowned form" internal,
// dan menyodorkan saran login itu ke textbox APAPUN yang lagi difokus,
// gak peduli textbox itu sendiri sudah autocomplete="off". Solusinya:
// begitu user berhasil login, gate ini (berikut input email+password-nya)
// dicopot BENERAN dari DOM, bukan cuma disembunyikan -- baru ditempel
// lagi kalau showGate() dipanggil ulang (misal habis logout).
function hideGate() {
  clearWatchdog();
  hideRetry();
  setAuthState('ready');
  perfMark('pw-gate-hidden');
  setStatus(''); // clear status DULU, selagi #pw-gate-status masih ada di DOM
  // SECURITY: password yang tadi diketik masih nempel di properti .value
  // node <input> ini walau udah gak keliatan (display:none, lalu di-
  // remove() dari DOM barisan bawah) -- dikosongin eksplisit di sini biar
  // gak ada teks password asli nongkrong di memori/DOM lebih lama dari
  // yang perlu begitu login sukses. Email sengaja DIBIARKAN (bukan
  // rahasia, dan enak buat re-login cepat kalau logout lagi sebentar).
  const passwordInput = document.getElementById('pw-gate-password');
  if (passwordInput) { passwordInput.value = ''; passwordInput.type = 'password'; }
  const peek = document.getElementById('pw-gate-peek');
  if (peek) { peek.textContent = 'Lihat'; peek.setAttribute('aria-label', 'Tampilkan password'); }
  if (gateEl) {
    gateEl.style.display = 'none';
    if (gateEl.isConnected) gateEl.remove();
  }
}

/**
 * Mount the gate + block until an authenticated, whitelisted session
 * exists, then call onReady(session) EXACTLY ONCE per login. Also calls
 * onLoggedOut() (if given) whenever the session drops to null AFTER
 * onReady() has already fired once — i.e. the app was showing normal
 * content and the user (or another tab) logged out — so router.js can
 * tear down the currently-mounted page and stop routing until the gate
 * passes again.
 */
export async function initAuthGate({ onReady, onLoggedOut }) {
  perfMark('pw-boot-start');
  gateEl = document.getElementById('pw-gate');
  if (!gateEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = GATE_MARKUP;
    gateEl = wrap.firstElementChild;
    document.body.appendChild(gateEl); // selama data-auth="checking" CSS menyembunyikannya
  }

  const emailInput = document.getElementById('pw-gate-email');
  const passwordInput = document.getElementById('pw-gate-password');
  const loginBtn = document.getElementById('pw-gate-login-btn');
  const turnstileEl = document.getElementById('pw-gate-turnstile');
  const retryBtn = document.getElementById('pw-gate-retry');
  if (retryBtn) retryBtn.addEventListener('click', () => { if (retryAction) retryAction(); });

  // ── Turnstile LAZY: hanya dimuat + dirender saat gate benar-benar ditampilkan (showGate -> afterShow).
  // User yang sudah login tidak mengunduh challenges.cloudflare.com saat boot. Token sekali-pakai: begitu
  // satu attemptLogin() mengonsumsinya (berhasil ATAU gagal), widget WAJIB di-reset biar dapat token baru --
  // kalau tidak, login kedua selalu ditolak Supabase ("captcha check failed") walau password benar.
  let turnstileToken = null;
  let turnstileWidgetId = null;
  let turnstileLoading = false;
  function renderTurnstile() {
    if (!turnstileEl || turnstileWidgetId != null || turnstileLoading) return;
    turnstileLoading = true;
    ensureTurnstileScript().then(() => {
      if (!window.turnstile || turnstileWidgetId != null) return;
      turnstileWidgetId = window.turnstile.render(turnstileEl, {
        sitekey: TURNSTILE_SITE_KEY,
        size: 'flexible', // lebar mengikuti kartu (bukan 300px tetap)
        callback: (token) => { turnstileToken = token; },
        'expired-callback': () => { turnstileToken = null; },
        'error-callback': () => { turnstileToken = null; },
      });
    }).catch(() => {
      setStatus('Verifikasi keamanan gagal dimuat. Periksa koneksi, lalu coba masuk lagi atau muat ulang halaman.', true);
    }).finally(() => { turnstileLoading = false; });
  }
  function resetTurnstile() {
    turnstileToken = null;
    // Gate bisa sudah dicopot dari DOM (login ulang di tempat menutupnya seketika): reset tidak boleh melempar.
    try { if (window.turnstile && turnstileWidgetId != null) window.turnstile.reset(turnstileWidgetId); } catch (_) { /* abaikan */ }
  }
  // Idempoten: render sekali; gate yang ditempel ulang (login lagi setelah logout) cukup di-reset.
  afterShow = (reattach) => {
    if (turnstileWidgetId == null) renderTurnstile();
    else if (reattach) { try { resetTurnstile(); } catch (_) { turnstileToken = null; } }
  };

  const bootState = authState();
  // Tanpa cookie sesi gate tampil seketika dan PASTI dipakai: unduh script Turnstile paralel dengan vendor.
  if (bootState !== 'checking') ensureTurnstileScript().catch(() => {});

  let hasBeenReady = false;
  let checkingUserId = null; // guard: pengecekan akses untuk user ini sedang berjalan

  // Pengecekan ulang untuk sesi yang SAMA (event auth tidak menembak lagi sendiri setelah query gagal).
  async function retryBoot() {
    setStatus('');
    hideRetry();
    if (!(window.PNMAuth && window.pnmSupabase)) { location.reload(); return; }
    setAuthState('checking'); // splash lagi selama mengecek; watchdog menjamin kembali ke gate
    startWatchdog();
    let session = null;
    try { session = await window.PNMAuth.getSession(); } catch (_) { session = null; }
    if (!session) { showGate('Sesi tidak ditemukan. Silakan masuk lagi.'); return; }
    await checkWhitelistAndProceed(session);
  }
  startWatchdog = () => {
    clearWatchdog();
    if (authState() !== 'checking') return;
    watchdogTimer = setTimeout(() => {
      watchdogTimer = null;
      if (authState() !== 'checking') return;
      showGate('Memeriksa sesi terlalu lama. Periksa koneksi, lalu coba lagi.');
      showRetry('Coba lagi', retryBoot);
    }, CHECK_TIMEOUT_MS);
  };
  startWatchdog();

  // Gate login hanya dipakai kalau semua komponen termuat. Kalau CDN/skrip gagal, jangan splash abadi:
  // tampilkan gate + pesan, tombol Masuk dinonaktifkan, dan beri jalan keluar (muat ulang).
  try {
    await Promise.all([ensureGateStyles(), ensureVendorScripts()]);
  } catch (err) {
    console.error('[auth-gate] komponen login gagal dimuat:', err);
    showGate('Gagal memuat komponen login. Periksa koneksi lalu muat ulang.');
    if (loginBtn) loginBtn.disabled = true;
    showRetry('Muat ulang', () => location.reload());
    return;
  }

  async function attemptLogin() {
    const email = (emailInput.value || '').trim().toLowerCase();
    const password = passwordInput.value || '';
    if (!email || !email.includes('@')) { setStatus('Masukkan email yang valid dulu ya.', true); return; }
    if (!password) { setStatus('Masukkan password.', true); return; }
    if (!turnstileToken) {
      renderTurnstile(); // no-op kalau widget sudah ada; mencoba lagi kalau script sebelumnya gagal dimuat
      setStatus('Tunggu verifikasi keamanan selesai dulu ya (beberapa detik).', true);
      return;
    }
    loginBtn.disabled = true;
    loginBtn.textContent = 'Memproses...';
    try {
      await window.PNMAuth.login(email, password, turnstileToken);
      // onAuthStateChange (di bawah) yang nanganin sisanya (whitelist check + onReady).
    } catch (error) {
      const m = (error.message || '').toLowerCase();
      setStatus(
        m.includes('email not confirmed')
          ? 'Email belum dikonfirmasi. Cek inbox kamu buat klik link konfirmasi dulu.'
          : m.includes('invalid login credentials')
            ? 'Email atau password salah. Periksa lagi, lalu coba masuk.'
            : m.includes('captcha')
              ? 'Verifikasi keamanan gagal. Tunggu kotak verifikasi dimuat ulang, lalu coba masuk lagi.'
              : 'Gagal masuk: ' + pesanError(error),
        true
      );
    }
    resetTurnstile(); // token sudah terpakai (berhasil/gagal) -- selalu minta token baru
    loginBtn.disabled = false;
    loginBtn.textContent = 'Masuk';
  }

  loginBtn.addEventListener('click', attemptLogin);
  passwordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') attemptLogin(); });
  emailInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); passwordInput.focus(); } });
  const peekBtn = document.getElementById('pw-gate-peek');
  if (peekBtn) peekBtn.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    peekBtn.textContent = show ? 'Sembunyikan' : 'Lihat';
    peekBtn.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
  });

  // Tanpa cookie: gate sudah terlihat sejak awal, render Turnstile sekarang (jangan menunggu INITIAL_SESSION).
  if (bootState !== 'checking') renderTurnstile();

  async function checkWhitelistAndProceed(session) {
    const uid = session.user.id;
    if (authedUserId === uid || checkingUserId === uid) return; // guard dobel-fire (INITIAL_SESSION lalu SIGNED_IN)
    checkingUserId = uid;
    try {
      const email = (session.user.email || '').toLowerCase();
      // SATU query ke allowed_users: whitelist + izin per-akun (dimuat SEBELUM modul mana pun di-mount).
      const { ok, row, error } = await window.PNMAuth.fetchAkses(email);
      if (!ok) {
        // Query gagal (network/timeout) -- BUKAN bukti email nggak terdaftar. Jangan sign-out paksa, dan
        // JANGAN dianggap lolos: tampilkan gate + jalan keluar "Coba lagi" untuk sesi yang sama.
        showGate('Gagal cek akses (koneksi bermasalah)' + (error ? ': ' + pesanError(error) : '') + '.');
        showRetry('Coba lagi', retryBoot);
        return;
      }
      if (!row) {
        await window.PNMAuth.logout();
        showGate('Email ' + email + ' belum terdaftar sebagai tim. Hubungi admin.');
        return;
      }
      authedUserId = uid;
      hasBeenReady = true;
      document.body.classList.toggle('no-delete', !window.PNMAuth.can('hapus'));
      hideGate();
      onReady(session);
    } catch (err) {
      console.error('[auth-gate] cek akses error:', err);
      showGate('Gagal cek akses. Periksa koneksi, lalu coba lagi.');
      showRetry('Coba lagi', retryBoot);
    } finally {
      checkingUserId = null;
    }
  }

  // ── LOGIN ULANG DI TEMPAT ──
  // Halaman yang menyimpan isian bisa "menahan" sesi habis: modulnya tidak dibongkar, dia sendiri yang menampilkan
  // tombol masuk. Tanpa penahan (modul lain) perilakunya sama seperti dulu. Logout sengaja tidak pernah ditahan.
  let holder = null;      // { onLost(), onRestored() }
  let lost = null;        // { uid, token, email } selama sesi habis dan sedang ditahan
  let lastSession = null;
  const logoutSengaja = () => {
    try { return Date.now() - Number(localStorage.getItem('pnm_logout_at') || 0) < 10000; } catch (_) { return false; }
  };
  function markLost() {
    if (lost) return true;
    if (!holder || !authedUserId) return false;
    lost = { uid: authedUserId, token: lastSession?.access_token, email: lastSession?.user?.email };
    try { holder.onLost(); } catch (e) { console.error('[auth-gate] onLost gagal:', e); }
    return true;
  }
  function restore() {
    authedUserId = lost.uid;
    lost = null;
    hideGate();
    try { holder?.onRestored(); } catch (e) { console.error('[auth-gate] onRestored gagal:', e); }
  }
  function abandon() { // menyerah: kembali ke perilaku logout biasa (bongkar modul, tampilkan gate)
    lost = null;
    hasBeenReady = false;
    showGate();
    if (typeof onLoggedOut === 'function') onLoggedOut();
  }
  window.PNMGate = {
    hold(h) {
      holder = h;
      return () => {
        if (holder !== h) return;
        holder = null;
        // Pindah modul selagi sesi habis: modul tujuan tidak bisa jalan tanpa login.
        if (lost) setTimeout(() => { if (lost && !holder) abandon(); }, 0);
      };
    },
    sessionExpired: () => markLost(),
    isLost: () => !!lost,
    openLogin() {
      if (!lost) return;
      const { uid } = lost;
      showGate('Sesi kamu habis. Masuk lagi, isian di halaman tetap ada.');
      authedUserId = uid;
      if (lost.email && emailInput) emailInput.value = lost.email;
      showRetry('Kembali ke halaman', hideGate);
      passwordInput?.focus();
    },
  };

  const AUTH_EVENTS_YANG_MEMICU_GATE = new Set(['SIGNED_IN', 'INITIAL_SESSION']);
  window.PNMAuth.onAuthStateChange((event, session) => {
    if (lost) {
      if (!session) { if (logoutSengaja()) abandon(); return; }
      if (session.user.id === lost.uid) {
        // SIGNED_IN juga menembak saat tab kembali fokus dengan token lama: itu belum login ulang.
        if (event === 'TOKEN_REFRESHED' || session.access_token !== lost.token) { lastSession = session; restore(); }
        return;
      }
      abandon(); // akun lain: state akun lama tidak boleh terbawa. Lanjut ke jalur login biasa.
    }
    if (session) lastSession = session;
    else if (hasBeenReady && !logoutSengaja() && markLost()) return;
    if (session && AUTH_EVENTS_YANG_MEMICU_GATE.has(event)) {
      checkWhitelistAndProceed(session);
    } else if (!session) {
      // Termasuk INITIAL_SESSION null (cookie ada tapi sesi sudah tidak valid): splash -> gate login.
      const wasReady = hasBeenReady;
      hasBeenReady = false;
      showGate();
      if (wasReady && typeof onLoggedOut === 'function') onLoggedOut();
    }
  });
}
