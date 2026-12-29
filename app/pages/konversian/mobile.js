// UI HP modul Konversian (<=640px): header satu baris, dock kaca + tombol ＋, bar aksi per layar, sheet, layar Tempel.
//
// ATURAN FILE INI: TIDAK menduplikasi logika. Semua aksi hanya (a) meng-klik tombol asli (switchSubTab di index.js,
// S.switchTab di clipboard.js, #btn-export, #btn-record, dst) atau (b) PINDAH elemen asli ke tempat baru (adopt/release,
// pola lama file ini) supaya ID, handler, dan state-nya ikut hidup. Satu-satunya logika baru di sini adalah presentasi:
// layar mana yang aktif, teks header, tumpukan layer untuk tombol Back, geser-hapus + Undo, dan Tempel dari clipboard.
// Teks daftar produk untuk WhatsApp ada di daftar-teks.js (murni, dites) dan dikirim lewat gerbang keluar di clipboard.js.
// Seluruh tampilan ada di mobile.css, dan hanya aktif di <=640px (desktop/tablet tidak berubah).
//
// COORD LOG
//   2026-11-29 (DESIGN.md fase B+C): dock kaca mengambang + lens yang meluncur, tombol [≡] di header membuka sheet pindah modul,
//   elemen asli DIPINDAH (bukan di-clone), rail .pw-nav disembunyikan lewat html.konv-phone. — Claude
//   2026-12-12 (redesign HP): header satu baris (judul/RS + presence/Sales/PIC + ⋯), dock 4 tujuan + tombol ＋ bulat, bar aksi
//   per layar di atas dock (Kirim / Masukkan / pagu / cari di bawah), layar Tempel (baca clipboard dari ketukan), sheet Kirim
//   (WhatsApp, Salin teks, Excel + Drive, Hitung nego, Record), geser kiri hapus + Undo, tombol Back menutup layer dulu,
//   kolom cari naik mengikuti keyboard (visualViewport). Converter keluar dari dock: masuk lewat ＋ / Tempel. — Claude
//   2026-12-14 (patch chrome HP): satu lapis kaca = .kd-panel (bar aksi + nav dibungkus satu panel), ＋ / snackbar / sheet / header solid;
//   sheet "Pindah modul" memakai fillModuleList() milik mobile-shell.js (berkelompok, satu implementasi untuk semua cangkang). — Claude

import { loadMobileShellCss, fillModuleList } from '../../mobile-shell.js';

const DEST = [
  { id: 'cari', label: 'Cari', icon: 'ti-search', sub: 'cari' },
  { id: 'sesi', label: 'Berjalan', icon: 'ti-list-details', sub: 'sesi', badge: 'sesi-badge' },
  { id: 'clip', label: 'Clipboard', icon: 'ti-clipboard', clip: true, badge: 'tab-badge' },
  { id: 'more', label: 'Lainnya', icon: 'ti-dots', more: true },
];
const ACTIONS = [
  { label: 'Preferensi', icon: 'ti-settings', act: 'settings' },
  { label: 'Tema', icon: 'ti-sun-moon', act: 'theme' },
  { label: 'Keluar', icon: 'ti-logout', act: 'logout', danger: true },
];
const ACT_TARGET = { settings: 'settings-toggle', theme: 'pwNavThemeToggle', logout: 'pwNavLogoutBtn' };
const MORE = [
  { label: 'Riwayat', desc: 'Konversi yang sudah lewat', icon: 'ti-history', sub: 'riwayat' },
  { label: 'Project', desc: 'Kumpulan konversi', icon: 'ti-folders', sub: 'project' },
  { label: 'Cari SET', desc: 'SET terdekat dari daftar kode', icon: 'ti-box-multiple', sub: 'setcari', badge: 'setcari-badge' },
  { label: 'Dictionary', desc: 'Istilah customer → produk', icon: 'ti-book-2', sub: 'dictionary' },
];
const SUBS = ['cari', 'sesi', 'riwayat', 'project', 'converter', 'setcari', 'dictionary'];
const HEAD = {
  cari: ['Cari Produk', ''], sesi: ['Berjalan', 'Konversi aktif'], riwayat: ['Riwayat', 'Semua konversi'],
  project: ['Project', 'Semua Project'], setcari: ['Cari SET', 'SET mendekati'], dictionary: ['Dictionary', 'Istilah customer → produk'],
};
// layar -> bar aksi di atas dock
const BAR_OF = {
  cari: 'cari', riwayat: 'riwayat', project: 'project', converter: 'conv', setcari: 'setcari', dictionary: 'dict',
  'clip-list': 'clip', 'clip-kb': 'kb', 'clip-sph': 'sph',
};
const SWIPE_OPEN = 104;   // px: lebar area "Hapus" yang terbuka
const SWIPE_COMMIT = 150; // px: geser sejauh ini langsung menghapus
const UNDO_MS = 6500;

