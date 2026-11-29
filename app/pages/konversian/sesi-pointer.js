// ═══════════════════════════════════════════════════════════════════════════
// SESI POINTER — "sesi mana yang lagi kupegang di TAB ini", biar gak hilang waktu
// Konversian dibongkar lalu dipasang lagi (pindah modul, F5, kena TTL/LRU keep-alive).
//
// Latar: sesi aktif cuma hidup di closure installSesiMachine(S), dan S dibuat ulang
// tiap mount(). Sesinya sendiri aman di Supabase; yang hilang cuma penunjuknya.
// Ini lapis 2 dari rencana keep-alive (plan-konversian-keepalive-sesi.md, Fase 3):
// penunjuk tahan-lama yang dibaca saat mount segar. (Lapis 1 = router.js nyimpan modul
// apa adanya, itu Fase 2.)
//
// Sengaja kecil dan tanpa akses DOM/global: storage dan pembaca uid DIOPER dari luar,
// jadi semua ini bisa dites node --test tanpa browser (pola route-params.js/keepalive.js).
//
// Kenapa sessionStorage (bukan localStorage): cakupannya cuma tab yang sama. Tab baru /
// browser baru gak auto-resume; sesinya tetap ada di "Konversi Berjalan".
//
// Kenapa pointer ikut nyimpen uid akun: listener SIGNED_OUT milik Konversian cuma hidup
// selama modulnya ter-mount. Kalau logout terjadi dari modul lain (tombol Keluar di
// sidebar, atau 401 di Dashboard), listener itu sudah gak ada, dan akun berikutnya di tab
// yang sama bakal mewarisi pointer akun lama (database sesi dipakai bareng satu tim, jadi
// RLS belum tentu menolaknya). Dengan uid ikut disimpan, pointer akun lain diabaikan dan
// dibuang pas dibaca.
// ═══════════════════════════════════════════════════════════════════════════

export const KEY = 'pnm.konversian.sesi';
const VERSION = 1;
const MAX_ID_LEN = 128;

/**
 * Id sesi yang masuk akal (sebagai string), atau null. SENGAJA longgar (cuma tolak kosong, kepanjangan,
 * spasi/karakter kontrol): format id di tabel sesi_konversi gak kelihatan dari repo (uuid atau angka),
 * dan link WhatsApp ?sesi= lama harus tetap kebuka apa adanya.
 * Angka bulat tak-negatif DITERIMA dan diubah jadi string: kalau kolom id ternyata bigint, mesin sesi
 * (S.sesi.id = row.id) memegang angka, dan menolaknya di sini bikin pointer tidak pernah tertulis,
 * alias seluruh fitur diam-diam mati tanpa error apa pun.
 * Pengaman injeksi PostgREST tetap encodeURIComponent di openSesi(), bukan di sini.
 */
export function cleanSesiId(v) {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? String(v) : null;
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t || t.length > MAX_ID_LEN) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(t)) return null;
  return t;
}

/**
 * Pointer di storage yang dioper pemanggil (sessionStorage, atau null kalau gak tersedia:
 * mengaksesnya saja bisa melempar SecurityError di mode privat tertentu). Semua akses
 * storage dibungkus try/catch; kegagalan = pointer dianggap tidak ada, bukan error.
 *
 * @param {{ storage?: Storage|null, getUid?: () => string|null|undefined }} deps
 */
export function createSesiPointer({ storage, getUid } = {}) {
  const uidNow = () => {
    try {
      const u = getUid && getUid();
      return typeof u === 'string' && u ? u : null;
    } catch { return null; }
  };
  const buang = () => { try { storage && storage.removeItem(KEY); } catch { /* storage rusak: gak ada yang bisa dibuang */ } };

  return {
    /** Id sesi yang dipegang tab ini untuk akun yang LAGI login, atau null. Pointer rusak / milik akun lain dibuang. */
    read() {
      if (!storage) return null;
      let raw;
      try { raw = storage.getItem(KEY); } catch { return null; }
      if (raw == null) return null;

      let obj = null;
      try { obj = JSON.parse(raw); } catch { obj = null; }
      const id = obj && obj.v === VERSION ? cleanSesiId(obj.id) : null;
      const uid = obj && typeof obj.uid === 'string' && obj.uid ? obj.uid : null;
      if (!id || !uid) { buang(); return null; } // rusak / format asing

      const me = uidNow();
      if (!me) return null; // belum tahu siapa yang login: jangan buang, mungkin cuma belum siap
      if (uid !== me) { buang(); return null; } // milik akun lain di tab ini
      return id;
    },

    /** Simpan id sesi untuk akun yang lagi login. false kalau id gak valid / uid belum diketahui / storage menolak. */
    write(id) {
      const clean = cleanSesiId(id);
      const me = uidNow();
      if (!storage || !clean || !me) return false;
      try {
        storage.setItem(KEY, JSON.stringify({ v: VERSION, id: clean, uid: me }));
        return true;
      } catch { return false; }
    },

    clear() { buang(); },
  };
}

