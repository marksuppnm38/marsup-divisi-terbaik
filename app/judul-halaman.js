// Judul tab per modul (document.title), supaya beberapa tab Pionir Workspaces bisa dibedakan.
// Murni (tanpa DOM) supaya bisa dites node --test. Router yang menulis document.title; lihat render() di router.js.
//
// Format: "<Judul modul> — Pionir Workspaces". Modul yang tidak ada di daftar (mis. /pengaturan, yang sengaja tidak
// ada di MODULES) memakai EXTRA; sisanya jatuh ke nama aplikasi saja.

export const MEREK = 'Pionir Workspaces';
const EXTRA = { pengaturan: 'Pengaturan' };

/**
 * @param {string|null|undefined} module  id modul dari route
 * @param {Array<{id: string, title?: string}>} [modules]  daftar modul (MODULES dari home/markup.js)
 */
export function judulHalaman(module, modules = []) {
  const m = Array.isArray(modules) ? modules.find((x) => x && x.id === module) : null;
  const nama = (m && typeof m.title === 'string' && m.title.trim()) || (typeof module === 'string' && Object.hasOwn(EXTRA, module) ? EXTRA[module] : '');
  return nama ? `${nama} — ${MEREK}` : MEREK;
}
