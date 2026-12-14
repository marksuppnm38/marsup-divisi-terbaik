// Lapisan HP modul stok (<=640px). Memasang cangkang bersama (header solid + [≡] + dock kaca) dari app/mobile-shell.js.
//
// Halaman stok satu kolom panjang berisi 4 kartu (Upload, Kelengkapan, Siap tayang, Riwayat). Di HP dock berfungsi
// sebagai pintasan lompat antar kartu + penanda posisi (scrollspy): lens meluncur mengikuti kartu yang sedang dibaca.
// Tidak ada logika upload/precheck yang disentuh; file ini hanya membaca posisi kartu dan memanggil scrollIntoView.
//
// COORD LOG
//   2026-11-29: file baru (DESIGN.md diterapkan ke stok). Visual saja. — Claude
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
  let active = secs[0].id;

  const shell = installMobileShell({
    root,
    label: 'Bagian halaman stok',
    dests: secs.map(({ id, label, icon }) => ({ id, label, icon })),
    getActive: () => active,
    onSelect(id) {
      const s = secs.find((x) => x.id === id);
      if (!s || s.el.hidden) return;
      active = id;
      s.el.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
    },
  });

  // Scrollspy: bagian aktif = kartu terakhir yang bagian atasnya sudah melewati garis ±30% tinggi layar;
  // di dasar halaman selalu kartu terakhir (kartu pendek tidak akan pernah mencapai garis itu).
  let raf = 0;
  function spy() {
    raf = 0;
    const line = window.innerHeight * 0.3;
    let cur = secs[0];
    for (const s of secs) {
      if (s.el.hidden || s.el.offsetParent === null) continue;
      if (s.el.getBoundingClientRect().top <= line) cur = s;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      for (let i = secs.length - 1; i >= 0; i--) if (!secs[i].el.hidden && secs[i].el.offsetParent !== null) { cur = secs[i]; break; }
    }
    if (cur.id !== active) { active = cur.id; shell.sync(); }
  }
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(spy); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  spy();

  return function cleanup() {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    if (raf) cancelAnimationFrame(raf);
    shell.cleanup();
  };
}
