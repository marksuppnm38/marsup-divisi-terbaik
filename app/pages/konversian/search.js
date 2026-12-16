// SEARCH — mesin pencarian produk ("Cari Cepat"): query ke database, Dictionary istilah customer,
// koreksi typo, urutan/sort, kartu hasil, paginasi, autocomplete, navigasi keyboard, dan wiring
// input/filter/tombol pencarian.
//
// DIPINDAH dari clipboard.js (2026-10-27) — dulu numpang di sana karena waktu index.js dipecah,
// region "pencarian" belum punya file sendiri (search.js lama cuma kebagian pintu
// Cari Cepat + exact-by-kode, yang sekarang ada di converter.js). Logic TIDAK diubah; cuma referensi ke
// hal-hal yang masih tinggal di clipboard.js diganti jadi S.nama (S.rpc, S.rupiah, S.showToast,
// S.handleClipToggleClick, S.cachedSetItemCount, S.hydrateSetCounts, S.panelBodyCari).
// clipboard.js sendiri sekarang cuma butuh S.renderResults dari sini (dipanggil belakangan, bukan saat install).
import { kunciBrand, brandChipHtml } from '../../../shared/brand-identitas.js';
import { grubSetChipHtml, punyaGrubSet, GRUB_DEFAULT, GRUB_SEMUA, labelGrub, hitungGrub, perluPilihGrub, saringGrub } from './grub-set.js';
import { bacaKetikan } from './search-operator.js';
import { cariSetMemuat, totalQty } from './cari-diset.js';
import { createTerbaruSaja, isAbort } from './terbaru-saja.js';

export function installSearch(S) {
// AUTOCOMPLETE — reuses lastResults from runSearch, no separate API call needed.
// Dikurangin dari 6 ke 4 item: dropdown ini ngambang di atas list produk yang
// sebenarnya udah kelihatan di bawahnya, jadi makin sedikit & padat makin gak
// berasa nutup-nutupin — 4 quick-pick tercepat udah cukup, sisanya toh masih
// kebaca lewat scroll di list produk itu sendiri. (lihat juga max-height #autocomplete di
// style.css yang dikunci senada sama jumlah ini)
function renderAutocomplete(data) {
  if (!S.searchInput.value.trim() || !data || !data.length) {
    S.acBox.style.display = 'none'; S.acItems = []; S.acIndex = -1; return;
  }
  S.acItems = data.slice(0, 4);
  S.acIndex = -1;
  S.acBox.innerHTML = S.acItems.map(r => {
    const t = (r.tipe || '').toUpperCase();
    const tipeLabel = t === 'SET' ? 'Set' : t === 'UNIT' ? 'Unit' : 'Instrumen';
    return `<div class="ac-item"><span class="ac-name">${S.escapeHtmlAttr(r.nama_produk)}</span><span class="ac-code">${S.escapeHtmlAttr(r.kode_produk || '')}</span><span class="ac-badge">${tipeLabel}</span></div>`;
  }).join('');
  S.acBox.querySelectorAll('.ac-item').forEach((el, i) => {
    el.addEventListener('click', () => {
      S.searchInput.value = S.acItems[i].nama_produk;
      S.acBox.style.display = 'none';
      runSearch();
    });
  });
  S.acBox.style.display = 'block';
}

function renderSkeletons(count) {
  const widths = [62, 75, 50, 68, 40, 80, 55, 45];
  S.loadingEl.innerHTML = Array.from({length: count}, (_, i) => {
    const w1 = widths[i % widths.length];
    const w2 = widths[(i + 3) % widths.length] * 0.6;
    return `<div class="skel-card"><div class="skeleton skel-bar" style="width:${w1}%"></div><div class="skeleton skel-bar" style="width:${w2}%;height:9px"></div></div>`;
  }).join('');
}

// ---- BRAND (2026-11-20) ----
// Kolom produk.brand (text, nullable: ROBUST / ADLER / kosong). RPC pencarian TIDAK mengembalikannya, jadi
// diambil terpisah lewat 1 query ringan ke tabel produk (per 150 kode), lalu di-cache per kode_produk di
// browser (hasil pencarian yang berulang gak nembak DB lagi). Pill brand dibentuk dari brand yang MUNCUL di
// hasil pencarian sekarang (bukan daftar tetap), jadi brand baru otomatis ikut tanpa ubah kode.
// Filter dipasang di runSearch (sejajar dengan Verified), jadi paginasi/sort/keyboard tetap konsisten.
S.selectedBrand = null;   // nilai UPPERCASE, null = semua brand
S.brandCounts = null;     // Map<brand, jumlah> dari hasil SEBELUM filter brand
const brandCache = new Map(); // kode_produk -> brand UPPERCASE ('' = produk memang tanpa brand)
function brandLabel(b) { return b ? b.charAt(0) + b.slice(1).toLowerCase() : ''; }
async function enrichBrand(rows) {
  const need = [...new Set((rows || []).map(r => r.kode_produk).filter(k => k && !brandCache.has(k)))];
  for (let i = 0; i < need.length; i += 150) {
    const chunk = need.slice(i, i + 150);
    try {
      const inList = chunk.map(k => `"${String(k).replace(/"/g, '')}"`).join(',');
      const res = await S.sesiFetch(`produk?kode_produk=in.(${inList})&select=kode_produk,brand`);
      if (!res.ok) continue; // gagal: JANGAN dicatat sebagai "tanpa brand", coba lagi di pencarian berikutnya
      const got = await res.json();
      got.forEach(x => brandCache.set(x.kode_produk, String(x.brand || '').trim().toUpperCase()));
      chunk.forEach(k => { if (!brandCache.has(k)) brandCache.set(k, ''); });
    } catch (e) { /* brand cuma pelengkap tampilan, jangan blokir pencarian */ }
  }
  (rows || []).forEach(r => { if (brandCache.has(r.kode_produk)) r.brand = brandCache.get(r.kode_produk); });
}
S.enrichBrand = enrichBrand;
S.brandDari = (kode) => brandCache.get(kode) || ''; // sinkron, dari cache enrichBrand ('' = belum dibaca / memang tanpa brand)
// Versi yang membedakan: undefined = belum/gagal terbaca (TIDAK DIKETAHUI), '' = terbaca & memang tanpa brand. Dipakai gerbang brand (brand-sesi.js).
S.brandTahu = (kode) => (brandCache.has(kode) ? brandCache.get(kode) : undefined);
// Gerbang keluar: buang cache lalu baca ULANG dari server. Gagal baca -> kode tetap TIDAK ada di cache -> brandTahu() = undefined -> diblokir.
S.segarkanBrand = async (kodes) => { const k = [...new Set(kodes || [])]; k.forEach(x => brandCache.delete(x)); await enrichBrand(k.map(x => ({ kode_produk: x }))); };

// Warna lampiran SET per brand (2026-11-20). ROBUST = biru (default, sama seperti sebelumnya), ADLER = merah.
// Brand lain / kosong / gagal fetch -> biru, jadi lampiran lama gak berubah.
const BRAND_THEMES = {
  ADLER: { hex: '#CC0000', argb: 'FFCC0000', lightArgb: 'FFFDECEC' },
  DEFAULT: { hex: '#1D5BD4', argb: 'FF1D5BD4', lightArgb: 'FFEFF4FF' }
};
S.brandTheme = (brand) => BRAND_THEMES[String(brand || '').trim().toUpperCase()] || BRAND_THEMES.DEFAULT;
// Tema untuk SEKUMPULAN baris (sheet/tabel): kalau SEMUA baris yang punya brand satu brand yang sama -> warna brand itu.
// Campur brand / gak ada brand / gagal fetch -> biru default (netral), bukan nebak brand dominan.
S.rowsBrandTheme = async function (rows) {
  try {
    const probe = (rows || []).map(r => (r && r.produk) || r).filter(r => r && r.kode_produk).map(r => ({ kode_produk: r.kode_produk }));
    if (!probe.length) return BRAND_THEMES.DEFAULT;
    await enrichBrand(probe);
    const brands = new Set(probe.map(r => r.brand || ''));
    return brands.size === 1 ? S.brandTheme([...brands][0]) : BRAND_THEMES.DEFAULT;
  } catch (e) { return BRAND_THEMES.DEFAULT; }
};
// Brand sebuah SET: pakai brand set itu sendiri; kalau kosong, brand terbanyak di isi set-nya.
S.setBrandTheme = async function (kodeSet, items) {
  try {
    const probe = [{ kode_produk: kodeSet }, ...(items || []).map(i => ({ kode_produk: i.kode_produk }))];
    await enrichBrand(probe);
    let brand = probe[0].brand || '';
    if (!brand) {
      const m = new Map();
      probe.slice(1).forEach(r => { if (r.brand) m.set(r.brand, (m.get(r.brand) || 0) + 1); });
      brand = [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    }
    return S.brandTheme(brand);
  } catch (e) { return BRAND_THEMES.DEFAULT; }
};
function countBrand(rows) {
  const m = new Map();
  (rows || []).forEach(r => { if (r.brand) m.set(r.brand, (m.get(r.brand) || 0) + 1); });
  return m;
}
function renderBrandPills() {
  const box = document.getElementById('brand-pills');
  if (!box) return;
  const sel = S.selectedBrand;
  const list = S.brandCounts ? [...S.brandCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : [];
  if (sel && !list.some(([b]) => b === sel)) list.push([sel, S.brandCounts ? 0 : null]);
  // Satu brand saja di hasil & tidak ada yang dipilih = pill gak ada gunanya, jangan menuh-menuhin baris filter
  if (list.length < 2 && !sel) { box.innerHTML = ''; return; }
  box.innerHTML = '<span class="brand-sep" aria-hidden="true"></span>' + list.map(([b, n]) =>
    `<button type="button" class="toggle-btn brand-btn${b === sel ? ' on' : ''}" data-brand="${S.escapeHtmlAttr(b)}" aria-pressed="${b === sel}" title="${b === sel ? 'Klik lagi untuk tampilkan semua brand' : 'Hanya brand ' + S.escapeHtmlAttr(brandLabel(b))}">${S.escapeHtmlAttr(brandLabel(b))}${n == null ? '' : `<span class="brand-n">${n}</span>`}</button>`
  ).join('');
}
(function wireBrandPills() {
  const box = document.getElementById('brand-pills');
  if (!box) return;
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('.brand-btn');
    if (!btn) return;
    const b = btn.dataset.brand;
    S.selectedBrand = (S.selectedBrand === b) ? null : b;
    renderBrandPills();
    S.currentPage = 1;
    if (S.searchInput.value.trim()) runSearch({ reuse: true }); // pakai hasil RPC yang sama, brand dari cache
  });
})();

// ---- FILTER GRUB SET: default hanya set Reguler ----
// Set Project / Mikom / Anomaly / Shot / Samaya disembunyikan sampai orangnya memilih sendiri lewat pill.
// Filter TAMPILAN (seperti Ready): tanpa query ulang; direset ke Reguler tiap pencarian baru (bukan saat ganti brand).
S.grubTampil = GRUB_DEFAULT;
function renderGrubPills(rows) {
  const box = document.getElementById('grub-pills');
  if (!box) return;
  if (!perluPilihGrub(rows)) { box.innerHTML = ''; return; }
  const sel = S.grubTampil;
  const hit = hitungGrub(rows);
  const total = [...hit.values()].reduce((a, b) => a + b, 0);
  const btn = (k, n) => `<button type="button" class="toggle-btn brand-btn grub-btn${k === sel ? ' on' : ''}" data-grub="${S.escapeHtmlAttr(k)}" aria-pressed="${k === sel}" title="${k === GRUB_SEMUA ? 'Tampilkan semua grub set' : k === GRUB_DEFAULT ? 'Hanya yang reguler (default)' : 'Hanya ' + S.escapeHtmlAttr(labelGrub(k))}">${S.escapeHtmlAttr(labelGrub(k))}<span class="brand-n">${n}</span></button>`;
  box.innerHTML = '<span class="brand-sep" aria-hidden="true"></span><span class="grub-lab">Grub</span>'
    + [...hit.entries()].map(([k, n]) => btn(k, n)).join('') + btn(GRUB_SEMUA, total);
}
(function wireGrubPills() {
  const box = document.getElementById('grub-pills');
  if (!box) return;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.grub-btn');
    if (!b) return;
    // Klik pill yang sedang aktif (selain Reguler) = kembali ke default Reguler.
    S.grubTampil = (S.grubTampil === b.dataset.grub) ? GRUB_DEFAULT : b.dataset.grub;
    S.currentPage = 1;
    if (S.kbdCardIdx >= 0) { S.kbdCardIdx = -1; S.kbdAnchor = -1; }
    if (S.lastResults && S.lastResults.length) renderResults(S.lastResults);
  });
})();

