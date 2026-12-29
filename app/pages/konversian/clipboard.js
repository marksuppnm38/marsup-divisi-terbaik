import { stokBadgeHtml as stokBadgeBersama } from '../../../shared/kartu-produk.js';
// Modul hasil pecahan dari konversian/index.js. State lintas-file diakses lewat objek
// 'S' yang dioper dari index.js (bukan window global; lihat `const S = {}` di mount()
// lalu install*(S) dipanggil berurutan). Referensi ke variabel/fungsi yang didefinisikan
// di file LAIN ditulis S.nama (lihat COORD LOG di index.js).
import { selisihDom, selisihDb, adaSelisihDb } from './brand-guard.js';
import { analisisBrand, teksPopupCampur, ringkasStatus, kenaDikotomi, samaIsi, potret } from './brand-sesi.js';
import { buatTeksDaftar, buatUrlWhatsApp, urlTerlaluPanjang, salinGanda, hargaSatuan, rupiahTeks } from './daftar-teks.js';
import { bandingkanFieldMaster } from './link-master.js';
import { buatGabungSesi } from './gabung-sesi.js';
import { keywordNamaFile } from './sesi-identitas.js';
import { kolomKebutuhan, adaPaguItem, nilaiPagu } from './kebutuhan-kolom.js';
import { urutkanClipboard } from './urutan-clipboard.js';
import { grubSetChipHtml, grubSetDariCache, muatGrubSet, itemPunyaGrubSet } from '../../../shared/grub-set.js';

export function installClipboard(S) {
S.gabung = buatGabungSesi(S);
// ══════════════════════════════════════════
// SESI KONVERSI: bikin "clipboard" jadi objek yang tersimpan di server,
// bukan array lokal doang. Satu sesi = satu konversi yang lagi dikerjakan,
// bisa dibuka lagi (dan dibantu tim lain) dari daftar "Konversi Berjalan".
// ══════════════════════════════════════════
const SESI_TABLE = 'sesi_konversi';
S.SESI_TABLE = SESI_TABLE;
const SESI_ITEM_TABLE = 'sesi_konversi_item';
S.SESI_ITEM_TABLE = SESI_ITEM_TABLE;
const PERMINTAAN_ITEM_TABLE = 'permintaan_item'; // tabel mentah di balik RPC get_permintaan_by_sesi/update_permintaan_item_multi — dipakai buat filter postgres_changes
S.PERMINTAAN_ITEM_TABLE = PERMINTAAN_ITEM_TABLE;
// S.currentSesiId sekarang accessor baca-saja milik sesi-machine.js (S.sesi) — jangan di-assign di sini.
S.currentButuhBantuan = false;

const subtabCari = document.getElementById('subtab-cari');
S.subtabCari = subtabCari;
const subtabSesi = document.getElementById('subtab-sesi');
S.subtabSesi = subtabSesi;
const subtabRiwayat = document.getElementById('subtab-riwayat');
S.subtabRiwayat = subtabRiwayat;
const subtabConverter = document.getElementById('subtab-converter');
S.subtabConverter = subtabConverter;
const subtabSetcari = document.getElementById('subtab-setcari');
S.subtabSetcari = subtabSetcari;
const subtabDictionary = document.getElementById('subtab-dictionary');
S.subtabDictionary = subtabDictionary;
const cariControls = document.getElementById('cari-controls');
S.cariControls = cariControls;
const panelBodyCari = document.getElementById('panel-body-cari');
S.panelBodyCari = panelBodyCari;
const panelBodySesi = document.getElementById('panel-body-sesi');
S.panelBodySesi = panelBodySesi;
const panelBodyRiwayat = document.getElementById('panel-body-riwayat');
S.panelBodyRiwayat = panelBodyRiwayat;
const panelBodyConverter = document.getElementById('panel-body-converter');
S.panelBodyConverter = panelBodyConverter;
const panelBodySetcari = document.getElementById('panel-body-setcari');
S.panelBodySetcari = panelBodySetcari;
const panelBodyDictionary = document.getElementById('panel-body-dictionary');
S.panelBodyDictionary = panelBodyDictionary;
const setcariBadge = document.getElementById('setcari-badge');
S.setcariBadge = setcariBadge;
// BUGFIX 2026-09-15: blok kb-*/clipTab* ini tadinya ke-taruh di realtime.js
// (breakup sesi hari ini) — sengaja dipindah ke sini karena switchClipTab()
// (di bawah, dipasang lewat installClipboard) langsung manggil
// S.clipTabBtnKb.addEventListener(...) dkk SAAT installClipboard(S) jalan,
// padahal index.js manggil installClipboard(S) SEBELUM installRealtime(S).
// Elemen ini murni DOM refs buat tab Clipboard/Kebutuhan RS, bukan sesuatu
// yang realtime-specific — sama alasan/pola kayak komentar setcari di bawah
// ini (temporal dead zone kalau const-nya dideklarasikan belakangan). — Claude
const kbSection = document.getElementById('clip-kebutuhan-section');
S.kbSection = kbSection;
const kbEmptyState = document.getElementById('kb-empty-state');
S.kbEmptyState = kbEmptyState;
const kbEmptyCta = document.getElementById('kb-empty-cta');
S.kbEmptyCta = kbEmptyCta;
const kbRealContent = document.getElementById('kb-real-content');
S.kbRealContent = kbRealContent;
const kbTitle = document.getElementById('kb-title');
S.kbTitle = kbTitle;
const kbCount = document.getElementById('kb-count');
S.kbCount = kbCount;
const kbList = document.getElementById('kb-list');
S.kbList = kbList;
const kbSectionTabs = document.getElementById('kb-section-tabs');
S.kbSectionTabs = kbSectionTabs;
const kbSummary = document.getElementById('kb-summary');
S.kbSummary = kbSummary;
const kbRecordStatus = document.getElementById('kb-record-status');
S.kbRecordStatus = kbRecordStatus;
const kbCollapseBtn = document.getElementById('kb-collapse-btn');
S.kbCollapseBtn = kbCollapseBtn;
const kbRefreshBtn = document.getElementById('kb-refresh-btn');
S.kbRefreshBtn = kbRefreshBtn;
const kbRefreshStatus = document.getElementById('kb-refresh-status');
S.kbRefreshStatus = kbRefreshStatus;
const clipTabRow = document.getElementById('clip-tab-row');
S.clipTabRow = clipTabRow;
const clipTabBtnKb = document.getElementById('clip-tab-btn-kb');
S.clipTabBtnKb = clipTabBtnKb;
const clipTabBtnList = document.getElementById('clip-tab-btn-list');
S.clipTabBtnList = clipTabBtnList;
const clipTabBtnSph = document.getElementById('clip-tab-btn-sph');
S.clipTabBtnSph = clipTabBtnSph;
const clipTabBadgeKb = document.getElementById('clip-tab-badge-kb');
S.clipTabBadgeKb = clipTabBadgeKb;
const clipTabBadgeList = document.getElementById('clip-tab-badge-list');
S.clipTabBadgeList = clipTabBadgeList;
const clipTabPanelKb = document.getElementById('clip-tab-panel-kb');
S.clipTabPanelKb = clipTabPanelKb;
const clipTabPanelList = document.getElementById('clip-tab-panel-list');
S.clipTabPanelList = clipTabPanelList;
const clipTabPanelSph = document.getElementById('clip-tab-panel-sph');
S.clipTabPanelSph = clipTabPanelSph;
const clipSummaryStrip = document.getElementById('clip-summary-strip');
S.clipSummaryStrip = clipSummaryStrip;
// Refs modul "Cari SET Mendekati" — dideklarasikan di sini (bukan di dekat
// fungsi-fungsinya di bawah) karena updateClipboard() manggil
// updateSetcariSourceCount() sejak load pertama; kalau const-nya baru
// dideklarasikan belakangan, ini ReferenceError (temporal dead zone).
const setcariSearchBtn = document.getElementById('setcari-search-btn');
S.setcariSearchBtn = setcariSearchBtn;
const setcariStatus = document.getElementById('setcari-status');
S.setcariStatus = setcariStatus;
const setcariEmpty = document.getElementById('setcari-empty');
S.setcariEmpty = setcariEmpty;
const setcariList = document.getElementById('setcari-list');
S.setcariList = setcariList;
const setcariSourceLabel = document.getElementById('setcari-source-label');
S.setcariSourceLabel = setcariSourceLabel;
const setcariSrcClip = document.getElementById('setcari-src-clip');
S.setcariSrcClip = setcariSrcClip;
const setcariSrcPaste = document.getElementById('setcari-src-paste');
S.setcariSrcPaste = setcariSrcPaste;
const setcariPasteWrap = document.getElementById('setcari-paste-wrap');
S.setcariPasteWrap = setcariPasteWrap;
const setcariPasteInput = document.getElementById('setcari-paste-input');
S.setcariPasteInput = setcariPasteInput;
S.setcariSourceMode = 'clip'; // 'clip' | 'paste' — pintu sumber kode buat Cari SET Mendekati
const riwayatList = document.getElementById('riwayat-list');
S.riwayatList = riwayatList;
const riwayatListEmpty = document.getElementById('riwayat-list-empty');
S.riwayatListEmpty = riwayatListEmpty;
const riwayatListLoading = document.getElementById('riwayat-list-loading');
S.riwayatListLoading = riwayatListLoading;
const riwayatListError = document.getElementById('riwayat-list-error');
S.riwayatListError = riwayatListError;
const riwayatSearchInput = document.getElementById('riwayat-search-input');
S.riwayatSearchInput = riwayatSearchInput;
const riwayatClearBtn = document.getElementById('riwayat-clear-btn');
S.riwayatClearBtn = riwayatClearBtn;
S.riwayatSearchDebounce = null;
const riwayatSalesFilter = document.getElementById('riwayat-sales-filter');
S.riwayatSalesFilter = riwayatSalesFilter;
const riwayatPeriodFilter = document.getElementById('riwayat-period-filter');
S.riwayatPeriodFilter = riwayatPeriodFilter;
const riwayatSummary = document.getElementById('riwayat-summary');
S.riwayatSummary = riwayatSummary;
S.riwayatScope = document.getElementById('riwayat-scope');
S.riwayatScopeVal = 'semua';
const sesiBadge = document.getElementById('sesi-badge');
S.sesiBadge = sesiBadge;
const sesiList = document.getElementById('sesi-list');
S.sesiList = sesiList;
const sesiListEmpty = document.getElementById('sesi-list-empty');
S.sesiListEmpty = sesiListEmpty;
const sesiListLoading = document.getElementById('sesi-list-loading');
S.sesiListLoading = sesiListLoading;
const sesiListError = document.getElementById('sesi-list-error');
S.sesiListError = sesiListError;
const btnSesiBaru = document.getElementById('btn-sesi-baru');
const btnSesiRefresh = document.getElementById('btn-sesi-refresh');
const btnButuhBantuan = document.getElementById('btn-butuh-bantuan');
const sesiSaveStatus = document.getElementById('sesi-save-status');
const sessionIndicator = document.getElementById('session-indicator');
S.sessionIndicator = sessionIndicator;
const sessionIndicatorDot = document.getElementById('session-indicator-dot');
const sessionIndicatorText = document.getElementById('session-indicator-text');
S.sessionIndicatorText = sessionIndicatorText;
const btnEndSesi = document.getElementById('btn-end-sesi');
const btnLeaveSesi = document.getElementById('btn-leave-sesi');
const toastContainer = document.getElementById('toast-container');
const APP_TITLE_BASE = document.title; // "Conversion Workspace — PT Pionir Nusantara Manufacturing"
S.APP_TITLE_BASE = APP_TITLE_BASE;

// Notifikasi kecil yang muncul-hilang sendiri — dipakai buat kasih feedback instan
// untuk aksi yang sebelumnya senyap (bikin sesi, selesaikan sesi), biar user gak
// ragu-ragu apakah aksinya beneran kejadian atau enggak.
function showToast(msg, type = 'success', opts) {
  // Body delegate ke shared/toast.js. `opts` ({ detail, duration }) diteruskan apa adanya;
  // tipe yang dikenal: success, error, warning, info, presence.
  PNMToast.show(msg, type, opts);
}
S.showToast = showToast;

// Render pesan error yang seragam buat daftar (Sesi/Riwayat/Dictionary), lengkap
// sama tombol "Coba lagi" — biar user gak harus pindah tab/refresh cuma buat
// nyoba ulang satu request yang gagal (misal gara-gara koneksi sempat putus).
function renderListError(el, msg, retryFn) {
  el.innerHTML = `<div>${String(msg == null ? '' : msg).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}</div><button type="button" class="list-error-retry-btn" style="margin-top:8px;background:none;border:1px solid var(--danger-border);color:var(--danger);border-radius:6px;padding:4px 10px;font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit">Coba lagi</button>`;
  el.style.display = 'block';
  const btn = el.querySelector('.list-error-retry-btn');
  if (btn) btn.addEventListener('click', retryFn);
}
S.renderListError = renderListError;

// Tombol "Selesaikan Sesi"/"Keluar dari Sesi" cuma boleh aktif kalau memang
// lagi ada sesi yang berjalan di server (currentSesiId keisi) — jadi state-nya
// selalu nyambung sama kenyataan, gak pernah nampilin tombol aktif buat sesi
// yang gak ada.
function updateEndSesiBtnState() {
  btnEndSesi.disabled = !S.currentSesiId || S.sesi.isClosed;
  if (btnLeaveSesi) btnLeaveSesi.disabled = !S.currentSesiId;
}
S.updateEndSesiBtnState = updateEndSesiBtnState;

// Menu ⋯ di header panel (Fase 4): tombol sekunder dipindah ke sini. Handler tombol-tombolnya tetap yang lama (ID sama);
// menu cuma membuka/menutup dan menutup diri setelah satu item diklik. position:fixed + dijepit ke viewport (lihat popover lonceng).
const clipMoreBtn = document.getElementById('clip-more-btn');
const clipMoreMenu = document.getElementById('clip-more-menu');
function placeClipMore() {
  if (!clipMoreBtn || !clipMoreMenu || clipMoreMenu.hidden) return;
  const M = 8, r = clipMoreBtn.getBoundingClientRect();
  const w = Math.min(Math.max(clipMoreMenu.offsetWidth, 210), window.innerWidth - M * 2);
  clipMoreMenu.style.left = Math.max(M, Math.min(r.right - w, window.innerWidth - w - M)) + 'px';
  clipMoreMenu.style.top = (r.bottom + 6) + 'px';
}
function setClipMoreOpen(open, refocus) {
  if (!clipMoreBtn || !clipMoreMenu) return;
  clipMoreMenu.hidden = !open;
  clipMoreBtn.setAttribute('aria-expanded', String(open));
  if (open) { placeClipMore(); (clipMoreMenu.querySelector('.clip-more-item:not(:disabled)') || clipMoreBtn).focus(); }
  else if (refocus) clipMoreBtn.focus();
}
S.setClipMoreOpen = setClipMoreOpen;
if (clipMoreBtn && clipMoreMenu) {
  clipMoreBtn.addEventListener('click', (e) => { e.stopPropagation(); setClipMoreOpen(clipMoreMenu.hidden); });
  clipMoreMenu.addEventListener('click', (e) => { if (e.target.closest('.clip-more-item')) setClipMoreOpen(false); });
  // Listener document/window lewat S.onGlobal (bukan addEventListener langsung): dilepas di suspend()/unmount()
  // dan dipasang lagi di resume() (keep-alive router). Dulu dipasang telanjang -> menumpuk tiap mount.
  S.onGlobal(document, 'click', (e) => {
    if (!clipMoreMenu.hidden && !clipMoreMenu.contains(e.target) && !clipMoreBtn.contains(e.target)) setClipMoreOpen(false);
  });
  S.onGlobal(document, 'keydown', (e) => {
    if (clipMoreMenu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); setClipMoreOpen(false, true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...clipMoreMenu.querySelectorAll('.clip-more-item:not(:disabled)')];
    if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  });
  S.onGlobal(window, 'resize', placeClipMore);
  S.onGlobal(document, 'scroll', placeClipMore, true);
}
const clipStokChip = document.getElementById('clip-stok-chip');
if (clipStokChip) clipStokChip.addEventListener('click', () => {
  const on = S.clipList.classList.toggle('only-stok-warn');
  clipStokChip.setAttribute('aria-pressed', String(on));
});

let sesiSavedFadeTimer = null;
// Simpanan yang GAGAL dan belum beres. Menetap sampai berhasil diulang: "Tersimpan ✓" dari aksi lain tidak boleh menimpanya.
// Ditampilkan di #sesi-save-alert (selebar panel, semua ukuran), bukan cuma di teks kecil strip yang disembunyikan di panel sm.
const simpanGagal = new Map(); // kunci -> { teks, ulang, sesiId }
let statusTerakhir = { text: '', isError: false };
const alertSimpan = document.createElement('div');
alertSimpan.id = 'sesi-save-alert';
alertSimpan.className = 'sesi-save-alert';
alertSimpan.setAttribute('role', 'alert');
alertSimpan.hidden = true;
alertSimpan.innerHTML = '<span></span><button type="button">Coba lagi</button>';
document.getElementById('clip-header')?.after(alertSimpan);
const btnUlangSimpan = alertSimpan.querySelector('button');
function gambarAlertSimpan() {
  const n = simpanGagal.size;
  alertSimpan.hidden = !n;
  if (!n) return;
  const akhir = [...simpanGagal.values()].pop();
  alertSimpan.firstChild.textContent = akhir.teks + (n > 1 ? ` (+${n - 1} lagi belum tersimpan)` : '');
}
function catatGagal(kunci, teks, ulang) {
  simpanGagal.delete(kunci);
  simpanGagal.set(kunci, { teks, ulang, sesiId: S.currentSesiId || null });
  gambarAlertSimpan();
  setSesiSavedStatus(teks, true);
}
function beresGagal(kunci) {
  if (!simpanGagal.delete(kunci)) return;
  gambarAlertSimpan();
  setSesiSavedStatus(simpanGagal.size ? statusTerakhir.text : 'Tersimpan ✓');
}
btnUlangSimpan.addEventListener('click', async () => {
  btnUlangSimpan.disabled = true;
  btnUlangSimpan.textContent = 'Menyimpan…';
  try {
    for (const g of [...simpanGagal.values()]) await g.ulang();
  } finally {
    btnUlangSimpan.disabled = false;
    btnUlangSimpan.textContent = 'Coba lagi';
  }
});
function setSesiSavedStatus(text, isError) {
  statusTerakhir = { text, isError };
  if (simpanGagal.size && text !== 'Menyimpan…') { text = 'Belum tersimpan'; isError = true; }
  sesiSaveStatus.textContent = text || '';
  // Teks sukses cuma konfirmasi sesaat (titik status di header global tetap jadi indikator permanen);
  // error & 'Menyimpan…' tetap tampil sampai statusnya berubah.
  clearTimeout(sesiSavedFadeTimer);
  if (text && !isError && /✓$/.test(text)) {
    sesiSavedFadeTimer = setTimeout(() => { if (sesiSaveStatus.textContent === text) sesiSaveStatus.textContent = ''; }, 3000);
  }
  sesiSaveStatus.style.color = isError ? 'var(--danger)' : 'var(--text-muted)';
  // Dot di badge sesi (header global) ngikutin status simpan yang sama —
  // biar "draft belum tersimpan" vs "sudah tersimpan" kebaca dari satu titik
  // yang selalu kelihatan, bukan cuma teks kecil ini yang gampang kelewat scroll.
  sessionIndicatorDot.classList.remove('dot-saving', 'dot-saved', 'dot-error');
  if (isError) sessionIndicatorDot.classList.add('dot-error');
  else if (text === 'Menyimpan…') sessionIndicatorDot.classList.add('dot-saving');
  else if (text) sessionIndicatorDot.classList.add('dot-saved');
  // text kosong (belum ada aktivitas sama sekali) → dot netral, biarin default abu-abu
}
S.setSesiSavedStatus = setSesiSavedStatus;
sessionIndicator.addEventListener('click', () => {
  // Was just switchSubTab('sesi') -- with the door-switch buttons gone,
  // this status pill is now the ONLY way to reach the full workspace view
  // from a fresh page load, so it needs to actually escalate the door too
  // (door-cari mode hides .subtab-row/.panel-clip with !important; without
  // this, clicking here while still in the default minimal view would
  // switch the active tab to "sesi" underneath a hidden tab strip).
  S.switchDoor('konversi');
  if (window.innerWidth <= 860 && typeof switchTab === 'function') switchTab('search');
  // Belum ada sesi: pill berlabel "Mulai sesi baru", jadi klik = benar-benar mulai (bukan cuma pindah ke daftar).
  if (S.sesi.phase === 'idle') { startNewSesi(); return; }
  S.switchSubTab('sesi');
});

// Semua panggilan REST ke Supabase buat modul sesi lewat sini, supaya kalau
// token expired di tengah jalan, langsung ditendang balik ke gerbang login.
async function sesiFetch(path, options = {}) {
  const token = await S.getFreshToken();
  const res = await fetch(`${S.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'apikey': S.ANON_KEY,
      'Authorization': 'Bearer ' + token,
      ...(options.headers || {})
    }
  });
  if (res.status === 401) { S.showGate('Sesi kamu habis, silakan masuk lagi.'); throw new Error('Sesi login habis'); }
  return res;
}
S.sesiFetch = sesiFetch;

// sesiFetch cuma ngelempar buat 401. Status error lain (400/409/429/5xx) balik sebagai
// `res` biasa, jadi penulisan ke DB yang ditolak server dulu tetap kelihatan "Tersimpan ✓".
// Pakai ini setelah tiap sesiFetch yang MENULIS supaya kegagalannya masuk ke catch.
async function assertOk(res, fallbackMsg) {
  if (res.ok) return res;
  let e = {};
  try { e = await res.json(); } catch { /* body bukan JSON */ }
  throw new Error(e.message || e.hint || `${fallbackMsg || 'Gagal menyimpan'} (HTTP ${res.status})`);
}
S.assertOk = assertOk;

// ── PRE-FLIGHT EXPORT / SPH ──
// Harga yang dipakai = mode output yang aktif (sama persis dengan yang dicetak di Excel & SPH).
S.itemTanpaHarga = (it) => !(Number(S.modeSwastaOutput ? it.harga_swasta : it.harga_ekat) > 0);

// Satu dialog gabungan SEBELUM file dibuat. true = boleh lanjut (tidak ada masalah, atau user memilih lanjut).
// Enter sengaja tidak menyetujui — ini dialog peringatan, jangan sampai kepencet.
async function preflightExport({ aksi, tanpaHarga = [], tanpaGambar = [], tanpaLampiran = [], konteks = '' }) {
  if (!tanpaHarga.length && !tanpaGambar.length && !tanpaLampiran.length) return true;
  const potong = (arr) => {
    const baris = arr.slice(0, 6).map(x => `   • ${x.kode_produk}${x.nama_produk ? ' — ' + x.nama_produk : ''}`);
    if (arr.length > 6) baris.push(`   … dan ${arr.length - 6} lainnya`);
    return baris;
  };
  const mode = S.modeSwastaOutput ? 'swasta' : 'e-katalog';
  const blok = [];
  if (tanpaHarga.length) blok.push([`⚠ ${tanpaHarga.length} produk belum punya harga ${mode} — akan tercetak Rp 0:`, ...potong(tanpaHarga)].join('\n'));
  if (tanpaGambar.length) blok.push([`⚠ ${tanpaGambar.length} gambar${konteks ? ' (' + konteks + ')' : ''} belum ada — kolom gambar akan kosong:`, ...potong(tanpaGambar)].join('\n'));
  if (tanpaLampiran.length) blok.push([`⚠ ${tanpaLampiran.length} lampiran brosur unit belum ada / gagal dimuat — unit ini tanpa lampiran:`, ...potong(tanpaLampiran)].join('\n'));
  return S.showConfirmModal({
    title: `Cek dulu sebelum ${aksi}`,
    text: blok.join('\n\n') + `\n\nTetap ${aksi} sekarang?`,
    okText: `Ya, tetap ${aksi}`,
    cancelText: 'Kembali & lengkapi',
    multiline: true,
    enterConfirms: false
  });
}
S.preflightExport = preflightExport;

// Guard keluar sesi: file export yang belum masuk Drive hilang kesempatannya begitu sesi ditinggalkan
// (resetChecklistUI mengosongkan lastExportBlob), jadi tanyakan dulu.
async function lanjutkanTanpaDrive(aksi) {
  if (!(S.exportDrivePending && S.lastExportBlob)) return true;
  return S.showConfirmModal({
    title: 'File belum disimpan ke Drive',
    text: `File hasil export sesi ini belum disimpan ke Drive.\n\nKalau kamu ${aksi} sekarang, tombol "Simpan ke Drive" tidak bisa dipakai lagi untuk file ini — harus export ulang.`,
    okText: `Tetap ${aksi}`,
    cancelText: 'Kembali',
    multiline: true,
    enterConfirms: false
  });
}
S.lanjutkanTanpaDrive = lanjutkanTanpaDrive;

async function touchSesiUpdatedAt(id) {
  if (!id) return;
  try {
    await sesiFetch(`${SESI_TABLE}?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ updated_at: new Date().toISOString() })
    });
  } catch { /* diamkan, bukan blocking */ }
}