/**
 * Putuskan sesi mana yang di-attach saat mount segar.
 *   - ?sesi= di URL MENANG atas pointer (link WhatsApp / balik dari crud-produk / URL hasil F5).
 *   - source 'url'     → perilaku lama dipertahankan oleh pemanggil (buka apa pun statusnya, error ditoast).
 *   - source 'pointer' → auto-resume diam-diam: cuma sesi 'berjalan', basi = buang pointer tanpa suara.
 *
 * stayOnSub = true artinya JANGAN memindahkan user ke sub-tab lain; cuma pasang sesi ke panel kanan.
 *   - URL punya sub (/konversian/cari) → tetap di sub itu (dulu dilempar ke 'cari').
 *   - URL polos tanpa sub (/konversian?sesi=...) → perilaku lama (mampir ke tab sesi, ujungnya ke 'cari').
 *   - Pointer selalu stayOnSub: user gak minta pindah ke mana-mana, dan mount() sudah mendaratkannya
 *     di sub yang diminta URL (atau 'cari' kalau URL polos). "Lompat ke Konversi Berjalan" tanpa diminta
 *     justru keluhan awalnya.
 */
export function decideRestore({ urlSesi, storedSesi, initialSub } = {}) {
  const fromUrl = cleanSesiId(urlSesi);
  if (fromUrl) {
    return { id: fromUrl, source: 'url', stayOnSub: typeof initialSub === 'string' && initialSub !== '' };
  }
  const fromStore = cleanSesiId(storedSesi);
  if (fromStore) return { id: fromStore, source: 'pointer', stayOnSub: true };
  return { id: null, source: null, stayOnSub: false };
}

/**
 * Sesi dari server ini layak di-resume diam-diam? Ada, dan masih 'berjalan'.
 * Status kosong dianggap berjalan: sama persis dengan arti sesi-machine.js attach()
 * (`sesi.status && sesi.status !== 'berjalan'` = closed). Yang sudah selesai tetap bisa
 * dibuka manual dari daftar; cuma tidak di-resume lintas mount.
 */
export function bisaDiResume(sesi) {
  return !!sesi && !(sesi.status && sesi.status !== 'berjalan');
}

/**
 * Sambungkan pointer ke mesin sesi (sesi-machine.js, `sesi.on`):
 *   fase active          → simpan id (sesi 'berjalan' yang kepegang)
 *   fase idle atau closed → buang (Sesi Baru / Keluar / Selesaikan / Hapus / Muat Revisi, atau Record /
 *                           ditutup rekan / sweep). closed sengaja masih dipegang layar buat Export -REVx,
 *                           tapi tidak di-resume lintas mount.
 *   fase creating        → diabaikan (belum ada id), dan onChange TIDAK dipanggil
 * onChange dipanggil sesudah pointer berubah (di index.js: sinkron ?sesi= di URL).
 * Pindah modul / unmount TIDAK menyentuh pointer; itu satu-satunya gunanya pointer.
 */
export function bindSesiPointer(sesiMachine, pointer, onChange) {
  sesiMachine.on(({ to, id }) => {
    if (to === 'active') pointer.write(id);
    else if (to === 'idle' || to === 'closed') pointer.clear();
    else return;
    if (onChange) onChange();
  });
}

/**
 * Query string (dengan '?' di depan, atau '') yang sama dengan `search` tapi ?sesi= diisi `id`
 * (atau dibuang kalau id null/tidak valid). Param lain (resume, refreshed, ...) tetap.
 * Mengembalikan `search` APA ADANYA kalau gak ada yang berubah, supaya pemanggil bisa
 * cuma replaceState kalau hasilnya beda (gak ada penulisan history yang sia-sia).
 */
export function withSesiParam(search, id) {
  const s = typeof search === 'string' ? search : '';
  const clean = id == null ? null : cleanSesiId(id);
  const params = new URLSearchParams(s);
  if (clean == null) {
    if (!params.has('sesi')) return s;
    params.delete('sesi');
  } else {
    if (params.getAll('sesi').length === 1 && params.get('sesi') === clean) return s;
    params.set('sesi', clean);
  }
  const out = params.toString();
  return out ? '?' + out : '';
}
