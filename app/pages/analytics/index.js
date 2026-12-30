// app/pages/analytics/index.js : modul "Analytics & Trends" (Fase 1).
// Halaman tunggal, HANYA MEMBACA: semua data lewat RPC get_analytics_* (shared/api.js apiRpc), tanpa query ke tabel mentah.
// Susunan: TAB (satu bagian terlihat per waktu), urutan: Demand, Miss (+ kandidat), Dampak harga, Diminta vs dipesan, Kesiapan data.
// Angka dihitung berkala di DB (materialized view); tombol "Hitung ulang" memaksa refresh.
// Tab dimuat saat pertama dibuka; tabel dipotong per halaman (15 baris). Satu RPC gagal tidak menjatuhkan panel lain.
// Respons telat dibuang lewat mountSeq.
// Event: satu set listener delegasi di container (data-action / data-nav), tanpa handler inline dan tanpa fungsi di window.*.
// Logika murni (format, filter, TSV, kuadran, what-if) ada di logic.js dan dites; normalisasi teks/keluarga/sebab hidup di SQL.

import { ANALYTICS_MARKUP } from './markup.js';
import { apiRpc } from '../../../shared/api.js';
import { writeTableXlsx } from '../../../shared/exports/tabel-xlsx.js';
import * as L from './logic.js';

const VENDOR_CHAIN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  '/shared/supabase-client.js',
  '/shared/auth-session.js',
];
const SHARED_LINKS = [
  { id: 'shared-google-fonts', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400&display=swap' },
  { id: 'shared-tabler-icons', href: 'https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.31.0/dist/tabler-icons.min.css' },
  { id: 'shared-pnm-universal-css', href: '/pnm-universal.css?v=20260813b' },
];
// Sama dengan crud-produk/index.js (versi + SRI dipin): dimuat malas, hanya saat klik Export Excel.
const XLSX_SRC = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
const XLSX_SRI = 'sha384-OUW9euuUyxyHcAhTqbhI+Iyb8LMssXt/cpz0yXhs9UWG2/R/uaWdakx/4cfww7Vb';

function loadScript(src, sri) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    if (sri) { s.integrity = sri; s.crossOrigin = 'anonymous'; }
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Gagal memuat ' + src));
    document.head.appendChild(s);
  });
}
let vendorReady = null;
function ensureVendorScripts() {
  if (window.PNMAuth && window.pnmSupabase) return Promise.resolve();
  if (!vendorReady) vendorReady = VENDOR_CHAIN.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve());
  return vendorReady;
}
let xlsxReady = null;
function ensureXlsx() {
  if (window.XLSX) return Promise.resolve();
  if (!xlsxReady) xlsxReady = loadScript(XLSX_SRC, XLSX_SRI).catch((e) => { xlsxReady = null; throw e; });
  return xlsxReady;
}
function loadLink(id, href) {
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = id; link.rel = 'stylesheet'; link.href = href;
    link.onload = () => resolve(); link.onerror = () => resolve();
    document.head.appendChild(link);
  });
}
function ensureStyle() {
  return Promise.all([
    ...SHARED_LINKS.map(({ id, href }) => loadLink(id, href)),
    loadLink('page-analytics-style', new URL('./style.css', import.meta.url).href),
  ]);
}

// ── State modul (di-reset tiap mount) ──────────────────────────────────────────────────
let mountedContainer = null;
let mountSeq = 0;
let clickHandler = null;
let keyHandler = null;
const ctrls = {};          // AbortController per kunci permintaan
let S = null;
const TBL = {};            // id tabel -> { cols, rows, meta } (untuk Salin TSV / Export Excel)

function freshState() {
  let f = null;
  try { f = sessionStorage.getItem(L.FILTER_KEY); } catch (e) { /* storage ditolak: pakai bawaan */ }
  let tab = null;
  try { tab = sessionStorage.getItem(L.TAB_KEY); } catch (e) { /* storage ditolak: mulai dari tab pertama */ }
  return {
    filter: L.parseFilter(f),
    page: {}, loaded: {},
    status: null, kesiapan: null, demand: null, miss: null, kandidat: null, dvd: null, dampak: null,
    ui: { tab: L.normalizeTab(tab), missView: 'sebab', sebab: '', kanal: '', periodeSama: false, kuadran: '', kode: '', harga: '', dampakBusy: false,
          drill: { demand: null, miss: null, dvd: null } },
    sort: {},
  };
}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function toast(msg, type) {
  if (window.PNMToast) { window.PNMToast.show(msg, type); return; }
  loadScript('/shared/toast.js').then(() => window.PNMToast && window.PNMToast.show(msg, type)).catch(() => {});
}

// ── RPC ────────────────────────────────────────────────────────────────────────────────
async function rpc(key, fn, params, timeout) {
  if (ctrls[key]) ctrls[key].abort();
  const ctrl = new AbortController();
  ctrls[key] = ctrl;
  const r = await apiRpc(fn, params || {}, {
    signal: ctrl.signal,
    timeout,
    token: () => window.PNMAuth.getAccessToken(),
    onUnauthorized: () => window.PNMAuth.logout(),
  });
  if (!r.ok) {
    const e = new Error((r.body && (r.body.message || r.body.error_description)) || `RPC ${fn} gagal (HTTP ${r.status})`);
    e.status = r.status; e.code = r.body && r.body.code;
    throw e;
  }
  return r.body;
}
function pesanError(e) {
  if (e && (e.status === 403 || e.code === '42501' || /forbidden/i.test(e.message || ''))) return 'Akun ini belum diizinkan membuka data ini.';
  if (e && (e.code === 'PGRST202' || e.status === 404)) return 'Fungsi belum ada di database. Jalankan supabase/20261130_analytics.sql dulu.';
  if (e && e.code === 'TIMEOUT') return 'Terlalu lama menunggu server. Coba lagi.';
  return (e && e.message) || 'Gagal memuat.';
}
const abortError = (e) => e && e.name === 'AbortError';
function showErr(panel, e) {
  const b = $(`an-${panel}-body`);
  if (b) b.innerHTML = `<div class="an-err"><span>${esc(pesanError(e))}</span><button type="button" class="an-btn" data-action="retry" data-panel="${esc(panel)}">Coba lagi</button></div>`;
}
const params = () => L.filterToParams(S.filter);