// Bikin baris sesi baru di server begitu ada aktivitas pertama (isi form atau
// tambah produk), kalau belum ada sesi yang lagi dibuka.
// Lewat S.sesi.ensure() (sesi-machine.js): panggilan bersamaan JOIN ke POST yang sama
// (dulu 2 panggilan berdekatan = 2 sesi, yang kedua jadi yatim). Efek samping setelah
// sesi terbentuk (tombol, indikator header, subscribe realtime) ada di listener di bawah.
async function createSesiRow() {
  const body = {
    nama_rs: S.inpRs.value.trim() || null,
    // hanya dikirim kalau diisi: bikin sesi tetap jalan walau migration label belum ada
    ...(S.inpLabel.value.trim() ? { label: S.inpLabel.value.trim() } : {}),
    nama_sales: S.inpSales.value.trim() || null,
    pic_marsup: S.inpMarsup.value.trim() || null,
    pagu: (typeof S.checklistPagu !== 'undefined' ? S.checklistPagu : null),
    status: 'berjalan',
    butuh_bantuan: S.currentButuhBantuan,
    mode_harga_swasta: S.modeSwastaOutput
  };
  const res = await sesiFetch(SESI_TABLE, {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || errData.hint || 'Gagal membuat sesi baru (cek tabel sesi_konversi di Supabase)');
  }
  const rows = await res.json();
  return rows[0];
}
function ensureSesi() { return S.sesi.ensure(createSesiRow); }
// Panel kanan "belum ada sesi": fase idle + clipboard kosong. Sengaja butuh KEDUANYA: clipboard yang masih
// berisi item (mis. simpan ke server gagal) tidak boleh ikut tersembunyi. Dipakai CSS lewat [data-sesi-empty].
function syncIdleState() {
  const root = document.getElementById('app-root');
  if (!root) return;
  const kosong = S.sesi.phase === 'idle' && !(S.clipboard && S.clipboard.length);
  root.toggleAttribute('data-sesi-empty', kosong);
}
S.sesi.on(({ to, reason }) => {
  sembunyikanUndo();
  // Simpanan gagal milik sesi yang ditinggalkan: mengulangnya dari sesi lain bisa menulis ke sesi yang salah.
  // Dibuang dari panel, tapi user diberi tahu lewat toast yang menetap sampai ditutup.
  const tertinggal = [...simpanGagal].filter(([, g]) => g.sesiId && g.sesiId !== (S.currentSesiId || null));
  if (tertinggal.length) {
    tertinggal.forEach(([k]) => simpanGagal.delete(k));
    gambarAlertSimpan();
    setSesiSavedStatus('');
    showToast('Ada perubahan yang tidak tersimpan', 'error', { detail: tertinggal.map(([, g]) => g.teks).join('; ') + '. Buka lagi sesinya untuk cek dan ulangi.', duration: 0 });
  }
  syncIdleState();
  updateEndSesiBtnState(); // satu-satunya penentu enable/disable Selesaikan/Keluar: ikut fase mesin
  if (reason === 'created' && to !== 'idle') {
    S.updateClipHeaderCompact(); // refresh indikator header (ikut currentSesiId, bukan cuma nama RS)
    if (typeof S.subscribeToSesiRealtime === 'function') S.subscribeToSesiRealtime(S.currentSesiId);
  }
});
S.ensureSesi = ensureSesi;
syncIdleState();

let addInflight = 0; // POST item yang belum balik (dibaca S.hasPendingSesiWrites)
const addPromises = new WeakMap(); // item -> Promise simpan yang sedang jalan (WeakMap supaya tidak ikut ter-clone / ter-serialize)

// Satu percobaan simpan. Kalau ini percobaan ulang, cek dulu apakah POST sebelumnya sebenarnya SUDAH masuk (respons yang hilang,
// bukan insert yang gagal) supaya tidak menggandakan baris. Melempar error kalau gagal.
async function simpanItemSekali(item, sesiId, sudahCoba) {
  if (sudahCoba) {
    const cek = await assertOk(await sesiFetch(`${SESI_ITEM_TABLE}?sesi_id=eq.${encodeURIComponent(sesiId)}&kode_produk=eq.${encodeURIComponent(item.kode_produk)}&select=id,qty&limit=1`), 'Gagal cek item');
    const ada = await cek.json().catch(() => []);
    if (Array.isArray(ada) && ada[0] && ada[0].id) {
      item._sesiItemId = ada[0].id;
      if (ada[0].qty !== item.qty) persistUpdateQty(item);
      return;
    }
  }
  const postedQty = item.qty; // qty yang ikut terkirim di POST ini
  const res = await sesiFetch(SESI_ITEM_TABLE, {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify({
      sesi_id: sesiId,
      kode_produk: item.kode_produk,
      kode_asli: item.kode_asli,
      nama_produk: item.nama_produk,
      tipe: item.tipe,
      is_set: item.is_set,
      produk_id: item.produk_id,
      no_akd: item.no_akd,
      kode_kfa: item.kode_kfa,
      link_v6: item.link_v6,
      harga_ekat: item.harga_ekat,
      tahun_harga: item.tahun_harga,
      harga_swasta: item.harga_swasta,
      tahun_harga_swasta: item.tahun_harga_swasta,
      stok_status: item.stok_status,
      stok_qty: item.stok_qty,
      qty: item.qty
    })
  });
  await assertOk(res, 'Gagal simpan item');
  const rows = await res.json();
  item._sesiItemId = rows[0] && rows[0].id;
  // Qty diubah selagi POST masih jalan (persistUpdateQty belum punya id waktu itu) -> susulkan.
  if (item._sesiItemId && item.qty !== postedQty) persistUpdateQty(item);
}

// Simpan item ke sesi di server. Mengembalikan true/false (tidak pernah melempar).
// KEGAGALAN TIDAK BOLEH DIAM: item yang tampil di layar tapi tidak ada di DB adalah sumber "produk hantu" (layar != server).
// Gagal -> item ditandai _gagalSimpan + toast; gerbang keluar mencoba menyimpannya lagi sebelum Export/Record/SPH, dan kalau
// tetap gagal, output diblokir oleh pemeriksaan layar == DB.
function persistAddItem(item) {
  const berjalan = addPromises.get(item);
  if (berjalan) return berjalan; // item yang sama sedang disimpan: jangan POST dua kali
  const p = (async () => {
    setSesiSavedStatus('Menyimpan…');
    addInflight++;
    try {
      let galat = null;
      for (let coba = 0; coba < 2; coba++) {
        try {
          if (coba) await new Promise(r => setTimeout(r, 700));
          const sesiId = await ensureSesi();
          await simpanItemSekali(item, sesiId, coba > 0 || !!item._gagalSimpan);
          await touchSesiUpdatedAt(sesiId);
          delete item._gagalSimpan;
          beresGagal('add:' + item.kode_produk);
          setSesiSavedStatus('Tersimpan ✓');
          return true;
        } catch (err) { galat = err; }
      }
      item._gagalSimpan = true;
      console.error('[clipboard] gagal simpan item ke sesi', item.kode_produk, 'via', item._via, galat);
      catatGagal('add:' + item.kode_produk, `${item.kode_produk} belum tersimpan: ${(galat && galat.message) || galat}`, () => {
        const kini = S.clipboard.find(c => c.kode_produk === item.kode_produk && c._gagalSimpan);
        return kini ? persistAddItem(kini) : beresGagal('add:' + item.kode_produk);
      });
      if (S.showToast) S.showToast(`${item.kode_produk} belum tersimpan di server`, 'error', { detail: `${(galat && galat.message) || galat}. Produk tampil di Clipboard tapi belum masuk sesi; Export/Record akan mencoba menyimpannya lagi dan diblokir kalau tetap gagal.` });
      return false;
    } finally {
      addInflight--;
    }
  })();
  addPromises.set(item, p);
  p.finally(() => { if (addPromises.get(item) === p) addPromises.delete(item); });
  return p;
}
S.persistAddItem = persistAddItem;
// Tunggu simpan item (kalau ada yang sedang jalan). Dipakai jalur massal (Converter) yang butuh urutan, dan penghapusan.
S.tungguSimpanItem = (item) => addPromises.get(item) || Promise.resolve(!item._gagalSimpan);

// DELETE ke sesi_konversi_item bisa DIBLOKIR DIAM-DIAM oleh RLS: policy RESTRICTIVE blok_hapus_tanpa_izin
// (can_delete(), allowed_users.boleh_hapus) membuat PostgREST membalas 2xx dengan 0 baris terhapus. Tanpa
// pengecekan, layar mengosongkan clipboard padahal DB tidak berubah (produk muncul lagi saat refresh, dan
// Kebutuhan RS tidak ikut berubah karena memang tidak ada yang terhapus).
// Return true = terhapus (atau memang sudah tidak ada, mis. dihapus rekan duluan); false = DIBLOKIR.
// Pembeda "diblokir" vs "sudah hilang": kalau tidak ada baris yang kembali, cek apakah salah satu baris yang
// KITA TAHU ada (knownId) masih ada di server.
async function hapusItemSesiDiServer(filter, knownId, errMsg) {
  const res = await assertOk(await sesiFetch(`${SESI_ITEM_TABLE}?${filter}&select=id`, {
    method: 'DELETE', headers: { Prefer: 'return=representation' }
  }), errMsg);
  const rows = await res.json().catch(() => []);
  if (Array.isArray(rows) && rows.length > 0) return true;
  if (!knownId) return true; // tidak ada baris yang bisa dijadikan bukti -> perilaku lama
  const cek = await assertOk(await sesiFetch(`${SESI_ITEM_TABLE}?id=eq.${knownId}&select=id`), errMsg);
  const masihAda = await cek.json().catch(() => []);
  return !(Array.isArray(masihAda) && masihAda.length > 0);
}
const PESAN_TANPA_IZIN_HAPUS = 'Akun kamu tidak punya izin menghapus produk dari clipboard. Hubungi admin.';

// Kebutuhan RS adalah TURUNAN dari Clipboard: begitu produk dihapus dari clipboard, trigger di database
// (lepas_link_rs -> sinkron_kebutuhan_rs_sesi) melepas link produk itu dari permintaan_item_produk dan
// membalikkan item yang kehilangan semua produknya ke PENDING. Frontend TIDAK menulis status itu sendiri —
// cukup muat ulang dari server (sumber kebenaran, pola sama dengan addItemsToActivePermintaan) lalu kabari rekan.
async function syncKebutuhanRsDariServer() {
  if (!S.currentSesiId || !S.checklistPermintaanId) return;
  const pid = await S.loadChecklistForSesi(S.currentSesiId, { quiet: true });
  if (pid != null && typeof S.broadcastChecklistReload === 'function') S.broadcastChecklistReload();
}

// DELETE gagal belum tentu tidak jalan (responsnya bisa saja yang hilang): tanya server. Tidak bisa ditanya = anggap masih ada.
async function sudahHilangDiServer(item, sesiId) {
  const filter = item._sesiItemId ? `id=eq.${item._sesiItemId}` : `sesi_id=eq.${sesiId}&kode_produk=eq.${encodeURIComponent(item.kode_produk)}`;
  try {
    const res = await assertOk(await sesiFetch(`${SESI_ITEM_TABLE}?${filter}&select=id`), 'Gagal cek item');
    const rows = await res.json();
    return Array.isArray(rows) && rows.length === 0;
  } catch { return false; }
}

// Return true = sudah tidak ada di server; false = masih (atau mungkin masih) ada, pemanggil mengembalikan produknya.
async function persistRemoveItem(item) {
  const sesiId = S.currentSesiId;
  if (!sesiId) return true;
  const kode = item.kode_produk;
  setSesiSavedStatus('Menyimpan…');
  try {
    // Dihapus selagi POST tambah masih jalan: tanpa menunggu, DELETE berjalan SEBELUM baris itu ada di server, lalu POST mendarat
    // -> baris yatim di DB yang tidak tampil di layar (produk hantu). Tunggu dulu supaya _sesiItemId sudah ada.
    const menunggu = addPromises.get(item);
    if (menunggu) { try { await menunggu; } catch (_) { /* hasil dibaca dari item._sesiItemId */ } }
    const terhapus = item._sesiItemId
      ? await hapusItemSesiDiServer(`id=eq.${item._sesiItemId}`, item._sesiItemId, 'Gagal hapus item')
      : await hapusItemSesiDiServer(`sesi_id=eq.${sesiId}&kode_produk=eq.${encodeURIComponent(kode)}`, null, 'Gagal hapus item');
    if (!terhapus) {
      setSesiSavedStatus('Tidak punya izin hapus', true);
      showToast('Produk tidak bisa dihapus', 'error', { detail: PESAN_TANPA_IZIN_HAPUS });
      return false;
    }
  } catch (err) {
    if (!(await sudahHilangDiServer(item, sesiId))) {
      // Sudah pindah sesi: tidak ada yang bisa diulang dari layar ini.
      if (S.currentSesiId === sesiId) {
        catatGagal('del:' + kode, `${kode} belum terhapus: ${err.message}`, () => (
          S.clipboard.some(c => c.kode_produk === kode) ? removeFromClip(kode) : beresGagal('del:' + kode)));
      }
      showToast(`${kode} belum terhapus`, 'error', { detail: `${err.message}. Produknya dikembalikan ke Clipboard; hapus lagi atau klik "Coba lagi".` });
      return false;
    }
  }
  ['add:', 'qty:', 'del:'].forEach(p => beresGagal(p + kode));
  // Sudah terhapus di server: kegagalan langkah susulan tidak boleh memunculkan produknya lagi.
  try {
    await touchSesiUpdatedAt(sesiId);
    await syncKebutuhanRsDariServer();
    // WORKAROUND: postgres_changes event DELETE ternyata gak reliable di Supabase
    // Realtime (dikonfirmasi manual: SQL DELETE langsung pun gak ngirim event apa-apa
    // buat tabel ini — publication/RLS/replica identity semua udah benar, ini murni
    // limitation di sisi Supabase, bukan config kita). Makanya penghapusan disiarin
    // manual lewat Broadcast begitu REST DELETE-nya sukses, bukan nunggu postgres_changes.
    if (typeof S.broadcastItemRemoved === 'function') S.broadcastItemRemoved(item);
  } catch (err) {
    console.warn('[hapus] langkah susulan gagal', err);
  }
  setSesiSavedStatus('Tersimpan ✓');
  return true;
}

// Simpan qty ke server — debounce PER ITEM, bukan satu timer global.
// Dulu satu `qtySaveTimer` dipakai bareng semua item: tiap panggilan membatalkan timer
// item sebelumnya, jadi kalau beberapa item berubah berdekatan (sync qty dari Permintaan
// RS = loop banyak item, atau +/- di dua baris berurutan) cuma item TERAKHIR yang masuk
// DB. Clipboard di layar benar, tapi DB — yang dibaca "Copy ke Sheet" Konversi Berjalan —
// tertinggal.
const qtySaveTimers = new Map(); // _sesiItemId -> { timer, item, sesiId }
const qtyInflight = new Set();   // promise PATCH yang lagi jalan

async function saveQtyNow(item, sesiId) {
  try {
    const qtyRes = await sesiFetch(`${SESI_ITEM_TABLE}?id=eq.${item._sesiItemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ qty: item.qty })
    });
    await assertOk(qtyRes, 'Gagal simpan qty');
    await touchSesiUpdatedAt(sesiId);
    if (S.sesiPeekCache) S.sesiPeekCache.delete(String(sesiId)); // isi "Lihat isi" sesi ini sudah usang
    beresGagal('qty:' + item.kode_produk);
    if (!qtySaveTimers.size && qtyInflight.size <= 1) setSesiSavedStatus('Tersimpan ✓');
  } catch (err) {
    catatGagal('qty:' + item.kode_produk, `Qty ${item.kode_produk} belum tersimpan: ${err.message}`, () => {
      const kini = S.clipboard.find(c => c._sesiItemId === item._sesiItemId); // qty yang SEKARANG tampil, bukan yang lama
      return kini ? runQtySave(kini, sesiId) : beresGagal('qty:' + item.kode_produk);
    });
  }
}

function runQtySave(item, sesiId) {
  const p = saveQtyNow(item, sesiId);
  qtyInflight.add(p);
  p.finally(() => qtyInflight.delete(p));
  return p;
}

function persistUpdateQty(item) {
  if (!S.currentSesiId) return;
  // Item baru saja ditambah & POST-nya belum balik (belum punya id): persistAddItem
  // yang menyusulkan qty terbaru begitu id-nya ada.
  if (!item._sesiItemId) return;
  setSesiSavedStatus('Menyimpan…');
  const key = item._sesiItemId;
  const sesiId = S.currentSesiId;
  const prev = qtySaveTimers.get(key);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    qtySaveTimers.delete(key);
    runQtySave(item, sesiId);
  }, 400);
  qtySaveTimers.set(key, { timer, item, sesiId });
}
S.persistUpdateQty = persistUpdateQty;

// Tulis SEKARANG semua qty yang masih nunggu debounce, lalu tunggu PATCH yang lagi jalan.
// Dipanggil sebelum baca isi sesi dari server (Copy ke Sheet / Lihat isi di Konversi Berjalan).
async function flushQtySaves() {
  const pending = [...qtySaveTimers.values()];
  qtySaveTimers.clear();
  pending.forEach(e => { clearTimeout(e.timer); runQtySave(e.item, e.sesiId); });
  await Promise.all([...qtyInflight]);
}
S.flushQtySaves = flushQtySaves;

// Nama RS / Sales / PIC diketik → sesi ikut keupdate (bikin baru kalau belum ada)
let headerSaveTimer = null;
// Kalau belum ada sesi & user nolak konfirmasi "Mulai Konversi Baru?" pas ngetik
// di field ini, jangan nanya ULANG tiap debounce nembak lagi (bisa tiap keystroke-
// pause) — cukup sekali per "sesi ngetik form" ini. Direset begitu ada sesi baru
// beneran kebentuk di tempat lain (lihat resetChecklistUI()).
S.headerFieldsSesiDeclined = false;
// Untuk isDirty() keep-alive (index.js): ada ketikan header yang masih menunggu debounce, atau PATCH-nya masih jalan.
let headerSavePending = false;
let headerSaveInflight = 0;
let labelBerubah = false;
[S.inpRs, S.inpSales, S.inpMarsup, S.inpLabel].forEach(inp => {
  inp.addEventListener('input', () => {
    if (inp === S.inpLabel) labelBerubah = true;
    clearTimeout(headerSaveTimer);
    setSesiSavedStatus('Menyimpan…');
    headerSavePending = true;
    headerSaveTimer = setTimeout(simpanHeader, 700);
  });
});
async function simpanHeader() {
      headerSavePending = false;
      headerSaveInflight++;
      try {
      if (!S.currentSesiId) {
        if (S.headerFieldsSesiDeclined) { setSesiSavedStatus(''); return; }
        const ok = await S.showConfirmModal({
          title: 'Mulai Konversi Baru?',
          text: 'Isian ini bakal disimpan ke sesi konversi baru.',
          okText: 'Ya, Mulai Konversi'
        });
        if (!ok) { S.headerFieldsSesiDeclined = true; setSesiSavedStatus(''); return; }
      }
      try {
        const sesiId = await ensureSesi();
        const namaRs = S.inpRs.value.trim() || null;
        const namaSales = S.inpSales.value.trim() || null;
        const picMarsup = S.inpMarsup.value.trim() || null;
        S.markLocalWrite(SESI_TABLE, sesiId, 'nama_rs', namaRs);
        S.markLocalWrite(SESI_TABLE, sesiId, 'nama_sales', namaSales);
        S.markLocalWrite(SESI_TABLE, sesiId, 'pic_marsup', picMarsup);
        const label = S.inpLabel.value.trim() || null;
        const kirimLabel = labelBerubah;
        if (kirimLabel) S.markLocalWrite(SESI_TABLE, sesiId, 'label', label);
        const hdrRes = await sesiFetch(`${SESI_TABLE}?id=eq.${sesiId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nama_rs: namaRs,
            nama_sales: namaSales,
            pic_marsup: picMarsup,
            ...(kirimLabel ? { label } : {}),
            updated_at: new Date().toISOString()
          })
        });
        await assertOk(hdrRes, 'Gagal simpan data sesi');
        if (kirimLabel && label === (S.inpLabel.value.trim() || null)) labelBerubah = false;
        beresGagal('header');
        setSesiSavedStatus('Tersimpan ✓');
      } catch (err) {
        catatGagal('header', 'Data RS/Sales/PIC belum tersimpan: ' + err.message, simpanHeader);
      }
      } finally { headerSaveInflight--; }
}
// Ada penulisan ke DB yang BELUM selesai (qty nunggu debounce / PATCH qty jalan / header nunggu debounce / PATCH header jalan)?
// Dibaca isDirty() Konversian: modul dengan penulisan menggantung tidak boleh dibuang TTL/LRU.
S.hasPendingSesiWrites = () => qtySaveTimers.size > 0 || qtyInflight.size > 0 || addInflight > 0 || headerSavePending || headerSaveInflight > 0 || simpanGagal.size > 0;

// ---- Editing indicator: broadcast 'editing' pas fokus di salah satu field header,
// biar kolaborator lain liat "lagi diedit siapa" — ini SOFT-locking (cuma sinyal),
// bukan hard lock; semua tetep bisa ngedit bareng kapan aja. ----
const RT_FIELD_MAP = [[S.inpRs, 'nama_rs'], [S.inpSales, 'nama_sales'], [S.inpMarsup, 'pic_marsup'], [S.inpLabel, 'label']];
S.editingBroadcastTimer = null;
RT_FIELD_MAP.forEach(([inp, field]) => {
  inp.addEventListener('focus', () => {
    broadcastEditing(field);
    clearInterval(S.editingBroadcastTimer);
    S.editingBroadcastTimer = setInterval(() => broadcastEditing(field), 3000); // di-refresh berkala selama fokus, biar kolaborator lain tau masih diedit
  });
  inp.addEventListener('blur', () => {
    clearInterval(S.editingBroadcastTimer);
    broadcastEditingStop(field);
  });
});
function broadcastEditing(field) {
  if (!S.sesiPresenceChannel) return;
  S.sesiPresenceChannel.send({ type: 'broadcast', event: 'editing', payload: { field, nama: S.currentDisplayName() } }).catch(() => {});
}
function broadcastEditingStop(field) {
  if (!S.sesiPresenceChannel) return;
  S.sesiPresenceChannel.send({ type: 'broadcast', event: 'editing_stop', payload: { field } }).catch(() => {});
}
const editingBadgeTimers = {}; // field -> timeout id
S.editingBadgeTimers = editingBadgeTimers;
function handleEditingBroadcast({ payload }) {
  if (!payload || !payload.field) return;
  const badge = document.getElementById('editing-badge-' + payload.field);
  if (!badge) return;
  badge.textContent = `· ${payload.nama} sedang mengedit`;
  badge.classList.add('show');
  clearTimeout(editingBadgeTimers[payload.field]);
  // Safety net: kalau broadcast 'editing_stop' gak nyampe (tab ditutup paksa,
  // koneksi putus), badge tetep ke-auto-hide sendiri abis beberapa detik gak
  // di-refresh — refresh berkala di atas (tiap 3 detik) yang jaga ini tetep nyala
  // selama beneran masih diedit.
  editingBadgeTimers[payload.field] = setTimeout(() => badge.classList.remove('show'), 5000);
}
S.handleEditingBroadcast = handleEditingBroadcast;
function handleEditingStopBroadcast({ payload }) {
  if (!payload || !payload.field) return;
  const badge = document.getElementById('editing-badge-' + payload.field);
  if (!badge) return;
  clearTimeout(editingBadgeTimers[payload.field]);
  badge.classList.remove('show');
}
S.handleEditingStopBroadcast = handleEditingStopBroadcast;

