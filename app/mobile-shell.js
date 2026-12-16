// Cangkang HP bersama (<=640px) untuk modul selain konversian: header solid + tombol [≡] (pindah modul),
// dock kaca mengambang dengan lens yang meluncur, dan sheet "Lainnya". Versi umum dari yang dipakai
// konversian (DESIGN.md fase B+C) supaya stok / crud-produk tidak menyalin ~250 baris.
//
// Prinsip yang sama dengan konversian/mobile.js:
//   - TIDAK menduplikasi logika. Pindah modul = klik item rail asli (#app-nav), Tema / Keluar = klik
//     tombol aslinya (#pwNavThemeToggle / #pwNavLogoutBtn). Pindah tab = callback onSelect() milik modul.
//   - Seluruh tampilan ada di mobile-shell.css dan hanya aktif di <=640px. Di layar lebar semua elemen
//     yang dibuat di sini display:none, jadi desktop/tablet tidak tersentuh.
//   - Rail .pw-nav disembunyikan murni lewat CSS (:has(.msh-dock)), BUKAN kelas global di <html>. Kalau modul
//     diparkir keep-alive (DOM-nya terlepas), :has() otomatis tidak cocok lagi dan rail kembali -- tidak ada
//     state yang bisa tertinggal dan mengunci navigasi di modul lain.
//   - Awalan kelas `msh-` (bukan `konv-`) supaya tidak bentrok dengan konversian/mobile.css yang bisa terparkir
//     di memori bersamaan.
//
// COORD LOG
//   2026-11-29: file baru. Dipakai stok/mobile.js (dock = lompat antar kartu) dan crud-produk/mobile.js
//   (dock = sub-view Products/Sets/AKD/KFA). Konversian belum dipindah ke sini (sengaja, supaya patch ini
//   tidak menyentuh modul yang sudah diuji di HP). — Claude
//   2026-12-14: header + kepala sheet jadi solid (kaca hanya di dock); dock memakai token --dock-bg/--dock-blur, bukan kelas
//   .glass; sheet "Pindah modul" berkelompok lewat mobile-groups.js dan fillModuleList() (dipakai juga oleh konversian). — Claude

import { groupModules } from './mobile-groups.js';

const CSS_ID = 'shared-mobile-shell-css';

// Dipanggil dari ensureStyle() tiap modul (di-await sebelum markup dipasang, supaya dock tidak sempat tampil
// tanpa gaya). `new URL('./x.css', import.meta.url)` dipertahankan persis begini karena scripts/build.mjs
// menulis ulang pola ini menjadi path CSS ber-hash.
export function loadMobileShellCss() {
  if (document.getElementById(CSS_ID)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = CSS_ID;
    link.rel = 'stylesheet';
    link.href = new URL('./mobile-shell.css', import.meta.url).href;
    link.onload = () => resolve();
    link.onerror = () => resolve(); // jangan menahan mount() kalau gagal muat
    document.head.appendChild(link);
  });
}

// Aksi baku yang dulu ada di rail (rail disembunyikan di HP). Klik tombol aslinya.
const STD_ACTIONS = [
  { label: 'Tema terang / gelap', icon: 'ti-sun-moon', target: 'pwNavThemeToggle' },
  { label: 'Keluar', icon: 'ti-logout', target: 'pwNavLogoutBtn' },
];

function h(tag, cls, attrs) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (attrs) for (const k of Object.keys(attrs)) el.setAttribute(k, attrs[k]);
  return el;
}
function icon(name) { const i = document.createElement('i'); i.className = 'ti ' + name; return i; }

// Alat kerja laptop: tidak ditawarkan di menu HP (rail desktop tetap lengkap). Yang sedang dibuka tetap tampil.
const DESKTOP_ONLY = new Set(['kompres-pdf', 'export-gambar', 'uploader-wiki', 'spek-maker', 'rekon-meeting']);

/**
 * Isi daftar "Pindah modul" (berkelompok) ke `host`. Dipakai cangkang msh- DAN konversian supaya hanya ada satu
 * implementasi. Sumber daftar = rail asli (#app-nav), dibaca saat sheet dibuka: tidak ada daftar modul kedua.
 * Klik: tutup sheet (`close`, boleh async), lalu klik item rail asli kecuali modul itu sudah aktif.
 * @param {HTMLElement} host
 * @param {() => (void|Promise<void>)} close
 */