export function installMobileNav(S) {
  const root = document.getElementById('app-root');
  if (!root || root.querySelector('#konv-bottombar')) return () => {};

  const q = id => document.getElementById(id);
  const mq = window.matchMedia('(max-width:640px)');
  const isPhone = () => mq.matches;
  const on = (t, type, fn, opts) => (S.onGlobal ? S.onGlobal(t, type, fn, opts) : (t.addEventListener(type, fn, opts), () => t.removeEventListener(type, fn, opts)));
  const toast = (m, t, o) => { try { S.showToast?.(m, t, o); } catch (_) { /* toast tidak boleh menjatuhkan alur */ } };
  const cleanups = [];

  // ══ Pindah elemen asli (adopt) + kembalikan (release). Penanda tempat = node komentar, tahan terhadap render ulang saudara. ══
  const homes = new Map(); // el -> placeholder
  function adopt(el, host, { prepend = false } = {}) {
    if (!el || !host || el.parentNode === host) return;
    if (!homes.has(el)) { const ph = document.createComment('konv-home'); el.parentNode?.insertBefore(ph, el); homes.set(el, ph); }
    prepend ? host.insertBefore(el, host.firstChild) : host.appendChild(el);
  }
  function release(el) {
    const ph = homes.get(el);
    if (!ph) return;
    if (ph.parentNode) ph.replaceWith(el); else el.remove();
    homes.delete(el);
  }
  const releaseAll = () => [...homes.keys()].forEach(release);

  // ══ DOM baru ══
  const topbar = root.querySelector('.pw-topbar');

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button'; menuBtn.className = 'konv-menu-btn'; menuBtn.setAttribute('aria-label', 'Pindah modul');
  menuBtn.innerHTML = '<i class="ti ti-menu-2"></i>';
  const titleBox = document.createElement('div');
  titleBox.className = 'konv-title';
  titleBox.innerHTML = '<div class="kt-main"></div><div class="kt-sub"><span class="kt-live"></span><span class="kt-sub-t"></span></div>';
  const ctxBtn = document.createElement('button');
  ctxBtn.type = 'button'; ctxBtn.className = 'konv-ctx-btn'; ctxBtn.setAttribute('aria-label', 'Menu'); ctxBtn.setAttribute('aria-haspopup', 'dialog');
  ctxBtn.innerHTML = '<i class="ti ti-dots"></i><span class="konv-ctx-dot" hidden></span>';
  if (topbar) { topbar.insertBefore(menuBtn, topbar.firstChild); topbar.insertBefore(titleBox, menuBtn.nextSibling); topbar.appendChild(ctxBtn); }
  const tTitle = titleBox.querySelector('.kt-main');
  const tSub = titleBox.querySelector('.kt-sub-t');
  const tLive = titleBox.querySelector('.kt-live');

  // Dock: slot bar aksi + (nav 4 tujuan, tombol ＋)
  const dock = document.createElement('div');
  dock.id = 'konv-dock'; dock.className = 'konv-dock';
  dock.innerHTML = `
    <div class="kd-row">
      <div class="kd-panel">
        <div class="kd-slot" id="konv-slot">
          <div class="kd-bar" data-bar="clip" hidden>
            <div class="kd-info"><span class="kd-sub" data-f="sub"></span><b class="kd-main" data-f="main"></b></div>
            <button type="button" class="kd-btn" data-act="kirim-alt" hidden></button>
            <button type="button" class="kd-btn is-primary" data-act="kirim">Kirim</button>
          </div>
          <div class="kd-bar" data-bar="conv" hidden>
            <div class="kd-info"><b class="kd-main" data-f="main"></b><span class="kd-sub" data-f="sub"></span></div>
            <button type="button" class="kd-btn is-primary" data-act="conv-go"></button>
          </div>
          <div class="kd-bar" data-bar="kb" hidden>
            <div class="kd-info"><span class="kd-sub" data-f="sub"></span><b class="kd-main" data-f="main"></b></div>
            <button type="button" class="kd-btn is-primary" data-act="kb-item"><i class="ti ti-plus"></i> Item</button>
          </div>
          <div class="kd-bar kd-host" data-bar="sph" hidden></div>
          <div class="kd-bar kd-host" data-bar="cari" hidden></div>
          <div class="kd-bar kd-host" data-bar="riwayat" hidden></div>
          <div class="kd-bar kd-host" data-bar="dict" hidden></div>
          <div class="kd-bar kd-host" data-bar="setcari" hidden></div>
          <div class="kd-bar kd-host" data-bar="project" hidden>
            <button type="button" class="kd-btn is-primary kd-wide" data-act="prj-new"><i class="ti ti-folder-plus"></i> Project Baru</button>
          </div>
        </div>
        <nav id="konv-bottombar" class="konv-bottombar" aria-label="Navigasi konversi">
          <span class="kb-lens" aria-hidden="true"></span>
          ${DEST.map(d => `
          <button type="button" class="kb-dest" data-dest="${d.id}" aria-label="${d.label}">
            <span class="kb-pill"><i class="ti ${d.icon}"></i><span class="kb-dot" data-badge="${d.badge || ''}" hidden></span></span>
            <span class="kb-label">${d.label}</span>
          </button>`).join('')}
        </nav>
      </div>
      <button type="button" id="konv-fab" class="kd-fab" aria-label="Tempel kode atau mulai sesi baru" aria-pressed="false"><i class="ti ti-plus"></i></button>
    </div>`;
  const bars = {};
  dock.querySelectorAll('.kd-bar').forEach(b => { bars[b.dataset.bar] = b; });
  const bar = dock.querySelector('#konv-bottombar');
  const fab = dock.querySelector('#konv-fab');
  const fld = (b, f) => bars[b].querySelector(`[data-f=${f}]`);

  function makeSheet(id, label, bodyHtml, title) {
    const el = document.createElement('div');
    el.id = id; el.className = 'konv-sheet'; el.hidden = true;
    el.innerHTML = `
      <div class="konv-sheet-scrim" data-close></div>
      <div class="konv-sheet-box" role="dialog" aria-modal="true" aria-label="${label}">
        <div class="konv-sheet-head"><div class="konv-sheet-grab"></div><div class="konv-sheet-title"><span>${title}</span><button type="button" class="konv-sheet-x" data-close aria-label="Tutup"><i class="ti ti-x"></i></button></div></div>
        <div class="konv-sheet-body">${bodyHtml}</div>
      </div>`;
    return el;
  }
  const sheetItem = (m, attr) => `
    <button type="button" class="konv-sheet-item" ${attr}>
      <i class="ti ${m.icon}"></i><span class="ksi-t"><span>${m.label}</span>${m.desc ? `<small>${m.desc}</small>` : ''}</span>
      <span class="konv-sheet-count" data-badge="${m.badge || ''}" hidden></span><i class="ti ti-chevron-right ksi-go"></i>
    </button>`;

  const moreSheet = makeSheet('konv-more-sheet', 'Menu lainnya', `
      ${MORE.map(m => sheetItem(m, `data-sub="${m.sub}"`)).join('')}
      <div class="konv-sheet-pair">${ACTIONS.filter(a => !a.danger).map(a => `<button type="button" class="kd-btn" data-act="${a.act}"><i class="ti ${a.icon}"></i> ${a.label}</button>`).join('')}</div>
      ${ACTIONS.filter(a => a.danger).map(a => `<button type="button" class="kd-btn is-danger kd-wide" data-act="${a.act}"><i class="ti ${a.icon}"></i> ${a.label}</button>`).join('')}`, 'Lainnya');
  const moduleSheet = makeSheet('konv-menu-sheet', 'Pindah modul', '<div data-modules></div>', 'Pindah modul');
  const ctxSheet = makeSheet('konv-ctx-sheet', 'Menu', `
      <div class="kc-status" data-slot="save"></div>
      <div class="kc-group" data-g="sesi">
        <div class="kc-row" data-slot="permintaan"></div>
        <button type="button" class="konv-sheet-item" data-ctx="data"><i class="ti ti-pencil"></i><span class="ksi-t"><span>Ubah RS / Sales / PIC</span></span><i class="ti ti-chevron-right ksi-go"></i></button>
        <div class="kc-row" data-slot="feed" hidden></div>
        <button type="button" class="konv-sheet-item" data-proxy="btn-butuh-bantuan"><i class="ti ti-lifebuoy"></i><span class="ksi-t"><span>Minta Bantuan</span></span></button>
        <button type="button" class="konv-sheet-item" data-proxy="btn-leave-sesi"><i class="ti ti-logout"></i><span class="ksi-t"><span>Keluar dari Sesi</span><small>Sesi tetap berjalan</small></span></button>
        <button type="button" class="konv-sheet-item" data-proxy="btn-end-sesi"><i class="ti ti-square-check"></i><span class="ksi-t"><span>Tutup tanpa Record</span><small>Akhiri sesi ini</small></span></button>
        <button type="button" class="konv-sheet-item is-danger" data-proxy="btn-clear-all"><i class="ti ti-trash"></i><span class="ksi-t"><span>Hapus semua produk</span></span></button>
        <button type="button" class="konv-sheet-item" data-ctx="tutup-clip"><i class="ti ti-x"></i><span class="ksi-t"><span>Tutup clipboard</span></span></button>
      </div>
      <div class="kc-group" data-g="conv">
        <div class="kc-label">Jenis kode</div><div class="kc-row" data-slot="kunci"></div>
        <div class="kc-label">Kolom yang disalin</div><div class="kc-row" data-slot="preset"></div>
        <div class="kc-grid" data-slot="conv-btns"></div>
        <button type="button" class="konv-sheet-item" data-ctx="conv-edit"><i class="ti ti-edit"></i><span class="ksi-t"><span>Ubah daftar kode</span></span></button>
      </div>
      <div class="kc-group" data-g="sesi-list">
        <button type="button" class="konv-sheet-item" data-proxy="btn-sesi-refresh"><i class="ti ti-refresh"></i><span class="ksi-t"><span>Muat ulang</span></span></button>
      </div>
      <div class="kc-group" data-g="dict">
        <button type="button" class="konv-sheet-item" data-proxy="btn-dict-refresh"><i class="ti ti-refresh"></i><span class="ksi-t"><span>Muat ulang</span></span></button>
      </div>`, 'Menu');
  const dataSheet = makeSheet('konv-data-sheet', 'Ubah RS, Sales, PIC', '<div class="kc-row" data-slot="form"></div><button type="button" class="kd-btn is-primary kd-wide" data-close>Selesai</button>', 'RS / Sales / PIC');
  const sendSheet = makeSheet('konv-send-sheet', 'Kirim penawaran', `
      <div class="ks-seg" role="group" aria-label="Mode harga">
        <button type="button" data-mode="ekat" aria-pressed="true">e-Katalog</button>
        <button type="button" data-mode="swasta" aria-pressed="false">Swasta</button>
      </div>
      <div class="ks-total"><span data-f="n"></span><b data-f="total"></b></div>
      <div class="ks-note" data-f="budget" hidden></div>
      <button type="button" class="kd-btn is-wa kd-wide" data-send="wa"><i class="ti ti-brand-whatsapp"></i> Kirim teks ke WhatsApp</button>
      <div class="ks-pair">
        <button type="button" class="kd-btn" data-send="salin"><i class="ti ti-copy"></i> Salin teks</button>
        <button type="button" class="kd-btn" data-proxy="btn-hitung-nego"><i class="ti ti-percentage"></i> Hitung nego</button>
      </div>
      <div class="kc-label">Excel + Drive</div>
      <div class="ks-pair">
        <button type="button" class="kd-btn" data-proxy="btn-export"><b>1</b> Export Excel</button>
        <button type="button" class="kd-btn" data-proxy="btn-drive-upload"><b>2</b> Simpan ke Drive</button>
      </div>
      <div class="ks-note" data-f="drive-hint"></div>
      <a class="ks-link" data-f="drive-open" href="#" target="_blank" rel="noopener" hidden><i class="ti ti-external-link"></i> Buka folder di Drive</a>
      <button type="button" class="kd-btn is-record kd-wide" data-proxy="btn-record"><i class="ti ti-clipboard-check"></i> Record Konversi</button>
      <div class="ks-note" data-f="brand" hidden></div>
      <div class="ks-note" data-f="record-hint"></div>
      <div class="ks-done" data-f="done" hidden>
        <div class="ks-note" data-f="done-sub"></div>
        <button type="button" class="kd-btn kd-wide" data-done="clip-done-link">Salin link Drive</button>
        <button type="button" class="kd-btn kd-wide" data-done="clip-done-alt"></button>
        <button type="button" class="kd-btn kd-wide" data-done="clip-done-work">Export atau ubah lagi</button>
      </div>`, 'Kirim penawaran');

  // Sheet pilihan generik (dipakai section & filter Kebutuhan RS): S.pilihHp(judul, [{v,label,icon,desc,on,danger}]) -> v | null
  const pickSheet = makeSheet('konv-pick-sheet', 'Pilihan', '<div data-list></div>', '');
  let pickDone = null;
  const escPick = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Layar Tempel (overlay penuh di bawah header)
  const tempel = document.createElement('section');
  tempel.id = 'konv-tempel'; tempel.className = 'konv-tempel'; tempel.hidden = true;
  tempel.setAttribute('aria-label', 'Tempel kode');
  tempel.innerHTML = `
    <button type="button" class="kt-paste" data-act="tempel"><i class="ti ti-clipboard-text"></i><b>Tempel dari clipboard</b><small>Salin kode dari WA, lalu ketuk di sini</small></button>
    <button type="button" class="kd-btn kd-wide" data-act="manual"><i class="ti ti-keyboard"></i> Ketik manual</button>
    <button type="button" class="kd-btn kd-wide" data-act="sesi-baru"><i class="ti ti-plus"></i> Sesi baru</button>
    <div class="kt-sec" data-f="last-h" hidden>Lanjutkan yang tadi</div>
    <div class="kt-list" data-f="last"></div>
    <div class="kt-sec" data-f="other-h" hidden>Sesi lain</div>
    <div class="kt-list" data-f="other"></div>
    <button type="button" class="kt-all" data-act="all-sesi" hidden>Lihat semua sesi berjalan</button>`;

  // Snackbar Undo
  const snack = document.createElement('div');
  snack.id = 'konv-snack'; snack.className = 'konv-snack'; snack.hidden = true;
  snack.setAttribute('role', 'status'); snack.setAttribute('aria-live', 'polite');
  snack.innerHTML = '<span class="ksn-t"></span><button type="button" class="ksn-undo">Urungkan</button>';

  [dock, moreSheet, moduleSheet, ctxSheet, dataSheet, sendSheet, pickSheet, tempel, snack].forEach(el => root.appendChild(el));

  // ══ Tumpukan layer + tombol Back ══
  // Tiap layer (sheet / Tempel) mendorong satu entri history (URL sama). Back (tombol Android / gestur) menutup layer teratas
  // DULU. Listener popstate dipasang di fase CAPTURE + stopImmediatePropagation supaya router.js (yang menjalankan
  // setSubroute(sub dari URL) pada tiap popstate) tidak ikut jalan dan melempar user ke sub-tab lain.
  const layers = [];
  let swallow = 0;
  let waiters = [];
  const flushWaiters = () => { const w = waiters; waiters = []; w.forEach(f => f()); };
  function pushLayer(id, closeFn) {
    if (layers.some(l => l.id === id)) return;
    layers.push({ id, closeFn });
    try { window.history.pushState({ ...(window.history.state || {}), konv: id }, '', window.location.href); } catch (_) { /* tanpa history: layer tetap bisa ditutup lewat UI */ }
  }
  function backAndWait(go) {
    return new Promise(res => {
      swallow++;
      const t = setTimeout(() => { if (swallow > 0) swallow--; res(); }, 450);
      waiters.push(() => { clearTimeout(t); res(); });
      try { go(); } catch (_) { clearTimeout(t); swallow = Math.max(0, swallow - 1); res(); }
    });
  }
  // Tutup lewat UI. Promise selesai setelah entri history-nya benar-benar dibuang (aman dipakai sebelum navigasi lain).
  function dismiss(id) {
    const i = layers.findIndex(l => l.id === id);
    if (i < 0) return Promise.resolve();
    const [l] = layers.splice(i, 1);
    try { l.closeFn(); } catch (_) { /* penutupan UI tidak boleh macet */ }
    if (i !== layers.length) return Promise.resolve(); // bukan teratas: entri history menyisa, tidak berbahaya
    return backAndWait(() => window.history.back());
  }
  function dismissAll() {
    const n = layers.length;
    if (!n) return Promise.resolve();
    while (layers.length) { const l = layers.pop(); try { l.closeFn(); } catch (_) { /* lanjut */ } }
    return backAndWait(() => window.history.go(-n));
  }
  function onPop(e) {
    if (swallow > 0) { swallow--; e.stopImmediatePropagation(); flushWaiters(); return; }
    if (layers.length) { // Back dari user: tutup layer teratas saja
      e.stopImmediatePropagation();
      const l = layers.pop();
      try { l.closeFn(); } catch (_) { /* lanjut */ }
      return;
    }
    if (e.state && e.state.konv) e.stopImmediatePropagation(); // maju ke entri layer yang sudah tertutup: abaikan, jangan routing
  }
  cleanups.push(on(window, 'popstate', onPop, { capture: true }));

  // ══ Sheet: buka/tutup ══
  const sheetEls = { more: moreSheet, module: moduleSheet, ctx: ctxSheet, data: dataSheet, send: sendSheet, pick: pickSheet };
  const anySheetOpen = () => Object.values(sheetEls).some(s => !s.hidden);
  function hideSheet(id) { sheetEls[id].hidden = true; if (id === 'data') releaseForm(); if (id === 'pick' && pickDone) { const f = pickDone; pickDone = null; f(null); } root.classList.toggle('konv-sheet-open', anySheetOpen()); schedule(); }
  async function openSheet(id) {
    for (const k of Object.keys(sheetEls)) if (k !== id && !sheetEls[k].hidden) await dismiss('sheet-' + k);
    if (id === 'ctx') fillCtx();
    if (id === 'data') adoptForm();
    if (id === 'send') syncSend();
    if (id === 'module') fillModules();
    sheetEls[id].hidden = false;
    pushLayer('sheet-' + id, () => hideSheet(id));
    root.classList.add('konv-sheet-open');
    schedule();
  }

  let pickOpsi = [];
  S.pilihHp = async (judul, opsi) => {
    pickOpsi = opsi;
    pickSheet.querySelector('.konv-sheet-title span').textContent = judul;
    pickSheet.querySelector('[data-list]').innerHTML = opsi.map((o, i) => `
      <button type="button" class="konv-sheet-item${o.danger ? ' is-danger' : ''}" data-pick="${i}"${o.on ? ' aria-current="true"' : ''}>
        <i class="ti ${o.on ? 'ti-check' : (o.icon || 'ti-point')}"></i><span class="ksi-t"><span>${escPick(o.label)}</span>${o.desc ? `<small>${escPick(o.desc)}</small>` : ''}</span></button>`).join('');
    await openSheet('pick');
    return new Promise(res => { pickDone = res; });
  };
  pickSheet.addEventListener('click', async e => {
    if (e.target.closest('[data-close]')) return dismiss('sheet-pick');
    const b = e.target.closest('[data-pick]'); if (!b) return;
    const done = pickDone; pickDone = null;
    const v = pickOpsi[+b.dataset.pick].v;
    await dismiss('sheet-pick'); // tunggu history bersih sebelum modal / render berikutnya
    done?.(v);
  });

  // ══ Layar & state ══
  let tempelOpen = false;
  let convEdit = false;
  const activeSub = () => SUBS.find(s => q('subtab-' + s)?.classList.contains('active')) || 'cari';
  const hasSesi = () => !!S.currentSesiId;
  function screen() {
    if (tempelOpen) return 'tempel';
    if (q('panel-clip')?.classList.contains('active')) {
      if (root.hasAttribute('data-sesi-empty')) return 'clip-idle';
      return 'clip-' + (['kb', 'list', 'sph'].find(t => q('clip-tab-btn-' + t)?.classList.contains('active')) || 'list');
    }
    return activeSub();
  }
  const val = el => ((el && el.value) || '').trim();
  const txt = el => ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  const rsName = () => val(S.inpRs) || (hasSesi() ? 'Sesi baru (RS belum diisi)' : '');
  const rows = () => (Array.isArray(S.convRows) ? S.convRows : []);

  function renderHeader(sc) {
    let title = '', sub = '';
    const who = [val(S.inpSales), val(S.inpMarsup)].filter(Boolean).join(' · ');
    if (sc === 'tempel') { title = 'Konversi cepat'; sub = val(S.inpMarsup) || who; }
    else if (sc === 'converter') {
      const r = rows(); const gagal = r.filter(x => !x.produk).length;
      if (r.length) { title = gagal ? `${gagal} perlu dicek` : 'Semua cocok'; sub = `${r.length - gagal} cocok dari ${r.length} baris`; }
      else { title = 'Cek hasil'; sub = 'Kode dicocokkan persis ke katalog'; }
    } else if (sc.startsWith('clip')) {
      title = hasSesi() ? rsName() : 'Clipboard'; sub = hasSesi() ? who : 'Belum ada sesi';
    } else if (sc === 'cari') { title = HEAD.cari[0]; sub = hasSesi() ? rsName() : ''; }
    else { [title, sub] = HEAD[sc] || ['Konversian', '']; }
    tTitle.textContent = title; tTitle.title = title;
    tSub.textContent = sub;
    titleBox.classList.toggle('has-sub', !!sub || !!tLive.firstChild);
  }

  const modeSwasta = () => !!S.modeSwastaOutput;
  function renderBars(sc) {
    const n = (S.clipboard || []).length;
    // Footer desktop (kartu "Konversi selesai", "Record revisi") tersembunyi di HP: bar ini yang mengikuti state-nya (finish-state.js).
    const selesai = q('clip-done')?.hidden === false;
    const revisi = !selesai && !!S.sesi?.isClosed && q('btn-record')?.dataset.label === 'Record revisi';
    fld('clip', 'sub').textContent = selesai ? txt(q('clip-done-title'))
      : revisi ? 'Beda dari Record terakhir' : `${n} produk · ${modeSwasta() ? 'Swasta' : 'e-Katalog'}`;
    fld('clip', 'main').textContent = txt(q('clip-total-harga')) || 'Rp 0';
    const utama = bars.clip.querySelector('[data-act=kirim]');
    const alt = bars.clip.querySelector('[data-act=kirim-alt]');
    // textContent hanya diganti kalau berubah, supaya observer tidak berputar.
    const teks = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    teks(utama, selesai ? txt(q('clip-done-main')) : revisi ? 'Record revisi' : 'Kirim');
    utama.disabled = selesai ? !!q('clip-done-main')?.disabled : revisi ? !!q('btn-record')?.disabled : n === 0;
    utama.dataset.proxy = selesai ? 'clip-done-main' : revisi ? 'btn-record' : '';
    alt.hidden = !selesai && !revisi;
    bars.clip.classList.toggle('is-dua', !alt.hidden); // dua tombol: info pindah ke baris sendiri
    teks(alt, selesai ? 'Opsi' : 'Kirim');
    const r = rows();
    const go = bars.conv.querySelector('[data-act=conv-go]');
    if (r.length) {
      const nCek = root.querySelectorAll('#conv-results .conv-check:checked').length;
      fld('conv', 'main').textContent = `${nCek} produk`;
      fld('conv', 'sub').textContent = 'Baris gagal tidak ikut';
      go.textContent = 'Masukkan'; go.disabled = nCek === 0;
    } else {
      fld('conv', 'main').textContent = 'Tempel kode produk';
      fld('conv', 'sub').textContent = 'Dicocokkan persis ke katalog';
      go.textContent = 'Cocokkan'; go.disabled = !val(q('conv-input'));
    }
    const pagu = S.checklistPagu;
    if (pagu != null && !isNaN(pagu)) {
      const b = txt(q('clip-budget')); const sisa = b.match(/Rp.*$/);
      fld('kb', 'sub').textContent = 'Pagu · ' + (/Lebih/i.test(b) ? 'Lebih' : 'Sisa');
      fld('kb', 'main').textContent = `${S.rupiah(pagu)} · ${sisa ? sisa[0] : '—'}`;
    } else {
      fld('kb', 'sub').textContent = 'Kebutuhan RS';
      fld('kb', 'main').textContent = txt(q('kb-count')) || 'Belum ada pagu';
    }
    const want = BAR_OF[sc];
    Object.entries(bars).forEach(([k, el]) => { el.hidden = k !== want; });
    const kbReal = q('kb-real-content');
    bars.kb.querySelector('[data-act=kb-item]').hidden = !kbReal || kbReal.style.display === 'none'; // kosong: tombol utamanya "Catat Permintaan RS" di halaman
  }

  // ══ Adopt: elemen asli yang pindah ke dock / header / sheet selama mode HP ══
  const slot = n => ctxSheet.querySelector(`[data-slot=${n}]`);
  const uiWrap = id => { const s = q(id); const w = s && s.previousElementSibling; return w && w.classList.contains('ui-select') ? w : s; };
  function placeAdopts() {
    adopt(q('search-input')?.closest('.search-wrap'), bars.cari);
    adopt(q('riwayat-search-input')?.closest('.search-wrap'), bars.riwayat);
    adopt(q('dict-search-input')?.closest('.search-wrap'), bars.dict);
    adopt(q('setcari-search-btn'), bars.setcari);
    adopt(q('sph-generate-btn'), bars.sph);
    adopt(q('rt-live'), tLive);
    adopt(q('btn-permintaan'), slot('permintaan')); // badge hitungan ("3/9") ikut
    adopt(q('rt-feed-wrap'), slot('feed'));
    adopt(uiWrap('conv-kunci'), slot('kunci'));
    adopt(uiWrap('conv-preset'), slot('preset'));
    ['btn-conv-retry-err', 'btn-conv-clear', 'btn-conv-copy-tabel', 'btn-conv-copy-gambar'].forEach(id => adopt(q(id), slot('conv-btns')));
    adopt(q('sesi-save-status'), slot('save'));
  }
  const formEl = () => q('inp-rs')?.closest('.clip-header-form');
  const adoptForm = () => adopt(formEl(), slot('form') || dataSheet.querySelector('[data-slot=form]'));
  const releaseForm = () => release(formEl());

  // ══ Sheet ⋯ (konteks) ══
  function fillCtx() {
    const sc = screen();
    const clipScr = sc.startsWith('clip') && sc !== 'clip-idle';
    const g = n => ctxSheet.querySelector(`[data-g="${n}"]`);
    g('sesi').hidden = false;
    g('conv').hidden = sc !== 'converter';
    g('sesi-list').hidden = sc !== 'sesi';
    g('dict').hidden = sc !== 'dictionary';
    ctxSheet.querySelector('[data-ctx=data]').hidden = !hasSesi();
    ctxSheet.querySelector('[data-ctx=tutup-clip]').hidden = !clipScr;
    ctxSheet.querySelector('[data-proxy=btn-clear-all]').hidden = !(S.clipboard || []).length;
    const feed = q('rt-feed-wrap'); slot('feed').hidden = !feed || feed.style.display === 'none';
    syncProxies(ctxSheet);
  }
  function syncProxies(scope) {
    scope.querySelectorAll('[data-proxy]').forEach(b => {
      const real = q(b.dataset.proxy);
      b.disabled = !real || !!real.disabled;
      if (real && b.disabled && real.title && real.title.length < 140) b.title = real.title; else b.removeAttribute('title');
    });
  }

  // ══ Sheet Kirim ══
  function syncSend() {
    const n = (S.clipboard || []).length;
    const set = (f, v) => { const el = sendSheet.querySelector(`[data-f=${f}]`); if (el) el.textContent = v; };
    set('n', `${n} produk`); set('total', txt(q('clip-total-harga')) || 'Rp 0');
    sendSheet.querySelectorAll('.ks-seg button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === 'swasta') === modeSwasta())));
    const bud = q('clip-budget'); const budEl = sendSheet.querySelector('[data-f=budget]');
    budEl.hidden = !bud || !bud.classList.contains('show'); budEl.textContent = budEl.hidden ? '' : txt(bud);
    const bs = q('brand-sesi-status'); const brEl = sendSheet.querySelector('[data-f=brand]');
    brEl.hidden = !bs || bs.hidden || !bs.classList.contains('brand-sesi-bahaya');
    brEl.textContent = brEl.hidden ? '' : 'Campur brand ditanyakan sebelum kirim, Export, atau Record.';
    set('drive-hint', txt(q('conv-step-drive-hint')));
    const open = q('conv-step-drive-open'); const link = sendSheet.querySelector('[data-f=drive-open]');
    const href = open && open.getAttribute('href'); const shown = !!(open && href && href !== '#' && getComputedStyle(open).display !== 'none');
    link.hidden = !shown; if (shown) link.href = href;
    set('record-hint', txt(q('clip-record-hint')));
    const rec = sendSheet.querySelector('[data-proxy=btn-record]');
    const label = ' ' + (q('btn-record')?.dataset.label || 'Record Konversi');
    if (rec.lastChild.textContent !== label) rec.lastChild.textContent = label;
    const done = q('clip-done')?.hidden === false;
    sendSheet.querySelector('[data-f=done]').hidden = !done;
    rec.hidden = done; // sama dengan desktop: sudah selesai = tidak ada tombol Record
    if (done) {
      set('done-sub', `${txt(q('clip-done-title'))}. ${txt(q('clip-done-sub'))}`);
      sendSheet.querySelector('[data-done=clip-done-link]').hidden = q('clip-done-link').hidden;
      sendSheet.querySelector('[data-done=clip-done-alt]').textContent = txt(q('clip-done-alt'));
    }
    sendSheet.querySelector('[data-send=wa]').disabled = n === 0;
    sendSheet.querySelector('[data-send=salin]').disabled = n === 0;
    syncProxies(sendSheet);
  }

  // ══ Sheet pindah modul: isinya DIBACA dari rail asli saat dibuka (fillModuleList di mobile-shell.js, berkelompok) ══
  function fillModules() {
    fillModuleList(moduleSheet.querySelector('[data-modules]'), () => dismiss('sheet-module'));
  }

  // ══ Navigasi ══
  function goSub(sub) {
    if (tempelOpen) dismiss('tempel');
    S.setClipClosed?.(false);
    S.switchTab?.('search');
    q('subtab-' + sub)?.click();
    const body = q('panel-body-' + sub);
    if (body) body.scrollTop = 0;
  }
  function goClip() {
    if (tempelOpen) dismiss('tempel');
    S.setClipClosed?.(false);
    // Pintu "Cari Cepat" menyembunyikan panel Clipboard total (pnm-universal.css .door-cari): masuk lewat pintu Konversi,
    // yang juga memanggil S.switchTab('clip').
    if (root.classList.contains('door-cari') && typeof S.switchDoor === 'function') S.switchDoor('konversi');
    else S.switchTab?.('clip');
  }

  // ══ Tempel ══
  function setTempel(open) {
    tempelOpen = open;
    tempel.hidden = !open;
    fab.setAttribute('aria-pressed', String(open));
    if (open) { try { S.loadSesiList?.(); } catch (_) { /* daftar sesi opsional */ } renderTempelList(); }
    schedule();
  }
  async function openTempel() {
    if (tempelOpen) { await dismiss('tempel'); return; }
    for (const k of Object.keys(sheetEls)) if (!sheetEls[k].hidden) await dismiss('sheet-' + k);
    setTempel(true);
    pushLayer('tempel', () => setTempel(false));
  }
  function bukaConverter(fokus) {
    goSub('converter');
    if (fokus) setTimeout(() => q('conv-input')?.focus(), 30);
  }
  async function tempelDariClipboard() {
    let teks = '';
    // WAJIB dipanggil langsung dari ketukan (butuh user activation). Ditolak / kosong -> buka kolom ketik.
    try { teks = (await navigator.clipboard.readText()) || ''; } catch (_) { teks = ''; }
    teks = teks.trim();
    if (!teks) { toast('Clipboard kosong atau izin baca ditolak', 'info', { detail: 'Ketik atau tempel kodenya di kolom yang terbuka.' }); convEdit = true; bukaConverter(true); return; }
    const inp = q('conv-input'); if (!inp) return;
    inp.value = teks;
    const kunci = q('conv-kunci');
    if (kunci && kunci.value !== 'auto') { kunci.value = 'auto'; kunci.dispatchEvent(new Event('change', { bubbles: true })); }
    convEdit = false;
    bukaConverter(false);
    q('btn-conv-proses')?.click(); // pencocokan asli (converter.js): kode persis saja
  }
  function renderTempelList() {
    const cards = [...(S.sesiList ? S.sesiList.querySelectorAll('.sesi-card') : [])];
    const lastId = String((S.sesiPointer && S.sesiPointer.read && S.sesiPointer.read()) || S.currentSesiId || '');
    const info = c => {
      const f = k => txt(c.querySelector(`[data-f=${k}]`));
      return {
        id: c.dataset.id, nama: txt(c.querySelector('.rcard-name')) || '(Nama RS belum diisi)', card: c,
        sub: [f('sales'), f('produk'), f('waktu')].filter(Boolean).join(' · '),
      };
    };
    const items = cards.map(info);
    const iLast = Math.max(0, items.findIndex(i => i.id === lastId));
    const last = items.length ? items.splice(iLast, 1)[0] : null;
    const mk = (i, primary) => {
      const d = document.createElement('div'); d.className = 'kt-card';
      const t = document.createElement('div'); t.className = 'kt-card-t';
      const n = document.createElement('div'); n.className = 'kt-card-n'; n.textContent = i.nama;
      const m = document.createElement('div'); m.className = 'kt-card-m'; m.textContent = i.sub;
      t.append(n, m);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'kd-btn' + (primary ? ' is-primary' : ''); b.textContent = 'Buka'; b.dataset.open = i.id;
      b.setAttribute('aria-label', 'Buka sesi ' + i.nama);
      d.append(t, b); return d;
    };
    const rest = items.slice(0, 4);
    tempel.querySelector('[data-f=last]').replaceChildren(...(last ? [mk(last, true)] : []));
    tempel.querySelector('[data-f=other]').replaceChildren(...rest.map(i => mk(i, false)));
    tempel.querySelector('[data-f=last-h]').hidden = !last;
    tempel.querySelector('[data-f=other-h]').hidden = !rest.length;
    tempel.querySelector('.kt-all').hidden = items.length <= 4;
    tempel._cards = new Map([...(last ? [last] : []), ...items].map(i => [i.id, i.card]));
  }
  tempel.addEventListener('click', async e => {
    if (e.target.closest('[data-act=sesi-baru]')) { await dismiss('tempel'); q('btn-sesi-baru')?.click(); return; } // tombol asli (toolbar, tersembunyi di HP)
    const open = e.target.closest('[data-open]');
    if (open) { const card = tempel._cards && tempel._cards.get(open.dataset.open); await dismiss('tempel'); card?.click(); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'tempel') tempelDariClipboard();
    else if (a.dataset.act === 'manual') { convEdit = true; await dismiss('tempel'); bukaConverter(true); }
    else if (a.dataset.act === 'all-sesi') { await dismiss('tempel'); goSub('sesi'); }
  });

  // ══ Undo + hapus item ══
  let snackTimer = null;
  function hideSnack() { clearTimeout(snackTimer); snack.hidden = true; snack._undo = null; }
  S.batalkanUndoHp = hideSnack; // hapus ditolak/gagal: produknya dikembalikan clipboard.js, snackbar ikut hilang
  function showSnack(teks, undo) {
    clearTimeout(snackTimer);
    snack.querySelector('.ksn-t').textContent = teks;
    snack._undo = undo; snack.hidden = false;
    snackTimer = setTimeout(hideSnack, UNDO_MS);
  }
  snack.querySelector('.ksn-undo').addEventListener('click', async () => {
    const fn = snack._undo; hideSnack();
    if (!fn) return;
    let ok = false; try { ok = await fn(); } catch (_) { ok = false; }
    toast(ok ? 'Produk dikembalikan' : 'Tidak bisa dikembalikan', ok ? 'success' : 'warning', ok ? undefined : { detail: 'Sesi berubah atau produk sudah ada lagi. Tambahkan dari Cari.' });
  });
  const clipItemOf = kode => (S.clipboard || []).find(c => c.kode_produk === kode);
  function hapusItemClip(kode) {
    const item = clipItemOf(kode); if (!item) return false;
    const salinan = { ...item }; const idx = S.clipboard.indexOf(item); const sesiId = S.currentSesiId || null;
    const real = [...root.querySelectorAll('#clip-list .clip-remove')].find(b => b.dataset.kode === kode);
    if (!real) return false;
    real.click(); // jalur hapus asli (removeFromClip + DELETE ke server + sinkron Kebutuhan RS)
    showSnack(`${String(salinan.nama_produk || kode).slice(0, 48)} dihapus`, () => S.pulihkanItemKeClip(salinan, idx, sesiId));
    return true;
  }
  const clipListEl = q('clip-list');
  if (clipListEl) {
    // Jalur non-gesture + area "Hapus" yang terbuka
    cleanups.push(on(clipListEl, 'click', async e => {
      if (!isPhone()) return;
      const btn = e.target.closest('.qty-btn');
      if (btn && btn.dataset.d === '-1') {
        const item = clipItemOf(btn.dataset.kode);
        if (item && item.qty <= 1) { // qty turun dari 1 = tanya dulu
          e.stopPropagation(); e.preventDefault();
          const ok = await S.showConfirmModal?.({ title: 'Hapus dari Clipboard?', text: item.nama_produk || item.kode_produk, okText: 'Hapus', cancelText: 'Batal', danger: true });
          if (ok) hapusItemClip(item.kode_produk);
        }
        return;
      }
      const card = e.target.closest('.clip-item');
      if (card && card.classList.contains('is-open') && e.clientX > card.getBoundingClientRect().right) { e.stopPropagation(); hapusItemClip(card.dataset.kode); return; }
      clipListEl.querySelectorAll('.clip-item.is-open').forEach(o => { if (o !== card) { o.classList.remove('is-open'); o.style.removeProperty('--sw'); } });
    }, { capture: true }));

    // Geser kiri
    let drag = null;
    const setSw = (el, px) => el.style.setProperty('--sw', px + 'px');
    cleanups.push(on(clipListEl, 'pointerdown', e => {
      if (!isPhone() || e.pointerType === 'mouse' || e.target.closest('input,button,a')) return;
      const el = e.target.closest('.clip-item'); if (!el) return;
      clipListEl.querySelectorAll('.clip-item.is-open').forEach(o => { if (o !== el) { o.classList.remove('is-open'); o.style.removeProperty('--sw'); } });
      drag = { el, x: e.clientX, y: e.clientY, base: el.classList.contains('is-open') ? -SWIPE_OPEN : 0, active: false, dx: 0, id: e.pointerId };
    }));
    cleanups.push(on(window, 'pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // gulir vertikal: biarkan
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        drag.active = true; drag.el.classList.add('is-dragging');
        try { drag.el.setPointerCapture(e.pointerId); } catch (_) { /* tidak wajib */ }
      }
      drag.dx = Math.max(-SWIPE_COMMIT - 40, Math.min(0, drag.base + dx));
      setSw(drag.el, drag.dx);
    }));
    const endDrag = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const { el, active, dx } = drag; drag = null;
      if (!active) return;
      el.classList.remove('is-dragging');
      if (dx <= -SWIPE_COMMIT) { el.classList.remove('is-open'); el.style.removeProperty('--sw'); hapusItemClip(el.dataset.kode); }
      else if (dx <= -48) { el.classList.add('is-open'); setSw(el, -SWIPE_OPEN); }
      else { el.classList.remove('is-open'); el.style.removeProperty('--sw'); }
    };
    cleanups.push(on(window, 'pointerup', endDrag));
    cleanups.push(on(window, 'pointercancel', endDrag));
  }

  // ══ Cari: ＋ / stepper di tiap kartu hasil (qty = item Clipboard yang sama, lewat tombol qty asli) ══
  function augmentResults() {
    if (!isPhone() || !S.resultsEl) return;
    S.resultsEl.querySelectorAll('.rcard.rc3[data-kode]').forEach(card => {
      const cta = card.querySelector('.rcard-cta'); if (!cta) return;
      const item = clipItemOf(card.dataset.kode);
      let st = cta.querySelector('.konv-step');
      if (!item) { st?.remove(); cta.classList.remove('has-step'); return; }
      if (!st) {
        st = document.createElement('div'); st.className = 'konv-step';
        st.innerHTML = '<button type="button" data-d="-1" aria-label="Kurangi">−</button><b aria-live="polite"></b><button type="button" data-d="1" aria-label="Tambah">+</button>';
        cta.appendChild(st);
      }
      st.querySelector('b').textContent = String(item.qty);
      cta.classList.add('has-step');
    });
  }
  if (S.resultsEl) {
    cleanups.push(on(S.resultsEl, 'click', e => {
      const b = e.target.closest('.konv-step button'); if (!b) return;
      e.stopPropagation();
      const card = b.closest('.rcard'); const kode = card && card.dataset.kode;
      const item = kode && clipItemOf(kode); if (!item) return;
      if (b.dataset.d === '-1' && item.qty <= 1) { hapusItemClip(kode); return; }
      const real = [...root.querySelectorAll('#clip-list .qty-btn')].find(x => x.dataset.kode === kode && x.dataset.d === b.dataset.d);
      real?.click();
      const now = clipItemOf(kode); if (now) b.parentNode.querySelector('b').textContent = String(now.qty);
    }, { capture: true }));
  }

  // ══ Chip peringatan Clipboard (brand campur; stok = tombol asli #clip-stok-chip) ══
  const brandEl = q('brand-sesi-status');
  function syncBrandChip() {
    if (!brandEl) return;
    const bahaya = brandEl.classList.contains('brand-sesi-bahaya');
    brandEl.dataset.chip = bahaya ? 'Campur brand' : (txt(brandEl) || '');
    brandEl.setAttribute('role', 'button'); brandEl.tabIndex = 0;
    brandEl.setAttribute('aria-expanded', String(brandEl.classList.contains('is-open')));
  }
  if (brandEl) {
    const toggle = () => { if (!isPhone()) return; brandEl.classList.toggle('is-open'); syncBrandChip(); };
    cleanups.push(on(brandEl, 'click', toggle));
    cleanups.push(on(brandEl, 'keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }));
  }

  // ══ Kebutuhan: chip filter (tampilan saja; data & status tetap dari permintaan-rs.js) ══
  const kbList = q('kb-list');
  const kbChips = document.createElement('div');
  kbChips.className = 'konv-kbchips'; kbChips.setAttribute('role', 'group'); kbChips.setAttribute('aria-label', 'Filter kebutuhan');
  const FILTER = [['semua', 'Semua item'], ['belum', 'Belum cocok'], ['cocok', 'Cocok']];
  kbChips.innerHTML = '<button type="button" aria-haspopup="dialog"><span>Semua item</span><i class="ti ti-chevron-down"></i></button>';
  kbChips.addEventListener('click', async () => {
    const now = kbList?.getAttribute('data-kbf') || 'semua';
    const v = await S.pilihHp('Tampilkan', FILTER.map(([k, l]) => ({ v: k, label: l, on: k === now })));
    if (!v) return;
    kbList?.setAttribute('data-kbf', v);
    kbChips.querySelector('span').textContent = FILTER.find(f => f[0] === v)[1];
  });
  if (kbList) { kbList.setAttribute('data-kbf', 'semua'); kbList.parentNode.insertBefore(kbChips, kbList); }

  // ══ Handler tombol ══
  bar.addEventListener('click', async e => {
    const b = e.target.closest('.kb-dest'); if (!b) return;
    const d = DEST.find(x => x.id === b.dataset.dest);
    if (d.more) { if (!moreSheet.hidden) await dismiss('sheet-more'); else await openSheet('more'); return; }
    await dismissAll();
    if (d.clip) goClip(); else goSub(d.sub);
    schedule();
  });
  fab.addEventListener('click', openTempel);
  menuBtn.addEventListener('click', () => openSheet('module'));
  ctxBtn.addEventListener('click', () => openSheet('ctx'));
  dock.addEventListener('click', e => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'kirim') { if (a.dataset.proxy) q(a.dataset.proxy)?.click(); else openSheet('send'); }
    else if (act === 'kirim-alt') openSheet('send');
    else if (act === 'conv-go') (rows().length ? q('btn-conv-add-all') : q('btn-conv-proses'))?.click();
    else if (act === 'kb-item') q('btn-permintaan')?.click();
    else if (act === 'prj-new') root.querySelector('#prj-root [data-act="new-toggle"]')?.click();
  });
  moreSheet.addEventListener('click', async e => {
    if (e.target.closest('[data-close]')) return dismiss('sheet-more');
    const it = e.target.closest('[data-sub]');
    const ac = e.target.closest('[data-act]');
    if (it) { await dismiss('sheet-more'); goSub(it.dataset.sub); schedule(); return; }
    if (ac) { await dismiss('sheet-more'); q(ACT_TARGET[ac.dataset.act])?.click(); }
  });
  moduleSheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) dismiss('sheet-module'); });
  dataSheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) dismiss('sheet-data'); });
  ctxSheet.addEventListener('click', async e => {
    if (e.target.closest('[data-close]')) return dismiss('sheet-ctx');
    const p = e.target.closest('[data-proxy]');
    const c = e.target.closest('[data-ctx]');
    if (p) { if (p.disabled) return; const real = q(p.dataset.proxy); await dismiss('sheet-ctx'); real?.click(); return; }
    if (!c) return;
    await dismiss('sheet-ctx');
    if (c.dataset.ctx === 'data') openSheet('data');
    else if (c.dataset.ctx === 'conv-edit') { convEdit = true; schedule(); setTimeout(() => q('conv-input')?.focus(), 30); }
    else if (c.dataset.ctx === 'tutup-clip') { q('clip-close-btn')?.click(); S.switchTab?.('search'); schedule(); }
  });
  sendSheet.addEventListener('click', async e => {
    if (e.target.closest('[data-close]')) return dismiss('sheet-send');
    const m = e.target.closest('.ks-seg button');
    if (m) { q(m.dataset.mode === 'swasta' ? 'com-swasta' : 'com-ekat')?.click(); setTimeout(syncSend, 0); return; }
    const d = e.target.closest('[data-done]');
    if (d) { await dismiss('sheet-send'); q(d.dataset.done)?.click(); schedule(); return; }
    const s = e.target.closest('[data-send]');
    if (s) { if (!s.disabled && S.kirimDaftarProduk) await S.kirimDaftarProduk(s.dataset.send === 'wa' ? 'whatsapp' : 'salin'); return; }
    const p = e.target.closest('[data-proxy]');
    if (p && !p.disabled) { q(p.dataset.proxy)?.click(); setTimeout(syncSend, 60); }
  });

  // ══ Sinkron layar ══
  function sync() {
    if (!isPhone()) return;
    const sc = screen();
    root.dataset.konvScreen = sc;
    root.dataset.konvConv = rows().length && !convEdit ? 'hasil' : 'input';
    renderHeader(sc);
    renderBars(sc);
    syncBrandChip();
    const onClip = sc.startsWith('clip');
    const inMore = MORE.some(m => m.sub === sc);
    let idx = -1;
    bar.querySelectorAll('.kb-dest').forEach((b, i) => {
      const d = DEST.find(x => x.id === b.dataset.dest);
      const act = tempelOpen || sc === 'converter' ? false : d.clip ? onClip : d.more ? (inMore || !moreSheet.hidden) : d.sub === sc;
      b.classList.toggle('is-active', !!act);
      b.setAttribute('aria-current', act ? 'page' : 'false');
      if (act) idx = i;
    });
    bar.classList.toggle('no-active', idx < 0);
    if (idx >= 0) bar.style.setProperty('--kb-i', String(idx));
    root.querySelectorAll('[data-badge]').forEach(el => {
      const src = el.dataset.badge && q(el.dataset.badge);
      const n = src ? (src.textContent || '').trim() : '';
      const show = src && src.style.display !== 'none' && !src.hidden && n && n !== '0';
      el.hidden = !show;
      if (show && el.classList.contains('konv-sheet-count')) el.textContent = n;
    });
    const pc = q('btn-permintaan-count'); ctxBtn.querySelector('.konv-ctx-dot').hidden = !pc || pc.hidden || !txt(pc);
    if (!sendSheet.hidden) syncSend();
    if (!ctxSheet.hidden) fillCtx();
    if (tempelOpen) renderTempelList();
    augmentResults();
    measureDock();
  }
  let raf = 0;
  const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; sync(); }); };

  // Ruang di bawah untuk konten = tinggi dock yang diukur (bar aksi bisa muncul/hilang)
  function measureDock() {
    const r = root.getBoundingClientRect(); const d = dock.getBoundingClientRect();
    if (d.height) root.style.setProperty('--konv-dock-h', Math.max(0, Math.round(r.bottom - d.top)) + 'px');
  }
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(measureDock); ro.observe(dock); }

  // Keyboard: dock (kolom cari / tombol utama) naik mengikuti visualViewport; saat keyboard terbuka nav + ＋ disembunyikan
  const vv = window.visualViewport;
  function onKb() {
    if (!isPhone()) return;
    const inset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const open = inset > 120;
    root.style.setProperty('--konv-kb', open ? inset + 'px' : '0px');
    root.classList.toggle('konv-kb-open', open);
    const ae = document.activeElement;
    root.classList.toggle('konv-kb-slot', open && !!(ae && ae.closest && ae.closest('#konv-slot')));
    measureDock();
  }
  if (vv) { cleanups.push(on(vv, 'resize', onKb)); cleanups.push(on(vv, 'scroll', onKb)); }
  cleanups.push(on(document, 'focusin', onKb));
  cleanups.push(on(document, 'focusout', () => setTimeout(onKb, 60)));
  cleanups.push(on(document, 'keydown', e => {
    if (e.key !== 'Escape' || !layers.length) return;
    dismiss(layers[layers.length - 1].id);
  }));
  const convInput = q('conv-input');
  if (convInput) cleanups.push(on(convInput, 'input', () => { if (isPhone()) schedule(); }));
  const convResults = q('conv-results');
  if (convResults) cleanups.push(on(convResults, 'change', e => { if (e.target.classList && e.target.classList.contains('conv-check')) schedule(); }));
  ['inp-rs', 'inp-sales', 'inp-marsup'].forEach(id => { const el = q(id); if (el) cleanups.push(on(el, 'input', schedule)); });

  // ══ Observer: sumber kebenaran tetap elemen asli ══
  const mo = new MutationObserver(schedule);
  const watch = (el, o) => { if (el) mo.observe(el, o); };
  const attrs = { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'href'] };
  const deep = { attributes: true, attributeFilter: ['class', 'style', 'hidden'], childList: true, characterData: true, subtree: true };
  SUBS.forEach(s => watch(q('subtab-' + s), attrs));
  ['panel-clip', 'clip-tab-btn-kb', 'clip-tab-btn-list', 'clip-tab-btn-sph', 'com-ekat', 'com-swasta', 'clip-budget', 'btn-export', 'btn-drive-upload',
   'btn-hitung-nego', 'btn-record', 'btn-butuh-bantuan', 'btn-leave-sesi', 'btn-end-sesi', 'btn-clear-all', 'conv-step-drive-open', 'kb-real-content', 'rt-feed-wrap']
    .forEach(id => watch(q(id), attrs));
  ['sesi-badge', 'tab-badge', 'setcari-badge', 'clip-total', 'clip-total-harga', 'conv-status', 'clip-header-compact', 'kb-count', 'clip-record-hint',
   'conv-step-drive-hint', 'btn-permintaan-count', 'session-indicator-text']
    .forEach(id => watch(q(id), deep));
  watch(brandEl, { attributes: true, attributeFilter: ['class', 'hidden'], childList: true, characterData: true, subtree: true });
  watch(convResults, { childList: true, subtree: true });
  const moDone = new MutationObserver(schedule);
  [q('clip-done'), q('btn-record')].forEach(el => { if (el) moDone.observe(el, { attributes: true, attributeFilter: ['hidden', 'disabled', 'data-label'], childList: true, characterData: true, subtree: true }); });
  cleanups.push(() => moDone.disconnect());
  watch(S.resultsEl, { childList: true });
  watch(S.sesiList, { childList: true });
  watch(root, { attributes: true, attributeFilter: ['data-sesi-empty', 'data-subtab'] });

  // ══ HP <-> desktop ══
  function onViewport() {
    document.documentElement.classList.toggle('konv-phone', isPhone());
    if (isPhone()) {
      loadMobileShellCss(); // hanya di HP: gaya daftar "Pindah modul" (.msh-group/.msh-row) + token bahan dock; fallback ada di mobile.css, jadi tidak ditunggu
      placeAdopts(); sync();
    }
    else {
      dismissAll();
      if (tempelOpen) { tempelOpen = false; tempel.hidden = true; }
      hideSnack(); releaseForm(); releaseAll();
      delete root.dataset.konvScreen; delete root.dataset.konvConv;
      root.classList.remove('konv-kb-open', 'konv-kb-slot', 'konv-sheet-open');
      root.style.removeProperty('--konv-dock-h'); root.style.removeProperty('--konv-kb');
    }
  }
  cleanups.push(on(window, 'resize', onViewport));
  onViewport();

  return function cleanup() {
    mo.disconnect(); ro?.disconnect(); cancelAnimationFrame(raf); clearTimeout(snackTimer);
    cleanups.splice(0).forEach(fn => { try { fn?.(); } catch (_) { /* lepas sebisanya */ } });
    layers.length = 0; // entri history yang tersisa tidak berbahaya: listener Back sudah dilepas, URL-nya sama
    releaseForm();
    releaseAll(); // semua elemen asli kembali ke tempat semula sebelum dock/sheet dibuang
    document.documentElement.classList.remove('konv-phone');
    delete root.dataset.konvScreen; delete root.dataset.konvConv;
    root.classList.remove('konv-kb-open', 'konv-kb-slot', 'konv-sheet-open');
    root.style.removeProperty('--konv-dock-h'); root.style.removeProperty('--konv-kb');
    kbChips.remove(); kbList?.removeAttribute('data-kbf');
    if (brandEl) { ['data-chip', 'role', 'tabindex', 'aria-expanded'].forEach(a => brandEl.removeAttribute(a)); brandEl.classList.remove('is-open'); }
    clipListEl?.querySelectorAll('.clip-item.is-open').forEach(o => o.classList.remove('is-open'));
    S.resultsEl?.querySelectorAll('.konv-step').forEach(s => s.remove());
    [menuBtn, titleBox, ctxBtn, dock, moreSheet, moduleSheet, ctxSheet, dataSheet, sendSheet, pickSheet, tempel, snack].forEach(el => el.remove());
  };
}