// ---- FILTER TAMBAHAN: Ready + Pagu (2026-11-24) ----
// Dua-duanya filter TAMPILAN: dikerjakan di renderResults atas hasil yang sudah ada, tanpa query ulang ke database.
//  - Ready : hanya produk yang stoknya READY (stok >= 1). SET dengan data komponen belum lengkap TIDAK dihitung Ready
//            (konsisten dengan output Excel/SPH yang menampilkannya sebagai INDENT). Yang stoknya masih di-fetch
//            (stok_pending) tidak disembunyikan dulu, supaya kartu tidak berkedip hilang lalu muncul.
//  - Pagu  : angka opsional dari RS. Tidak menyembunyikan apa pun — tiap harga diberi selisih ("sisa …" / "lebih …").
S.onlyReady = false;
S.pagu = null; // Rupiah (angka) atau null = tanpa pagu
const treadEl = document.getElementById('tready');
const paguEl = document.getElementById('pagu-input');
const paguBoxEl = document.getElementById('pagu-box');
const paguClearEl = document.getElementById('pagu-clear');

// "150000000" · "150.000.000" · "Rp 150.000.000" · "150jt" · "1,5 juta" · "2,3m" · "750rb" -> angka, atau null kalau bukan angka.
function parsePagu(str) {
  const t = String(str || '').toLowerCase().replace(/rp\.?/g, '').replace(/\s+/g, '');
  const m = t.match(/^(\d[\d.,]*)(jt|juta|m|miliar|rb|ribu|k)?$/);
  if (!m) return null;
  let n;
  if (m[2]) {
    const mult = (m[2] === 'jt' || m[2] === 'juta') ? 1e6 : (m[2] === 'm' || m[2] === 'miliar') ? 1e9 : 1e3;
    n = parseFloat(m[1].replace(',', '.')) * mult; // dengan satuan: koma/titik = desimal ("1,5jt")
  } else {
    n = parseInt(m[1].replace(/[.,]/g, ''), 10);  // tanpa satuan: titik/koma = pemisah ribuan
  }
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
// Selisih ringkas untuk baris kecil di bawah harga: 12300000 -> "Rp 12,3 jt".
function rupiahRingkas(n) {
  n = Math.abs(Math.round(n));
  const f = (v, suf) => 'Rp ' + (Math.round(v * 10) / 10).toLocaleString('id-ID') + ' ' + suf;
  if (n >= 1e9) return f(n / 1e9, 'M');
  if (n >= 1e6) return f(n / 1e6, 'jt');
  if (n >= 1e3) return f(n / 1e3, 'rb');
  return 'Rp ' + n.toLocaleString('id-ID');
}
function isReadyRow(r) {
  if (r.stok_pending) return true;
  return S.stokStatusUntukQty(r, 1) === 'READY';
}
// Angka "N produk ditemukan" mengikuti jumlah yang BENAR-BENAR tampil, plus catatan berapa yang disaring Ready.
function syncMetaView(shown, hiddenReady, hiddenGrub) {
  const el = S.metaEl;
  if (!el) return;
  const first = el.firstChild;
  if (first && first.nodeType === 3) first.nodeValue = first.nodeValue.replace(/^\d+/, String(shown));
  let note = el.querySelector('.view-note');
  if (!hiddenReady && !hiddenGrub) { if (note) note.remove(); return; }
  if (!note) {
    note = document.createElement('span');
    note.className = 'view-note';
    if (first) first.after(note); else el.append(note);
  }
  note.textContent = ' (' + [
    hiddenGrub ? `${hiddenGrub} non-reguler disembunyikan` : '',
    hiddenReady ? `${hiddenReady} belum Ready disembunyikan` : ''
  ].filter(Boolean).join(', ') + ')';
}
(function wireReadyPagu() {
  if (treadEl) {
    treadEl.addEventListener('click', () => {
      S.onlyReady = !S.onlyReady;
      treadEl.classList.toggle('on', S.onlyReady);
      treadEl.setAttribute('aria-pressed', String(S.onlyReady));
      S.currentPage = 1;
      if (S.kbdCardIdx >= 0) { S.kbdCardIdx = -1; S.kbdAnchor = -1; }
      if (S.lastResults && S.lastResults.length) renderResults(S.lastResults);
    });
  }
  if (!paguEl) return;
  let t = null;
  const apply = () => {
    const raw = paguEl.value.trim();
    S.pagu = parsePagu(raw);
    if (paguBoxEl) {
      paguBoxEl.classList.toggle('has-value', S.pagu != null);
      paguBoxEl.classList.toggle('is-invalid', !!raw && S.pagu == null);
    }
    if (paguClearEl) paguClearEl.hidden = !raw;
    if (S.lastResults && S.lastResults.length) renderResults(S.lastResults);
  };
  paguEl.addEventListener('input', () => {
    // Angka murni diberi pemisah ribuan sambil mengetik; "150jt" dst dibiarkan apa adanya.
    if (/^[\d.]+$/.test(paguEl.value) && /\d/.test(paguEl.value)) {
      const digits = paguEl.value.replace(/\./g, '');
      if (digits.length <= 13) paguEl.value = Number(digits).toLocaleString('id-ID');
    }
    clearTimeout(t); t = setTimeout(apply, 120);
  });
  paguEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); S.searchInput.focus(); }          // ketik pagu -> Enter -> langsung cari berikutnya
    else if (e.key === 'Escape') { if (paguEl.value) { paguEl.value = ''; apply(); } else S.searchInput.focus(); }
  });
  if (paguClearEl) paguClearEl.addEventListener('click', () => { paguEl.value = ''; apply(); paguEl.focus(); });
})();

