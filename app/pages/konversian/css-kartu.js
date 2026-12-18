// Pemuat CSS kartu produk & modal Bandingkan (ada di style.css/mobile.css Konversian). Dipakai halaman lain
// yang menampilkan kartu dari shared/kartu-produk.js (tab Family di Product Manager).
// Harus tinggal di folder ini: scripts/build.mjs hanya menulis ulang `new URL('./x.css', import.meta.url)` yang sefolder.
function pasangCss(id, href) {
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise((ok) => {
    const l = Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href });
    l.onload = l.onerror = ok;
    document.head.appendChild(l);
  });
}
// Id SENGAJA beda dari 'page-konversian-style' / 'page-konversian-mobile' milik Konversian sendiri. Router memarkir <link> tiap modul
// (media="not all") saat modul ditinggal, dan loadLink() Konversian berhenti kalau id-nya sudah ada: id yang sama = CSS Konversian
// tertinggal terparkir (mati) setelah pengguna membuka Family. Dengan id sendiri, <link> ini jadi milik modul crud-produk.
export async function muatCssKartu() {
  await pasangCss('page-family-kartu-style', new URL('./style.css', import.meta.url).href);
  await pasangCss('page-family-kartu-mobile', new URL('./mobile.css', import.meta.url).href); // wajib setelah style.css
}
