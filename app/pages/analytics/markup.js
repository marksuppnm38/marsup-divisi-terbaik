// Markup Analytics & Trends. Susunan = urutan kerja §7: Kesiapan data, Demand, Miss per sebab, Dampak harga, Diminta vs dipesan.
// Isi dinamis diisi index.js ke elemen ber-id an-*-body; tiap panel dimuat sendiri (satu gagal tidak menjatuhkan yang lain).
// Halaman ini hanya MEMBACA (RPC get_analytics_*); tidak ada input yang disimpan.

const BUSY = '<div class="an-busy">Memuat…</div>';

const SEC = (id, judul, sub, extra = '') => `
  <section class="an-sec" id="an-${id}">
    <header class="an-sec-head">
      <div><h2 class="an-h2">${judul}</h2><p class="an-sub">${sub}</p></div>
      ${extra}
    </header>
    <div class="an-body" id="an-${id}-body">${BUSY}</div>
  </section>`;

export const ANALYTICS_MARKUP = `
<div id="app-root">
<div class="pw-topbar">
  <div class="pw-topbar-crumb"><strong>Analytics &amp; Trends</strong></div>
  <div class="pw-topbar-actions"><span class="an-fresh" id="an-fresh" aria-live="polite"></span></div>
</div>

<main class="an-main">
  <div class="an-head">
    <h1 class="an-title">Analytics &amp; Trends</h1>
    <div class="an-filter" id="an-filter" role="group" aria-label="Filter global"></div>
  </div>
  <p class="an-note">Hanya membaca data yang sudah ada; tidak ada yang perlu diisi. Data permintaan baru 5 bulan (sejak Jul 2026): yang ditampilkan ranking dan angka mentah, bukan kesimpulan musiman.</p>

  ${SEC('kesiapan', 'Kesiapan data', 'Seberapa lengkap data di balik kartu-kartu berikut. Dibaca dulu sebelum mempercayai angka lain.')}
  ${SEC('demand', 'Demand teratas', 'Keluarga barang menurut jumlah RS yang meminta (bukan qty saja, supaya satu RS besar tidak mendominasi).')}
  ${SEC('miss', 'Miss per sebab', 'Permintaan yang belum bisa dipenuhi dan penyebabnya. Belum diproses tidak dihitung miss.')}
  ${SEC('dampak', 'Dampak harga', 'Kalau harga produk berubah, konversi mana yang pernah memuat produk itu.')}
  ${SEC('dvd', 'Diminta vs dipesan', 'Qty diminta RS dibandingkan qty yang masuk order. Jendela waktu keduanya berbeda; baca labelnya.')}
</main>
</div>`;