// SEARCH
let searchSeq = 0;
const terbaru = createTerbaruSaja(); // pembatal request pencarian sebelumnya (lihat terbaru-saja.js)
// Baris meta di atas hasil: "N produk ditemukan (M produk belum firm disembunyikan) [Tampilkan]".
// Opsi tampilkan cuma berlaku untuk query yang sama (S.showNotFirmQ) — cari kata lain, balik
// disembunyikan lagi, biar produk belum firm gak nyangkut tampil terus tanpa disadari.
function setSearchMeta(base, notFirmCount, showingNotFirm, extraNote) {
  S.metaEl.textContent = base;
  if (notFirmCount) {
    S.metaEl.append(showingNotFirm ? ` (termasuk ${notFirmCount} belum firm) ` : ` (${notFirmCount} produk belum firm disembunyikan) `);
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = showingNotFirm ? 'Sembunyikan' : 'Tampilkan';
    b.style.cssText = 'background:none;border:none;padding:0;font:inherit;color:var(--accent,#1D5BD4);text-decoration:underline;cursor:pointer';
    b.addEventListener('click', () => {
      S.showNotFirmQ = showingNotFirm ? null : (S.rawCache && S.rawCache.q);
      runSearch({ reuse: true }); // pakai hasil RPC yang sama, gak fetch ulang
    });
    S.metaEl.append(b);
  }
  if (extraNote) S.metaEl.append(extraNote);
}
// ---- Dictionary (hemat resource) ----
// RPC search_dictionary_hits relatif mahal (~0,5 dtk: hitung ulang istilah dari riwayat permintaan). Jadi:
//  1. dipanggil SETELAH hasil biasa tampil, dan cuma kalau user berhenti mengetik (jeda DICT_DELAY_MS —
//     seluruh ketikan yang keburu diganti dibuang lewat searchSeq, gak sampai ke database);
//  2. dilewati untuk query yang jelas gak butuh: <3 huruf, kode produk (satu kata + angka), atau
//     pencarian biasa sudah dapat kecocokan persis (score 1000);
//  3. di-cache di browser 5 menit per query (istilah yang sama berulang gak nembak DB lagi).
const DICT_DELAY_MS = 450;
const DICT_CACHE_TTL = 5 * 60 * 1000;
const dictHitsCache = new Map(); // key -> { t, rows }
function dictPerluDicek(q, dataRaw) {
  const t = (q || '').trim();
  if (t.length < 3) return false;
  if (!/\s/.test(t) && /\d/.test(t)) return false;           // kemungkinan kode produk
  if (dataRaw && dataRaw.some(r => r.score >= 1000)) return false; // sudah ada kecocokan persis
  return true;
}
async function getDictHits(q, args) {
  const key = [q.trim().toLowerCase(), args.p_tipe || '', args.only_akd ? 1 : 0, args.only_kfa ? 1 : 0].join('|');
  const hit = dictHitsCache.get(key);
  if (hit && Date.now() - hit.t < DICT_CACHE_TTL) return hit.rows;
  let rows = [];
  try {
    const { data, error } = await S.rpc('search_dictionary_hits', args);
    if (!error && Array.isArray(data)) rows = data;
  } catch (e) { /* fungsi belum di-deploy / error: abaikan, pencarian biasa tetap jalan */ }
  if (dictHitsCache.size > 100) dictHitsCache.delete(dictHitsCache.keys().next().value);
  dictHitsCache.set(key, { t: Date.now(), rows });
  return rows;
}
S.getDictHits = getDictHits;
// Gabungkan hasil Dictionary ke daftar yang sudah tampil: yang sudah ada cuma diberi label & dinaikkan,
// yang belum ada ditambahkan di atas. Patuh filter yang sama dengan hasil biasa (firm / Verified).
async function mergeDictHits(q, args, dataRaw, mySeq) {
  if (!dictPerluDicek(q, dataRaw)) return;
  await new Promise(r => setTimeout(r, DICT_DELAY_MS));
  if (mySeq !== searchSeq) return; // user sudah mengetik lagi / pencarian lain jalan: gak usah nembak DB
  const hits = await getDictHits(q, args);
  if (!hits.length || mySeq !== searchSeq) return;
  const byKode = new Map(S.lastResults.map(r => [r.kode_produk, r]));
  const flagged = [], fresh = [];
  for (const h of hits) {
    const ex = byKode.get(h.kode_produk);
    if (ex) { ex.dict_istilah = h.dict_istilah; ex.dict_skor = h.dict_skor; flagged.push(ex); }
    else fresh.push(h);
  }
  let freshOk = S.filterFirm(fresh, S.modeSwasta);
  if (S.onlyVerified) freshOk = freshOk.filter(S.isVerified);
  if (S.onlyLink) freshOk = freshOk.filter(r => S.cleanLinkV6(r.link_v6));
  await enrichBrand(freshOk); // brand hasil Dictionary (maks 10 baris, 1 query kecil)
  if (mySeq !== searchSeq) return;
  if (S.selectedBrand) freshOk = freshOk.filter(r => r.brand === S.selectedBrand);
  if (!flagged.length && !freshOk.length) return;
  freshOk.forEach(r => { r.stok_pending = true; });
  // Kalau pencarian biasa SUDAH punya kecocokan penuh (score >= 80 = semua kata ketemu; kecocokan sebagian
  // kena penalti -200), hit Dictionary jangan menyalip ke atas: semuanya skor 1000 tanpa peduli nama produknya
  // (mis. "minor" -> MAYOR S. dari riwayat customer menimpa "MINOR S."). Badge Dictionary tetap tampil,
  // yang belum ada di hasil utama ditaruh di bawah. Dictionary hanya menyalip kalau hasil utama lemah/kosong
  // (kasus "korentang" -> Forceps).
  const mainStrong = !!(dataRaw && dataRaw.some(r => r.score >= 80));
  if (S.rawCache && S.rawCache.q === q) {
    const rest = S.rawCache.data.filter(r => !hits.some(h => h.kode_produk === r.kode_produk));
    S.rawCache.data = mainStrong ? [...S.rawCache.data.filter(r => !fresh.includes(r)), ...fresh] : [...fresh, ...rest];
  }
  if (mainStrong) {
    S.lastResults = [...S.lastResults, ...freshOk]; // flagged tetap di posisi skor aslinya
  } else {
    const top = new Set([...freshOk, ...flagged]);
    S.lastResults = [...freshOk, ...flagged, ...S.lastResults.filter(r => !top.has(r))];
  }
  applySort();
  S.currentPage = 1;
  renderResults(S.lastResults); // renderResults juga memperbarui angka "N produk ditemukan" (lihat syncMetaView)
  if (freshOk.length) {
    await Promise.race([Promise.resolve(S.enrichResultsWithStok(freshOk)).catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
    freshOk.forEach(r => { delete r.stok_pending; });
    if (mySeq === searchSeq) { applySort(); renderResults(S.lastResults); }
  }
}

// ---- Typo: koreksi kata lewat RPC suggest_koreksi_query (kamus kata katalog + pg_trgm) ----
// Cuma dipanggil kalau hasil kosong/sedikit. Gagal/belum di-deploy -> null (diam-diam, pencarian tetap jalan).
const koreksiCache = new Map(); // q -> koreksi | null
async function cariKoreksi(q) {
  if (koreksiCache.has(q)) return koreksiCache.get(q);
  let fix = null;
  try {
    const { data, error } = await S.rpc('suggest_koreksi_query', { q });
    const row = !error && data ? (Array.isArray(data) ? data[0] : data) : null;
    if (row && row.berubah && row.koreksi && row.koreksi.trim() && row.koreksi.trim() !== q.trim().toLowerCase()) fix = row.koreksi.trim();
  } catch (e) { /* abaikan */ }
  koreksiCache.set(q, fix);
  return fix;
}
async function runSearch(opts) {
  const qInput = S.searchInput.value.trim();
  if (!qInput) { S.corrected = null; reset(); return; }
  persistCari(); // F5-safe: ketikan + filter terakhir disimpan (lihat cari-state.js)
  // q = kata yang benar-benar dicari. Biasanya = ketikan; kalau tadi sudah dikoreksi otomatis, tetap pakai koreksinya
  // (mis. toggle "Tampilkan belum firm" memanggil runSearch({reuse:true})).
  let q = qInput;
  if (opts && opts.qOverride) q = opts.qOverride;
  else if (opts && opts.reuse && S.corrected && S.corrected.from === qInput) q = S.corrected.to;
  else S.corrected = null;
  if (!(opts && opts.reuse)) S.grubTampil = GRUB_DEFAULT; // pencarian baru = kembali ke set reguler; memilih Project/Anomali harus sadar
  const mySeq = ++searchSeq; // request lama yang telat balik nanti diabaikan, bukan nimpa hasil yang lebih baru
  const signal = terbaru.mulai(); // ...dan request jaringannya DIBATALKAN (bukan cuma diabaikan): ketik cepat tidak menumpuk RPC berat
  // OPERATOR (| ATAU, -kata KECUALI, "frasa", spek:kata) — dibaca di sini; ketikan biasa (adaOperator=false)
  // lewat jalur lama persis seperti sebelumnya. Hanya ketikan asli yang dibaca (bukan hasil koreksi typo).
  const op = (q === qInput) ? bacaKetikan(qInput) : null;
  const modeOp = !!(op && op.adaOperator);
  if (modeOp && !op.valid) {
    S.errEl.style.display = 'none'; S.hintEl.style.display = 'none';
    S.loadingEl.style.display = 'none'; S.resultsEl.innerHTML = '';
    S.emptyEl.style.display = 'block'; S.metaEl.textContent = op.pesan;
    delete S.metaEl.dataset.nav; S.acBox.style.display = 'none';
    return;
  }
  S.errEl.style.display = 'none';
  S.hintEl.style.display = 'none';
  renderSkeletons(Math.min(S.lastResults.length || 6, S.RESULTS_PER_PAGE));
  S.loadingEl.style.display = 'block';
  S.resultsEl.innerHTML = '';
  S.emptyEl.style.display = 'none';
  S.metaEl.textContent = '';
  let dataRaw, error;
  let disetCatatan = [];
  if (opts && opts.reuse && S.rawCache && S.rawCache.q === q) {
    dataRaw = S.rawCache.data; error = null; disetCatatan = S.rawCache.catatan || []; // toggle "Tampilkan belum firm": hasil RPC yang sama
  } else {
    // Jalur utama = pencarian lama (cepat). Dictionary TIDAK ditunggu: ditambahkan belakangan oleh
    // mergeDictHits() (lihat bawah) — hemat resource & hasil biasa tetap instan.
    // Mode operator: SATU panggilan ke RPC search_produk_operator (kolom hasil sama dengan RPC lama).
    try {
    if (modeOp && (op.diset.length || op.notDiset.length)) {
      // `diset:` = "di SET mana saja produk ini ada?" — jalur sendiri (lihat cari-diset.js). Hasil tetap baris SET
      // dengan kolom yang sama seperti pencarian biasa, jadi seluruh kode di bawah (filter, kartu, paginasi) tidak berubah.
      const r = await cariSetMemuat(op, {
        rpc: (nama, params) => S.rpc(nama, params, { signal }),
        rest: async (path) => {
          const res = await S.sesiFetch(path, { signal });
          if (!res.ok) throw new Error(`HTTP ${res.status} (${path.split('?')[0]})`);
          return res.json();
        }
      });
      dataRaw = r.data; error = r.error; disetCatatan = r.catatan;
    } else {
      ({data: dataRaw, error} = modeOp
        ? await S.rpc('search_produk_operator', { p_query: op.json, p_tipe: S.selectedTipe, only_akd: S.onlyAkd, only_kfa: false }, { signal })
        : await S.rpc('search_produk_dengan_harga', { q, p_tipe: S.selectedTipe, only_akd: S.onlyAkd, only_kfa: false }, { signal }));
    }
    } catch (err) {
      // Dibatalkan oleh pencarian yang lebih baru (atau kotak cari dikosongkan) = bukan error: pencarian pengganti yang
      // mengurus layar. Error sungguhan (jaringan, 401) tetap dilempar seperti sebelumnya.
      if (isAbort(err) || mySeq !== searchSeq) return;
      throw err;
    }
    if (!error) S.rawCache = { q, data: dataRaw, catatan: disetCatatan };
    if (S.showNotFirmQ !== q) S.showNotFirmQ = null; // kata kunci baru -> belum firm disembunyikan lagi
  }
  // Produk belum firm (link_v6 ada catatan) disembunyikan dari hasil — lihat S.filterFirm —
  // kecuali user milih "Tampilkan" untuk query ini.
  await S.verifiedReady;
  const showingNotFirm = !S.modeSwasta && S.showNotFirmQ === q;
  let data = dataRaw ? (showingNotFirm ? dataRaw : S.filterFirm(dataRaw, S.modeSwasta)) : dataRaw;
  let notFirmCount = (dataRaw && !S.modeSwasta) ? dataRaw.filter(r => !S.isProdukFirm(r)).length : 0;
  let hiddenNote = modeOp ? ' · ' + op.terjemah : ''; // "terjemahan" operator tampil di baris meta
  if (disetCatatan.length) hiddenNote += ' · ' + disetCatatan.join(' ');
  if (S.onlyVerified && data) {
    const sebelum = data.length;
    data = data.filter(S.isVerified);
    hiddenNote += ` (${sebelum - data.length} non-Verified disembunyikan)`;
  }
  if (S.onlyLink && data) {
    const sebelum = data.length;
    data = data.filter(r => S.cleanLinkV6(r.link_v6));
    hiddenNote += ` (${sebelum - data.length} tanpa link disembunyikan)`;
  }
  if (mySeq !== searchSeq) return; // sudah ada pencarian lebih baru — buang hasil basi ini

  S.loadingEl.style.display = 'none'; // FIX: matikan loading begitu response datang (sebelum branching)

  if (error) {
    S.acBox.style.display = 'none';
    const msg = error.message || JSON.stringify(error);
    if (msg.includes('timeout') || msg.includes('canceling')) {
      S.emptyEl.style.display='block';
      S.metaEl.textContent='Pencarian timeout — coba kata kunci lebih spesifik';
    } else {
      const offlineHint = (!navigator.onLine) ? ' Sepertinya koneksi internet kamu sedang terputus.' : '';
      S.errEl.innerHTML = `<div>Gagal mencari: ${S.escapeHtmlAttr(msg)}.${offlineHint}</div><button type="button" id="err-retry-btn" style="margin-top:6px;background:none;border:1px solid var(--danger-border);color:var(--danger);border-radius:6px;padding:4px 10px;font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit">Coba lagi</button>`;
      S.errEl.style.display='block';
      const retryBtn = document.getElementById('err-retry-btn');
      if (retryBtn) retryBtn.addEventListener('click', () => { S.errEl.style.display='none'; runSearch(); });
    }
    return;
  }
  // Katalog kosong ≠ pasti tidak ada. Istilah customer ("korentang") sering beda dari nama katalog
  // ("Forceps …"), jadi pencarian utama kosong, padahal riwayat TERPENUHI pernah memasangkannya.
  // Dulu Dictionary cuma dipanggil kalau hasil utama TIDAK kosong (mergeDictHits), jadi kasus ini lolos.
  // Sekarang dicek di sini, SEBELUM koreksi typo: riwayat nyata lebih bisa dipercaya daripada tebakan
  // trigram, dan koreksi diam-diam bisa membelokkan query ke kata lain. Satu RPC, di-cache, dan hanya
  // jalan kalau hasil kosong (query normal tidak membayar apa-apa).
  let dictRescued = false;
  // Mode operator: Dictionary & koreksi typo tidak ikut (keduanya menulis ulang SELURUH ketikan, bisa merusak operator).
  if ((!data || !data.length) && !modeOp && dictPerluDicek(q, null)) {
    const hits = await getDictHits(q, { q, p_tipe: S.selectedTipe, only_akd: S.onlyAkd, only_kfa: false });
    if (mySeq !== searchSeq) return;
    let fromDict = showingNotFirm ? hits : S.filterFirm(hits, S.modeSwasta);
    if (!S.modeSwasta) notFirmCount = hits.filter(r => !S.isProdukFirm(r)).length;
    if (S.onlyVerified) {
      const sebelum = fromDict.length;
      fromDict = fromDict.filter(S.isVerified);
      if (sebelum > fromDict.length) hiddenNote += ` (${sebelum - fromDict.length} non-Verified disembunyikan)`;
    }
    if (S.onlyLink) {
      const sebelum = fromDict.length;
      fromDict = fromDict.filter(r => S.cleanLinkV6(r.link_v6));
      if (sebelum > fromDict.length) hiddenNote += ` (${sebelum - fromDict.length} tanpa link disembunyikan)`;
    }
    if (fromDict.length) {
      data = fromDict;
      dictRescued = true;
      hiddenNote += ' — cocok dengan riwayat istilah customer';
    }
  }
  if ((!data || !data.length) && !modeOp && !S.corrected && !(opts && opts.noCorrect)) {
    const fix = await cariKoreksi(q);
    if (mySeq !== searchSeq) return;
    if (fix) { S.corrected = { from: qInput, to: fix }; return runSearch({ qOverride: fix }); }
  }
  // BRAND: kalau semua brand sudah ada di cache (atau ada brand yang dipilih) tunggu — tanpa network kalau cache penuh.
  // Kalau belum dan gak ada filter brand, hasil tetap tampil duluan; brand menyusul bareng badge stok (lihat bawah).
  if (data && data.length) {
    if (S.selectedBrand || data.every(r => brandCache.has(r.kode_produk))) {
      await enrichBrand(data);
      if (mySeq !== searchSeq) return;
      S.brandCounts = countBrand(data);
      if (S.selectedBrand) {
        const sebelum = data.length;
        data = data.filter(r => r.brand === S.selectedBrand);
        hiddenNote += ` (${sebelum - data.length} brand lain disembunyikan)`;
        if (!data.length) {
          renderBrandPills();
          S.emptyEl.style.display = 'block';
          setSearchMeta(`Tidak ada hasil brand ${brandLabel(S.selectedBrand)} untuk "${qInput}"`, notFirmCount, showingNotFirm, ` (${sebelum} produk brand lain disembunyikan — klik pill brand untuk menampilkan semua)`);
          delete S.metaEl.dataset.nav; S.acBox.style.display = 'none';
          return;
        }
      }
    } else {
      S.brandCounts = null;
    }
  } else {
    S.brandCounts = null;
  }
  renderBrandPills();
  if (!data || !data.length) { S.emptyEl.style.display='block'; setSearchMeta('Tidak ada hasil untuk "'+qInput+'"', notFirmCount, showingNotFirm, hiddenNote); delete S.metaEl.dataset.nav; S.acBox.style.display='none'; return; }
  S.lastResults = data;
  // PERF: dulu di sini `await enrichResultsWithStok()` DULU baru render, jadi tiap pencarian
  // nunggu 1 round trip tambahan cuma buat badge stok. Sekarang hasil langsung tampil dengan
  // badge "Cek stok…", stok di-fetch di belakang, lalu kartu di-render ulang.
  data.forEach(r => { r.stok_pending = true; });
  S.sortSelect.style.display = 'inline-block';
  applySort();
  S.currentPage = 1;
  let metaExtra = hiddenNote;
  if (S.corrected && S.corrected.to === q) {
    // Hasil dari koreksi otomatis: kasih tau + jalan balik ke pencarian persis
    const frag = document.createDocumentFragment();
    frag.append(hiddenNote || '', ` — menampilkan hasil untuk "${q}". `);
    const bk = document.createElement('button');
    bk.type = 'button'; bk.textContent = `Cari "${qInput}" saja`;
    bk.style.cssText = 'background:none;border:none;padding:0;font:inherit;color:var(--accent,#1D5BD4);text-decoration:underline;cursor:pointer';
    bk.addEventListener('click', () => { S.corrected = null; runSearch({ noCorrect: true }); });
    frag.append(bk);
    metaExtra = frag;
  }
  setSearchMeta(data.length + ' produk ditemukan', notFirmCount, showingNotFirm, metaExtra);
  S.metaEl.dataset.nav = '1';
  // Hasil sedikit & belum dikoreksi: tawarkan "Maksud kamu…?" (async, gak menahan render)
  if (!modeOp && !S.corrected && !dictRescued && data.length <= 2 && !(opts && opts.noCorrect)) { // hasil dari riwayat = sudah istilah customer yang valid, gak perlu tebakan typo (hemat 1 RPC)
    cariKoreksi(q).then(fix => {
      if (!fix || mySeq !== searchSeq || S.corrected) return;
      S.metaEl.append(' Maksud kamu: ');
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = fix;
      b.style.cssText = 'background:none;border:none;padding:0;font:inherit;font-weight:600;color:var(--accent,#1D5BD4);text-decoration:underline;cursor:pointer';
      b.addEventListener('click', () => { S.corrected = { from: qInput, to: fix }; runSearch({ qOverride: fix }); });
      S.metaEl.append(b, '?');
    });
  }
  S.kbdCardIdx = -1; S.kbdAnchor = -1;
  renderResults(S.lastResults);
  if (!dictRescued && !modeOp) mergeDictHits(q, { q, p_tipe: S.selectedTipe, only_akd: S.onlyAkd, only_kfa: false }, dataRaw, mySeq); // non-blocking (kalau sudah rescue, hasilnya sudah dari Dictionary)
  if (S.pnmSettings.autoComplete) {
    renderAutocomplete(S.lastResults);
  } else {
    S.acBox.style.display = 'none';
    S.acBox.innerHTML = '';
    S.acItems = []; S.acIndex = -1;
  }

  // Batas tunggu stok: di koneksi jelek fetch bisa macet lama. Lewat batas ini badge jatuh ke
  // "Stok: -" (sama kayak dulu kalau fetch stok gagal) dan tombol Tambah dibuka lagi — gak nyangkut.
  const STOK_TIMEOUT_MS = 5000;
  let timedOut = false;
  const needBrandLater = !S.selectedBrand && !data.every(r => brandCache.has(r.kode_produk)); // brand menyusul bareng stok
  const enrich = Promise.all([
    Promise.resolve(S.enrichResultsWithStok(data)).catch(() => { /* stok cuma nice-to-have */ }),
    needBrandLater ? enrichBrand(data) : null
  ]).then(() => {
    if (needBrandLater && mySeq === searchSeq) { S.brandCounts = countBrand(data); renderBrandPills(); }
  });
  const timer = new Promise(res => setTimeout(() => { timedOut = true; res(); }, STOK_TIMEOUT_MS));
  const refreshAfterStok = () => {
    const kbdIdx = S.kbdCardIdx ?? -1;
    applySort(); // perlu kalau mode sort berbasis stok (READY/INDENT dulu); idempotent di mode lain
    renderResults(S.lastResults);
    if (kbdIdx >= 0) setKbdCard(kbdIdx, 'keep'); // jaga highlight + rentang pilihan keyboard biar gak hilang pas re-render
  };
  await Promise.race([enrich, timer]);
  data.forEach(r => { delete r.stok_pending; });
  if (mySeq !== searchSeq) return; // sudah ada pencarian lebih baru selama stok di-fetch — jangan timpa
  refreshAfterStok();
  // Stok telat (lewat batas) tapi akhirnya datang: render ulang sekali supaya badge-nya ikut benar.
  if (timedOut) enrich.then(() => { if (mySeq === searchSeq) refreshAfterStok(); });
}

// SORT
function applySort() {
  const useLinkPriority = S.prioritizeLink && !S.modeSwasta;

  if (S.sortMode === 'relevance') {
    if (useLinkPriority) {
      S.lastResults = [...S.lastResults].sort((a, b) => {
        return S.katalogRank(a) - S.katalogRank(b); // verified > link bersih > lainnya; stable sort: urutan relevansi asli tetap terjaga di tiap grup
      });
    }
    return; // urutan asli dari backend (score DESC), atau sudah dipartisi link_v6 di atas
  }

  if (S.sortMode === 'stok_ready_dulu' || S.sortMode === 'stok_indent_dulu') {
    // urutan: READY -> INDENT -> tanpa data stok (paling bawah), lalu tie-break by qty desc
    const rank = (status) => status === 'READY' ? 0 : status === 'INDENT' ? 1 : 2;
    const dirFlip = S.sortMode === 'stok_indent_dulu';
    S.lastResults.sort((a, b) => {
      let ra = rank(a.stok_status), rb = rank(b.stok_status);
      if (dirFlip) {
        // tukar urutan READY/INDENT, tapi "tanpa data" tetap paling bawah
        if (ra < 2) ra = ra === 0 ? 1 : 0;
        if (rb < 2) rb = rb === 0 ? 1 : 0;
      }
      if (ra !== rb) return ra - rb;
      return (b.stok_qty || 0) - (a.stok_qty || 0);
    });
    return;
  }

  const field = S.modeSwasta ? 'harga_swasta' : 'harga_ekat';
  const dir = S.sortMode === 'harga_asc' ? 1 : -1;
  S.lastResults.sort((a, b) => {
    if (useLinkPriority) {
      const aHas = S.katalogRank(a);
      const bHas = S.katalogRank(b);
      if (aHas !== bHas) return aHas - bHas;
    }
    const av = a[field], bv = b[field];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;  // produk tanpa harga ditaruh paling bawah
    if (bv == null) return -1;
    return (av - bv) * dir;
  });
}

// Badge status e-Katalog per kartu hasil. Hijau "Ada di e-Katalog v6" HANYA
// buat link bersih (URL doang). Link yang ada catatan tambahan (mis. "UPDATE
// HARGA TAPI MASIH NYANTOL ORDERAN") sengaja TIDAK dianggap ada di e-Katalog —
// harganya belum tentu valid — jadi dikasih badge kuning + isi catatannya.
function katalogBadgeHtml(r) {
  const L = S.parseLinkV6(r.link_v6);
  const verified = S.isVerified(r);
  const vIcon = verified ? ' <i class="ti ti-rosette-discount-check-filled" style="font-size:13px;color:#1d9bf0" title="Verified Product — tayang di INAPROC"></i>' : '';
  if (L.state === 'bersih') {
    return `<a href="${S.escapeHtmlAttr(L.url)}" target="_blank" rel="noopener" class="badge-katalog-yes" data-role="link-katalog" title="Ada di e-Katalog v6 — klik untuk membuka"><i class="ti ti-circle-check" style="font-size:12px"></i> e-Kat v6${vIcon}</a>`;
  }
  if (verified && L.state !== 'catatan') {
    // tayang & verified di INAPROC, tapi Link V6 belum diisi di database kita
    return `<span class="badge-katalog-yes" data-role="verified-tanpa-link" title="Sudah Verified di INAPROC, Link V6 belum diisi di CRUD Produk"><i class="ti ti-rosette-discount-check-filled" style="font-size:13px;color:#1d9bf0"></i> Verified INAPROC · Link V6 belum diisi</span>`;
  }
  if (L.state === 'catatan') {
    const ringkas = L.catatan.length > 48 ? L.catatan.slice(0, 48) + '…' : L.catatan;
    const tip = 'Link V6 belum bersih — ada catatan: ' + L.catatan;
    return `<span class="badge-katalog-no" data-role="link-katalog-catatan" title="${S.escapeHtmlAttr(tip)}" style="color:var(--amber-text,#8a5314);border-color:var(--amber,#c97c2a);background:var(--amber-bg,#fbf0de)"><i class="ti ti-alert-circle" style="font-size:12px"></i> Link V6 ada catatan${ringkas ? ': ' + S.escapeHtmlAttr(ringkas) : ''}</span>`;
  }
  if (r.status_inaproc === 'Disetujui') {
    return `<span class="badge-katalog-no" title="Disetujui INAPROC — siap dibuatkan Link V6" style="color:var(--rust-text,#8F3620);border-color:var(--rust,#B8492F);background:var(--rust-bg,#FBE8E2)"><i class="ti ti-alert-triangle" style="font-size:12px"></i> Disetujui INAPROC — siap dibuatkan Link V6!</span>`;
  }
  return `<span class="badge-katalog-no" title="Belum ada di e-Katalog"><i class="ti ti-circle-x" style="font-size:12px"></i> Belum di e-Kat</span>`;
}

// Label tombol lampiran di KARTU hasil: ringkas (ikon + jumlah item). Dialog/Dictionary tetap pakai
// setLampiranLabelText ("Lihat Lampiran · N item") — jangan disatukan, ruangnya beda.
// Hanya angka (tanpa kata "item"): deretan ikon di kolom kanan sudah penuh. Angka belum ada -> kosong; ikon + tooltip tetap menjelaskan.
function lampiranCardLabel(n) { return n != null ? String(n) : ''; }

function renderResults(data) {
  // Filter "Ready" = filter tampilan atas hasil yang sudah ada (lihat blok FILTER TAMBAHAN di atas).
  renderGrubPills(data);
  const grub = saringGrub(data, S.grubTampil);
  data = grub.tampil;
  if (!data.length && grub.tersembunyi) {
    S.kbdCardIdx = -1; S.kbdAnchor = -1;
    S.resultsEl.innerHTML = `<div class="rcard-none"><span>Hanya ada ${grub.tersembunyi} produk non-reguler (Project/Mikom/Anomaly) untuk pencarian ini.</span><button type="button" class="rcard-none-btn" data-act="show-grub">Tampilkan semua</button></div>`;
    const showGrub = S.resultsEl.querySelector('[data-act="show-grub"]');
    if (showGrub) showGrub.addEventListener('click', () => { S.grubTampil = GRUB_SEMUA; S.currentPage = 1; renderResults(S.lastResults); });
    syncMetaView(0, 0, grub.tersembunyi);
    renderPagination(0);
    return;
  }
  const totalSemua = data.length;
  if (S.onlyReady) data = data.filter(isReadyRow);
  const disaringReady = S.onlyReady ? totalSemua - data.length : 0;
  syncMetaView(data.length, disaringReady, grub.tersembunyi);
  if (!data.length && totalSemua) {
    S.kbdCardIdx = -1; S.kbdAnchor = -1;
    S.resultsEl.innerHTML = `<div class="rcard-none"><span>Tidak ada yang Ready dari ${totalSemua} hasil.</span><button type="button" class="rcard-none-btn" data-act="show-all">Tampilkan semua</button></div>`;
    const showAll = S.resultsEl.querySelector('[data-act="show-all"]');
    if (showAll) showAll.addEventListener('click', () => { if (treadEl) treadEl.click(); });
    renderPagination(0);
    return;
  }
  // clamp currentPage kalau data berubah (misal abis filter) jadi lebih pendek dari halaman aktif
  const totalPages = Math.max(1, Math.ceil(data.length / S.RESULTS_PER_PAGE));
  if (S.currentPage > totalPages) S.currentPage = totalPages;
  if (S.currentPage < 1) S.currentPage = 1;
  persistCari(); // halaman / urutan / Ready / Pagu / Swasta berubah -> semuanya lewat sini
  const start = (S.currentPage - 1) * S.RESULTS_PER_PAGE;
  const pageData = data.slice(start, start + S.RESULTS_PER_PAGE);
  const tahunIni = new Date().getFullYear();
  const tipeCampur = new Set(data.map(x => (x.tipe || '').toUpperCase())).size > 1;

  S.resultsEl.innerHTML = pageData.map((r, i) => {
    const inClip = S.clipboard.some(c => c.kode_produk === r.kode_produk);
    const isSet = r.tipe && r.tipe.toUpperCase() === 'SET';
    const hargaTampil = S.modeSwasta ? r.harga_swasta : r.harga_ekat;
    const tahunTampil = S.modeSwasta ? r.tahun_harga_swasta : r.tahun_harga;
    const stokBadge = S.stokBadgeHtml(r, isSet);
    // SECURITY FIX 2026-08-14 (+ diperluas hari ini): konsisten dengan
    // renderClipItemHtml — escape SEMUA field yang datang dari DB (bisa
    // diisi manual lewat CRUD Produk oleh staf manapun) sebelum masuk
    // innerHTML/atribut, bukan cuma nama_produk. kode_produk/kode_asli/
    // no_akd/tipe semuanya kolom teks bebas di database — kalau
    // salah satunya kebetulan diisi karakter HTML (sengaja atau gak),
    // tanpa escape ini bakal jadi stored XSS yang nyerang SEMUA user lain
    // yang buka hasil pencarian yang sama, bukan cuma yang ngisi datanya.
    const kode = S.escapeHtmlAttr(r.kode_produk||'');
    const kodeAsli = S.escapeHtmlAttr(r.kode_asli||'');
    const namaEsc = S.escapeHtmlAttr(r.nama_produk||'');
    const noAkdEsc = S.escapeHtmlAttr(r.no_akd||'');
    // Kode asli (kode vendor) menggantikan KFA di baris meta. Disembunyikan kalau kosong atau sama dengan kode produk
    // (tidak ada gunanya menampilkan nilai yang sama dua kali).
    const adaKodeAsli = !!(r.kode_asli && String(r.kode_asli).trim() && String(r.kode_asli).trim().toLowerCase() !== String(r.kode_produk || '').trim().toLowerCase());
    const tipeEsc = S.escapeHtmlAttr(r.tipe||'');
    const tahunEsc = S.escapeHtmlAttr(String(tahunTampil || ''));

    // HARGA + baris kecil di bawahnya. Ada pagu -> selisih terhadap pagu; tanpa pagu -> tahun harga
    // (kuning kalau bukan tahun ini, supaya harga basi kelihatan tanpa perlu dibaca).
    const hargaNum = hargaTampil ? Number(hargaTampil) : null;
    const adaPagu = S.pagu != null && hargaNum != null && Number.isFinite(hargaNum);
    const selisih = adaPagu ? hargaNum - S.pagu : 0;
    const lebihPagu = adaPagu && selisih > 0;
    const priceHtml = hargaNum
      ? `<span class="rcard-price${lebihPagu ? ' is-over' : ''}" data-copy="${S.escapeHtmlAttr(S.rupiah(hargaNum))}" data-copy-label="Harga" title="${S.modeSwasta ? 'Harga swasta' : 'Harga e-Katalog'}${tahunEsc ? ' ' + tahunEsc : ''} — klik untuk salin">${S.rupiah(hargaNum)}</span>`
      : `<span class="rcard-price is-empty">${S.modeSwasta ? 'Harga swasta belum ada' : 'Harga belum ada'}</span>`;
    let subHtml = '';
    if (adaPagu) {
      subHtml = selisih === 0
        ? `<span class="rcard-sub is-ok" title="Pagu ${S.escapeHtmlAttr(S.rupiah(S.pagu))}">pas pagu</span>`
        : `<span class="rcard-sub ${lebihPagu ? 'is-over' : 'is-ok'}" title="Pagu ${S.escapeHtmlAttr(S.rupiah(S.pagu))}">${lebihPagu ? 'lebih ' : 'sisa '}${rupiahRingkas(selisih)}</span>`;
    } else if (hargaNum && tahunEsc) {
      const basi = Number(tahunTampil) < tahunIni;
      subHtml = `<span class="rcard-sub${basi ? ' is-stale' : ''}" title="${basi ? 'Harga tahun ' + tahunEsc + ' — bukan tahun ini' : 'Tahun harga'}">Harga ${tahunEsc}</span>`;
    }

    const ctaHtml = inClip
      ? `<button type="button" class="btn-clip-toggle in-clip" data-kode="${kode}" data-action="remove" title="Sudah di Konversi — klik untuk keluarkan"><i class="ti ti-circle-check"></i><span>Di Konversi</span></button>`
      : `<button type="button" class="btn-clip-toggle" data-kode="${kode}" data-action="add" title="Tambahkan ke Konversi"><i class="ti ti-plus"></i><span>Tambah</span></button>`;

    // Penanda di samping nama: hanya yang memang membedakan produk ini dari yang lain.
    // Jenis (Set/Unit/Instrumen) cuma ditampilkan kalau hasilnya CAMPUR jenis — kalau semuanya sama (mis. semua Set), label itu cuma bising.
    const tipeUp = (r.tipe || '').toUpperCase();
    const tipeLabel = tipeUp === 'SET' ? 'Set' : tipeUp === 'UNIT' ? 'Unit' : tipeUp === 'INSTRUMENT' ? 'Instrumen' : tipeEsc;
    const flags = [
      (r.tipe && tipeCampur) ? `<span class="rcard-flag" title="Jenis produk">${tipeLabel}</span>` : '',
      punyaGrubSet(r.tipe) ? grubSetChipHtml(r.grub_set, S.escapeHtmlAttr) : '', // REG/PRO/MIK/... untuk SET & UNIT; kosong (set ADLER / lama) = tanpa chip
      (!S.modeSwasta && !S.isProdukFirm(r)) ? `<span class="rcard-flag is-warn" title="Link V6 masih ada catatan — tidak dipakai buat konversi">Belum firm</span>` : '',
      (r._diset && r._diset.length) ? `<span class="rcard-flag" title="${S.escapeHtmlAttr(r._diset.map(x => x.itemKode.join(', ') + ' ×' + x.qty).join(' · '))}">Memuat ×${totalQty(r)}</span>` : '',
      r.dict_istilah ? `<span class="rcard-flag is-dict" title="Cocok dengan istilah di Dictionary: ${S.escapeHtmlAttr(r.dict_istilah)}"><i class="ti ti-book-2"></i>Dictionary</span>` : ''
    ].join('');

    const kunciTema = kunciBrand(r.brand); // '' = tanpa tema → tanpa garis aksen; nilai hanya dari tabel konstanta
    // Susunan: judul | status (stok, e-Kat) | harga | aksi — kolom tetap supaya stok & harga bisa dipindai lurus ke bawah.
    // Kode / AKD / kode asli hanya bahan lookup: kecil, redup, bisa diblok dobel-klik.
    return `<div class="rcard rc3${inClip?' selected':''}"${kunciTema ? ` data-brand="${kunciTema}"` : ''} data-kode="${kode}">
      <div class="rcard-title">
        <span class="rcard-name"${namaEsc ? ` data-copy="${namaEsc}" data-copy-label="Nama produk"` : ''} title="${namaEsc}${namaEsc ? ' — klik untuk salin' : ''}">${namaEsc||'—'}</span>${flags}
      </div>
      <div class="rcard-status">
        <div class="rcard-stok">${stokBadge}</div>
        <div class="rcard-kat">${S.modeSwasta ? '' : katalogBadgeHtml(r)}</div>
      </div>
      <div class="rcard-harga">${priceHtml}</div>
      <div class="rcard-cta">${ctaHtml}</div>
      <div class="rcard-meta">
        <span class="brand-slot">${brandChipHtml(r.brand, S.escapeHtmlAttr)}</span>
        <span class="mi mi-kode"${kode ? ` data-copy="${kode}" data-copy-label="Kode"` : ''} title="Kode produk — klik untuk salin"><span>${kode||'—'}</span></span>
        ${r.no_akd?`<span class="mi mi-akd" data-copy="${noAkdEsc}" data-copy-label="No. AKD" title="No. AKD — klik untuk salin"><b class="mi-lab">AKD</b><span>${noAkdEsc}</span></span>`:''}
        ${adaKodeAsli?`<span class="mi mi-asli" data-copy="${kodeAsli}" data-copy-label="Kode asli" title="Kode asli — klik untuk salin"><b class="mi-lab">ASLI</b><span>${kodeAsli}</span></span>`:''}
      </div>
      <div class="rcard-sub-wrap">${subHtml}</div>
      <div class="rcard-tools">
        <button type="button" class="rc-tool btn-banding${S.cmpPin === kode ? ' is-pin' : ' rc-tool-aux'}" data-kode="${kode}" aria-pressed="${S.cmpPin === kode}" title="${S.cmpPin === kode ? 'Batal pilih A' : S.cmpPin ? 'Jadikan B' : 'Bandingkan'}" aria-label="${S.cmpPin === kode ? 'Batal pilih A' : S.cmpPin ? 'Jadikan B untuk dibandingkan' : 'Bandingkan produk'}">${S.cmpPin === kode ? '<b class="cmp-a">A</b>' : ''}<i class="ti ti-columns-2"></i></button>
        <button type="button" class="rc-tool rc-tool-aux btn-lihat-gambar" data-kode="${kode}" data-kode-asli="${kodeAsli}" data-nama="${namaEsc}" title="Lihat gambar" aria-label="Lihat gambar"><i class="ti ti-eye"></i></button>
        <button type="button" class="rc-tool rc-tool-aux btn-copy-produk" data-kode="${kode}" title="Copy info produk" aria-label="Copy info produk"><i class="ti ti-copy"></i></button>
        <button type="button" class="rc-tool rc-tool-aux btn-edit-produk" data-kode="${kode}" title="Edit produk ini" aria-label="Edit produk ini"><i class="ti ti-settings"></i></button>
        <button type="button" class="rc-tool rc-tool-text btn-lampiran" data-kode="${kode}" data-is-set="${isSet}" title="Lihat lampiran${isSet ? ' (isi set)' : ''}" aria-label="Lihat lampiran"><i class="ti ti-file-text"></i>${isSet ? `<span data-lampiran-label="${kode}">${lampiranCardLabel(S.cachedSetItemCount(r))}</span>` : ''}</button>
      </div>
    </div>`;
  }).join('');
  // Card body SENGAJA gak punya click listener lagi (dulu klik di mana aja
  // langsung commit ke Konversi/bikin row database — lihat diskusi rebase UI).
  // Cari Cepat sekarang murni baca: lihat, Copy, atau eksplisit "Tambahkan ke
  // Konversi" lewat tombol di bawah ini, gak ada jalan lain yang nulis ke server.
  S.resultsEl.querySelectorAll('.btn-clip-toggle').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.handleClipToggleClick(btn.dataset.kode, btn.dataset.action);
    });
  });
  S.resultsEl.querySelectorAll('.btn-edit-produk').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.navigateToEditProduk(btn.dataset.kode);
    });
  });
  S.resultsEl.querySelectorAll('.btn-banding').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); S.klikBanding(btn.dataset.kode); });
  });
  S.resultsEl.querySelectorAll('.btn-lampiran').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.openLampiranModal(btn.dataset.kode, btn.dataset.isSet === 'true');
    });
  });
  // SET yang belum ada angka item-nya → ambil lazy, label tombol nyusul.
  S.hydrateSetCounts(S.resultsEl, pageData
    .filter(r => r.tipe && r.tipe.toUpperCase() === 'SET' && S.cachedSetItemCount(r) == null)
    .map(r => r.kode_produk), lampiranCardLabel);
  S.resultsEl.querySelectorAll('[data-role="link-katalog"]').forEach(a => {
    a.addEventListener('click', (e) => { e.stopPropagation(); });
  });
  S.resultsEl.querySelectorAll('.btn-lihat-gambar').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      S.openGambarModal(btn.dataset.kodeAsli, btn.dataset.kode, btn.dataset.nama);
    });
  });
  S.resultsEl.querySelectorAll('.btn-copy-produk').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyProdukToClipboard(btn.dataset.kode);
    });
  });
  pasangKlikSalin();
  renderPagination(data.length);
  if (S._kbdLastPage !== S.currentPage) { S.kbdCardIdx = -1; S.kbdAnchor = -1; S._kbdLastPage = S.currentPage; }
  if ((S.kbdCardIdx ?? -1) >= 0) setKbdCard(S.kbdCardIdx, 'keep');
}
S.renderResults = renderResults;

