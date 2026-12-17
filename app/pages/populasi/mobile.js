// UI HP Populasi (<=640px), standar konversian/mobile.js: header satu baris [≡] judul [⋯], satu panel kaca
// (bar cari + nav 4 tujuan) + tombol bulat Excel, sheet, tombol Back menutup sheet dulu.
// TIDAK menduplikasi logika: elemen asli DIPINDAH (adopt/release) atau tombol aslinya diklik.
import { loadMobileShellCss, fillModuleList } from '../../mobile-shell.js';

const DEST = [['populasi', 'Populasi', 'ti-building-hospital'], ['progress', 'Progress', 'ti-progress'],
  ['filter', 'Filter', 'ti-adjustments-horizontal'], ['more', 'Lainnya', 'ti-dots']];

export function installPopulasiMobile(container) {
  const root = container.querySelector('#app-root');
  const topbar = root?.querySelector('.pw-topbar');
  if (!topbar) return () => {};
  const q = (s) => root.querySelector(s);
  const mq = window.matchMedia('(max-width:640px)');
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
  const prog = () => !q('#pg-root').hidden;

  const menuBtn = make('<button type="button" class="psm psm-icon" aria-label="Pindah modul"><i class="ti ti-menu-2"></i></button>');
  const title = make('<div class="psm psm-title"><b></b><span></span></div>');
  const dock = make(`<div class="psm psm-dock"><div class="psm-panel"><div data-bar="ps"></div><div data-bar="pg" hidden></div>
    <nav class="psm-nav" aria-label="Navigasi Populasi">${DEST.map(([id, label, ic]) =>
    `<button type="button" data-dest="${id}"><i class="ti ${ic}"></i><span>${label}</span><em hidden></em></button>`).join('')}</nav></div>
    <button type="button" class="psm-fab" aria-label="Unduh Excel"><i class="ti ti-file-spreadsheet"></i></button></div>`);
  const sheet = (name, body) => make(`<div class="psm psm-sheet" data-sheet="${name}" hidden><div class="psm-scrim" data-close></div>
    <div class="psm-box" role="dialog" aria-modal="true" aria-label="${name}"><div class="psm-head"><b>${name}</b>
    <button type="button" class="psm-icon" data-close aria-label="Tutup"><i class="ti ti-x"></i></button></div>
    <div class="psm-body">${body}</div></div></div>`);
  const item = (act, ic, label) => `<button type="button" class="psm-item" data-act="${act}"><i class="ti ${ic}"></i>${label}</button>`;
  const sheets = {
    filter: sheet('Filter', '<div data-slot="ps"></div><div data-slot="pg"></div><button type="button" class="psm-done" data-close></button>'),
    more: sheet('Lainnya', `<div data-slot="urut-ps"></div><div data-slot="urut-pg"></div>${item('copy', 'ti-copy', 'Salin teks')}${item('xlsx', 'ti-file-spreadsheet', 'Unduh Excel')}${item('kel', 'ti-package', 'Kelola produk')}${item('theme', 'ti-sun-moon', 'Tema terang / gelap')}${item('logout', 'ti-logout', 'Keluar')}`),
    modul: sheet('Pindah modul', '<div data-slot="modul"></div>'),
  };
  const real = (act) => ({
    copy: () => q(`[data-action="${prog() ? 'pg' : 'ps'}-copy"]`),
    xlsx: () => q(`[data-action="${prog() ? 'pg' : 'ps'}-xlsx"]`),
    kel: () => q('[data-action="ps-kel-open"]'),
    theme: () => document.getElementById('pwNavThemeToggle'),
    logout: () => document.getElementById('pwNavLogoutBtn'),
  }[act]());

  // ── adopt / release (penanda tempat = komentar) ──
  const homes = new Map();
  const adopt = (el, host) => {
    if (!el || homes.has(el)) return;
    const ph = document.createComment('psm'); el.before(ph); homes.set(el, ph); host.appendChild(el);
  };
  const releaseAll = () => { homes.forEach((ph, el) => ph.replaceWith(el)); homes.clear(); };

  // ── satu sheet pada satu waktu + satu entri history, supaya Back menutup sheet dulu ──
  let open = null; let swallow = 0; let after = null;
  const hide = () => { if (open) sheets[open].hidden = true; open = null; };
  function close() {
    if (!open) return Promise.resolve();
    hide();
    return new Promise((res) => { swallow++; after = res; window.history.back(); });
  }
  function show(name) {
    if (open) sheets[open].hidden = true;
    else window.history.pushState({ ...(window.history.state || {}), psm: 1 }, '', window.location.href);
    open = name; sheets[name].hidden = false; sync();
  }
  const onPop = (e) => {
    if (swallow) { swallow--; e.stopImmediatePropagation(); after?.(); after = null; }
    else if (open) { e.stopImmediatePropagation(); hide(); }
  };

  // Tabel jadi kartu: tiap sel diberi label dari header tabelnya sendiri.
  function labelTables() {
    root.querySelectorAll('main table:not(.ps-isi-t):not(.ps-unm-table)').forEach((t) => {
      const heads = [...t.querySelectorAll(':scope > thead th')].map((th) => th.textContent.trim());
      t.classList.add('psm-cards');
      t.querySelectorAll(':scope > tbody > tr:not(.ps-detail-row):not(.ps-skel-row) > td:not([colspan])')
        .forEach((td) => { td.dataset.label = heads[td.cellIndex] || ''; });
    });
  }

  function sync() {
    if (!mq.matches) return;
    const p = prog();
    title.firstChild.textContent = p ? 'Progress order' : 'Populasi';
    title.lastChild.textContent = q('#ps-data-per').textContent;
    ['ps', 'pg'].forEach((k) => {
      const off = (k === 'pg') !== p;
      [`[data-bar="${k}"]`].forEach((s) => { dock.querySelector(s).hidden = off; });
      sheets.filter.querySelector(`[data-slot="${k}"]`).hidden = off;
      sheets.more.querySelector(`[data-slot="urut-${k}"]`).hidden = off;
    });
    const nFilter = p ? (q('#pg-reset').hidden ? 0 : 1)
      : [...root.querySelectorAll('#ps-active [data-k]')].filter((b) => !['produk', 'isi', 'rs', 'rmp', 'semua'].includes(b.dataset.k)).length;
    dock.querySelectorAll('[data-dest]').forEach((b) => {
      const id = b.dataset.dest;
      const on = open === id || (!open && id === (p ? 'progress' : 'populasi'));
      b.classList.toggle('is-active', on);
      if (id === 'filter') { const n = b.querySelector('em'); n.hidden = !nFilter; n.textContent = p ? '•' : nFilter; }
    });
    const busy = q(p ? '#pg-table' : '#ps-table').classList.contains('ps-busy');
    sheets.filter.querySelector('.psm-done').textContent = busy ? 'Memuat…' : `Lihat ${q(p ? '#pg-tbl-title' : '#ps-tbl-title').textContent.toLowerCase()}`;
    sheets.more.querySelectorAll('[data-act]').forEach((b) => {
      const r = real(b.dataset.act);
      b.disabled = !r || r.disabled;
      if (b.dataset.act === 'kel') b.hidden = p;
    });
    dock.querySelector('.psm-fab').disabled = !!real('xlsx')?.disabled;
    labelTables();
    const bar = q('#ps-pasar .ps-pasar-bar');
    if (bar) { bar.tabIndex = 0; bar.setAttribute('role', 'button'); bar.setAttribute('aria-expanded', String(q('#ps-pasar').classList.contains('psm-open'))); }
  }

  // Panel Pemerintah vs Swasta: terlipat, ketuk judulnya untuk membuka. Kelas ada di wadah, jadi bertahan saat render ulang.
  const pasar = q('#ps-pasar');
  const onPasar = (e) => {
    if (!mq.matches || !e.target.closest('.ps-pasar-bar') || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); pasar.classList.toggle('psm-open'); sync();
  };
  pasar.addEventListener('click', onPasar);
  pasar.addEventListener('keydown', onPasar);

  dock.addEventListener('click', (e) => {
    if (e.target.closest('.psm-fab')) { real('xlsx')?.click(); return; }
    const id = e.target.closest('[data-dest]')?.dataset.dest;
    if (!id) return;
    if (id === 'filter' || id === 'more') show(id);
    else { q(`[data-action="ps-mode"][data-v="${id}"]`).click(); window.scrollTo(0, 0); sync(); }
  });
  Object.values(sheets).forEach((s) => s.addEventListener('click', async (e) => {
    if (e.target.closest('[data-close]')) { close(); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const r = real(act);
    await close();
    r?.click();
  }));
  menuBtn.addEventListener('click', () => { fillModuleList(sheets.modul.querySelector('[data-slot="modul"]'), close); show('modul'); });
  const moreBtn = make('<button type="button" class="psm psm-icon" aria-label="Menu"><i class="ti ti-dots"></i></button>');
  moreBtn.addEventListener('click', () => show('more'));
  // Enter di kolom cari: handler asli jalan dulu, lalu keyboard ditutup.
  dock.addEventListener('keydown', (e) => { if (e.key === 'Enter') setTimeout(() => e.target.blur(), 0); });

  // Keyboard layar: dock naik mengikuti visualViewport.
  const vv = window.visualViewport;
  const onVv = () => {
    const inset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    root.classList.toggle('psm-kb', inset > 120);
    root.style.setProperty('--psm-kb', `${inset > 120 ? Math.round(inset) : 0}px`);
  };

  let raf = 0;
  const mo = new MutationObserver(() => { raf = raf || requestAnimationFrame(() => { raf = 0; sync(); mo.takeRecords(); }); }); // buang mutasi buatan sync(), kalau tidak berputar terus

  topbar.prepend(menuBtn, title);
  topbar.append(moreBtn);
  root.append(dock, ...Object.values(sheets));

  function onMq() {
    if (mq.matches) {
      adopt(q('#ps-cari')?.closest('.ps-searchfield'), dock.querySelector('[data-bar="ps"]'));
      adopt(q('#pg-cari')?.closest('.ps-searchfield'), dock.querySelector('[data-bar="pg"]'));
      adopt(q('.ps-panel'), sheets.filter.querySelector('[data-slot="ps"]'));
      adopt(q('.pg-filters'), sheets.filter.querySelector('[data-slot="pg"]'));
      adopt(q('#ps-urut')?.closest('label'), sheets.more.querySelector('[data-slot="urut-ps"]'));
      adopt(q('#pg-urut')?.closest('label'), sheets.more.querySelector('[data-slot="urut-pg"]'));
      sync();
    } else { close(); releaseAll(); }
  }
  mo.observe(q('main'), { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'disabled'] });
  mo.observe(q('#ps-data-per'), { childList: true, characterData: true, subtree: true });
  window.addEventListener('popstate', onPop, true);
  mq.addEventListener('change', onMq);
  vv?.addEventListener('resize', onVv);
  vv?.addEventListener('scroll', onVv);
  loadMobileShellCss();
  onMq();

  return () => {
    mo.disconnect(); cancelAnimationFrame(raf);
    window.removeEventListener('popstate', onPop, true);
    mq.removeEventListener('change', onMq);
    vv?.removeEventListener('resize', onVv);
    vv?.removeEventListener('scroll', onVv);
    releaseAll();
    pasar.removeEventListener('click', onPasar);
    pasar.removeEventListener('keydown', onPasar);
    [menuBtn, title, moreBtn, dock, ...Object.values(sheets)].forEach((el) => el.remove());
  };
}
