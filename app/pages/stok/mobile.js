// Lapisan HP modul stok (<=640px). Memasang cangkang bersama (header solid + [≡] + dock kaca) dari app/mobile-shell.js.
//
// Halaman stok = panel upload + 3 tab data (Siap tayang, Kelengkapan, Riwayat). Di HP dock membuka pemilih file
// atau pindah tab. Tidak ada logika upload/precheck di sini.
//
// COORD LOG
//   2026-11-29: file baru (DESIGN.md diterapkan ke stok). Visual saja. — Claude
//   2026-12-16: scrollspy diganti tab. — Claude
//   2026-12-14: komentar header diperbarui (header sekarang solid); tidak ada perubahan kode. — Claude

import { installMobileShell } from '../../mobile-shell.js';

const SECTIONS = [
  { id: 'upload', label: 'Upload', icon: 'ti-upload', sel: '[aria-labelledby="upload-title"]' },
  { id: 'kelengkapan', label: 'Kelengkapan', icon: 'ti-checklist', sel: '#kelengkapan-card' },
  { id: 'siap', label: 'Siap tayang', icon: 'ti-circle-check', sel: '#siap-card' },
  { id: 'riwayat', label: 'Riwayat', icon: 'ti-history', sel: '[aria-labelledby="riwayat-title"]' },
];

export function installStokMobile(root) {
  const secs = SECTIONS.map((s) => ({ ...s, el: root.querySelector(s.sel) })).filter((s) => s.el);
  if (!secs.length) return () => {};

  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Upload = buka pemilih file; tiga tujuan lain = tab data (tombol .stk-views di halaman).
  const current = () => root.querySelector('[data-go][aria-pressed="true"]')?.dataset.go || 'siap';

  const shell = installMobileShell({
    root,
    label: 'Bagian halaman stok',
    dests: secs.map(({ id, label, icon }) => ({ id, label, icon })),
    getActive: current,
    onSelect(id) {
      if (id === 'upload') { root.querySelector('#stok-file')?.click(); return; }
      const btn = root.querySelector(`[data-go="${id}"]`);
      if (btn?.getAttribute('aria-pressed') !== 'true') btn?.click(); // tombol aktif diklik lagi = kembali
      root.querySelector('.stk-head')?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'nearest' });
    },
  });

  const views = root.querySelector('.stk-head');
  const onView = () => shell.sync();
  // Ditunda satu tick: handler tab di index.js dipasang sesudah lapisan ini.
  const onViewClick = () => setTimeout(onView);
  views?.addEventListener('click', onViewClick);
  onView();

  return function cleanup() {
    views?.removeEventListener('click', onViewClick);
    shell.cleanup();
  };
}