// ── NAVIGASI KEYBOARD HASIL PENCARIAN ──────────────────────────────────────
// Alur kerja inti = ketik → pilih → tambah → ketik lagi. Tanpa ini tiap produk
// butuh pindah ke mouse (Fitts). Saat dropdown autocomplete TERTUTUP:
//   ↓ / ↑  pindah sorotan antar kartu     Enter  tambah/keluarkan dari Konversi
//   Esc    hapus sorotan                  (ketik lagi = pencarian baru, sorotan reset)
// Saat autocomplete terbuka, perilaku lama (↓/↑/Enter pilih saran) tidak berubah.
//   Shift+↓ / Shift+↑   perluas pilihan jadi rentang kartu (kayak Shift+klik di Explorer)
//   Ctrl/⌘+C            copy info produk kartu yang disorot / seluruh rentang pilihan
//                       (sama persis isinya kayak tombol Copy; skip kalau ada teks ke-blok
//                       di kolom cari, biar Ctrl+C biasa buat teks query tetap jalan)
S.kbdCardIdx = -1;
S.kbdAnchor = -1;   // ujung lain rentang pilihan (Shift+↑↓); -1 = gak ada rentang, cuma satu sorotan
// mode: undefined = pindah biasa (rentang dibuang) · 'extend' = Shift (rentang dipertahankan/diperluas)
//       'keep' = re-render ulang, rentang dibiarkan apa adanya
function setKbdCard(idx, mode) {
  const cards = Array.from(S.resultsEl.querySelectorAll('.rcard'));
  cards.forEach(c => c.classList.remove('kbd-active', 'kbd-sel'));
  if (!cards.length || idx < 0) { S.kbdCardIdx = -1; S.kbdAnchor = -1; return; }
  const prev = S.kbdCardIdx ?? -1;
  S.kbdCardIdx = Math.min(idx, cards.length - 1);
  if (mode === 'extend') { if ((S.kbdAnchor ?? -1) < 0) S.kbdAnchor = prev >= 0 ? Math.min(prev, cards.length - 1) : S.kbdCardIdx; }
  else if (mode !== 'keep') S.kbdAnchor = -1;
  if (S.kbdAnchor >= cards.length) S.kbdAnchor = cards.length - 1;
  const c = cards[S.kbdCardIdx];
  c.classList.add('kbd-active');
  if (S.kbdAnchor >= 0 && S.kbdAnchor !== S.kbdCardIdx) {
    const lo = Math.min(S.kbdAnchor, S.kbdCardIdx), hi = Math.max(S.kbdAnchor, S.kbdCardIdx);
    for (let i = lo; i <= hi; i++) cards[i].classList.add('kbd-sel');
  }
  c.scrollIntoView({ block: 'nearest' });
}

