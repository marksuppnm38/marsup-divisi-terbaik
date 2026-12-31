// siap-tayang.js — kartu "Siap tayang" di modul Stok.
//
// Jawab: "barang/set mana yang SUDAH ada link e-Katalog-nya dan stoknya ready?"
// Sumber data = view v_siap_tayang (lihat stok_siap_tayang_view.sql): hanya produk
// dengan link_v6 bersih, plus stok_status (READY / INDENT / DATA_TIDAK_LENGKAP).
//
// Pola sama dengan kelengkapan.js: mountSiapTayang() di mount(), refreshSiapTayang()
// abis upload stok sukses, unmountSiapTayang() di unmount(). Style ada di style.css
// (class bersama dengan kelengkapan.js). Output: Salin ke Sheets, .xlsx, CSV, Salin kode saja —
// semuanya mengikuti SEMUA baris hasil filter, bukan cuma yang tampil.

import { pesanError } from '../../../shared/pesan-error.js';

const PAGE_STEP = 200;
let S = null;

const SHELL = `
<h2 id="siap-title">Daftar stok</h2>
<div class="result-banner err data-banner" data-st-region="banner" role="status" hidden></div>
<div class="stk-chips">
  <div data-st-region="status" role="group" aria-label="Filter status stok"></div>
  <div data-st-region="tipe" role="group" aria-label="Filter tipe"></div>
</div>
<div class="toolbar">
  <input type="text" data-st="q" placeholder="Cari kode / nama…" aria-label="Cari kode atau nama" autocomplete="off"/>
  <div class="btns">
    <button type="button" class="mini-btn" data-st="copy" title="Salin sebagai tabel, tinggal Ctrl+V di Google Sheets / Excel">Salin</button>
    <details class="stk-export">
      <summary class="mini-btn">Export <i class="ti ti-chevron-down" aria-hidden="true"></i></summary>
      <div>
        <button type="button" data-st="xlsx">Excel (.xlsx)</button>
        <button type="button" data-st="csv">CSV</button>
        <button type="button" data-st="codes" title="Satu kode produk per baris">Salin kode saja</button>
      </div>
    </details>
  </div>
</div>
<div class="data-wrap"><table class="data-table">
  <thead><tr><th scope="col">Kode produk</th><th scope="col">Nama</th><th scope="col">Tipe</th><th scope="col">Stok</th><th scope="col" class="c-num" data-st-region="th-qty"><button type="button" class="stk-sort" data-st="sort">Bisa kirim <span aria-hidden="true"></span></button></th><th scope="col" class="c-num">e-Katalog</th></tr></thead>
  <tbody data-st-region="tbody"></tbody>
</table></div>
<div class="list-foot" data-st-region="foot"></div>
<p class="stk-hint">Drop file Excel di mana saja di halaman ini untuk upload. Klik baris Indent untuk melihat komponen yang kurang. <button type="button" class="link-btn" data-st="refresh">Muat ulang</button></p>
`;

// ───────── util ─────────
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fmtN(n) { return Number(n || 0).toLocaleString('id-ID'); }
function today() { return new Date().toISOString().slice(0, 10); }
function region(name) { return S.host.querySelector(`[data-st-region="${name}"]`); }
function safeHref(u) { return /^https?:\/\//i.test(u || '') ? u : ''; } // cegah javascript: dsb

const STATUS = {
  READY: ['ok', 'Siap'],
  INDENT: ['', 'Indent'],
  DATA_TIDAK_LENGKAP: ['warn', 'Data tidak lengkap']
};
const TIPE = { SET: 'Set', INSTRUMENT: 'Instrumen', UNIT: 'Unit' };

// ───────── API ─────────
function withTimeout(p, ms, label) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(label + ' tidak merespons setelah ' + (ms / 1000) + ' detik')), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}
async function api(ctx, path, extra, body) {
  const token = await withTimeout(window.PNMAuth.getAccessToken(), 8000, 'PNMAuth.getAccessToken()');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  let res;
  try {
    res = await fetch(`${ctx.url}/rest/v1/${path}`, {
      headers: Object.assign({ apikey: ctx.key, Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}, extra || {}),
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      signal: ctl.signal
    });
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error('Query lebih dari 20 detik'), { code: 'TIMEOUT' });
    throw e;
  } finally { clearTimeout(timer); }
  if (res.status === 401) { window.PNMAuth.logout(); throw new Error('Sesi habis, silakan login ulang.'); }
  if (!res.ok && res.status !== 416) {
    let body = {};
    try { body = await res.json(); } catch { /* bukan JSON */ }
    const err = new Error(body.message || ('HTTP ' + res.status));
    err.code = body.code || String(res.status);
    throw err;
  }
  return res;
}
// PostgREST batasi 1000 baris/request → ambil per halaman pakai Range.
async function fetchAll(ctx, path) {
  const out = [], step = 1000;
  for (let from = 0; ; from += step) {
    const res = await api(ctx, path, { Range: `${from}-${from + step - 1}`, 'Range-Unit': 'items' });
    if (res.status === 416) break;
    const rows = await res.json();
    out.push(...rows);
    if (rows.length < step) break;
  }
  return out;
}

