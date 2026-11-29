/* ============================================================
   BOOT HINT — tebakan murah "browser ini kemungkinan sudah login?" SEBELUM paint pertama.

   Dimuat sebagai <script> KLASIK sinkron di <head> index.html, tepat setelah theme-init.js.
   Harus file eksternal, bukan inline: CSP di vercel.json memakai script-src 'self' tanpa
   'unsafe-inline'. Build produksi meng-hash-nya lewat CLASSIC_SHARED_SCRIPTS (scripts/build.mjs).

   Hasilnya disimpan di <html data-auth="...">:
     checking : ada cookie sesi, belum diverifikasi -> splash netral (CSS di pnm-universal.css),
                login form TIDAK boleh terlihat
     guest    : pasti belum login (tanpa cookie / cookie kosong / cookie tak terbaca) -> login langsung
     ready    : diset shared/auth-gate.js setelah sesi terverifikasi + lolos whitelist

   SENGAJA hanya mengecek KEBERADAAN cookie, bukan isi/kedaluwarsa token: refresh token Supabase
   bisa masih valid walau access token sudah kedaluwarsa, dan itu keputusan SDK, bukan tebakan di sini.
   Ini cuma petunjuk UI; penegak akses tetap RLS di server.

   API (window.__pnmBootHint): bacaStatusBoot(cookieString) -> 'checking' | 'guest'  (murni, bisa dites)
   ============================================================ */
(function () {
  'use strict';

  var COOKIE_NAME = 'pnm_auth_session'; // sama dengan PNM_AUTH_STORAGE_KEY di shared/supabase-client.js

  function bacaStatusBoot(cookieString) {
    try {
      if (typeof cookieString !== 'string' || !cookieString) return 'guest';
      var parts = cookieString.split(';');
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i].replace(/^\s+/, '');
        var eq = part.indexOf('=');
        if (eq < 0) continue;
        // Nama harus persis sama: 'pnm_auth_session_x=1' TIDAK boleh cocok.
        if (part.slice(0, eq) !== COOKIE_NAME) continue;
        if (part.slice(eq + 1).replace(/^\s+|\s+$/g, '') !== '') return 'checking';
      }
    } catch (e) { /* jatuh ke guest */ }
    return 'guest';
  }

  var status = 'guest';
  try { status = bacaStatusBoot(document.cookie); } catch (e) { status = 'guest'; } // document.cookie bisa melempar
  try { document.documentElement.dataset.auth = status; } catch (e) { /* tanpa atribut = perilaku lama */ }

  try { window.__pnmBootHint = { bacaStatusBoot: bacaStatusBoot }; } catch (e) { /* abaikan */ }
})();