// Kode produk yang lagi dipilih lewat keyboard, urut dari atas ke bawah.
function kbdSelectedKodes() {
  const cur = S.kbdCardIdx ?? -1;
  if (cur < 0) return [];
  const cards = Array.from(S.resultsEl.querySelectorAll('.rcard'));
  const a = (S.kbdAnchor ?? -1) >= 0 ? S.kbdAnchor : cur;
  const lo = Math.min(a, cur), hi = Math.max(a, cur);
  return cards.slice(lo, hi + 1)
    .map(c => c.querySelector('.btn-copy-produk')?.dataset.kode)
    .filter(Boolean);
}

// COPY PRODUK: kode, deskripsi, harga, link — siap paste ke WA.
// Satu kode (tombol Copy di kartu) atau array kode (Shift+↑↓ lalu Ctrl+C) — satu produk
// satu baris, kolom dipisah tab, jadi paste ke Sheets langsung rapi per baris.
// Link e-Katalog cuma relevan di mode e-Katalog — di mode Swasta link_v6
// gak ikut kecopy, konsisten sama badge katalog (baris di atas), sheet
// SUMMARY, dan sheet Kebutuhan RS di Export Excel yang juga nyembunyiin
// kolom Link pas modeSwastaOutput true.
function produkCopyLine(r) {
  const harga = S.modeSwasta ? r.harga_swasta : r.harga_ekat;
  const lines = [
    r.kode_produk || '-',
    r.nama_produk || '-',
    harga ? S.rupiah(harga) : 'Harga belum ada',
    S.modeSwasta ? '' : (S.cleanLinkV6(r.link_v6) || '')
  ];
  if (S.pnmSettings && S.pnmSettings.outputVerified && S.isVerified(r)) lines.push('Verified');
  return lines.join('\t');
}