function renderButuhBantuanBtn() {
  btnButuhBantuan.classList.toggle('on', S.currentButuhBantuan);
  if (clipMoreBtn) clipMoreBtn.classList.toggle('has-flag', !!S.currentButuhBantuan);
  btnButuhBantuan.innerHTML = '<i class="ti ti-lifebuoy"></i><span class="cheb-label">' + (S.currentButuhBantuan ? 'Butuh Bantuan' : 'Minta Bantuan') + '</span>';
}
S.renderButuhBantuanBtn = renderButuhBantuanBtn;
async function simpanBantuan() {
  try {
    const sesiId = await ensureSesi();
    S.markLocalWrite(SESI_TABLE, sesiId, 'butuh_bantuan', S.currentButuhBantuan);
    await assertOk(await sesiFetch(`${SESI_TABLE}?id=eq.${sesiId}`, {
      method: 'PATCH',
      body: JSON.stringify({ butuh_bantuan: S.currentButuhBantuan, updated_at: new Date().toISOString() })
    }), 'Gagal simpan status bantuan');
    beresGagal('bantuan');
    // Baru minta bantuan (bukan batalin) → langsung tawarin kirim link sesinya ke WA,
    // biar temen yang dihubungi bisa langsung klik & buka sesi yang sama.
    if (S.currentButuhBantuan && await S.showConfirmModal({ title: 'Minta Bantuan', text: 'Kirim link sesi ini ke WhatsApp sekarang?', okText: 'Ya, Kirim' })) {
      S.shareSesiToWhatsApp(sesiId, S.inpRs.value);
    }
  } catch (err) {
    catatGagal('bantuan', 'Status bantuan belum tersimpan: ' + err.message, simpanBantuan);
    showToast('Gagal update status bantuan: ' + err.message, 'error');
  }
}
btnButuhBantuan.addEventListener('click', () => {
  S.currentButuhBantuan = !S.currentButuhBantuan;
  renderButuhBantuanBtn();
  return simpanBantuan();
});
renderButuhBantuanBtn();

// Mulai konversi baru dari nol (sesi lama tetap tersimpan, bisa dibuka lagi lewat daftar).
// Beda sama sebelumnya: begitu diklik, baris sesi langsung dibikin di server saat
// itu juga (bukan nunggu user isi form/nambah produk dulu) — biar "Mulai Sesi Baru"
// beneran berarti sesi udah mulai, dan langsung muncul di daftar Konversi Berjalan.
let startNewSesiBusy = false; // klik/pintasan dobel selagi konfirmasi atau pembuatan sesi masih jalan: abaikan
async function startNewSesi() {
  if (startNewSesiBusy) return;
  startNewSesiBusy = true;
  try { await startNewSesiInner(); } finally { startNewSesiBusy = false; }
}
async function startNewSesiInner() {
  // Sesi yang lagi kepegang masih kosong melompong (belum ada produk, RS, maupun sales): jangan bikin
  // sesi kosong kedua yang numpuk di Konversi Berjalan — pakai yang ini, cukup antar ke Cari Produk.
  if (S.sesi.phase === 'active' && !S.clipboard.length && !S.inpRs.value.trim() && !S.inpSales.value.trim()) {
    S.switchSubTab('cari');
    if (window.innerWidth > 860) document.getElementById('search-input')?.focus();
    showToast('Sesi ini masih kosong — langsung dipakai aja');
    return;
  }
  if (!(await S.lanjutkanTanpaDrive('mulai sesi baru'))) return;
  if (S.clipboard.length && !S.sesi.isClosed && !(await S.showConfirmModal({ title: 'Mulai Sesi Baru', text: 'Sesi yang sedang dibuka akan ditinggalkan — datanya tetap tersimpan, bisa dibuka lagi lewat daftar Konversi Berjalan.', okText: 'Ya, Mulai Baru' }))) return;
  S.sesi.detach('new');
  S.switchSubTab('cari'); // routed: URL + sidebar ikut pindah ke Cari Produk
  if (window.innerWidth > 860) document.getElementById('search-input')?.focus();

  btnSesiBaru.disabled = true;
  btnClipIdleStart.disabled = true;
  try {
    await ensureSesi();
    updateEndSesiBtnState();
    setSesiSavedStatus('Tersimpan ✓');
    showToast('Sesi baru dibuat ✓');
    S.loadSesiList();
  } catch (err) {
    showToast('Gagal bikin sesi baru: ' + err.message, 'error');
  } finally {
    btnSesiBaru.disabled = false;
    btnClipIdleStart.disabled = false;
  }
}
btnSesiBaru.addEventListener('click', startNewSesi);
const btnClipIdleStart = document.getElementById('btn-clip-idle-start');
btnClipIdleStart.addEventListener('click', startNewSesi);

