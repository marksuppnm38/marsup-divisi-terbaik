// Lapisan HP modul crud-produk / Product Manager (<=640px). Memasang cangkang bersama (header kaca + [≡] + dock kaca)
// dari app/mobile-shell.js.
//
// Dock = 4 sub-view pertama yang boleh dilihat akun ini (Products, Sets, AKD, KFA); sisanya (Bulk Edit, Sheet Sync,
// Drift Check) + Log Aktivitas ada di sheet "Lainnya". Daftar sub-view dibaca dari subnav.js + perm-view.js (satu
// sumber dengan accordion rail), jadi izin akun otomatis berlaku. Pindah view = event `pnm:navigate` yang sama dengan
// klik accordion rail, bukan memanggil switchView() langsung -- URL, back-button, dan guard draft tetap lewat router.
//
// COORD LOG
//   2026-11-29: file baru (DESIGN.md diterapkan ke crud-produk). Visual saja; switchView() / state view tidak disentuh. — Claude

import { installMobileShell } from '../../mobile-shell.js';
import { CRUD_PRODUK_SUBNAV } from './subnav.js';
import { visibleSubs } from '../nav/perm-view.js';

export function installCrudMobile(root) {
  const wrap = root.querySelector('#appWrap');
  if (!wrap) return () => {};

  const subs = (visibleSubs('crud-produk') || CRUD_PRODUK_SUBNAV).map((s) => ({ id: s.id, label: s.title, icon: s.icon }));
  if (!subs.length) return () => {};

  const shell = installMobileShell({
    root,
    label: 'Tampilan Product Manager',
    dests: subs.slice(0, 4),
    more: subs.slice(4),
    actions: [{ label: 'Log Aktivitas', icon: 'ti-history', run: () => { const b = root.querySelector('#logToggle'); if (b) b.click(); } }],
    getActive: () => wrap.dataset.view || 'produk',
    onSelect(id) {
      if ((wrap.dataset.view || 'produk') === id) return;
      window.dispatchEvent(new CustomEvent('pnm:navigate', { detail: { path: '/crud-produk/' + id } }));
    },
    watch: [wrap], // switchView() menulis #appWrap[data-view]
  });
  return shell.cleanup;
}