// Salin teks polos ke clipboard (Clipboard API, fallback execCommand), lalu toast.
// Dipakai tombol Copy kartu, Ctrl+C kartu, dan klik-salin pada info kartu.
function salinTeks(text, okMsg, toastOpts) {
  function fallbackCopy(str) {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    // fallback nyuri fokus (textarea.focus) — balikin ke kolom cari biar navigasi keyboard lanjut
    try { S.searchInput.focus(); } catch (e) { /* abaikan */ }
    return ok;
  }
  const berhasil = () => S.showToast(okMsg, 'success', toastOpts);
  const gagal = () => S.showToast('Gagal menyalin, coba lagi', 'error');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => { berhasil(); return true; }).catch(() => {
      if (fallbackCopy(text)) { berhasil(); return true; }
      gagal(); return false;
    });
  }
  if (fallbackCopy(text)) { berhasil(); return Promise.resolve(true); }
  gagal();
  return Promise.resolve(false);
}

function copyProdukToClipboard(kodeOrKodes) {
  const kodes = Array.isArray(kodeOrKodes) ? kodeOrKodes : [kodeOrKodes];
  const rows = kodes.map(k => S.lastResults.find(x => x.kode_produk === k)).filter(Boolean);
  if (!rows.length) return;
  const text = rows.map(produkCopyLine).join('\n');
  const okMsg = rows.length > 1 ? `${rows.length} produk disalin ✓` : 'Disalin ke clipboard ✓';
  salinTeks(text, okMsg);
}