// Pintasan keyboard: Alt+Shift+M = Mulai Sesi Baru (M = "Mulai"; sama persis dengan klik tombolnya, termasuk konfirmasi kalau
// sesi yang lagi dibuka ada isinya). Lewat S.onGlobal -> otomatis lepas saat pindah dari modul Konversian.
// Pakai e.code (bukan e.key): di Mac Alt+huruf menghasilkan karakter lain, e.key tidak bisa diandalkan.
// JANGAN pakai Alt+Shift+N: itu "Split View" milik Chrome. Chrome juga memakai Alt+Shift+T/A/I/B; cek bentrok sebelum ganti.
S.onGlobal(document, 'keydown', (e) => {
  if (e.code !== 'KeyM' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault(); // tahan karakter yang dihasilkan Alt+N (Mac) / pintasan bawaan browser
  if (e.repeat || startNewSesiBusy || btnSesiBaru.disabled) return;
  if (document.querySelector('[class*="modal"].show, [class*="overlay"].show, [id*="modal"].show')) return; // ada dialog terbuka
  startNewSesi();
});

// Nutup sesi yang lagi dibuka tanpa harus lewat Record — buat kasus sesi cuma
// dipakai cek-cek/diskusi dan gak jadi ada transaksi, tapi user tetap mau
// "beresin" biar gak numpuk di daftar Konversi Berjalan.
// FIX (fundamental, per diskusi): dulu SATU-SATUNYA cara keluar dari sesi
// adalah "Selesaikan Sesi" — yang "mahal" karena ngubah status:'selesai' di
// server (sesi ilang dari Konversi Berjalan, otomatis dianggap tertutup buat
// keperluan riwayat). Ini nambah opsi "murah": Keluar dari Sesi — cuma
// bersihin TAMPILAN lokal browser ini doang, gak nyentuh server sama sekali.
// Sesi tetap 'berjalan', tetap di daftar Konversi Berjalan, kolaborator lain
// (kalau ada) sama sekali gak keganggu — bisa dibuka lagi kapan aja lanjut
// dari kondisi terakhir, gak ada state yang keubah/ke-reset di server.
btnLeaveSesi.addEventListener('click', async () => {
  if (!S.currentSesiId) return;
  if (!(await S.lanjutkanTanpaDrive('keluar dari sesi'))) return;
  S.sesi.detach('leave');
  showToast('Keluar dari sesi — sesi tetap berjalan, bisa dibuka lagi lewat daftar Konversi Berjalan');
  S.loadSesiList();
});
btnEndSesi.addEventListener('click', async () => {
  if (!S.currentSesiId) return;
  if (!(await S.lanjutkanTanpaDrive('selesaikan sesi'))) return;
  const namaAktif = S.inpRs.value.trim() || '(Nama RS belum diisi)';
  const ok = await S.showConfirmModal({
    title: 'Tutup tanpa Record',
    text: `Tutup sesi "${namaAktif}"? Sesi akan keluar dari daftar Konversi Berjalan, tapi datanya tetap tersimpan.`,
    okText: 'Ya, Tutup'
  });
  if (!ok) return;
  btnEndSesi.disabled = true;
  try {
    await assertOk(await sesiFetch(`${SESI_TABLE}?id=eq.${S.currentSesiId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'selesai', updated_at: new Date().toISOString() })
    }), 'Gagal menyelesaikan sesi');
    S.sesi.detach('end');
    showToast('Sesi diselesaikan ✓');
    S.loadSesiList();
  } catch (err) {
    showToast('Gagal selesaikan sesi: ' + err.message, 'error');
  } finally {
    updateEndSesiBtnState();
  }
});
btnSesiRefresh.addEventListener('click', S.loadSesiList);

// ══════════════════════════════════════════
// TAB CLIPBOARD PANEL: Kebutuhan RS (mapping permintaan↔produk) vs Clipboard
// (hasil final) vs Buat SPH (generate surat penawaran langsung dari Clipboard).
// Ini gantiin versi lama yang numpuk dua-duanya vertikal dalam satu kolom
// sempit — sekarang yang lagi aktif dapat tinggi penuh panel.
// ══════════════════════════════════════════
let clipActiveTab = 'list';
const panelClipEl = document.getElementById('panel-clip');
// Tab "Buat SPH" gak butuh panel pencarian produk (item diambil dari
// Clipboard yang udah jadi, bukan dicari lagi), jadi search diciutkan
// otomatis begitu tab ini dibuka — form + preview PDF (SPH) atau tabel
// Kebutuhan RS bersection (kb) dapet ruang lebih lega tanpa user harus
// mencet tombol ciutkan manual dulu. Balik ke tab "list" (Cari Produk/
// Clipboard, yang justru BUTUH panel-search kebuka) otomatis ngembaliin
// panel search ke kondisi semula, TAPI cuma kalau kita sendiri yang nyiutin
// di sini — kalau user emang udah nyiutin duluan (manual) sebelum pindah
// tab, biarin tetap ciut, jangan maksa kebuka.
// Kenapa 'kb' ikut di-treat kayak 'sph': tabel Kebutuhan RS (section-grouped,
// per baris ada nama kebutuhan + N produk match) butuh lebar kanvas, bukan
// sidebar 340px. Picker produknya sendiri milih dari `clipboard` yang udah
// ke-add (bukan live-search), jadi gak butuh panel-search kebuka pas milih —
// aman di-collapse bareng.
let panelAutoCollapsedByTab = false;
function switchClipTab(tab) {
  clipActiveTab = tab;
  S.clipTabBtnKb.classList.toggle('active', tab === 'kb');
  S.clipTabBtnList.classList.toggle('active', tab === 'list');
  S.clipTabBtnSph.classList.toggle('active', tab === 'sph');
  S.clipTabPanelKb.style.display = tab === 'kb' ? 'flex' : 'none';
  S.clipTabPanelList.style.display = tab === 'list' ? 'flex' : 'none';
  S.clipTabPanelSph.style.display = tab === 'sph' ? 'flex' : 'none';
  if (panelClipEl) {
    panelClipEl.classList.toggle('tab-sph-active', tab === 'sph');
    panelClipEl.classList.toggle('tab-kb-active', tab === 'kb');
  }
  updateClipSummaryStrip();

  // Label tahap: satu baris yang bilang user lagi di tahap apa. "Mode harga output" cuma
  // relevan buat tahap output (Clipboard/SPH) — di tahap pencocokan disembunyiin biar gak
  // nyelip di antara tab dan daftar kebutuhan.
  const stage = document.getElementById('clip-stage-label');
  if (stage) {
    const STAGES = {
      kb:   ['Pencocokan', 'cocokkan tiap permintaan RS ke produk'],
      list: ['Hasil konversi', 'produk & qty yang akan di-export / di-record'],
      sph:  ['Output SPH', 'surat penawaran dari isi clipboard']
    };
    const [t, d] = STAGES[tab] || STAGES.list;
    stage.innerHTML = `<b>${t}</b><span>${d}</span>`;
  }
  const outRow = document.getElementById('clip-output-mode-row');
  if (outRow) outRow.style.display = tab === 'kb' ? 'none' : '';

  // 2026-09-14: 'kb' DICABUT dari daftar wide-canvas — auto-collapse search
  // panel di tab Kebutuhan RS itu keputusan salah (lihat percakapan), bikin
  // search bar ilang total pas lagi butuh nyari produk buat di-attach. SPH
  // tetap collapse karena panel itu emang form+preview PDF, gak butuh search.
  const wantsWideCanvas = (tab === 'sph');
  if (wantsWideCanvas) {
    if (S.panelSearchEl && !S.panelSearchEl.classList.contains('collapsed')) {
      panelAutoCollapsedByTab = true;
      S.setPanelSearchCollapsed(true, false);
    }
  } else if (panelAutoCollapsedByTab) {
    panelAutoCollapsedByTab = false;
    S.setPanelSearchCollapsed(false, false);
  }

  if (tab === 'sph' && typeof window.onSphTabOpen === 'function') window.onSphTabOpen();
}
S.switchClipTab = switchClipTab;
S.clipTabBtnKb.addEventListener('click', () => switchClipTab('kb'));
S.clipTabBtnList.addEventListener('click', () => switchClipTab('list'));
S.clipTabBtnSph.addEventListener('click', () => switchClipTab('sph'));
S.kbEmptyCta.addEventListener('click', () => S.openPrModal());

// Toggle antara empty-state ("belum ada Permintaan RS") dan konten checklist
// beneran di dalam tab Kebutuhan RS, plus update badge jumlah item pending
// di tab-nya sendiri biar kelihatan dari tab Clipboard tanpa perlu pindah.
function updateKbTabState() {
  if (typeof S.updatePermintaanButton === 'function') S.updatePermintaanButton();
  const hasChecklist = !!S.checklistPermintaanId && S.checklistItems.length > 0;
  S.kbEmptyState.style.display = hasChecklist ? 'none' : 'flex';
  S.kbRealContent.style.display = hasChecklist ? 'flex' : 'none';
  // Selama belum ada Permintaan RS, form RS / Sales / PIC di header disembunyikan: isian yang sama (nama RS, sales) sudah
  // ditanyakan di form Catat Permintaan RS dan disalin ke header begitu disimpan (startChecklistSession). Dua tempat untuk
  // data yang sama = pilihan yang tidak perlu. Form tetap bisa dibuka lewat pensil begitu Permintaan RS sudah ada.
  if (S.clipHeader) S.clipHeader.classList.toggle('pr-awaiting', !hasChecklist);
  if (hasChecklist) {
    const pending = S.checklistItems.filter(i => i.status === 'PENDING').length;
    // Fase 4: angka = kebutuhan yang BELUM diproses (PENDING), bukan jumlah kebutuhan. Semua beres = centang hijau, bukan "0".
    const total = S.checklistItems.length;
    S.clipTabBadgeKb.innerHTML = pending > 0 ? String(pending) : '<i class="ti ti-check" aria-hidden="true"></i>';
    S.clipTabBadgeKb.style.display = 'inline-block';
    S.clipTabBadgeKb.classList.toggle('warn', pending > 0);
    S.clipTabBadgeKb.classList.toggle('ok', pending === 0);
    const tip = pending > 0 ? `${pending} dari ${total} kebutuhan belum diproses` : `Semua ${total} kebutuhan sudah diproses`;
    S.clipTabBadgeKb.title = tip;
    S.clipTabBadgeKb.setAttribute('aria-label', tip);
  } else {
    S.clipTabBadgeKb.style.display = 'none';
  }
}
S.updateKbTabState = updateKbTabState;

// Strip ringkasan yang tetap kelihatan di kedua tab — biar progress pencocokan
// & total belanja tetap ke-track walau lagi buka tab yang lain.
function updateClipSummaryStrip() {
  const parts = [];
  const onKbTab = panelClipEl && panelClipEl.classList.contains('tab-kb-active');
  if (!onKbTab && S.checklistPermintaanId && S.checklistItems.length > 0) {
    const done = S.checklistItems.filter(i => i.status === 'TERPENUHI').length;
    parts.push(`Kebutuhan RS: <b>${done}/${S.checklistItems.length}</b> terpenuhi`);
  }
  if (S.clipboard.length > 0) {
    parts.push(`Clipboard: <b>${S.clipboard.length}</b> produk`);
    if (S.clipTotalHarga.textContent) parts.push(`<b>${S.clipTotalHarga.textContent}</b>`);
  }
  if (!parts.length) { S.clipSummaryStrip.style.display = 'none'; return; }
  S.clipSummaryStrip.style.display = 'flex';
  S.clipSummaryStrip.innerHTML = parts.map(p => `<span>${p}</span>`).join('');
}
S.updateClipSummaryStrip = updateClipSummaryStrip;
const progressFill = document.getElementById('progress-fill');
const progressLabel = document.getElementById('progress-label');
const modalSub = document.getElementById('modal-sub');

// DARK MODE: theme init + toggle binding lives in konversian.html (inline
// script near the end of <body>) and targets <html data-theme> only, which
// is what pnm-universal.css reacts to. A second, independent theme system
// used to live here — it read/wrote document.body's data-theme (ignored by
// the CSS) and attached its own click listener to the SAME #theme-toggle
// button as the one in konversian.html, so every click ran both handlers
// and they fought over the state, making the toggle look stuck/inconsistent.
// Removed. Use isDarkThemeActive() above (reads document.documentElement)
// if you need to know the current theme from this file.

// SUPABASE
// 2026-11-25 (hotfix): body respons BOLEH kosong. RPC yang return void dijawab PostgREST tanpa isi, dan res.json() di
// atasnya melempar "Unexpected end of JSON input" walau penulisan ke DB sudah berhasil (kelihatan sebagai gagal simpan pagu
// total). Body non-JSON (mis. halaman 404 HTML) sekarang jadi error terbaca (HTTP status + potongan isi), bukan SyntaxError.
// opts.signal (AbortSignal, opsional): pembatalan request (lihat terbaru-saja.js). Dibatalkan = melempar AbortError, bukan {error}.
async function rpc(fn, params, opts) {
  const res = await sesiFetch(`rpc/${fn}`, {
    method: 'POST',
    body: JSON.stringify(params),
    ...(opts && opts.signal ? { signal: opts.signal } : {})
  });
  const raw = await res.text();
  let data = null, bisaParse = true;
  if (raw.trim()) { try { data = JSON.parse(raw); } catch { bisaParse = false; } }
  const potong = raw.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!res.ok) {
    if (bisaParse && data && typeof data === 'object') return {data:null, error:data};
    return {data:null, error:{message: `HTTP ${res.status}${potong ? ': ' + potong : ''}`}};
  }
  if (!bisaParse) return {data:null, error:{message: `Respons server bukan JSON (HTTP ${res.status}): ${potong}`}};
  return {data, error:null};
}
S.rpc = rpc;

// Verified Product (centang biru INAPROC) — daftar kode_produk-nya ditarik SEKALI per mount
// (1 baris jsonb, RPC get_verified_kode_produk). Gagal/belum dimigrasi -> set kosong, fitur
// lain tetap jalan. Dipakai buat: badge di kartu, urutan (verified paling atas), toggle "Verified".
S.verifiedKode = new Set();
S.onlyVerified = false;
S.verifiedReady = (async () => {
  try {
    const { data, error } = await rpc('get_verified_kode_produk', {});
    if (!error && Array.isArray(data)) S.verifiedKode = new Set(data);
  } catch (_) { /* abaikan */ }
  // Clipboard hasil resume sesi / Converter bisa sudah ke-render sebelum data ini datang.
  try {
    if (S.verifiedKode.size && S.clipboard && S.clipboard.length && typeof S.updateClipboard === 'function') S.updateClipboard();
    if (S.verifiedKode.size && S.convRows && S.convRows.length && typeof S.renderConvResults === 'function') S.renderConvResults(S.convRows);
  } catch (_) { /* render ulang best-effort */ }
})();
S.isVerified = (r) => !!(r && S.verifiedKode.has(r.kode_produk));
// 0 = verified, 1 = link e-Katalog bersih, 2 = lainnya (dipakai applySort)
// Teks sel Link di OUTPUT (Export Excel, dst). Penanda Verified cuma ikut kalau opsi
// "Tandai Verified di output" di Pengaturan dinyalakan — default mati.
S.linkLabelOutput = (kode) => 'Lihat di e-Katalog' + ((S.pnmSettings && S.pnmSettings.outputVerified && S.verifiedKode.has(kode)) ? ' · Verified ✓' : '');
S.katalogRank = (r) => S.isVerified(r) ? 0 : (S.cleanLinkV6(r.link_v6) ? 1 : 2);

function rupiah(n) {
  if (!n && n !== 0) return '—';
  return 'Rp ' + Number(n).toLocaleString('id-ID');
}
S.rupiah = rupiah;

// Badge status stok — SATU sumber dipakai renderResults (Cari Cepat) DAN
// convRowHtml (Converter, lihat index.js), biar kalau logikanya berubah gak
// perlu diubah di 2 tempat yang gampang ketinggalan sinkron. `r` butuh
// stok_status/stok_qty (dan stok_komponen_terdata/total buat SET) — field ini
// diisi enrichResultsWithStok(), dipanggil abis runSearch() DAN abis
// finishConvBatch() di Converter.
//
// STOK BY QTY DIMINTA (Permintaan RS): READY/INDENT bukan lagi ambang tetap 5 pcs dari
// view server, tapi "apakah stok cukup untuk qty yang diminta". Qty tidak ada/invalid
// dianggap 1. Dua helper di bawah jadi SATU-SATUNYA tempat aturan ini hidup:
//  - Cari Cepat / Converter (tanpa qty)  → qty 1 (lihat enrichResultsWithStok di index.js)
//  - item Clipboard / Kebutuhan RS       → qty item (qty clipboard = qty Permintaan RS yang
//                                          ikut sinkron, atau override manual user)
S.qtyButuh = (qty) => {
  const n = Math.floor(Number(qty));
  return Number.isFinite(n) && n >= 1 ? n : 1;
};

// `r` cukup punya stok_status + stok_qty (produk hasil search, item clipboard, atau shape sendiri).
//  - tanpa data stok (null)            → null (caller yang tentukan placeholder)
//  - SET dengan komponen belum lengkap → DATA_TIDAK_LENGKAP, tidak ditebak dari qty
//  - ada angka stok                    → READY kalau stok >= qty diminta, selain itu INDENT.
//    Untuk SET angkanya "bisa rakit N set" (buildable_qty), jadi perbandingannya sama.
//  - status ada tapi angka stok tidak ada → percaya status dari server
S.stokStatusUntukQty = (r, qty) => {
  const st = r && r.stok_status;
  if (st !== 'READY' && st !== 'INDENT') return st || null;
  if (r.stok_qty == null || r.stok_qty === '') return st;
  const stok = Number(r.stok_qty);
  if (!Number.isFinite(stok)) return st;
  return stok >= S.qtyButuh(qty) ? 'READY' : 'INDENT';
};

// `qty` = qty yang diminta (opsional, default 1). Dengan qty > 1 badge juga menampilkan
// "butuh N" supaya jelas kenapa statusnya Ready/Indent.
const stokBadgeHtml = (r, isSet, qty) => stokBadgeBersama(S, r, isSet, qty);
S.stokBadgeHtml = stokBadgeHtml;

// Status stok untuk OUTPUT yang dilihat sales (Export Excel, Copy tabel Converter).
// Biner: cuma READY / INDENT. DATA_TIDAK_LENGKAP (komponen SET belum ada di DB)
// cukup urusan marketing support, jadi di output ditampilkan sebagai INDENT.
// Badge di UI internal TIDAK lewat sini — tetap nunjukin "Stok x/y" dst.
// Return null kalau memang gak ada data stok sama sekali (caller yang nentuin placeholder).
S.stokStatusOutput = (status) => status === 'READY' ? 'READY'
  : (status === 'INDENT' || status === 'DATA_TIDAK_LENGKAP') ? 'INDENT'
  : null;

// MAX_THUMB_PX: dimensi maksimum sisi terpanjang thumbnail sebelum di-embed ke Excel.
// Gambar di sheet cuma ditampilkan ±80x65px, jadi resolusi sumber (kadang 800px+/gambar
// dari server) jauh lebih besar dari kebutuhan tampilan. Downscale di sini adalah
// pengurang ukuran file paling besar karena berat PNG kira-kira sebanding kuadrat dimensi.
const MAX_THUMB_PX = 240;

async function removeBackground(base64) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      // hitung ukuran target, downscale kalau sumbernya lebih besar dari MAX_THUMB_PX
      const scale = Math.min(1, MAX_THUMB_PX / Math.max(img.width, img.height));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = data.data;
      // ambil warna pojok kiri atas sebagai warna background
      const bgR = d[0], bgG = d[1], bgB = d[2];
      const threshold = 30;
      for (let i = 0; i < d.length; i += 4) {
        const dr = Math.abs(d[i] - bgR);
        const dg = Math.abs(d[i+1] - bgG);
        const db = Math.abs(d[i+2] - bgB);
        if (dr < threshold && dg < threshold && db < threshold) {
          d[i+3] = 0; // transparan
        }
      }
      ctx.putImageData(data, 0, 0);
      resolve(canvas.toDataURL('image/png').split(',')[1]);
    };
    img.onerror = () => resolve(base64);
    img.src = 'data:image/png;base64,' + base64;
  });
}
S.removeBackground = removeBackground;

// Baca dimensi PNG dari header IHDR (byte 16-23) tanpa decode gambar -- sinkron & murah.
// Dipakai export Excel supaya gambar TIDAK di-stretch ke kotak tetap: gambar tipis/panjang
// (mis. pinset 65x700) dulu dipaksa ke 80x65 sehingga gepeng. null = bukan PNG valid.
function pngSizeFromBase64(b64) {
  try {
    const bin = atob(String(b64).slice(0, 48));
    if (bin.length < 24 || bin.charCodeAt(1) !== 0x50 || bin.charCodeAt(2) !== 0x4E || bin.charCodeAt(3) !== 0x47) return null;
    const rd = (o) => ((bin.charCodeAt(o) << 24) | (bin.charCodeAt(o + 1) << 16) | (bin.charCodeAt(o + 2) << 8) | bin.charCodeAt(o + 3)) >>> 0;
    const w = rd(16), h = rd(20);
    return (w > 0 && h > 0) ? { w, h } : null;
  } catch (e) { return null; }
}
S.pngSizeFromBase64 = pngSizeFromBase64;

// Tempel gambar ke sheet ExcelJS dengan rasio ASLI: muat (contain) di dalam kotak boxW x boxH,
// lalu ditengahkan di sel. ws.getColumn/getRow dipakai untuk ukuran sel (px); kalau belum diset
// dipakai default Excel. Ukuran gambar tidak terbaca -> perilaku lama (kotak penuh).
S.placeImageFit = function (wb, ws, imgId, b64, row, col, boxW, boxH) {
  const dim = pngSizeFromBase64(b64);
  if (!dim) { ws.addImage(imgId, { tl: { col: col - 0.9, row: row - 0.9 }, ext: { width: boxW, height: boxH } }); return; }
  const k = Math.min(boxW / dim.w, boxH / dim.h);
  const fw = Math.max(1, Math.round(dim.w * k)), fh = Math.max(1, Math.round(dim.h * k));
  const cellW = ((ws.getColumn(col).width || 8.43) * 7 + 5);
  const cellH = ((ws.getRow(row).height || 15) * 96 / 72);
  const offX = Math.max(0, (cellW - fw) / 2), offY = Math.max(0, (cellH - fh) / 2);
  ws.addImage(imgId, { tl: { col: (col - 1) + offX / cellW, row: (row - 1) + offY / cellH }, ext: { width: fw, height: fh } });
};

// FETCH IMAGE AS BASE64
// SECURITY FIX: bucket 'thumbnails' privat -- dulu `fetch(url)` ke URL public
// deterministik (S.THUMB_BASE + kode + '.png') gak butuh auth apa pun. Sekarang
// perlu signed URL dulu (window.PNM_getSignedUrl, sudah di-cache di sana per
// kode -- pemanggil fungsi ini biasanya lewat Promise.all() per-kode paralel,
// jadi cache itu juga yang mencegah dobel-sign kalau kode yang sama kebetulan
// diminta lagi di tempat lain dalam sesi yang sama, mis. abis kelihatan di
// preview modal). createSignedUrl gagal (file gak ada) diperlakukan sama
// seperti dulu response non-ok: balikin null, pemanggil yang mutusin fallback.
async function fetchImageBase64(kode_asli, kode_produk) {
  const kodeForUrl = (kode_asli && kode_asli.trim()) ? kode_asli.trim() : kode_produk;
  try {
    const url = await window.PNM_getSignedUrl('thumbnails', kodeForUrl + '.png');
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch { return null; }
}
S.fetchImageBase64 = fetchImageBase64;

// CLIPBOARD
// Satu-satunya jalan masuk dari Cari Cepat yang boleh nulis ke database — dipicu
// CUMA dari klik eksplisit tombol "Tambahkan ke Konversi" (lihat renderResults),
// gak pernah dari klik kartu. Kalau belum ada sesi jalan, konfirmasi dulu biar
// bikin row sesi_konversi itu keputusan sadar, bukan efek samping diam-diam.
async function handleClipToggleClick(kode, action) {
  if (action === 'remove') { removeFromClip(kode); return; }
  const isFirstCommit = !S.currentSesiId; // ini yang nentuin apa perlu konfirmasi DAN apa perlu eskalasi pintu
  if (isFirstCommit) {
    const ok = await S.showConfirmModal({
      title: 'Mulai Konversi Baru?',
      text: 'Produk ini bakal masuk ke sesi konversi baru. Kalau cuma mau cari info produk (harga/link/gambar) buat dikirim ke pelanggan, gak perlu ini — tombol Copy di kartu udah cukup.',
      okText: 'Ya, Mulai Konversi'
    });
    if (!ok) return;
  }
  addToClip(kode);
  // Cuma pindah pintu pas KOMIT PERTAMA (baru mulai sesi) — kalau sesi udah
  // jalan dan orang lagi nambahin produk lagi dari Cari Cepat, biarin tetep di
  // situ (mungkin lagi nyari beberapa produk sekaligus sebelum balik ke Konversi).
  if (isFirstCommit && typeof S.switchDoor === 'function') S.switchDoor('konversi');
}

S.handleClipToggleClick = handleClipToggleClick; // dipakai tombol "Tambahkan ke Konversi" di kartu hasil (search.js)

// MUTASI Clipboard: menerima BARIS PRODUK (bukan kode), tanpa lookup, tanpa toast, tanpa DOM selain render ulang.
// Dari mana barisnya berasal (hasil cari / katalog) urusan pemanggil — lihat produk-katalog.js (S.getProduk, S.muatProduk).
// opts.noToggle: produk yang sudah ada di clipboard DILEWATI ('dup'), bukan dikeluarkan.
// Mengembalikan 'added' | 'removed' | 'dup' | 'firm' | 'stok'.
function tambahProdukKeClip(r, opts) { // opts.via = dari fitur mana produk ini masuk (dicatat di item, tampil di peringatan Export)
  if (S.clipboard.some(c => c.kode_produk === r.kode_produk)) {
    if (opts && opts.noToggle) return 'dup';
    removeFromClip(r.kode_produk);
    return 'removed';
  }
  // Aturan penolakan (belum firm; stok masih di-fetch di belakang sehingga item bakal ke-snapshot dengan stok kosong
  // dan ikut ke-persist ke sesi + Export) hidup di satu tempat: S.alasanTolakProduk (produk-katalog.js).
  const tolak = S.alasanTolakProduk(r);
  if (tolak) return tolak;
  const isSet = r.tipe && r.tipe.toLowerCase() === 'set';
  const newItem = {
    kode_produk: r.kode_produk,
    kode_asli: r.kode_asli || null,
    nama_produk: r.nama_produk,
    tipe: r.tipe,
    is_set: isSet,
    produk_id: r.id || null,
    no_akd: r.no_akd,
    kode_kfa: r.kode_kfa,
    link_v6: r.link_v6,
    harga_ekat: r.harga_ekat || null,
    tahun_harga: r.tahun_harga || null,
    harga_swasta: r.harga_swasta || null,
    tahun_harga_swasta: r.tahun_harga_swasta || null,
    grub_set: r.grub_set !== undefined ? (r.grub_set || null) : undefined, // penanda saja; TIDAK ikut di-POST ke sesi_konversi_item (tak ada kolomnya)
    stok_status: r.stok_status || null,
    stok_qty: r.stok_qty ?? null,
    qty: 1,
    _via: (opts && opts.via) || 'manual'
  };
  // Produk ini sudah dialokasikan di Kebutuhan RS (qty permintaan terisi) → qty langsung ikut, bukan 1.
  const rsQtyAwal = typeof S.rsQtyForClipItem === 'function' ? S.rsQtyForClipItem(newItem) : null;
  if (rsQtyAwal != null) newItem.qty = rsQtyAwal;
  S.clipboard.push(newItem);
  updateClipboard();
  S.renderResults(S.lastResults);
  lengkapiGrubSet(newItem);
  persistAddItem(newItem); // simpan ke sesi (async, gak nunggu biar UI tetep responsif)
  return 'added';
}
S.tambahProdukKeClip = tambahProdukKeClip;

// Jalur UI dari kartu hasil pencarian (toggle tambah/keluar): cari baris lewat katalog, mutasi, lalu toast alasan penolakan.
// opts.quiet: tanpa toast per produk (dipakai tambah-banyak, yang merangkum hasilnya sendiri).
// Mengembalikan 'added' | 'removed' | 'dup' | 'firm' | 'stok' | 'missing'.
function addToClip(kode, opts) {
  const quiet = !!(opts && opts.quiet);
  const r = S.getProduk(kode);
  if (!r) return 'missing';
  const status = tambahProdukKeClip(r, opts);
  if (!quiet && S.showToast) {
    if (status === 'firm') S.showToast('Produk belum firm', 'warning', { detail: 'Link V6 masih ada catatan, jadi tidak dipakai untuk konversi.' });
    else if (status === 'stok') S.showToast('Stok masih dicek, coba lagi sebentar');
  }
  return status;
}
S.addToClip = addToClip;

// Tambah SEMUA produk rentang pilihan keyboard (Shift+↑↓ lalu Enter) ke Konversi sekaligus.
// Beda dari tombol Tambah di kartu: yang sudah ada di Konversi DILEWATI (tidak ikut dikeluarkan), konfirmasi "Mulai
// Konversi Baru?" cuma sekali untuk seluruh rentang, dan hasilnya dirangkum dalam satu toast.
let clipAddManyBusy = false;
async function handleClipAddMany(kodes) {
  if (clipAddManyBusy) return; // Enter ditekan lagi selagi konfirmasi masih terbuka
  clipAddManyBusy = true;
  try {
    const uniq = [...new Set(kodes)];
    const todo = uniq.filter(k => !S.clipboard.some(c => c.kode_produk === k));
    if (!todo.length) { if (S.showToast) S.showToast('Semua produk yang dipilih sudah ada di Konversi'); return; }
    const isFirstCommit = !S.currentSesiId;
    if (isFirstCommit) {
      const ok = await S.showConfirmModal({
        title: 'Mulai Konversi Baru?',
        text: `${todo.length} produk terpilih bakal masuk ke sesi konversi baru. Kalau cuma mau cari info produk (harga/link/gambar) buat dikirim ke pelanggan, gak perlu ini — tombol Copy di kartu (atau Ctrl+C) udah cukup.`,
        okText: `Ya, Tambah ${todo.length} Produk`
      });
      if (!ok) return;
    }
    const n = { added: 0, firm: 0, stok: 0, missing: 0 };
    for (const k of todo) {
      const res = addToClip(k, { quiet: true, noToggle: true });
      if (res === 'added') n.added++; else if (res in n) n[res]++;
    }
    const notes = [];
    if (uniq.length - todo.length) notes.push(`${uniq.length - todo.length} sudah ada`);
    if (n.firm) notes.push(`${n.firm} belum firm`);
    if (n.stok) notes.push(`${n.stok} stoknya masih dicek, coba lagi sebentar`);
    if (n.missing) notes.push(`${n.missing} tidak ditemukan di hasil`);
    if (S.showToast) {
      const head = n.added ? `${n.added} produk ditambahkan ke Konversi` : 'Tidak ada produk yang ditambahkan';
      S.showToast(head + (notes.length ? ' — dilewati: ' + notes.join(', ') : ''), n.added ? undefined : 'error');
    }
    if (isFirstCommit && n.added && typeof S.switchDoor === 'function') S.switchDoor('konversi');
  } finally {
    clipAddManyBusy = false;
  }
}
S.handleClipAddMany = handleClipAddMany; // dipakai Enter di Cari Produk saat ada rentang Shift+↑↓ (search.js)
const hapusBerjalan = new Map(); // kode_produk -> Promise penghapusan ke server yang belum selesai (Undo menunggu ini)
function removeFromClip(kode) {
  const idx = S.clipboard.findIndex(c => c.kode_produk === kode);
  const removed = idx === -1 ? null : S.clipboard[idx];
  const sesiId = S.currentSesiId || null;
  S.clipboard = S.clipboard.filter(c => c.kode_produk !== kode);
  updateClipboard();
  S.renderResults(S.lastResults);
  if (!removed) return undefined;
  const salinan = { ...removed };
  const p = persistRemoveItem(removed).then(ok => {
    if (ok !== false) return;
    // Server menolak / gagal: jangan biarkan layar berbohong — kembalikan ke posisi semula (hanya di sesi yang sama).
    if ((S.currentSesiId || null) !== sesiId) return;
    if (undoKode === kode) sembunyikanUndo();
    S.batalkanUndoHp?.();
    if (!S.clipboard.some(c => c.kode_produk === kode)) S.clipboard.splice(Math.min(idx, S.clipboard.length), 0, removed);
    updateClipboard();
    S.renderResults(S.lastResults);
  });
  hapusBerjalan.set(kode, p);
  p.finally(() => { if (hapusBerjalan.get(kode) === p) hapusBerjalan.delete(kode); });
  // Di HP snackbar-nya milik mobile.js.
  if (!window.matchMedia?.('(max-width:640px)').matches) tampilkanUndo(salinan, idx, sesiId);
  return p;
}

// Snackbar "Urungkan" desktop, pola sama dengan HP (mobile.js).
let undoEl = null, undoTimer = null, undoKode = null, undoAksi = null;
function sembunyikanUndo() {
  clearTimeout(undoTimer);
  undoKode = null; undoAksi = null;
  if (undoEl) undoEl.hidden = true;
}
function tampilkanUndo(salinan, idx, sesiId) {
  const root = document.getElementById('app-root');
  if (!root) return;
  if (!undoEl) {
    undoEl = document.createElement('div');
    undoEl.className = 'clip-undo';
    undoEl.setAttribute('role', 'status');
    undoEl.innerHTML = '<span></span><button type="button">Urungkan</button>';
    undoEl.querySelector('button').addEventListener('click', async () => {
      const fn = undoAksi;
      sembunyikanUndo();
      if (!fn) return;
      const ok = await fn().catch(() => false);
      showToast(ok ? 'Produk dikembalikan' : 'Tidak bisa dikembalikan', ok ? 'success' : 'warning', ok ? undefined : { detail: 'Sesi berubah atau produk sudah ada lagi. Tambahkan dari Cari.' });
    });
    root.appendChild(undoEl);
  }
  clearTimeout(undoTimer);
  undoKode = salinan.kode_produk;
  undoAksi = () => pulihkanItemKeClip(salinan, idx, sesiId);
  undoEl.firstChild.textContent = `${String(salinan.nama_produk || salinan.kode_produk).slice(0, 48)} dihapus`;
  undoEl.hidden = false;
  undoTimer = setTimeout(sembunyikanUndo, 6500);
}
S.removeFromClip = removeFromClip;

// UNDO hapus (snackbar di HP, mobile.js). `salinan` = salinan item SEBELUM dihapus, `idx` = posisi lamanya, `sesiId` = sesi saat dihapus.
// Menunggu DELETE ke server selesai dulu (kalau tidak, POST ulang bisa mendarat sebelum DELETE), lalu menambahkan lagi lewat jalur simpan
// yang sama dengan tambah biasa. Yang kembali: produk + qty. Tautan Kebutuhan RS yang sempat dilepas trigger database TIDAK ikut kembali.
// Mengembalikan true bila produk dipulihkan.
async function pulihkanItemKeClip(salinan, idx, sesiId) {
  if (!salinan || !salinan.kode_produk) return false;
  const kode = salinan.kode_produk;
  const tunggu = hapusBerjalan.get(kode);
  if (tunggu) { try { await tunggu; } catch (_) { /* hasil dibaca dari isi S.clipboard di bawah */ } }
  if ((S.currentSesiId || null) !== (sesiId || null)) return false; // pindah sesi / sesi ditutup selagi menunggu
  if (S.clipboard.some(c => c.kode_produk === kode)) return false; // sudah ada lagi (penghapusan ditolak server lalu dikembalikan, atau ditambah ulang)
  const item = { ...salinan };
  delete item._sesiItemId; delete item._gagalSimpan; // baris lama sudah terhapus di server: simpan sebagai baris baru
  S.clipboard.splice(Math.max(0, Math.min(Number.isInteger(idx) ? idx : S.clipboard.length, S.clipboard.length)), 0, item);
  updateClipboard();
  S.renderResults(S.lastResults);
  persistAddItem(item);
  return true;
}
S.pulihkanItemKeClip = pulihkanItemKeClip;

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// PEMERIKSAAN BRAND SAAT OUTPUT (logika murni di brand-sesi.js)
//
// Tidak ada langkah tambahan di depan: user menambah produk seperti biasa. Saat Export / Record / SPH:
//   - Instrumen + Set satu brand -> langsung jalan. UNIT bebas lintas brand (tidak dihitung).
//   - Lebih dari satu brand      -> SATU popup yang menyebut produk mana yang bukan brand utamanya; user pilih lanjut / batal.
//   - Brand tidak terbaca dari server -> diblokir (fail-closed). Layar != data != DB -> diblokir.
// Panel Clipboard hanya menampilkan status pasif (tanpa kontrol) supaya campur brand terlihat SEBELUM menekan Export.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
let periksaTimer = null;
S._campurDikonfirmasi = ''; // tanda tangan komposisi campur yang sudah disetujui user (Export -> Record tidak ditanya dua kali untuk isi yang sama)

function renderStatusBrand() {
  const st = document.getElementById('brand-sesi-status');
  if (!st) return;
  const a = analisisBrand({ items: S.clipboard || [], brandOf: (k) => S.brandTahu(k) });
  const r = ringkasStatus(a);
  st.textContent = r.teks;
  st.hidden = !r.teks;
  st.classList.toggle('brand-sesi-bahaya', r.bahaya);
}

// Isi Clipboard berubah -> pastikan brand tiap Instrumen/Set terbaca (1 query kecil, cache) lalu gambar ulang status. Tidak memblokir UI.
function jadwalPeriksaBrand() {
  renderStatusBrand();
  if (periksaTimer) return;
  periksaTimer = setTimeout(async () => {
    periksaTimer = null;
    const perlu = (S.clipboard || []).filter(i => kenaDikotomi(i) && S.brandTahu(i.kode_produk) === undefined);
    if (perlu.length) { try { await S.enrichBrand(perlu.map(i => ({ kode_produk: i.kode_produk }))); } catch (_) { /* tetap TIDAK DIKETAHUI */ } }
    renderStatusBrand();
  }, 0);
}

// ── SEGARKAN DARI MASTER ──
// PRINSIP: isi Clipboard DINAMIS. Item disalin dari master saat ditambahkan (dan disimpan di sesi_konversi_item), tetapi setiap
// output -- Export / SPH / Record / daftar -- harus sesuai kondisi data TERBARU. Baru BEKU saat Record (konversi_item) / sesi
// diselesaikan; sesi yang sudah selesai (S.sesi.isClosed) TIDAK disegarkan lagi supaya Riwayat & Export setelah Record tetap
// sama dengan dokumen yang sudah keluar.
// Field: nama_produk, link_v6, no_akd, kode_kfa, harga_ekat/swasta + tahunnya (lihat FIELD_MASTER di link-master.js).
// BUKAN bagian ini: qty (keputusan sales) dan stok (punya jalur enrichment sendiri).
// Sumber:
//  - murah (selalu): 1 query tabel `produk` per 80 kode -> nama_produk, link_v6.
//  - penuh (opts.penuh): RPC search_produk_dengan_harga per kode (SUMBER YANG SAMA dengan yang mengisi item saat ditambahkan,
//    jadi aturan tahun / jenis harga tidak digandakan di sini), 6 paralel, melewati cache. Kode yang gagal dibaca tidak diubah.
// opts: { link = true, nama = true, penuh = false, simpan = true }
//  - link:false untuk mode Swasta (kolom link tidak dipakai di output). Field lain tetap dicek di semua mode.
//  - simpan:false = hanya memori & layar (mis. item sesi LAIN di Gabung Sesi), tidak menulis ke baris sesi.
// Tidak pernah throw. Return { perubahan:[{kode,f,dari,ke}], diubah (link), namaDiubah, hargaDiubah, lainDiubah, jadiCatatan, gagal, beku }.
const LINK_MASTER_BATCH = 80;
const FIELD_HARGA = ['harga_ekat', 'tahun_harga', 'harga_swasta', 'tahun_harga_swasta'];
async function segarkanDariMaster(items, opts) {
  const o = opts || {};
  const pakaiLink = o.link !== false;
  const pakaiNama = o.nama !== false;
  const penuh = !!o.penuh;
  const simpan = o.simpan !== false;
  const hasil = { perubahan: [], diubah: [], namaDiubah: [], hargaDiubah: [], lainDiubah: [], jadiCatatan: [], gagal: false, beku: false };
  if (S.sesi && S.sesi.isClosed) { hasil.beku = true; return hasil; } // sesi selesai = beku
  const daftar = (items || []).filter(i => i && i.kode_produk);
  if (!daftar.length) return hasil;
  const sesiId = S.currentSesiId || null;
  const kodes = [...new Set(daftar.map(i => i.kode_produk))];
  const master = new Map(); // kode_produk -> { field: nilai terbaru } (hanya field yang berhasil dibaca)
  const isi = (kode, obj) => master.set(kode, { ...(master.get(kode) || {}), ...obj });
  for (let n = 0; n < kodes.length; n += LINK_MASTER_BATCH) {
    const chunk = kodes.slice(n, n + LINK_MASTER_BATCH);
    const inList = chunk.map(k => '"' + String(k).replace(/["\\]/g, '') + '"').join(',');
    try {
      const res = await sesiFetch(`produk?kode_produk=in.(${encodeURIComponent(inList)})&select=kode_produk,link_v6,nama_produk&limit=${chunk.length}`);
      if (!res.ok) { hasil.gagal = true; continue; }
      (await res.json()).forEach(r => isi(r.kode_produk, { link_v6: r.link_v6, nama_produk: r.nama_produk }));
    } catch (_) { hasil.gagal = true; }
  }
  if (penuh && typeof S.findProdukByKodeExact === 'function') {
    let idx = 0;
    const kerja = async () => {
      while (idx < kodes.length) {
        const kode = kodes[idx++];
        try {
          const { produk, errMsg } = await S.findProdukByKodeExact(kode, { fresh: true });
          if (errMsg) { hasil.gagal = true; continue; }
          if (!produk) continue; // tidak ditemukan di katalog: biarkan apa adanya (jangan menghapus data)
          const baris = {};
          ['nama_produk', 'link_v6', 'no_akd', 'kode_kfa', ...FIELD_HARGA].forEach(f => { if (f in produk) baris[f] = produk[f]; });
          isi(kode, baris);
        } catch (_) { hasil.gagal = true; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, kodes.length) }, kerja));
  }
  // Selama await di atas, user bisa pindah sesi / Clipboard dikosongkan / sesi ditutup: jangan menulis ke sesi yang sudah bukan ini.
  if ((S.currentSesiId || null) !== sesiId) return hasil;
  if (S.sesi && S.sesi.isClosed) { hasil.beku = true; return hasil; }

  const beda = bandingkanFieldMaster(daftar, master).map(b => ({
    ...b, perubahan: b.perubahan.filter(p => (p.f === 'link_v6' ? pakaiLink : p.f === 'nama_produk' ? pakaiNama : true)),
  })).filter(b => b.perubahan.length);
  beda.forEach(({ item, kode, perubahan }) => {
    perubahan.forEach(({ f, dari, ke }) => {
      item[f] = ke;
      const rec = { kode, f, dari, ke };
      hasil.perubahan.push(rec);
      if (f === 'link_v6') {
        hasil.diubah.push({ kode, dari, ke });
        if (ke && S.parseLinkV6(ke).state === 'catatan') hasil.jadiCatatan.push(kode);
      } else if (f === 'nama_produk') hasil.namaDiubah.push({ kode, dari, ke });
      else if (FIELD_HARGA.includes(f)) hasil.hargaDiubah.push(rec);
      else hasil.lainDiubah.push(rec);
    });
    if (S.linkCache) S.linkCache.delete(kode); // cache link Copy-ke-Sheet / Riwayat ikut usang
    if (S.kodeExactCache && !penuh) S.kodeExactCache.delete(String(kode).toLowerCase()); // cache Converter (mode penuh sudah menulis data baru ke cache)
  });

  // Simpan ke baris sesi (kalau ada) supaya tidak balik ke nilai lama setelah refresh. Gagal simpan tidak
  // membatalkan apa pun: nilai di memori sudah benar untuk output saat ini, dan akan disegarkan lagi nanti.
  // Satu PATCH per item, hanya berisi kolom yang memang berubah.
  if (sesiId && simpan) {
    const tersimpan = beda.filter(b => b.item._sesiItemId != null);
    if (tersimpan.length) {
      const ok = await Promise.all(tersimpan.map(async ({ item, perubahan }) => {
        try {
          const body = {}; perubahan.forEach(({ f, ke }) => { body[f] = ke; });
          const r = await sesiFetch(`${SESI_ITEM_TABLE}?id=eq.${item._sesiItemId}`, { method: 'PATCH', body: JSON.stringify(body) });
          return r.ok;
        } catch (_) { return false; }
      }));
      if (ok.some(Boolean) && S.sesiPeekCache) S.sesiPeekCache.delete(String(sesiId)); // isi "Lihat isi" sesi ini sudah usang
      if (ok.some(v => !v)) console.warn('[clipboard] sebagian data terbaru gagal disimpan ke sesi', tersimpan.filter((_, i) => !ok[i]).map(b => b.kode));
    }
  }
  return hasil;
}
S.segarkanDariMaster = segarkanDariMaster;
// Nama lama dipertahankan untuk pemanggil yang hanya peduli link (perilaku persis seperti sebelumnya).
const segarkanLinkDariMaster = (items) => segarkanDariMaster(items, { link: true, nama: false });
S.segarkanLinkDariMaster = segarkanLinkDariMaster;

// GERBANG KELUAR. Dipanggil di AWAL Export / Record / SPH (aksi = label untuk pesan). Mengembalikan POTRET imutabel isi Clipboard
// yang BOLEH diproses, atau null (batal; user sudah diberi tahu alasannya). Seluruh output turunan (sheet, file, Record, SPH, lampiran)
// WAJIB dibuat dari potret ini, tidak boleh membaca S.clipboard lagi.
//  1. Layar (DOM) == data (S.clipboard); kalau beda: gambar ulang + berhenti (staf harus melihat isi sebenarnya dulu).
//  1b. Link e-Katalog (link_v6) dibaca ULANG dari data produk, supaya link yang baru diisi tidak tertinggal di snapshot. Gagal baca = lanjut + peringatan.
//  2. Brand Instrumen/Set dibaca ULANG dari server (cache dibuang). Gagal baca = blok.
//  3. Layar == item sesi di DB (item yang ada di server tapi tidak tampil = jalur diam-diam ke output).
//  4. Brand campur -> popup lanjut/batal (sekali per komposisi yang sama).
//  5. Setelah semua await (fetch, modal), isi Clipboard / sesi harus masih sama; kalau berubah -> batal, jangan ekspor isi lain.
async function ambilSnapshotKeluar(aksi) {
  const label = aksi || 'output';
  const awal = S.clipboard.slice();
  if (!awal.length) return potret([]);
  const sesiAwal = S.currentSesiId || null;
  const domKodes = [...S.clipList.querySelectorAll('.clip-item[data-kode]')]
    .filter(n => !n.classList.contains('rt-removing')).map(n => n.dataset.kode);
  const beda = selisihDom(domKodes, awal);
  if (beda.hanyaData.length || beda.hanyaLayar.length) {
    console.warn('[clipboard] layar tidak sinkron dengan data', beda, awal.filter(i => beda.hanyaData.includes(i.kode_produk)).map(i => ({ kode: i.kode_produk, via: i._via })));
    updateClipboard();
    S.showToast('Daftar Clipboard tadi tidak sinkron dengan datanya — sudah digambar ulang', 'warning',
      { detail: `Cek lagi isinya, lalu ulangi ${label}. Tidak tampil di layar: ${beda.hanyaData.slice(0, 5).join(', ') || '-'}.` });
    return null;
  }
  // Data terbaru dari master SEBELUM potret dibuat (potret = imutabel, jadi harus sekarang): nama, link, AKD/KFA, HARGA + tahun.
  // Isi Clipboard dinamis; baru beku saat Record / sesi selesai (di sesi yang sudah selesai ini tidak melakukan apa-apa).
  // Mode Swasta tidak memakai kolom link, jadi link dilewati. Bukan soal keamanan seperti brand -> gagal baca tidak memblokir.
  {
    const lk = await segarkanDariMaster(awal, { link: !S.modeSwastaOutput, nama: true, penuh: true });
    if (lk.perubahan.length) { updateClipboard(); S._penuhTs = Date.now(); }
    const daftarKode = (arr) => arr.slice(0, 5).map(d => d.kode).join(', ') + (arr.length > 5 ? ' …' : '');
    const uniq = (arr) => new Set(arr.map(d => d.kode)).size;
    if (lk.hargaDiubah.length) {
      const per = new Map(); lk.hargaDiubah.forEach(d => { if (d.f === (S.modeSwastaOutput ? 'harga_swasta' : 'harga_ekat')) per.set(d.kode, d); });
      const rp = (v) => (v == null ? 'tanpa harga' : S.rupiah(v));
      const detail = per.size
        ? [...per.values()].slice(0, 4).map(d => `${d.kode}: ${rp(d.dari)} → ${rp(d.ke)}`).join('\n') + (per.size > 4 ? `\n… dan ${per.size - 4} lainnya` : '')
        : daftarKode(lk.hargaDiubah);
      S.showToast(`Harga diperbarui dari data produk (${uniq(lk.hargaDiubah)} item)`, 'warning', { detail });
    }
    if (lk.diubah.length) S.showToast(`Link e-Katalog diperbarui dari data produk (${lk.diubah.length} item)`, 'success', { detail: daftarKode(lk.diubah) });
    if (lk.namaDiubah.length) S.showToast(`Deskripsi produk diperbarui dari data produk (${lk.namaDiubah.length} item)`, 'success', { detail: daftarKode(lk.namaDiubah) });
    if (lk.lainDiubah.length) S.showToast(`Data AKD / KFA diperbarui dari data produk (${uniq(lk.lainDiubah)} item)`, 'success', { detail: daftarKode(lk.lainDiubah) });
    if (lk.jadiCatatan.length) {
      S.showToast(`${lk.jadiCatatan.length} item kini belum firm (link ada catatan) — link-nya tidak dicantumkan di ${label}`, 'warning',
        { detail: lk.jadiCatatan.slice(0, 5).join(', ') + (lk.jadiCatatan.length > 5 ? ' …' : '') });
    }
    if (lk.gagal) S.showToast('Sebagian data produk terbaru tidak bisa dicek ke server — dipakai data yang tersimpan di Clipboard', 'warning');
  }
  try { await S.segarkanBrand(awal.filter(kenaDikotomi).map(i => i.kode_produk)); } catch (_) { /* brand tetap undefined -> diblokir di bawah */ }
  const a = analisisBrand({ items: awal, brandOf: (k) => S.brandTahu(k) });
  renderStatusBrand();
  if (!a.ok) {
    await S.showConfirmModal({ title: `${label} diblokir: brand belum bisa dipastikan`, text: `Brand produk ini belum terbaca dari server: ${a.tidakDiketahui.slice(0, 8).join(', ')}${a.tidakDiketahui.length > 8 ? ' …' : ''}.\n\nFile tidak dibuat supaya tidak ada brand yang lolos tanpa terlihat. Coba lagi sebentar.`, okText: 'Mengerti', multiline: true });
    return null;
  }
  // Item yang gagal tersimpan (persistAddItem) dicoba lagi SEKARANG; kalau tetap gagal, pemeriksaan layar == DB di bawah memblokir.
  const gagalSimpan = awal.filter(i => i._gagalSimpan || addPromises.has(i));
  if (gagalSimpan.length) await Promise.all(gagalSimpan.map(i => persistAddItem(i)));
  // Layar == item sesi di DB. Item yang ada di DB tapi TIDAK terlihat di layar (kolaborator yang realtime-nya terlewat, sisa sesi lama)
  // adalah jalur "diam-diam" ke output; gagal membaca DB = tidak bisa dipastikan = blokir.
  if (S.currentSesiId) {
    try { if (typeof S.flushQtySaves === 'function') await S.flushQtySaves(); } catch (_) { /* dicek di bawah lewat selisih qty */ }
    let d = null;
    try {
      const res = await S.sesiFetch(`${SESI_ITEM_TABLE}?sesi_id=eq.${encodeURIComponent(S.currentSesiId)}&select=kode_produk,qty&limit=2000`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      d = selisihDb(awal, await res.json());
    } catch (e) { d = null; }
    if (!d || adaSelisihDb(d)) {
      const baris = !d ? ['Isi sesi di server tidak bisa dibaca, jadi tidak bisa dipastikan sama dengan layar.']
        : [d.hanyaDb.length ? `Ada di server tapi TIDAK tampil di layar: ${d.hanyaDb.slice(0, 8).join(', ')}` : '',
           d.hanyaLokal.length ? `Tampil di layar tapi belum tersimpan di server: ${d.hanyaLokal.slice(0, 8).join(', ')}` : '',
           d.qtyBeda.length ? `Qty beda: ${d.qtyBeda.slice(0, 5).map(q => `${q.kode} layar ${q.layar} / server ${q.db}`).join(', ')}` : ''].filter(Boolean);
      console.warn('[clipboard] layar != DB', d);
      const muatUlang = d && d.hanyaDb.length && S.currentSesiId;
      const ok = await S.showConfirmModal({ title: `${label} diblokir: layar tidak sama dengan server`, text: baris.join('\n') + `\n\nFile tidak dibuat supaya tidak ada isi yang tidak Anda lihat. ${muatUlang ? 'Muat ulang sesi untuk melihat isi sebenarnya.' : 'Tunggu sebentar lalu ulangi.'}`, okText: muatUlang ? 'Muat ulang sesi' : 'Mengerti', cancelText: muatUlang ? 'Batal' : null, multiline: true });
      if (ok && muatUlang && typeof S.openSesi === 'function') { try { await S.openSesi(S.currentSesiId); } catch (_) { /* user melihat status lewat panel */ } }
      return null;
    }
  }
  if (a.campur && S._campurDikonfirmasi !== a.tandaTangan) {
    const lanjut = await S.showConfirmModal({ title: 'Ada brand lain di Clipboard', text: teksPopupCampur(a, { label }), okText: `Lanjut ${label}`, cancelText: 'Batal', danger: true, multiline: true });
    if (!lanjut) return null;
    S._campurDikonfirmasi = a.tandaTangan;
    console.info('[brand] campur brand disetujui user untuk', label, a.grup.map(g => `${g.brand}:${g.jumlah}`).join(','), 'sesi', sesiAwal || '(belum ada)');
  }
  // Link Kebutuhan RS ke produk yang TIDAK ada di Clipboard = sisa yang seharusnya sudah dilepas trigger saat produk dihapus (biasanya tanda
  // tambah/hapus yang tidak sinkron). Export hanya menulis produk dari potret, jadi ini tidak ikut ke file; hanya diberitahukan, tidak memblokir.
  const yatim = [...new Set((S.checklistItems || []).flatMap(it => (it.matched_items || []).map(l => l.kode_produk)).filter(k => k && !awal.some(c => c.kode_produk === k)))];
  if (yatim.length) {
    console.warn('[kebutuhan-rs] link ke produk yang tidak ada di Clipboard', yatim);
    S.showToast(`${yatim.length} link Kebutuhan RS menunjuk produk yang tidak ada di Clipboard`, 'warning', { detail: `${yatim.slice(0, 5).join(', ')}. Tidak ikut ke ${label}. Lepas link-nya di Kebutuhan RS.` });
  }
  if ((S.currentSesiId || null) !== sesiAwal || !samaIsi(S.clipboard, awal)) {
    S.showToast(`Isi Clipboard berubah saat ${label} disiapkan — dibatalkan`, 'warning', { detail: 'Ada perubahan (kolaborator / Auto-Match / hapus). Cek isinya lalu ulangi.' });
    return null;
  }
  return potret(urutkanClipboard(awal, S.checklistItems, S.checklistSections)); // output (Export/Record/SPH/daftar) mengikuti urutan Permintaan RS
}
S.ambilSnapshotKeluar = ambilSnapshotKeluar;

// KIRIM / SALIN DAFTAR PRODUK sebagai teks (tombol di sheet "Kirim", mobile.js). Beda dari shareSesiToWhatsApp (index.js) yang hanya
// mengirim LINK sesi: ini mengirim ISI Clipboard (nama, kode, qty x harga sesuai mode harga, total). Lewat gerbang keluar yang SAMA dengan
// Export / Record / SPH (ambilSnapshotKeluar: layar == data == DB, brand campur ditanyakan), dan teksnya dibuat dari potret itu.
// Record Konversi TIDAK ikut otomatis. aksi: 'whatsapp' | 'salin'. Mengembalikan true bila teks terkirim / tersalin.
let kirimDaftarBusy = false;
async function kirimDaftarProduk(aksi) {
  if (kirimDaftarBusy) return false;
  kirimDaftarBusy = true;
  try {
    const label = aksi === 'salin' ? 'Salin teks' : 'Kirim ke WhatsApp';
    if (!S.clipboard.length) { showToast('Clipboard masih kosong', 'warning', { detail: 'Tambahkan produk dulu.' }); return false; }
    const snap = await ambilSnapshotKeluar(label);
    if (!snap) return false; // dibatalkan / diblokir (user sudah diberi tahu alasannya)
    const { teks, tanpaHarga } = buatTeksDaftar({ namaRs: S.inpRs ? S.inpRs.value : '', items: snap, modeSwasta: !!S.modeSwastaOutput, link: it => S.cleanLinkV6?.(it.link_v6) });
    const salin = async () => {
      try { await navigator.clipboard.writeText(teks); return true; } catch (_) { return false; }
    };
    if (aksi === 'salin') {
      const mode = !!S.modeSwastaOutput;
      const tabel = snap.map(it => {
        const h = hargaSatuan(it, mode), q = parseInt(it.qty, 10) || 1;
        return [it.kode_produk, it.nama_produk, q, h == null ? 'Harga belum ada' : rupiahTeks(h), h == null ? '' : rupiahTeks(h * q), mode ? '' : (S.cleanLinkV6?.(it.link_v6) || '')];
      });
      if (await salinGanda(teks, tabel) || await salin()) { showToast(`Teks daftar produk disalin, harga ${mode ? 'Swasta' : 'e-Katalog'}`, 'success', tanpaHarga ? { detail: `${tanpaHarga} produk belum punya harga di mode ini.` } : undefined); return true; }
      showToast('Gagal menyalin teks', 'error', { detail: 'Izin clipboard ditolak browser.' });
      return false;
    }
    // Salin DULU, baru minta satu ketukan lagi untuk membuka WhatsApp: window.open sesudah await di atas sudah kehilangan
    // gestur ketukan, jadi diam-diam tidak membuka apa pun di sebagian HP.
    const tersalin = await salin();
    let url = buatUrlWhatsApp(teks);
    const panjang = urlTerlaluPanjang(url);
    if (panjang) url = 'https://wa.me/';
    const catatan = [
      tersalin ? 'Teks sudah disalin ke clipboard.' : 'Teks gagal disalin otomatis, pakai tombol Salin teks.',
      panjang ? 'Daftarnya terlalu panjang untuk diisikan otomatis, tempel manual di chat.' : 'Pilih chat tujuan di WhatsApp, teksnya sudah terisi.',
      tanpaHarga ? `${tanpaHarga} produk belum punya harga di mode ini.` : '',
    ].filter(Boolean).join('\n');
    const buka = await S.showConfirmModal({ title: 'Kirim ke WhatsApp', text: catatan, okText: 'Buka WhatsApp', cancelText: 'Tutup', multiline: true });
    if (buka && !window.open(url, '_blank')) window.location.href = url;
    return tersalin || buka;
  } finally {
    kirimDaftarBusy = false;
  }
}
S.kirimDaftarProduk = kirimDaftarProduk;
document.getElementById('btn-salin-wa')?.addEventListener('click', () => kirimDaftarProduk('salin'));

function updateClipAggregates() {
  jadwalPeriksaBrand();
  if (S.checklistPermintaanId && S.checklistItems.length) S.refreshRollupHeadersOnly();
  const n = S.clipboard.length;
  S.hdrCount.textContent = n;
  S.clipTotal.textContent = n;
  S.btnExport.disabled = n === 0;
  S.btnRecord.disabled = n === 0;
  S.btnRecord.title = n === 0 ? 'Tambahkan produk ke Clipboard dulu' : '';
  S.btnClearAll.disabled = n === 0;
  S.btnClearAll.title = n === 0 ? 'Clipboard sudah kosong' : 'Hapus semua produk dari Clipboard';
  const recordHint = document.getElementById('clip-record-hint');
  if (recordHint) recordHint.textContent = n === 0 ? 'Export dan Record aktif setelah ada produk di Clipboard.' : '';
  syncIdleState();
  S.clipEmpty.style.display = n === 0 ? 'block' : 'none';
  const tabBadge = document.getElementById('tab-badge');
  if (tabBadge) { tabBadge.textContent = n; tabBadge.style.display = n > 0 ? 'inline-block' : 'none'; }
  S.clipTabBadgeList.textContent = n;
  S.clipTabBadgeList.style.display = n > 0 ? 'inline-block' : 'none';

  // Total harga clipboard + bandingin sama Pagu (kalau ada sesi Kebutuhan RS aktif)
  let totalHargaClip = 0;
  let adaHargaKosong = false;
  S.clipboard.forEach(item => {
    const h = S.modeSwastaOutput ? item.harga_swasta : item.harga_ekat;
    if (h) totalHargaClip += h * item.qty;
    else adaHargaKosong = true;
  });
  if (n === 0) {
    S.clipTotalHarga.textContent = '';
  } else {
    S.clipTotalHarga.textContent = rupiah(totalHargaClip) + (adaHargaKosong ? ' +' : '');
  }
  // Fase 4: tag SET/tipe hanya tampil bila isi clipboard campuran; chip "N stok belum lengkap" menggantikan label berulang di baris.
  const adaSet = S.clipboard.some(c => c.is_set), adaNon = S.clipboard.some(c => !c.is_set);
  S.clipList.classList.toggle('is-mixed', adaSet && adaNon);
  const nWarn = S.clipboard.filter(c => stokKelas(c) === 'warn').length;
  const stokBar = document.getElementById('clip-stok-bar');
  if (stokBar) {
    stokBar.hidden = nWarn === 0;
    document.getElementById('clip-stok-chip-txt').textContent = `${nWarn} stok belum lengkap`;
    if (nWarn === 0 && S.clipList.classList.contains('only-stok-warn')) {
      S.clipList.classList.remove('only-stok-warn');
      document.getElementById('clip-stok-chip').setAttribute('aria-pressed', 'false');
    }
  }
  updateClipSummaryStrip();
  if (typeof S.updateSetcariSourceCount === 'function') S.updateSetcariSourceCount();
  if (n > 0 && typeof S.checklistPagu !== 'undefined' && S.checklistPagu != null) {
    const sisa = S.checklistPagu - totalHargaClip;
    S.clipBudget.classList.add('show');
    if (sisa >= 0) {
      S.clipBudget.classList.remove('over');
      S.clipBudget.classList.add('under');
      S.clipBudget.innerHTML = `<span>Sisa pagu</span><b>${rupiah(sisa)}</b>`;
    } else {
      S.clipBudget.classList.remove('under');
      S.clipBudget.classList.add('over');
      S.clipBudget.innerHTML = `<span>Lebih dari pagu</span><b>${rupiah(Math.abs(sisa))}</b>`;
    }
  } else {
    S.clipBudget.classList.remove('show');
  }
  if (typeof S.updateNegoPaket === 'function') S.updateNegoPaket(); // tombol + panel "Hitung nego" (nego-paket.js)
}
S.updateClipAggregates = updateClipAggregates;

// Fase 4: status stok satu item clipboard sebagai kelas tunggal — dipakai ikon di baris DAN hitungan chip di atas daftar.
// 'warn' = produk SET yang stoknya belum lengkap (sama dengan cabang "Stok blm lengkap" di stokBadgeHtml).
function stokKelas(item) {
  if (!item.stok_status) return '';
  if (item.stok_pending) return 'pending';
  const st = S.stokStatusUntukQty(item, S.qtyButuh(item.qty));
  if (st === 'READY') return 'ready';
  if (st === 'INDENT') return 'indent';
  return item.is_set ? 'warn' : 'unknown';
}
// Ikon saja (tanpa teks mono); rincian ada di tooltip. Kondisi normal sengaja redup, hanya anomali yang berwarna.
function stokIkonHtml(item) {
  const k = stokKelas(item);
  if (!k) return '';
  const hasStok = item.stok_qty != null && item.stok_qty !== '';
  const detail = hasStok ? (item.is_set ? `bisa rakit ${item.stok_qty} set` : `${item.stok_qty} pcs`) : '';
  const need = S.qtyButuh(item.qty);
  const info = {
    pending: ['ti-loader-2', 'Cek stok…'],
    ready: ['ti-circle-check', 'Stok cukup'],
    indent: ['ti-clock', 'Indent'],
    warn: ['ti-alert-triangle', item.stok_komponen_total ? `Stok komponen ${item.stok_komponen_terdata || 0}/${item.stok_komponen_total}` : 'Stok belum lengkap'],
    unknown: ['ti-help', 'Stok tidak diketahui']
  }[k];
  const tip = [info[1], detail, need > 1 ? `butuh ${need}` : ''].filter(Boolean).join(' · ');
  return `<i class="ti ${info[0]} clip-stok-ic is-${k}" role="img" title="${S.escapeHtmlAttr(tip)}" aria-label="${S.escapeHtmlAttr(tip)}"></i>`;
}

// ---- GRUB SET (penanda REG/PRO/MIK/...) ----
// Item dari hasil cari sudah membawanya (RPC). Item dari sesi tersimpan / kolaborator tidak: dimuat per kode dari tabel produk,
// di belakang layar, lalu baris dirender ulang. Gagal = chip saja yang tidak muncul.
const bacaProduk = async (path) => {
  const res = await sesiFetch(path);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
};
function lengkapiGrubSet(item) {
  if (!itemPunyaGrubSet(item) || item.grub_set !== undefined) return;
  muatGrubSet([item], bacaProduk).then(n => {
    if (n && S.clipboard.includes(item)) patchClipItem(item.kode_produk, { grub_set: item.grub_set });
  });
}
// Dipanggil setelah seluruh Clipboard sesi dimuat (openSesi): satu query untuk semua kode SET/UNIT.
async function muatGrubSetClip(items = S.clipboard) {
  const n = await muatGrubSet(items, bacaProduk);
  if (n && items === S.clipboard) updateClipboard();
}
S.muatGrubSetClip = muatGrubSetClip;

// Template satu baris clipboard — dipakai render awal (updateClipboard) MAUPUN
// patch realtime (insertClipItem/patchClipItem), biar markup-nya gak dobel definisi.
function renderClipItemHtml(item) {
  const isSet = item.is_set;
  // Escape sekali di depan: kode_produk dipakai di banyak atribut data-kode, tipe di badge (2026-10-16).
  const kodeEsc = S.escapeHtmlAttr(item.kode_produk);
  const tipeEsc = S.escapeHtmlAttr(item.tipe || '—');
  const tipeColor = isSet ? 'background:var(--success-bg);color:var(--success)' : 'background:var(--accent-bg);color:var(--accent-text)';
  const hargaTampil = S.modeSwastaOutput ? item.harga_swasta : item.harga_ekat;
  const totalHarga = hargaTampil ? hargaTampil * item.qty : null;
  // SECURITY FIX 2026-08-14: nama_produk ditampilin mentah — escape jaga-jaga
  // (produk-produk ini biasa dari katalog terkontrol, tapi tetap defense in
  // depth kalau ada nama produk yang mengandung karakter HTML).
  // Qty sumber = Permintaan RS. Kalau qty clipboard sama dengan alokasi RS → badge "RS n".
  // Kalau beda → itu override manual (bukan ketimpa diam-diam): badge "manual · RS n" +
  // tombol ↺ buat balik ke qty RS, aksi sadar user.
  const rsQty = typeof S.rsQtyForClipItem === 'function' ? S.rsQtyForClipItem(item) : null;
  // Produk yang sama diminta di >1 kebutuhan/ruang: qty clipboard TIDAK dijumlah otomatis (diatur manual),
  // jadi cukup tampilkan qty tiap permintaannya supaya jelas dari mana angkanya.
  const rsList = typeof S.rsQtyListForClipItem === 'function' ? S.rsQtyListForClipItem(item) : [];
  let rsBadge = '';
  if (rsList.length > 1) {
    rsBadge = `<span class="clip-rs-qty multi" title="Diminta di ${rsList.length} kebutuhan RS: ${rsList.join(' + ')}. Qty clipboard tidak dijumlah otomatis, atur sesuai kebutuhan.">RS ${rsList.join(' + ')}</span>`;
  } else if (rsQty != null) {
    rsBadge = item.qty === rsQty
      ? `<span class="clip-rs-qty" title="Qty sesuai Permintaan RS">RS ${rsQty}</span>`
      : `<span class="clip-rs-qty override" title="Qty diubah manual. Permintaan RS: ${rsQty}">manual · RS ${rsQty}<button type="button" class="clip-rs-reset" data-kode="${kodeEsc}" data-qty="${rsQty}" title="Kembalikan ke qty Permintaan RS (${rsQty})" aria-label="Kembalikan ke qty Permintaan RS">↺</button></span>`;
  }
  return `<div class="clip-item" data-kode="${kodeEsc}" data-stok="${stokKelas(item)}">
      <div class="clip-item-info">
        <div class="clip-item-name"><span class="clip-item-name-t">${S.escapeHtmlAttr(item.nama_produk)}</span>${S.isVerified(item) ? '<i class="ti ti-rosette-discount-check-filled clip-verified-ic" title="Verified Product — tayang di INAPROC" role="img" aria-label="Verified Product"></i>' : ''}</div>
        <div class="clip-item-meta">
          <span class="clip-item-code">${kodeEsc}</span>
          ${rsBadge}
          <span class="clip-item-tipe" style="${tipeColor}">${tipeEsc}</span>
          ${itemPunyaGrubSet(item) ? grubSetChipHtml(item.grub_set, S.escapeHtmlAttr) : ''}
          ${stokIkonHtml(item)}
        </div>
      </div>
      <div class="clip-item-right">
        ${hargaTampil ? `<span class="clip-item-harga">${rupiah(totalHarga)}</span>` : '<span class="clip-item-harga is-na" title="Harga belum tersedia">N/A</span>'}
        <div class="qty-ctrl">
          <button class="qty-btn" data-kode="${kodeEsc}" data-d="-1" title="Kurangi qty" aria-label="Kurangi qty">−</button>
          <input
            class="qty-input"
            type="number"
            min="1"
            step="1"
            inputmode="numeric"
            value="${item.qty}"
            data-kode="${kodeEsc}"
            aria-label="Jumlah qty"
          />
          <button class="qty-btn" data-kode="${kodeEsc}" data-d="1" title="Tambah qty" aria-label="Tambah qty">+</button>
          <button class="clip-remove" data-kode="${kodeEsc}" title="Hapus dari clipboard" aria-label="Hapus dari clipboard">×</button>
        </div>
      </div>
    </div>`;
}

// Pasang event listener buat satu subtree (satu node .clip-item ATAU seluruh
// clipList) — dipisah dari render biar bisa dipanggil ulang cuma buat node yang
// baru di-insert/di-patch, bukan query-ulang seluruh daftar tiap kali.
function bindClipItemEvents(scopeEl) {
  scopeEl.querySelectorAll('.clip-rs-reset').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = S.clipboard.find(c => c.kode_produk === btn.dataset.kode);
      const q = parseInt(btn.dataset.qty, 10);
      if (!item || isNaN(q) || q < 1) return;
      item.qty = q;
      if (item._sesiItemId) S.markLocalWrite(SESI_ITEM_TABLE, item._sesiItemId, 'qty', item.qty);
      patchClipItem(item.kode_produk, { qty: item.qty });
      persistUpdateQty(item);
    });
  });
  scopeEl.querySelectorAll('.clip-remove').forEach(btn => {
    btn.addEventListener('click', () => removeFromClip(btn.dataset.kode));
  });
  scopeEl.querySelectorAll('.qty-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = S.clipboard.find(c => c.kode_produk === btn.dataset.kode);
      if (!item) return;
      item.qty = Math.max(1, item.qty + parseInt(btn.dataset.d));
      if (item._sesiItemId) S.markLocalWrite(SESI_ITEM_TABLE, item._sesiItemId, 'qty', item.qty);
      patchClipItem(item.kode_produk, { qty: item.qty });
      persistUpdateQty(item);
    });
  });
  // FIX: handler untuk input qty yang diketik manual
  scopeEl.querySelectorAll('.qty-input').forEach(input => {
    // update saat user selesai ngetik (blur) atau tekan Enter
    const commit = () => {
      if (input.dataset.gambarUlang) return; // blur karena node diganti, bukan selesai mengetik
      const item = S.clipboard.find(c => c.kode_produk === input.dataset.kode);
      if (!item) return;
      let val = parseInt(input.value, 10);
      if (isNaN(val) || val < 1) val = 1;
      item.qty = val;
      if (item._sesiItemId) S.markLocalWrite(SESI_ITEM_TABLE, item._sesiItemId, 'qty', item.qty);
      patchClipItem(item.kode_produk, { qty: item.qty });
      persistUpdateQty(item);
    };
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    });
    // supaya klik di input tidak ikut trigger event lain di parent (kalau ada)
    input.addEventListener('click', (e) => e.stopPropagation());
  });
}

// Urutan tampil & output = urutan item Permintaan RS (lihat urutan-clipboard.js). S.clipboard sendiri TIDAK diubah urutannya
// (tetap urutan masuk: logika batal-hapus memakai indeks), hanya salinan terurut yang digambar / dipotret untuk output.
function clipUrut() { return urutkanClipboard(S.clipboard, S.checklistItems, S.checklistSections); }
S.clipUrut = clipUrut;

// Gambar ulang mengganti node: fokus (dan angka yang belum di-commit) di kolom qty dipindah ke node baru.
function jagaFokusQty(gambar) {
  const lama = document.activeElement;
  if (!lama || !lama.classList.contains('qty-input') || !S.clipList.contains(lama)) return gambar();
  const { value, defaultValue, dataset: { kode } } = lama;
  lama.dataset.gambarUlang = '1';
  gambar();
  if (lama.isConnected) { delete lama.dataset.gambarUlang; return; }
  const baru = S.clipList.querySelector(`.qty-input[data-kode="${CSS.escape(kode)}"]`);
  if (!baru) return;
  if (value !== defaultValue) baru.value = value;
  baru.focus({ preventScroll: true });
}

function updateClipboard() {
  updateClipAggregates();
  jagaFokusQty(() => {
    S.clipList.innerHTML = clipUrut().map(renderClipItemHtml).join('');
    bindClipItemEvents(S.clipList);
  });
}
S.updateClipboard = updateClipboard;

// ---- Patch granular (dipakai realtime DAN aksi lokal qty +/-/ketik) ----
// Bedanya sama updateClipboard(): ini cuma nyentuh SATU baris + angka agregat,
// gak nge-rebuild innerHTML seluruh daftar — biar baris lain gak ikut kedip
// dan scroll position/fokus input orang lain gak keganggu.
function patchClipItem(kode, changes) {
  const item = S.clipboard.find(c => c.kode_produk === kode);
  if (!item) return;
  Object.assign(item, changes);
  const node = S.clipList.querySelector(`.clip-item[data-kode="${CSS.escape(kode)}"]`);
  if (node) {
    const temp = document.createElement('div');
    temp.innerHTML = renderClipItemHtml(item);
    const newNode = temp.firstElementChild;
    newNode.classList.add('rt-pulse');
    jagaFokusQty(() => { bindClipItemEvents(newNode); node.replaceWith(newNode); });
  }
  updateClipAggregates();
}
S.patchClipItem = patchClipItem;

function insertClipItem(item) {
  if (S.clipboard.some(c => c.kode_produk === item.kode_produk)) { patchClipItem(item.kode_produk, item); return; }
  S.clipboard.push(item);
  lengkapiGrubSet(item);
  const temp = document.createElement('div');
  temp.innerHTML = renderClipItemHtml(item);
  const newNode = temp.firstElementChild;
  newNode.classList.add('rt-fade-in');
  // Item baru dari kolaborator masuk di posisi urutannya (mengikuti Permintaan RS); animasi rt-fade-in yang menandainya.
  const urut = clipUrut();
  const nxt = urut[urut.findIndex(c => c.kode_produk === item.kode_produk) + 1];
  const nxtNode = nxt ? S.clipList.querySelector(`.clip-item[data-kode="${CSS.escape(nxt.kode_produk)}"]`) : null;
  if (nxtNode) S.clipList.insertBefore(newNode, nxtNode); else S.clipList.append(newNode);
  bindClipItemEvents(newNode);
  updateClipAggregates();
}
S.insertClipItem = insertClipItem;

function removeClipItemDom(kode) {
  const idx = S.clipboard.findIndex(c => c.kode_produk === kode);
  if (idx === -1) return;
  S.clipboard.splice(idx, 1);
  const node = S.clipList.querySelector(`.clip-item[data-kode="${CSS.escape(kode)}"]`);
  if (node) {
    node.classList.add('rt-removing');
    setTimeout(() => node.remove(), 260);
  }
  updateClipAggregates();
}
S.removeClipItemDom = removeClipItemDom;

// Mapping baris sesi_konversi_item (REST maupun payload postgres_changes, bentuknya
// sama) → shape objek clipboard lokal. Satu titik doang, dipakai openSesi() DAN
// handleItemRowChange() — biar gak ada 2 tempat yang bisa beda kalau kolomnya nambah.
function mapSesiItemRowToClipItem(it) {
  return {
    kode_produk: it.kode_produk, kode_asli: it.kode_asli, nama_produk: it.nama_produk,
    tipe: it.tipe, is_set: it.is_set, produk_id: it.produk_id, no_akd: it.no_akd,
    kode_kfa: it.kode_kfa, link_v6: it.link_v6, harga_ekat: it.harga_ekat, tahun_harga: it.tahun_harga,
    harga_swasta: it.harga_swasta, tahun_harga_swasta: it.tahun_harga_swasta,
    grub_set: grubSetDariCache(it.kode_produk), // sesi_konversi_item tak punya kolom ini; dilengkapi muatGrubSetClip()
    stok_status: it.stok_status, stok_qty: it.stok_qty, qty: it.qty, _sesiItemId: it.id, _via: 'sesi/kolaborator'
  };
}
S.mapSesiItemRowToClipItem = mapSesiItemRowToClipItem;

// PROGRESS
function setProgress(current, total, label) {
  const pct = total > 0 ? Math.round((current/total)*100) : 0;
  progressFill.style.width = pct + '%';
  progressLabel.textContent = `${current} / ${total}`;
  if (label) modalSub.textContent = label;
}

// GET SET ITEMS
// produkIdPromise (opsional): kalau pemanggil sudah punya lookup id produk yang sedang jalan
// (modal Lampiran), pakai itu -- jangan lookup ulang berurutan (hemat 1 round-trip).
async function getSetItems(kode_produk, produkIdPromise) {
  let set_id;
  if (produkIdPromise) {
    set_id = await produkIdPromise;
    if (!set_id) return [];
  } else {
    const r1 = await sesiFetch(`produk?kode_produk=eq.${encodeURIComponent(kode_produk)}&select=id&limit=1`);
    const prodList = await r1.json();
    if (!prodList || !prodList.length) return [];
    set_id = prodList[0].id;
  }

  const r2 = await sesiFetch(`rpc/get_set_items`, {
    method: 'POST',
    body: JSON.stringify({p_set_id: set_id})
  });
  const data = await r2.json();
  return data || [];
}
S.getSetItems = getSetItems;

// ── JUMLAH ITEM DI DALAM SET (buat label "Lihat Lampiran · N item") ──
// Sumber kebenaran = get_set_items (sama persis yang dirender modal Lampiran), jadi angka di
// tombol gak bisa beda dari isi lampiran. Kalau hasil search udah bawa jumlah_komponen
// (v_stok_status_set), dipakai langsung tanpa fetch. Sisanya di-fetch lazy + di-cache per
// kode selama modul ini hidup — tombol tampil dulu tanpa angka, angkanya nyusul.
S.setItemCountCache = new Map(); // kode_produk -> jumlah baris item set
function cachedSetItemCount(r) {
  if (S.setItemCountCache.has(r.kode_produk)) return S.setItemCountCache.get(r.kode_produk);
  if (r.stok_komponen_total != null && r.stok_komponen_total > 0) return Number(r.stok_komponen_total);
  return null;
}
S.cachedSetItemCount = cachedSetItemCount;
function setLampiranLabelText(count) {
  return count != null ? `Lihat Lampiran · ${count} item` : 'Lihat Lampiran';
}
S.setLampiranLabelText = setLampiranLabelText;
async function fetchSetItemCount(kode) {
  if (S.setItemCountCache.has(kode)) return S.setItemCountCache.get(kode);
  try {
    const items = await getSetItems(kode);
    const n = Array.isArray(items) ? items.length : 0;
    if (n > 0) S.setItemCountCache.set(kode, n);
    return n > 0 ? n : null;
  } catch { return null; }
}
S.fetchSetItemCount = fetchSetItemCount;
// Lengkapi label tombol yang belum punya angka (dipanggil abis render).
function hydrateSetCounts(root, kodes, fmt = setLampiranLabelText) {
  kodes.forEach(async (kode) => {
    const n = await fetchSetItemCount(kode);
    if (n == null) return;
    root.querySelectorAll(`[data-lampiran-label="${CSS.escape(kode)}"]`).forEach(el => { el.textContent = fmt(n); });
  });
}
S.hydrateSetCounts = hydrateSetCounts;

// ── KOMPONEN SET YANG STOKNYA BELUM ADA (hover badge "Data stok komponen blm lengkap") ──
// Badge cuma tau hitungannya (mis. 13/14) dari v_stok_status_set. Buat tau KOMPONEN MANA
// yang bolong, kita ambil rincian set (getSetItems, sudah ter-cache di server-side RPC yg
// sama dgn modal Lampiran) lalu cek tiap kode_asli-nya ke v_stok_status — persis sumber
// yang dipakai enrichNonSetStok. Komponen tanpa baris di v_stok_status = belum ada data
// stok sama sekali. Hasil di-cache per kode set selama modul hidup (null = gagal, boleh retry).
S.setStokGapCache = new Map(); // kode_produk -> Promise<{missing, kurang, total, kosong}>
async function getSetStokGap(kode) {
  if (S.setStokGapCache.has(kode)) return S.setStokGapCache.get(kode);
  const p = (async () => {
    const items = await getSetItems(kode);
    if (!Array.isArray(items) || !items.length) return { missing: [], kurang: [], total: 0, kosong: true };
    const kodeAsliList = [...new Set(items.map(it => it.kode_asli).filter(Boolean))];
    const stokMap = new Map();
    if (kodeAsliList.length) {
      const inList = kodeAsliList.map(k => `"${String(k).replace(/"/g,'')}"`).join(',');
      const res = await sesiFetch(`v_stok_status?kode_asli=in.(${inList})&select=kode_asli,qty,status`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      (await res.json()).forEach(x => stokMap.set(x.kode_asli, x));
    }
    // Aturan sama dgn v_stok_status_set: komponen cukup kalau stok >= qty yg dibutuhkan per set
    // (BUKAN status READY/INDENT per-item yang pakai ambang 5 pcs).
    const missing = [], kurang = [];
    items.forEach(it => {
      const st = it.kode_asli ? stokMap.get(it.kode_asli) : null;
      if (!st) missing.push(it);
      else if (Number(st.qty) < Number(it.qty ?? 1)) kurang.push({ ...it, _stok_qty: st.qty });
    });
    return { missing, kurang, total: items.length, kosong: false };
  })();
  S.setStokGapCache.set(kode, p);
  p.catch(() => S.setStokGapCache.delete(kode)); // gagal -> jangan di-cache, hover berikutnya coba lagi
  return p;
}
S.getSetStokGap = getSetStokGap;

// Popover custom (title native gak bisa isi async + gak bisa daftar panjang). Satu elemen
// global, dipakai bareng Cari Cepat & Converter lewat event delegation di document —
// jadi gak perlu sentuh tiap tempat yang manggil stokBadgeHtml().
(function installSetStokPopover() {
  // Per-mount: elemen lama (kalau ada) dibuang dulu; listener global lewat S.onGlobal supaya
  // otomatis dilepas di unmount() (dulu dipasang sekali dan menempel di SEMUA modul selamanya).
  document.getElementById('set-stok-pop')?.remove();
  document.getElementById('set-stok-pop-style')?.remove();

  const st = document.createElement('style');
  st.id = 'set-stok-pop-style';
  st.textContent = `
    #set-stok-pop{position:fixed;z-index:10000;max-width:360px;min-width:220px;max-height:320px;overflow:auto;
      background:var(--surface,#171717);color:var(--text,inherit);border:1px solid var(--border,#444);
      border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.35);padding:10px 12px;font-size:12px;line-height:1.45;display:none}
    #set-stok-pop .ssp-head{font-weight:600;margin-bottom:6px}
    #set-stok-pop .ssp-sec{margin-top:8px;font-weight:600;color:var(--warning,#b45309)}
    #set-stok-pop .ssp-sec.indent{color:var(--text-muted,#999)}
    #set-stok-pop .ssp-row{display:flex;gap:8px;padding:3px 0;border-bottom:1px solid var(--border,#333)}
    #set-stok-pop .ssp-row:last-child{border-bottom:0}
    #set-stok-pop .ssp-kode{font-family:monospace;white-space:nowrap;color:var(--text-muted,#999)}
    #set-stok-pop .ssp-nama{flex:1}
    #set-stok-pop .ssp-qty{white-space:nowrap;color:var(--text-muted,#999)}
    #set-stok-pop .ssp-muted{color:var(--text-muted,#999)}
    #set-stok-pop.ssp-ready{cursor:pointer}
    #set-stok-pop::before{content:'';position:absolute;left:0;right:0;top:-10px;height:10px}
    #set-stok-pop.ssp-ready:hover{border-color:var(--warning,#b45309)}
    #set-stok-pop .ssp-copy{margin-top:8px;padding-top:6px;border-top:1px dashed var(--border,#333);font-size:11px;color:var(--text-muted,#999)}
    #set-stok-pop.ssp-copied .ssp-copy{color:var(--success,#16a34a);font-weight:600}
  `;
  document.head.appendChild(st);

  const pop = document.createElement('div');
  pop.id = 'set-stok-pop';
  document.body.appendChild(pop);

  const esc = (v) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  let activeEl = null, hideTimer = null, seq = 0;
  let activeGap = null; // rincian komponen yg lagi tampil -> sumber teks buat di-copy

  // Teks siap tempel ke chat/WA: nama set + daftar komponen yang belum ada stok / kurang.
  function buildCopyText(el, gap) {
    const kode = el.dataset.setKode || '';
    const nama = (el.closest('.rcard, .conv-row, .clip-item')?.querySelector('.rcard-name')?.textContent || '').trim();
    const line = (it, withStok) => {
      const k = it.kode_asli || it.kode_produk;
      const butuh = `butuh ${it.qty ?? 1}`;
      return `- ${k} ${it.nama_produk || ''} (${withStok ? 'stok ' + (it._stok_qty ?? 0) + ', ' : ''}${butuh})`;
    };
    const out = [`${nama ? nama + ' ' : ''}(${kode}) — ${headText(el)}`];
    if (gap.missing.length) out.push('', `Belum ada data stok (${gap.missing.length}):`, ...gap.missing.map(it => line(it, false)));
    if (gap.kurang.length) out.push('', `Stok kurang dari kebutuhan set (${gap.kurang.length}):`, ...gap.kurang.map(it => line(it, true)));
    return out.join('\n');
  }

  async function copyGap(el) {
    el = el || activeEl;
    if (!el) return;
    let gap = (activeEl === el && activeGap) ? activeGap : null;
    if (!gap) {
      try { gap = await getSetStokGap(el.dataset.setKode); } catch (_) { gap = null; }
    }
    if (!gap || gap.kosong || (!gap.missing.length && !gap.kurang.length)) {
      if (S.showToast) S.showToast('Tidak ada komponen kurang yang bisa disalin', 'error');
      return;
    }
    const text = buildCopyText(el, gap);
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy'); ta.remove();
      } catch (_) { ok = false; }
    }
    if (ok) {
      pop.classList.add('ssp-copied');
      const c = pop.querySelector('.ssp-copy');
      if (c) c.textContent = '✓ Tersalin — tinggal paste ke chat';
      if (S.showToast) S.showToast('Daftar komponen kurang disalin ✓');
    } else if (S.showToast) S.showToast('Gagal menyalin ke clipboard', 'error');
  }

  function place(el) {
    const r = el.getBoundingClientRect();
    pop.style.display = 'block';
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function headText(el) {
    const t = el.dataset.terdata, tot = el.dataset.total;
    return `${t || 0}/${tot || '?'} komponen sudah ada data stok`;
  }

  function renderGap(el, gap) {
    const rows = (arr, withQty) => arr.map(it => `
      <div class="ssp-row">
        <span class="ssp-kode">${esc(it.kode_asli || it.kode_produk)}</span>
        <span class="ssp-nama">${esc(it.nama_produk)}</span>
        <span class="ssp-qty">${withQty ? 'stok ' + esc(it._stok_qty ?? 0) + ' · ' : ''}butuh ${esc(it.qty ?? 1)}</span>
      </div>`).join('');
    let html = `<div class="ssp-head">${esc(headText(el))}</div>`;
    if (gap.kosong) {
      html += `<div class="ssp-muted">Rincian isi set tidak ditemukan.</div>`;
    } else {
      if (gap.missing.length) html += `<div class="ssp-sec">Belum ada data stok (${gap.missing.length})</div>${rows(gap.missing, false)}`;
      if (gap.kurang.length) html += `<div class="ssp-sec indent">Stok kurang dari kebutuhan set (${gap.kurang.length})</div>${rows(gap.kurang, true)}`;
      if (!gap.missing.length && !gap.kurang.length) html += `<div class="ssp-muted">Semua komponen sudah punya data stok — coba muat ulang hasil pencarian.</div>`;
    }
    const canCopy = !gap.kosong && (gap.missing.length || gap.kurang.length);
    if (canCopy) html += `<div class="ssp-copy"><i class="ti ti-copy"></i> Klik untuk menyalin daftar ini</div>`;
    pop.classList.remove('ssp-copied');
    pop.classList.toggle('ssp-ready', !!canCopy);
    activeGap = gap;
    pop.innerHTML = html;
  }

  async function show(el) {
    clearTimeout(hideTimer);
    if (activeEl === el && pop.style.display === 'block') return;
    activeEl = el;
    activeGap = null;
    pop.classList.remove('ssp-ready', 'ssp-copied');
    const mySeq = ++seq;
    const kode = el.dataset.setKode;
    pop.innerHTML = `<div class="ssp-head">${esc(headText(el))}</div><div class="ssp-muted">Memuat komponen yang kosong…</div>`;
    place(el);
    try {
      const gap = await getSetStokGap(kode);
      if (mySeq !== seq || activeEl !== el) return; // udah pindah hover
      renderGap(el, gap);
    } catch (e) {
      if (mySeq !== seq || activeEl !== el) return;
      pop.innerHTML = `<div class="ssp-head">${esc(headText(el))}</div><div class="ssp-muted">Gagal memuat rincian komponen. Hover lagi buat coba ulang.</div>`;
    }
    place(el);
  }

  function hide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { pop.style.display = 'none'; activeEl = null; seq++; }, 350);
  }

  // Kursor pindah dari badge ke popup (biar bisa diklik) -> jangan ditutup.
  pop.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  pop.addEventListener('mouseleave', () => hide());

  S.onGlobal(document, 'mouseover', (e) => {
    const el = e.target.closest && e.target.closest('.mi.stok-warn[data-set-kode]');
    if (el) show(el);
  });
  S.onGlobal(document, 'mouseout', (e) => {
    const el = e.target.closest && e.target.closest('.mi.stok-warn[data-set-kode]');
    if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) hide();
  });
  // Touch/mobile: tap badge buat buka, tap di luar buat nutup
  S.onGlobal(document, 'click', (e) => {
    const el = e.target.closest && e.target.closest('.mi.stok-warn[data-set-kode]');
    if (el) { show(el); copyGap(el); return; }   // klik badge: buka + langsung copy
    if (pop.contains(e.target)) { copyGap(); return; }
    if (!pop.contains(e.target)) { pop.style.display = 'none'; activeEl = null; seq++; }
  });
  S.onGlobal(document, 'scroll', () => { if (pop.style.display === 'none') return; pop.style.display = 'none'; activeEl = null; seq++; }, true);
})();

