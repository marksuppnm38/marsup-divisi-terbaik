// Navigasi mobile modul konversian (HP, <=640px). Material 3 "navigation bar" + bottom sheet "Lainnya".
//
// Kenapa ada: di HP tombol sub-tab (.subtab-btn) disembunyikan global dan sidebar menciut jadi rail ikon,
// jadi Konversi Berjalan / Riwayat / Project / Converter / Cari SET / Dictionary tidak bisa dijangkau.
// File ini TIDAK menduplikasi logika: semua tujuan hanya meng-klik tombol sub-tab yang sudah ada
// (switchSubTab di index.js) atau tab Clipboard bawaan (S.switchTab di clipboard.js).
// Seluruh tampilannya ada di mobile.css, dan hanya aktif di <=640px.
//
// COORD LOG
//   2026-11-29 (DESIGN.md fase B+C): dock kaca mengambang + lens yang meluncur (satu elemen penanda aktif),
//   tombol [≡] di header membuka sheet pindah modul, pill sesi + presence + Permintaan RS DIPINDAH (bukan
//   di-clone) ke header di HP supaya semua handler/ID asli tetap hidup, rail .pw-nav disembunyikan lewat
//   kelas html.konv-phone. Sheet "Lainnya" bertambah Preferensi / Tema / Keluar (klik tombol aslinya). — Claude

const DEST = [
  { id: 'cari', label: 'Cari', icon: 'ti-search', sub: 'cari' },
  { id: 'sesi', label: 'Berjalan', icon: 'ti-list-details', sub: 'sesi', badge: 'sesi-badge' },
  { id: 'converter', label: 'Converter', icon: 'ti-clipboard-copy', sub: 'converter' },
  { id: 'clip', label: 'Clipboard', icon: 'ti-clipboard', clip: true, badge: 'tab-badge' },
  { id: 'more', label: 'Lainnya', icon: 'ti-dots', more: true },
];
// Aksi yang dulu ada di rail/topbar; di HP cukup meng-klik tombol aslinya (logika tetap di nav.js / index.js).
const ACTIONS = [
  { label: 'Preferensi', icon: 'ti-settings', act: 'settings' },
  { label: 'Tema terang / gelap', icon: 'ti-sun-moon', act: 'theme' },
  { label: 'Keluar', icon: 'ti-logout', act: 'logout' },
];
const ACT_TARGET = { settings: 'settings-toggle', theme: 'pwNavThemeToggle', logout: 'pwNavLogoutBtn' };
const MORE = [
  { label: 'Riwayat', icon: 'ti-history', sub: 'riwayat' },
  { label: 'Project', icon: 'ti-folders', sub: 'project' },
  { label: 'Cari SET', icon: 'ti-box-multiple', sub: 'setcari', badge: 'setcari-badge' },
  { label: 'Dictionary', icon: 'ti-book-2', sub: 'dictionary' },
];