// KLIK-SALIN: klik nama, kode, AKD, kode asli, harga, atau status stok di kartu hasil = salin nilainya.
// Nilai dibaca dari data-copy (nilai mentah), bukan dari teks yang tampil. Link, tombol, dan stok yang
// punya popover rincian (data-set-kode) dibiarkan: itu punya aksi sendiri.
// Satu listener di #results (kartu dirender ulang tiap pencarian). Seret-blok teks (mouse bergeser
// >4px) dan klik kedua dari dobel-klik tidak menyalin, jadi memblok sebagian teks tetap bisa.
let _klikSalinTerpasang = false;
function pasangKlikSalin() {
  if (_klikSalinTerpasang || !S.resultsEl) return;
  _klikSalinTerpasang = true;
  let down = null;
  S.resultsEl.addEventListener('mousedown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  S.resultsEl.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, select, textarea, [data-role="link-katalog"]')) return;
    if (e.detail > 1) return;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    const el = e.target.closest('[data-copy], .rcard-stok .mi.stok-ready, .rcard-stok .mi.stok-indent');
    if (!el || !S.resultsEl.contains(el)) return;
    const label = el.dataset.copyLabel || 'Stok';
    const nilai = (el.dataset.copy != null ? el.dataset.copy : el.textContent).trim();
    if (!nilai) return;
    salinTeks(nilai, label + ' disalin ✓', { detail: nilai }).then((ok) => {
      if (!ok) return;
      el.classList.add('is-copied');
      setTimeout(() => el.classList.remove('is-copied'), 900);
    });
  });
}
// PAGINATION
function renderPagination(totalItems) {
  const totalPages = Math.max(1, Math.ceil(totalItems / S.RESULTS_PER_PAGE));
  if (totalPages <= 1) { S.paginationEl.innerHTML = ''; S.paginationEl.classList.add('hidden'); return; }
  S.paginationEl.classList.remove('hidden');

  function pageBtn(p, label, disabled=false) {
    const active = p === S.currentPage;
    return `<button class="page-btn${active?' active':''}" data-page="${p}"${disabled?' disabled':''}>${label}</button>`;
  }

  // selalu tampilin halaman 1, halaman terakhir, dan sekitar halaman aktif; sisanya "…"
  const pagesToShow = [...new Set([1, totalPages, S.currentPage-1, S.currentPage, S.currentPage+1])]
    .filter(p => p >= 1 && p <= totalPages)
    .sort((a,b) => a-b);

  let numberBtns = '';
  let prevP = null;
  pagesToShow.forEach(p => {
    if (prevP !== null && p - prevP > 1) numberBtns += `<span class="page-info">…</span>`;
    numberBtns += pageBtn(p, p);
    prevP = p;
  });

  const startItem = (S.currentPage - 1) * S.RESULTS_PER_PAGE + 1;
  const endItem = Math.min(S.currentPage * S.RESULTS_PER_PAGE, totalItems);

  S.paginationEl.innerHTML = `
    <span class="page-info">${startItem}–${endItem} dari ${totalItems}</span>
    ${pageBtn(S.currentPage - 1, '<i class="ti ti-chevron-left"></i>', S.currentPage === 1)}
    ${numberBtns}
    ${pageBtn(S.currentPage + 1, '<i class="ti ti-chevron-right"></i>', S.currentPage === totalPages)}
  `;

  S.paginationEl.querySelectorAll('.page-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = parseInt(btn.dataset.page, 10);
      if (!p || p < 1 || p > totalPages || p === S.currentPage) return;
      S.currentPage = p;
      renderResults(S.lastResults);
      const sc = S.panelBodyCari.querySelector('.pane-scroll');
      if (sc) sc.scrollTop = 0;
      S.panelBodyCari.closest('.panel-search')?.scrollTo?.({ top: 0 }); // HP: seluruh panel yang digulir (mobile.css), pagination ada di akhir daftar
    });
  });
}