// ── SIMPAN KE DRIVE (manual, lewat tombol — bukan otomatis pas Export) ──
// Export ke Excel cuma nyiapin file + download lokal seperti biasa. Blob hasil
// export terakhir disimpan di sini, biar tombol "Simpan ke Drive" (terpisah,
// diklik kapan aja setelah export) bisa reupload tanpa nge-generate ulang file.
S.lastExportBlob = null;
S.lastExportFilename = null;
S.lastExportNamaSales = null;
// Link Drive terakhir yang beneran didapat dari upload sukses (result.fileUrl),
// buat auto-fill #rec-link pas modal Record dibuka — sebelumnya link ini cuma
// nyampe ke modal sukses convFlow (visual doang), gak pernah ditulis balik ke
// field record-nya, jadi openRecordModal() nge-reset ke kosong lagi. Direset
// balik ke null di resetChecklistUI() tiap kali sesi ganti/dibuka ulang.
S.lastDriveUrl = null;
const btnDriveUpload = document.getElementById('btn-drive-upload');
S.btnDriveUpload = btnDriveUpload;

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function uploadKonversianToDrive(blob, fileName, tahun, namaSalesForFolder) {
  try {
    const fileBase64 = await blobToBase64(blob);
    // Lewat Edge Function sekarang (server-to-server ke Apps Script), jadi
    // gak ada masalah preflight CORS yang dulu diakalin pakai text/plain —
    // Authorization di sini pakai token SESI USER (buat verifikasi di Edge
    // Function), BUKAN token rahasia Drive lagi.
    const uploadToken = await S.getFreshToken();
    if (!uploadToken || uploadToken === S.ANON_KEY) throw new Error('Sesi login sudah habis / belum login — silakan login ulang dulu.');
    const res = await fetch(S.DRIVE_PROXY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + uploadToken
      },
      body: JSON.stringify({
        jenis: 'konversian',
        tahun: String(tahun),
        namaSales: namaSalesForFolder,
        fileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileBase64
      })
    });
    const result = await res.json();
    if (!result.success) throw new Error(result.error || 'Upload gagal');
    showToast(`Tersimpan ke Drive ✓ (KONVERSI ${tahun} / ${namaSalesForFolder})`, 'success');
    S.exportDrivePending = false;
    if (btnDriveUpload) btnDriveUpload.classList.remove('is-nudge');
    // Apps Script-nya udah balikin fileUrl (link file yang baru diupload) dan
    // folderPath (path Drive yang BENERAN dipakai, termasuk penyesuaian nama
    // folder kalau ternyata udah ada sebelumnya lewat findOrCreateFolder yang
    // case-insensitive) — pakai itu, bukan tebak-tebak lagi.
    // Simpan & langsung isi #rec-link juga di sini — INI titik yang beneran
    // tau linknya, jangan nunggu openRecordModal() atau poll DOM convFlow yang
    // cuma best-effort. lastDriveUrl dipakai openRecordModal() biar gak
    // ke-reset ke kosong pas modal Record dibuka setelahnya.
    if (result.fileUrl) {
      S.lastDriveUrl = result.fileUrl;
      if (S.recLink) S.recLink.value = result.fileUrl;
    }
    if (window.convFlow) {
      window.convFlow.showSuccess('drive', {
        driveUrl: result.fileUrl,
        locationPath: result.folderPath || `${tahun} / ${namaSalesForFolder}`,
        subtitle: `File sudah ada di folder Drive ${result.folderPath || (tahun + ' / ' + namaSalesForFolder)}.`
      });
    }
  } catch (e) {
    showToast('Gagal simpan ke Drive: ' + e.message, 'error');
    if (window.convFlow) window.convFlow.showError('drive', e.message);
  }
}

