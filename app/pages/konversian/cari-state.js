// ═══════════════════════════════════════════════════════════════════════════
// CARI STATE — "pencarian terakhir di TAB ini", supaya F5 gak mengosongkan Cari Produk.
//
// Yang disimpan cuma INPUT-nya (ketikan + filter + urutan + halaman), bukan hasilnya: hasil di-fetch ulang
// lewat runSearch() biasa, jadi stok/harga selalu segar dan RLS tetap penjaga akses.
//
// Sengaja BUKAN query di URL (?q=...): address bar tetap bersih, dan tidak ada link yang membawa isi
// pencarian ke orang lain. Pola sama dengan sesi-pointer.js: sessionStorage (cuma tab yang sama; tab baru
// mulai kosong), uid akun ikut disimpan (akun lain di tab yang sama tidak mewarisi), kecil, tanpa DOM
// dan tanpa global, storage dioper dari luar, jadi bisa dites node --test.
//
// Isi storage diperlakukan sebagai INPUT TAK DIPERCAYA (bisa diedit lewat DevTools / rusak / versi lama):
// cleanState() mem-whitelist tiap field. `q` hanya pernah dipakai sebagai string biasa (tidak pernah
// di-JSON.parse sebagai perintah, tidak pernah ke innerHTML); selebihnya hanya boolean, angka ber-batas,
// atau salah satu nilai dari daftar tetap.
// ═══════════════════════════════════════════════════════════════════════════

export const KEY = 'pnm.konversian.cari';
const VERSION = 1;
export const MAX_Q = 200;
export const MAX_BRAND = 80;
export const MAX_PAGE = 9999;
export const MAX_PAGU = 1e13;                 // input pagu di UI dibatasi 13 digit
export const TTL_MS = 8 * 60 * 60 * 1000;     // lewat 8 jam = dianggap basi, jangan dihidupkan lagi
export const SORT_MODES = ['relevance', 'harga_desc', 'harga_asc', 'stok_ready_dulu', 'stok_indent_dulu'];
export const TIPE = ['INSTRUMENT', 'SET', 'UNIT'];

const KONTROL = /[\u0000-\u001f\u007f]/g;

/** String bersih (kontrol dibuang, dipangkas, dibatasi panjang) atau null kalau kosong / bukan string. */
function cleanStr(v, max) {
  if (typeof v !== 'string') return null;
  const t = v.replace(KONTROL, ' ').trim().slice(0, max).trim();
  return t || null;
}

export const cleanQ = (v) => cleanStr(v, MAX_Q);

/**
 * Objek apa pun -> state sah, atau null kalau tidak ada ketikan yang layak (tanpa q, state tidak ada artinya).
 * Field lain yang tidak dikenal / salah tipe jatuh ke default, bukan membatalkan semuanya.
 */
export function cleanState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const q = cleanQ(raw.q);
  if (!q) return null;
  // Angka hanya diterima bertipe number (bukan string/boolean/array yang kebetulan bisa di-Number()).
  const pagu = typeof raw.pagu === 'number' ? raw.pagu : NaN;
  const hal = typeof raw.hal === 'number' ? raw.hal : NaN;
  return {
    q,
    tipe: TIPE.includes(raw.tipe) ? raw.tipe : null,
    akd: raw.akd === true,
    verif: raw.verif === true,
    link: raw.link === true,
    ready: raw.ready === true,
    swasta: raw.swasta === true,
    brand: cleanStr(raw.brand, MAX_BRAND),
    urut: SORT_MODES.includes(raw.urut) ? raw.urut : 'relevance',
    pagu: Number.isFinite(pagu) && pagu > 0 && pagu <= MAX_PAGU ? Math.round(pagu) : null,
    hal: Number.isInteger(hal) && hal >= 1 && hal <= MAX_PAGE ? hal : 1,
  };
}

/**
 * @param {{ storage?: Storage|null, getUid?: () => string|null|undefined, now?: () => number }} deps
 *   storage: sessionStorage, atau null kalau gak tersedia (akses saja bisa melempar di mode privat).
 */
export function createCariState({ storage, getUid, now = Date.now } = {}) {
  const uidNow = () => {
    try {
      const u = getUid && getUid();
      return typeof u === 'string' && u ? u : null;
    } catch { return null; }
  };
  const buang = () => { try { storage && storage.removeItem(KEY); } catch { /* storage rusak: gak ada yang bisa dibuang */ } };
  let terakhir = null; // string yang terakhir ditulis: tulis ulang yang sama dilewati (write dipanggil tiap render)

  return {
    /** State pencarian tab ini untuk akun yang LAGI login, atau null. Rusak / basi / milik akun lain dibuang. */
    read() {
      if (!storage) return null;
      let raw;
      try { raw = storage.getItem(KEY); } catch { return null; }
      if (raw == null) return null;

      let obj = null;
      try { obj = JSON.parse(raw); } catch { obj = null; }
      const uid = obj && typeof obj.uid === 'string' && obj.uid ? obj.uid : null;
      const ts = obj && Number.isFinite(obj.ts) ? obj.ts : null;
      const st = obj && obj.v === VERSION && uid && ts != null ? cleanState(obj.s) : null;
      if (!st) { buang(); return null; } // rusak / format asing / q kosong

      const me = uidNow();
      if (!me) return null;                        // belum tahu siapa yang login: jangan buang, mungkin cuma belum siap
      if (uid !== me) { buang(); return null; }    // milik akun lain di tab ini
      const umur = now() - ts;
      if (umur > TTL_MS || umur < -60000) { buang(); return null; } // basi (atau jam melompat jauh ke depan)
      return st;
    },

    /** Simpan. State tanpa q sah = pencarian dikosongkan, jadi dibuang. false kalau tidak tersimpan. */
    write(state) {
      const st = cleanState(state);
      if (!st) { terakhir = null; buang(); return false; }
      const me = uidNow();
      if (!storage || !me) return false;
      const isi = JSON.stringify({ v: VERSION, uid: me, s: st });
      if (isi === terakhir) return true;
      try {
        storage.setItem(KEY, JSON.stringify({ v: VERSION, uid: me, ts: now(), s: st }));
        terakhir = isi;
        return true;
      } catch { return false; }
    },

    clear() { terakhir = null; buang(); },
  };
}
