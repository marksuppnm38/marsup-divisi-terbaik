// salin.js — logika murni tombol salin di halaman detail Produk (tanpa DOM global / jaringan).
// Dites di salin.test.mjs. Dipakai index.js: klik tombol [data-salin] (nilai tetap) atau [data-salin-from=<id>]
// (nilai dibaca langsung dari elemen sumber saat diklik, jadi selalu yang tampil sekarang, termasuk yang baru diketik).
// 2026-12-10: dibuat — salin satu per satu untuk isian upload eKat (deskripsi, AKD, masa berlaku, harga).

export const TEKS_KOSONG = new Set(['', '\u2014', '-']); // "—" dan "-" = placeholder kosong, bukan isi yang layak disalin

// Teks yang akan disalin dari elemen sumber. <select> disalin sebagai teks pilihan (mis. "ROBUST"), bukan value-nya;
// pilihan kosong ("Tanpa brand") = kosong. <input>/<textarea>/<output> memakai .value.
export function teksSumber(el) {
  if (!el) return '';
  if (el.tagName === 'SELECT') {
    const opt = el.selectedOptions && el.selectedOptions[0];
    return el.value && opt ? String(opt.textContent || '').trim() : '';
  }
  return String(el.value != null ? el.value : (el.textContent || '')).trim();
}

export const bisaDisalin = (teks) => !TEKS_KOSONG.has(String(teks == null ? '' : teks).trim());

// Angka polos tanpa titik/koma ribuan (sama dengan tombol Salin di kalkulator harga): siap ditempel ke form eKat / Excel.
export function angkaPolos(n) {
  const x = Number(n);
  return Number.isFinite(x) ? String(x) : '';
}

// Isi toast sesudah menyalin. Tanpa label (tombol kode di header) pesannya tetap "Kode X disalin" seperti sebelumnya.
export function pesanTersalin(label, teks, maks = 60) {
  const t = String(teks);
  if (!label) return { judul: 'Kode ' + t + ' disalin', detail: '' };
  return { judul: label + ' disalin', detail: t.length > maks ? t.slice(0, maks - 1) + '\u2026' : t };
}