if (btnDriveUpload) {
  btnDriveUpload.addEventListener('click', async () => {
    if (!S.lastExportBlob) {
      const msg = 'Belum ada file yang di-export di sesi ini. Export ke Excel dulu ya.';
      showToast(msg, 'error');
      // setTimeout 0: modal progress (kalau lagi kebuka) baru masuk state loading
      // SETELAH listener ini selesai (lihat resetToLoading('drive') di
      // konversian.html, listener terpisah di tombol yang sama) — nunda
      // sedikit biar showError ini gak ketimpa balik jadi loading.
      if (window.convFlow) setTimeout(() => window.convFlow.showError('drive', msg), 0);
      return;
    }
    // Dicek FRESH di sini (bukan pas Export), karena tombol ini biasa diklik
    // beberapa saat setelah sesi dibuka/export — checklistTanggal lebih besar
    // kemungkinan udah keisi dibanding ngecek pas tombol Export baru diklik.
    if (!S.checklistPermintaanId || !S.checklistTanggal) {
      const msg = 'Sesi ini belum ada Permintaan RS (atau tanggalnya belum tercatat) — isi Permintaan RS dulu, baru bisa simpan ke Drive.';
      showToast(msg, 'error');
      if (window.convFlow) setTimeout(() => window.convFlow.showError('drive', msg), 0);
      return;
    }
    const tahunFolder = new Date(S.checklistTanggal).getFullYear();
    btnDriveUpload.disabled = true;
    try {
      await uploadKonversianToDrive(S.lastExportBlob, S.lastExportFilename, tahunFolder, S.lastExportNamaSales);
    } finally {
      btnDriveUpload.disabled = false;
    }
  });
}