export function fillModuleList(host, close) {
  host.textContent = '';
  const items = [...document.querySelectorAll('#app-nav .pw-nav-item[data-module]')].map((a) => {
    const ic = a.querySelector('i.ti');
    const lbEl = a.querySelector('span');
    return {
      id: a.dataset.module,
      active: a.classList.contains('active'),
      a,
      iconClass: ic ? ic.className : 'ti ti-square',
      label: (lbEl && lbEl.textContent) || a.getAttribute('title') || '',
    };
  });
  groupModules(items.filter((it) => it.active || !DESKTOP_ONLY.has(it.id))).forEach((g) => {
    const wrap = h('div', 'msh-group', g.label ? { role: 'group', 'aria-label': g.label } : null);
    if (g.label) {
      const lb = h('div', 'msh-group-label', { 'aria-hidden': 'true' });
      lb.textContent = g.label;
      wrap.appendChild(lb);
    }
    const list = h('div', 'msh-list');
    g.items.forEach((it) => {
      const b = h('button', 'msh-row' + (it.active ? ' is-current' : ''), { type: 'button' });
      const i = document.createElement('i');
      i.className = it.iconClass;
      const sp = document.createElement('span');
      sp.className = 'msh-row-t';
      sp.textContent = it.label;
      b.append(i, sp);
      if (it.active) {
        b.setAttribute('aria-current', 'page');
        b.appendChild(icon('ti-check msh-check'));
      }
      b.addEventListener('click', async () => {
        const r = close();
        if (r && typeof r.then === 'function') await r;
        if (!it.a.classList.contains('active')) it.a.click(); // modul aktif: cukup tutup sheet
      });
      list.appendChild(b);
    });
    wrap.appendChild(list);
    host.appendChild(wrap);
  });
}

/**
 * @param {object} o
 * @param {HTMLElement} o.root          container modul (tempat dock + sheet ditempel; harus memuat .pw-topbar)
 * @param {string}      [o.label]       aria-label dock
 * @param {{id:string,label:string,icon:string}[]} o.dests   tujuan dock (maks 4; "Lainnya" ditambah otomatis)
 * @param {{id:string,label:string,icon:string}[]} [o.more]  tujuan tambahan, tampil di sheet Lainnya
 * @param {{label:string,icon:string,run:()=>void}[]} [o.actions]  aksi tambahan di sheet Lainnya
 * @param {(id:string)=>void} o.onSelect  dipanggil saat tujuan (dock / more) dipilih
 * @param {()=>string|null}   o.getActive id tujuan yang aktif sekarang
 * @param {Element[]} [o.watch]         elemen yang diamati (class/style/data-view) -> sync()
 * @returns {{sync:()=>void, closeSheets:()=>void, cleanup:()=>void}}
 */