async function loadAll() {
  const ctx = S;
  if (!ctx) return;
  ctx.loading = true; ctx.error = null;
  renderAll();
  try {
    const rows = await fetchAll(ctx, 'v_siap_tayang?select=produk_id,kode_produk,kode_asli,nama_produk,tipe,link_v6,stok_status,qty_ready&order=kode_produk.asc');
    if (S !== ctx) return;
    ctx.rows = rows;
  } catch (e) {
    if (S !== ctx) return;
    ctx.error = e;
  } finally {
    if (S === ctx) { ctx.loading = false; renderAll(); }
  }
}

// ───────── filter ─────────
const STATUS_CHIPS = [['READY', 'Siap'], ['LAST', 'Stok terakhir'], ['INDENT', 'Indent'], ['DATA_TIDAK_LENGKAP', 'Data tidak lengkap'], ['all', 'Semua']];
function cocokStatus(r, f) {
  if (f === 'all') return true;
  if (f === 'LAST') return r.stok_status === 'READY' && Number(r.qty_ready) === 1;
  return r.stok_status === f;
}
// Semua filter KECUALI status (dasar hitungan chip status).
function tanpaStatus() {
  const q = S.q.trim().toLowerCase();
  return (S.rows || []).filter(r => {
    if (S.fTipe !== 'all' && r.tipe !== S.fTipe) return false;
    if (!q) return true;
    return (r.kode_produk || '').toLowerCase().includes(q)
      || (r.kode_asli || '').toLowerCase().includes(q)
      || (r.nama_produk || '').toLowerCase().includes(q);
  });
}
function filtered() {
  const rows = tanpaStatus().filter(r => cocokStatus(r, S.fStatus));
  if (!S.sort) return rows; // urutan asli: kode produk
  const arah = S.sort === 'asc' ? 1 : -1;
  // qty kosong selalu di bawah, ke arah mana pun.
  return rows.slice().sort((a, b) => (a.qty_ready == null) - (b.qty_ready == null) || arah * (a.qty_ready - b.qty_ready));
}

// ───────── komponen kurang (set indent) ─────────
// Aturan sama dengan popover di Konversian dan v_stok_status_set: komponen kurang kalau
// tidak punya data stok, atau stok < qty yang dibutuhkan per set.
const perluGap = (r) => r.tipe === 'SET' && r.stok_status === 'INDENT';
async function ambilGap(ctx, id) {
  const res = await api(ctx, 'rpc/get_set_items', null, { p_set_id: id });
  const items = (await res.json()) || [];
  const kode = [...new Set(items.map(i => i.kode_asli).filter(Boolean))];
  const stok = new Map();
  if (kode.length) {
    const inList = encodeURIComponent(kode.map(k => `"${String(k).replace(/"/g, '')}"`).join(','));
    (await fetchAll(ctx, `v_stok_status?kode_asli=in.(${inList})&select=kode_asli,qty&order=kode_asli.asc`))
      .forEach(x => stok.set(x.kode_asli, Number(x.qty)));
  }
  return items.filter(i => !stok.has(i.kode_asli) || stok.get(i.kode_asli) < Number(i.qty ?? 1))
    .map(i => ({ ...i, stok: stok.has(i.kode_asli) ? stok.get(i.kode_asli) : null }));
}
// Hanya untuk baris yang tampil, maksimal 4 permintaan bersamaan.
function muatGap(rows) {
  const ctx = S;
  ctx.antre = rows.filter(r => perluGap(r) && !ctx.gap.has(r.produk_id));
  const jalan = async () => {
    while (S === ctx && ctx.antre.length) {
      const id = ctx.antre.shift().produk_id;
      if (ctx.gap.has(id)) continue;
      ctx.gap.set(id, undefined); // sedang dimuat
      try { ctx.gap.set(id, await ambilGap(ctx, id)); }
      catch (e) { console.warn('stok: komponen set gagal dimuat', e); ctx.gap.set(id, null); }
      if (S === ctx) isiSel(id);
    }
    if (S === ctx) ctx.pekerja--;
  };
  while (ctx.pekerja < 4 && ctx.antre.length > ctx.pekerja) { ctx.pekerja++; jalan(); }
}

