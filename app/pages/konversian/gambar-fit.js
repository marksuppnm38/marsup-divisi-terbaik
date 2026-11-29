// Aturan MURNI (tanpa DOM) buat viewer gambar produk: seberapa besar gambar ditampilkan dan kapan
// dianggap "resolusi rendah". Dipisah dari index.js supaya bisa dites dengan `node --test`.
//
// Masalahnya: <img> di viewer cuma dibatasi max-width/max-height, jadi gambar kecil (mis. 180px)
// tampil 180px di tengah modal yang lebar -- sulit dilihat dan tidak ada petunjuk kenapa buram.
// Pola umum aplikasi matang: gambar di-fit ke "panggung" dengan ukuran minimum, pembesaran dibatasi
// (lebih dari itu cuma buram), dan resolusi asli ditampilkan terang-terangan.

export const STAGE_MIN_PX = 320;   // sisi terpanjang minimum gambar di viewer; yang lebih kecil diperbesar sampai sini
export const MAX_UPSCALE = 3;      // batas pembesaran tampilan; lebih dari ini cuma buram dan menyesatkan
export const LOW_RES_PX = 400;     // sisi terpanjang di bawah ini = resolusi rendah (buram di PDF / Excel / SPH)

/** Resolusi rendah? (sisi terpanjang < batas). Dimensi tak valid -> false (jangan menuduh tanpa data). */
export function isLowRes(w, h, lowRes = LOW_RES_PX) {
  const a = Number(w), b = Number(h);
  if (!(a > 0 && b > 0)) return false;
  return Math.max(a, b) < lowRes;
}

/**
 * Ukuran tampil gambar di viewer.
 * @returns {{ width:number|null, height:number|null, scale:number, upscaled:boolean, lowRes:boolean, label:string }}
 *   width/height null = biarkan CSS yang menentukan (dimensi tak valid).
 *   upscaled=false -> width/height sama dengan ukuran asli (CSS tetap membatasi max-width/max-height).
 */
export function fitGambar(nw, nh, { stageMin = STAGE_MIN_PX, maxUpscale = MAX_UPSCALE, lowRes = LOW_RES_PX } = {}) {
  const w = Number(nw), h = Number(nh);
  if (!(w > 0 && h > 0)) return { width: null, height: null, scale: 1, upscaled: false, lowRes: false, label: '' };
  const longSide = Math.max(w, h);
  const scale = longSide >= stageMin ? 1 : Math.min(maxUpscale, stageMin / longSide);
  return {
    width: Math.round(w * scale),
    height: Math.round(h * scale),
    scale,
    upscaled: scale > 1,
    lowRes: longSide < lowRes,
    label: `${w} × ${h} px`,
  };
}