// RESET
function reset() {
  searchSeq++;
  terbaru.batalkan(); // pencarian yang masih di jaringan tidak ada gunanya lagi
  if (!restoringCari && S.cariState) S.cariState.clear(); // kotak cari sengaja dikosongkan = tidak ada yang perlu dihidupkan lagi
  S.resultsEl.innerHTML = '';
  S.paginationEl.innerHTML = '';
  S.paginationEl.classList.add('hidden');
  S.currentPage = 1;
  S.metaEl.textContent = '';
  S.sortSelect.style.display = 'none';
  S.emptyEl.style.display = 'none';
  S.loadingEl.style.display = 'none';
  S.hintEl.style.display = 'block';
  S.errEl.style.display = 'none';
  S.acBox.style.display = 'none';
  S.brandCounts = null; renderBrandPills(); // gak ada pencarian = gak ada daftar brand (pilihan brand tetap diingat)
}

// EVENTS
S.takd.addEventListener('click', () => { S.onlyAkd=!S.onlyAkd; S.takd.classList.toggle('on',S.onlyAkd); runSearch(); });
if (S.tverif) S.tverif.addEventListener('click', () => { S.onlyVerified=!S.onlyVerified; S.tverif.classList.toggle('on',S.onlyVerified); runSearch(); });
// Pill "Ada link": cuma produk dengan link e-Katalog v6 yang bersih (sama dengan label \"Ada di e-Katalog v6\").
S.onlyLink = false;
S.tlink = document.getElementById('tlink');
if (S.tlink) S.tlink.addEventListener('click', () => {
  S.onlyLink = !S.onlyLink;
  S.tlink.classList.toggle('on', S.onlyLink);
  S.tlink.setAttribute('aria-pressed', String(S.onlyLink));
  if (S.searchInput.value.trim()) runSearch({ reuse: true }); // data RPC sama, cukup disaring ulang
});
S.tswasta.addEventListener('click', () => {
  S.modeSwasta = !S.modeSwasta;
  S.tswasta.classList.toggle('on', S.modeSwasta);
  applySort();
  S.currentPage = 1;
  if (S.lastResults.length) renderResults(S.lastResults);
});


S.sortSelect.addEventListener('change', () => {
  S.sortMode = S.sortSelect.value;
  applySort();
  S.currentPage = 1;
  renderResults(S.lastResults);
});
S.tipeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const tipe = btn.dataset.tipe;
    S.selectedTipe = (S.selectedTipe === tipe) ? null : tipe;
    S.tipeBtns.forEach(b => b.classList.toggle('on', b.dataset.tipe === S.selectedTipe));
    runSearch();
  });
});
S.clearBtn.addEventListener('click', () => { S.searchInput.value=''; S.clearBtn.style.display='none'; S.acBox.style.display='none'; reset(); S.searchInput.focus(); });

S.searchInput.addEventListener('input', () => {
  if (S.searchInput.value.trim().toLowerCase() === '/linkpalsugas') {
    S.searchInput.value = '';
    S.clearBtn.style.display = 'none';
    S.acBox.style.display = 'none';
    if (typeof window.openLinkGenModal === 'function') window.openLinkGenModal();
    return;
  }
  S.clearBtn.style.display = S.searchInput.value ? 'block' : 'none';
  if ((S.kbdCardIdx ?? -1) >= 0) setKbdCard(-1);
  clearTimeout(S.acTimer);
  S.acTimer = setTimeout(() => runSearch(), 150);
});

S.searchInput.addEventListener('keydown', e => {
  const items = S.acBox.querySelectorAll('.ac-item');
  const acOpen = S.acBox.style.display === 'block' && items.length > 0;
  if (acOpen) {
    if (e.key==='ArrowDown'){e.preventDefault();S.acIndex=Math.min(S.acIndex+1,items.length-1);items.forEach((el,i)=>el.classList.toggle('active',i===S.acIndex));}
    else if(e.key==='ArrowUp'){e.preventDefault();S.acIndex=Math.max(S.acIndex-1,-1);items.forEach((el,i)=>el.classList.toggle('active',i===S.acIndex));}
    else if(e.key==='Enter'){if(S.acIndex>=0&&items[S.acIndex])S.searchInput.value=S.acItems[S.acIndex].nama_produk;S.acBox.style.display='none';runSearch();}
    else if(e.key==='Escape')S.acBox.style.display='none';
    return;
  }
  // autocomplete tertutup → keyboard dipakai buat jalan di hasil pencarian
  const cur = S.kbdCardIdx ?? -1;
  // Ctrl/⌘+C: copy kartu yang disorot / rentang Shift+↑↓. Kalau ada teks ke-blok di kolom
  // cari, biarin Ctrl+C bawaan browser (user mau copy query-nya).
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === 'c') {
    const inp = S.searchInput;
    if (cur >= 0 && inp.selectionStart === inp.selectionEnd) {
      const kodes = kbdSelectedKodes();
      if (kodes.length) { e.preventDefault(); copyProdukToClipboard(kodes); }
    }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) { /* kombinasi lain: bukan urusan navigasi kartu */ }
  else if (e.key === 'ArrowDown' && S.resultsEl.querySelector('.rcard')) { e.preventDefault(); setKbdCard(cur + 1, e.shiftKey ? 'extend' : undefined); }
  else if (e.key === 'ArrowUp' && cur >= 0) { e.preventDefault(); setKbdCard(cur - 1, e.shiftKey ? 'extend' : undefined); }
  else if (e.key === 'Escape') { if (cur >= 0) setKbdCard(-1); S.acBox.style.display='none'; }
  else if (e.key === 'Enter') {
    const card = cur >= 0 ? S.resultsEl.querySelectorAll('.rcard')[cur] : null;
    if (card) {
      e.preventDefault();
      // Ada rentang Shift+↑↓ -> tambahkan SEMUA yang terpilih (yang sudah ada di Konversi dilewati). Tanpa rentang: tombol kartu seperti biasa.
      const range = (S.kbdAnchor ?? -1) >= 0 && S.kbdAnchor !== cur ? kbdSelectedKodes() : [];
      if (range.length > 1 && typeof S.handleClipAddMany === 'function') S.handleClipAddMany(range);
      else card.querySelector('.btn-clip-toggle')?.click();
    }
    else { S.acBox.style.display='none'; runSearch(); }
  }
});

// ---- TAHAN REFRESH (F5) ----
// Yang disimpan cuma INPUT pencarian (ketikan, filter, urutan, halaman), di sessionStorage tab ini lewat
// S.cariState (cari-state.js, dites). Hasilnya TIDAK disimpan: restoreCari() menjalankan runSearch() biasa, jadi
// stok/harga segar dan RLS tetap penjaga. Address bar tidak berubah (tidak ada ?q=). "Belum firm" sengaja tidak
// ikut disimpan: aturannya memang selalu disembunyikan lagi untuk pencarian baru.
let restoringCari = false;
function persistCari() {
  if (restoringCari || !S.cariState) return;
  S.cariState.write({
    q: S.searchInput.value, tipe: S.selectedTipe, akd: !!S.onlyAkd, verif: !!S.onlyVerified, link: !!S.onlyLink,
    ready: !!S.onlyReady, swasta: !!S.modeSwasta, brand: S.selectedBrand, urut: S.sortMode, pagu: S.pagu, hal: S.currentPage
  });
}
// Dipanggil index.js (restoreSesiIfAny) sesudah auth siap. true kalau ada pencarian yang dihidupkan.
S.restoreCari = async function restoreCari() {
  if (!S.cariState || S.searchInput.value.trim()) return false; // belum login / user sudah mengetik duluan
  const st = S.cariState.read();
  if (!st) return false;
  restoringCari = true;
  try {
    const nyala = (el, on) => { if (!el) return; el.classList.toggle('on', on); if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', String(on)); };
    S.searchInput.value = st.q;
    S.clearBtn.style.display = 'block';
    S.selectedTipe = st.tipe;
    S.tipeBtns.forEach(b => b.classList.toggle('on', b.dataset.tipe === S.selectedTipe));
    S.onlyAkd = st.akd;         nyala(S.takd, st.akd);
    S.onlyVerified = st.verif;  nyala(S.tverif, st.verif);
    S.onlyLink = st.link;       nyala(S.tlink, st.link);
    S.onlyReady = st.ready;     nyala(treadEl, st.ready);
    S.modeSwasta = st.swasta;   nyala(S.tswasta, st.swasta);
    S.selectedBrand = st.brand;
    S.sortMode = st.urut;
    S.sortSelect.value = st.urut;
    if (st.pagu != null && paguEl) {
      paguEl.value = st.pagu.toLocaleString('id-ID'); // format yang sama dengan ketikan, dibaca parsePagu()
      S.pagu = st.pagu;
      if (paguBoxEl) paguBoxEl.classList.add('has-value');
      if (paguClearEl) paguClearEl.hidden = false;
    }
    await runSearch();
    if (st.hal > 1 && S.lastResults && S.lastResults.length) { S.currentPage = st.hal; renderResults(S.lastResults); } // renderResults membatasi ke halaman terakhir yang ada
  } catch (err) {
    console.warn('konversian: gagal menghidupkan pencarian terakhir', err);
    S.cariState.clear();
  } finally {
    restoringCari = false;
  }
  persistCari();
  return true;
};

function __konvDismissAcOnOutsideClick(e) { if(!document.querySelector('.search-wrap').contains(e.target)) S.acBox.style.display='none'; }
S.__konvDismissAcOnOutsideClick = __konvDismissAcOnOutsideClick;
S.onGlobal(document, 'click', __konvDismissAcOnOutsideClick); // dilepas di suspend()/unmount(), dipasang lagi di resume()

}