// EXPORT EXCEL
// Penjaga klik ganda: ada jeda async (cek nomor revisi → baru modal progres tampil) saat tombol masih bisa
// diklik lagi → dulu bisa menjalankan 2 export paralel (2 file, 2 unduhan). Tombol dimatikan SINKRON di klik
// pertama; klik berikutnya otomatis tidak terkirim (tombol disabled, jadi stepper convFlow pun tidak ikut reset).
let exportBusy = false;
S.btnExport.addEventListener('click', async () => {
  if (exportBusy) return;
  exportBusy = true;
  S.btnExport.disabled = true;
  try {
    await runExportExcel();
  } finally {
    exportBusy = false;
    S.btnExport.disabled = S.clipboard.length === 0; // sama dengan aturan di updateClipboard()
  }
});
async function runExportExcel() {
  // SATU potret imutabel isi Clipboard untuk seluruh export (+ Record otomatisnya), sudah lolos gerbang keluar (layar==data, brand sesi).
  // Export berjalan lama (cek revisi, ambil gambar, rincian set, lampiran) dan S.clipboard bisa berubah di tengah jalan
  // (kolaborator, Auto-Match): semua sheet DAN Record turunan HARUS dari `clip`, tidak boleh membaca S.clipboard lagi.
  const clipSesi = await ambilSnapshotKeluar('Export');
  if (!clipSesi) return;
  const hasilGabung = await S.gabung.siapkan(clipSesi, 'Export');
  if (!hasilGabung) return;
  const clip = hasilGabung.items;
  if (hasilGabung.sumber.length && !(await S.showConfirmModal({
    title: 'Export gabungan',
    text: `File ini menggabungkan sesi yang sedang dibuka dengan:\n${hasilGabung.sumber.map(s => '• ' + s.nama).join('\n')}\n\nUbah di tab Buat SPH > Sumber produk.`,
    okText: 'Lanjut Export', cancelText: 'Batal', multiline: true
  }))) return;
  let kb;
  try { kb = await S.gabung.kebutuhan(hasilGabung.sumber); }
  catch (e) { S.showToast(`${e.message}. Export dibatalkan.`, 'error'); return; }
  const namaRs = S.inpRs.value.trim() || 'RS';
  const namaSales = S.inpSales.value.trim() || 'Sales';
  const tanggal = new Date().toLocaleDateString('id-ID', {day:'2-digit', month:'long', year:'numeric'});

  // Suffix -REV{n} ngikutin nomor revisi yang BAKAL kepake kalau kamu Record sekarang — dihitung oleh
  // S.nextRevisi (sama persis dengan Record manual). Record otomatis yang belum ke Sheet gak dihitung
  // sebagai revisi (nanti diambil alih Record manual, tetap REV0), jadi nama file gak loncat ke -REV1.
  let revSuffix = '';
  if (S.currentSesiId && S.nextRevisi) {
    try {
      const { revisi } = await S.nextRevisi(S.currentSesiId);
      if (revisi > 0) revSuffix = `-REV${revisi}`;
    } catch { /* gagal cek revisi → export tetap jalan tanpa suffix, bukan blocking */ }
  }

  const filename = `CONVERTED${S.modeSwastaOutput?'-SWASTA':''}-${namaSales.replace(/[^a-zA-Z0-9 ]/g,'').trim()}-${namaRs.replace(/[^a-zA-Z0-9 ]/g,'').trim()}${keywordNamaFile(S.inpLabel.value)}-${tanggal}${revSuffix}.xlsx`;

  S.exportModal.classList.add('show');
  setProgress(0, 1, 'Menyiapkan data…');

  try {
    await S.ensureExceljs(); // lazy: ExcelJS baru didownload di sini, pas export beneran dipencet
    const wb = new ExcelJS.Workbook();
    wb.creator = 'PT Pionir Nusantara Manufacturing';
    wb.created = new Date();

    // ── COLLECT ALL ITEMS NEEDED FOR IMAGE FETCH ──
    const sets = clip.filter(i => i.is_set);
    const satuans = clip.filter(i => !i.is_set && i.tipe !== 'UNIT');

    // fetch set items
    setProgress(0, sets.length + 1, 'Mengambil rincian set…');
    const setItemsMap = {};
    for (let s = 0; s < sets.length; s++) {
      const items = await getSetItems(sets[s].kode_produk);
      setItemsMap[sets[s].kode_produk] = items;
      setProgress(s+1, sets.length + 1, `Mengambil rincian: ${sets[s].nama_produk}`);
    }

    // collect all items needing images (keep kode_produk as map key, kode_asli for URL)
    const allKodesMap = new Map(); // kode_produk -> kode_asli
    clip.forEach(item => {
      if (!item.is_set && item.tipe !== 'UNIT') allKodesMap.set(item.kode_produk, item.kode_asli);
      else if (setItemsMap[item.kode_produk]) {
        setItemsMap[item.kode_produk].forEach(si => allKodesMap.set(si.kode_produk, si.kode_asli));
      }
    });
    const kodesArr = [...allKodesMap.keys()];

    // fetch all images (using kode_asli for the URL, fallback to kode_produk)
    const imgMap = {};
    setProgress(0, kodesArr.length, 'Mengambil thumbnail gambar…');
    const results = await Promise.all(kodesArr.map(k => fetchImageBase64(allKodesMap.get(k), k)));
    await Promise.all(kodesArr.map(async (k, i) => {
  if (results[i]) imgMap[k] = await removeBackground(results[i]);
  }));
    // Brosur UNIT dicek di sini supaya bisa masuk peringatan; hasilnya dipakai lagi saat membuat sheet lampiran.
    // Label progres ditahan di "0 / N" (lihat catatan convFlow di bawah).
    const lampiranUnit = new Map(); // kode_produk -> { filename, pages }
    const units = clip.filter(i => !i.is_set && i.tipe === 'UNIT');
    for (let u = 0; u < units.length; u += 6) {
      setProgress(0, units.length, 'Mengecek lampiran unit…');
      await Promise.all(units.slice(u, u + 6).map(async it => lampiranUnit.set(it.kode_produk, await S.getLampiranPagesForKode(it.kode_produk))));
    }
    // ── PRE-FLIGHT: harga / gambar / lampiran unit yang belum lengkap → konfirmasi SEBELUM file dibuat ──
    // Posisinya sengaja SEBELUM setProgress(N, N, …) di bawah: label "N / N" dipantau convFlow
    // sebagai tanda export selesai, jadi dialog harus muncul selagi label masih "0 / N".
    {
      const namaByKode = new Map();
      clip.forEach(it => namaByKode.set(it.kode_produk, it.nama_produk));
      Object.values(setItemsMap).forEach(arr => (arr || []).forEach(si => namaByKode.set(si.kode_produk, si.nama_produk)));
      const tanpaGambar = kodesArr.filter(k => !imgMap[k]).map(k => ({ kode_produk: k, nama_produk: namaByKode.get(k) || '' }));
      const tanpaHarga = clip.filter(S.itemTanpaHarga);
      const tanpaLampiran = units.filter(it => !lampiranUnit.get(it.kode_produk).pages.length).map(it => (
        ({ 'tersimpan-gagal': 'brosur tersimpan tapi PDF-nya gagal dimuat',
           'tersimpan-eksternal': 'brosur tersimpan hanya link luar (Drive), pilih ulang file di Lampiran' }[lampiranUnit.get(it.kode_produk).alasan])
          ? { ...it, nama_produk: `${it.nama_produk || ''} [${({ 'tersimpan-gagal': 'brosur tersimpan tapi PDF-nya gagal dimuat', 'tersimpan-eksternal': 'brosur tersimpan hanya link luar (Drive), pilih ulang file di Lampiran' })[lampiranUnit.get(it.kode_produk).alasan]}]` }
          : it));
      const lanjut = await S.preflightExport({ aksi: 'export', tanpaHarga, tanpaGambar, tanpaLampiran, konteks: 'lampiran set / gambar' });
      if (!lanjut) {
        if (window.convFlow && window.convFlow.cancelPending) window.convFlow.cancelPending();
        return; // finally di bawah tetap jalan (modal progres ditutup)
      }
    }
    setProgress(kodesArr.length, kodesArr.length, 'Gambar selesai…');

    setProgress(kodesArr.length, kodesArr.length, 'Membuat file Excel…');

    // ── HELPER: ADD IMAGE TO SHEET ──
    // wb.addImage() menyimpan bytes gambar baru ke paket xlsx SETIAP kali dipanggil,
    // bahkan kalau base64-nya sama persis. Karena banyak produk yang sama muncul
    // berulang lintas set/lampiran, ini yang bikin file bengkak drastis saat "banyak
    // set". Fix: cache imgId per kode_produk, panggil wb.addImage cuma sekali per kode.
    const imgIdCache = {};
    let imgEmbedFailToasted = false; // gagal nempel gambar = kasih tahu SEKALI per export (dulu ditelan diam-diam, file jadi tanpa gambar tanpa kabar)
    // Border tipis 4-sisi, dipakai di SEMUA sheet (header & data) biar hasilnya
    // kelihatan sebagai tabel yang jelas grid-nya — warna item gelap standar
    // (bukan abu-abu pucat) biar kelihatan kayak "All borders" manual di Google
    // Sheets/Excel, bukan garis samar yang nyaris nyatu sama background putih.
    const GRID_BORDER = {
      top: {style:'thin', color:{argb:'FF000000'}},
      left: {style:'thin', color:{argb:'FF000000'}},
      bottom: {style:'thin', color:{argb:'FF000000'}},
      right: {style:'thin', color:{argb:'FF000000'}}
    };
    function addImg(ws, b64, row, col, w=80, h=80, cacheKey=null) {
      if (!b64) return;
      try {
        let imgId;
        if (cacheKey && imgIdCache[cacheKey] !== undefined) {
          imgId = imgIdCache[cacheKey];
        } else {
          imgId = wb.addImage({ base64: b64, extension: 'png' });
          if (cacheKey) imgIdCache[cacheKey] = imgId;
        }
        S.placeImageFit(wb, ws, imgId, b64, row, col, w, h);
      } catch(e) {
        console.warn('[export] gagal nempel gambar', cacheKey, e);
        if (!imgEmbedFailToasted) {
          imgEmbedFailToasted = true;
          S.showToast('Sebagian gambar gagal ditempel ke Excel — cek file hasil export', 'error');
        }
      }
    }

    // Warna header sheet non-set: 1 brand saja di clipboard -> warna brand (ADLER merah), campur/kosong -> biru.
    const exportTheme = await S.rowsBrandTheme(clip);

    // ── SHEET 1: SUMMARY ──
    const wsSummary = wb.addWorksheet('SUMMARY');
    // header info
    // 2026-10-16: judul dibikin netral ("Daftar Produk") — dokumen ini dipakai buat konversi, cek stok, rincian set,
    // dll, dan dibaca user RS; "konversi instrumen" itu istilah internal (dan salah buat Set/Unit). Nama PT dan
    // nama sales juga dicabut dari isi dokumen (kop perusahaan cukup di SPH; nama sales tetap ada di nama file).
    wsSummary.getRow(1).getCell(1).value = 'DAFTAR PRODUK';
    wsSummary.getRow(1).getCell(1).font = {bold:true, size:13};
    wsSummary.getRow(2).getCell(1).value = 'RS / Instansi'; wsSummary.getRow(2).getCell(2).value = namaRs;
    wsSummary.getRow(3).getCell(1).value = 'Tanggal';       wsSummary.getRow(3).getCell(2).value = tanggal;
    const SUM_HDR_ROW = 5, SUM_FIRST_ROW = 6; // baris 4 sengaja kosong sebagai jarak

    // column headers (dinamis sesuai mode)
    const sumHdrRow = wsSummary.getRow(SUM_HDR_ROW);
    const sumHeaders = S.modeSwastaOutput
      ? ['No.','Kode Produk','Nama Produk / Deskripsi','QTY','Harga Swasta','Total Harga','Status Stok']
      : ['No.','Kode Produk','Nama Produk / Deskripsi','QTY','Harga e-Kat','Total Harga','Link e-Katalog v6','Status Stok'];
    sumHeaders.forEach((h,i) => {
      const cell = sumHdrRow.getCell(i+1);
      cell.value = h;
      cell.font = {bold:true, color:{argb:'FFFFFFFF'}};
      cell.fill = {type:'pattern', pattern:'solid', fgColor:{argb:exportTheme.argb}};
      cell.alignment = {vertical:'middle', horizontal:'center'};
      cell.border = GRID_BORDER;
    });
    sumHdrRow.height = 22;
    wsSummary.columns = S.modeSwastaOutput
      ? [{width:5},{width:24},{width:50},{width:8},{width:18},{width:18},{width:14}]
      : [{width:5},{width:24},{width:50},{width:8},{width:18},{width:18},{width:45},{width:14}];

    let sumRow = SUM_FIRST_ROW;
    let grandTotal = 0;
    const stokColIdx = S.modeSwastaOutput ? 7 : 8;
    clip.forEach((item, idx) => {
      const row = wsSummary.getRow(sumRow);
      const hargaPakai = S.modeSwastaOutput ? (item.harga_swasta || 0) : (item.harga_ekat || 0);
      const total = hargaPakai * (item.qty || 1);
      grandTotal += total;
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = item.kode_produk;
      row.getCell(3).value = item.nama_produk;
      row.getCell(4).value = item.qty || 1;
      row.getCell(5).value = hargaPakai || '';
      row.getCell(6).value = total || '';
      const linkBersih = S.modeSwastaOutput ? null : S.cleanLinkV6(item.link_v6);
      if (linkBersih) {
        row.getCell(7).value = {text: S.linkLabelOutput(item.kode_produk), hyperlink: linkBersih};
        row.getCell(7).font = {color:{argb:'FF1D4ED8'}, underline:true};
      }
      // DATA_TIDAK_LENGKAP ikut tampil "Indent" — sales cuma perlu tau Ready/Indent (lihat S.stokStatusOutput).
      // Ready/Indent dihitung terhadap qty item ini (= qty diminta RS), bukan ambang tetap.
      const stokOut = S.stokStatusOutput(S.stokStatusUntukQty(item, item.qty));
      const stokLabel = stokOut === 'READY' ? 'Ready'
        : stokOut === 'INDENT' ? 'Indent'
        : '-';
      row.getCell(stokColIdx).value = stokLabel;
      row.getCell(stokColIdx).alignment = {horizontal:'center', vertical:'middle'};
      if (stokLabel === 'Ready') row.getCell(stokColIdx).font = {color:{argb:'FF15803D'}, bold:true};
      else if (stokLabel === 'Indent') row.getCell(stokColIdx).font = {color:{argb:'FFB91C1C'}, bold:true};
      // zebra + border + center alignment buat semua kolom di baris ini
      const zebraCount = S.modeSwastaOutput ? 7 : 8;
      Array.from({length: zebraCount}, (_,c)=>c+1).forEach(c => {
        row.getCell(c).border = GRID_BORDER;
        if (c !== stokColIdx) row.getCell(c).alignment = {vertical:'middle', horizontal:'center', wrapText: c===3};
        if (idx % 2 === 0) row.getCell(c).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F6F8'}};
      });
      sumRow++;
    });

    // total row
    const totRow = wsSummary.getRow(sumRow);
    totRow.getCell(3).value = 'GRAND TOTAL';
    totRow.getCell(3).font = {bold:true};
    totRow.getCell(6).value = grandTotal;
    totRow.getCell(6).font = {bold:true};
    totRow.getCell(6).numFmt = '#,##0';
    {
      const totCols = S.modeSwastaOutput ? 7 : 8;
      for (let c = 1; c <= totCols; c++) totRow.getCell(c).border = GRID_BORDER;
    }

    // format harga cols
    for (let r = SUM_FIRST_ROW; r <= sumRow; r++) {
      wsSummary.getRow(r).getCell(5).numFmt = '#,##0';
      wsSummary.getRow(r).getCell(6).numFmt = '#,##0';
    }

    // ── SHEETS: KEBUTUHAN RS, 1 sheet per Section (kalau section udah dipakai) ──
    // Section = tab di UI = sheet di Excel, 1:1 — ini yang sebelumnya BOLONG:
    // export lama selalu bikin 1 sheet flat "KEBUTUHAN RS" gak peduli item-nya
    // udah dipindah ke section mana pun di UI. Sekarang tiap section jadi
    // sheet sendiri (nama sheet = nama section), pagu-nya ambil dari
    // section.pagu (bukan checklistPagu global lagi). Kalau belum ada section
    // sama sekali, fallback ke 1 sheet "KEBUTUHAN RS" flat kayak sebelumnya —
    // gak ada regresi buat Permintaan RS yang emang belum dipecah section.
    if (kb.items.length > 0) {
      const usedSheetNames = new Set(wb.worksheets.map(w => w.name));
      // Excel: nama sheet max 31 char, gak boleh \ / ? * [ ] : , dan harus unik.
      function safeSheetName(base) {
        const cleaned = String(base).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Section';
        let candidate = cleaned, n = 2;
        while (usedSheetNames.has(candidate)) {
          const suffix = ` (${n++})`;
          candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
        }
        usedSheetNames.add(candidate);
        return candidate;
      }

      function writeKebutuhanSheet(wsTitle, items, sectionPagu) {
        const wsKb = wb.addWorksheet(safeSheetName(wsTitle));
        // 2026-09-14: preamble (judul/PT/RS/Sales/Pagu/baris kosong) DICABUT —
        // tabelnya langsung mulai row 1, gak ada basa-basi. Pagu per section
        // masih ada, cuma sekarang dikelola/dilihat dari UI (tab section di
        // Kebutuhan RS), bukan diduplikasi ke tiap sheet export. SUMMARY tetap
        // jadi satu-satunya sheet rollup lintas section. Status diganti Link
        // (klik langsung ke e-katalog), plus kolom Gambar (thumbnail nempel,
        // reuse imgMap yang udah di-fetch buat sheet komposisi SET di bawah).
        //
        // Kolom Link cuma relevan di mode e-Katalog (link_v6 emang gak ada
        // sama sekali di mode Swasta — sama kayak SUMMARY yang udah lebih
        // dulu nyembunyiin kolom ini). Dulu header "Link" tetap muncul di
        // sheet ini walau modeSwastaOutput true, jadinya kolom kosong
        // nganggur — sekarang headernya dibikin dinamis kayak sumHeaders,
        // dan index kolom Gambar ikut geser (8 kalau gak ada Link, 9 kalau ada).
        //
        // 2026-12-10: kolom "Pagu" (pagu_satuan per item, basis sama dengan kolom Harga) disisipkan
        // setelah Qty Diminta HANYA kalau minimal satu item di sheet ini punya pagu. Kalau tidak ada
        // pagu sama sekali, susunan kolom persis seperti sebelumnya. Susunan/indeks kolom dihitung di
        // kebutuhan-kolom.js (kolomKebutuhan) — jangan hardcode nomor kolom lagi di sini.
        const K = kolomKebutuhan({ swasta: !!S.modeSwastaOutput, adaPagu: adaPaguItem(items) });
        const colGambar = K.gambar;
        const colLink = K.link;
        const kbHeaders = K.headers;
        const kbHdrRow = wsKb.getRow(1);
        kbHeaders.forEach((h,i) => {
          const cell = kbHdrRow.getCell(i+1);
          cell.value = h;
          cell.font = {bold:true, color:{argb:'FFFFFFFF'}};
          cell.fill = {type:'pattern', pattern:'solid', fgColor:{argb:exportTheme.argb}};
          cell.alignment = {vertical:'middle', horizontal:'center'};
          cell.border = GRID_BORDER;
        });
        kbHdrRow.height = 22;
        wsKb.columns = K.widths.map(width => ({ width }));

        let kbRow = 2;
        let kbGrandTotal = 0;
        items.forEach((item, idx) => {
          // Satu kebutuhan bisa kesambung ke lebih dari 1 SKU (bundle). Dulu
          // kode/nama-nya digabung "; " jadi satu baris/cell — sekarang tiap
          // produk yang match dapet barisnya sendiri (kolom Kode/Deskripsi/
          // Harga/Total/Link/Gambar per baris), sementara No/Item Diminta/Qty
          // Diminta cuma ditulis SEKALI di baris pertama grup lalu di-merge
          // vertikal ke bawah — kebutuhan tetap satu, item-nya yang berbaris.
          const matchedList = (item.matched_items || [])
            .map(l => clip.find(c => c.kode_produk === l.kode_produk))
            .filter(Boolean);
          const rowCount = Math.max(matchedList.length, 1);
          const startRow = kbRow;
          let itemTotal = 0;

          if (matchedList.length === 0) {
            // Belum ada produk yang match — satu baris kosong kayak sebelumnya.
            const row = wsKb.getRow(kbRow);
            row.height = 56;
            row.getCell(1).value = idx + 1;
            row.getCell(2).value = item.raw_text;
            row.getCell(3).value = item.qty_diminta || '';
            // 2026-10-16: baris miss diberi label + warna, bukan cuma sel kosong — user RS jadi langsung lihat
            // mana yang belum bisa dipenuhi (dan bedanya "tidak tersedia" vs "belum dicek").
            const missLabel = item.status === 'TIDAK_TERPENUHI' ? 'Tidak tersedia'
              : item.status === 'TERPENUHI' ? 'Produk belum ada di daftar'
              : 'Belum dicek';
            row.getCell(K.deskripsi).value = missLabel;
            if (K.pagu) {
              const pg = nilaiPagu(item);
              if (pg != null) { row.getCell(K.pagu).value = pg; row.getCell(K.pagu).numFmt = '#,##0'; }
            }
            for (let c = 1; c <= colGambar; c++) {
              row.getCell(c).border = GRID_BORDER;
              row.getCell(c).alignment = {vertical:'middle', horizontal:'center', wrapText: c===2||c===K.deskripsi};
              row.getCell(c).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFFEE2E2'}};
            }
            row.getCell(K.deskripsi).font = {italic:true, bold:true, color:{argb:'FFB91C1C'}};
            kbRow++;
          } else {
            matchedList.forEach((m, mIdx) => {
              const row = wsKb.getRow(kbRow);
              row.height = 56;
              if (mIdx === 0) {
                row.getCell(1).value = idx + 1;
                row.getCell(2).value = item.raw_text;
                row.getCell(3).value = item.qty_diminta || '';
                if (K.pagu) {
                  const pg = nilaiPagu(item);
                  if (pg != null) { row.getCell(K.pagu).value = pg; row.getCell(K.pagu).numFmt = '#,##0'; }
                }
              }
              const link = (item.matched_items || []).find(l => l.kode_produk === m.kode_produk);
              const hargaSatuan = S.modeSwastaOutput ? (m.harga_swasta || 0) : (m.harga_ekat || 0);
              const qty = (link && link.qty_alokasi != null) ? link.qty_alokasi : (item.qty_diminta || 1);
              const totalBaris = hargaSatuan * qty;
              itemTotal += totalBaris;

              row.getCell(K.kode).value = m.kode_produk;
              row.getCell(K.deskripsi).value = m.nama_produk;
              row.getCell(K.harga).value = hargaSatuan;
              row.getCell(K.total).value = totalBaris;
              const mLinkBersih = S.cleanLinkV6(m.link_v6);
              if (colLink && mLinkBersih) {
                row.getCell(colLink).value = {text: S.linkLabelOutput(m.kode_produk), hyperlink: mLinkBersih};
                row.getCell(colLink).font = {color:{argb:'FF1D4ED8'}, underline:true};
              }
              addImg(wsKb, imgMap[m.kode_produk], kbRow, colGambar, 80, 65, m.kode_produk);

              for (let c = 1; c <= colGambar; c++) {
                row.getCell(c).border = GRID_BORDER;
                row.getCell(c).alignment = {vertical:'middle', horizontal:'center', wrapText: c===2||c===K.deskripsi};
                if (idx % 2 === 0) row.getCell(c).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F6F8'}};
              }
              kbRow++;
            });
            kbGrandTotal += itemTotal;

            if (rowCount > 1) {
              const endRow = kbRow - 1;
              K.merged.forEach(c => {
                wsKb.mergeCells(startRow, c, endRow, c);
                wsKb.getCell(startRow, c).alignment = {vertical:'middle', horizontal:'center', wrapText: c===2};
                wsKb.getCell(startRow, c).border = GRID_BORDER;
              });
            }
          }
        });

        const kbTotRow = wsKb.getRow(kbRow);
        kbTotRow.getCell(K.deskripsi).value = 'TOTAL TERPENUHI';
        kbTotRow.getCell(K.deskripsi).font = {bold:true};
        kbTotRow.getCell(K.total).value = kbGrandTotal;
        kbTotRow.getCell(K.total).font = {bold:true};
        kbTotRow.getCell(K.total).numFmt = '#,##0';
        for (let c = 1; c <= colGambar; c++) kbTotRow.getCell(c).border = GRID_BORDER;
        kbRow++;

        const doneCount = items.filter(i => i.status === 'TERPENUHI').length;
        const totalCount = items.length;
        const pct = totalCount > 0 ? Math.round((doneCount/totalCount)*1000)/10 : 0;
        const kbRekapRow = wsKb.getRow(kbRow);
        const tdkCount = items.filter(i => i.status === 'TIDAK_TERPENUHI').length;
        const blmCount = items.filter(i => i.status === 'PENDING').length;
        const missNote = (tdkCount || blmCount)
          ? ` · ${[tdkCount ? tdkCount + ' tidak tersedia' : '', blmCount ? blmCount + ' belum dicek' : ''].filter(Boolean).join(', ')}`
          : '';
        kbRekapRow.getCell(2).value = `Tingkat pemenuhan: ${pct}% (${doneCount}/${totalCount} item)${missNote}`;
        kbRekapRow.getCell(2).font = {italic:true, color:{argb:'FF4B5563'}};

        for (let r = 2; r < kbRow - 1; r++) {
          wsKb.getRow(r).getCell(K.harga).numFmt = '#,##0';
          wsKb.getRow(r).getCell(K.total).numFmt = '#,##0';
        }
      }

      if (kb.sections.length) {
        const bySection = new Map(kb.sections.map(s => [s.id, []]));
        bySection.set(null, []);
        kb.items.forEach(it => {
          const key = bySection.has(it.section_id) ? it.section_id : null;
          bySection.get(key).push(it);
        });
        kb.sections.forEach(s => {
          const items = bySection.get(s.id);
          if (items.length) writeKebutuhanSheet(s.nama_section, items, s.pagu != null ? s.pagu : null);
        });
        const orphanItems = bySection.get(null);
        if (orphanItems.length) writeKebutuhanSheet('Tanpa Section', orphanItems, null);
      } else {
        writeKebutuhanSheet('KEBUTUHAN RS', kb.items, S.checklistPagu);
      }
    }

    // ── SHEETS PER SET ──
    for (const setItem of sets) {
      const items = setItemsMap[setItem.kode_produk] || [];
      const theme = await S.setBrandTheme(setItem.kode_produk, items); // ROBUST biru / ADLER merah
      const sheetName = setItem.nama_produk.replace(/[\\\/\?\*\[\]:]/g,'').substring(0,31);
      const ws = wb.addWorksheet(sheetName);

      // header
      ws.getRow(1).getCell(1).value = setItem.nama_produk;
      ws.getRow(1).getCell(1).font = {bold:true, size:13, color:{argb:theme.argb}};
      ws.getRow(1).getCell(1).fill = {type:'pattern',pattern:'solid',fgColor:{argb:theme.lightArgb}};
      ws.mergeCells('A1:E1');
      ws.getRow(1).height = 30;

      // Nama PT dicabut (2026-10-16). Baris 2-3 tetap ada tapi dipipihkan, biar posisi tabel & gambar di bawah gak geser.
      ws.getRow(2).height = 4;
      ws.getRow(3).height = 4;

      const hdrRow = ws.getRow(4);
      ['NO','KODE','DESKRIPSI BARANG','QTY','GAMBAR'].forEach((h, i) => {
        const cell = hdrRow.getCell(i+1);
        cell.value = h;
        cell.font = {bold:true, color:{argb:'FFFFFFFF'}};
        cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:theme.argb}};
        cell.alignment = {vertical:'middle', horizontal:'center'};
        cell.border = GRID_BORDER;
      });
      hdrRow.height = 22;

      ws.columns = [{width:6},{width:24},{width:45},{width:8},{width:18}];

      for (let idx = 0; idx < items.length; idx++) {
        const si = items[idx];
        const dataRow = 5 + idx;
        const row = ws.getRow(dataRow);
        row.height = 70;
        row.getCell(1).value = si.urutan || idx+1;
        row.getCell(2).value = si.kode_produk;
        row.getCell(3).value = si.nama_produk;
        row.getCell(4).value = si.qty;
        [1,2,3,4,5].forEach(c => {
          row.getCell(c).alignment = {vertical:'middle', horizontal:'center', wrapText:true};
          row.getCell(c).border = GRID_BORDER;
          if (idx % 2 === 0) row.getCell(c).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F6F8'}};
        });
        addImg(ws, imgMap[si.kode_produk], dataRow, 5, 80, 65, si.kode_produk);
      }

      // total
      const totalRow = ws.getRow(5 + items.length);
      totalRow.getCell(3).value = 'TOTAL';
      totalRow.getCell(3).font = {bold:true};
      totalRow.getCell(4).value = items.reduce((s,i)=>s+(i.qty||0),0);
      totalRow.getCell(4).font = {bold:true};
    }

    // ── SHEET RINCIAN GAMBAR (satuan only) ──
    if (satuans.length > 0) {
      const gambarTheme = await S.rowsBrandTheme(satuans);
      const wsGambar = wb.addWorksheet('RINCIAN GAMBAR');
      wsGambar.getRow(1).getCell(1).value = 'RINCIAN GAMBAR — ITEM SATUAN';
      wsGambar.getRow(1).getCell(1).font = {bold:true, size:13, color:{argb:gambarTheme.argb}};
      wsGambar.getRow(1).getCell(1).fill = {type:'pattern',pattern:'solid',fgColor:{argb:gambarTheme.lightArgb}};
      wsGambar.mergeCells('A1:E1');
      wsGambar.getRow(1).height = 30;

      const hdrRow = wsGambar.getRow(2);
      ['NO','KODE','DESKRIPSI BARANG','QTY','GAMBAR'].forEach((h,i) => {
        const cell = hdrRow.getCell(i+1);
        cell.value = h;
        cell.font = {bold:true, color:{argb:'FFFFFFFF'}};
        cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:gambarTheme.argb}};
        cell.alignment = {vertical:'middle', horizontal:'center'};
        cell.border = GRID_BORDER;
      });
      hdrRow.height = 22;
      wsGambar.columns = [{width:6},{width:24},{width:45},{width:8},{width:18}];

      for (let idx = 0; idx < satuans.length; idx++) {
        const item = satuans[idx];
        const dataRow = 3 + idx;
        const row = wsGambar.getRow(dataRow);
        row.height = 70;
        row.getCell(1).value = idx + 1;
        row.getCell(2).value = item.kode_produk;
        row.getCell(3).value = item.nama_produk;
        row.getCell(4).value = 1;
        [1,2,3,4,5].forEach(c => {
          row.getCell(c).alignment = {vertical:'middle', horizontal:'center', wrapText:true};
          row.getCell(c).border = GRID_BORDER;
          if (idx % 2 === 0) row.getCell(c).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F6F8'}};
        });
        addImg(wsGambar, imgMap[item.kode_produk], dataRow, 5, 80, 65, item.kode_produk);
      }
    }

    // ── SHEET LAMPIRAN (instrumen, set, ataupun unit — 1 sheet per produk yg PUNYA lampiran) ──
    // Dulu cuma dicek buat tipe UNIT. Sekarang brosur bisa diupload utk tipe apa aja
    // (lihat fitur drag&drop lampiran), jadi semua item di clipboard dicek satu-satu;
    // yg gak ada lampirannya dilewatin aja (gak bikin sheet kosong).
    const lampiranCandidates = clip;
    if (lampiranCandidates.length > 0) {
      const usedSheetNames = new Set();
      function uniqueSheetName(base) {
        let name = base.replace(/[\\\/\?\*\[\]:]/g,'').trim().substring(0,31) || 'LAMPIRAN';
        let final = name;
        let i = 2;
        while (usedSheetNames.has(final.toLowerCase())) {
          const suffix = ` (${i})`;
          final = name.substring(0, 31 - suffix.length) + suffix;
          i++;
        }
        usedSheetNames.add(final.toLowerCase());
        return final;
      }

      // Ambil SEMUA lampiran secara PARALEL (worker pool, bukan satu-satu
      // berurutan) — ini yang paling nyumbang lambatnya export sebelumnya:
      // tiap item (SET/instrumen/unit) butuh 2-3 round-trip network (cek
      // produk_id → cek saved URL di produk_media → coba fetch PDF auto-match)
      // yang sebelumnya nunggu satu-satu pakai for-await. Semua tipe TETAP
      // dicek (gak di-skip buat SET/instrumen) — brosur yang diupload manual
      // buat tipe apa pun tetap kebawa ke Excel, cuma cara ngambilnya aja yang
      // dibikin bareng-bareng. Concurrency dibatasi (bukan Promise.all polos
      // sekaligus semua) biar gak nembak puluhan/ratusan request barengan
      // kalau clipboard-nya gede — browser sendiri juga cuma bisa ~6 koneksi
      // paralel per host, jadi angka ini udah pas gak nyia-nyiakan slot.
      const LAMPIRAN_CONCURRENCY = 6;
      const lampiranResults = new Array(lampiranCandidates.length);
      let lampiranDone = 0;
      let lampiranNextIdx = 0;
      async function lampiranWorker() {
        while (lampiranNextIdx < lampiranCandidates.length) {
          const idx = lampiranNextIdx++;
          const kodeLamp = lampiranCandidates[idx].kode_produk;
          lampiranResults[idx] = lampiranUnit.get(kodeLamp) || await S.getLampiranPagesForKode(kodeLamp);
          lampiranDone++;
          setProgress(lampiranDone, lampiranCandidates.length, `Mengecek lampiran… (${lampiranDone}/${lampiranCandidates.length})`);
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(LAMPIRAN_CONCURRENCY, lampiranCandidates.length) }, lampiranWorker)
      );

      // Bikin sheet-nya SEQUENTIAL (gak ada await di sini) biar urutan sheet
      // di file Excel tetap deterministik & sama kayak urutan clipboard,
      // walaupun proses ambil datanya di atas jalan paralel/gak berurutan.
      for (let u = 0; u < lampiranCandidates.length; u++) {
        const item = lampiranCandidates[u];
        const { filename, pages } = lampiranResults[u];
        if (!pages.length) continue; // gak ada lampiran buat produk ini — lewati, gak perlu sheet kosong

        const wsLamp = wb.addWorksheet(uniqueSheetName(filename));
        wsLamp.getRow(1).getCell(1).value = `${item.kode_produk} — ${item.nama_produk}`;
        wsLamp.getRow(1).getCell(1).font = {bold:true, size:13, color:{argb:'FF1D5BD4'}};
        wsLamp.getRow(1).getCell(1).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FFEFF4FF'}};
        wsLamp.mergeCells('A1:B1');
        wsLamp.getRow(1).height = 30;
        wsLamp.columns = [{width:90}];

        let lampRow = 3;
        const targetW = 520;
        for (const pg of pages) {
          const targetH = Math.round(pg.height * (targetW / pg.width));
          const imgId = wb.addImage({ base64: pg.base64, extension: 'jpeg' });
          wsLamp.addImage(imgId, {
            tl: { col: 0.05, row: lampRow - 0.9 },
            ext: { width: targetW, height: targetH }
          });
          wsLamp.getRow(lampRow).height = targetH * 0.75;
          lampRow += 1;
        }
      }
      setProgress(lampiranCandidates.length, lampiranCandidates.length, 'Lampiran selesai…');
    }

    // WRITE FILE
    setProgress(kodesArr.length, kodesArr.length, 'Menyimpan file…');
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);

    // Simpen buat dipakai tombol "Simpan ke Drive" (klik terpisah, gak otomatis).
    S.lastExportBlob = blob;
    S.lastExportFilename = filename;
    S.lastExportNamaSales = namaSales;
    // Export = konversi ini beneran kejadian -> pastikan sesinya punya Record (tahap database; Sheet tetap manual).
    // Fire-and-forget: gak boleh nahan/ngegagalin export. Nama file di atas sudah dihitung sebelum ini, jadi gak berubah.
    if (S.autoRecordCurrent) S.autoRecordCurrent('export', clipSesi).catch((err) => {
      // Fire-and-forget tetap (tidak menahan export), tapi kegagalan JANGAN senyap: user perlu tahu Riwayat belum tercatat.
      console.error('[auto-record export] gagal:', err);
      showToast('Export berhasil, tapi Riwayat belum tercatat', 'warning', { detail: 'Klik "Record Konversi" agar tercatat.' });
    });
    if (btnDriveUpload) btnDriveUpload.disabled = false;
    // File BARU ini belum ada di Drive → tandai pending & denyutkan langkah 2 sampai di-upload.
    // (is-done dicabut: kalau ini export ulang di sesi yang sama, centang lama bukan untuk file ini.)
    S.exportDrivePending = true;
    if (btnDriveUpload) {
      btnDriveUpload.classList.remove('is-done');
      btnDriveUpload.classList.add('is-nudge');
      const h = document.getElementById('conv-step-drive-hint');
      if (h) h.textContent = 'Belum disimpan — klik untuk upload';
    }

  } catch(e) {
    showToast('Export gagal: ' + e.message, 'error');
    console.error(e);
  } finally {
    S.exportModal.classList.remove('show');
  }
}

