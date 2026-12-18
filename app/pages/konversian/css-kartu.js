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
export async function muatCssKartu() {
  await pasangCss('page-konversian-style', new URL('./style.css', import.meta.url).href);
  await pasangCss('page-konversian-mobile', new URL('./mobile.css', import.meta.url).href); // wajib setelah style.css
}
