// Modul hasil pecahan dari konversian/index.js. State lintas-file diakses lewat objek
// 'S' yang dioper dari index.js (bukan window global; lihat `const S = {}` di mount()
// lalu install*(S) dipanggil berurutan). Referensi ke variabel/fungsi yang didefinisikan
// di file LAIN ditulis S.nama (lihat COORD LOG di index.js).
import { susunSummary, untukCetak, itemLampiran, summaryAktif, blokKebutuhan, kebutuhanBelumDitawarkan } from './summary-logic.js';

export function installSph(S) {
// ══════════════════════════════════════════
// SPH — Generate Surat Penawaran Harga langsung dari item yang ada di Clipboard
// Konversian, tanpa Export ke Excel dulu. Dirender langsung ke jsPDF; data (dan gambar
// produk) diambil dari memory sesi yang lagi jalan. Di-lazy-load lewat
// installSphLazyStub() di index.js.
//
// CATATAN mode harga: pakai `modeSwastaOutput` (toggle "Mode harga output" di
// clip-output-mode-row), BUKAN `modeSwasta` (itu toggle "Harga Swasta" di panel
// pencarian, cuma buat quick lookup pas browsing). SPH mode swasta TIDAK boleh
// nunjukin link e-Katalog ke customer, sama kayak Export Excel: link & kolom
// "E-Katalog v6" cuma muncul kalau !modeSwastaOutput.
//
// CAKUPAN: surat pengantar + tabel ringkasan produk + blok tanda tangan + 3 jenis
// lampiran (logic sama dengan Export ke Excel di clipboard.js, tapi dirender langsung
// ke jsPDF tanpa file Excel perantara):
//   1. LAMPIRAN <NAMA SET> — tiap item di clipboard bertipe SET dipecah jadi tabel
//      rincian instrumen satuan di dalamnya (via getSetItems), satu tabel per set
//      (kode, deskripsi, qty, thumbnail kecil).
//   2. LAMPIRAN — ITEM SATUAN — satu tabel gabungan utk semua item instrumen satuan
//      (bukan set, bukan unit) yang ada di clipboard.
//   3. LAMPIRAN — <NAMA PRODUK> (full-page) — utk item apa pun (set, satuan, atau
//      unit) yang punya brosur PDF ter-upload/ter-set lewat modal "Lampiran Produk";
//      tiap halaman PDF ditempel 1 halaman = 1 gambar penuh, bukan baris tabel (via
//      getLampiranPagesForKode).
// Record SPH ke Supabase (sph_records + sph_record_items) ada di bagian RECORD SPH di bawah.
// ══════════════════════════════════════════

const MONTH_NAMES_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const ROMAN_MONTHS = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];

const SPH_PAGE_W = 210, SPH_PAGE_H = 297;
const SPH_MARGIN_X = 18;
const SPH_MARGIN_TOP = 18;
const SPH_FONT_SIZE = 11;
// Palet warna tabel — disamain 1 sumber warna aja: ijo brand Samaya (di-sample
// langsung dari logo header, ≈ RGB 38/180/113), bukan navy (20,40,70) + biru
// terang (29,91,212) + border abu-kebiruan (slate-300) yang kepake terpisah
// sebelumnya. 3 warna beda yang gak nyambung ke identitas perusahaan itu yang
// bikin dokumennya kesan "template generik/dibikin robot", bukan surat resmi
// yang didesain sendiri sama orang. Sekarang SEMUA elemen tabel (header bar,
// total bar, link e-Katalog, garis grid, zebra-stripe) turunan dari satu
// warna brand yang sama, cuma beda gelap/terang — border & zebra dibikin
// versi TINT (dicampur putih) dari warna solid-nya, fill dibikin versi SHADE
// (digelapin dikit) biar teks putih di atasnya tetap kebaca jelas (kontras
// WCAG AA, ~5.3:1) — bukan asal comot warna cerah kayak sebelumnya.
const SPH_BRAND = [18, 116, 74];        // ijo tua brand — fill header/total bar
const SPH_LINK_COLOR = [29, 91, 212];    // biru — KHUSUS teks link "Lihat di e-Katalog" (bukan ijo)
const SPH_BORDER_COLOR = [30, 30, 30];   // garis grid tabel: item/gelap solid (bukan tint warna), biar tegas kayak tabel Word/Excel biasa
const SPH_ZEBRA_COLOR = [244, 250, 247];  // tint ijo brand paling muda, buat baris selang-seling
const SPH_BORDER_WIDTH = 0.2;


// Konfigurasi aset per perusahaan — 'signatures:<nama file>' = file di bucket
// privat 'Signatures' (lihat sphResolveAssetSrc), bukan base64 di source dan
// bukan folder assets/ yang publik. Hanya file yang BENERAN ada sekarang yang dicantumkan; yang
// belum ada sengaja di-null-in, bukan ditebak-tebak jadi path yang gak eksis.
// Kalau path gagal di-fetch (404 dll) juga otomatis dianggap "belum ada".
// Lihat sphRenderAssetSlots() untuk apa yang terjadi kalau kosong: user
// ditawarin upload manual buat surat itu aja (gak disimpan ke server).
const SPH_COMPANIES = {
  smy: {
    label: 'PT Samaya Medika Indonesia (SMY)',
    prefix: 'SPH-SMY',
    namaPt: 'PT Samaya Medika Indonesia',
    header: 'signatures:HEADER_SAMAYA.png',
    footer: 'signatures:FOOTER_SAMAYA.png',
    ttd: 'signatures:TTD_SAMAYA.png', // udah komposit logo+ttd jadi satu gambar, gak perlu ditimpa manual
    headerWidthMm: 45
  },
  pnm: {
    label: 'PT Pionir Nusantara Manufacturing (PNM)',
    prefix: 'SPH-PNM',
    namaPt: 'PT Pionir Nusantara Manufacturing',
    header: null,  // belum ada file kop surat PNM di assets/ — upload manual dulu
    footer: null,  // belum ada
    ttd: null,     // belum ada
    headerWidthMm: 170
  },
  meto: {
    label: 'PT Meto Cahaya Abadi (METO)',
    prefix: 'SPH-METO',
    namaPt: 'PT Meto Cahaya Abadi',
    header: 'signatures:header_meto.png',
    footer: 'signatures:FOOTER_METO.png',
    ttd: null, // belum ada TTD default METO — user upload sendiri tiap generate
    headerWidthMm: 170
  }
};

// ===== STATE =====
let sphCurrentCompany = 'smy';
let sphHeaderAsset = null;   // {dataUrl, w, h} atau null
let sphFooterAsset = null;
let sphTtdAsset = null;
let sphDrawFailed = [];     // nama aset yang GAGAL digambar ke PDF saat generate (dilaporkan ke user di akhir)
let sphHeaderStatus = 'loading'; // 'loading' | 'ok' | 'unconfigured' | 'error'
let sphFooterStatus = 'loading';
let sphTtdStatus = 'loading';
let sphInitialized = false;

// ===== HELPER TANGGAL/NOMOR (dipindah apa adanya dari generatesph.html) =====
function sphParseTanggalInput(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function sphFormatTanggalIndo(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  return `${dd} ${MONTH_NAMES_ID[date.getMonth()]} ${date.getFullYear()}`;
}
function sphRomanMonthYear2(date) {
  return { roman: ROMAN_MONTHS[date.getMonth()], yy: String(date.getFullYear()).slice(-2) };
}
function sphBuildFileBaseName(nomorUrut, tanggalDate, namaRs, namaSales) {
  const { roman, yy } = sphRomanMonthYear2(tanggalDate);
  const nomorClean = (nomorUrut || '').trim() || 'SPH';
  const namaRsClean = (namaRs || 'RS').replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const namaSalesClean = (namaSales || 'Marketing').replace(/[^a-zA-Z0-9 ]/g, '').trim();
  return `${nomorClean}-${roman}-${yy} - SPH ${namaRsClean} - ${namaSalesClean}`;
}

// Auto-crop padding transparan/putih di sekitar konten asli — sama persis
// logic-nya kayak generatesph.html, biar hasil komposit (terutama ttd yang
// nempel dekat teks "Marketing,") konsisten sama versi lama.
function sphTrimTransparentPadding(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const cw = img.naturalWidth, ch = img.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, cw, ch);
        const WHITE_THRESHOLD = 245;
        let minX = cw, minY = ch, maxX = -1, maxY = -1;
        for (let yy = 0; yy < ch; yy++) {
          const rowOff = yy * cw * 4;
          for (let xx = 0; xx < cw; xx++) {
            const off = rowOff + xx * 4;
            const alpha = data[off + 3];
            const r = data[off], g = data[off + 1], b = data[off + 2];
            const isTransparent = alpha <= 10;
            const isWhiteish = r >= WHITE_THRESHOLD && g >= WHITE_THRESHOLD && b >= WHITE_THRESHOLD;
            if (!isTransparent && !isWhiteish) {
              if (xx < minX) minX = xx;
              if (xx > maxX) maxX = xx;
              if (yy < minY) minY = yy;
              if (yy > maxY) maxY = yy;
            }
          }
        }
        if (maxX < 0) { resolve({ dataUrl, w: cw, h: ch }); return; }
        const rowDensity = (yy) => { let c = 0; const off = yy * cw * 4; for (let xx = minX; xx <= maxX; xx++) { const i = off + xx * 4; if (data[i + 3] > 10 && !(data[i] >= WHITE_THRESHOLD && data[i + 1] >= WHITE_THRESHOLD && data[i + 2] >= WHITE_THRESHOLD)) c++; } return c; };
        const colDensity = (xx) => { let c = 0; for (let yy = minY; yy <= maxY; yy++) { const i = (yy * cw + xx) * 4; if (data[i + 3] > 10 && !(data[i] >= WHITE_THRESHOLD && data[i + 1] >= WHITE_THRESHOLD && data[i + 2] >= WHITE_THRESHOLD)) c++; } return c; };
        const rowMin = Math.max(3, 0.04 * (maxX - minX + 1));
        const colMin = Math.max(3, 0.04 * (maxY - minY + 1));
        while (minY < maxY && rowDensity(minY) < rowMin) minY++;
        while (maxY > minY && rowDensity(maxY) < rowMin) maxY--;
        while (minX < maxX && colDensity(minX) < colMin) minX++;
        while (maxX > minX && colDensity(maxX) < colMin) maxX--;
        const pad = 3;
        const sx = Math.max(0, minX - pad);
        const sy = Math.max(0, minY - pad);
        const sw = Math.min(cw - sx, (maxX - minX + 1) + pad * 2);
        const sh = Math.min(ch - sy, (maxY - minY + 1) + pad * 2);
        const out = document.createElement('canvas');
        out.width = sw; out.height = sh;
        const outCtx = out.getContext('2d');
        outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        const outData = outCtx.getImageData(0, 0, sw, sh);
        const od = outData.data;
        for (let i = 0; i < od.length; i += 4) {
          const r = od[i], g = od[i + 1], b = od[i + 2];
          if (r >= WHITE_THRESHOLD && g >= WHITE_THRESHOLD && b >= WHITE_THRESHOLD) od[i + 3] = 0;
        }
        outCtx.putImageData(outData, 0, 0);
        resolve({ dataUrl: out.toDataURL('image/png'), w: sw, h: sh });
      } catch (e) {
        resolve({ dataUrl, w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      }
    };
    img.onerror = () => resolve({ dataUrl, w: 1, h: 1 });
    img.src = dataUrl;
  });
}