// ───────── render ─────────
function renderAll() { if (S) { renderBanner(); renderList(); } }

function renderBanner() {
  const el = region('banner');
  let html = '';
  if (S.error) {
    const missing = ['PGRST205', '42P01', '404'].includes(S.error.code);
    html = missing
      ? 'View belum dibuat di database. Jalankan <code>stok_siap_tayang_view.sql</code> di Supabase SQL Editor, lalu klik Muat ulang.'
      : 'Gagal memuat data: ' + esc(pesanError(S.error)) + '. Klik Muat ulang untuk mencoba lagi.';
  }
  el.innerHTML = html;
  el.hidden = !html;
}

function renderChips() {
  const dasar = tanpaStatus();
  const chip = (st, v, label, on) => `<button type="button" class="stk-chip" data-st="${st}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  region('status').innerHTML = STATUS_CHIPS
    // "Data tidak lengkap" hanya muncul kalau memang ada.
    .filter(([v]) => v !== 'DATA_TIDAK_LENGKAP' || S.fStatus === v || (S.rows || []).some(r => r.stok_status === v))
    .map(([v, l]) => chip('status', v, l + (S.rows ? ' ' + fmtN(dasar.filter(r => cocokStatus(r, v)).length) : ''), v === S.fStatus)).join('');
  region('tipe').innerHTML = [['SET', 'Set'], ['INSTRUMENT', 'Instrument'], ['UNIT', 'Unit']]
    .map(([v, l]) => chip('tipe', v, l, v === S.fTipe)).join('');
}

function selStok(r) {
  if (r.stok_status === 'READY') {
    return Number(r.qty_ready) === 1 ? '<span class="status warn">Siap · stok terakhir</span>' : '<span class="status ok">Siap</span>';
  }
  if (r.stok_status !== 'INDENT') {
    return `<span class="status">${esc((STATUS[r.stok_status] || ['', r.stok_status || '-'])[1])}</span>`;
  }
  if (!perluGap(r)) return '<span class="status warn">Indent</span>';
  const gap = S.gap.get(r.produk_id);
  const ket = gap === null ? ' · gagal cek komponen' : !gap ? ' · memeriksa…' : gap.length ? ` · kurang ${fmtN(gap.length)} komponen` : '';
  const buka = S.buka.has(r.produk_id);
  return `<button type="button" class="stk-gap" data-st="gap" data-id="${esc(r.produk_id)}" aria-expanded="${buka}"><span class="status warn">Indent${ket}</span> <i class="ti ti-chevron-${buka ? 'down' : 'right'}" aria-hidden="true"></i></button>`;
}
function barisGap(r) {
  if (!perluGap(r) || !S.buka.has(r.produk_id)) return '';
  const gap = S.gap.get(r.produk_id);
  const isi = gap === null ? 'Gagal memuat komponen. Klik Muat ulang untuk mencoba lagi.'
    : !gap ? 'Memuat komponen…'
    : !gap.length ? 'Tidak ada komponen yang kurang menurut data stok per komponen.'
    : '<ul class="detail-list">' + gap.map(i => `<li><span class="c-mono">${esc(i.kode_asli || i.kode_produk || '—')}</span> ${esc(i.nama_produk)} <span class="c-muted">· ${i.stok == null ? 'belum ada data stok' : 'stok ' + fmtN(i.stok)}, butuh ${fmtN(i.qty ?? 1)}</span></li>`).join('') + '</ul>';
  return `<tr class="stk-gap-row"><td colspan="6">${isi}</td></tr>`;
}
// Perbarui satu baris begitu komponennya selesai dimuat (tanpa render ulang tabel).
function isiSel(id) {
  const tr = region('tbody').querySelector(`tr[data-id="${CSS.escape(String(id))}"]`);
  const r = tr && S.rows.find(x => String(x.produk_id) === String(id));
  if (!r) return;
  const fokus = tr.contains(document.activeElement);
  tr.querySelector('[data-cell="stok"]').innerHTML = selStok(r);
  if (tr.nextElementSibling?.classList.contains('stk-gap-row')) tr.nextElementSibling.remove();
  tr.insertAdjacentHTML('afterend', barisGap(r));
  if (fokus) tr.querySelector('[data-st="gap"]')?.focus();
}

function renderList() {
  const tbody = region('tbody'), foot = region('foot');
  const th = region('th-qty'), copy = S.host.querySelector('[data-st="copy"]');
  renderChips();
  th.setAttribute('aria-sort', S.sort === 'asc' ? 'ascending' : S.sort === 'desc' ? 'descending' : 'none');
  th.querySelector('span').className = S.sort === 'asc' ? 'ti ti-chevron-up' : S.sort === 'desc' ? 'ti ti-chevron-down' : '';
  const siap = !S.loading && !!S.rows;
  const rows = siap ? filtered() : [];
  copy.textContent = siap ? `Salin ${fmtN(rows.length)} baris` : 'Salin';
  if (S.error && !S.rows) { tbody.innerHTML = '<tr><td colspan="6"><div class="list-empty">Data belum bisa ditampilkan.</div></td></tr>'; foot.innerHTML = ''; return; }
  if (!siap) { tbody.innerHTML = '<tr><td colspan="6"><div class="list-empty">Memuat…</div></td></tr>'; foot.innerHTML = ''; return; }
  const shown = rows.slice(0, S.limit);
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="list-empty">${S.q ? 'Tidak ada yang cocok dengan pencarian.' : 'Tidak ada data untuk filter ini.'}</div></td></tr>`;
  } else {
    tbody.innerHTML = shown.map(r => {
      const href = safeHref(r.link_v6);
      return `<tr data-id="${esc(r.produk_id)}"${perluGap(r) ? ' class="stk-indent"' : ''}>
        <td class="c-mono">${esc(r.kode_produk)}</td>
        <td>${esc(r.nama_produk)}</td>
        <td class="c-muted">${esc(TIPE[r.tipe] || r.tipe || '-')}</td>
        <td data-cell="stok">${selStok(r)}</td>
        <td class="c-num">${r.qty_ready == null ? '<span class="c-muted">—</span>' : fmtN(r.qty_ready)}</td>
        <td class="c-num">${href ? `<a class="link-btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Buka ↗</a>` : '<span class="c-muted">—</span>'}</td>
      </tr>${barisGap(r)}`;
    }).join('');
  }
  foot.innerHTML = `<span>Menampilkan ${fmtN(shown.length)} dari ${fmtN(rows.length)}</span>`
    + (rows.length > shown.length ? `<button type="button" class="mini-btn" data-st="more">Tampilkan ${fmtN(Math.min(PAGE_STEP, rows.length - shown.length))} lagi</button>` : '');
  muatGap(shown);
}

// ───────── export ─────────
function tableData(rows) {
  return {
    name: 'siap-tayang',
    widths: [24, 60, 12, 20, 12, 70],
    aoa: [['Kode Produk', 'Nama', 'Tipe', 'Stok', 'Bisa Kirim', 'Link e-Katalog']].concat(
      rows.map(r => [String(r.kode_produk || ''), String(r.nama_produk || ''), TIPE[r.tipe] || String(r.tipe || ''),
        (STATUS[r.stok_status] || ['', String(r.stok_status || '')])[1],
        r.qty_ready == null ? '' : Number(r.qty_ready), String(r.link_v6 || '')]))
  };
}
// tab & newline → spasi; awalan = + - @ diberi ' (cegah formula injection di Sheets/Excel)
function cell(v) {
  let s = String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
function toTSV(aoa) { return aoa.map(r => r.map(cell).join('\t')).join('\n'); }
function toCSV(aoa) {
  return aoa.map(r => r.map(v => {
    const s = cell(v);
    return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* diam */ }
    ta.remove();
    return ok;
  }
}
function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function flash(btn, html) {
  const old = btn.innerHTML;
  btn.innerHTML = html;
  setTimeout(() => { if (btn.isConnected) btn.innerHTML = old; }, 1600);
}
async function doExport(kind, btn) {
  const rows = filtered();
  if (!rows.length) { flash(btn, 'Tidak ada data'); return; }
  const { name, widths, aoa } = tableData(rows);
  const file = `${name}-${today()}`;
  if (kind === 'copy') {
    const ok = await copyText(toTSV(aoa));
    flash(btn, ok ? `${fmtN(rows.length)} baris tersalin` : 'Gagal menyalin');
  } else if (kind === 'codes') {
    const kode = rows.map(r => r.kode_produk).filter(Boolean);
    const ok = await copyText(kode.join('\n'));
    flash(btn, ok ? `${fmtN(kode.length)} kode tersalin` : 'Gagal menyalin');
  } else if (kind === 'csv') {
    download(new Blob(['\uFEFF' + toCSV(aoa)], { type: 'text/csv;charset=utf-8;' }), file + '.csv');
  } else if (kind === 'xlsx') {
    if (!window.XLSX) { flash(btn, 'Library .xlsx belum siap'); return; }
    const X = window.XLSX;
    const ws = X.utils.aoa_to_sheet(aoa);
    ws['!cols'] = widths.map(w => ({ wch: w }));
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Data');
    X.writeFile(wb, file + '.xlsx');
  }
}

// ───────── events ─────────
function toggleGap(id) {
  const r = S.rows.find(x => String(x.produk_id) === String(id));
  if (!r) return;
  if (S.buka.has(r.produk_id)) S.buka.delete(r.produk_id); else S.buka.add(r.produk_id);
  isiSel(r.produk_id);
}
function onClick(e) {
  if (!S) return;
  const t = e.target.closest('[data-st]');
  if (!t) {
    const tr = !e.target.closest('a') && e.target.closest('tr.stk-indent');
    if (tr && !window.getSelection()?.toString()) toggleGap(tr.dataset.id);
    return;
  }
  const act = t.dataset.st;
  if (act === 'refresh') { S.gap.clear(); loadAll(); }
  else if (act === 'more') { S.limit += PAGE_STEP; renderList(); }
  else if (act === 'gap') toggleGap(t.dataset.id);
  else if (act === 'sort') { S.sort = S.sort === 'desc' ? 'asc' : S.sort === 'asc' ? null : 'desc'; renderList(); }
  else if (act === 'status' || act === 'tipe') {
    const v = t.dataset.v;
    if (act === 'status') S.fStatus = v; else S.fTipe = S.fTipe === v ? 'all' : v;
    S.limit = PAGE_STEP; renderList();
    S.host.querySelector(`[data-st="${act}"][data-v="${v}"]`)?.focus();
  } else if (['copy', 'xlsx', 'csv', 'codes'].includes(act)) {
    const menu = t.closest('details');
    if (menu) menu.open = false;
    doExport(act, menu ? menu.querySelector('summary') : t);
  }
}
function onInput(e) {
  if (!S || !e.target.matches('[data-st="q"]')) return;
  S.q = e.target.value; S.limit = PAGE_STEP; renderList();
}

// ───────── lifecycle ─────────
export function mountSiapTayang({ supabaseUrl, anonKey }) {
  const host = document.getElementById('siap-card');
  if (!host) return;
  S = { url: supabaseUrl, key: anonKey, host, rows: null, loading: true, error: null,
        fStatus: 'READY', fTipe: 'all', q: '', limit: PAGE_STEP,
        sort: 'desc', gap: new Map(), buka: new Set(), antre: [], pekerja: 0 };
  host.innerHTML = SHELL;
  host.addEventListener('click', onClick);
  host.addEventListener('input', onInput);
  loadAll();
}
export function refreshSiapTayang() { if (S) { S.gap.clear(); loadAll(); } }
export function unmountSiapTayang() {
  S = null;
}