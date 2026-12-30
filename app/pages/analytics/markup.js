// Markup Analytics & Trends. Satu bagian terlihat per waktu (tab), bukan satu halaman panjang.
// Urutan tab = yang menghasilkan keputusan dulu; Kesiapan data (diagnostik) terakhir.
// Daftar tab dan isi dinamis diisi index.js (L.TABS); tiap panel dimuat saat tab pertama kali dibuka.
// Halaman ini hanya MEMBACA (RPC get_analytics_*); tidak ada input yang disimpan.

const BUSY = '<div class="an-busy">Memuat…</div>';

const PANEL = (id, judul, sub) => `
  <section class="an-sec" id="an-${id}" role="tabpanel" aria-labelledby="an-tab-${id}" hidden>
    <header class="an-sec-head"><h2 class="an-h2">${judul}</h2><p class="an-sub">${sub}</p></header>
    <div class="an-body" id="an-${id}-body">${BUSY}</div>
  </section>`;

export const ANALYTICS_MARKUP = `
<div id="app-root">
<div class="pw-topbar">
  <div class="pw-topbar-crumb"><strong>Analytics &amp; Trends</strong></div>
  <div class="pw-topbar-actions"><span class="an-fresh" id="an-fresh" aria-live="polite"></span> <button type="button" class="an-btn" data-action="hitung-ulang">Hitung ulang</button></div>
</div>

<main class="an-main">
  <div class="an-head">
    <h1 class="an-title">Analytics &amp; Trends</h1>
    <div class="an-filter" id="an-filter" role="group" aria-label="Filter periode dan konteks"></div>
  </div>
  <p class="an-note">Hanya membaca data yang sudah ada; tidak ada yang perlu diisi. Data permintaan baru 5 bulan (sejak Jul 2026): yang ditampilkan ranking dan angka mentah, bukan kesimpulan musiman.</p>

  <nav class="an-tabs" id="an-tabs" role="tablist" aria-label="Bagian analitik"></nav>

  ${PANEL('kesiapan', 'Kesiapan data', 'Seberapa lengkap data di balik angka-angka lain. Dipakai untuk menilai seberapa bisa dipercaya tab lain. Filter periode tidak berlaku di sini.')}
  ${PANEL('demand', 'Demand', 'Keluarga barang menurut jumlah RS yang meminta (bukan qty saja, supaya satu RS besar tidak mendominasi).')}
  ${PANEL('miss', 'Miss', 'Permintaan yang belum bisa dipenuhi dan penyebabnya. Belum diproses tidak dihitung miss.')}
  ${PANEL('dampak', 'Dampak harga', 'Kalau harga produk berubah, konversi mana yang pernah memuat produk itu. Filter periode tidak berlaku di sini.')}
  ${PANEL('dvd', 'Diminta vs dipesan', 'Qty diminta RS dibandingkan qty yang masuk order. Jendela waktu keduanya berbeda; baca labelnya.')}
</main>
</div>`;