// Baca file upload manual (fallback session-only) jadi {dataUrl, w, h}.
function sphReadFileAsAsset(file, trim) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const dataUrl = e.target.result;
      if (trim) { resolve(await sphTrimTransparentPadding(dataUrl)); return; }
      const img = new Image();
      img.onload = () => resolve({ dataUrl, w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      img.onerror = () => reject(new Error('Gagal memuat gambar'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

// Ambil aset default dari folder assets/ (path-based). Sengaja dimuat lewat
// elemen <img>, BUKAN fetch() — fetch() diblokir browser kalau halamannya
// dibuka langsung dari file:// (each local file dianggap origin unik sendiri
// sama Chrome), sementara <img src="..."> tetap jalan normal baik di file://
// maupun http(s)://. Baca gambar jadi data mentah (buat di-trim / ditempel ke
// PDF) tetap butuh canvas, dan itu KADANG masih dibatasi kalau halamannya
// masih file:// — kalau itu terjadi, kita gak gagalin total, cuma jalan
// tanpa auto-crop transparansi (asset-nya tetap kepake, cuma gak dirapiin).
// Begitu halaman ini diakses lewat http(s) (Vercel, atau `npx serve` lokal),
// semuanya jalan normal termasuk trim-nya.
//
// Balikin {status, asset}:
// - 'unconfigured' — path-nya memang null (perusahaan ini belum dikasih aset itu)
// - 'error'         — file-nya beneran gak ketemu/gagal dimuat (404, dll)
// - 'ok'            — berhasil, siap dipakai (mungkin dengan/tanpa trim)
// Aset kop/footer/TTD ada di bucket PRIVAT 'Signatures' (BUKAN folder assets/ yang bisa diunduh siapa pun
// tanpa login). Path di konfigurasi berbentuk 'signatures:<nama file>'. Diambil lewat signed URL
// (sesi login aktif; policy storage.objects: hanya allowed_users), lalu dibaca jadi dataURL supaya
// canvas tidak ke-taint dan jalur docx (data:) tetap jalan. Path biasa dilewatkan apa adanya.
const SPH_SIGNATURES_PREFIX = 'signatures:';
const SPH_SIGNATURES_BUCKET = 'Signatures';
async function sphResolveAssetSrc(path) {
  if (!String(path).startsWith(SPH_SIGNATURES_PREFIX)) return path;
  if (typeof window.PNM_getSignedUrl !== 'function') throw new Error('Supabase client belum siap');
  const url = await window.PNM_getSignedUrl(SPH_SIGNATURES_BUCKET, path.slice(SPH_SIGNATURES_PREFIX.length));
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  let blob = await res.blob();
  if (!/^image\//i.test(blob.type || '')) blob = new Blob([blob], { type: 'image/png' });
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Gagal membaca gambar'));
    reader.readAsDataURL(blob);
  });
}
function sphLoadImage(path) {
  return sphResolveAssetSrc(path).then(src => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Gambar gagal dimuat: ${path}`));
    img.src = src;
  }));
}
function sphImageToDataUrl(img) {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png'); // bisa throw SecurityError kalau canvas ke-taint (khas file://)
}
async function sphFetchAsset(path, trim) {
  if (!path) return { status: 'unconfigured', asset: null };
  let img;
  try {
    img = await sphLoadImage(path);
  } catch (e) {
    console.warn(`[SPH] Gagal memuat aset "${path}":`, e);
    return { status: 'error', asset: null };
  }
  try {
    const dataUrl = sphImageToDataUrl(img);
    const asset = trim ? await sphTrimTransparentPadding(dataUrl) : { dataUrl, w: img.naturalWidth, h: img.naturalHeight };
    return { status: 'ok', asset };
  } catch (e) {
    // Gambar berhasil dimuat & bisa ditampilkan, tapi canvas-nya kebaca "unsafe"
    // (biasanya karena halaman ini masih dibuka lewat file:// langsung, bukan
    // di-serve lewat http/https). Tetap dianggap 'ok' pakai path aslinya biar
    // preview di slot tetap muncul — nanti pas Generate baru ketauan kalau
    // PDF-nya butuh di-serve lewat server buat bisa nempelin gambar ini.
    console.warn(`[SPH] "${path}" ke-load tapi canvas-nya dibatasi browser (biasanya karena dibuka lewat file:// — coba serve lewat http/https, misal "npx serve .").`, e);
    return { status: 'ok', asset: { dataUrl: path, w: img.naturalWidth || 1, h: img.naturalHeight || 1 } };
  }
}

// ===== SLOT ASET (header/footer/ttd) =====
// Satu slot per jenis aset: kalau default-nya ketemu, tampilin preview kecil +
// tombol "Ganti"; kalau enggak, tampilin ajakan upload. Upload di sini
// SESSION-ONLY (gak disimpan ke server/folder assets) — cuma buat generate
// PDF yang lagi dikerjain saat itu.
const sphAssetSlotsEl = document.getElementById('sph-asset-slots');

function sphAssetSlotHtml(kind, label, asset, status) {
  if (status === 'loading') {
    return `
      <div class="sph-asset-slot">
        <i class="ti ti-loader-2 sph-spin" style="font-size:16px"></i>
        <div class="sph-asset-label">${label} <span class="sph-asset-sub">memuat aset default…</span></div>
      </div>`;
  }
  if (status === 'ok' && asset) {
    return `
      <div class="sph-asset-slot ok">
        <img src="${/^data:image\//i.test(asset.dataUrl) ? asset.dataUrl.replace(/"/g, '%22') : ''}" alt="${label}"/>
        <div class="sph-asset-label">${label} <span class="sph-asset-sub">siap dipakai</span></div>
        <input type="file" accept="image/*" id="sph-asset-${kind}-input"/>
        <button type="button" id="sph-asset-${kind}-btn">Ganti</button>
      </div>`;
  }
  if (status === 'error') {
    return `
      <div class="sph-asset-slot error">
        <i class="ti ti-alert-triangle" style="font-size:16px"></i>
        <div class="sph-asset-label">${label} <span class="sph-asset-sub">gagal dimuat dari server. Coba lagi atau upload manual.</span></div>
        <input type="file" accept="image/*" id="sph-asset-${kind}-input"/>
        <button type="button" id="sph-asset-${kind}-retry">Coba lagi</button>
        <button type="button" id="sph-asset-${kind}-btn">Upload</button>
      </div>`;
  }
  // 'unconfigured' — perusahaan ini emang belum dikasih file default buat jenis aset ini.
  return `
    <div class="sph-asset-slot">
      <i class="ti ti-upload" style="font-size:16px"></i>
      <div class="sph-asset-label">${label} <span class="sph-asset-sub">belum ada default. Upload untuk surat ini saja, tidak disimpan.</span></div>
      <input type="file" accept="image/*" id="sph-asset-${kind}-input"/>
      <button type="button" id="sph-asset-${kind}-btn">Upload</button>
    </div>`;
}

function sphRenderAssetSlots() {
  sphAssetSlotsEl.innerHTML =
    sphAssetSlotHtml('header', 'Kop Surat / Logo', sphHeaderAsset, sphHeaderStatus) +
    sphAssetSlotHtml('footer', 'Footer', sphFooterAsset, sphFooterStatus) +
    sphAssetSlotHtml('ttd', 'Tanda Tangan', sphTtdAsset, sphTtdStatus);

  const aset = [['Kop', sphHeaderStatus], ['footer', sphFooterStatus], ['TTD', sphTtdStatus]];
  const kurang = aset.filter(([, st]) => st !== 'ok');
  const memuat = kurang.some(([, st]) => st === 'loading');
  const ringkas = document.getElementById('sph-assets-summary');
  if (ringkas) ringkas.textContent = !kurang.length ? '✓ Kop, footer, dan TTD siap'
    : memuat ? 'Memuat kop, footer, dan TTD…' : `Perlu dicek: ${kurang.map(([n]) => n).join(', ')}`;
  if (kurang.length && !memuat) document.getElementById('sph-assets-details')?.setAttribute('open', '');

  ['header', 'footer', 'ttd'].forEach(kind => {
    const btn = document.getElementById(`sph-asset-${kind}-btn`);
    const input = document.getElementById(`sph-asset-${kind}-input`);
    const retryBtn = document.getElementById(`sph-asset-${kind}-retry`);
    if (btn && input) {
      btn.addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        if (!input.files.length) return;
        try {
          const asset = await sphReadFileAsAsset(input.files[0], kind !== 'footer');
          sphSetAssetState(kind, 'ok', asset);
        } catch (err) {
          S.showToast('Gagal memuat file: ' + err.message, 'error');
        }
      });
    }
    if (retryBtn) {
      retryBtn.addEventListener('click', () => sphRetryAsset(kind));
    }
  });
}

function sphSetAssetState(kind, status, asset) {
  if (kind === 'header') { sphHeaderStatus = status; sphHeaderAsset = asset; }
  else if (kind === 'footer') { sphFooterStatus = status; sphFooterAsset = asset; }
  else { sphTtdStatus = status; sphTtdAsset = asset; }
  sphRenderAssetSlots();
}

async function sphRetryAsset(kind) {
  const company = SPH_COMPANIES[sphCurrentCompany];
  const pathByKind = { header: company.header, footer: company.footer, ttd: company.ttd };
  const trimByKind = { header: true, footer: false, ttd: true };
  sphSetAssetState(kind, 'loading', null);
  const { status, asset } = await sphFetchAsset(pathByKind[kind], trimByKind[kind]);
  sphSetAssetState(kind, status, asset);
}

// ===== PROFIL PERUSAHAAN =====
const sphCompanySelect = document.getElementById('sph-company');
const sphPrefixInput = document.getElementById('sph-prefix');

async function sphApplyCompanyProfile(key) {
  const company = SPH_COMPANIES[key];
  if (!company) return;
  sphCurrentCompany = key;
  sphCompanySelect.value = key;
  sphPrefixInput.value = company.prefix;

  sphHeaderAsset = null; sphFooterAsset = null; sphTtdAsset = null;
  sphHeaderStatus = 'loading'; sphFooterStatus = 'loading'; sphTtdStatus = 'loading';
  sphRenderAssetSlots(); // tampilin "memuat..." dulu, bukan "belum ada" — dua-duanya beda arti

  const [header, footer, ttd] = await Promise.all([
    sphFetchAsset(company.header, true),
    sphFetchAsset(company.footer, false),
    sphFetchAsset(company.ttd, true)
  ]);
  sphHeaderStatus = header.status; sphHeaderAsset = header.asset;
  sphFooterStatus = footer.status; sphFooterAsset = footer.asset;
  sphTtdStatus = ttd.status; sphTtdAsset = ttd.asset;
  sphRenderAssetSlots();
}
if (sphCompanySelect) sphCompanySelect.addEventListener('change', () => sphApplyCompanyProfile(sphCompanySelect.value));

// ===== ISI FORM OTOMATIS DARI SESI KONVERSIAN YANG LAGI JALAN =====
const sphNomorInput = document.getElementById('sph-nomor');
const sphTanggalInput = document.getElementById('sph-tanggal');
const sphRsInput = document.getElementById('sph-rs');
const sphSalesInput = document.getElementById('sph-sales');
const sphItemCountEl = document.getElementById('sph-item-count');
const sphValidationEl = document.getElementById('sph-validation');
const sphStatusEl = document.getElementById('sph-status');
const sphGenerateBtn = document.getElementById('sph-generate-btn');
const sphPreviewFrame = document.getElementById('sph-preview-frame');
const sphPreviewEmpty = document.getElementById('sph-preview-empty');
const sphDownloadLink = document.getElementById('sph-download-link');
const sphDownloadLinkDocx = document.getElementById('sph-download-link-docx');
const sphIncludeLampiranCheckbox = document.getElementById('sph-include-lampiran');
const sphRecordBtn = document.getElementById('sph-record-btn');

// ===== RECORD SPH (dipisah & best-effort dari "Record Konversi" di clip-panel:
// itu nyatet SESI ke konversi_record; ini nyatet SURAT SPH yang di-generate —
// dua konsep beda, sesi yang sama bisa aja gak pernah bikin SPH, atau bikin
// beberapa revisi SPH). Sama persis 2-tahap-nya kayak generatesph.html:
//   1. Supabase sph_records + sph_record_items — insight granular (query SQL).
//   2. Google Sheet (lewat sheets-webhook-proxy) — mirror, format lama dipertahankan.
// Auth & fetch-nya pakai sesiFetch()/stokAccessToken yang sudah ada di
// konversian.js (bukan pola sphRest terpisah dari generatesph.html), biar
// konsisten satu sesi login yang sama dgn seluruh app.
// SECURITY FIX 2026-08-14: sama seperti GAS_WEBHOOK_URL di konversian.js —
// dulu URL Apps Script dipanggil langsung dari browser tanpa proteksi sama
// sekali. Sekarang lewat SHEETS_PROXY_URL (Edge Function yang wajib verify
// JWT dulu), pakai konstanta SUPABASE_URL yang sudah didefinisikan global di
// konversian.js.
// BUGFIX 2026-08-18: SHEETS_PROXY_URL SUDAH dideklarasi duluan di
// konversian.js (const, top-level) — konversian.js di-load SEBELUM file ini
// lewat <script> classic biasa (bukan type="module"), jadi keduanya berbagi
// satu global scope. Redeklarasi `const SHEETS_PROXY_URL` di sini bikin
// browser lempar "Identifier 'SHEETS_PROXY_URL' has already been declared"
// pas parsing file ini — akibatnya SELURUH sph-module.js gagal dieksekusi,
// termasuk baris addEventListener buat tombol Generate SPH di paling bawah
// (makanya tombolnya keliatan "gak ngapa-ngapain" pas diklik). Cukup numpang
// pakai punya konversian.js, sama kayak SUPABASE_URL.
const recordSphModal = document.getElementById('record-sph-modal');
const rsphNomor = document.getElementById('rsph-nomor');
const rsphDistributor = document.getElementById('rsph-distributor');
const rsphTanggal = document.getElementById('rsph-tanggal');
const rsphCustomer = document.getElementById('rsph-customer');
const rsphSales = document.getElementById('rsph-sales');
const rsphDetail = document.getElementById('rsph-detail');
const rsphValue = document.getElementById('rsph-value');
const rsphNamaFile = document.getElementById('rsph-namafile');
const rsphOwner = document.getElementById('rsph-owner');
const rsphLink = document.getElementById('rsph-link');
const recordSphStatus = document.getElementById('record-sph-status');
const recordSphSubmitBtn = document.getElementById('record-sph-submit-btn');
const recordSphCancelBtn = document.getElementById('record-sph-cancel-btn');
let sphLastRecord = null; // data hasil generate terakhir, dipakai buat Record SPH
let sphSnapshot = null;   // potret Clipboard yang dipakai generate terakhir (Record otomatis SPH memakai potret yang sama)

function sphOpenRecordModal() {
  if (!sphLastRecord) return;
  rsphNomor.textContent = sphLastRecord.nomorSph;
  rsphDistributor.textContent = sphLastRecord.distributor;
  rsphTanggal.textContent = sphLastRecord.tanggalSurat;
  rsphCustomer.textContent = sphLastRecord.customer;
  rsphSales.textContent = sphLastRecord.picSales;
  rsphDetail.textContent = sphLastRecord.detailPenawaran;
  rsphValue.textContent = S.rupiah(sphLastRecord.totalValue);
  rsphNamaFile.textContent = sphLastRecord.namaFile;
  rsphOwner.textContent = (typeof S.inpMarsup !== 'undefined' && S.inpMarsup.value.trim()) || '(belum diisi)';
  rsphLink.value = sphLastRecord.linkFile || '';
  sphGambarRecord();
  recordSphModal.classList.add('show');
}
// Status Record menempel di objek SPH-nya (hasil generate), bukan di modal: buka-tutup modal tidak mengulang penulisan,
// dan generate ulang = objek baru = status kosong.
//   rec.proses (lagi jalan) · rec.tercatat (sudah di sistem) · rec.diSheet · rec.galat
const sphRecordStatusEl = document.createElement('div');
sphRecordStatusEl.className = 'sph-record-status';
sphRecordStatusEl.setAttribute('role', 'status');
sphRecordStatusEl.hidden = true;
document.getElementById('sph-status')?.after(sphRecordStatusEl);

function sphTeksRecord(rec) {
  if (rec.proses) return rec.tercatat ? 'Tercatat ✓ — menyinkronkan ke Sheet…' : 'Menyimpan…';
  if (rec.diSheet) return 'Tercatat di sistem & masuk Sheet ✓ Sesi tetap berjalan. Berikutnya: kirim file SPH ke customer, lalu Record Konversi kalau sudah deal.';
  if (!rec.galat) return '';
  if (rec.tercatat) return `Tercatat di sistem ✓, tapi belum masuk Sheet: ${rec.galat} Berikutnya: klik Record SPH, lalu "Coba Sync ke Sheet Lagi".`;
  if (rec.headerId) return `Baru sebagian: SPH tercatat, rincian item belum (${rec.galat}). Klik Record SPH untuk coba lagi.`;
  return `Gagal, belum tercatat: ${rec.galat}. Klik Record SPH untuk coba lagi.`;
}
function sphGambarRecord() {
  const rec = sphLastRecord;
  const teks = rec ? sphTeksRecord(rec) : '';
  const gagal = !!(rec && !rec.proses && rec.galat);
  sphRecordStatusEl.textContent = teks ? `SPH ${rec.nomorSph}: ${teks}` : '';
  sphRecordStatusEl.dataset.state = gagal ? 'gagal' : 'ok';
  sphRecordStatusEl.hidden = !teks;
  recordSphStatus.textContent = teks;
  recordSphStatus.style.color = gagal ? 'var(--danger)' : 'var(--success)';
  recordSphSubmitBtn.disabled = !!rec?.proses;
  recordSphSubmitBtn.textContent = rec?.proses ? 'Menyimpan…' : rec?.diSheet ? 'Tutup' : rec?.tercatat ? 'Coba Sync ke Sheet Lagi' : 'Kirim ke Sheet';
  if (recordSphCancelBtn) {
    recordSphCancelBtn.hidden = !!rec?.diSheet;
    recordSphCancelBtn.textContent = rec?.tercatat || rec?.proses ? 'Tutup' : 'Batal';
  }
}
if (sphRecordBtn) sphRecordBtn.addEventListener('click', sphOpenRecordModal);
if (recordSphCancelBtn) recordSphCancelBtn.addEventListener('click', () => recordSphModal.classList.remove('show'));
if (recordSphModal) recordSphModal.addEventListener('click', (e) => { if (e.target === recordSphModal) recordSphModal.classList.remove('show'); });

// Tahap 1: Supabase (sph_records + sph_record_items) — fondasi wajib sukses.
//
// LINK KE SESI/KONVERSI (biar "SPH ini dari konversi mana" kejawab dari SQL,
// bukan nebak dari nama file/customer): currentSesiId sudah global (dideklarasi
// di konversian.js, di-load sebelum file ini via <script> classic — scope sama
// persis kayak SUPABASE_URL/SHEETS_PROXY_URL, lihat catatan di atas), tinggal
// dipakai. konversi_record_id-nya diambil dengan query "revisi terakhir untuk
// sesi ini", pola sama persis kayak pengecekan revisi di handleRecordSubmit()
// konversian.js — sengaja best-effort (try/catch, gak blocking): kalau sesi
// belum pernah di-Record saat SPH ini dibikin, konversi_record_id-nya null,
// bukan bikin seluruh proses Record SPH gagal.
async function sphGetLatestKonversiRecordId(sesiId) {
  if (!sesiId) return null;
  try {
    const res = await S.sesiFetch(`konversi_record?sesi_id=eq.${sesiId}&select=id,revisi&order=revisi.desc&limit=1`);
    if (!res.ok) return null;
    const rows = await res.json();
    return rows.length ? rows[0].id : null;
  } catch {
    return null;
  }
}

// Nomor revisi SPH per sesi — pola sama persis kayak revisi konversi_record
// (baris terakhir + 1), tapi tabelnya beda (sph_records). Sengaja terpisah dari
// revisi konversi_record karena satu sesi bisa Record Konversi sekali tapi
// generate+kirim SPH berkali-kali (revisi harga/nomor surat dsb tanpa
// clipboard-nya berubah).
async function sphGetNextRevisi(sesiId) {
  if (!sesiId) return 0;
  try {
    const res = await S.sesiFetch(`sph_records?sesi_id=eq.${sesiId}&select=revisi&order=revisi.desc&limit=1`);
    if (!res.ok) return 0;
    const rows = await res.json();
    return rows.length ? (rows[0].revisi || 0) + 1 : 0;
  } catch {
    return 0;
  }
}

// Susulkan rincian item untuk header yang sudah tersimpan. Cek dulu: respons yang hilang bukan berarti insert gagal.
async function sphSimpanItem(record, headerId) {
  if (!record.items || !record.items.length) return;
  const cek = await S.sesiFetch(`sph_record_items?sph_record_id=eq.${headerId}&select=sph_record_id&limit=1`);
  if (cek.ok && (await cek.json().catch(() => [])).length) return;
  const rows = record.items.map(i => ({
    sph_record_id: headerId,
    kode_produk: i.kode_produk,
    deskripsi: i.deskripsi,
    qty: i.qty,
    harga_satuan: i.harga_satuan,
    total: i.total
  }));
  const itemRes = await S.sesiFetch('sph_record_items', {
    method: 'POST',
    headers: { 'Prefer': 'return=minimal' },
    body: JSON.stringify(rows)
  });
  if (!itemRes.ok) {
    const errData = await itemRes.json().catch(() => ({}));
    throw new Error(errData.message || errData.hint || 'Header tersimpan, tapi detail item gagal (cek sph_record_items)');
  }
}

async function sphRecordToSupabase(record, ownerValue) {
  if (record.headerId !== undefined) { await sphSimpanItem(record, record.headerId); return record.headerId; }
  const sesiIdUntukSph = (typeof S.currentSesiId !== 'undefined') ? S.currentSesiId : null;
  // Record SPH = konversi ini sudah sampai ke customer -> pastikan ada konversi_record (auto-record.js) SEBELUM
  // dicari di bawah, biar SPH langsung ke-link ke Record-nya. Gagal = SPH tetap lanjut seperti biasa.
  if (S.autoRecordCurrent) { try { await S.autoRecordCurrent('sph', sphSnapshot || undefined); } catch { /* opsional */ } }
  const [konversiRecordId, revisiKe] = await Promise.all([
    sphGetLatestKonversiRecordId(sesiIdUntukSph),
    sphGetNextRevisi(sesiIdUntukSph)
  ]);

  const header = {
      no_sph: record.nomorSph,
      tanggal_surat: record.tanggalSurat,
      distributor: record.distributor,
      customer: record.customer,
      pic_sales: record.picSales,
      pic_owner: ownerValue,
      total_value: record.totalValue,
      nama_file: record.namaFile,
      status: 'Terkirim',
      sesi_id: sesiIdUntukSph,
      konversi_record_id: konversiRecordId,
      revisi: revisiKe
  };
  const gabungan = record.sesiGabungan || [];   // [{ id, nama, produk }]
  if (gabungan.length) header.sesi_gabungan = gabungan;
  const kirimHeader = () => S.sesiFetch('sph_records', {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify(header)
  });
  let headerRes = await kirimHeader();
  // Kolom sesi_gabungan opsional (migration belum dijalankan) -> simpan tanpa kolom itu.
  if (!headerRes.ok && header.sesi_gabungan) {
    const e = await headerRes.clone().json().catch(() => ({}));
    if (String(e.message || '').includes('sesi_gabungan')) { delete header.sesi_gabungan; headerRes = await kirimHeader(); }
  }
  if (!headerRes.ok) {
    const errData = await headerRes.json().catch(() => ({}));
    throw new Error(errData.message || errData.hint || 'Gagal menyimpan header sph_records');
  }
  const headerRows = await headerRes.json();
  const headerRow = Array.isArray(headerRows) ? headerRows[0] : headerRows;
  if (!headerRow || headerRow.id === undefined) throw new Error('Insert sph_records tidak mengembalikan id.');

  record.headerId = headerRow.id;
  await sphSimpanItem(record, headerRow.id);
  // Auto-tag sesi jadi "Jadi SPH" begitu SPH-nya tersimpan. Filter hasil_order=is.null =
  // cuma nimpa yang masih "Menunggu feedback sales", jadi status yang sudah dipilih manual
  // (jadi_sph / klik_ekat) gak pernah diturunin. Best-effort: gagal tag jangan ngegagalin SPH.
  if (sesiIdUntukSph) {
    try {
      const semuaSesi = [sesiIdUntukSph, ...gabungan.map((g) => g.id)].map(encodeURIComponent).join(',');
      await S.sesiFetch(`${S.SESI_TABLE}?id=in.(${semuaSesi})&hasil_order=is.null`, {
        method: 'PATCH',
        body: JSON.stringify({ hasil_order: 'jadi_sph' })
      });
    } catch (e) { console.warn('Auto-tag jadi_sph gagal:', e); }
  }
  return headerRow.id;
}

recordSphSubmitBtn.addEventListener('click', async () => {
  const rec = sphLastRecord;
  if (rec?.diSheet) { recordSphModal.classList.remove('show'); return; }
  if (!rec || rec.proses) return;
  const ownerValue = (typeof S.inpMarsup !== 'undefined' && S.inpMarsup.value.trim()) || '';
  if (!ownerValue) {
    recordSphStatus.textContent = 'Isi dulu "PIC Marsup" di panel Clipboard.';
    recordSphStatus.style.color = 'var(--danger)';
    return;
  }

  rec.linkFile = rsphLink.value.trim();
  rec.proses = true;
  rec.galat = '';
  // SPH bisa sudah di-generate ulang selagi menunggu: hasil lama jangan menimpa tampilan SPH baru.
  const gambar = () => { if (rec === sphLastRecord) sphGambarRecord(); };
  gambar();

  // ---- Tahap 1: Supabase (dilewati kalau sudah tercatat, supaya "Coba Sync" tidak bikin SPH dobel) ----
  if (!rec.tercatat) {
    try {
      await sphRecordToSupabase(rec, ownerValue);
      rec.tercatat = true;
      gambar();
    } catch (err) {
      rec.galat = err.message;
      rec.proses = false;
      gambar();
      return;
    }
  }

  // ---- Tahap 2: Google Sheet (mirror) ----
  const sheetPayload = {
    no_sph: rec.nomorSph,
    distributor: rec.distributor,
    tanggal_surat: rec.tanggalSurat,
    customer: rec.customer,
    pic_sales: rec.picSales,
    detail_penawaran: rec.detailPenawaran,
    total_value: rec.totalValue,
    nama_file: rec.namaFile,
    tanggal_file: rec.tanggalFile,
    pic_owner: ownerValue,
    link_file: rec.linkFile,
    controller: ''
  };
  try {
    // SECURITY FIX 2026-08-14: lewat proxy + wajib token user login, bukan
    // manggil Apps Script langsung tanpa proteksi. getFreshToken() &
    // ANON_KEY dari konversian.js (satu scope global, sudah dimuat duluan).
    const uploadToken = await S.getFreshToken();
    if (!uploadToken || uploadToken === S.ANON_KEY) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
    const res = await fetch(S.SHEETS_PROXY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + uploadToken
      },
      body: JSON.stringify({ target: 'sph', data: sheetPayload })
    });
    if (res.status === 401) { S.showGate('Sesi kamu habis, silakan masuk lagi.'); throw new Error('Sesi login habis.'); }
    // Sama dengan Record Konversi (index.js): Apps Script kadang balikin HTML walau barisnya SUDAH masuk.
    const rawText = await res.text();
    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      throw new Error(
        (/^\s*<(!doctype|html)/i.test(rawText)
          ? 'Apps Script balikin halaman HTML, bukan JSON (cek Apps Script > Executions).'
          : 'Respons Apps Script gak valid: ' + rawText.slice(0, 120))
        + ' PENTING: baris ini kemungkinan SUDAH masuk ke Sheet — cek Sheet dulu sebelum coba lagi, biar gak ke-duplikat.'
      );
    }
    if (!result.ok) throw new Error(result.error || 'Gagal menyimpan ke sheet');
    rec.diSheet = true;
  } catch (err) {
    // Sheet gagal bukan berarti semuanya gagal — data udah aman di Supabase.
    rec.galat = err.message;
  }
  rec.proses = false;
  gambar();
});