// CLEAR ALL
// Tombol ini tidak boleh jadi no-op diam-diam: clipboard kosong = tombol nonaktif (lihat updateClipAggregates), dan kalau
// tetap terpicu (Enter/klik cepat) staf diberi tahu.
S.btnClearAll.addEventListener('click', async () => {
  const dihapus = S.clipboard.slice();
  const n = dihapus.length;
  if (!n) { showToast('Clipboard sudah kosong', 'info'); return; }
  if (await S.showConfirmModal({ title: 'Hapus Semua', text: `Hapus ${n} produk dari clipboard?`, okText: 'Ya, Hapus', danger: true })) {
    const sesiIdSebelumnya = S.currentSesiId;
    // Hapus di server DULU. Kalau gagal, clipboard dibiarkan utuh + user diberi tahu
    // (dulu: layar kosong duluan, error ditelan -> item muncul lagi saat refresh / di layar rekan).
    if (sesiIdSebelumnya) {
      try {
        const knownId = (dihapus.find(it => it._sesiItemId) || {})._sesiItemId || null;
        const terhapus = await hapusItemSesiDiServer(`sesi_id=eq.${sesiIdSebelumnya}`, knownId, 'Gagal hapus item');
        if (!terhapus) throw new Error(PESAN_TANPA_IZIN_HAPUS);
        beresGagal('clear');
      } catch (err) {
        if (err.message !== PESAN_TANPA_IZIN_HAPUS) catatGagal('clear', 'Clipboard belum dikosongkan: ' + err.message, () => S.btnClearAll.click());
        console.error('[clear all] gagal hapus item di server:', err);
        showToast('Gagal menghapus item di server', 'error', { detail: err.message === PESAN_TANPA_IZIN_HAPUS ? 'Clipboard tidak dikosongkan. ' + err.message : 'Clipboard belum dikosongkan. Coba lagi. (' + err.message + ')' });
        return;
      }
    }
    [...simpanGagal.keys()].filter(k => /^(add|qty|del):/.test(k)).forEach(beresGagal);
    sembunyikanUndo();
    S.clipboard = [];
    updateClipboard();
    S.renderResults(S.lastResults);
    if (sesiIdSebelumnya) touchSesiUpdatedAt(sesiIdSebelumnya);
    await syncKebutuhanRsDariServer(); // DELETE di atas sudah memicu trigger DB: tarik hasilnya, jangan tulis ulang dari sini
    // Sama seperti hapus satuan (persistRemoveItem): siarkan ke rekan yang membuka sesi ini, kalau tidak layar mereka
    // tetap penuh. Satu pesan per item; feed aktivitas merangkumnya jadi "menghapus X dan N item lain".
    if (typeof S.broadcastItemRemoved === 'function') dihapus.forEach(it => S.broadcastItemRemoved(it));
    showToast(`${n} produk dihapus dari Clipboard`);
  }
});


// MODE HARGA OUTPUT (clip-output-mode-row): independen dari toggle pencarian
// di atas. Ini yang nentuin harga & kolom link e-Katalog buat Clipboard/Pagu,
// Record Konversi, Export Excel, dan Generate SPH.
// setModeSwastaOutput() = apply state lokal + render doang (dipakai juga pas
// load sesi & terima update realtime, JANGAN dikasih efek nulis ke server di
// sini). persistModeSwastaOutput() = yang dipanggil pas user KLIK toggle-nya
// sendiri — apply lokal + tulis ke sesi_konversi biar kolaborator lain ikut
// kesinkron lewat handleSesiRowChange().
function setModeSwastaOutput(swasta) {
  S.modeSwastaOutput = swasta;
  if (S.comEkatBtn) S.comEkatBtn.classList.toggle('active', !swasta);
  if (S.comSwastaBtn) S.comSwastaBtn.classList.toggle('active', swasta);
  document.getElementById('sph-mode-ekat')?.classList.toggle('active', !swasta);
  document.getElementById('sph-mode-swasta')?.classList.toggle('active', swasta);
  S.gabung?.render();
  updateClipboard(); // re-render daftar clipboard + total/pagu pakai mode baru
}
S.setModeSwastaOutput = setModeSwastaOutput;
async function persistModeSwastaOutput(swasta) {
  setModeSwastaOutput(swasta);
  try {
    const sesiId = await ensureSesi();
    S.markLocalWrite(SESI_TABLE, sesiId, 'mode_harga_swasta', swasta);
    await assertOk(await sesiFetch(`${SESI_TABLE}?id=eq.${sesiId}`, {
      method: 'PATCH',
      body: JSON.stringify({ mode_harga_swasta: swasta, updated_at: new Date().toISOString() })
    }), 'Gagal simpan mode harga');
    beresGagal('mode');
  } catch (err) {
    catatGagal('mode', 'Mode harga belum tersimpan: ' + err.message, () => persistModeSwastaOutput(S.modeSwastaOutput));
    console.error('Gagal simpan mode harga ke server', err);
    showToast('Mode harga berubah di layar ini, tapi gagal disimpan', 'error', { detail: 'Kolaborator lain belum ikut tersinkron. Coba lagi.' });
  }
}
if (S.comEkatBtn) S.comEkatBtn.addEventListener('click', () => persistModeSwastaOutput(false));
if (S.comSwastaBtn) S.comSwastaBtn.addEventListener('click', () => persistModeSwastaOutput(true));
document.getElementById('sph-mode-ekat')?.addEventListener('click', () => persistModeSwastaOutput(false));
document.getElementById('sph-mode-swasta')?.addEventListener('click', () => persistModeSwastaOutput(true));

function switchTab(tab) {
  const ps = document.getElementById('panel-search');
  const pc = document.getElementById('panel-clip');
  const ts = document.getElementById('tab-search');
  const tc = document.getElementById('tab-clip');
  if (tab==='search') { ps.classList.add('active'); pc.classList.remove('active'); ts.classList.add('active'); tc.classList.remove('active'); }
  else { pc.classList.add('active'); ps.classList.remove('active'); tc.classList.add('active'); ts.classList.remove('active'); }
}
S.switchTab = switchTab;

// Dulu inline onclick="switchTab(...)" di markup.js -- dipindah ke sini (installClipboard
// jalan sekali per mount, sama seperti listener2 lain di file ini) biar CSP script-src
// gak butuh 'unsafe-inline'.
document.getElementById('tab-search')?.addEventListener('click', () => switchTab('search'));
document.getElementById('tab-clip')?.addEventListener('click', () => switchTab('clip'));

if (window.innerWidth <= 768) document.getElementById('panel-search').classList.add('active');

updateClipboard();

}