// ── Tabel generik (urut per kolom, Salin TSV, Export Excel) ───────────────────────────────
// cols: [{ key, label, fmt?:'int'|'rp'|'text', num?:bool, render?:(row)=>html (sudah di-escape), w? }]
function sel(id) { return S.sort[id]; }
function tampil(c, r) {
  const v = r[c.key];
  return c.fmt === 'int' ? L.fmtInt(v) : c.fmt === 'rp' ? L.fmtRp(v) : (v == null || v === '' ? '—' : String(v));
}
function tabel(id, cols, rows, opt = {}) {
  const st = sel(id);
  const data = st ? L.sortRows(rows, st.key, st.dir) : rows;
  TBL[id] = { cols, rows: data, meta: opt.meta || { sheet: id, title: id, file: id } };   // Salin/Export = SEMUA baris, bukan hanya halaman ini
  const pg = L.paginate(data, S.page[id], opt.ukuran);
  S.page[id] = pg.page;
  const head = cols.map((c) => `<th class="${c.num ? 'r' : ''}"><button type="button" data-action="sort" data-tbl="${esc(id)}" data-key="${esc(c.key)}">${esc(c.label)}${st && st.key === c.key ? (st.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
  const body = pg.rows.map((r) => `<tr${opt.rowAttrs ? ' ' + opt.rowAttrs(r) : ''}>${cols.map((c) => `<td class="${c.num ? 'r' : ''}">${c.render ? c.render(r) : esc(tampil(c, r))}</td>`).join('')}</tr>`).join('');
  const tools = opt.tanpaAlat ? '' : `<div class="an-tools"><button type="button" class="an-btn" data-action="copy-tsv" data-tbl="${esc(id)}" title="Menyalin semua ${data.length} baris"><i class="ti ti-copy"></i> Salin TSV</button><button type="button" class="an-btn" data-action="export-xlsx" data-tbl="${esc(id)}" title="Mengekspor semua ${data.length} baris"><i class="ti ti-file-spreadsheet"></i> Export Excel</button></div>`;
  const pager = pg.total === 0 ? '' : `<div class="an-pager"><span>${L.fmtInt(pg.dari)}–${L.fmtInt(pg.sampai)} dari ${L.fmtInt(pg.total)} baris</span>${pg.pages > 1 ? `<span class="an-pager-nav"><button type="button" class="an-btn" data-action="page" data-tbl="${esc(id)}" data-dir="-1"${pg.page <= 1 ? ' disabled' : ''}>‹ Sebelumnya</button><span>Hal. ${pg.page} / ${pg.pages}</span><button type="button" class="an-btn" data-action="page" data-tbl="${esc(id)}" data-dir="1"${pg.page >= pg.pages ? ' disabled' : ''}>Berikutnya ›</button></span>` : ''}</div>`;
  return `${tools}<div class="an-tablewrap"><table class="an-t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${pager}`;
}
const tag = (txt, kelas = '') => `<span class="an-tag ${kelas}">${esc(txt)}</span>`;
const stat = (label, nilai, kecil, kelas = '') => `<div class="an-stat ${kelas}"><dt>${esc(label)}</dt><dd>${nilai}${kecil ? `<small>${esc(kecil)}</small>` : ''}</dd></div>`;
const rentang = (a, b) => `${L.fmtTanggal(a)} – ${L.fmtTanggal(b)}`;

// ── Filter global ──────────────────────────────────────────────────────────────────────
function renderFilter() {
  const seg = (aksi, opsi, aktif) => `<span class="an-seg">${opsi.map(([v, t]) => `<button type="button" data-action="${aksi}" data-val="${esc(v)}" aria-pressed="${aktif === v}">${esc(t)}</button>`).join('')}</span>`;
  $('an-filter').innerHTML =
    `<span><span class="an-lbl">Periode</span>${seg('periode', [['30', '30 hari'], ['90', '90 hari'], ['semua', 'Semua']], S.filter.periode)}</span>` +
    `<span><span class="an-lbl">Konteks</span>${seg('konteks', [['', 'Semua'], ['SET', 'SET'], ['INSTRUMENT', 'Instrumen'], ['UNIT', 'Unit']], S.filter.konteks)}</span>`;
}
function renderTabs() {
  $('an-tabs').innerHTML = L.TABS.map((t) => `<button type="button" role="tab" class="an-tab" id="an-tab-${t.id}" data-action="tab" data-tab="${t.id}" aria-selected="${t.id === S.ui.tab}" aria-controls="an-${t.id}" tabindex="${t.id === S.ui.tab ? 0 : -1}">${esc(t.label)}</button>`).join('');
  const aktif = L.TABS.find((t) => t.id === S.ui.tab);
  $('an-filter').hidden = !(aktif && aktif.pakaiFilter);      // filter hanya muncul di tab yang memakainya
}
const BUSY = '<div class="an-busy">Memuat…</div>';
const PANEL_LOADERS = { kesiapan: ['kesiapan'], demand: ['demand'], miss: ['miss'], dvd: ['dvd'], dampak: [] };
function ensureTab(tab) {
  if (S.loaded[tab]) return;
  S.loaded[tab] = true;
  (PANEL_LOADERS[tab] || []).forEach((k) => { const b = $(`an-${k}-body`); if (b) b.innerHTML = BUSY; LOADERS[k](); });
}
function showTab(tab) {
  S.ui.tab = L.normalizeTab(tab);
  try { sessionStorage.setItem(L.TAB_KEY, S.ui.tab); } catch (e) { /* storage ditolak: tab hanya hidup di halaman */ }
  renderTabs();
  L.TABS.forEach((t) => { const el = $(`an-${t.id}`); if (el) el.hidden = t.id !== S.ui.tab; });
  ensureTab(S.ui.tab);
}

// ══ 1. Kesiapan data ═══════════════════════════════════════════════════════════════════
function renderKesiapan() {
  const b = $('an-kesiapan-body'); const d = S.kesiapan;
  if (!b || !d) return;
  const k = {}; (d.per_kelas || []).forEach((x) => { k[x.kelas] = x; });
  const n = (x) => (x ? x.n_item : 0);
  const miss = k.miss || { n_item: 0, n_ber_log: 0 };
  const sumber = (d.keluarga_sumber || []).map((x) => `${L.LABEL_SUMBER[x.sumber] || x.sumber} ${L.fmtInt(x.n_item)}`).join(' · ');
  const bulan = (d.belum_diproses_per_bulan || []).map((x) => `${L.fmtBulan(x.bulan)}: ${L.fmtInt(x.n_item)}`).join(' · ');
  const ord = (d.order_status_kelas || []).map((x) => `${x.kelas} ${L.fmtInt(x.n_baris)}`).join(' · ');
  const cakupanMiss = miss.n_item ? miss.n_ber_log / miss.n_item : 1;
  b.innerHTML =
    `<h3 class="an-sub2">Permintaan</h3>` +
    `<dl class="an-stats">` +
      stat('Item permintaan', L.fmtInt(d.n_item), `${L.fmtInt(d.n_permintaan)} permintaan · ${L.fmtInt(d.n_rs)} RS · ${rentang(d.tanggal_min, d.tanggal_max)}`) +
      stat('Terpenuhi', L.fmtInt(n(k.terpenuhi))) +
      stat('Miss', L.fmtInt(n(k.miss)), 'TIDAK_TERPENUHI, atau PENDING di sesi yang sudah selesai') +
      stat('Belum diproses', L.fmtInt(n(k.belum_diproses)), 'PENDING lainnya; bukan miss', 'an-muted') +
    `</dl>` +
    `<h3 class="an-sub2">Kelengkapan data</h3>` +
    `<dl class="an-stats">` +
      stat('Miss yang punya log sebab', `${L.fmtInt(miss.n_ber_log)} <small style="display:inline">dari ${L.fmtInt(miss.n_item)} (${L.fmtPersen(miss.n_ber_log, miss.n_item)})</small>`, `Log automatch baru ada sejak ${L.fmtTanggal(d.log_mulai)}`) +
      stat('Pagu terisi', L.fmtInt(d.pagu_terisi), `${L.fmtPersen(d.pagu_terisi, d.n_item)} item; tidak dijadikan sumber nilai`) +
      stat('Konteks kosong', L.fmtInt(d.konteks_kosong), `${L.fmtPersen(d.konteks_kosong, d.n_item)} item`) +
      stat('Qty tidak tertulis', L.fmtInt(d.qty_tidak_tertulis), 'dihitung 1') +
    `</dl>` +
    `<h3 class="an-sub2">Hasil konversi</h3>` +
    `<dl class="an-stats">` +
      stat('Hasil order terisi', L.fmtInt(d.sesi_hasil_order_terisi), `dari ${L.fmtInt(d.sesi_total)} sesi konversi (${L.fmtPersen(d.sesi_hasil_order_terisi, d.sesi_total)})`) +
      stat('Sesi dengan klik e-Kat', L.fmtInt(d.sesi_klik_ekat_terisi), `dari ${L.fmtInt(d.sesi_total)} sesi`) +
    `</dl>` +
    (cakupanMiss < 0.5 ? `<div class="an-warn">Sebab miss lama tidak bisa dipulihkan: hanya ${L.fmtPersen(miss.n_ber_log, miss.n_item)} miss yang punya log, jadi bucket “Tanpa log” akan mendominasi. Cakupan membaik sendiri untuk miss baru.</div>` : '') +
    `<h3 class="an-sub2">Catatan</h3>` +
    `<p class="an-info"><b>Asal keluarga barang:</b> ${esc(sumber || '—')}. Keluarga dari teks lebih rawan pecah ejaan.</p>` +
    `<p class="an-info"><b>Belum diproses per bulan:</b> ${esc(bulan || '—')}. Yang menumpuk di bulan berjalan umumnya pekerjaan yang sedang jalan, bukan yang ditinggalkan.</p>` +
    `<p class="an-info"><b>Order aktif</b> (${rentang(d.order_tanggal_min, d.order_tanggal_max)}), menurut status: ${esc(ord || '—')}. Tafsir status order masih perkiraan sampai dikonfirmasi.</p>`;
}

// ══ 2. Demand ══════════════════════════════════════════════════════════════════════════
function renderDemand() {
  const b = $('an-demand-body'); const rows = S.demand;
  if (!b || !rows) return;
  if (!rows.length) { b.innerHTML = '<div class="an-empty">Tidak ada permintaan pada filter ini.</div>'; return; }
  const top = rows.slice(0, 10);
  const maks = Math.max(1, ...top.map((r) => num0(r.n_rs)));
  const bars = top.map((r) => `<li data-action="demand-drill" data-keluarga="${esc(r.keluarga)}" title="Klik untuk tren bulanan dan item aslinya"><span class="an-key">${esc(r.keluarga)}</span><span class="tr"><i style="width:${L.lebarBar(r.n_rs, maks)}%"></i></span><span class="v">${L.fmtInt(r.n_rs)} RS</span></li>`).join('');
  const cols = [
    { key: 'keluarga', label: 'Keluarga barang', render: (r) => `<span class="an-key">${esc(r.keluarga)}</span>` },
    { key: 'n_rs', label: 'RS meminta', fmt: 'int', num: true },
    { key: 'n_permintaan', label: 'Permintaan', fmt: 'int', num: true },
    { key: 'qty', label: 'Qty', fmt: 'int', num: true },
    { key: 'n_terpenuhi', label: 'Terpenuhi', fmt: 'int', num: true },
    { key: 'n_miss', label: 'Miss', fmt: 'int', num: true },
    { key: 'n_belum_diproses', label: 'Belum diproses', fmt: 'int', num: true },
  ];
  b.innerHTML =
    `<h3 class="an-sub2">10 teratas menurut jumlah RS</h3>` +
    `<ul class="an-bars an-bars-klik">${bars}</ul>` +
    `<h3 class="an-sub2">Semua keluarga (${L.fmtInt(rows.length)})</h3>` +
    tabel('demand', cols, rows, { rowAttrs: (r) => `data-action="demand-drill" data-keluarga="${esc(r.keluarga)}" title="Klik untuk tren bulanan dan item aslinya"`, meta: { sheet: 'Demand', title: 'Demand per keluarga barang', file: 'analytics-demand' } }) +
    `<p class="an-info">Klik batang atau baris untuk melihat tren per bulan dan item permintaannya. Sudah ada di Dashboard: “Kebutuhan customer ke SKU”, top distributor, forecast stok, leaderboard sales. <a href="/dashboard" data-nav="/dashboard">Buka Dashboard</a></p>` +
    drillBox('demand', S.ui.drill.demand);
}
const num0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Grafik batang tren bulanan satu keluarga (nilai tertulis di atas batang, bulan di bawah). Angka mentah, bukan proyeksi.
function trenChart(keluarga) {
  const row = (S.demand || []).find((r) => r.keluarga === keluarga);
  if (!row) return '';
  const bulan = L.daftarBulan(S.demand);
  const bars = L.trenBars(row.tren, bulan, 'n_rs');
  return `<div class="an-tren" role="img" aria-label="Jumlah RS yang meminta ${esc(keluarga)} per bulan">${bars.map((x) => `<div class="c"><span class="n">${x.nilai}</span><span class="b" style="height:${Math.round(x.tinggi * 0.8)}px"></span><span class="m">${esc(L.fmtBulan(x.bulan))}</span></div>`).join('')}</div>` +
    `<p class="an-info">Jumlah RS yang meminta barang ini tiap bulan. Bulan terakhir bisa belum penuh.</p>`;
}

// Kotak drill-down item permintaan (dipakai tab Demand dan Miss).
function drillBox(slot, d) {
  if (!d) return '';
  const judul = d.loading ? 'Memuat item…' : `${esc(d.label)} · ${L.fmtInt((d.rows || []).length)} item${(d.rows || []).length >= 200 ? ' (200 terbaru)' : ''}`;
  let isi = '';
  if (d.err) isi = `<div class="an-err">${esc(d.err)}</div>`;
  else if (!d.loading) {
    const cols = [
      { key: 'tanggal', label: 'Tanggal', render: (r) => esc(L.fmtTanggal(r.tanggal)) },
      { key: 'nama_rs', label: 'RS' }, { key: 'pic_sales', label: 'Sales' }, { key: 'raw_text', label: 'Teks permintaan' },
      { key: 'qty', label: 'Qty', fmt: 'int', num: true },
      { key: 'kelas', label: 'Kelas', render: (r) => tag(L.LABEL_KELAS[r.kelas] || r.kelas) },
      { key: 'sebab', label: 'Sebab', render: (r) => tag(L.labelSebab(r.sebab)) },
    ];
    isi = tabel(`${slot}-drill`, cols, d.rows || [], { ukuran: 10, meta: { sheet: 'Item', title: `Item permintaan: ${d.label}`, file: 'analytics-item' } });
  }
  const tren = slot === 'demand' && d.keluarga ? trenChart(d.keluarga) : '';
  return `<div class="an-drill" id="an-drill-${slot}"><div class="an-drill-h"><span>${judul}</span><button type="button" class="an-btn" data-action="drill-close" data-slot="${slot}">Tutup</button></div>${tren}${isi}</div>`;
}

// ══ 3. Miss per sebab (+ kandidat) ═════════════════════════════════════════════════════
function renderMiss() {
  const b = $('an-miss-body'); const m = S.miss;
  if (!b || !m) return;
  const kls = {}; (m.per_kelas || []).forEach((x) => { kls[x.kelas] = x; });
  const miss = kls.miss || { n_item: 0, qty: 0 }; const bd = kls.belum_diproses || { n_item: 0, qty: 0 };
  const sb = {}; (m.per_sebab || []).forEach((x) => { sb[x.sebab] = x; });
  const urut = L.URUT_SEBAB.filter((s) => sb[s]).concat(Object.keys(sb).filter((s) => !L.URUT_SEBAB.includes(s)));
  const maks = Math.max(1, ...urut.map((s) => sb[s].n_item));
  const bars = urut.map((s) => `<li class="${s === 'tanpa_log' ? 'dim' : ''}"><span>${(s === 'kamus' || s === 'katalog') ? tag('bisa ditindak', 'hi') + ' ' : ''}${esc(L.labelSebab(s))}</span><span class="tr"><i style="width:${L.lebarBar(sb[s].n_item, maks)}%"></i></span><span class="v">${L.fmtInt(sb[s].n_item)} item</span></li>`).join('');
  const rowsAll = (m.baris || []).filter((r) => !S.ui.sebab || r.sebab === S.ui.sebab);
  const cols = [
    { key: 'sebab_label', label: 'Sebab', render: (r) => tag(r.sebab_label, r.sebab === 'kamus' || r.sebab === 'katalog' ? 'hi' : '') },
    { key: 'keluarga', label: 'Keluarga barang', render: (r) => `<span class="an-key">${esc(r.keluarga)}</span>` },
    { key: 'n_item', label: 'Item', fmt: 'int', num: true }, { key: 'n_rs', label: 'RS', fmt: 'int', num: true }, { key: 'qty', label: 'Qty', fmt: 'int', num: true },
  ];
  const chips = [['', 'Semua sebab']].concat(urut.map((s) => [s, L.labelSebab(s)])).map(([v, t]) => `<button type="button" class="an-chip" data-action="miss-sebab" data-val="${esc(v)}" aria-pressed="${S.ui.sebab === v}">${esc(t)}</button>`).join('');
  const logMulai = S.status && S.status.log_mulai;
  const lihat = S.ui.missView === 'kandidat' ? 'kandidat' : 'sebab';
  const toggle = `<div class="an-seg an-seg-blok" role="group" aria-label="Tampilan miss"><button type="button" data-action="miss-view" data-val="sebab" aria-pressed="${lihat === 'sebab'}">Per sebab</button><button type="button" data-action="miss-view" data-val="kandidat" aria-pressed="${lihat === 'kandidat'}">Kandidat miss (indikasi)</button></div>`;
  const perSebab =
    (urut.length ? `<ul class="an-bars">${bars}</ul>` : '<div class="an-empty">Tidak ada miss pada filter ini.</div>') +
    (sb.tanpa_log ? `<div class="an-warn">“Tanpa log” ${L.fmtPersen(sb.tanpa_log.n_item, miss.n_item)} dari miss: log automatch baru ada sejak ${esc(L.fmtTanggal(logMulai))}, jadi sebab miss sebelum itu tidak bisa dipulihkan. Ini bukan data hilang di layar.</div>` : '') +
    (sb.lain_brand ? `<p class="an-info">“Ada di brand lain” bukan miss sungguhan bagi sales (ada alternatif brand); jangan dijumlahkan ke “tidak bisa dipenuhi”.</p>` : '') +
    (urut.length ? `<div class="an-chips" role="group" aria-label="Saring sebab">${chips}</div>` +
      tabel('miss', cols, rowsAll.map((r) => ({ ...r, sebab_label: L.labelSebab(r.sebab) })), { rowAttrs: (r) => `data-action="miss-drill" data-sebab="${esc(r.sebab)}" data-keluarga="${esc(r.keluarga)}" title="Klik untuk melihat item asli"`, meta: { sheet: 'Miss', title: 'Miss per sebab × keluarga', file: 'analytics-miss' } }) : '') +
    drillBox('miss', S.ui.drill.miss);
  b.innerHTML =
    `<dl class="an-stats">${stat('Miss', L.fmtInt(miss.n_item), `item · qty ${L.fmtInt(miss.qty)}`)}${stat('Belum diproses (terpisah)', L.fmtInt(bd.n_item), `item · qty ${L.fmtInt(bd.qty)}; bukan miss`, 'an-muted')}</dl>` +
    toggle + (lihat === 'sebab' ? perSebab : renderKandidat());
}
function renderKandidat() {
  const kd = S.kandidat;
  if (!kd) return '';
  const rows = (kd.baris || []).map((r) => ({ ...r, sebab_label: L.labelSebab(r.sebab) }));
  const cols = [
    { key: 'sebab_label', label: 'Sebab', render: (r) => tag(r.sebab_label, 'hi') },
    { key: 'keluarga', label: 'Keluarga barang', render: (r) => `<span class="an-key">${esc(r.keluarga)}</span>` },
    { key: 'contoh', label: 'Contoh teks' },
    { key: 'n_item', label: 'Item', fmt: 'int', num: true }, { key: 'n_rs', label: 'RS', fmt: 'int', num: true },
    { key: 'aksi', label: '', render: (r) => r.sebab === 'kamus'
      ? `<a class="an-btn" href="${L.LINK_KAMUS}" data-nav="${L.LINK_KAMUS}">Tambah alias</a>`
      : `<a class="an-btn" href="${L.LINK_KATALOG}" data-nav="${L.LINK_KATALOG}">Cari di katalog</a>` },
  ];
  return `<p class="an-info">Dari ${L.fmtInt(kd.total_ber_log)} item belum diproses yang sudah punya log. Ini <b>indikasi</b>, belum miss: perbaiki kamus atau katalog, lalu proses ulang. Halaman ini tidak menulis apa pun.</p>` +
    (rows.length ? tabel('kandidat', cols, rows, { ukuran: 10, meta: { sheet: 'Kandidat', title: 'Kandidat miss (indikasi)', file: 'analytics-kandidat' } }) : '<div class="an-empty">Tidak ada kandidat pada filter ini.</div>');
}

// ══ 4. Dampak harga ════════════════════════════════════════════════════════════════════
function renderDampakShell() {
  const b = $('an-dampak-body');
  if (!b) return;
  b.innerHTML =
    `<div class="an-form">` +
      `<label>Kode produk (boleh banyak, pisah koma) atau potongan nama<input id="an-dampak-kode" type="text" autocomplete="off" spellcheck="false" placeholder="mis. RB999-KE921-B99-U182, laparotomy" value="${esc(S.ui.kode)}"></label>` +
      `<label>Harga baru (what-if, tidak disimpan)<input id="an-dampak-harga" class="s" type="text" inputmode="decimal" autocomplete="off" placeholder="opsional, mis. 110.000.000" value="${esc(S.ui.harga)}"></label>` +
      `<button type="button" class="an-btn an-btn-p" data-action="dampak-cari"><i class="ti ti-search"></i> Cari konversi terdampak</button>` +
    `</div><div id="an-dampak-hasil"></div>`;
  renderDampakHasil();
}
function renderDampakHasil() {
  const h = $('an-dampak-hasil');
  if (!h) return;
  if (S.ui.dampakBusy) { h.innerHTML = '<div class="an-busy">Mencari…</div>'; return; }
  const d = S.dampak;
  if (!d) { h.innerHTML = '<div class="an-info">Ketik kode atau nama produk. “Terdampak” berarti pernah dikonversi dengan produk itu (semua sesi sudah selesai), bukan sedang dikerjakan.</div>'; return; }
  if (d.err) { h.innerHTML = `<div class="an-err">${esc(d.err)}</div>`; return; }
  if (!d.n_baris) { h.innerHTML = '<div class="an-empty">Tidak ada konversi yang memuat produk itu.</div>'; return; }
  const adaHarga = d.harga_baru != null;
  const colsP = [
    { key: 'kode_produk', label: 'Kode' }, { key: 'nama_produk', label: 'Produk' },
    { key: 'n_sesi', label: 'Sesi', fmt: 'int', num: true }, { key: 'qty', label: 'Qty', fmt: 'int', num: true },
    { key: 'harga_ekat_sekarang', label: 'Harga e-Kat sekarang', fmt: 'rp', num: true },
    { key: 'kode_tidak_ada_di_produk', label: 'Catatan', render: (r) => r.kode_tidak_ada_di_produk ? tag('kode tidak ada di produk', 'warn') : '' },
  ];
  const baris = (d.baris || []).map((r) => ({ ...r, sinyal_label: L.LABEL_SINYAL[r.sinyal] || r.sinyal }));
  const colsB = [
    { key: 'tanggal', label: 'Tanggal', render: (r) => esc(L.fmtTanggal(r.tanggal)) },
    { key: 'umur_hari', label: 'Umur', render: (r) => esc(L.umurLabel(r.umur_hari)) },
    { key: 'nama_rs', label: 'RS' }, { key: 'project_nama', label: 'Project' }, { key: 'pic_sales', label: 'Sales' },
    { key: 'kode_produk', label: 'Kode' }, { key: 'nama_produk', label: 'Produk' },
    { key: 'qty', label: 'Qty', fmt: 'int', num: true },
    { key: 'harga_snapshot', label: 'Harga di snapshot', fmt: 'rp', num: true },
    { key: 'harga_ekat_sekarang', label: 'Harga e-Kat sekarang', fmt: 'rp', num: true },
    { key: 'selisih', label: 'Selisih', num: true, render: (r) => esc(L.fmtSelisihRp(r.selisih)) },
    { key: 'sinyal_label', label: 'Sinyal', render: (r) => tag(r.sinyal_label, r.sinyal === 'sudah_klik' ? 'bad' : r.sinyal === 'jadi_sph' ? 'warn' : '') },
    ...(adaHarga ? [{ key: 'dampak', label: 'Dampak what-if', num: true, render: (r) => esc(L.fmtSelisihRp(r.dampak)) }] : []),
    { key: 'kode_tidak_ada_di_produk', label: 'Catatan', render: (r) => r.kode_tidak_ada_di_produk ? tag('kode tidak ada di produk', 'warn') : '' },
  ];
  h.innerHTML =
    `<dl class="an-stats">` +
      stat('Baris konversi', L.fmtInt(d.n_baris), `${L.fmtInt(d.n_sesi)} sesi`) +
      stat('Sudah klik e-Kat', L.fmtInt(d.n_sudah_klik), 'harga sudah terkunci') +
      stat('SPH beredar', L.fmtInt(d.n_jadi_sph), 'harga lama sudah keluar') +
      stat('Kode tidak ada di produk', L.fmtInt(d.n_yatim), 'tetap ditampilkan') +
      (adaHarga ? stat('Total dampak what-if', esc(L.fmtSelisihRp(d.total_dampak)), `harga baru ${L.fmtRp(d.harga_baru)} vs harga di snapshot`) : '') +
    `</dl>` +
    `<div class="an-warn">Sinyal klik hanya terdeteksi untuk sebagian kecil sesi (data klik e-Kat nyaris kosong). Baris “Tanpa sinyal” <b>bukan</b> berarti aman diubah. Urutan bawaan: sesi terbaru dulu, karena kedekatan waktu adalah petunjuk risiko utama.</div>` +
    `<h3 class="an-sub2">Produk yang cocok</h3>` +
    tabel('dampak-produk', colsP, d.produk || [], { tanpaAlat: true }) +
    `<h3 class="an-sub2">Konversi yang memuat produk</h3>` +
    tabel('dampak-baris', colsB, baris, { meta: { sheet: 'Dampak harga', title: 'Dampak harga: konversi yang memuat produk', file: 'analytics-dampak-harga' } }) +
    ((d.baris || []).length < d.n_baris ? `<p class="an-info">Menampilkan ${L.fmtInt((d.baris || []).length)} dari ${L.fmtInt(d.n_baris)} baris (terbaru). Persempit kode/nama untuk melihat sisanya.</p>` : '');
}
async function cariDampak() {
  const kodeTxt = ($('an-dampak-kode') || {}).value || '';
  const hargaTxt = ($('an-dampak-harga') || {}).value || '';
  S.ui.kode = kodeTxt; S.ui.harga = hargaTxt;
  const daftar = L.pecahKode(kodeTxt);
  const h = $('an-dampak-hasil');
  if (!daftar.length || (daftar.length === 1 && daftar[0].length < 3)) {
    S.dampak = { err: 'Ketik kode produk (boleh banyak, pisah koma) atau potongan nama minimal 3 huruf.' }; renderDampakHasil(); return;
  }
  const hargaBaru = hargaTxt.trim() ? L.parseHargaBaru(hargaTxt) : null;
  if (hargaTxt.trim() && hargaBaru == null) { S.dampak = { err: 'Harga baru tidak terbaca. Contoh: 110.000.000.' }; renderDampakHasil(); return; }
  const my = mountSeq;
  S.ui.dampakBusy = true; if (h) renderDampakHasil();
  try {
    const d = await rpc('dampak', 'get_analytics_dampak_harga', { p_kode: daftar.join(','), p_harga_baru: hargaBaru });
    if (my !== mountSeq) return;
    S.dampak = d;
  } catch (e) {
    if (abortError(e) || my !== mountSeq) return;
    S.dampak = { err: pesanError(e) };
  }
  S.ui.dampakBusy = false; renderDampakHasil();
}

// ══ 5. Diminta vs dipesan ══════════════════════════════════════════════════════════════
function renderDvd() {
  const b = $('an-dvd-body'); const d = S.dvd;
  if (!b || !d) return;
  const hit = L.hitungKuadran(d.baris || []);
  const rowsAll = hit.rows.filter((r) => !S.ui.kuadran || r.kuadran === S.ui.kuadran)
    .map((r) => ({ ...r, kuadran_label: L.LABEL_KUADRAN[r.kuadran] }));
  const cols = [
    { key: 'keluarga', label: 'Keluarga barang', render: (r) => `<span class="an-key">${esc(r.keluarga)}</span>` },
    { key: 'kuadran_label', label: 'Kuadran', render: (r) => tag(r.kuadran_label, r.kuadran === 'laku' ? 'ok' : r.kuadran === 'tak_dipesan' ? 'warn' : '') },
    { key: 'n_rs_diminta', label: 'RS meminta', fmt: 'int', num: true },
    { key: 'qty_diminta', label: 'Qty diminta', fmt: 'int', num: true },
    { key: 'qty_dipesan', label: 'Qty dipesan (perkiraan)', fmt: 'int', num: true },
    { key: 'qty_mentah', label: 'Qty order mentah', fmt: 'int', num: true },
    { key: 'n_baris_order', label: 'Baris order', fmt: 'int', num: true },
    { key: 'n_customer', label: 'Customer', fmt: 'int', num: true },
  ];
  const kanalChips = L.KANAL.map((v) => `<button type="button" class="an-chip" data-action="kanal" data-val="${esc(v)}" aria-pressed="${S.ui.kanal === v}">${esc(v || 'Semua kanal')}</button>`).join('');
  const kuadChips = [['', 'Semua kuadran']].concat(Object.keys(L.LABEL_KUADRAN).map((q) => [q, `${L.LABEL_KUADRAN[q]} (${hit.hitung[q]})`]))
    .map(([v, t]) => `<button type="button" class="an-chip" data-action="kuadran" data-val="${esc(v)}" aria-pressed="${S.ui.kuadran === v}">${esc(t)}</button>`).join('');
  b.innerHTML =
    `<div class="an-chips" role="group" aria-label="Kanal order">${kanalChips}<button type="button" class="an-chip" data-action="periode-sama" aria-pressed="${S.ui.periodeSama}">Periode sama (order dibatasi ke rentang permintaan)</button></div>` +
    `<p class="an-info"><b>Permintaan:</b> ${rentang(d.perm_dari, d.perm_sampai)} · <b>Order:</b> ${rentang(d.order_dari, d.order_sampai)}${S.ui.periodeSama ? ' (periode sama)' : ' (jendela berbeda; order tercatat sejak 2024)'}.</p>` +
    `<div class="an-warn">Qty dipesan = terkirim + proses + pindahan: <b>perkiraan</b>, tafsir status order belum dikonfirmasi; “Qty order mentah” = semua baris order aktif sebagai pembanding. Keluarga permintaan (dari tautan/log/teks) dan order (dari kode produk) dibentuk berbeda, jadi satu barang bisa muncul di dua baris. Batas kuadran = median di antara baris yang nilainya &gt; 0 (${L.fmtInt(hit.ambang.diminta)} diminta, ${L.fmtInt(hit.ambang.dipesan)} dipesan).</div>` +
    `<div class="an-chips" role="group" aria-label="Saring kuadran">${kuadChips}</div>` +
    (rowsAll.length ? tabel('dvd', cols, rowsAll, { rowAttrs: (r) => (r.n_baris_order > 0 ? `data-action="order-drill" data-keluarga="${esc(r.keluarga)}" title="Klik untuk melihat baris order"` : ''), meta: { sheet: 'Diminta vs dipesan', title: 'Diminta vs dipesan per keluarga', file: 'analytics-diminta-vs-dipesan' } })
                    : '<div class="an-empty">Tidak ada baris pada filter ini.</div>') +
    drillOrder();
}
function drillOrder() {
  const d = S.ui.drill.dvd;
  if (!d) return '';
  let isi = '';
  if (d.err) isi = `<div class="an-err">${esc(d.err)}</div>`;
  else if (!d.loading) {
    const cols = [
      { key: 'tanggal', label: 'Tanggal PO', render: (r) => esc(L.fmtTanggal(r.tanggal)) },
      { key: 'channel', label: 'Kanal' }, { key: 'entitas', label: 'Entitas' }, { key: 'customers', label: 'Customer' },
      { key: 'pnm_code', label: 'Kode' }, { key: 'product_description', label: 'Deskripsi' },
      { key: 'qty', label: 'Qty', fmt: 'int', num: true }, { key: 'status', label: 'Status' },
      { key: 'status_kelas', label: 'Kelas', render: (r) => tag(r.status_kelas, r.dipesan ? 'ok' : 'warn') },
    ];
    isi = tabel('dvd-drill', cols, d.rows || [], { meta: { sheet: 'Order', title: `Baris order: ${d.label}`, file: 'analytics-order' } });
  }
  return `<div class="an-drill"><div class="an-drill-h"><span>${d.loading ? 'Memuat baris order…' : `${esc(d.label)} · ${L.fmtInt((d.rows || []).length)} baris${(d.rows || []).length >= 200 ? ' (200 terbaru)' : ''}`}</span><button type="button" class="an-btn" data-action="drill-close" data-slot="dvd">Tutup</button></div>${isi}</div>`;
}

// ── Pemuat panel ───────────────────────────────────────────────────────────────────────
async function muat(panel, jobs, selesai) {
  const my = mountSeq;
  try {
    const hasil = await Promise.all(jobs.map((j) => rpc(j.key, j.fn, j.params)));
    if (my !== mountSeq) return;
    selesai(...hasil);
  } catch (e) {
    if (abortError(e) || my !== mountSeq) return;
    showErr(panel, e);
  }
}
const LOADERS = {
  kesiapan: () => muat('kesiapan', [{ key: 'kesiapan', fn: 'get_analytics_kesiapan_data', params: {} }], (d) => { S.kesiapan = d; renderKesiapan(); }),
  demand: () => muat('demand', [{ key: 'demand', fn: 'get_analytics_demand', params: params() }], (d) => { S.demand = d; renderDemand(); }),
  miss: () => muat('miss', [
    { key: 'miss', fn: 'get_analytics_miss_ringkas', params: params() },
    { key: 'kandidat', fn: 'get_analytics_kandidat_miss', params: params() },
  ], (m, k) => { S.miss = m; S.kandidat = k; renderMiss(); }),
  dvd: () => muat('dvd', [{ key: 'dvd', fn: 'get_analytics_diminta_vs_dipesan', params: { p_channel: S.ui.kanal || null, ...params(), p_periode_sama: S.ui.periodeSama } }], (d) => { S.dvd = d; renderDvd(); }),
};
async function drill(slot, fn, p, label, panel, extra = {}) {
  const my = mountSeq;
  S.ui.drill[slot] = { label, loading: true, ...extra };
  RENDER[panel]();
  try {
    const rows = await rpc('drill-' + slot, fn, p);
    if (my !== mountSeq) return;
    S.ui.drill[slot] = { label, rows, ...extra };
  } catch (e) {
    if (abortError(e) || my !== mountSeq) return;
    S.ui.drill[slot] = { label, err: pesanError(e), ...extra };
  }
  RENDER[panel]();
  const kotak = $(`an-drill-${slot}`); if (kotak && kotak.scrollIntoView) kotak.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
const RENDER = { demand: () => renderDemand(), miss: () => renderMiss(), dvd: () => renderDvd(), dampak: () => renderDampakHasil(), kandidat: () => renderMiss() };

// ── Umur data & hitung ulang ───────────────────────────────────────────────────────────
function renderStatus(d) {
  S.status = d;
  const f = $('an-fresh');
  if (f && d && d.data_per) f.textContent = 'Data per ' + new Date(d.data_per).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  renderMiss();
}
async function muatStatus() {
  const my = mountSeq;
  try {
    const d = await rpc('status', 'get_analytics_status');
    if (my === mountSeq) renderStatus(d);
  } catch (e) { /* migration 20261231 belum jalan atau jaringan putus: label dibiarkan kosong */ }
}
async function hitungUlang(el) {
  const my = mountSeq;
  el.disabled = true; el.textContent = 'Menghitung…';
  try {
    const d = await rpc('refresh', 'refresh_analytics', {}, 60000);
    if (my !== mountSeq) return;
    renderStatus(d);
    S.loaded = {}; S.page = {}; S.ui.drill = { demand: null, miss: null, dvd: null };
    ensureTab(S.ui.tab);
  } catch (e) {
    if (abortError(e) || my !== mountSeq) return;
    toast('Hitung ulang gagal: ' + pesanError(e), 'error');
  }
  el.disabled = false; el.textContent = 'Hitung ulang';
}

// ── Salin / Export ─────────────────────────────────────────────────────────────────────
async function salinTSV(id) {
  const t = TBL[id]; if (!t) return;
  const tsv = L.toTSV(t.cols, t.rows);
  try { await navigator.clipboard.writeText(tsv); toast(`${t.rows.length} baris disalin (TSV).`, 'success'); }
  catch (e) { toast('Gagal menyalin ke clipboard.', 'error'); }
}
async function exportExcel(id) {
  const t = TBL[id]; if (!t) return;
  try {
    await ensureXlsx();
    const kolom = t.cols.filter((c) => c.label);
    writeTableXlsx(window.XLSX, {
      sheetName: t.meta.sheet, title: t.meta.title,
      subtitle: `Analytics & Trends · filter ${S.filter.periode === 'semua' ? 'semua periode' : S.filter.periode + ' hari'}${S.filter.konteks ? ' · ' + S.filter.konteks : ''} · diunduh ${L.fmtTanggal(L.isoDate(new Date()))}`,
      columns: L.toExcelColumns(kolom), rows: L.toExcelRows(kolom, t.rows),
      fileName: `${t.meta.file}-${L.isoDate(new Date())}.xlsx`,
    });
  } catch (e) { toast('Export Excel gagal: ' + (e.message || e), 'error'); }
}

// ── Aksi ───────────────────────────────────────────────────────────────────────────────
function simpanFilter() { try { sessionStorage.setItem(L.FILTER_KEY, L.serializeFilter(S.filter)); } catch (e) { /* storage ditolak: filter hanya hidup di halaman */ } }
function gantiFilter(ubah) {
  S.filter = L.normalizeFilter({ ...S.filter, ...ubah });
  simpanFilter(); S.ui.drill = { demand: null, miss: null, dvd: null }; S.ui.sebab = ''; S.ui.kuadran = '';
  S.page = {}; S.loaded = S.loaded.kesiapan ? { kesiapan: true } : {};   // kesiapan tak ikut filter; tab lain dimuat ulang saat dibuka (dengan filter baru)
  renderFilter();
  ensureTab(S.ui.tab);
}
const ACTIONS = {
  'periode': (el) => gantiFilter({ periode: el.dataset.val }),
  'konteks': (el) => gantiFilter({ konteks: el.dataset.val }),
  'retry': (el) => { if (hasOwn(LOADERS, el.dataset.panel)) LOADERS[el.dataset.panel](); else if (el.dataset.panel === 'dampak') cariDampak(); },
  'tab': (el) => showTab(el.dataset.tab),
  'page': (el) => {
    const id = el.dataset.tbl;
    S.page[id] = (S.page[id] || 1) + Number(el.dataset.dir);
    (RENDER[id.split('-')[0]] || (() => {}))();
  },
  'miss-view': (el) => { S.ui.missView = el.dataset.val; renderMiss(); },
  'sort': (el) => {
    const id = el.dataset.tbl, key = el.dataset.key, cur = S.sort[id];
    S.page[id] = 1;
    S.sort[id] = { key, dir: cur && cur.key === key && cur.dir === 'desc' ? 'asc' : 'desc' };
    (RENDER[id.split('-')[0]] || (() => {}))();
  },
  'copy-tsv': (el) => salinTSV(el.dataset.tbl),
  'export-xlsx': (el) => exportExcel(el.dataset.tbl),
  'demand-drill': (el) => drill('demand', 'get_analytics_miss_item', { p_sebab: null, p_keluarga: el.dataset.keluarga, p_kelas: null, ...params(), p_limit: 200, p_offset: 0 }, `Item permintaan: ${el.dataset.keluarga}`, 'demand', { keluarga: el.dataset.keluarga }),
  'miss-sebab': (el) => { S.ui.sebab = el.dataset.val; delete S.page.miss; renderMiss(); },
  'miss-drill': (el) => drill('miss', 'get_analytics_miss_item', { p_sebab: el.dataset.sebab, p_keluarga: el.dataset.keluarga, p_kelas: 'miss', ...params(), p_limit: 200, p_offset: 0 }, `Miss ${L.labelSebab(el.dataset.sebab)}: ${el.dataset.keluarga}`, 'miss'),
  'kanal': (el) => { S.ui.kanal = el.dataset.val; S.ui.drill.dvd = null; S.page = {}; LOADERS.dvd(); },
  'periode-sama': () => { S.ui.periodeSama = !S.ui.periodeSama; S.ui.drill.dvd = null; S.page = {}; LOADERS.dvd(); },
  'kuadran': (el) => { S.ui.kuadran = el.dataset.val; delete S.page.dvd; renderDvd(); },
  'order-drill': (el) => {
    const p = params();
    drill('dvd', 'get_analytics_order_item', { p_keluarga: el.dataset.keluarga, p_channel: S.ui.kanal || null, p_dari: S.ui.periodeSama && S.dvd ? S.dvd.perm_dari : (S.dvd ? S.dvd.order_dari : p.p_dari), p_sampai: S.ui.periodeSama && S.dvd ? S.dvd.perm_sampai : null, p_limit: 200, p_offset: 0 }, `Order: ${el.dataset.keluarga}`, 'dvd');
  },
  'drill-close': (el) => { S.ui.drill[el.dataset.slot] = null; RENDER[el.dataset.slot](); },
  'dampak-cari': () => cariDampak(),
  'hitung-ulang': (el) => hitungUlang(el),
};
function goTo(path) {
  const p = L.deepLink(path);
  if (p) window.dispatchEvent(new CustomEvent('pnm:navigate', { detail: { path: p } }));
}

// ── Mount / unmount ────────────────────────────────────────────────────────────────────
export async function mount(container) {
  mountedContainer = container;
  const my = ++mountSeq;
  await Promise.all([ensureStyle(), ensureVendorScripts()]);
  if (my !== mountSeq) return;
  S = freshState();
  container.innerHTML = ANALYTICS_MARKUP;
  renderFilter();
  renderDampakShell();
  muatStatus();

  clickHandler = (e) => {
    const el = e.target.closest('[data-action],[data-nav]');
    if (!el || !container.contains(el)) return;
    if (el.dataset.nav) {
      if (el.tagName === 'A' && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return; // buka tab baru
      e.preventDefault(); goTo(el.dataset.nav); return;
    }
    if (hasOwn(ACTIONS, el.dataset.action)) ACTIONS[el.dataset.action](el, e);
  };
  keyHandler = (e) => {
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target && e.target.classList && e.target.classList.contains('an-tab')) {
      e.preventDefault();
      const next = L.tabBerikut(S.ui.tab, e.key === 'ArrowLeft' ? -1 : 1);
      showTab(next);
      const btn = $(`an-tab-${next}`); if (btn) btn.focus();
      return;
    }
    if (e.key === 'Enter' && e.target && (e.target.id === 'an-dampak-kode' || e.target.id === 'an-dampak-harga')) { e.preventDefault(); cariDampak(); }
  };
  container.addEventListener('click', clickHandler);
  container.addEventListener('keydown', keyHandler);
  showTab(S.ui.tab);
}

export function unmount() {
  mountSeq++;
  Object.values(ctrls).forEach((c) => { try { c.abort(); } catch (e) { /* sudah selesai */ } });
  if (mountedContainer) {
    if (clickHandler) mountedContainer.removeEventListener('click', clickHandler);
    if (keyHandler) mountedContainer.removeEventListener('keydown', keyHandler);
  }
  clickHandler = null; keyHandler = null;
  Object.keys(TBL).forEach((k) => delete TBL[k]);
  // pnm-universal.css dan font/ikon TIDAK dilepas (link permanen, supaya tidak berkedip saat pindah modul).
  document.getElementById('page-analytics-style')?.remove();
  mountedContainer = null;
  S = null;
}