function sphPrefillFromSession() {
  if (!sphTanggalInput.value) sphTanggalInput.value = new Date().toISOString().slice(0, 10);
  // Cuma auto-isi kalau kolomnya masih kosong, biar gak nimpa yang udah diketik manual.
  if (!sphRsInput.value && typeof S.inpRs !== 'undefined' && S.inpRs.value) sphRsInput.value = S.inpRs.value;
  if (!sphSalesInput.value && typeof S.inpSales !== 'undefined' && S.inpSales.value) sphSalesInput.value = S.inpSales.value;
  sphItemCountEl.textContent = String(S.clipboard.length);
}

// FIX "isian SPH nyangkut di info SPH terakhir yang dibuat": sphPrefillFromSession()
// di atas SENGAJA cuma ngisi field yang MASIH KOSONG (biar gak nimpa ketikan manual
// user SELAMA masih di sesi yang sama) — tapi itu artinya begitu field udah keisi
// sekali, nilainya nempel SELAMANYA lintas sesi, walau sesi/RS/clipboard-nya udah
// beda total. Dipanggil dari resetChecklistUI() (titik pusat "sesi ganti") di
// konversian.js, SEBELUM sphPrefillFromSession jalan lagi pas tab SPH dibuka —
// jadi field kosong lagi dan keisi FRESH dari sesi yang baru dibuka.
// Sumber produk berubah -> PDF/Word/Record lama sudah tidak mewakili isinya.
S.gabungOnUbah = () => {
    sphLastRecord = null;
    sphGambarRecord();
    for (const n of [sphRecordBtn, sphDownloadLink, sphDownloadLinkDocx, sphPreviewFrame]) if (n) n.style.display = 'none';
    if (sphPreviewFrame) sphPreviewFrame.src = '';
    if (sphPreviewEmpty) sphPreviewEmpty.style.display = '';
    sphStatusEl.textContent = 'Isi SPH berubah. Generate ulang.';
};

window.sphFlow = {
  reset() {
    sphTanggalInput.value = '';
    sphRsInput.value = '';
    sphSalesInput.value = '';
    if (sphNomorInput) sphNomorInput.value = ''; // nomor SPH sesi lama gak relevan lagi
    sphLastRecord = null;
    sphGambarRecord();
    if (sphValidationEl) sphValidationEl.style.display = 'none';
    if (sphStatusEl) sphStatusEl.textContent = '';
    if (sphPreviewFrame) { sphPreviewFrame.src = ''; sphPreviewFrame.style.display = 'none'; }
    if (sphPreviewEmpty) sphPreviewEmpty.style.display = '';
    if (sphDownloadLink) sphDownloadLink.style.display = 'none';
    if (sphDownloadLinkDocx) sphDownloadLinkDocx.style.display = 'none';
    S.gabung.reset();
  }
};

// Dipanggil dari switchClipTab() di konversian.js pas tab "Buat SPH" diklik.
window.onSphTabOpen = function () {
  if (!sphInitialized) {
    sphInitialized = true;
    sphApplyCompanyProfile('smy');
  }
  sphPrefillFromSession();
  S.gabung.render();
  S.gabung.buka();
};

// ===== LAYOUT PDF (diadaptasi dari generatesph.html) =====
function sphGetFooterLayout() {
  if (!sphFooterAsset) return { h: 0, bottom: SPH_PAGE_H - 14 };
  const w = SPH_PAGE_W;
  const h = (sphFooterAsset.h / sphFooterAsset.w) * w;
  return { h, bottom: SPH_PAGE_H - h - 4, w };
}
function sphDrawFooter(doc) {
  if (!sphFooterAsset) return;
  const { h } = sphGetFooterLayout();
  try { doc.addImage(sphFooterAsset.dataUrl, 'PNG', 0, SPH_PAGE_H - h, SPH_PAGE_W, h); } catch (e) { sphDrawFailed.push('Footer'); console.error('[SPH] gagal gambar footer', e); }
}
function sphDrawHeader(doc, yTop) {
  if (!sphHeaderAsset) return 0;
  const company = SPH_COMPANIES[sphCurrentCompany];
  const headerW = company.headerWidthMm || 45;
  const headerH = (sphHeaderAsset.h / sphHeaderAsset.w) * headerW;
  try { doc.addImage(sphHeaderAsset.dataUrl, 'PNG', SPH_MARGIN_X, yTop, headerW, headerH); } catch (e) { sphDrawFailed.push('Kop Surat'); console.error('[SPH] gagal gambar kop surat', e); }
  return headerH;
}
function sphAddPageWithFooter(doc) {
  doc.addPage();
  sphDrawFooter(doc);
  const headerH = sphDrawHeader(doc, SPH_MARGIN_TOP);
  // Jarak logo->konten disamain 8mm (dulu 6mm, kerasa mepet/sumpek dibanding
  // halaman pertama yg jaraknya 8mm lewat Math.max(headerH,8)+6 di sphGenerate()
  // — sekarang dua-duanya sama-sama +8 biar konsisten di semua halaman).
  return SPH_MARGIN_TOP + (headerH ? headerH + 8 : 0);
}

function sphValidate() {
  const errs = [];
  if (!S.clipboard.length) errs.push('Belum ada produk di Clipboard.');
  if (!sphNomorInput.value.trim()) errs.push('Nomor SPH wajib diisi.');
  if (!sphRsInput.value.trim()) errs.push('Nama RS / Instansi wajib diisi.');
  return errs;
}

