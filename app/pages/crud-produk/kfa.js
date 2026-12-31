// AUTO-EXTRACTED dari crud-produk/index.js (breakup, lanjutan akd-master.js).
// sb/escapeHtml diakses lewat S.sb/S.escapeHtml. openAdd (fungsi modal
// tambah/edit produk yang MASIH tinggal di index.js) diakses lewat
// S.openAdd -- dipakai loadSyncUnmatched() buat tombol "Tambah Produk".
// showToast/crudConfirm/crudAlert/renderPgBar tetap import langsung dari
// ui-utils.js, konsisten sama akd-master.js. Logic TIDAK diubah.
import { pesanError } from '../../../shared/pesan-error.js';
import { showToast, crudConfirm, crudAlert, renderPgBar, parseLinkV6, guardHapus, barisTerhapus } from './ui-utils.js';
import { orIlike } from '../../../shared/api.js';
import { cariProdukBelumKfa } from './kfa-search.js';
import { createDataTable, NIL_HTML } from '../../../shared/data-table.js';

export function installKfa(S) {
// ============================================================
// ---- KFA Management ----
// produk_kfa: 1 baris = 1 produk (unique produk_id), berlaku sama buat SET
// maupun instrumen satuan. KFA sifatnya biner (punya kode_kfa atau belum),
// gak ada kolom status lagi. kode_kfa disini otomatis sync ke produk.kode_kfa
// lewat trigger DB trg_sync_kode_kfa -- jadi gak perlu urus sync itu dari sini.
// ============================================================
const KFA_PAGE_SIZE = 30;
let kfaPage = 1;
let kfaSearchQuery = '';
let kfaActiveFilter = 'all';
let currentKfaId = null;
const kfaModalOverlay = document.getElementById('kfaModalOverlay');

// ---- Tabel dinamis (shared/data-table.js): urut + saring per kolom + kolom bisa dipilih ----
// Kolom "produk.*" berasal dari relasi produk (embed di select). Memfilter kolom itu membuat select memakai !inner.
const KFA_TIPE_OPTS = [{ value: 'INSTRUMENT', label: 'Instrumen' }, { value: 'SET', label: 'Set' }, { value: 'UNIT', label: 'Unit' }];
// Kode (KFA, cangkang, AKD rujukan) pakai huruf mono supaya angka sejajar dan gampang dibandingkan.
const monoCell = (v) => (v ? `<span class="dt-mono">${S.escapeHtml(v)}</span>` : NIL_HTML);
const KFA_COLS = [
  { key: 'kode_produk', label: 'Kode Produk', field: 'produk.kode_produk', locked: true, td: 'kode-cell', render: (r) => { const v = (r.produk || {}).kode_produk; return v ? S.escapeHtml(v) : NIL_HTML; } },
  { key: 'nama_produk', label: 'Nama Produk', field: 'produk.nama_produk', render: (r) => { const v = (r.produk || {}).nama_produk; return v ? S.escapeHtml(v) : NIL_HTML; } },
  { key: 'tipe', label: 'Tipe Produk', field: 'produk.tipe', type: 'enum', options: KFA_TIPE_OPTS, hidden: true,
    render: (r) => { const t = (r.produk || {}).tipe; const o = KFA_TIPE_OPTS.find((x) => x.value === t); return t ? S.escapeHtml(o ? o.label : t) : NIL_HTML; } },
  // Belum ada kode = pekerjaan yang masih terbuka: titik amber + teks redup, bukan sekadar tanda hubung.
  { key: 'kode_kfa', label: 'Kode KFA',
    render: (r) => r.kode_kfa ? monoCell(r.kode_kfa) : '<span class="dt-state"><i class="dt-dot is-warn" aria-hidden="true"></i>Belum ada</span>' },
  { key: 'kode_cangkang', label: 'Kode Cangkang', render: (r) => monoCell(r.kode_cangkang) },
  { key: 'nama_cangkang', label: 'Nama Cangkang' },
  { key: 'no_akd_rujukan', label: 'No. AKD Rujukan', render: (r) => monoCell(r.no_akd_rujukan) },
  { key: 'tanggal_verifikasi', label: 'Tgl Verifikasi', type: 'date' }, // render bawaan = tanggal berformat (dulu tampil mentah YYYY-MM-DD)
  { key: 'catatan', label: 'Catatan', tdStyle: 'max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
    render: (r) => r.catatan ? `<span title="${S.escapeHtml(r.catatan)}">${S.escapeHtml(r.catatan)}</span>` : NIL_HTML },
  { key: 'updated_at', label: 'Terakhir Diubah', type: 'date', hidden: true, fillFilter: false },
];
const kfaDt = createDataTable({
  id: 'kfa',
  columns: KFA_COLS,
  headRow: document.getElementById('kfaHeadRow'),
  bar: document.getElementById('kfaDtBar'),
  chips: document.getElementById('kfaDtChips'),
  defaultSort: { key: 'updated_at', dir: 'desc' }, // sama dengan urutan lama
  tieBreak: 'id',
  presets: [
    { id: 'ringkas', label: 'Ringkas', keys: ['kode_produk', 'nama_produk', 'kode_kfa', 'tanggal_verifikasi'] },
    { id: 'cangkang', label: 'Cangkang', keys: ['kode_produk', 'nama_produk', 'kode_kfa', 'kode_cangkang', 'nama_cangkang'] },
  ],
  onChange: () => loadKfa(1),
  onRowClick: (r) => openEditKfa(r),
  emptyText: 'Tidak ada record KFA ditemukan.',
});

async function refreshKfaFilterCounts(){
  const [adaRes, belumRes, totalRes] = await Promise.all([
    S.sb.from('produk_kfa').select('id', { count: 'exact', head: true }).not('kode_kfa', 'is', null),
    S.sb.from('produk_kfa').select('id', { count: 'exact', head: true }).is('kode_kfa', null),
    S.sb.from('produk_kfa').select('id', { count: 'exact', head: true }),
  ]);
  document.getElementById('fc-kfa-ada').textContent = adaRes.count || 0;
  document.getElementById('fc-kfa-belum').textContent = belumRes.count || 0;
  document.getElementById('fc-kfa-all').textContent = totalRes.count || 0;
}

let kfaReq = 0; // balapan: urut/filter diganti cepat -> hanya respons terbaru yang digambar
async function loadKfa(page){
  kfaPage = page || kfaPage || 1;
  const myReq = ++kfaReq;
  const tbody = document.getElementById('kfaTableBody');
  kfaDt.setLoading(tbody);
  const countEl = document.getElementById('kfaCount');
  if (!/\d/.test(countEl.textContent)) countEl.textContent = 'Memuat…'; // jangan berkedip saat urut/filter diganti

  const from = (kfaPage - 1) * KFA_PAGE_SIZE, to = from + KFA_PAGE_SIZE - 1;
  // !inner hanya kalau ada filter pada kolom produk (supaya filter itu menyaring baris KFA, bukan cuma mengosongkan embed).
  const inner = kfaDt.needsInner() ? '!inner' : '';
  let query = S.sb.from('produk_kfa').select(`*, produk:produk_id${inner}(kode_produk, nama_produk, tipe)`, { count: 'exact' });
  if (kfaActiveFilter === 'ada') query = query.not('kode_kfa', 'is', null);
  else if (kfaActiveFilter === 'belum') query = query.is('kode_kfa', null);

  const q = kfaSearchQuery.trim();
  if (q) {
    // produk_kfa gak bisa di-ilike langsung pakai kolom produk (beda tabel),
    // jadi resolve dulu produk_id yang cocok, baru gabung sama pencarian kode_kfa.
    const { data: matchedProduk } = await S.sb.from('produk').select('id')
      .or(orIlike(['kode_produk', 'nama_produk'], q)).limit(500);
    const ids = (matchedProduk || []).map(p => p.id);
    if (ids.length) query = query.or(`${orIlike(['kode_kfa'], q)},produk_id.in.(${ids.join(',')})`);
    else query = query.ilike('kode_kfa', `%${q}%`);
  }

  // Urutan + filter kolom dikerjakan server (shared/data-table.js), jadi paging tetap benar.
  const { data, error, count } = await kfaDt.applyQuery(query).range(from, to);
  if (myReq !== kfaReq) return;
  if (error) {
    // Urut menurut kolom relasi (Kode / Nama Produk) bergantung pada versi PostgREST. Kalau ditolak, jangan biarkan tabel mati:
    // balik ke urutan bawaan (ini memuat ulang sendiri lewat onChange).
    if (kfaDt.sortUsesJoin()) {
      showToast('Urutan menurut kolom produk belum didukung server, kembali ke urutan bawaan', true, { detail: pesanError(error) });
      kfaDt.setSort({ key: 'updated_at', dir: 'desc' });
      return;
    }
    kfaDt.showState(tbody, 'Gagal memuat: ' + pesanError(error));
    return;
  }
  const rows = data || [], total = count || 0;

  countEl.textContent = total.toLocaleString('id-ID') + ' record KFA' + (q ? ` untuk "${q}"` : '') + (kfaDt.hasFilters() ? ' (terfilter)' : '');
  renderPgBar(document.getElementById('kfaPagination'), { page: kfaPage, pageSize: KFA_PAGE_SIZE, total, onPageChange: (p) => loadKfa(p) });
  kfaDt.renderBody(tbody, rows);
}

// ---- Filter chip & search box ----
document.querySelectorAll('#kfaFilterBar .filter-chip').forEach(btn => {
  btn.addEventListener('click', () => {
    kfaActiveFilter = btn.dataset.filter;
    document.querySelectorAll('#kfaFilterBar .filter-chip').forEach(b => b.classList.toggle('active', b === btn));
    loadKfa(1);
  });
});
let kfaSearchDebounce = null;
document.getElementById('kfaSearchBoxInput').addEventListener('input', (e) => {
  clearTimeout(kfaSearchDebounce);
  kfaSearchDebounce = setTimeout(() => { kfaSearchQuery = e.target.value; loadKfa(1); }, 300);
});

// ---- Modal edit ----
function openEditKfa(row){
  currentKfaId = row.id;
  const p = row.produk || {};
  document.getElementById('kfaModalTitle').textContent = p.kode_produk || 'Detail KFA';
  document.getElementById('kfaModalSub').textContent = p.nama_produk || '—';
  document.getElementById('k_tanggal_verifikasi').value = row.tanggal_verifikasi || '';
  document.getElementById('k_kode_kfa').value = row.kode_kfa || '';
  document.getElementById('k_kode_cangkang').value = row.kode_cangkang || '';
  document.getElementById('k_nama_cangkang').value = row.nama_cangkang || '';
  document.getElementById('k_no_akd_rujukan').value = row.no_akd_rujukan || '';
  document.getElementById('k_catatan').value = row.catatan || '';
  kfaModalOverlay.classList.add('open');
}
function closeKfaModal(){ kfaModalOverlay.classList.remove('open'); currentKfaId = null; }
document.getElementById('kfaModalCloseBtn').addEventListener('click', closeKfaModal);
document.getElementById('kfaCancelBtn').addEventListener('click', closeKfaModal);

const kfaSaveBtn = document.getElementById('kfaSaveBtn');
kfaSaveBtn.addEventListener('click', async () => {
  // Simpan dobel (klik cepat / Ctrl+S dua kali) dulu bisa menembak update/insert dua kali.
  if (kfaSaveBtn.disabled) return;
  kfaSaveBtn.disabled = true;
  try { await saveKfa(); } finally { kfaSaveBtn.disabled = false; }
});
async function saveKfa() {
  if (!currentKfaId) return;
  const kodeKfa = document.getElementById('k_kode_kfa').value.trim() || null;
  const payload = {
    kode_kfa: kodeKfa,
    kode_cangkang: document.getElementById('k_kode_cangkang').value.trim() || null,
    nama_cangkang: document.getElementById('k_nama_cangkang').value.trim() || null,
    no_akd_rujukan: document.getElementById('k_no_akd_rujukan').value.trim() || null,
    tanggal_verifikasi: document.getElementById('k_tanggal_verifikasi').value || null,
    catatan: document.getElementById('k_catatan').value.trim() || null,
  };
  const { error } = await S.sb.from('produk_kfa').update(payload).eq('id', currentKfaId);
  if (error) {
    if (error.code === '23505') { showToast('Kode KFA ini sudah dipakai produk lain', true); return; }
    showToast('Gagal menyimpan: ' + pesanError(error), true); return;
  }
  showToast('Record KFA tersimpan');
  closeKfaModal();
  loadKfa(kfaPage);
  refreshKfaFilterCounts();
}

document.getElementById('deleteKfaBtn').addEventListener('click', async () => {
  if (!currentKfaId) return;
  if (!guardHapus()) return;
  if (!await crudConfirm('Hapus record KFA ini? Kode KFA di produk (kalau ada) ikut kekosongin.', { danger: true, okLabel: 'Ya, Hapus' })) return;
  const delRes = await S.sb.from('produk_kfa').delete().eq('id', currentKfaId).select('id');
  if (delRes.error) { showToast('Gagal hapus: ' + pesanError(delRes.error), true); return; }
  if (!barisTerhapus(delRes)) { showToast('Record KFA tidak terhapus', true, { detail: 'Akun ini tidak punya izin, atau datanya sudah hilang.' }); return; }
  showToast('Record KFA dihapus');
  closeKfaModal();
  loadKfa(kfaPage);
  refreshKfaFilterCounts();
});

// ---- Tambah produk baru ke KFA (produk yang belum punya record sama sekali) ----
const kfaAddBox = document.getElementById('kfaAddBox');
document.getElementById('addKfaBtn').addEventListener('click', () => {
  kfaAddBox.style.display = kfaAddBox.style.display === 'none' ? 'block' : 'none';
  if (kfaAddBox.style.display === 'block') document.getElementById('kfaAddSearchInput').focus();
});
let kfaAddSearchDebounce = null;
let kfaAddSearchCtl = null; // AbortController: ketikan baru MEMBATALKAN request lama di jaringan
let kfaAddSearchSeq = 0;    // dan hasil yang basi tidak boleh menimpa hasil yang lebih baru
document.getElementById('kfaAddSearchInput').addEventListener('input', (e) => {
  clearTimeout(kfaAddSearchDebounce);
  const q = e.target.value.trim();
  const resultsEl = document.getElementById('kfaAddResults');
  kfaAddSearchSeq++;
  if (kfaAddSearchCtl) { kfaAddSearchCtl.abort(); kfaAddSearchCtl = null; }
  if (!q) { resultsEl.innerHTML = ''; return; }
  // RPC mengabaikan token < 2 karakter tapi tetap kerja keras lalu balikin kosong.
  if (q.length < 2) { resultsEl.innerHTML = `<div class="akd-hint">Ketik minimal 2 karakter...</div>`; return; }
  const mySeq = kfaAddSearchSeq;
  kfaAddSearchDebounce = setTimeout(async () => {
    // Cari produk yang cocok DAN belum punya baris di produk_kfa sama sekali
    // (SET ikut disertakan -- SET juga wajib lewat proses KFA sama kayak instrumen satuan).
    // Pengecualian yang sudah ber-KFA dikerjakan DI DALAM SQL (RPC search_produk_kfa_tambah,
    // mesin ranking yang sama dengan Konversi) sebelum LIMIT; lihat kfa-search.js.
    kfaAddSearchCtl = new AbortController();
    resultsEl.innerHTML = `<div class="akd-hint">Mencari...</div>`;
    const { rows, error, aborted } = await cariProdukBelumKfa(S.sb, q, { limit: 15, signal: kfaAddSearchCtl.signal });
    if (aborted || mySeq !== kfaAddSearchSeq) return;
    if (error) { resultsEl.innerHTML = `<div class="akd-hint">Gagal mencari: ${S.escapeHtml(pesanError(error))}</div>`; return; }
    if (!rows.length) { resultsEl.innerHTML = `<div class="akd-hint">Tidak ada produk cocok yang belum punya record KFA.</div>`; return; }
    resultsEl.innerHTML = '';
    rows.forEach(p => {
      const div = document.createElement('div');
      div.className = 'akd-result-row';
      div.innerHTML = `<span class="ar-no">${S.escapeHtml(p.kode_produk)}</span><span class="ar-nama">${S.escapeHtml(p.nama_produk || '')}</span>`;
      div.addEventListener('click', async () => {
        const { data: inserted, error } = await S.sb.from('produk_kfa').insert({ produk_id: p.id }).select('*, produk:produk_id(kode_produk, nama_produk, tipe)').single();
        if (error) { showToast('Gagal tambah record: ' + pesanError(error), true); return; }
        showToast('Record KFA dibuat, isi detailnya');
        document.getElementById('kfaAddSearchInput').value = '';
        resultsEl.innerHTML = '';
        kfaAddBox.style.display = 'none';
        loadKfa(1);
        refreshKfaFilterCounts();
        openEditKfa(inserted);
      });
      resultsEl.appendChild(div);
    });
  }, 300);
});

// ---- Sync dari Sheet (kode_produk kepantau di Google Sheets lewat
// Apps Script pollAndSync, tapi belum punya row di tabel produk -- edge
// function sync-sheet nyatet ke tabel sync_unmatched_produk, hilang
// sendiri dari daftar ini begitu produknya dibuat) ----
// Keterangan di bawah deskripsi baris sync: komponen yang dibutuhkan set
// (dari RINCIAN SET) atau kode set baru. Set ditampilkan pakai DESKRIPSI-nya
// (nameByKode), kode cuma jadi fallback + muncul di tooltip. Daftar dipotong 3
// karena deskripsi lebih panjang dari kode.
const SYNC_PAGE_SIZE = 25;
let syncRows = [];   // hasil akhir (sudah difilter yang sudah ada di produk), semua halaman
let syncPage = 1;
let syncSearchQuery = '';

// Filter client-side dari syncRows (sudah ada di memori semua, jadi gak perlu query ulang).
// Cocokkan ke kode, deskripsi, sumber sheet, dan kode set yang membutuhkan produk ini.
let syncStatusFilter = 'all';   // all | ok | warn | bad
let syncTipeFilter = 'all';     // all | INSTRUMENT | UNIT | SET
// Harga E-KAT sebuah baris sync. Untuk UNIT, edge function sync-sheet kadang cuma membawa harga di
// payload.unit.harga_satuan (kolom harga pertama di sheet UNIT = harga E-KAT) sementara harga_ekat null.
function parseHargaNum(v){
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  const digits = s.replace(/\D/g, '');
  if (!digits) return null;
  const n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : Number(digits);
  return Number.isFinite(n) ? n : null;
}
function syncHargaOf(r){
  const d = parseHargaNum(r && r.harga_ekat);
  if (d != null && d > 0) return d;
  const u = parseHargaNum(r && r.payload && r.payload.unit && r.payload.unit.harga_satuan);
  return u != null && u > 0 ? u : null;
}
S.syncHargaOf = syncHargaOf;
// SET dikenali dari kode_set di RINCIAN SET (is_set), tipe_hint dari sheet (SET FIX V6 / SET FIX ADLER / ...),
// atau nama sheet berawalan "SET FIX". Dulu hanya dicek lewat nama sheet 'SET FIX V6', jadi sheet brand baru terbaca "tipe belum diketahui".
function isSyncSet(r){ return !!(r && (r.is_set || r.tipe_hint === 'SET' || /^SET FIX\b/i.test(String(r.source_sheet || '')))); }
// Brand baris sync: dikirim sync-sheet di payload.brand; cadangan untuk baris lama / dari RINCIAN SET (tanpa payload) = tebak dari nama sheet.
function syncBrandOf(r){
  const b = r && r.payload && r.payload.brand ? String(r.payload.brand).trim().toUpperCase() : '';
  if (b) return b;
  return /ADLER/i.test(String((r && r.source_sheet) || '')) ? 'ADLER' : '';
}
function syncTipeOf(r){ return isSyncSet(r) ? 'SET' : (r.tipe_hint || 'LAINNYA'); }
function syncMatchSearch(r){
  const q = syncSearchQuery.trim().toLowerCase();
  if (!q) return true;
  const hay = [r.kode_produk, r.deskripsi, r.source_sheet].concat(Array.isArray(r.dibutuhkan_oleh) ? r.dibutuhkan_oleh : []);
  return hay.some(v => v && String(v).toLowerCase().includes(q));
}
// Filter client-side dari syncRows (sudah ada di memori semua, jadi gak perlu query ulang).
function getFilteredSyncRows(){
  return syncRows.filter(r => syncMatchSearch(r)
    && syncMatchCols(r)
    && (syncTipeFilter === 'all' || syncTipeOf(r) === syncTipeFilter)
    && (syncStatusFilter === 'all' || evalSyncRow(r).level === syncStatusFilter));
}

// ---- Filter per kolom (baris input/dropdown di bawah header tabel) ----
// Status gak masuk objek ini: dia pakai syncStatusFilter yang sama dengan chip
// di atas tabel, jadi dropdown kolom Status & chip Status selalu sinkron.
//   link  : all | ada (URL, bersih atau + catatan) | bersih | catatan | invalid (cuma teks) | kosong
//   harga : all | ada | kosong
//   sumber: all | __none__ (kosong) | nama sheet persis
const syncColFilter = { kode: '', desk: '', link: 'all', harga: 'all', sumber: 'all' };
function syncHasColFilter(){
  return !!syncColFilter.kode.trim() || !!syncColFilter.desk.trim()
    || syncColFilter.link !== 'all' || syncColFilter.harga !== 'all' || syncColFilter.sumber !== 'all';
}
function syncMatchCols(r){
  const f = syncColFilter;
  const kq = f.kode.trim().toLowerCase();
  if (kq && !String(r.kode_produk || '').toLowerCase().includes(kq)) return false;
  const dq = f.desk.trim().toLowerCase();
  if (dq && !String(r.deskripsi || '').toLowerCase().includes(dq)) return false;
  if (f.link !== 'all') {
    const st = parseLinkV6(r.link).state;
    if (f.link === 'ada' ? (st !== 'bersih' && st !== 'catatan') : st !== f.link) return false;
  }
  if (f.harga !== 'all') {
    const adaHarga = syncHargaOf(r) != null;
    if ((f.harga === 'ada') !== adaHarga) return false;
  }
  if (f.sumber !== 'all') {
    const sm = String(r.source_sheet || '').trim();
    if (f.sumber === '__none__' ? !!sm : sm !== f.sumber) return false;
  }
  return true;
}

let syncSearchDebounce = null;
const syncSearchEl = document.getElementById('syncSearchInput');
if (syncSearchEl) {
  syncSearchEl.addEventListener('input', (e) => {
    clearTimeout(syncSearchDebounce);
    syncSearchDebounce = setTimeout(() => { syncSearchQuery = e.target.value; syncPage = 1; renderSyncPage(); }, 250);
  });
}

// Ambil semua baris tabel dengan paging 1000-an (PostgREST default max 1000 baris/request,
// tanpa ini daftar sync yang >1000 kepotong diam-diam).
async function fetchAllSyncRows(){
  // PERF: halaman pertama minta count exact, sisa halaman (kalau ada) diambil PARALEL
  // -- dulu 1 halaman per round trip, berurutan.
  const PAGE = 1000;
  const base = () => S.sb.from('sync_unmatched_produk').select('*', { count: 'exact' })
    .order('last_seen_at', { ascending: false }).order('kode_produk');
  const first = await base().range(0, PAGE - 1);
  if (first.error) return { error: first.error };
  const firstRows = first.data || [];
  const total = first.count ?? firstRows.length;
  if (firstRows.length < PAGE || total <= PAGE) return { data: firstRows };
  const jobs = [];
  for (let from = PAGE; from < total; from += PAGE) jobs.push(base().range(from, from + PAGE - 1));
  const rest = await Promise.all(jobs);
  const bad = rest.find(r => r.error);
  if (bad) return { error: bad.error };
  return { data: firstRows.concat(...rest.map(r => r.data || [])) };
}

// Map kode_produk -> tipe untuk kode yang SUDAH ada di tabel produk (di-chunk biar URL .in() gak kepanjangan).
// Return null kalau query gagal -- pemanggil harus memperlakukan itu sebagai "gak tahu", bukan "semua kosong".
async function fetchProdukTipeMap(kodes){
  const map = new Map();
  const uniq = [...new Set(kodes.filter(Boolean))];
  // PERF: chunk dijalankan paralel (dulu berurutan, 1 round trip per 200 kode).
  const jobs = [];
  for (let i = 0; i < uniq.length; i += 200) {
    jobs.push(S.sb.from('produk').select('kode_produk, tipe').in('kode_produk', uniq.slice(i, i + 200)));
  }
  const res = await Promise.all(jobs);
  if (res.some(r => r.error)) return null;
  res.forEach(r => (r.data || []).forEach(p => map.set(p.kode_produk, p.tipe)));
  return map;
}

// Bandingkan komposisi set dari sheet dengan isi tabel produk.
//   missing = belum ada sama sekali di database
//   nested  = ada, tapi bertipe SET -> seedSetKomposisi() sengaja gak memasukkannya
function summarizeKomposisi(komposisi, tipeMap){
  const kodes = [...new Set((Array.isArray(komposisi) ? komposisi : []).map(k => k?.kode_produk).filter(Boolean))];
  const missing = kodes.filter(k => !tipeMap.has(k));
  const nested = kodes.filter(k => tipeMap.get(k) === 'SET');
  return { total: kodes.length, missing, nested };
}

// Keterangan di bawah deskripsi baris sync: komponen yang dibutuhkan set
// (dari RINCIAN SET) atau kode set baru. Set ditampilkan pakai DESKRIPSI-nya
// (nameByKode), kode cuma jadi fallback + muncul di tooltip. Daftar dipotong 3
// karena deskripsi lebih panjang dari kode.
function syncNoteHtml(row, nameByKode, komposisiInfo){
  const needed = Array.isArray(row.dibutuhkan_oleh) ? row.dibutuhkan_oleh : [];
  const label = (k) => (nameByKode && nameByKode.get(k)) || k;
  if (needed.length) {
    const shown = needed.slice(0, 3).map(k => S.escapeHtml(label(k))).join(', ');
    const more = needed.length > 3 ? ` +${needed.length - 3} lainnya` : '';
    const tip = needed.map(k => `${label(k)} (${k})`).join('\n');
    return `<div class="sync-note is-warn" title="${S.escapeHtml(tip)}"><i class="ti ti-alert-triangle"></i><span>Belum ada di database, dibutuhkan oleh set: ${shown}${more}</span></div>`;
  }
  if (row.is_set) {
    let html = `<div class="sync-note"><i class="ti ti-stack-2"></i><span>Set baru dari sheet. Buat produknya (tipe SET), komposisi terisi otomatis di sync berikutnya.</span></div>`;
    if (komposisiInfo && (komposisiInfo.missing.length || komposisiInfo.nested.length)) {
      const parts = [];
      if (komposisiInfo.missing.length) parts.push(`${komposisiInfo.missing.length} dari ${komposisiInfo.total} instrumen belum ada di database`);
      if (komposisiInfo.nested.length) parts.push(`${komposisiInfo.nested.length} berupa SET (gak masuk komposisi)`);
      const tip = komposisiInfo.missing.concat(komposisiInfo.nested).join('\n');
      html += `<div class="sync-note is-warn" title="${S.escapeHtml(tip)}"><i class="ti ti-alert-triangle"></i><span>Komposisi belum lengkap: ${S.escapeHtml(parts.join(', '))}</span></div>`;
    }
    return html;
  }
  return '';
}

// Warning sebelum nambah SET dari tab Sync: komposisi dari sheet dicek ulang ke database SEKARANG
// (bukan pakai data render, bisa aja udah berubah), lalu user diminta konfirmasi kalau ada
// instrumen yang belum terdaftar. Return true = lanjut buka form.
async function confirmSetKomposisi(row){
  const komposisi = Array.isArray(row.komposisi) ? row.komposisi : [];
  if (!komposisi.length) return true;
  const tipeMap = await fetchProdukTipeMap(komposisi.map(k => k?.kode_produk));
  if (!tipeMap) {
    showToast('Komposisi belum bisa dicek ke database', 'warning', { detail: 'Cek manual di Set Management setelah set dibuat.' });
    return true;
  }
  const { total, missing, nested } = summarizeKomposisi(komposisi, tipeMap);
  if (!missing.length && !nested.length) return true;

  // Nama instrumen yang belum ada: ambil dari baris sync lain (deskripsi dari sheet) biar pesannya kebaca.
  const descByKode = new Map();
  if (missing.length) {
    const { data } = await S.sb.from('sync_unmatched_produk').select('kode_produk, deskripsi').in('kode_produk', missing.slice(0, 200));
    (data || []).forEach(r => { if (r.deskripsi) descByKode.set(r.kode_produk, r.deskripsi); });
  }
  const fmt = (k) => descByKode.has(k) ? `• ${k} — ${descByKode.get(k)}` : `• ${k}`;
  const MAX = 8;
  const lines = [`Tolong dicek dulu sebelum menambah set ini.`, ''];
  if (missing.length) {
    lines.push(`${missing.length} dari ${total} instrumen di komposisinya belum ada di database:`);
    lines.push(...missing.slice(0, MAX).map(fmt));
    if (missing.length > MAX) lines.push(`…dan ${missing.length - MAX} lainnya`);
    lines.push('');
  }
  if (nested.length) {
    lines.push(`${nested.length} item berupa SET (SET tidak boleh jadi isi set lain, jadi tidak ikut masuk): ${nested.slice(0, MAX).join(', ')}${nested.length > MAX ? ', …' : ''}`);
    lines.push('');
  }
  lines.push('Kalau lanjut, komposisi hanya terisi instrumen yang sudah ada. Sisanya bisa ditambahkan nanti lewat bagian "Belum ada di database" di halaman Composition set. Disarankan: tambahkan instrumen yang kurang dulu.');
  return crudConfirm(lines.join('\n'), { title: 'Komposisi belum lengkap', okLabel: 'Tetap Tambah Set' });
}

// Chip ringkas data dari sheet (tipe, kode asli, merk, AKD, KFA) di bawah deskripsi.
function syncPayloadHtml(row){
  const p = row.payload || {};
  const chip = (t, mono) => `<span class="tipe-chip${mono ? ' is-mono' : ''}">${S.escapeHtml(t)}</span>`;
  const bits = [];
  if (row.tipe_hint && syncTipeFilter === 'all') bits.push(chip(row.tipe_hint));
  const brandSync = syncBrandOf(row);
  if (brandSync) bits.push(chip(brandSync));
  if (p.kode_asli) bits.push(chip('asli ' + p.kode_asli, true));
  if (p.unit && p.unit.merk) bits.push(chip(String(p.unit.merk).slice(0, 28)));
  if (Array.isArray(p.akd) && p.akd.length) bits.push(chip('AKD ' + p.akd.slice(0, 2).map(a => String(a.no_akd).replace(/^AKD\s*/i, '')).join(', ') + (p.akd.length > 2 ? ' …' : ''), true));
  if (p.kfa && p.kfa.kode) bits.push(chip('KFA ' + p.kfa.kode, true));
  if (!bits.length) return '';
  return `<div class="sync-meta">${bits.join('')}</div>`;
}

// Kolom Status: pill + alasan (kalau ada).
function syncStatusHtml(ev){
  const label = { ok: 'Siap', warn: 'Perlu dicek', bad: 'Tidak siap' }[ev.level];
  const reasons = ev.bad.concat(ev.warn);
  const list = reasons.length
    ? `<ul class="sync-reasons">${reasons.map(r => `<li>${S.escapeHtml(r)}</li>`).join('')}</ul>` : '';
  return `<span class="status-pill ${ev.level}">${label}</span>${list}`;
}

// Link V6: tampil ringkas (slug), tandai kalau sel berisi catatan selain URL.
function syncLinkHtml(raw){
  const t = String(raw == null ? '' : raw).trim();
  if (!t) return '<span class="sync-empty">—</span>';
  const m = t.match(/https?:\/\/\S+/);
  if (!m) return `<span class="sync-link is-text" title="${S.escapeHtml(t)}">${S.escapeHtml(t)}</span>`;
  const url = m[0];
  const clean = url === t;
  const label = url.replace(/^https?:\/\/[^/]+\//, '').replace(/^pionir-nusantara-manufacturing\//, '') || url;
  return `<a class="sync-link" href="${S.escapeHtml(url)}" target="_blank" rel="noopener" title="${S.escapeHtml(t)}">${S.escapeHtml(label)}</a>`
    + (clean ? '' : `<div class="sync-note is-warn"><i class="ti ti-note"></i><span>Ada catatan di sel</span></div>`);
}

// Chip filter status & tipe, lengkap dengan hitungan. Hitungan status mengikuti search + filter tipe,
// hitungan tipe mengikuti search + filter status, jadi angkanya selalu sesuai apa yang akan tampil.
function renderSyncFilters(){
  const sb = document.getElementById('syncStatusBar'), tb = document.getElementById('syncTipeBar');
  if (!sb || !tb) return;
  const base = syncRows.filter(r => syncMatchSearch(r) && syncMatchCols(r));
  syncSyncColFilterUi();
  const st = { all: 0, ok: 0, warn: 0, bad: 0 }, tp = { all: 0, INSTRUMENT: 0, UNIT: 0, SET: 0 };
  base.forEach(r => {
    const lv = evalSyncRow(r).level, ty = syncTipeOf(r);
    if (syncTipeFilter === 'all' || ty === syncTipeFilter) { st.all++; st[lv]++; }
    if (syncStatusFilter === 'all' || lv === syncStatusFilter) { tp.all++; if (tp[ty] !== undefined) tp[ty]++; }
  });
  const chip = (attr, val, active, label, count, title) =>
    `<button type="button" class="filter-chip${active ? ' active' : ''}" ${attr}="${val}" aria-pressed="${active ? 'true' : 'false'}"${title ? ` title="${S.escapeHtml(title)}"` : ''}>${label}<span class="fc-count">${count}</span></button>`;
  sb.innerHTML =
    chip('data-sst', 'all', syncStatusFilter === 'all', 'Semua', st.all) +
    chip('data-sst', 'ok', syncStatusFilter === 'ok', 'Siap', st.ok, 'Data lengkap dan valid, aman ditambahkan massal') +
    chip('data-sst', 'warn', syncStatusFilter === 'warn', 'Perlu dicek', st.warn, 'Bisa dibuat, tapi ada bagian data yang dilewati atau perlu ditengok') +
    chip('data-sst', 'bad', syncStatusFilter === 'bad', 'Tidak siap', st.bad, 'Tidak bisa massal: SET, tanpa deskripsi, atau kode janggal. Tambah manual lewat form');
  tb.innerHTML =
    chip('data-stp', 'all', syncTipeFilter === 'all', 'Semua tipe', tp.all) +
    chip('data-stp', 'INSTRUMENT', syncTipeFilter === 'INSTRUMENT', 'Instrument', tp.INSTRUMENT) +
    chip('data-stp', 'UNIT', syncTipeFilter === 'UNIT', 'Unit', tp.UNIT) +
    chip('data-stp', 'SET', syncTipeFilter === 'SET', 'Set', tp.SET);
}

// ---- Bulk tambah produk dari tab Sync ----
// Validasi di sini cuma buat UX (status & checkbox); validasi yang menentukan ada di RPC
// bulk_create_produk_from_sync (client hanya mengirim daftar kode).
const SYNC_KODE_RE = /^[A-Za-z0-9][A-Za-z0-9._\-\/]{2,79}$/;
const syncSelected = new Set();

function evalSyncRow(row){
  const bad = [], warn = [];
  const p = row.payload || {};
  const isSet = isSyncSet(row);
  if (isSet) bad.push('SET: buat lewat form (komposisi perlu dicek)');
  else if (row.tipe_hint !== 'INSTRUMENT' && row.tipe_hint !== 'UNIT') bad.push('tipe belum diketahui');
  if (!String(row.deskripsi || '').trim()) bad.push('tanpa deskripsi');
  if (!SYNC_KODE_RE.test(row.kode_produk || '')) bad.push('format kode janggal');
  const asli = p.kode_asli;
  if (asli && (asli.length > 60 || /[\n\r$\/]/.test(asli) || asli.includes('..'))) warn.push('kode asli janggal (tidak dipakai)');
  else if (row.tipe_hint === 'INSTRUMENT' && !asli) warn.push('tanpa kode asli');
  if (row.link && !/^https?:\/\/\S+$/i.test(String(row.link).trim())) warn.push('link berisi catatan (tidak dipakai)');
  if (row.tipe_hint === 'UNIT' && syncHargaOf(row) == null) warn.push('tanpa harga');
  return { level: bad.length ? 'bad' : (warn.length ? 'warn' : 'ok'), bad, warn };
}


// Tulis harga E-KAT dari baris sync_unmatched_produk ke produk_harga lewat RPC bulk_upsert_harga
// (SWASTA & UPLOAD dihitung di RPC, sama seperti tab Bulk Harga).
// Aman dipanggil berulang: HANYA menulis untuk produk yang BELUM punya harga di tahun itu, jadi
// tidak pernah menimpa harga yang sudah ada. SET dilewati (harganya dikelola dari komposisi).
// Return { written, failed:Set<kode>, skippedNoHarga } -- pemanggil jangan menghapus baris sync
// untuk kode di `failed` supaya bisa dicoba lagi.
async function tulisHargaDariSync(rowsSync){
  const out = { written: 0, failed: new Set(), skippedNoHarga: 0 };
  const tahunDefault = new Date().getFullYear();
  const cand = (rowsSync || [])
    .filter(r => r && !isSyncSet(r))
    .map(r => { const h = syncHargaOf(r); return { kode: r.kode_produk, harga: h == null ? NaN : h, tahun: Number(r.tahun) || tahunDefault }; });
  const valid = cand.filter(c => Number.isFinite(c.harga) && c.harga > 0);
  out.skippedNoHarga = cand.length - valid.length;
  if (!valid.length) return out;

  // kode_produk -> produk.id
  const idByKode = new Map();
  for (let i = 0; i < valid.length; i += 200) {
    const part = valid.slice(i, i + 200);
    const { data, error } = await S.sb.from('produk').select('id, kode_produk').in('kode_produk', part.map(c => c.kode));
    if (error) { part.forEach(c => out.failed.add(c.kode)); continue; }
    (data || []).forEach(p => idByKode.set(p.kode_produk, p.id));
  }
  const withId = valid.filter(c => idByKode.has(c.kode) && !out.failed.has(c.kode));

  // Lewati yang sudah punya harga di tahun itu.
  const sudah = new Set();
  for (let i = 0; i < withId.length; i += 200) {
    const part = withId.slice(i, i + 200);
    const { data, error } = await S.sb.from('produk_harga').select('produk_id, tahun').in('produk_id', part.map(c => idByKode.get(c.kode)));
    if (error) { part.forEach(c => out.failed.add(c.kode)); continue; }
    (data || []).forEach(h => sudah.add(h.produk_id + '|' + h.tahun));
  }
  const todo = withId.filter(c => !out.failed.has(c.kode) && !sudah.has(idByKode.get(c.kode) + '|' + c.tahun));

  for (let i = 0; i < todo.length; i += 300) {
    const part = todo.slice(i, i + 300);
    const items = part.map(c => ({ produk_id: idByKode.get(c.kode), tahun: c.tahun, harga_ekat: c.harga }));
    const { data, error } = await S.sb.rpc('bulk_upsert_harga', { p_items: items });
    if (error) { console.error('Sync harga dari sheet gagal:', error.message); part.forEach(c => out.failed.add(c.kode)); continue; }
    out.written += data?.processed ?? part.length;
  }
  if (out.written && S.markProdukStale) S.markProdukStale(); // harga baru: kolom Harga di tab Produk
  return out;
}

function updateSyncBulkBar(){
  const bar = document.getElementById('syncBulkBar');
  if (!bar) return;
  const n = syncSelected.size;
  bar.style.display = n ? 'flex' : 'none';
  const info = document.getElementById('syncBulkInfo');
  if (info) info.textContent = `${n} produk dipilih`;
  const all = document.getElementById('syncSelectAll');
  if (all) {
    const ready = getFilteredSyncRows().filter(r => evalSyncRow(r).level === 'ok');
    const picked = ready.filter(r => syncSelected.has(r.kode_produk)).length;
    all.disabled = !ready.length;
    all.checked = ready.length > 0 && picked === ready.length;
    all.indeterminate = picked > 0 && picked < ready.length;
  }
}

async function runSyncBulkCreate(){
  const btn = document.getElementById('syncBulkAddBtn');
  const rows = syncRows.filter(r => syncSelected.has(r.kode_produk));
  const evs = rows.map(r => ({ r, ev: evalSyncRow(r) })).filter(x => x.ev.level !== 'bad');
  if (!evs.length) { showToast('Tidak ada baris yang valid untuk ditambahkan', true); return; }
  const nInst = evs.filter(x => x.r.tipe_hint === 'INSTRUMENT').length;
  const nUnit = evs.filter(x => x.r.tipe_hint === 'UNIT').length;
  const warns = evs.filter(x => x.ev.level === 'warn');
  const lines = [`Akan membuat ${evs.length} produk: ${nInst} INSTRUMENT, ${nUnit} UNIT.`, ''];
  if (warns.length) {
    lines.push(`${warns.length} punya catatan (bagian bermasalah dilewati, produk tetap dibuat):`);
    warns.slice(0, 8).forEach(x => lines.push(`• ${x.r.kode_produk} — ${x.ev.warn.join(', ')}`));
    if (warns.length > 8) lines.push(`…dan ${warns.length - 8} lainnya`);
    lines.push('');
  }
  lines.push('Yang dibuat sekarang: kode, nama, tipe, kode asli, spek, link bersih, dan harga E-KAT dari sheet (SWASTA & UPLOAD dihitung otomatis). AKD, KFA & detail unit terisi otomatis di sync berikutnya.');
  if (!await crudConfirm(lines.join('\n'), { title: 'Tambah produk dari sheet', okLabel: `Ya, Tambah ${evs.length}` })) return;

  btn.disabled = true;
  const created = [], skipped = [];
  try {
    const kodes = evs.map(x => x.r.kode_produk);
    for (let i = 0; i < kodes.length; i += 100) {
      const { data, error } = await S.sb.rpc('bulk_create_produk_from_sync', { p_kodes: kodes.slice(i, i + 100) });
      if (error) { showToast('Gagal: ' + pesanError(error), true); break; }
      created.push(...(data?.created || []));
      skipped.push(...(data?.skipped || []));
    }
  } finally { btn.disabled = false; }

  // Harga E-KAT dari sheet ikut ditulis SEKARANG (dulu cuma "terisi di sync berikutnya", padahal
  // baris sync-nya keburu terhapus -> harga tidak pernah masuk). Pakai data di memori (syncRows).
  const createdKodes = new Set(created.map(c => (typeof c === 'string' ? c : (c && (c.kode || c.kode_produk))) ).filter(Boolean));
  let hargaMsg = '';
  if (createdKodes.size) {
    const hr = await tulisHargaDariSync(rows.filter(r => createdKodes.has(r.kode_produk)));
    if (hr.written) hargaMsg += `, ${hr.written} harga ditulis`;
    if (hr.failed.size) {
      hargaMsg += `, ${hr.failed.size} harga GAGAL`;
      await crudAlert(`Produk sudah dibuat, tapi harga ${hr.failed.size} produk gagal ditulis:\n` + [...hr.failed].slice(0, 15).map(k => `• ${k}`).join('\n') + '\n\nIsi lewat tab Bulk Harga.');
    }
  }
  created.forEach(k => syncSelected.delete(k));
  if (created.length && S.markProdukStale) S.markProdukStale({ akd: true, distinct: true }); // produk baru: muncul di tab Produk (& AKD / opsi filter)
  if (created.length) showToast(`${created.length} produk ditambahkan` + hargaMsg + (skipped.length ? `, ${skipped.length} dilewati` : ''), /GAGAL/.test(hargaMsg));
  if (skipped.length) {
    await crudAlert(`${skipped.length} produk dilewati:\n` + skipped.slice(0, 15).map(s => `• ${s.kode} — ${s.alasan}`).join('\n') + (skipped.length > 15 ? `\n…dan ${skipped.length - 15} lainnya` : ''));
  }
  await loadSyncUnmatched();
}

(function wireSyncBulk(){
  const onChip = (barId, attr, setter) => {
    const bar = document.getElementById(barId);
    if (bar) bar.addEventListener('click', (e) => {
      const b = e.target.closest('.filter-chip');
      if (!b) return;
      setter(b.getAttribute(attr)); syncPage = 1; renderSyncPage();
    });
  };
  onChip('syncStatusBar', 'data-sst', v => { syncStatusFilter = v; });
  onChip('syncTipeBar', 'data-stp', v => { syncTipeFilter = v; });
  const all = document.getElementById('syncSelectAll');
  if (all) all.addEventListener('change', () => {
    const ready = getFilteredSyncRows().filter(r => evalSyncRow(r).level === 'ok');
    ready.forEach(r => { if (all.checked) syncSelected.add(r.kode_produk); else syncSelected.delete(r.kode_produk); });
    renderSyncPage();
  });
  const clr = document.getElementById('syncBulkClearBtn');
  if (clr) clr.addEventListener('click', () => { syncSelected.clear(); renderSyncPage(); });
  const add = document.getElementById('syncBulkAddBtn');
  if (add) add.addEventListener('click', runSyncBulkCreate);
  const reload = document.getElementById('syncReloadBtn');
  if (reload) reload.addEventListener('click', async () => {
    reload.disabled = true;
    const cnt = document.getElementById('syncCount');
    if (cnt) cnt.textContent = 'Memuat...';
    try { await loadSyncUnmatched(); } finally { reload.disabled = false; }
  });
})();

// ---- Ringkasan filter aktif (bar di atas tabel) ----
const SYNC_LABEL = {
  tipe: { INSTRUMENT: 'Instrument', UNIT: 'Unit', SET: 'Set' },
  status: { ok: 'Siap', warn: 'Perlu dicek', bad: 'Tidak siap' },
  link: { ada: 'Ada link', bersih: 'Link bersih', catatan: 'Link + catatan', invalid: 'Cuma teks (bukan URL)', kosong: 'Kosong' },
  harga: { ada: 'Ada harga', kosong: 'Kosong' },
};
function syncActiveFilters(){
  const f = syncColFilter, out = [];
  const q = syncSearchQuery.trim();
  if (q) out.push({ key: 'search', label: 'Pencarian', val: `"${q}"` });
  if (syncTipeFilter !== 'all') out.push({ key: 'tipe', label: 'Tipe', val: SYNC_LABEL.tipe[syncTipeFilter] || syncTipeFilter });
  if (syncStatusFilter !== 'all') out.push({ key: 'status', label: 'Status', val: SYNC_LABEL.status[syncStatusFilter] || syncStatusFilter });
  if (f.kode.trim()) out.push({ key: 'kode', label: 'Kode', val: `"${f.kode.trim()}"` });
  if (f.desk.trim()) out.push({ key: 'desk', label: 'Deskripsi', val: `"${f.desk.trim()}"` });
  if (f.link !== 'all') out.push({ key: 'link', label: 'Link V6', val: SYNC_LABEL.link[f.link] || f.link });
  if (f.harga !== 'all') out.push({ key: 'harga', label: 'Harga E-KAT', val: SYNC_LABEL.harga[f.harga] || f.harga });
  if (f.sumber !== 'all') out.push({ key: 'sumber', label: 'Sumber', val: f.sumber === '__none__' ? '(kosong)' : f.sumber });
  return out;
}
function syncRemoveFilter(key){
  if (key === '__reload__') { loadSyncUnmatched(); return; }
  const f = syncColFilter;
  if (key === '__all__') {
    Object.assign(f, { kode: '', desk: '', link: 'all', harga: 'all', sumber: 'all' });
    syncStatusFilter = 'all'; syncTipeFilter = 'all'; syncSearchQuery = '';
    if (syncSearchEl) syncSearchEl.value = '';
  } else if (key === 'search') { syncSearchQuery = ''; if (syncSearchEl) syncSearchEl.value = ''; }
  else if (key === 'tipe') syncTipeFilter = 'all';
  else if (key === 'status') syncStatusFilter = 'all';
  else if (key === 'kode' || key === 'desk') f[key] = '';
  else if (key in f) f[key] = 'all';
  syncPage = 1; renderSyncPage();
}
function renderSyncActiveBar(total){
  const bar = document.getElementById('syncActiveBar');
  if (!bar) return;
  // Tipe & status sudah kelihatan di tab (aktif bergaris/tersorot), jadi tidak diulang sebagai chip.
  const act = syncActiveFilters().filter(a => a.key !== 'tipe' && a.key !== 'status');
  if (!act.length) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
  bar.style.display = 'flex';
  bar.innerHTML =
    `<span class="saf-label"><i class="ti ti-filter"></i> Filter kolom</span>`
    + act.map(a => `<button type="button" class="saf-chip" data-saf="${a.key}" title="Klik untuk hapus filter ini"><span class="saf-k">${S.escapeHtml(a.label)}:</span><b>${S.escapeHtml(a.val)}</b><i class="ti ti-x"></i></button>`).join('')
    + `<span class="saf-result"><b>${total}</b> hasil</span>`
    + `<button type="button" class="saf-reset" data-saf="__all__"><i class="ti ti-filter-off"></i> Reset semua</button>`;
}

// ---- Baris filter kolom: disuntik lewat JS ke <thead> (markup.js gak perlu diubah) ----
function ensureSyncColFilterRow(){
  const tbody = document.getElementById('syncTableBody');
  const thead = tbody && tbody.closest('table') && tbody.closest('table').tHead;
  if (!thead || thead.querySelector('.sync-filter-row')) return;
  const tr = document.createElement('tr');
  tr.className = 'sync-filter-row';
  tr.innerHTML = `
    <th class="c-chk"></th>
    <th class="c-kode"><input type="text" class="search-mini sync-col-input" data-scol="kode" placeholder="Filter kode" aria-label="Filter kolom kode produk" autocomplete="off"/></th>
    <th class="c-desk"><input type="text" class="search-mini sync-col-input" data-scol="desk" placeholder="Filter deskripsi" aria-label="Filter kolom deskripsi" autocomplete="off"/></th>
    <th class="c-link"><select class="filter-select sync-col-select" data-scol="link" aria-label="Filter kolom link V6">
      <option value="">Semua</option>
      <option value="ada">Ada link</option>
      <option value="bersih">Link bersih (URL doang)</option>
      <option value="catatan">Link + catatan</option>
      <option value="invalid">Cuma teks (bukan URL)</option>
      <option value="kosong">Kosong</option>
    </select></th>
    <th class="c-harga"><select class="filter-select sync-col-select" data-scol="harga" aria-label="Filter kolom harga E-KAT">
      <option value="">Semua</option>
      <option value="ada">Ada harga</option>
      <option value="kosong">Kosong</option>
    </select></th>
    <th class="c-sumber"><select class="filter-select sync-col-select" data-scol="sumber" aria-label="Filter kolom sumber"><option value="">Semua</option></select></th>
    <th class="c-status"></th>
    <th class="c-aksi"><button type="button" class="btn btn-sm sync-col-reset" id="syncColResetBtn" title="Reset filter kolom" aria-label="Reset filter kolom" style="display:none;"><i class="ti ti-filter-off"></i></button></th>
  `;
  thead.appendChild(tr);

  // Bar ringkasan filter aktif, disisipkan tepat di atas kartu tabel.
  const card = tbody.closest('.table-card');
  if (card && !document.getElementById('syncActiveBar')) {
    const bar = document.createElement('div');
    bar.id = 'syncActiveBar';
    bar.style.display = 'none';
    card.parentNode.insertBefore(bar, card);
  }
  // Delegasi klik: chip (hapus 1 filter), "Reset semua", dan tombol reset di state kosong tabel.
  const onReset = (e) => {
    const b = e.target.closest('[data-saf]');
    if (b) syncRemoveFilter(b.getAttribute('data-saf'));
  };
  const barEl = document.getElementById('syncActiveBar');
  if (barEl) barEl.addEventListener('click', onReset);
  tbody.addEventListener('click', onReset);

  let debounce = null;
  tr.addEventListener('input', (e) => {
    const el = e.target.closest('.sync-col-input');
    if (!el) return;
    clearTimeout(debounce);
    debounce = setTimeout(() => { syncColFilter[el.dataset.scol] = el.value; syncPage = 1; renderSyncPage(); }, 250);
  });
  tr.addEventListener('change', (e) => {
    const el = e.target.closest('.sync-col-select');
    if (!el) return;
    syncColFilter[el.dataset.scol] = el.value || 'all'; // '' = Semua
    syncPage = 1; renderSyncPage();
  });
  tr.querySelector('#syncColResetBtn').addEventListener('click', () => {
    Object.assign(syncColFilter, { kode: '', desk: '', link: 'all', harga: 'all', sumber: 'all' });
    syncPage = 1; renderSyncPage();
  });
}
ensureSyncColFilterRow();

// Sinkronkan tampilan baris filter dengan state (dipanggil tiap render) + isi opsi
// Sumber dari data aktual. Opsi cuma dibangun ulang kalau daftar sumbernya berubah.
let syncSumberSig = '';
function syncSyncColFilterUi(){
  const row = document.querySelector('#syncTableBody') && document.querySelector('#syncTableBody').closest('table').querySelector('.sync-filter-row');
  if (!row) return;
  const sumbers = [...new Set(syncRows.map(r => String(r.source_sheet || '').trim()).filter(Boolean))].sort();
  const hasNone = syncRows.some(r => !String(r.source_sheet || '').trim());
  const sig = sumbers.join('|') + '#' + hasNone;
  const sel = row.querySelector('[data-scol="sumber"]');
  if (sig !== syncSumberSig) {
    syncSumberSig = sig;
    sel.innerHTML = '<option value="">Semua</option>'
      + sumbers.map(s => `<option value="${S.escapeHtml(s)}">${S.escapeHtml(s)}</option>`).join('')
      + (hasNone ? '<option value="__none__">(kosong)</option>' : '');
    // sumber yang dipilih sudah gak ada di data -> kembali ke Semua
    if (syncColFilter.sumber !== 'all' && ![...sel.options].some(o => o.value === syncColFilter.sumber)) syncColFilter.sumber = 'all';
  }
  const selVal = v => (v === 'all' ? '' : v); // state internal 'all' <-> option '' (Semua)
  sel.value = selVal(syncColFilter.sumber);
  row.querySelector('[data-scol="link"]').value = selVal(syncColFilter.link);
  row.querySelector('[data-scol="harga"]').value = selVal(syncColFilter.harga);
  // input teks cuma disentuh kalau beda (jangan ganggu kursor saat user lagi ngetik)
  const ik = row.querySelector('[data-scol="kode"]'), id = row.querySelector('[data-scol="desk"]');
  if (ik.value !== syncColFilter.kode) ik.value = syncColFilter.kode;
  if (id.value !== syncColFilter.desk) id.value = syncColFilter.desk;
  // Penanda visual: input/dropdown yang lagi dipakai + header kolomnya diberi warna aksen.
  row.querySelectorAll('[data-scol]').forEach(el => el.classList.toggle('is-active', el.value.trim() !== '' && el.value !== 'all'));
  const ths = row.closest('table').tHead.rows[0].cells;
  const colActive = [false, !!syncColFilter.kode.trim(), !!syncColFilter.desk.trim(), syncColFilter.link !== 'all',
    syncColFilter.harga !== 'all', syncColFilter.sumber !== 'all', false];
  colActive.forEach((on, i) => { if (ths[i]) ths[i].classList.toggle('sync-th-active', on); });
  const rb = row.querySelector('#syncColResetBtn');
  if (rb) rb.style.display = syncHasColFilter() ? '' : 'none';
}

async function renderSyncPage(){
  renderSyncFilters();
  const tbody = document.getElementById('syncTableBody');
  if (!tbody) return; // user udah pindah halaman selagi query jalan
  const list = getFilteredSyncRows();
  const total = list.length;
  const q = syncSearchQuery.trim();
  const filtered = !!q || syncStatusFilter !== 'all' || syncTipeFilter !== 'all' || syncHasColFilter();
  document.getElementById('syncCount').textContent = filtered
    ? `${total} dari ${syncRows.length} kode produk, sesuai filter`
    : `${syncRows.length} kode produk belum terdaftar`;
  const pagEl = document.getElementById('syncPagination');
  renderSyncActiveBar(total);
  // Tab "Siap": semua baris berstatus sama dan tanpa alasan, jadi kolom Status disembunyikan (lihat style.css).
  const tblEl = tbody.closest('table');
  if (tblEl) tblEl.classList.toggle('is-status-ok', syncStatusFilter === 'ok');

  if (!total) {
    tbody.innerHTML = filtered
      ? `<tr class="state-row"><td colspan="8"><div class="sync-empty-state"><b>Tidak ada yang cocok</b><span>Longgarkan filter atau ubah kata pencarian.</span><button type="button" class="btn btn-sm" data-saf="__all__"><i class="ti ti-filter-off"></i> Reset semua filter</button></div></td></tr>`
      : `<tr class="state-row"><td colspan="8"><div class="sync-empty-state"><b>Tidak ada yang menunggu</b><span>Semua kode dari sheet sudah terdaftar di database.</span></div></td></tr>`;
    renderPgBar(pagEl, { page: 1, pageSize: SYNC_PAGE_SIZE, total: 0, onPageChange: () => {} });
    return;
  }
  const totalPages = Math.max(1, Math.ceil(total / SYNC_PAGE_SIZE));
  if (syncPage > totalPages) syncPage = totalPages;
  if (syncPage < 1) syncPage = 1;
  const pageRows = list.slice((syncPage - 1) * SYNC_PAGE_SIZE, syncPage * SYNC_PAGE_SIZE);
  const pageAtRender = syncPage;

  // Lookup pendukung cuma untuk baris di halaman ini (bukan seluruh daftar).
  // Nama set untuk keterangan "dibutuhkan oleh set": prioritas nama_produk di
  // tabel produk (set sudah dibuat), lalu deskripsi dari baris sync (set baru
  // dari sheet), terakhir fallback ke kode.
  const nameByKode = new Map();
  syncRows.forEach(r => { if (r.deskripsi) nameByKode.set(r.kode_produk, r.deskripsi); });
  const setKodes = [...new Set(pageRows.flatMap(r => Array.isArray(r.dibutuhkan_oleh) ? r.dibutuhkan_oleh : []))];
  for (let i = 0; i < setKodes.length; i += 200) {
    const { data: setRows } = await S.sb.from('produk').select('kode_produk, nama_produk').in('kode_produk', setKodes.slice(i, i + 200));
    (setRows || []).forEach(p => { if (p.nama_produk) nameByKode.set(p.kode_produk, p.nama_produk); });
  }
  // Status komposisi tiap SET di halaman ini (1 query batch) -> dipakai buat penanda peringatan di baris.
  const komposisiKodes = pageRows.filter(r => r.is_set).flatMap(r => (Array.isArray(r.komposisi) ? r.komposisi : []).map(k => k?.kode_produk));
  const tipeMap = komposisiKodes.length ? await fetchProdukTipeMap(komposisiKodes) : null;
  if (pageAtRender !== syncPage || !document.getElementById('syncTableBody')) return; // user ganti halaman/pindah view selagi query jalan

  renderPgBar(pagEl, { page: syncPage, pageSize: SYNC_PAGE_SIZE, total, onPageChange: (p) => { syncPage = p; renderSyncPage(); } });
  tbody.innerHTML = '';
  pageRows.forEach(row => {
    const komposisiInfo = (row.is_set && tipeMap) ? summarizeKomposisi(row.komposisi, tipeMap) : null;
    const ev = evalSyncRow(row);
    const tr = document.createElement('tr');
    const picked = syncSelected.has(row.kode_produk);
    if (picked) tr.className = 'is-selected';
    const seen = row.last_seen_at ? new Date(row.last_seen_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) : '';
    tr.innerHTML = `
      <td class="c-chk"><input type="checkbox" class="sync-sel" aria-label="Pilih ${S.escapeHtml(row.kode_produk)}" ${ev.level === 'bad' ? 'disabled' : ''} ${picked ? 'checked' : ''}/></td>
      <td class="c-kode"><span class="sync-kode">${S.escapeHtml(row.kode_produk)}</span></td>
      <td class="c-desk" title="${S.escapeHtml(row.deskripsi || '')}">
        <div class="sync-desc">${row.deskripsi ? S.escapeHtml(row.deskripsi) : '<span class="sync-empty">(tanpa deskripsi)</span>'}</div>
        ${syncPayloadHtml(row)}${syncNoteHtml(row, nameByKode, komposisiInfo)}
      </td>
      <td class="c-link">${syncLinkHtml(row.link)}</td>
      <td class="c-harga num">${syncHargaOf(row) != null ? Number(syncHargaOf(row)).toLocaleString('id-ID') : '<span class="sync-empty">—</span>'}</td>
      <td class="c-sumber">${S.escapeHtml(row.source_sheet || '—')}${seen ? `<div class="sync-seen">Terlihat ${seen}</div>` : ''}</td>
      <td class="c-status">${syncStatusHtml(ev)}</td>
      <td class="c-aksi"><button type="button" class="btn btn-sm sync-add-btn" aria-label="Tambah ${S.escapeHtml(row.kode_produk)}"><i class="ti ti-plus"></i> Tambah</button></td>
    `;
    tr.querySelector('.sync-sel').addEventListener('change', (e) => {
      if (e.target.checked) syncSelected.add(row.kode_produk); else syncSelected.delete(row.kode_produk);
      tr.classList.toggle('is-selected', e.target.checked);
      updateSyncBulkBar();
    });
    const btn = tr.querySelector('.sync-add-btn');
    btn.addEventListener('click', async () => {
      // Guard baris basi: produk bisa saja sudah dibuat (jalur lain / tab lain) sejak daftar dimuat.
      // Kalau sudah ada, jangan buka form Tambah (bakal bentrok kode ganda): buang barisnya dan muat ulang
      // (loadSyncUnmatched sekalian membackfill harga dan membersihkan catatan sync-nya).
      btn.disabled = true;
      let sudahAda = false;
      try {
        const { data: ex, error: exErr } = await S.sb.from('produk').select('id').eq('kode_produk', row.kode_produk).limit(1);
        sudahAda = !exErr && !!(ex && ex.length);
      } catch (e) { /* gagal cek: lanjut seperti biasa, DB tetap menolak kode ganda */ }
      finally { btn.disabled = false; }
      if (sudahAda) {
        showToast(`${row.kode_produk} sudah ada di database`, 'warning', { detail: 'Daftar sync disegarkan.' });
        dropSyncRow(row.kode_produk);
        loadSyncUnmatched();
        return;
      }
      // SET dikenali dari tipe_hint / sheet SET FIX (V6, ADLER, ...), atau dari kode_set di RINCIAN SET.
      const isSet = isSyncSet(row);
      if (isSet) {
        btn.disabled = true;
        try { if (!await confirmSetKomposisi(row)) return; }
        finally { btn.disabled = false; }
      }
      S.openAdd({
        kode_produk: row.kode_produk,
        link_v6: row.link,
        nama_produk: row.deskripsi,
        tipe: isSet ? 'SET' : (row.tipe_hint || undefined),
        kode_asli: (row.payload && row.payload.kode_asli) || undefined,
        brand: syncBrandOf(row) || undefined,
        spesifikasi: (row.payload && row.payload.spesifikasi) || undefined,
      });
    });
    tbody.appendChild(tr);
  });

  updateSyncBulkBar();
}

// Buang satu kode dari daftar Sync di memori lalu render ulang. Dipanggil index.js begitu produk baru
// berhasil disimpan (tab Sync tidak di-refetch saat modal ditutup, jadi tanpa ini baris yang barusan
// ditambahkan tetap tampil dengan tombol Tambah sampai tab dibuka ulang).
function dropSyncRow(kode){
  if (!kode) return;
  syncSelected.delete(kode);
  const before = syncRows.length;
  syncRows = syncRows.filter(r => r.kode_produk !== kode);
  if (syncRows.length !== before) renderSyncPage();
}

// Sumber data tab Sync. Dipanggil tiap tab dibuka (refetch penuh, halaman aktif dipertahankan
// dan di-clamp kalau daftar menyusut). Ganti halaman cuma render ulang dari syncRows, tanpa refetch.
async function loadSyncUnmatched(){
  const tbody = document.getElementById('syncTableBody');
  if (!tbody) return;
  const { data: rawData, error } = await fetchAllSyncRows();
  if (error) {
    tbody.innerHTML = `<tr class="state-row"><td colspan="8"><div class="sync-empty-state"><b>Gagal memuat daftar sync</b><span>${S.escapeHtml(pesanError(error))}</span><button type="button" class="btn btn-sm" data-saf="__reload__"><i class="ti ti-refresh"></i> Coba lagi</button></div></td></tr>`;
    document.getElementById('syncCount').textContent = 'Gagal memuat';
    renderPgBar(document.getElementById('syncPagination'), { page: 1, pageSize: SYNC_PAGE_SIZE, total: 0, onPageChange: () => {} });
    return;
  }

  // FIX: sebelumnya row di sini cuma ilang kalau edge function sync-sheet
  // sempet jalan ulang (lewat poll Apps Script) dan nemuin kode_produk-nya
  // udah ada -- jadi kalau produknya ditambah manual dari sini (atau dari
  // mana pun), row-nya nyangkut terus sampe poll berikutnya. Sekarang
  // di-double-check langsung ke tabel produk tiap kali tab ini dimuat: kode
  // yang udah punya baris di produk dianggap SUDAH sync, di-filter dari
  // tampilan, dan row-nya dihapus dari sync_unmatched_produk (fire-and-forget,
  // gak nunda render) biar gak keperiksa lagi ke depannya.
  // Di-chunk 200 kode per query biar URL .in() gak kepanjangan kalau daftar sync besar.
  let data = rawData || [];
  if (data.length) {
    const sudahAdaSet = new Set();
    // PERF: cek keberadaan per-chunk dijalankan paralel (dulu berurutan).
    const cekJobs = [];
    for (let i = 0; i < data.length; i += 200) {
      const chunk = data.slice(i, i + 200).map(r => r.kode_produk);
      cekJobs.push(S.sb.from('produk').select('kode_produk').in('kode_produk', chunk));
    }
    const cekRes = await Promise.all(cekJobs);
    const cekOk = !cekRes.some(r => r.error);
    if (cekOk) cekRes.forEach(r => (r.data || []).forEach(p => sudahAdaSet.add(p.kode_produk)));
    else {
      // Dulu gagal diam-diam: daftar tampil lengkap termasuk produk yang sudah ada. Sekarang diberi tahu.
      const msg = (cekRes.find(r => r.error) || {}).error?.message || 'unknown';
      console.warn('Cek produk di tab Sync gagal:', msg);
      showToast('Daftar sync belum dicek ke tabel produk', 'warning', { detail: 'Baris yang produknya sudah ada bisa masih tampil. Klik Muat ulang.' });
    }
    if (cekOk && sudahAdaSet.size) {
      const sudahAdaRows = data.filter(r => sudahAdaSet.has(r.kode_produk));
      data = data.filter(r => !sudahAdaSet.has(r.kode_produk));
      // Sebelum baris sync dibuang: pastikan harga E-KAT dari sheet sudah masuk produk_harga
      // (produk bisa dibuat dari jalur lain). Yang gagal ditulis DIBIARKAN di sync_unmatched_produk
      // supaya dicoba lagi saat tab dibuka berikutnya, bukan hilang diam-diam.
      const hr = await tulisHargaDariSync(sudahAdaRows);
      if (hr.written) showToast(`${hr.written} harga disinkronkan ke produk yang ada`);
      const del = Array.from(sudahAdaSet).filter(k => !hr.failed.has(k));
      for (let i = 0; i < del.length; i += 200) {
        S.sb.from('sync_unmatched_produk').delete().in('kode_produk', del.slice(i, i + 200))
          .then(({ error: delErr }) => { if (delErr) console.warn('Gagal bersihin sync_unmatched_produk:', delErr.message); });
      }
    }
  }

  syncRows = data;
  await renderSyncPage();
}

  // Diakses dari switchView()/index.js (tab KFA & Sinkronisasi) dan dari
  // tombol "Lompat ke KFA" di modal edit produk (baris jumpToKfaLink).
  S.loadKfa = loadKfa;
  S.refreshKfaFilterCounts = refreshKfaFilterCounts;
  S.loadSyncUnmatched = loadSyncUnmatched;
  S.dropSyncRow = dropSyncRow;
  S.jumpToKfaSearch = function jumpToKfaSearch(query) {
    kfaSearchQuery = query;
    loadKfa(1);
  };
}