export function installMobileNav(S) {
  const root = document.getElementById('app-root');
  if (!root || root.querySelector('#konv-bottombar')) return () => {};

  const bar = document.createElement('nav');
  bar.id = 'konv-bottombar';
  bar.className = 'konv-bottombar glass';
  bar.setAttribute('aria-label', 'Navigasi konversi');
  bar.innerHTML = `<span class="kb-lens" aria-hidden="true"></span>` + DEST.map(d => `
    <button type="button" class="kb-dest" data-dest="${d.id}" aria-label="${d.label}">
      <span class="kb-pill"><i class="ti ${d.icon}"></i><span class="kb-dot" data-badge="${d.badge || ''}" hidden></span></span>
      <span class="kb-label">${d.label}</span>
    </button>`).join('');

  const sheetItem = (m, attr) => `
        <button type="button" class="konv-sheet-item" ${attr}>
          <i class="ti ${m.icon}"></i><span>${m.label}</span>
          <span class="konv-sheet-count" data-badge="${m.badge || ''}" hidden></span>
        </button>`;

  // Sheet "Lainnya": sub-tab sisa + aksi yang dulu ada di rail/topbar (Preferensi, Tema, Keluar).
  const sheet = document.createElement('div');
  sheet.id = 'konv-more-sheet';
  sheet.className = 'konv-sheet';
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="konv-sheet-scrim" data-close></div>
    <div class="konv-sheet-box" role="dialog" aria-modal="true" aria-label="Menu lainnya">
      <div class="konv-sheet-head glass"><div class="konv-sheet-grab"></div></div>
      <div class="konv-sheet-body">
      ${MORE.map(m => sheetItem({ ...m, label: m.label }, `data-sub="${m.sub}"`)).join('')}
      <div class="konv-sheet-sep"></div>
      ${ACTIONS.map(a => sheetItem(a, `data-act="${a.act}"`)).join('')}
      </div>
    </div>`;

  // Sheet pindah modul: isinya DIBACA dari rail asli (#app-nav) saat dibuka, jadi tidak ada daftar modul kedua.
  const menuSheet = document.createElement('div');
  menuSheet.id = 'konv-menu-sheet';
  menuSheet.className = 'konv-sheet';
  menuSheet.hidden = true;
  menuSheet.innerHTML = `
    <div class="konv-sheet-scrim" data-close></div>
    <div class="konv-sheet-box" role="dialog" aria-modal="true" aria-label="Pindah modul">
      <div class="konv-sheet-head glass"><div class="konv-sheet-grab"></div><div class="konv-sheet-title">Pindah modul</div></div>
      <div class="konv-sheet-body" data-modules></div>
    </div>`;

  // Tombol [≡] di header (hanya tampil di HP, lihat mobile.css).
  const topbar = root.querySelector('.pw-topbar');
  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'konv-menu-btn';
  menuBtn.setAttribute('aria-label', 'Pindah modul');
  menuBtn.innerHTML = '<i class="ti ti-menu-2"></i>';
  topbar?.insertBefore(menuBtn, topbar.firstChild);
  topbar?.classList.add('glass');

  root.appendChild(bar);
  root.appendChild(sheet);
  root.appendChild(menuSheet);

  const q = id => document.getElementById(id);
  const mq = window.matchMedia('(max-width:640px)');
  const isPhone = () => mq.matches;
  const closeSheet = () => { sheet.hidden = true; menuSheet.hidden = true; };
  const anySheetOpen = () => !sheet.hidden || !menuSheet.hidden;

  // ── Pemindahan elemen header (HP) ↔ toolbar (desktop/tablet) ──
  // Elemen ASLI dipindah, bukan di-clone: handler, ID, dan state-nya (realtime.js, permintaan-rs.js) ikut jalan.
  const toolbar = q('konv-toolbar');
  const pill = q('session-indicator');
  const live = q('rt-live');
  const btnReq = q('btn-permintaan');
  const actions = topbar?.querySelector('.pw-topbar-actions');
  const headerRight = toolbar?.querySelector('.header-right');
  function place() {
    if (!actions || !toolbar) return;
    if (isPhone()) {
      // urutan akhir di header: pill, presence, Permintaan RS, (gear disembunyikan CSS)
      const gear = q('settings-toggle');
      [pill, live, btnReq].forEach(el => { if (el && el.parentNode !== actions) actions.insertBefore(el, gear); });
    } else {
      if (pill && pill.parentNode !== toolbar) toolbar.insertBefore(pill, toolbar.firstChild);
      if (live && live.parentNode !== toolbar) toolbar.insertBefore(live, pill ? pill.nextSibling : toolbar.firstChild);
      if (btnReq && headerRight && btnReq.parentNode !== headerRight) headerRight.appendChild(btnReq);
    }
  }
  // Keluar dari Sesi + Selesaikan Sesi: di HP pindah ke menu ⋯ (Fase 4 sudah punya menu itu), supaya strip header
  // clipboard hanya berisi identitas sesi + ⋯ + tutup. Elemen & ID asli yang dipindah, handler clipboard.js ikut jalan.
  const btnLeave = q('btn-leave-sesi');
  const btnEnd = q('btn-end-sesi');
  const moreMenu = q('clip-more-menu');
  const exitGroup = root.querySelector('.clip-sesi-exit');
  function placeSesiButtons() {
    if (!moreMenu || !exitGroup) return;
    const sep = moreMenu.querySelector('.clip-more-sep');
    if (isPhone()) {
      [btnLeave, btnEnd].forEach(b => {
        if (!b || b.parentNode === moreMenu) return;
        b.classList.add('clip-more-item');
        b.setAttribute('role', 'menuitem');
        moreMenu.insertBefore(b, sep);
      });
    } else {
      [btnLeave, btnEnd].forEach(b => {
        if (!b || b.parentNode === exitGroup) return;
        b.classList.remove('clip-more-item');
        b.removeAttribute('role');
        exitGroup.appendChild(b);
      });
    }
  }
  // Judul header mengikuti layar: tab Clipboard memakai panel yang sama dengan Cari Produk, jadi teks aslinya ("Cari Produk") salah.
  const crumbEl = q('pw-topbar-crumb-text');
  let crumbAsli = crumbEl ? crumbEl.textContent : '';
  const setCrumb = () => {
    if (!crumbEl) return;
    const onClip = isPhone() && q('panel-clip')?.classList.contains('active');
    const t = crumbEl.textContent;
    if (onClip) { if (t !== 'Clipboard') { crumbAsli = t; crumbEl.textContent = 'Clipboard'; } }
    else if (t === 'Clipboard') crumbEl.textContent = crumbAsli;
    else crumbAsli = t;
  };
  const setPhoneClass = () => document.documentElement.classList.toggle('konv-phone', isPhone());

  function goSub(sub) {
    S.switchTab?.('search');
    q('subtab-' + sub)?.click();
    const body = q('panel-body-' + sub);
    if (body) body.scrollTop = 0;
  }

  // Isi sheet modul dari rail asli. Tidak ada data modul tersimpan di sini.
  function fillModules() {
    const host = menuSheet.querySelector('[data-modules]');
    const items = [...document.querySelectorAll('#app-nav .pw-nav-item')];
    host.innerHTML = '';
    items.forEach(a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'konv-sheet-item' + (a.classList.contains('active') ? ' is-current' : '');
      const ic = document.createElement('i');
      ic.className = a.querySelector('i.ti')?.className || 'ti ti-square';
      const lb = document.createElement('span');
      lb.textContent = a.querySelector('span')?.textContent || a.title || '';
      b.append(ic, lb);
      if (a.classList.contains('active')) b.setAttribute('aria-current', 'page');
      b.addEventListener('click', () => {
        closeSheet();
        if (!a.classList.contains('active')) a.click(); // modul aktif: cukup tutup (klik asli akan membuka accordion rail)
      });
      host.appendChild(b);
    });
  }
  menuBtn.addEventListener('click', () => { closeSheet(); fillModules(); menuSheet.hidden = false; });

  bar.addEventListener('click', e => {
    const b = e.target.closest('.kb-dest');
    if (!b) return;
    const d = DEST.find(x => x.id === b.dataset.dest);
    if (d.more) { menuSheet.hidden = true; sheet.hidden = !sheet.hidden; return; }
    closeSheet();
    if (d.clip) S.switchTab?.('clip'); else goSub(d.sub);
    sync();
  });
  const onSheetClick = e => {
    if (e.target.closest('[data-close]')) return closeSheet();
    const it = e.target.closest('.konv-sheet-item');
    if (!it || !it.closest('#konv-more-sheet')) return;
    closeSheet();
    if (it.dataset.act) { q(ACT_TARGET[it.dataset.act])?.click(); return; }
    goSub(it.dataset.sub);
    sync();
  };
  sheet.addEventListener('click', onSheetClick);
  menuSheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  const onKey = e => { if (e.key === 'Escape' && anySheetOpen()) closeSheet(); };
  // Lewat S.onGlobal: dilepas saat modul diparkir (bar + sheet-nya sendiri ikut terparkir bersama container).
  const offKey = S.onGlobal ? S.onGlobal(document, 'keydown', onKey) : (document.addEventListener('keydown', onKey), () => document.removeEventListener('keydown', onKey));

  // Sinkron status aktif + badge dari elemen asli (sumber kebenaran tetap index.js/clipboard.js).
  function activeSub() {
    return Object.keys({ cari: 1, sesi: 1, riwayat: 1, project: 1, converter: 1, setcari: 1, dictionary: 1 })
      .find(s => q('subtab-' + s)?.classList.contains('active')) || 'cari';
  }
  function sync() {
    setCrumb();
    if (!isPhone()) return;
    const onClip = q('panel-clip')?.classList.contains('active');
    const sub = activeSub();
    const inMore = MORE.some(m => m.sub === sub);
    let idx = 0;
    bar.querySelectorAll('.kb-dest').forEach((b, i) => {
      const d = DEST.find(x => x.id === b.dataset.dest);
      const on = onClip ? d.clip : d.more ? inMore : (!d.clip && d.sub === sub);
      b.classList.toggle('is-active', !!on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
      if (on) idx = i;
    });
    bar.style.setProperty('--kb-i', String(idx)); // lens meluncur lewat transform (mobile.css)
    root.querySelectorAll('[data-badge]').forEach(el => {
      const src = el.dataset.badge && q(el.dataset.badge);
      const n = src ? (src.textContent || '').trim() : '';
      const show = src && src.style.display !== 'none' && !src.hidden && n && n !== '0';
      el.hidden = !show;
      if (show && el.classList.contains('konv-sheet-count')) el.textContent = n;
    });
  }

  const mo = new MutationObserver(sync);
  ['subtab-cari', 'subtab-sesi', 'subtab-riwayat', 'subtab-project', 'subtab-converter', 'subtab-setcari',
   'subtab-dictionary', 'panel-clip', 'sesi-badge', 'tab-badge', 'setcari-badge']
    .forEach(id => { const el = q(id); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class', 'style'], childList: true, characterData: true, subtree: id.endsWith('badge') }); });
  if (crumbEl) mo.observe(crumbEl, { childList: true, characterData: true, subtree: true });
  const onViewport = () => { setPhoneClass(); place(); placeSesiButtons(); if (!isPhone()) closeSheet(); sync(); };
  const offResize = S.onGlobal ? S.onGlobal(window, 'resize', onViewport) : (window.addEventListener('resize', onViewport), () => window.removeEventListener('resize', onViewport));
  onViewport();

  return function cleanup() {
    mo.disconnect();
    offResize();
    offKey();
    // Kembalikan elemen asli ke toolbar sebelum bar/sheet dibuang, dan lepas kelas global.
    document.documentElement.classList.remove('konv-phone');
    if (actions && toolbar) {
      if (pill && pill.parentNode !== toolbar) toolbar.insertBefore(pill, toolbar.firstChild);
      if (live && live.parentNode !== toolbar) toolbar.insertBefore(live, pill ? pill.nextSibling : toolbar.firstChild);
      if (btnReq && headerRight && btnReq.parentNode !== headerRight) headerRight.appendChild(btnReq);
    }
    if (crumbEl && crumbEl.textContent === 'Clipboard') crumbEl.textContent = crumbAsli;
    if (moreMenu && exitGroup) [btnLeave, btnEnd].forEach(b => { if (b && b.parentNode === moreMenu) { b.classList.remove('clip-more-item'); b.removeAttribute('role'); exitGroup.appendChild(b); } });
    topbar?.classList.remove('glass');
    menuBtn.remove();
    bar.remove();
    sheet.remove();
    menuSheet.remove();
  };
}