// ===== LAMPIRAN — HELPER GAMBAR =====
// Disalin & disesuaikan (prefix SPH_/sph) dari generatesph.html, biar hasil
// akhirnya konsisten: dimensi asli dipakai buat jaga aspect ratio pas
// ditempel ke sel tabel/halaman penuh, dan tiap gambar dikompres dulu ke
// resolusi cetak (~150dpi di ukuran tampil) sebelum di-addImage, biar PDF
// gak bengkak walau sumbernya foto/scan resolusi tinggi.
function sphGetImageDimensions(dataUrl) {
  return new Promise(resolve => {
    if (!dataUrl) { resolve({ w: 1, h: 1 }); return; }
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => resolve({ w: 1, h: 1 });
    img.src = dataUrl;
  });
}
function sphCompressImageForPdf(dataUrl, dispWmm, dispHmm, dpi = 150, quality = 0.82) {
  return new Promise(resolve => {
    if (!dataUrl) { resolve(dataUrl); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const targetW = Math.max(1, Math.round((dispWmm / 25.4) * dpi));
        const targetH = Math.max(1, Math.round((dispHmm / 25.4) * dpi));
        const w = Math.min(img.naturalWidth || targetW, targetW);
        const h = Math.min(img.naturalHeight || targetH, targetH);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (e) { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Ambil 1 thumbnail per kode_produk UNIK, background-nya udah ditransparanin
// lewat removeBackground() — fungsi GLOBAL yang sama persis dipakai Export ke
// Excel (konversian.js) — biar tampilannya konsisten sama lampiran versi
// Excel, dan produk yang sama (muncul di beberapa set/baris) cuma di-fetch
// sekali.
async function sphFetchThumbForKodes(kodeAsliByKode, onProgress) {
  const kodes = [...kodeAsliByKode.keys()];
  const map = {};
  let done = 0;
  await Promise.all(kodes.map(async (kode) => {
    const raw = await S.fetchImageBase64(kodeAsliByKode.get(kode), kode);
    if (raw) {
      const clean = await S.removeBackground(raw);
      map[kode] = 'data:image/png;base64,' + clean;
    }
    done++;
    if (onProgress) onProgress(done, kodes.length);
  }));
  return map;
}

// Lebar teks TEBAL — dipakai DOCX buat garis aksen judul lampiran (PDF mengukur lebar judul
// SETELAH balik ke font normal, jadi garisnya sedikit lebih pendek dari teks tebalnya).
function sphBoldWidth(doc, text) {
  doc.setFont('helvetica', 'bold');
  const w = doc.getTextWidth(text);
  doc.setFont('helvetica', 'normal');
  return w;
}

// ===== LAMPIRAN — TABEL ITEM + THUMBNAIL =====
// Dipakai utk lampiran per-SET (rincian instrumen satuan di dalam 1 set) dan
// lampiran ITEM SATUAN (1 tabel gabungan). Layout-nya SAMA PERSIS kayak
// halaman "LAMPIRAN <SET>" di generatesph.html: kolom NO/KODE/DESKRIPSI/QTY/
// GAMBAR, baris TOTAL qty di akhir, auto pindah halaman (header/footer
// perusahaan tetap ikut) kalau baris berikutnya gak muat.
async function sphDrawLampiranTablePage(doc, title, tableItems, safeBottom) {
  const lWidths = [10, 30, 80, 14, 40];
  const lHeaders = ['NO', 'KODE', 'DESKRIPSI', 'QTY', 'GAMBAR'];
  const tableW = lWidths.reduce((a, b) => a + b, 0);

  function drawLampHeader(yy) {
    doc.setFillColor(...SPH_BRAND);
    doc.setDrawColor(...SPH_BORDER_COLOR);
    doc.setLineWidth(SPH_BORDER_WIDTH);
    doc.rect(SPH_MARGIN_X, yy, tableW, 8.5, 'FD');
    let hx = SPH_MARGIN_X;
    for (let ci = 0; ci < lWidths.length - 1; ci++) { hx += lWidths[ci]; doc.line(hx, yy, hx, yy + 8.5); }
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(SPH_FONT_SIZE);
    let x = SPH_MARGIN_X;
    lHeaders.forEach((h, i) => { doc.text(h, x + 1.5, yy + 5.8); x += lWidths[i]; });
    doc.setTextColor(17, 24, 39);
    return yy + 8.5;
  }

  const rowsModel = []; // dicatat buat versi .docx (lihat sphBuildDocxBlob) — gak mempengaruhi PDF
  let ly = sphAddPageWithFooter(doc);
  doc.setFontSize(SPH_FONT_SIZE);
  doc.setFont('helvetica', 'bold');
  doc.text(title.toUpperCase(), SPH_PAGE_W / 2, ly, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  // Garis aksen tipis warna brand di bawah judul lampiran — biar section title
  // gak cuma teks polos ngambang, kesannya lebih "didesain" dikit (rapi).
  ly += 3;
  const titleW = doc.getTextWidth(title.toUpperCase());
  doc.setDrawColor(...SPH_BRAND);
  doc.setLineWidth(0.5);
  doc.line(SPH_PAGE_W / 2 - titleW / 2, ly, SPH_PAGE_W / 2 + titleW / 2, ly);
  ly += 6;
  ly = drawLampHeader(ly);

  for (let idx = 0; idx < tableItems.length; idx++) {
    const item = tableItems[idx];
    const descLines = doc.splitTextToSize(item.deskripsi || '-', lWidths[2] - 3);
    const kodeLines = doc.splitTextToSize(item.kode_produk || '-', lWidths[1] - 3);
    const imgBoxH = 26;
    const rowH = Math.max(imgBoxH + 2, descLines.length * 5 + 3, kodeLines.length * 5 + 3);
    const rowModel = { no: item.no ?? idx + 1, kode_produk: item.kode_produk || '-', deskripsi: item.deskripsi || '-', qty: item.qty ?? 1, rowH, img: null };
    rowsModel.push(rowModel);

    if (ly + rowH > safeBottom) {
      ly = sphAddPageWithFooter(doc);
      ly = drawLampHeader(ly);
    }
    if (idx % 2 === 0) { doc.setFillColor(...SPH_ZEBRA_COLOR); doc.rect(SPH_MARGIN_X, ly, tableW, rowH, 'F'); }
    doc.setDrawColor(...SPH_BORDER_COLOR);
    doc.setLineWidth(SPH_BORDER_WIDTH);
    doc.rect(SPH_MARGIN_X, ly, tableW, rowH, 'S');
    let lgx = SPH_MARGIN_X;
    for (let ci = 0; ci < lWidths.length - 1; ci++) { lgx += lWidths[ci]; doc.line(lgx, ly, lgx, ly + rowH); }

    doc.setFontSize(SPH_FONT_SIZE);

    // Sama kayak tabel utama SPH: ditulis per-baris biar urutan teks di PDF
    // ikut urutan baca tabel, bukan keblok per kolom pas dicopas.
    // BUGFIX (24 Agustus 2026): sama persis kayak fix di tabel utama SPH
    // (sphGenerate() di atas) — doc.getLineHeight() balikin points, bukan mm,
    // kudu dibagi doc.internal.scaleFactor.
    const lLineH = doc.getLineHeight() / doc.internal.scaleFactor;
    const lLineCount = Math.max(kodeLines.length, descLines.length, 1);
    for (let li = 0; li < lLineCount; li++) {
      const lly = ly + 5.2 + li * lLineH;
      let lx = SPH_MARGIN_X;
      if (li === 0) doc.text(String(item.no ?? idx + 1), lx + 1.5, lly);
      lx += lWidths[0];
      if (kodeLines[li] !== undefined) doc.text(kodeLines[li], lx + 1.5, lly);
      lx += lWidths[1];
      if (descLines[li] !== undefined) doc.text(descLines[li], lx + 1.5, lly);
      lx += lWidths[2];
      if (li === 0) doc.text(String(item.qty ?? 1), lx + lWidths[3] / 2, lly, { align: 'center' });
    }
    let x = SPH_MARGIN_X + lWidths[0] + lWidths[1] + lWidths[2] + lWidths[3];

    if (item.gambar) {
      try {
        const maxW = lWidths[4] - 4, maxH = imgBoxH - 2;
        let w = maxW, h = (item.gambarH / item.gambarW) * w;
        if (h > maxH) { h = maxH; w = (item.gambarW / item.gambarH) * h; }
        const imgX = x + (lWidths[4] - w) / 2;
        const imgY = ly + (rowH - h) / 2;
        const compressed = await sphCompressImageForPdf(item.gambar, w, h);
        doc.addImage(compressed, 'JPEG', imgX, imgY, w, h);
        rowModel.img = { dataUrl: compressed, w, h };
      } catch (e) { /* satu gambar gagal ditempel gak boleh gagalin seluruh lampiran */ }
    } else {
      doc.setFontSize(SPH_FONT_SIZE);
      doc.setTextColor(156, 163, 175);
      doc.text('Tidak ada gambar', x + lWidths[4] / 2, ly + rowH / 2 + 1, { align: 'center' });
      doc.setTextColor(17, 24, 39);
    }
    ly += rowH;
  }

  let totalOrphan = false; // sama dgn tabel utama: TOTAL sendirian di halaman baru = tanpa header kolom
  if (ly + 8.5 > safeBottom) { ly = sphAddPageWithFooter(doc); totalOrphan = true; }
  doc.setFillColor(...SPH_BRAND);
  doc.setDrawColor(...SPH_BORDER_COLOR);
  doc.setLineWidth(SPH_BORDER_WIDTH);
  doc.rect(SPH_MARGIN_X, ly, tableW, 8.5, 'FD');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(SPH_FONT_SIZE);
  doc.text('TOTAL', SPH_MARGIN_X + lWidths[0] + lWidths[1] + lWidths[2] - 1.5, ly + 5.8, { align: 'right' });
  const totalQty = tableItems.reduce((s, i) => s + (i.qty || 0), 0);
  doc.text(String(totalQty), SPH_MARGIN_X + lWidths[0] + lWidths[1] + lWidths[2] + lWidths[3] / 2, ly + 5.8, { align: 'center' });
  doc.setTextColor(17, 24, 39);
  return { kind: 'table', title: title.toUpperCase(), titleW: sphBoldWidth(doc, title.toUpperCase()), rows: rowsModel, totalQty, totalOrphan };
}

// ===== LAMPIRAN — HALAMAN PENUH (brosur PDF) =====
// SAMA PERSIS kayak lampiranUnits di generatesph.html: 1 halaman PDF brosur
// = 1 halaman penuh di dokumen SPH (bukan baris tabel). Dipakai utk item
// apa pun (set/satuan/unit) yang lampiran PDF-nya udah ter-upload/ter-set
// lewat modal "Lampiran Produk" — bukan cuma tipe UNIT, sesuai fitur
// drag&drop lampiran yang berlaku universal per kode_produk.
async function sphDrawLampiranUnitPages(doc, title, pages, safeBottom) {
  const tableW = SPH_PAGE_W - SPH_MARGIN_X * 2;
  const pagesModel = []; // dicatat buat versi .docx — gak mempengaruhi PDF
  for (let idx = 0; idx < pages.length; idx++) {
    const pg = pages[idx];
    let ly = sphAddPageWithFooter(doc);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(SPH_FONT_SIZE);
    doc.text(`LAMPIRAN — ${title}`, SPH_PAGE_W / 2, ly, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    ly += 3;
    const fullTitleW = doc.getTextWidth(`LAMPIRAN — ${title}`);
    doc.setDrawColor(...SPH_BRAND);
    doc.setLineWidth(0.5);
    doc.line(SPH_PAGE_W / 2 - fullTitleW / 2, ly, SPH_PAGE_W / 2 + fullTitleW / 2, ly);
    ly += 6;

    const availW = tableW;
    const availH = Math.max(20, safeBottom - ly);
    let w = availW, h = (pg.height / pg.width) * w;
    if (h > availH) { h = availH; w = (pg.width / pg.height) * h; }
    const imgX = SPH_MARGIN_X + (availW - w) / 2;
    const imgY = ly + (availH - h) / 2;
    const pgModel = { availH, img: null };
    pagesModel.push(pgModel);
    try {
      const dataUrl = 'data:image/jpeg;base64,' + pg.base64;
      const compressed = await sphCompressImageForPdf(dataUrl, w, h);
      doc.addImage(compressed, 'JPEG', imgX, imgY, w, h);
      pgModel.img = { dataUrl: compressed, w, h };
    } catch (e) { /* halaman brosur rusak, lanjut ke halaman berikutnya */ }
  }
  return { kind: 'pages', title: `LAMPIRAN — ${title}`, titleW: sphBoldWidth(doc, `LAMPIRAN — ${title}`), pages: pagesModel };
}

// ===== GENERATE =====
// ===== EXPORT .DOCX — REPLIKA 1:1 DARI PDF =====
// PDF tetap dokumen resmi buat kirim ke customer; .docx ini versi yang BISA DIEDIT
// dengan tampilan sama persis: kop surat, footer, surat pengantar, tabel (lebar
// kolom, tinggi baris, warna, zebra, garis grid), blok tanda tangan, dan semua
// LAMPIRAN (rincian set, item satuan + thumbnail, brosur full-page).
//
// KENAPA BISA 1:1: builder ini TIDAK menghitung ulang layout sendiri. Semua angka
// (lebar kolom mm, tinggi tiap baris, jumlah baris teks, dimensi gambar, ukuran
// logo/TTD/footer) diambil dari "model layout" yang dicatat sphGenerate() saat
// jsPDF menggambar — jadi kalau PDF-nya berubah, DOCX otomatis ikut.
//
// Prinsip pemetaan jsPDF (koordinat absolut mm) → Word (alur dokumen):
//  • Font Arial 11pt = metrik identik dgn Helvetica jsPDF → pemotongan baris sama.
//  • Teks di PDF digambar per BASELINE; di Word dikontrol lewat spacing before/after
//    paragraf (single line = 12.65pt = persis lineHeight jsPDF). SPH_BASE_OFF_MM =
//    jarak atas-kotak-baris → baseline.
//  • Kop surat & footer = gambar FLOATING relatif ke HALAMAN (posisi mm sama dgn PDF),
//    di header/footer section → muncul di tiap halaman seperti di PDF.
//  • Halaman pertama beda dgn halaman lanjutan (titlePage): halaman lanjutan dapat
//    "spacer" di header supaya isi turun ke bawah kop, seperti sphAddPageWithFooter().
//  • Tiap LAMPIRAN = 1 section sendiri (mulai halaman baru, seperti PDF); tiap halaman
//    brosur = 1 section supaya judulnya selalu persis di posisi yg sama.
//  • Tabel pakai <w:tbl> asli (bukan gambar) → tetap bisa dicopas rapi ke Excel/Sheets.
const SPH_MM_TW = 1440 / 25.4;                          // twips per mm
const sphTw = (mm) => Math.round(mm * SPH_MM_TW);
const sphEmu = (mm) => Math.round(mm * 36000);
const sphPx = (mm) => (mm / 25.4) * 96;                // docx-js: ukuran gambar dalam px @96dpi
const sphHex = (rgb) => rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const SPH_LINE_MM = (SPH_FONT_SIZE * 1.15 * 25.4) / 72; // tinggi 1 baris = lineHeight jsPDF (4.46mm)
const SPH_BASE_OFF_MM = 3.55;                           // atas kotak baris → baseline (Arial 11pt)
const SPH_TEXT_RGB = [17, 24, 39];                      // warna teks setelah tabel (sama dgn PDF)
const SPH_DOCX_FONT = 'Arial';
const SPH_DOCX_HEADER_DIST_MM = 4;                      // header/footer cuma wadah gambar floating
const SPH_DOCX_FOOTER_DIST_MM = 2;
const SPH_DOCX_PAGE_W_TW = 11906, SPH_DOCX_PAGE_H_TW = 16838; // A4

// dataURL (atau path same-origin kalau canvas ke-taint di file://) → bytes buat ImageRun.
async function sphImageSrcToBytes(src) {
  if (/^data:/i.test(src)) {
    const comma = src.indexOf(',');
    const bin = atob(src.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, type: /jpe?g/i.test(src.slice(0, comma)) ? 'jpg' : 'png' };
  }
  const res = await fetch(src);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return { bytes: new Uint8Array(await res.arrayBuffer()), type: /\.jpe?g(\?|$)/i.test(src) ? 'jpg' : 'png' };
}

async function sphBuildDocxBlob(m) {
  const {
    Document, Packer, Table, TableRow, TableCell, Paragraph, TextRun, ImageRun, ExternalHyperlink, Header, Footer, Tab,
    WidthType, AlignmentType, VerticalAlign, BorderStyle, ShadingType, HeightRule, TableLayoutType, LevelFormat,
    SectionType, TabStopType, LineRuleType, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom, TextWrappingType
  } = window.docx;

  const L = SPH_LINE_MM, BO = SPH_BASE_OFF_MM;
  const contentMm = SPH_PAGE_W - SPH_MARGIN_X * 2;                 // 174mm
  const contentTw = SPH_DOCX_PAGE_W_TW - 2 * sphTw(SPH_MARGIN_X);
  const FONT = { ascii: SPH_DOCX_FONT, hAnsi: SPH_DOCX_FONT, cs: SPH_DOCX_FONT, eastAsia: SPH_DOCX_FONT };
  const SZ = SPH_FONT_SIZE * 2;
  const C_BRAND = sphHex(SPH_BRAND), C_BORDER = sphHex(SPH_BORDER_COLOR), C_ZEBRA = sphHex(SPH_ZEBRA_COLOR);
  const C_TEXT = sphHex(SPH_TEXT_RGB), C_LINK = sphHex(SPH_LINK_COLOR), C_MUTED = '9CA3AF';
  const warnings = [];

  // ---- aset (logo/footer/TTD) → bytes ----
  async function loadAsset(asset, label) {
    if (!asset) return null;
    try { return await sphImageSrcToBytes(asset.dataUrl); }
    catch (e) { console.error('[SPH-DOCX] gagal baca ' + label, e); warnings.push(label); return null; }
  }
  const [hdrImg, ftrImg, ttdImg] = await Promise.all([
    loadAsset(m.headerAsset, 'Kop Surat'), loadAsset(m.footerAsset, 'Footer'), loadAsset(m.ttdAsset, 'Tanda Tangan')
  ]);
  // gambar lampiran (thumbnail & halaman brosur) — SAMA persis dgn yang ditempel ke PDF (sudah dikompres)
  for (const lp of (m.lampiran || [])) {
    for (const it of (lp.kind === 'table' ? lp.rows : lp.pages)) {
      if (!it.img) continue;
      try { it.imgBytes = await sphImageSrcToBytes(it.img.dataUrl); }
      catch (e) { console.error('[SPH-DOCX] gagal baca gambar lampiran', e); warnings.push('Gambar lampiran'); }
    }
  }

  // ---- helper dasar ----
  const run = (text, o = {}) => new TextRun({ text, font: FONT, size: o.size || SZ, bold: o.bold || undefined, color: o.color || C_TEXT, break: o.break });
  const para = (children, o = {}) => new Paragraph({
    children,
    alignment: o.align,
    spacing: { before: sphTw(o.before || 0), after: sphTw(o.after || 0) },
    keepNext: o.keepNext || undefined, keepLines: o.keepLines || undefined,
    indent: o.indent, tabStops: o.tabStops, border: o.border, numbering: o.numbering,
    style: o.style,
  });
  const gap = (baselineToBaselineMm) => baselineToBaselineMm - L;   // spacing-after utk jarak baseline→baseline

  const B = { style: BorderStyle.SINGLE, size: 4, color: C_BORDER };
  const NB = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const GRID = { top: B, bottom: B, left: B, right: B };
  const TBL_BORDERS = { top: B, bottom: B, left: B, right: B, insideHorizontal: B, insideVertical: B };
  const PAD_TW = sphTw(1.5);                                          // padding teks sel = 1.5mm (sama dgn x+1.5 di PDF)
  const cell = (w, children, o = {}) => new TableCell({
    width: { size: w, type: WidthType.DXA },
    columnSpan: o.span || undefined,
    rowSpan: o.rowSpan || undefined,
    verticalAlign: o.vAlign || VerticalAlign.TOP,
    margins: { top: sphTw(o.mTop === undefined ? 5.2 - BO : o.mTop), bottom: sphTw(o.mBottom || 0), left: o.padTw === undefined ? PAD_TW : o.padTw, right: o.padTw === undefined ? PAD_TW : o.padTw },
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
    borders: o.borders || GRID,
    children,
  });
  const row = (h, cells, o = {}) => new TableRow({
    height: { value: sphTw(h), rule: HeightRule.ATLEAST }, cantSplit: true, tableHeader: o.header || undefined, children: cells,
  });
  const colTw = (mm) => { const tw = mm.map(sphTw); tw[tw.length - 1] += contentTw - tw.reduce((a, b) => a + b, 0); return tw; };
  const mkTable = (cols, rows) => new Table({
    width: { size: contentTw, type: WidthType.DXA }, columnWidths: cols, layout: TableLayoutType.FIXED, borders: TBL_BORDERS, rows,
  });
  const HDR_TOP = 5.8 - BO;                                           // baseline teks header/total bar = 5.8mm dari atas bar
  const hdrCell = (w, text, o = {}) => cell(w, [para([run(text, { color: 'FFFFFF', size: o.size })], { align: o.align, keepNext: o.keepNext })], { fill: C_BRAND, mTop: HDR_TOP, ...o });
  const inlineImg = (img, wMm, hMm) => new ImageRun({ data: img.bytes, type: img.type, transformation: { width: sphPx(wMm), height: sphPx(hMm) } });
  const floatImg = (img, xMm, yMm, wMm, hMm) => new ImageRun({
    data: img.bytes, type: img.type, transformation: { width: sphPx(wMm), height: sphPx(hMm) },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: sphEmu(xMm) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: sphEmu(yMm) },
      behindDocument: true, allowOverlap: true, lockAnchor: true, wrap: { type: TextWrappingType.NONE },
    },
  });
  const IMG_STYLE = 'SphImg';                                          // paragraph style font 1pt → baris berisi gambar inline = tinggi gambar (tanpa descent font 11pt)

  // ---- geometri halaman (sama dgn PDF) ----
  const hasHdr = !!(hdrImg && m.headerH);
  const contStart = SPH_MARGIN_TOP + (m.headerH ? m.headerH + 8 : 0);          // awal konten halaman lanjutan (sphAddPageWithFooter)
  const firstBaseline = SPH_MARGIN_TOP + Math.max(m.headerH, 8) + 8;           // baseline tanggal di halaman 1
  const bottomMm = SPH_PAGE_H - m.safeBottom;
  const mkHeader = (spacerMm) => new Header({ children: [new Paragraph({
    spacing: { before: 0, after: 0, line: Math.max(20, sphTw(spacerMm)), lineRule: LineRuleType.EXACT },
    children: hasHdr ? [floatImg(hdrImg, SPH_MARGIN_X, SPH_MARGIN_TOP, m.headerW, m.headerH)] : [],
  })] });
  const mkFooter = () => new Footer({ children: [new Paragraph({
    spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
    children: (ftrImg && m.footerH) ? [floatImg(ftrImg, 0, SPH_PAGE_H - m.footerH, SPH_PAGE_W, m.footerH)] : [],
  })] });
  // topBaselineMm = posisi baseline baris pertama di halaman PERTAMA section; halaman lanjutan
  // dapat spacer di header supaya konten mulai di contStart (persis sphAddPageWithFooter).
  const section = (topBaselineMm, children) => ({
    properties: {
      type: SectionType.NEXT_PAGE, titlePage: true,
      page: {
        size: { width: SPH_DOCX_PAGE_W_TW, height: SPH_DOCX_PAGE_H_TW },
        margin: { top: sphTw(topBaselineMm - BO), bottom: sphTw(bottomMm), left: sphTw(SPH_MARGIN_X), right: sphTw(SPH_MARGIN_X), header: sphTw(SPH_DOCX_HEADER_DIST_MM), footer: sphTw(SPH_DOCX_FOOTER_DIST_MM) },
      },
    },
    headers: { first: mkHeader(0), default: mkHeader(contStart - SPH_DOCX_HEADER_DIST_MM) },
    footers: { first: mkFooter(), default: mkFooter() },
    children,
  });

  // =========================================================
  // SURAT PENGANTAR + TABEL RINGKASAN
  // =========================================================
  const blk = (t, afterMm, o = {}) => para([run(t, { color: '000000' })], { after: afterMm, ...o });  // teks sebelum tabel = hitam (default jsPDF)
  const tabbed = (label, value, afterMm) => para(
    [new TextRun({ children: [label, new Tab(), value], font: FONT, size: SZ, color: '000000' })],
    { after: afterMm, tabStops: [{ type: TabStopType.LEFT, position: sphTw(22) }] });

  // Penyangga 1pt antara dua tabel (kalau gak, Word menggabung tabel yg bersebelahan jadi satu).
  const sepPara = (before = 0) => new Paragraph({ spacing: { before: sphTw(before), after: 0, line: 20, lineRule: LineRuleType.EXACT }, children: [] });
  const ALIGN = { c: AlignmentType.CENTER, r: AlignmentType.RIGHT };
  const ringkasan = m.tables.flatMap((t, ti) => {
    const cols = colTw(t.widths);
    const sum = (a, b) => cols.slice(a, b).reduce((x, y) => x + y, 0);
    const rows = t.headers ? [row(8.5, t.headers.map((h, i) => hdrCell(cols[i], h, { keepNext: t.utuh, size: t.size && t.size * 2 })), { header: true })] : [];
    const size = t.size && t.size * 2; // half-point
    let grupKe = -1;
    t.rows.forEach((r, idx) => {
      if (!t.gabung || r.span) grupKe++;
      const fill = grupKe % 2 === 0 ? C_ZEBRA : undefined;
      const menyambung = t.utuh || (t.gabung && t.rows[idx + 1]?.span === 0); // satu grup diusahakan sehalaman
      const baris = (teks) => String(teks).split('\n').map((s, n) => run(s, { size, break: n ? 1 : undefined }));
      rows.push(row(t.rowHeights[idx], t.aligns.map((al, i) => {
        if (t.gabung && i < 2 && !r.span) return null; // ditutup rowSpan baris pertama grup
        if (al !== 'link') return cell(cols[i], [para(baris(r.cells[i]), { align: ALIGN[al], keepNext: menyambung })], { fill, rowSpan: t.gabung && i < 2 ? r.span : undefined });
        // Link biru tanpa garis bawah (sama dgn textWithLink di PDF); padding 0 supaya tetap 1 baris.
        const link = r.link
          ? para([new ExternalHyperlink({ link: r.link, children: [new TextRun({ text: t.linkText, font: FONT, size: size || SZ, color: C_LINK })] })], { align: AlignmentType.CENTER, keepNext: menyambung })
          : para([run('-', { color: C_MUTED, size })], { align: AlignmentType.CENTER, keepNext: menyambung });
        return cell(cols[i], [link], { fill, padTw: 0 });
      }).filter(Boolean)));
    });
    // Bar total = 1 bar penuh tanpa garis kolom di dalamnya (sama dgn rect 'FD' di PDF).
    let barRow = null;
    if (t.bar) {
      const { label, nilai, split, end } = t.bar;
      const ekor = end < cols.length;
      const cells = [
        hdrCell(sum(0, split), label, { span: split, align: AlignmentType.RIGHT, borders: { top: B, bottom: B, left: B, right: NB } }),
        hdrCell(sum(split, end), nilai, { span: end - split, align: AlignmentType.RIGHT, borders: { top: B, bottom: B, left: NB, right: ekor ? NB : B } }),
      ];
      if (ekor) cells.push(hdrCell(sum(end), '', { span: cols.length - end, borders: { top: B, bottom: B, left: NB, right: B } }));
      barRow = row(8.5, cells);
      if (!t.barOrphan) rows.push(barRow);
    }
    const judul = t.judul
      ? [new Paragraph({ children: [run(t.judul, { bold: true, color: '000000' })], keepNext: true, pageBreakBefore: !!t.newPage, spacing: { before: ti && !t.newPage ? sphTw(6) : 0, after: sphTw(7 - L) } })]
      : (ti ? [sepPara(6)] : []);
    return [
      ...judul,
      ...(rows.length ? [mkTable(cols, rows)] : []),
      ...(barRow && t.barOrphan ? [sepPara(), mkTable(cols, [barRow])] : []),
    ];
  });

  const signIndent = { left: sphTw(m.signColX - SPH_MARGIN_X) };
  const sigGap = m.sigH ? Math.max(0, m.nameGapActual - BO - m.sigTopOffset - m.sigH - 0.1) : m.nameGapActual - L;
  const letter = [
    blk(`Yogyakarta, ${m.tanggalSurat}`, gap(8), { align: AlignmentType.RIGHT }),
    tabbed('No.', `: ${m.nomorSph}`, gap(6.5)),
    tabbed('Hal', ': Penawaran Harga', gap(6.5)),
    tabbed('Lamp.', ': Rincian Produk', gap(12)),
    blk('Kepada Yth.', gap(6.5)),
    blk(`Direktur Utama ${m.namaRs}`, gap(6.5)),
    blk('Di Tempat', gap(12)),
    blk('Dengan hormat,', gap(6.5)),
    blk(m.introText, 7 + m.introLineCount * (5.5 - L) + BO),   // jarak intro→tabel di PDF: n*5.5+7 (bukan n*lineHeight)
    ...ringkasan,
  ];
  const closing = [
    // Di halaman baru, baseline baris pertama = awal konten (before 0); kalau lanjut di bawah tabel: 6.5mm dari dasar bar TOTAL.
    para([run('Ketentuan penawaran:')], { before: m.closingNewPage ? 0 : 6.5 - BO, after: gap(7), keepNext: true }),
    para([run('Harga sudah termasuk PPn.')], { numbering: { reference: 'sph-bullet', level: 0 }, after: gap(6.5), keepNext: true }),
    para([run('Harga belum termasuk biaya pengiriman (ongkos kirim).')], { numbering: { reference: 'sph-bullet', level: 0 }, after: gap(9), keepNext: true }),
    para([run(m.closingText)], { after: 10 + m.closingLineCount * (5.5 - L) + BO, keepNext: true, keepLines: true }),
    para([run('Marketing,')], { indent: signIndent, keepNext: true }),
  ];
  if (ttdImg && m.sigH) {
    closing.push(para([inlineImg(ttdImg, m.sigW, m.sigH)], { indent: signIndent, before: m.sigTopOffset - (L - BO), keepNext: true, style: IMG_STYLE }));
  }
  closing.push(para([run(m.namaSales, { bold: true })], { indent: signIndent, before: sigGap }));
  const sections = m.closingNewPage
    ? [section(firstBaseline, letter), section(contStart, closing)]
    : [section(firstBaseline, [...letter, ...closing])];

  // =========================================================
  // LAMPIRAN
  // =========================================================
  // Judul lampiran: tebal, di tengah, garis aksen brand selebar teks (indent kiri/kanan = sisa lebar → border cuma
  // sepanjang teks, persis garis di bawah judul di PDF). -0.6mm per sisi sebagai napas biar judul gak wrap.
  const lampTitle = (text, titleWmm, extraAfterMm = 0) => {
    const side = titleWmm + 1.2 < contentMm ? (contentMm - titleWmm - 1.2) / 2 : 0;
    return para([run(text, { bold: true })], {
      align: AlignmentType.CENTER, keepNext: true, indent: { left: sphTw(side), right: sphTw(side) },
      border: { bottom: { style: BorderStyle.SINGLE, size: 11, color: C_BRAND, space: 5 } },
      // Garis aksen = border bawah paragraf (jarak 5pt=1.76mm dari teks, tebal .5mm) → ±baseline+3mm seperti di PDF.
      // Konten berikutnya (tabel / gambar brosur) mulai di baseline+9mm: sisa = 9 - (bawah kotak baris) - jarak border - tebal border.
      // extraAfterMm = offset vertikal gambar brosur; digabung ke SINI (bukan jadi 'before' paragraf gambar) karena Word &
      // LibreOffice beda soal after+before (jumlah vs ambil max) — satu sisi saja yang diberi spacing = hasil pasti sama.
      after: 9 - (L - BO) - 1.76 - 0.5 + extraAfterMm,
    });
  };

  for (const lp of (m.lampiran || [])) {
    if (lp.kind === 'table') {
      const lc = colTw([10, 30, 80, 14, 40]);
      const lh = ['NO', 'KODE', 'DESKRIPSI', 'QTY', 'GAMBAR'];
      const lrows = [row(8.5, lh.map((h, i) => hdrCell(lc[i], h)), { header: true })];
      lp.rows.forEach((r, idx) => {
        const fill = idx % 2 === 0 ? C_ZEBRA : undefined;
        let imgCell;
        if (r.img) {
          const bytes = r.imgBytes;
          imgCell = cell(lc[4], [para(bytes ? [inlineImg(bytes, r.img.w, r.img.h)] : [], { align: AlignmentType.CENTER, style: IMG_STYLE })], { fill, vAlign: VerticalAlign.CENTER, mTop: 0 });
        } else {
          imgCell = cell(lc[4], [para([run('Tidak ada gambar', { color: C_MUTED })], { align: AlignmentType.CENTER })], { fill, vAlign: VerticalAlign.CENTER, mTop: 0 });
        }
        lrows.push(row(r.rowH, [
          cell(lc[0], [para([run(String(r.no))])], { fill }),
          cell(lc[1], [para([run(r.kode_produk)])], { fill }),
          cell(lc[2], [para([run(r.deskripsi)])], { fill }),
          cell(lc[3], [para([run(String(r.qty))], { align: AlignmentType.CENTER })], { fill }),
          imgCell,
        ]));
      });
      const lTotalRow = row(8.5, [
        hdrCell(lc[0] + lc[1] + lc[2], 'TOTAL', { span: 3, align: AlignmentType.RIGHT, borders: { top: B, bottom: B, left: B, right: NB } }),
        hdrCell(lc[3], String(lp.totalQty), { align: AlignmentType.CENTER, borders: { top: B, bottom: B, left: NB, right: NB } }),
        hdrCell(lc[4], '', { borders: { top: B, bottom: B, left: NB, right: B } }),
      ]);
      if (!lp.totalOrphan) lrows.push(lTotalRow);
      sections.push(section(contStart, [
        lampTitle(lp.title, lp.titleW),
        mkTable(lc, lrows),
        ...(lp.totalOrphan ? [sepPara(), mkTable(lc, [lTotalRow])] : []),
        sepPara(),   // section wajib diakhiri paragraf setelah tabel
      ]));
    } else if (lp.kind === 'pages') {
      for (const pg of lp.pages) {
        let kids;
        if (pg.img && pg.imgBytes) {
          // Muat di sisa halaman: sisakan 2.2mm (pembulatan) biar gak melahirkan halaman kosong; posisi vertikal = tengah kotak (sama dgn PDF).
          const k = Math.min(1, (pg.availH - 2.2) / pg.img.h);
          const w = pg.img.w * k, h = pg.img.h * k;
          kids = [
            lampTitle(lp.title, lp.titleW, (pg.availH - h) / 2),
            para([inlineImg(pg.imgBytes, w, h)], { align: AlignmentType.CENTER, style: IMG_STYLE }),
          ];
        } else kids = [lampTitle(lp.title, lp.titleW)];
        sections.push(section(contStart, kids));
      }
    }
  }

  const doc = new Document({
    creator: m.namaPt, title: m.nomorSph, description: `Surat Penawaran Harga ${m.namaRs}`,
    styles: {
      default: { document: { run: { font: FONT, size: SZ, color: C_TEXT }, paragraph: { spacing: { before: 0, after: 0 } } } },
      paragraphStyles: [{ id: IMG_STYLE, name: 'Sph Image', basedOn: 'Normal', run: { size: 2 }, paragraph: { spacing: { before: 0, after: 0 } } }],
    },
    numbering: { config: [{ reference: 'sph-bullet', levels: [{
      level: 0, format: LevelFormat.BULLET, text: '\u2022', alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: sphTw(6.5), hanging: sphTw(3.5) } }, run: { font: FONT, color: C_TEXT } },
    }] }] },
    sections,
  });
  const blob = await Packer.toBlob(doc);
  return { blob, warnings };
}

async function sphGenerate() {
  const errs = sphValidate();
  if (errs.length) {
    sphValidationEl.style.display = 'block';
    sphValidationEl.textContent = errs.join(' ');
    return;
  }
  sphValidationEl.style.display = 'none';

  // Guard harga kosong: produk tanpa harga di mode output yang dipilih sebelumnya diam-diam
  // tercetak Rp 0 (item.harga_xxx || 0 di bawah) di surat penawaran ke customer.
  // Gerbang keluar yang sama dengan Export/Record: SATU potret imutabel (layar==data, brand sesi). SELURUH SPH (tabel, lampiran,
  // cek brosur, Record SPH) dibuat dari `klipSph`; sebelumnya S.clipboard dibaca ulang di beberapa titik setelah await panjang,
  // dan loop brosur memakai indeks S.clipboard[u] yang bisa bergeser kalau kolaborator menambah/menghapus item.
  const klipSesi = await S.ambilSnapshotKeluar('SPH');
  if (!klipSesi) return;
  // Record Konversi otomatis tetap memakai isi sesi aktif saja, supaya item sesi lain tidak terhitung dua kali.
  sphSnapshot = klipSesi;
  const hasilGabung = await S.gabung.siapkan(klipSesi);
  if (!hasilGabung) return;
  // Summary terpisah: editan (nama, qty, harga, sembunyi) berlaku untuk tabel, lampiran, dan Record SPH.
  const hargaKey = S.modeSwastaOutput ? 'harga_swasta' : 'harga_ekat';
  const opsi = hasilGabung.summary || {};
  const pisah = summaryAktif(opsi, hasilGabung.bagian.length);
  const kelompok = pisah
    ? untukCetak(susunSummary(hasilGabung.bagian, opsi, hargaKey))
    : untukCetak(susunSummary([{ sid: 'utama', items: hasilGabung.items, kebutuhan: hasilGabung.kebutuhanGabung }], { kebutuhan: opsi.kebutuhan }, hargaKey));
  const pakaiButuh = !!opsi.kebutuhan;
  if (!kelompok.length) { S.showToast('Semua baris summary disembunyikan', 'error'); return; }
  const klipSph = pisah ? itemLampiran(kelompok, hargaKey) : hasilGabung.items;
  const tanpaHarga = pisah
    ? kelompok.flatMap((k) => k.rows.filter((r) => !r.harga).map((r) => ({ ...r.item, nama_produk: r.nama, [hargaKey]: 0 })))
    : klipSph.filter(S.itemTanpaHarga);
  if (!(await S.preflightExport({ aksi: 'generate SPH', tanpaHarga }))) return;
  if (pakaiButuh) {
    const sumberButuh = pisah ? hasilGabung.bagian : [{ sid: 'utama', kebutuhan: hasilGabung.kebutuhanGabung }];
    const belum = kebutuhanBelumDitawarkan(sumberButuh, kelompok);
    if (belum.length && !(await S.showConfirmModal({
      title: `${belum.length} permintaan RS belum ditawarkan`,
      text: `Tidak akan tercetak di SPH:\n${belum.slice(0, 8).map((t) => '• ' + t).join('\n')}${belum.length > 8 ? `\n• dan ${belum.length - 8} lainnya` : ''}`,
      okText: 'Lanjut generate', cancelText: 'Batal', multiline: true
    }))) return;
  }

  sphGenerateBtn.disabled = true;
  sphStatusEl.textContent = 'Menyusun dokumen…';
  // dokumen baru lagi disusun → hasil Record SPH sebelumnya (kalau ada) udah basi
  sphLastRecord = null;
  sphGambarRecord();
  if (sphRecordBtn) sphRecordBtn.style.display = 'none';

  try {
    await S.ensureSphExportLibs(); // lazy: jsPDF + docx baru didownload di sini, pas tombol Generate beneran dipencet
    const company = SPH_COMPANIES[sphCurrentCompany];
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    sphDrawFailed = [];
    const tableW = SPH_PAGE_W - SPH_MARGIN_X * 2;
    const footerLayout = sphGetFooterLayout();
    const safeBottom = footerLayout.bottom;

    const namaRs = sphRsInput.value.trim();
    const namaSales = sphSalesInput.value.trim() || 'Marketing';
    const namaPt = company.namaPt;
    const tanggalDate = sphParseTanggalInput(sphTanggalInput.value);
    const { roman: bulanRomawi, yy: tahun2 } = sphRomanMonthYear2(tanggalDate);
    const nomorSph = `${sphPrefixInput.value.trim() || company.prefix} / ${sphNomorInput.value.trim()} / ${bulanRomawi} / 20${tahun2}`;
    const tanggalSurat = sphFormatTanggalIndo(tanggalDate);

    // Item diambil LANGSUNG dari clipboard yang lagi jalan di Konversian — bukan
    // dari file Excel yang diupload ulang. Ini inti bedanya dari SPH Generator lama.
    // Sumber harga ikut modeSwastaOutput (toggle "Mode harga output" di
    // clip-output-mode-row), SAMA kayak Export ke Excel — bukan modeSwasta yang
    // dipakai di panel pencarian. Pas mode swasta, link e-katalog SENGAJA
    // di-null-in (bukan cuma disembunyiin di render): dokumen buat customer
    // swasta gak boleh nunjukin link e-katalog resmi sama sekali.
    const grup = kelompok.map((k) => {
      const blok = pakaiButuh ? blokKebutuhan(k.rows) : null;
      return {
      judul: k.judulCetak,
      subtotal: k.rows.reduce((t, r) => t + r.total, 0),
      items: k.rows.map((r, n) => ({
        no: blok ? blok[n].no : n + 1,
        span: blok ? blok[n].span : 1,
        kebutuhan: r.butuh || '-',
        kode_produk: r.kode || '-',
        deskripsi: r.nama,
        qty: r.qty,
        harga: r.harga,
        total: r.total,
        link: S.modeSwastaOutput ? null : (S.cleanLinkV6(r.item.link_v6) || null)
      }))
    };
    });
    const items = grup.flatMap((g) => g.items);
    const grandTotal = items.reduce((s, it) => s + it.total, 0);
    const banyak = grup.length > 1;
    const pakaiGrand = !pisah || (opsi.grand ?? true);
    const pakaiSubtotal = banyak && (opsi.subtotal ?? true);
    const pakaiRekap = banyak && (opsi.rekap ?? true);

    sphDrawFooter(doc);
    let y = SPH_MARGIN_TOP;
    const headerH = sphDrawHeader(doc, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(SPH_FONT_SIZE);
    const dateY = y + Math.max(headerH, 8) + 8;
    doc.text(`Yogyakarta, ${tanggalSurat}`, SPH_PAGE_W - SPH_MARGIN_X, dateY, { align: 'right' });
    y = dateY + 8;

    doc.setFontSize(SPH_FONT_SIZE);
    doc.text('No.', SPH_MARGIN_X, y); doc.text(`: ${nomorSph}`, SPH_MARGIN_X + 22, y);
    y += 6.5;
    doc.text('Hal', SPH_MARGIN_X, y); doc.text(': Penawaran Harga', SPH_MARGIN_X + 22, y);
    y += 6.5;
    doc.text('Lamp.', SPH_MARGIN_X, y); doc.text(': Rincian Produk', SPH_MARGIN_X + 22, y);

    y += 12;
    doc.text('Kepada Yth.', SPH_MARGIN_X, y);
    y += 6.5;
    doc.text(`Direktur Utama ${namaRs}`, SPH_MARGIN_X, y);
    y += 6.5;
    doc.text('Di Tempat', SPH_MARGIN_X, y);

    y += 12;
    doc.text('Dengan hormat,', SPH_MARGIN_X, y);
    y += 6.5;
    const introText = `Sehubungan dengan kebutuhan alat kesehatan di ${namaRs}, bersama ini kami dari ${namaPt} menyampaikan penawaran harga untuk produk sebagai berikut:`;
    const introLines = doc.splitTextToSize(introText, tableW);
    doc.text(introLines, SPH_MARGIN_X, y);
    y += introLines.length * 5.5 + 7;

    // Kolom "E-Katalog v6" cuma ada di mode e-katalog — di mode swasta kolom ini
    // dihilangkan total (bukan cuma dikosongin isinya), sisa lebarnya dialihin ke
    // kolom Deskripsi biar tabel tetap kepake penuh. Konsisten sama sheet Ringkasan
    // di Export ke Excel yang juga ganti dari 8 kolom jadi 7 kolom pas mode swasta.
    // Dengan kolom kebutuhan: kode pindah ke bawah nama produk dan font tabel 9pt, supaya muat di A4 tegak.
    const headers = [...(pakaiButuh ? ['No', 'Kebutuhan RS', 'Produk Ditawarkan'] : ['No', 'Kode', 'Deskripsi']), 'Qty', 'Harga', 'Total',
      ...(S.modeSwastaOutput ? [] : [pakaiButuh ? 'E-Katalog' : 'E-Katalog v6'])];
    const tableSize = pakaiButuh ? 9 : SPH_FONT_SIZE;
    const linkText = pakaiButuh ? 'Lihat' : 'Lihat di e-Katalog';
    // Lebar kolom Harga/Total DIHITUNG DINAMIS dari angka terpanjang yang
    // beneran ada di data (termasuk grandTotal), bukan angka tebakan tetap
    // lagi. Sebelumnya sempet dilebarin manual ke 30/33mm — cukup buat
    // ratusan juta, tapi begitu ada barang senilai miliaran ("Rp
    // 6.005.855.244", ~30.6mm) tetep aja mepet/nabrak kolom Qty lagi.
    // Sekarang lebar kolom ngikutin isi apa adanya, jadi berapa pun besar
    // angkanya (juta/miliar/triliun) kolomnya otomatis muat + jarak aman.
    // Kolom Harga & Total dibikin SAMA LEBAR (dihitung dari yang paling
    // lebar di antara kedua kolom itu di SEMUA baris + grandTotal) — Total
    // bisa aja lebih panjang dari Harga (kalau qty > 1 nambah 1 digit), jadi
    // paling aman disamain daripada ditebak salah satu lebih pendek.
    //
    // Sisa lebar tabel (di luar No/Qty/E-Katalog yg tetep, & Harga/Total yg
    // baru dihitung) dibagi ke Kode & Deskripsi, PAKAI PROPORSI TETAP kayak
    // sebelumnya (24mm Kode, sisanya Desc) selama masih muat. Kalau
    // angkanya sampai SEGITU gede (miliaran ganda/triliun) sampai jatah
    // Kode+Desc kepepet, Kode baru ikutan dikecilin (lantai 16mm — kode
    // produk emang udah pasti wrap jadi 2-3 baris pendek gitu, ga masalah)
    // biar Deskripsi tetep dapet lantai minimum 22mm dan total lebar kolom
    // selalu PAS SAMA DENGAN lebar tabel (gak meleset render grid-nya).
    doc.setFontSize(tableSize);
    const amountTexts = items.flatMap(it => [S.rupiah(it.harga), S.rupiah(it.total)]).concat([S.rupiah(grandTotal)]);
    const maxAmountTextW = Math.max(...amountTexts.map(t => doc.getTextWidth(t)));
    // +1.5mm padding kanan (posisi rata-kanan teks) + 1.5mm jarak aman ke
    // garis pembatas kolom sebelumnya + 1mm buffer ekstra.
    const amountColW = Math.max(pakaiButuh ? 22 : 26, Math.ceil(maxAmountTextW + 4));
    const noW = 9, qtyW = 11, katalogW = pakaiButuh ? 18 : 32;
    const fixedW = S.modeSwastaOutput ? noW + qtyW : noW + qtyW + katalogW;
    const kodeDescBudget = tableW - fixedW - amountColW * 2;
    // Kolom kedua: kode produk, atau teks kebutuhan RS (sekitar 42% dari sisa lebar).
    const kodeW = pakaiButuh ? Math.round(kodeDescBudget * 0.42) : Math.min(24, Math.max(16, kodeDescBudget - 22));
    const descW = kodeDescBudget - kodeW;
    const widths = S.modeSwastaOutput
      ? [noW, kodeW, descW, qtyW, amountColW, amountColW]
      : [noW, kodeW, descW, qtyW, amountColW, amountColW, katalogW];
    // Daftar tabel: satu per kelompok, lalu rekap. Model yang sama dipakai versi .docx.
    const itemAligns = S.modeSwastaOutput ? ['l', 'l', 'l', 'c', 'r', 'r'] : ['l', 'l', 'l', 'c', 'r', 'r', 'link'];
    const tables = grup.map((g) => ({
      judul: g.judul, headers, widths, aligns: itemAligns, size: tableSize, linkText, gabung: pakaiButuh,
      rows: g.items.map((i) => ({
        cells: [String(i.no), ...(pakaiButuh ? [i.kebutuhan, `${i.deskripsi}\n${i.kode_produk}`] : [i.kode_produk, i.deskripsi]), String(i.qty), S.rupiah(i.harga), S.rupiah(i.total)],
        link: i.link, span: i.span,
      })),
      bar: banyak
        ? (pakaiSubtotal ? { label: 'SUBTOTAL', nilai: S.rupiah(g.subtotal), split: 3, end: 6 } : null)
        : (pakaiGrand ? { label: 'TOTAL VALUE', nilai: S.rupiah(grandTotal), split: 3, end: 6 } : null),
    }));
    const totalBar = { label: 'TOTAL VALUE', nilai: S.rupiah(grandTotal), split: 3, end: 4 };
    const rekapWidths = [9, tableW - 9 - 18 - Math.max(40, amountColW), 18, Math.max(40, amountColW)];
    if (pakaiRekap) {
      tables.push({
        judul: 'Rekapitulasi', utuh: true, headers: ['No', 'Ruang / Kebutuhan', 'Produk', 'Total'], widths: rekapWidths, aligns: ['l', 'l', 'c', 'r'],
        rows: grup.map((g, n) => ({ cells: [String(n + 1), g.judul, String(g.items.length), S.rupiah(g.subtotal)] })),
        bar: pakaiGrand ? totalBar : null,
      });
    } else if (banyak && pakaiGrand) {
      tables.push({ judul: '', headers: null, widths: rekapWidths, aligns: [], rows: [], bar: totalBar });
    }

    function drawTableHeader(t, yy) {
      doc.setFontSize(t.size || SPH_FONT_SIZE);
      doc.setFillColor(...SPH_BRAND);
      doc.setDrawColor(...SPH_BORDER_COLOR);
      doc.setLineWidth(SPH_BORDER_WIDTH);
      doc.rect(SPH_MARGIN_X, yy, tableW, 8.5, 'FD');
      let hx = SPH_MARGIN_X;
      for (let ci = 0; ci < t.widths.length - 1; ci++) { hx += t.widths[ci]; doc.line(hx, yy, hx, yy + 8.5); }
      doc.setTextColor(255, 255, 255);
      let x = SPH_MARGIN_X;
      t.headers.forEach((h, i) => { doc.text(h, x + 1.5, yy + 5.8); x += t.widths[i]; });
      doc.setTextColor(17, 24, 39);
      return yy + 8.5;
    }

    tables.forEach((t, ti) => {
      const size = t.size || SPH_FONT_SIZE;
      doc.setFontSize(size);
      const lineH = doc.getLineHeight() / doc.internal.scaleFactor; // point -> mm
      const tinggi = (n) => Math.max(8, t.gabung ? n * lineH + 3.5 : n * 5 + 3);
      const bungkus = (c, i) => (t.aligns[i] === 'l' ? doc.splitTextToSize(c, t.widths[i] - (i ? 3 : 1)) : [c]);
      const wrap = t.rows.map((r) => r.cells.map(bungkus));
      // Sel No + Kebutuhan yang digabung dihitung terpisah dari tinggi tiap baris produk.
      t.rowHeights = wrap.map((w) => tinggi(Math.max(...w.map((l, i) => (t.gabung && i < 2 ? 1 : l.length)))));
      const tinggiGrup = [];
      if (t.gabung) {
        t.rows.forEach((r, i) => {
          if (!r.span) return;
          const jumlah = () => t.rowHeights.slice(i, i + r.span).reduce((a, b) => a + b, 0);
          const kurang = tinggi(wrap[i][1].length) - jumlah();
          if (kurang > 0) t.rowHeights[i + r.span - 1] += kurang;
          tinggiGrup[i] = jumlah();
        });
      }
      if (ti) y += 6;
      // Judul tidak boleh yatim: harus muat bersama header dan baris (atau grup) pertama.
      const isiHalaman = safeBottom - (SPH_MARGIN_TOP + (headerH ? headerH + 8 : 0)) - 8.5 - 7;
      const pertama = tinggiGrup[0] <= isiHalaman ? tinggiGrup[0] : t.rowHeights[0];
      const butuh = (t.judul ? 7 : 0) + (t.headers ? 8.5 + (pertama || 0) : 8.5);
      if (y + butuh > safeBottom) { y = sphAddPageWithFooter(doc); t.newPage = true; }
      if (t.judul) {
        doc.setFontSize(SPH_FONT_SIZE);
        doc.setFont('helvetica', 'bold');
        doc.text(t.judul, SPH_MARGIN_X, y + 4.5);
        doc.setFont('helvetica', 'normal');
        y += 7;
      }
      if (t.headers) y = drawTableHeader(t, y);

      const tulis = (teks, i, x, ly) => {
        const w = t.widths[i];
        if (t.aligns[i] === 'c') doc.text(teks, x + w / 2, ly, { align: 'center' });
        else if (t.aligns[i] === 'r') doc.text(teks, x + w - 1.5, ly, { align: 'right' });
        else doc.text(teks, x + 1.5, ly);
      };
      const xKol = (n) => SPH_MARGIN_X + t.widths.slice(0, n).reduce((a, b) => a + b, 0);
      let grupKe = -1;
      let sisaButuh = null; // { no, baris } teks sel gabungan yang belum tercetak
      t.rows.forEach((r, idx) => {
        let rowH = t.rowHeights[idx];
        const mulaiGrup = !t.gabung || r.span > 0;
        if (mulaiGrup) grupKe++;
        // Grup yang muat dalam satu halaman tidak dipecah.
        const perlu = t.gabung && r.span && tinggiGrup[idx] <= isiHalaman ? tinggiGrup[idx] : rowH;
        let pindah = false;
        if (y + perlu > safeBottom) { y = sphAddPageWithFooter(doc); y = drawTableHeader(t, y); pindah = true; }
        doc.setFontSize(size);
        const mulaiPotongan = t.gabung && (r.span || pindah);
        if (mulaiPotongan && r.span) sisaButuh = { no: wrap[idx][0], baris: wrap[idx][1] };
        // Potongan grup yang ada di halaman ini: teks gabungan ditulis sekali, sisanya lanjut di halaman berikut.
        let isi = null, muat = 0;
        if (mulaiPotongan) {
          let akhir = idx;
          let tinggiPotongan = rowH;
          while (t.rows[akhir + 1]?.span === 0 && y + tinggiPotongan + t.rowHeights[akhir + 1] <= safeBottom) tinggiPotongan += t.rowHeights[++akhir];
          isi = sisaButuh.baris.length ? sisaButuh.baris : ['(lanjutan)'];
          muat = Math.max(1, Math.floor((tinggiPotongan - 3.5) / lineH + 0.01));
          // Potongan terakhir: kalau teks belum habis, baris terakhirnya ditinggikan supaya tidak ada yang hilang.
          if (t.rows[akhir + 1]?.span !== 0 && isi.length > muat) {
            const tambahan = (isi.length - muat) * lineH;
            t.rowHeights[akhir] += tambahan;
            tinggiPotongan += tambahan;
            muat = isi.length;
            rowH = t.rowHeights[idx];
          }
          // Latar sel gabungan digambar sekaligus, supaya baris berikutnya tidak menimpa teksnya.
          if (grupKe % 2 === 0) { doc.setFillColor(...SPH_ZEBRA_COLOR); doc.rect(SPH_MARGIN_X, y, xKol(2) - SPH_MARGIN_X, tinggiPotongan, 'F'); }
        }
        const xLatar = t.gabung ? xKol(2) : SPH_MARGIN_X;
        if (grupKe % 2 === 0) { doc.setFillColor(...SPH_ZEBRA_COLOR); doc.rect(xLatar, y, SPH_MARGIN_X + tableW - xLatar, rowH, 'F'); }
        doc.setDrawColor(...SPH_BORDER_COLOR);
        doc.setLineWidth(SPH_BORDER_WIDTH);
        for (let ci = 0; ci <= t.widths.length; ci++) doc.line(xKol(ci), y, xKol(ci), y + rowH);
        // Garis atas digambar ulang karena latar baris ini menimpa separuh garis bawah baris sebelumnya.
        doc.line(t.gabung && !r.span && !pindah ? xKol(2) : SPH_MARGIN_X, y, SPH_MARGIN_X + tableW, y);
        // Garis bawah dilewati di kolom gabungan, kecuali grup selesai atau halaman habis.
        const next = t.rows[idx + 1];
        const menyambung = t.gabung && next && !next.span && y + rowH + t.rowHeights[idx + 1] <= safeBottom;
        doc.line(menyambung ? xKol(2) : SPH_MARGIN_X, y + rowH, SPH_MARGIN_X + tableW, y + rowH);
        if (mulaiPotongan) {
          tulis(String(sisaButuh.no), 0, xKol(0), y + 5.2);
          isi.slice(0, muat).forEach((teks, li) => tulis(teks, 1, xKol(1), y + 5.2 + li * lineH));
          sisaButuh.baris = isi === sisaButuh.baris ? isi.slice(muat) : [];
        }
        // Ditulis per baris (bukan per kolom) supaya teks tetap rapi saat di-copas dari PDF.
        const lineCount = Math.max(...wrap[idx].map((l, i) => (t.gabung && i < 2 ? 1 : l.length)));
        for (let li = 0; li < lineCount; li++) {
          const ly2 = y + 5.2 + li * lineH;
          t.widths.forEach((w, i) => {
            if (t.gabung && i < 2) return;
            const x = xKol(i);
            const teks = wrap[idx][i]?.[li];
            if (t.aligns[i] === 'link') {
              if (li === 0) {
                if (r.link) {
                  doc.setTextColor(...SPH_LINK_COLOR);
                  doc.textWithLink(t.linkText, x + w / 2, ly2, { url: r.link, align: 'center' });
                } else {
                  doc.setTextColor(156, 163, 175);
                  doc.text('-', x + w / 2, ly2, { align: 'center' });
                }
                doc.setTextColor(17, 24, 39);
              }
            } else if (teks !== undefined) tulis(teks, i, x, ly2);
          });
        }
        y += rowH;
      });

      if (t.bar) {
        // Bar total yang terpental sendirian ke halaman baru tidak dapat header kolom.
        if (y + 8.5 > safeBottom) { y = sphAddPageWithFooter(doc); t.barOrphan = true; }
        const xAt = (n) => SPH_MARGIN_X + t.widths.slice(0, n).reduce((a, b) => a + b, 0);
        doc.setFillColor(...SPH_BRAND);
        doc.setDrawColor(...SPH_BORDER_COLOR);
        doc.setLineWidth(SPH_BORDER_WIDTH);
        doc.rect(SPH_MARGIN_X, y, tableW, 8.5, 'FD');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(SPH_FONT_SIZE);
        doc.text(t.bar.label, xAt(t.bar.split) - 1.5, y + 5.8, { align: 'right' });
        doc.text(t.bar.nilai, xAt(t.bar.end) - 1.5, y + 5.8, { align: 'right' });
        doc.setTextColor(17, 24, 39);
        y += 8.5;
      }
    });
    y += 6.5;

    doc.setFontSize(SPH_FONT_SIZE);
    const ketentuanH = 7 + 6.5 + 6.5 + 9;
    const closingText = `Kami berkomitmen menyediakan produk berkualitas dengan dukungan layanan yang responsif dan profesional. Besar harapan kami penawaran ini dapat menjadi solusi yang tepat bagi kebutuhan ${namaRs}. Apabila diperlukan diskusi lebih lanjut, kami siap untuk berkoordinasi sesuai kebutuhan. Kami menantikan kesempatan untuk dapat bekerja sama dalam waktu dekat. Atas perhatian dan kepercayaan yang diberikan, kami ucapkan terima kasih.`;
    const closingLines = doc.splitTextToSize(closingText, tableW);
    const closingH = closingLines.length * 5.5 + 14;
    const sigW = 32;
    const NAME_GAP = 14;
    const SIG_TOP_OFFSET = 3;
    const sigHForLayout = sphTtdAsset ? ((sphTtdAsset.h / sphTtdAsset.w) * sigW) : 0;
    const gapNeeded = sphTtdAsset ? (SIG_TOP_OFFSET + sigHForLayout + 2) : 0;
    const nameGapActual = Math.max(sphTtdAsset ? NAME_GAP : 20, gapNeeded);
    const signBlockH = nameGapActual + 10;
    const totalClosingBlockH = ketentuanH + closingH + signBlockH;

    let closingNewPage = false; // blok penutup mulai di halaman baru → di DOCX jadi section sendiri (baseline pas di awal konten)
    if (y + totalClosingBlockH > safeBottom) { y = sphAddPageWithFooter(doc); closingNewPage = true; }

    doc.text('Ketentuan penawaran:', SPH_MARGIN_X, y); y += 7;
    doc.text('•  Harga sudah termasuk PPn.', SPH_MARGIN_X + 3, y); y += 6.5;
    doc.text('•  Harga belum termasuk biaya pengiriman (ongkos kirim).', SPH_MARGIN_X + 3, y); y += 9;

    doc.text(closingLines, SPH_MARGIN_X, y);
    y += closingLines.length * 5.5 + 10;

    const signColW = Math.max(sigW, 40);
    const signColX = SPH_PAGE_W - SPH_MARGIN_X - signColW;
    const labelY = y;
    const nameY = labelY + nameGapActual;
    if (sphTtdAsset) {
      const sigH = sigHForLayout;
      const sigY = labelY + SIG_TOP_OFFSET;
      try { doc.addImage(sphTtdAsset.dataUrl, 'PNG', signColX, sigY, sigW, sigH); } catch (e) { sphDrawFailed.push('Tanda Tangan'); console.error('[SPH] gagal gambar tanda tangan', e); }
    }
    doc.text('Marketing,', signColX, labelY);
    doc.setFont('helvetica', 'bold');
    doc.text(namaSales, signColX, nameY);
    doc.setFont('helvetica', 'normal');

    // ===== LAMPIRAN =====
    // Beda dari generatesph.html lama (yang narik gambar/PDF dari zip Excel
    // yang diupload ulang), di sini semuanya diambil LANGSUNG dari Supabase
    // (Storage + RPC) pakai fungsi-fungsi yang sama persis dipakai Export ke
    // Excel (getSetItems, fetchImageBase64, removeBackground,
    // getLampiranPagesForKode) — gak ada file Excel perantara. Tiga jenis
    // lampiran, urutannya ngikutin export: rincian per-SET dulu, lalu item
    // satuan gabungan, baru brosur PDF full-page.
    const lampiranModel = []; // urutan sama dgn halaman lampiran di PDF → dipakai versi .docx
    if (sphIncludeLampiranCheckbox && sphIncludeLampiranCheckbox.checked && klipSph.length) {
      const sets = klipSph.filter(i => i.is_set);
      const satuans = klipSph.filter(i => !i.is_set && i.tipe !== 'UNIT');

      // -- 1. rincian tiap SET (instrumen satuan di dalamnya) --
      if (sets.length) {
        sphStatusEl.textContent = `Mengambil rincian set… (0/${sets.length})`;
        const setItemsMap = {};
        for (let s = 0; s < sets.length; s++) {
          setItemsMap[sets[s].kode_produk] = await S.getSetItems(sets[s].kode_produk);
          sphStatusEl.textContent = `Mengambil rincian set… (${s + 1}/${sets.length})`;
        }

        const setKodeMap = new Map();
        sets.forEach(setItem => {
          (setItemsMap[setItem.kode_produk] || []).forEach(si => setKodeMap.set(si.kode_produk, si.kode_asli));
        });
        const setImgMap = await sphFetchThumbForKodes(setKodeMap, (done, total) => {
          sphStatusEl.textContent = `Mengambil foto rincian set… (${done}/${total})`;
        });
        {
          const namaSetItem = new Map();
          Object.values(setItemsMap).forEach(arr => (arr || []).forEach(si => namaSetItem.set(si.kode_produk, si.nama_produk)));
          const tanpaGambar = [...setKodeMap.keys()].filter(k => !setImgMap[k]).map(k => ({ kode_produk: k, nama_produk: namaSetItem.get(k) || '' }));
          if (!(await S.preflightExport({ aksi: 'generate SPH', tanpaGambar, konteks: 'rincian set' }))) return;
        }
        const setImgDims = {};
        for (const kode of Object.keys(setImgMap)) {
          setImgDims[kode] = await sphGetImageDimensions(setImgMap[kode]);
        }

        for (const setItem of sets) {
          const subItems = setItemsMap[setItem.kode_produk] || [];
          if (!subItems.length) continue; // set tanpa rincian instrumen — gak bikin halaman kosong
          const tableItems = subItems.map((si, idx) => ({
            no: si.urutan ?? idx + 1,
            kode_produk: si.kode_produk,
            deskripsi: si.nama_produk,
            qty: si.qty,
            gambar: setImgMap[si.kode_produk] || null,
            gambarW: setImgDims[si.kode_produk] ? setImgDims[si.kode_produk].w : 1,
            gambarH: setImgDims[si.kode_produk] ? setImgDims[si.kode_produk].h : 1,
          }));
          sphStatusEl.textContent = `Menyusun lampiran "${setItem.nama_produk}"…`;
          lampiranModel.push(await sphDrawLampiranTablePage(doc, `Lampiran ${setItem.nama_produk}`, tableItems, safeBottom));
        }
      }

      // -- 2. item satuan (instrumen non-set, non-unit) — 1 tabel gabungan --
      if (satuans.length) {
        sphStatusEl.textContent = `Mengambil foto item satuan… (0/${satuans.length})`;
        const satuanKodeMap = new Map();
        satuans.forEach(item => satuanKodeMap.set(item.kode_produk, item.kode_asli));
        const satuanImgMap = await sphFetchThumbForKodes(satuanKodeMap, (done, total) => {
          sphStatusEl.textContent = `Mengambil foto item satuan… (${done}/${total})`;
        });
        {
          const tanpaGambar = satuans.filter(it => !satuanImgMap[it.kode_produk]).map(it => ({ kode_produk: it.kode_produk, nama_produk: it.nama_produk }));
          if (!(await S.preflightExport({ aksi: 'generate SPH', tanpaGambar, konteks: 'item satuan' }))) return;
        }
        const satuanImgDims = {};
        for (const kode of Object.keys(satuanImgMap)) {
          satuanImgDims[kode] = await sphGetImageDimensions(satuanImgMap[kode]);
        }
        const tableItems = satuans.map((item, idx) => ({
          no: idx + 1,
          kode_produk: item.kode_produk,
          deskripsi: item.nama_produk,
          qty: item.qty || 1,
          gambar: satuanImgMap[item.kode_produk] || null,
          gambarW: satuanImgDims[item.kode_produk] ? satuanImgDims[item.kode_produk].w : 1,
          gambarH: satuanImgDims[item.kode_produk] ? satuanImgDims[item.kode_produk].h : 1,
        }));
        sphStatusEl.textContent = 'Menyusun lampiran item satuan…';
        lampiranModel.push(await sphDrawLampiranTablePage(doc, 'Lampiran — Item Satuan', tableItems, safeBottom));
      }

      // -- 3. brosur PDF full-page, per item clipboard yang punya lampiran --
      // Dicek satu-satu tiap kode_produk top-level (bukan rincian di dalam
      // set) — sama kayak "SHEET LAMPIRAN" di export Excel.
      const lampiranUnit = new Map(); // kode_produk -> { filename, pages }
      const units = klipSph.filter(i => !i.is_set && i.tipe === 'UNIT');
      for (const it of units) {
        sphStatusEl.textContent = `Mengecek lampiran unit… (${lampiranUnit.size + 1}/${units.length})`;
        lampiranUnit.set(it.kode_produk, await S.getLampiranPagesForKode(it.kode_produk));
      }
      {
        const tanpaLampiran = units.filter(it => !lampiranUnit.get(it.kode_produk).pages.length);
        if (!(await S.preflightExport({ aksi: 'generate SPH', tanpaLampiran }))) return;
      }
      for (let u = 0; u < klipSph.length; u++) {
        const item = klipSph[u];
        sphStatusEl.textContent = `Mengecek lampiran brosur… (${u + 1}/${klipSph.length})`;
        const { pages } = lampiranUnit.get(item.kode_produk) || await S.getLampiranPagesForKode(item.kode_produk);
        if (!pages.length) continue; // gak ada brosur buat produk ini — lewati
        sphStatusEl.textContent = `Menyusun lampiran brosur "${item.nama_produk}"…`;
        lampiranModel.push(await sphDrawLampiranUnitPages(doc, item.nama_produk, pages, safeBottom));
      }
    }

    sphStatusEl.textContent = 'Menyiapkan preview…';
    const blob = doc.output('blob');
    if (sphDrawFailed.length) {
      // Dulu: PDF jadi tanpa logo/TTD tanpa pemberitahuan. Sekarang user diberi tahu sebelum kirim ke customer.
      PNMToast.show('PDF jadi tanpa ' + [...new Set(sphDrawFailed)].join(', '), 'warning', { detail: 'Gambar gagal dimuat. Cek slot aset lalu Generate ulang sebelum dikirim.', duration: 10000 });
    }
    const url = URL.createObjectURL(blob);
    sphPreviewFrame.src = url;
    sphPreviewFrame.style.display = 'block';
    sphPreviewEmpty.style.display = 'none';
    const fileBaseName = sphBuildFileBaseName(sphNomorInput.value, tanggalDate, namaRs, namaSales);
    const fileName = fileBaseName + '.pdf';
    sphDownloadLink.href = url;
    sphDownloadLink.download = fileName;
    sphDownloadLink.style.display = 'flex';

    // Versi .docx = replika 1:1 dari PDF (kop, surat, tabel, TTD, footer, lampiran) yang bisa diedit di Word.
    // Dibangun dari model layout yang SAMA dgn yang barusan dipakai jsPDF (lihat sphBuildDocxBlob).
    // Kegagalan bikin docx JANGAN sampai gagalin PDF-nya yang udah jadi (PDF tetap dokumen utama) —
    // cuma disembunyikan tombolnya.
    try {
      sphStatusEl.textContent = 'Menyusun versi Word…';
      const { blob: docxBlob, warnings: docxWarnings } = await sphBuildDocxBlob({
        headerAsset: sphHeaderAsset, headerW: company.headerWidthMm || 45, headerH,
        footerAsset: sphFooterAsset, footerH: footerLayout.h || 0, safeBottom,
        ttdAsset: sphTtdAsset, sigW, sigH: sigHForLayout, sigTopOffset: SIG_TOP_OFFSET, nameGapActual, signColX,
        namaPt, namaRs, namaSales, nomorSph, tanggalSurat,
        introText, introLineCount: introLines.length, closingText, closingLineCount: closingLines.length,
        tables, closingNewPage,
        lampiran: lampiranModel,
      });
      const docxUrl = URL.createObjectURL(docxBlob);
      if (sphDownloadLinkDocx) {
        sphDownloadLinkDocx.href = docxUrl;
        sphDownloadLinkDocx.download = fileBaseName + '.docx';
        sphDownloadLinkDocx.style.display = 'flex';
      }
      if (docxWarnings.length) {
        PNMToast.show('DOCX jadi tanpa ' + [...new Set(docxWarnings)].join(', '), 'warning', { detail: 'Gambar gagal dibaca. PDF tidak terpengaruh.', duration: 10000 });
      }
    } catch (eDocx) {
      if (sphDownloadLinkDocx) sphDownloadLinkDocx.style.display = 'none';
      console.error('Gagal bikin docx:', eDocx);
    }

    sphStatusEl.textContent = `Siap — ${items.length} produk, total ${S.rupiah(grandTotal)}.`;

    // ── Simpan data buat Record SPH ──
    const rincian = (arr) => arr.map(i => `${i.deskripsi}${i.qty ? ` (x${i.qty})` : ''}`).join('; ');
    const detailPenawaran = grup.map((g) => (g.judul ? `${g.judul}: ` : '') + rincian(g.items)).join(' | ');
    sphLastRecord = {
      sesiGabungan: hasilGabung.sumber.map((x) => ({ id: String(x.id), nama: x.nama, produk: x.items.length })),
      nomorSph,
      distributor: namaPt,
      tanggalSurat,
      customer: namaRs,
      picSales: namaSales,
      detailPenawaran,
      totalValue: grandTotal,
      namaFile: fileName,
      tanggalFile: new Date().toISOString().slice(0, 10),
      items: items.map(i => ({
        kode_produk: i.kode_produk,
        deskripsi: i.deskripsi,
        qty: i.qty || 0,
        harga_satuan: i.harga ?? null,
        total: i.total ?? null,
      }))
    };
    if (sphRecordBtn) sphRecordBtn.style.display = 'flex';
  } catch (err) {
    console.error(err);
    sphStatusEl.textContent = '';
    S.showToast('Gagal generate SPH: ' + err.message, 'error');
  } finally {
    sphGenerateBtn.disabled = false;
  }
}
if (sphGenerateBtn) sphGenerateBtn.addEventListener('click', sphGenerate);
// Pintu kedua ke Export Konversian: diteruskan ke tombol aslinya supaya file, modal progres, Record, dan Drive persis sama.
document.getElementById('sph-excel-btn')?.addEventListener('click', () => {
  if (!S.clipboard.length) return S.showToast('Clipboard masih kosong', 'warning');
  S.btnExport.click();
});

// Update tombol/validasi ringan pas user ngetik nomor/RS (biar gak perlu klik
// Generate dulu baru tau ada yang kurang).
[sphNomorInput, sphRsInput].forEach(el => {
  if (el) el.addEventListener('input', () => { sphValidationEl.style.display = 'none'; });
});
  // (window.switchTab + initial sub-tab dipindah ke index.js mount() supaya
  // sph.js bisa di-lazy-load -- lihat loadSphLazy() di index.js.)
}