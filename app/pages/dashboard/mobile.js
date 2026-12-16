// Dashboard di HP (<=640px): cangkang bersama (header [≡] + dock, app/mobile-shell.js), sama seperti stok dan
// crud-produk. Tiap tujuan dock = satu layar berisi section yang sudah ada di markup.js; data dan logika tidak disentuh.
// Filter booking dilipat di balik tombol "Filter". Tampilan di mobile.css; desktop/tablet tidak berubah.

import { installMobileShell } from '../../mobile-shell.js';

// sections = indeks section.db-row sesuai urutan di markup.js
const DESTS = [
  { id: 'booking', label: 'Booking', title: 'Booking tracker', icon: 'ti-clipboard-list', sections: [0] },
  { id: 'kerja', label: 'Kerjaan', title: 'Perlu dikerjakan', icon: 'ti-checklist', sections: [1] },
  { id: 'tren', label: 'Tren', title: 'Tren dan sales', icon: 'ti-chart-bar', sections: [2] },
  { id: 'stok', label: 'Stok', title: 'Stok berisiko', icon: 'ti-package', sections: [3] },
];
const MORE = [
  { id: 'populasi', label: 'Populasi', title: 'Populasi', icon: 'ti-building-hospital', sections: [4] },
  { id: 'distributor', label: 'Distributor', title: 'Distributor', icon: 'ti-truck', sections: [5] },
  { id: 'kebutuhan', label: 'Kebutuhan ke SKU', title: 'Kebutuhan ke SKU', icon: 'ti-book-2', sections: [6] },
  { id: 'laporan', label: 'Laporan', title: 'Laporan dan unduhan', icon: 'ti-file-spreadsheet', sections: [7] },
];

export function installDashboardMobile(container) {
  const root = container?.querySelector('#app-root');
  const main = root?.querySelector('main');
  if (!main) return () => {};

  const rows = [...main.querySelectorAll('section.db-row')];
  const all = DESTS.concat(MORE);
  const title = root.querySelector('.pw-topbar-crumb strong');
  const pageTitle = title?.textContent;
  const mq = window.matchMedia('(max-width:640px)');
  let active = all[0];

  function show(id) {
    active = all.find(d => d.id === id) || active;
    rows.forEach((row, i) => row.classList.toggle('db-off', !active.sections.includes(i)));
    if (title) title.textContent = mq.matches ? active.title : pageTitle;
  }
  const onMq = () => show(active.id);
  mq.addEventListener('change', onMq);
  show(active.id);

  const shell = installMobileShell({
    root,
    label: 'Bagian dashboard',
    dests: DESTS,
    more: MORE,
    getActive: () => active.id,
    onSelect(id) {
      show(id);
      root.querySelector('.pw-topbar')?.scrollIntoView({ block: 'start' });
    },
  });

  // Kontrol booking dirender index.js setelah data datang, jadi tombol Filter dipasang saat muncul.
  const booking = main.querySelector('#db-booking');
  const addFilterButton = () => {
    const box = booking?.querySelector('.bk-controls');
    if (!box || box.querySelector('.bk-fbtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bk-fbtn';
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<i class="ti ti-adjustments-horizontal" aria-hidden="true"></i> Filter';
    btn.addEventListener('click', () => btn.setAttribute('aria-expanded', String(box.classList.toggle('is-open'))));
    box.querySelector('.bk-search').after(btn);
  };
  const bkObserver = booking ? new MutationObserver(addFilterButton) : null;
  bkObserver?.observe(booking, { childList: true });
  addFilterButton();

  // Grafik 7 hari: bila label nilai panjang (mis. "Rp 14.093.792.600"), kolom 1/7 lebar layar tak muat.
  // Tandai supaya CSS memutar labelnya. Dirender ulang tiap data/metrik berubah, jadi diamati.
  const trend = main.querySelector('#db-trend');
  const markLong = () => {
    const cols = trend?.querySelector('.tr-cols');
    if (cols) cols.classList.toggle('is-long', [...cols.querySelectorAll('.tr-val')].some(v => v.textContent.trim().length > 6));
  };
  const mo = trend ? new MutationObserver(markLong) : null;
  mo?.observe(trend, { childList: true, subtree: true, characterData: true });
  markLong();

  return () => {
    mo?.disconnect();
    bkObserver?.disconnect();
    mq.removeEventListener('change', onMq);
    shell.cleanup();
  };
}