export function installMobileShell(o) {
  const { root, label = 'Navigasi', dests, more = [], actions = [], onSelect, getActive, watch = [] } = o;
  const topbar = root && root.querySelector('.pw-topbar');
  const noop = { sync() {}, closeSheets() {}, cleanup() {} };
  if (!topbar || !dests || !dests.length || root.querySelector('.msh-dock')) return noop;

  const n = dests.length + 1; // + "Lainnya"
  let opener = null;

  // ── Dock ──────────────────────────────────────────────────────────────
  const dock = h('nav', 'msh-dock', { 'aria-label': label });
  dock.style.setProperty('--msh-n', String(n));
  dock.style.setProperty('--msh-i', '0');
  dock.appendChild(h('span', 'msh-lens', { 'aria-hidden': 'true' }));
  const allDest = dests.concat([{ id: '__more', label: 'Lainnya', icon: 'ti-dots', isMore: true }]);
  const buttons = allDest.map((d) => {
    const b = h('button', 'msh-dest', { type: 'button', 'data-dest': d.id, 'aria-label': d.label });
    const pill = h('span', 'msh-pill');
    pill.appendChild(icon(d.icon));
    const lb = h('span', 'msh-label');
    lb.textContent = d.label;
    b.append(pill, lb);
    dock.appendChild(b);
    return b;
  });

  // ── Sheet (Lainnya + pindah modul) ────────────────────────────────────
  function makeSheet(id, title) {
    const s = h('div', 'msh-sheet', { id });
    s.hidden = true;
    const scrim = h('div', 'msh-scrim', { 'data-close': '' });
    const box = h('div', 'msh-box', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' });
    const head = h('div', 'msh-head');
    head.appendChild(h('div', 'msh-grab'));
    const t = h('div', 'msh-title');
    t.textContent = title;
    head.appendChild(t);
    const body = h('div', 'msh-body');
    box.append(head, body);
    s.append(scrim, box);
    return { s, body, box };
  }
  const itemBtn = (ic, text) => {
    const b = h('button', 'msh-item', { type: 'button' });
    const sp = document.createElement('span');
    sp.textContent = text;
    b.append(icon(ic), sp);
    return b;
  };

  const moreSheet = makeSheet('msh-more-sheet', 'Lainnya');
  const moreItems = more.map((m) => { const b = itemBtn(m.icon, m.label); b.dataset.go = m.id; moreSheet.body.appendChild(b); return b; });
  if (more.length) moreSheet.body.appendChild(h('div', 'msh-sep'));
  const extra = actions.concat(STD_ACTIONS);
  extra.forEach((a) => { const b = itemBtn(a.icon, a.label); b._run = a; moreSheet.body.appendChild(b); });

  const menuSheet = makeSheet('msh-menu-sheet', 'Pindah modul');

  // Tombol [≡] di header
  const menuBtn = h('button', 'msh-menu-btn', { type: 'button', 'aria-label': 'Pindah modul' });
  menuBtn.appendChild(icon('ti-menu-2'));
  topbar.insertBefore(menuBtn, topbar.firstChild);
  topbar.classList.add('msh-top');

  root.append(dock, moreSheet.s, menuSheet.s);

  const sheets = [moreSheet, menuSheet];
  const anyOpen = () => sheets.some((x) => !x.s.hidden);
  function closeSheets(restore = true) {
    sheets.forEach((x) => { x.s.hidden = true; });
    if (restore && opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  function open(sheet, from) {
    sheets.forEach((x) => { x.s.hidden = true; });
    opener = from || null;
    sheet.s.hidden = false;
    sheet.box.focus({ preventScroll: true });
  }

  // Isi sheet modul DIBACA dari rail asli saat dibuka (fillModuleList): tidak ada daftar modul kedua yang bisa basi.
  function fillModules() { fillModuleList(menuSheet.body, () => closeSheets(false)); }
  menuBtn.addEventListener('click', () => { fillModules(); open(menuSheet, menuBtn); });

  dock.addEventListener('click', (e) => {
    const b = e.target.closest('.msh-dest');
    if (!b) return;
    if (b.dataset.dest === '__more') {
      if (!moreSheet.s.hidden) closeSheets(); else open(moreSheet, b);
      return;
    }
    closeSheets(false);
    onSelect(b.dataset.dest);
    sync();
  });
  moreSheet.s.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return closeSheets();
    const it = e.target.closest('.msh-item');
    if (!it) return;
    closeSheets(false);
    if (it.dataset.go) { onSelect(it.dataset.go); sync(); return; }
    const a = it._run;
    if (!a) return;
    if (a.target) { const t = document.getElementById(a.target); if (t) t.click(); } else if (a.run) a.run();
  });
  menuSheet.s.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheets(); });

  const onKey = (e) => { if (e.key === 'Escape' && anyOpen()) { e.stopPropagation(); closeSheets(); } };
  document.addEventListener('keydown', onKey, true);
  const mq = window.matchMedia('(max-width:640px)');
  const onMq = () => { if (!mq.matches) closeSheets(false); };
  if (mq.addEventListener) mq.addEventListener('change', onMq); else mq.addListener(onMq);

  // ── Sinkron status aktif (sumber kebenaran tetap milik modul lewat getActive) ──
  function sync() {
    const a = getActive ? getActive() : null;
    let i = dests.findIndex((d) => d.id === a);
    if (i < 0) i = more.some((m) => m.id === a) ? dests.length : 0;
    dock.style.setProperty('--msh-i', String(i));
    buttons.forEach((b, k) => {
      const on = k === i;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    moreItems.forEach((b) => b.classList.toggle('is-current', b.dataset.go === a));
  }
  const mo = new MutationObserver(sync);
  watch.forEach((el) => { if (el) mo.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'data-view'] }); });
  sync();

  return {
    sync,
    closeSheets,
    cleanup() {
      mo.disconnect();
      document.removeEventListener('keydown', onKey, true);
      if (mq.removeEventListener) mq.removeEventListener('change', onMq); else mq.removeListener(onMq);
      topbar.classList.remove('msh-top');
      menuBtn.remove();
      dock.remove();
      moreSheet.s.remove();
      menuSheet.s.remove();
    },
  };
}
