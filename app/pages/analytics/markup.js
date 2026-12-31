// Markup Analytics & Trends. Satu bagian terlihat per waktu (tab), bukan satu halaman panjang.
// Urutan tab = yang menghasilkan keputusan dulu; Kesiapan data (diagnostik) terakhir.
// Daftar tab dan isi dinamis diisi index.js (L.TABS); tiap panel dimuat saat tab pertama kali dibuka.
// Halaman ini hanya MEMBACA (RPC get_analytics_*); tidak ada input yang disimpan.

const BUSY = '<div class="an-busy">Memuat…</div>';

const PANEL = (id, judul) => `
  <section class="an-sec" id="an-${id}" role="tabpanel" aria-label="${judul}" hidden>
    <div class="an-body" id="an-${id}-body">${BUSY}</div>
  </section>`;

export const ANALYTICS_MARKUP = `
<div id="app-root">
<div class="pw-topbar">
  <div class="pw-topbar-crumb"><strong>Analitik</strong></div>
  <div class="pw-topbar-actions"><span class="an-fresh" id="an-fresh" aria-live="polite"></span> <button type="button" class="an-btn" data-action="tab" data-tab="kesiapan">Kualitas data</button> <button type="button" class="an-btn" data-action="hitung-ulang">Hitung ulang</button></div>
</div>

<main class="an-main">
  <div class="content-head"><h1 class="content-title">Analitik</h1></div>

  <div class="an-bar">
    <nav class="an-tabs" id="an-tabs" role="tablist" aria-label="Bagian analitik"></nav>
    <div class="an-filter" id="an-filter" role="group" aria-label="Filter periode dan konteks"></div>
  </div>

  ${PANEL('demand', 'Permintaan')}
  ${PANEL('miss', 'Tidak terpenuhi')}
  ${PANEL('dvd', 'Diminta vs dipesan')}
  ${PANEL('dampak', 'Dampak harga')}
  ${PANEL('kesiapan', 'Kualitas data')}
</main>
</div>`;