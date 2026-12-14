// Pengelompokan daftar modul untuk sheet "Pindah modul" di HP (<=640px). JS murni: tanpa DOM, tanpa efek samping,
// supaya bisa dites langsung dari Node (app/mobile-groups.test.mjs). Dipakai app/mobile-shell.js (stok, crud-produk)
// dan app/pages/konversian/mobile.js lewat fillModuleList() di mobile-shell.js.
//
// Sumber daftar modul TETAP rail asli (#app-nav .pw-nav-item[data-module]): file ini hanya menentukan urutan dan
// kelompoknya. Izin akun (nav/perm-view.js) sudah menyaring rail, jadi grup yang semua modulnya tersembunyi hilang sendiri.
//
// COORD LOG
//   2026-12-14: file baru (patch chrome HP). Satu sumber pengelompokan untuk kedua cangkang HP. — Claude

export const GROUP_LAINNYA = 'Lainnya';

// Grup terakhir (Pengaturan) sengaja tanpa label dan selalu paling bawah.
export const MODULE_GROUPS = [
  { label: 'Kerja harian', ids: ['konversian', 'stok', 'crud-produk'] },
  { label: 'Data', ids: ['dashboard', 'populasi', 'analytics'] },
  { label: 'Alat', ids: ['kompres-pdf', 'export-gambar', 'uploader-wiki', 'spek-maker', 'rekon-meeting'] },
  { label: '', ids: ['pengaturan'] },
];

/**
 * @param {{id:string, active?:boolean}[]} items  satu elemen per modul (properti lain dibawa apa adanya)
 * @returns {{label:string, items:object[]}[]}     grup berurutan; grup kosong dibuang
 */
export function groupModules(items) {
  const list = Array.isArray(items) ? items.filter((x) => x && typeof x.id === 'string') : [];
  const home = new Map(); // id -> { gi, pos }
  MODULE_GROUPS.forEach((g, gi) => g.ids.forEach((id, pos) => { if (!home.has(id)) home.set(id, { gi, pos }); }));

  const buckets = MODULE_GROUPS.map((g) => ({ label: g.label, items: [] }));
  const extra = []; // id yang belum dikenal: tidak boleh hilang
  const seen = new Set();
  list.forEach((it) => {
    if (seen.has(it.id)) return; // id kembar (mis. rail dirender dua kali): ambil yang pertama
    seen.add(it.id);
    const h = home.get(it.id);
    if (h) buckets[h.gi].items.push({ it, pos: h.pos }); else extra.push(it);
  });

  const ordered = buckets.map((b) => ({
    label: b.label,
    items: b.items.sort((a, c) => a.pos - c.pos).map((x) => x.it),
  }));

  const tail = ordered[ordered.length - 1]; // grup Pengaturan
  const out = ordered.slice(0, -1).filter((g) => g.items.length);
  if (extra.length) out.push({ label: GROUP_LAINNYA, items: extra });
  if (tail.items.length) out.push(tail);
  return out;
}
