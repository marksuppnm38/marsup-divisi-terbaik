// spek-maker/lampiran-ui.js -- tab "Lampiran Set" di Document Maker.
//
// Alur: kode SET (satu per baris, TANPA BATAS) -> komposisi set (produk_set_item) ->
// daftar set yang bisa dikoreksi (judul, deskripsi, qty, urutan, gambar) -> Preview / Unduh
// (1 set = 1 PDF, >1 = ZIP + _LAPORAN.txt). Layout PDF ada di lampiran-pdf.js,
// logika murni (chunk, pagination, cache, laporan) di lampiran-batch.js.
//
// Desain untuk puluhan sampai ratusan set:
//  - Data diambil per potongan (kode 50/request, isi set dipaginasi), bukan satu query raksasa
//    yang diam-diam terpotong di 1000 baris.
//  - Kartu set tertutup secara bawaan; baris item + gambar baru dibuat saat set dibuka.
//  - Gambar dedupe per kode (instrumen yang sama di banyak set diunduh sekali) dan disimpan
//    di cache ber-batas memori, bukan di tiap item.
//  - "Periksa gambar" cuma mengecek ada/tidaknya (tanpa decode) sebelum membuat PDF.
//  - Unduh = antrean: satu set per giliran, progres + Batal, satu set gagal tidak
//    menggagalkan yang lain, ZIP dipecah otomatis kalau terlalu besar, plus _LAPORAN.txt.
// Dependensi umum (toast, loadScript, token, logo, loader gambar, dst) disuntik dari
// index.js lewat `deps` supaya gak ada helper yang digandakan.

import { buildLampiranPdf, loadLampiranFonts, totalQty } from './lampiran-pdf.js';
import { parseKode, chunk, pool, fetchAllPages, ImageCache, perluFlush, uniqueName, buildLaporan, namaFileLampiran } from './lampiran-batch.js';

const DB_CHUNK = 50;              // kode per request ke tabel produk
const SET_CHUNK = 25;             // set per request ke produk_set_item
const ITEM_PAGE = 1000;           // baris per halaman (<= max rows server)
const DB_CONCURRENCY = 3;
const IMG_CONCURRENCY = 6;
const IMG_CACHE_BYTES = 200 * 1024 * 1024;
const ZIP_MAX_BYTES = 250 * 1024 * 1024;   // lewat ini ZIP dipecah otomatis jadi "bagianN"
const AUTO_OPEN_MAX = 3;          // set <= ini langsung terbuka; lebih dari itu tertutup
const SORTS = [['db', 'Urutan di database'], ['kode', 'Kode A–Z'], ['nama', 'Deskripsi A–Z']];

const MARKUP = `
  <style>
    .sm-page .lp-progress { display: block; width: 100%; height: 6px; margin-top: 12px; accent-color: var(--accent); }
    .sm-page .lp-filters { display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; align-items: center; }
    .sm-page .lp-chip {
      font: inherit; font-size: 12px; padding: 4px 10px; cursor: pointer;
      border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--text-secondary);
    }
    .sm-page .lp-chip:hover { border-color: var(--border-strong); color: var(--text); }
    .sm-page .lp-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .sm-page .lp-chip b { font-weight: 600; margin-left: 2px; }
    .sm-page .lp-chip.active { color: var(--accent-text); border-color: var(--accent); background: var(--accent-bg); }
    .sm-page .lp-toolbar { display: flex; gap: 14px; flex-wrap: wrap; margin: 0 0 12px auto; }
    .sm-page .lp-filters .lp-toolbar { margin: 0 0 0 auto; }
    .sm-page .sm-set-head .lp-toggle {
      all: unset; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      width: 22px; height: 22px; border-radius: 6px; color: var(--text-muted);
    }
    .sm-page .sm-set-head .lp-toggle:hover { color: var(--text); background: var(--surface); }
    .sm-page .sm-set-head .lp-toggle:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .sm-page .sm-set-head .lp-toggle i { transition: transform .15s ease; }
    .sm-page .sm-set:not(.is-closed) .lp-toggle i { transform: rotate(90deg); }
    .sm-page .sm-set-head .lp-sub { font-size: 12px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sm-page .sm-set:not(.is-closed) .lp-sub { display: none; }
    .sm-page .sm-set.is-closed .sm-lp-controls, .sm-page .sm-set.is-closed .sm-list { display: none; }
    .sm-page #lpSets .sm-set + .sm-set.is-closed, .sm-page #lpSets .sm-set.is-closed + .sm-set { margin-top: 8px; }
    .sm-page .sm-set.is-closed .sm-set-head { border-radius: var(--radius); margin-bottom: 0; }
    .sm-page .lp-note { font-size: 12px; color: var(--text-muted); margin-top: 8px; }
  </style>
  <div class="card">
    <div class="card-head">
      <div class="icon-box orange"><i class="ti ti-list-details"></i></div>
      <div class="card-head-text">
        <h2>Kode Set</h2>
        <p>Isi set (kode, deskripsi, qty) dan gambar tiap instrumen diambil otomatis dari database.</p>
      </div>
    </div>
    <label class="field-label" for="lpBrand">Brand</label>
    <select id="lpBrand" class="field-input" aria-label="Brand lampiran">
      <option value="robust">ROBUST (PNM)</option>
      <option value="adler">ADLER</option>
    </select>
    <label class="field-label sm-mt-16" for="lpCodes">Kode SET <span class="sm-field-hint">satu per baris, tanpa batas · boleh tempel kolom dari Excel</span></label>
    <textarea id="lpCodes" class="field-input sm-textarea" style="min-height:120px" placeholder="RB-SET-TUMOR-MAMAE-01" aria-label="Kode SET, satu per baris"></textarea>
    <div class="sm-actions sm-mt-16">
      <span id="lpStatus" class="sm-status" role="status" aria-live="polite"></span>
      <button id="lpCancelBtn" type="button" class="btn btn-ghost" data-lp="cancel" style="display:none">Batal</button>
      <button id="lpResolveBtn" type="button" class="btn btn-accent" data-lp="resolve">
        <i class="ti ti-search" aria-hidden="true"></i> Ambil Data
      </button>
    </div>
    <progress id="lpProgress" class="lp-progress" value="0" max="1" style="display:none"></progress>
  </div>

  <div id="lpListCard" class="card sm-mt-16" style="display:none;">
    <div class="card-head">
      <div class="icon-box green"><i class="ti ti-list-check"></i></div>
      <div class="card-head-text">
        <h2>Hasil</h2>
        <p id="lpListSummary"></p>
      </div>
    </div>
    <div class="lp-filters" role="group" aria-label="Filter set">
      <button type="button" class="lp-chip active" data-lp="filter" data-v="all">Semua <b id="lpCntAll"></b></button>
      <button type="button" class="lp-chip" data-lp="filter" data-v="warn">Perlu perhatian <b id="lpCntWarn"></b></button>
      <button type="button" class="lp-chip" data-lp="filter" data-v="ok">Siap <b id="lpCntOk"></b></button>
      <span class="lp-toolbar">
        <button type="button" class="sm-link-btn" data-lp="check-images"><i class="ti ti-photo-search" aria-hidden="true"></i> Periksa gambar</button>
        <button type="button" class="sm-link-btn" data-lp="open-warn"><i class="ti ti-chevrons-down" aria-hidden="true"></i> Buka yang bermasalah</button>
        <button type="button" class="sm-link-btn" data-lp="close-all"><i class="ti ti-chevrons-up" aria-hidden="true"></i> Tutup semua</button>
        <button id="lpDropMissing" type="button" class="sm-link-btn danger" data-lp="drop-missing"><i class="ti ti-x" aria-hidden="true"></i> Buang yang tidak ditemukan</button>
      </span>
    </div>
    <div id="lpSets"></div>
    <div class="sm-actions sm-mt-16">
      <button type="button" class="btn btn-ghost" data-lp="preview-first"><i class="ti ti-eye" aria-hidden="true"></i> Preview</button>
      <button id="lpDownloadBtn" type="button" class="btn btn-primary" data-lp="download-all">
        <i class="ti ti-download" aria-hidden="true"></i> <span id="lpDownloadLabel">Unduh PDF</span>
      </button>
    </div>
    <p id="lpNote" class="lp-note" style="display:none">ZIP berisi 1 PDF per set dan _LAPORAN.txt (daftar set yang gambarnya kosong atau gagal). Kalau ukurannya terlalu besar, ZIP dipecah otomatis jadi beberapa bagian.</p>
  </div>

  <div id="lpPreviewCard" class="card sm-mt-16" style="display:none;">
    <div class="card-head">
      <div class="icon-box blue"><i class="ti ti-photo"></i></div>
      <div class="card-head-text"><h2 id="lpPreviewTitle">Preview</h2></div>
    </div>
    <iframe id="lpPreviewFrame" class="sm-preview" title="Preview PDF lampiran set"></iframe>
  </div>

  <input type="file" id="lpFileInput" accept="image/*" hidden>
`;

const tick = () => new Promise((r) => setTimeout(r, 0));

export function mountLampiran(panel, deps) {
  const {
    toast, loadScript, getToken, el, triggerDownload, cfg,
    loadBucketImage, blobToPngImage, ensureLogos,
  } = deps;
  panel.innerHTML = MARKUP;

  let alive = true;
  let busy = false;
  let cancel = false;
  let sets = [];
  let nextId = 1;
  let runId = 0;
  let previewUrl = null;
  let brand = 'robust';
  let filter = 'all';
  let pendingReplace = null; // { setId, itemId }
  let dirtyTimer = null;
  const dirtyKeys = new Set();
  const offs = [];
  const $ = (id) => panel.querySelector('#' + id);
  const listen = (t, type, fn) => { t.addEventListener(type, fn); offs.push(() => t.removeEventListener(type, fn)); };

  // ---- progres / status ----
  function setProgress(done, total, text) {
    const p = $('lpProgress');
    p.style.display = total ? '' : 'none';
    p.max = total || 1;
    p.value = done;
    $('lpStatus').textContent = text || '';
  }
  function setBusy(b) {
    busy = b;
    $('lpResolveBtn').disabled = b;
    $('lpDownloadBtn').disabled = b;
    $('lpCancelBtn').style.display = b ? '' : 'none';
    if (!b) cancel = false;
  }
  const stale = (myRun) => () => !alive || myRun !== runId || cancel;

  // ---- data ----
  async function rest(path) {
    const token = await getToken();
    const res = await fetch(`${cfg.SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: cfg.ANON_KEY, Authorization: 'Bearer ' + token },
    });
    if (res.status === 401) throw new Error('Sesi login habis, silakan masuk lagi.');
    if (!res.ok) throw new Error('Gagal mengambil data (HTTP ' + res.status + ')');
    return res.json();
  }

  // Kode dipotong 50 per request; isi set dipotong 25 set per request dan dipaginasi sampai habis.
  async function fetchSets(codes, myRun) {
    const quote = (c) => '"' + c.replace(/["\\]/g, '') + '"';
    const produk = [];
    let done = 0;
    const total = codes.length;
    await pool(chunk(codes, DB_CHUNK), DB_CONCURRENCY, async (part) => {
      const list = part.map(quote).join(',');
      const got = await rest(`produk?kode_produk=in.(${encodeURIComponent(list)})&select=id,kode_produk,nama_produk,tipe&limit=${part.length}`);
      for (const p of got) produk.push(p);
      done += part.length;
      if (alive && myRun === runId) setProgress(done, total * 2, `Mencari set… ${done}/${total}`);
    }, stale(myRun));

    const rowsBySet = new Map();
    const ids = produk.map((p) => p.id);
    let doneSets = 0;
    await pool(chunk(ids, SET_CHUNK), DB_CONCURRENCY, async (part) => {
      const got = await fetchAllPages(
        (offset, limit) => rest(`produk_set_item?set_id=in.(${part.join(',')})&select=id,set_id,qty,item:produk_id(kode_produk,kode_asli,nama_produk)&order=id.asc&limit=${limit}&offset=${offset}`),
        ITEM_PAGE,
      );
      for (const r of got) {
        const k = String(r.set_id);
        if (!rowsBySet.has(k)) rowsBySet.set(k, []);
        rowsBySet.get(k).push(r);
      }
      doneSets += part.length;
      if (alive && myRun === runId) setProgress(total + Math.min(doneSets, total), total * 2, `Mengambil isi set… ${Math.min(doneSets, ids.length)}/${ids.length}`);
    }, stale(myRun));
    return { produk, rowsBySet };
  }

  // Judul bawaan: nama set tanpa awalan "SET"/"ROBUST" (logo ROBUST sudah ada di kop). Bisa diedit.
  function judulBawaan(nama) {
    return String(nama || '').trim().replace(/^(SET\s+)?ROBUST\s+/i, '').replace(/^SET\s+/i, '');
  }

  function makeItem(r) {
    const it = r.item || {};
    return {
      id: nextId++,
      kode: it.kode_produk || '(tanpa kode)',
      kodeAsli: it.kode_asli || '',
      deskripsi: String(it.nama_produk || ''),
      qty: r.qty > 0 ? Number(r.qty) : 1,
      dbOrder: r.id,
      manualImage: null,   // gambar yang diunggah manual (satu-satunya yang disimpan di item)
    };
  }

  // ---- gambar ----
  // Status per KODE gambar (dibagi semua set yang memakainya); datanya di cache ber-batas memori.
  const imgCache = new ImageCache(IMG_CACHE_BYTES);
  const known = new Map();      // key -> 'ok' | 'missing'
  const inflight = new Map();   // key -> Promise<image|null>
  const imgKey = (it) => String(it.kodeAsli || it.kode).trim();

  function imgState(it) {
    if (it.manualImage) return 'ok';
    const k = imgKey(it);
    if (inflight.has(k)) return 'loading';
    return known.get(k) || 'unknown';
  }
  const imageOf = (it) => it.manualImage || imgCache.get(imgKey(it)) || null;

  function markDirty(key) {
    dirtyKeys.add(key);
    if (dirtyTimer || !alive) return;
    dirtyTimer = setTimeout(flushDirty, 80);
  }

  function fetchImage(it) {
    if (it.manualImage) return Promise.resolve(it.manualImage);
    const k = imgKey(it);
    const hit = imgCache.get(k);
    if (hit) return Promise.resolve(hit);
    if (known.get(k) === 'missing') return Promise.resolve(null);
    let p = inflight.get(k);
    if (!p) {
      p = loadBucketImage(it)
        .then((img) => { imgCache.set(k, img); known.set(k, 'ok'); return img; }, () => { known.set(k, 'missing'); return null; })
        .finally(() => { inflight.delete(k); markDirty(k); });
      inflight.set(k, p);
      markDirty(k);
    }
    return p;
  }

  // Hanya cek ADA/TIDAK ada (permintaan 1 byte, tanpa decode) -- hemat memori & waktu.
  async function checkImage(it) {
    if (it.manualImage) return;
    const k = imgKey(it);
    if (typeof window.PNM_getSignedUrl !== 'function' || !k || /[\/\\]/.test(k) || k.includes('..')) { await fetchImage(it); return; }
    if (known.get(k) === 'ok') return;
    const ctl = new AbortController();
    try {
      const url = await window.PNM_getSignedUrl('thumbnails', k + '.png');
      const res = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: ctl.signal });
      if (res.ok) known.set(k, 'ok');
      else if (res.status === 400 || res.status === 404) known.set(k, 'missing');
    } catch { /* jaringan gagal -> status tetap belum diketahui */ } finally { ctl.abort(); markDirty(k); }
  }

  async function ensureImages(set, myStop) {
    const out = new Map();
    await pool(set.items, IMG_CONCURRENCY, async (it) => { out.set(it.id, await fetchImage(it)); }, myStop);
    return out;
  }

  async function scanImages() {
    if (busy) return;
    const seen = new Set();
    const targets = [];
    for (const s of sets) for (const it of s.items) {
      const k = imgKey(it);
      if (it.manualImage || seen.has(k) || known.get(k) === 'ok') continue;
      seen.add(k);
      if (known.get(k) === 'missing') known.delete(k);   // cek ulang yang tadinya kosong
      targets.push(it);
    }
    if (!targets.length) { toast('Semua gambar sudah dicek.'); return; }
    const myRun = runId;
    setBusy(true);
    let done = 0;
    try {
      setProgress(0, targets.length, `Memeriksa gambar… 0/${targets.length}`);
      await pool(targets, IMG_CONCURRENCY * 2, async (it) => {
        await checkImage(it);
        setProgress(++done, targets.length, `Memeriksa gambar… ${done}/${targets.length}`);
      }, stale(myRun));
      flushDirty();
      const miss = sets.filter((s) => s.items.some((i) => imgState(i) === 'missing')).length;
      toast(cancel ? 'Pemeriksaan dibatalkan' : (miss ? `${miss} set punya gambar yang kosong` : 'Semua gambar ada'), miss && !cancel ? 'warning' : undefined);
    } finally {
      setBusy(false);
      setProgress(0, 0, '');
      applyFilter();
    }
  }

  // ---- render ----
  const setById = (id) => sets.find((s) => String(s.id) === String(id));
  const itemOf = (set, id) => set && set.items.find((i) => String(i.id) === String(id));
  const cardOf = (set) => panel.querySelector(`.sm-set[data-set="${set.id}"]`);

  function tag(cls, text) {
    const t = el('span', 'sm-tag' + (cls ? ' ' + cls : ''));
    t.appendChild(el('span', 'dot'));
    t.appendChild(el('span', '', text));
    return t;
  }

  function setWarnings(set) {
    const w = [];
    if (!set.found) w.push('kode tidak ada di database');
    else if (set.tipe && set.tipe !== 'SET') w.push('bukan tipe SET');
    if (set.found && !set.items.length) w.push('komposisi set kosong');
    const noImg = set.items.filter((i) => imgState(i) === 'missing').length;
    if (noImg) w.push(`${noImg} gambar belum ada`);
    const noDesc = set.items.filter((i) => !i.deskripsi.trim()).length;
    if (noDesc) w.push(`${noDesc} tanpa deskripsi`);
    const noQty = set.items.filter((i) => !(Number(i.qty) > 0)).length;
    if (noQty) w.push(`${noQty} qty kosong`);
    if (!set.judul.trim()) w.push('judul kosong');
    return w;
  }

  const unchecked = (set) => set.items.filter((i) => { const s = imgState(i); return s === 'unknown' || s === 'loading'; }).length;

  function metaText(set) {
    const n = set.items.length;
    const pages = Math.max(1, Math.ceil(n / 5));
    return `${n} item · total qty ${totalQty(set.items)} · ${pages} halaman`;
  }

  function updateMeta(set) {
    const card = cardOf(set);
    if (!card) return;
    card.querySelector('.lp-meta').textContent = metaText(set);
    card.querySelector('.lp-sub').textContent = set.judul.trim();
    const status = card.querySelector('.lp-status');
    const w = setWarnings(set);
    const u = unchecked(set);
    if (w.length) status.replaceChildren(tag('warn', w.join(' · ')));
    else if (u) status.replaceChildren(tag('', `${u} gambar belum dicek`));
    else status.replaceChildren(tag('ok', 'Siap dicetak'));
  }

  function updateSummary() {
    const found = sets.filter((s) => s.found).length;
    const warn = sets.filter((s) => setWarnings(s).length).length;
    const items = sets.reduce((n, s) => n + s.items.length, 0);
    const keys = new Set(sets.flatMap((s) => s.items.map(imgKey))).size;
    $('lpListSummary').textContent = `${sets.length} kode · ${found} ditemukan · ${items} item · ${keys} gambar unik`;
    $('lpCntAll').textContent = String(sets.length);
    $('lpCntWarn').textContent = String(warn);
    $('lpCntOk').textContent = String(sets.length - warn);
    $('lpDropMissing').style.display = sets.some((s) => !s.found) ? '' : 'none';
    $('lpDownloadLabel').textContent = sets.length > 1 ? 'Unduh ZIP' : 'Unduh PDF';
    $('lpNote').style.display = sets.length > 1 ? '' : 'none';
  }

  function applyFilter() {
    panel.querySelectorAll('.lp-chip').forEach((c) => c.classList.toggle('active', c.dataset.v === filter));
    for (const s of sets) {
      const card = cardOf(s);
      if (!card) continue;
      const w = setWarnings(s).length > 0;
      card.hidden = filter === 'warn' ? !w : filter === 'ok' ? w : false;
    }
  }

  // Dipanggil (ditunda) setelah ada gambar yang selesai dicek/dimuat.
  function flushDirty() {
    dirtyTimer = null;
    if (!alive) return;
    const keys = new Set(dirtyKeys);
    dirtyKeys.clear();
    for (const s of sets) {
      if (s.open && s.rendered) for (const it of s.items) if (keys.has(imgKey(it))) renderRow(s, it);
      updateMeta(s);
    }
    updateSummary();
  }

  function field(label, node, cls) {
    const w = el('label', 'sm-f' + (cls ? ' ' + cls : ''));
    w.appendChild(el('span', '', label));
    w.appendChild(node);
    return w;
  }
  function input(value, f, type = 'text') {
    const i = document.createElement('input');
    i.type = type;
    i.className = 'field-input';
    i.value = value == null ? '' : value;
    i.dataset.f = f;
    if (type === 'number') { i.min = '1'; i.step = '1'; }
    return i;
  }

  function buildRow(set, it, index) {
    const row = el('div', 'sm-row');
    row.dataset.item = String(it.id);
    const state = imgState(it);
    const image = state === 'ok' ? imageOf(it) : null;

    const thumb = el('div', 'sm-thumb');
    if (image) {
      const img = document.createElement('img');
      img.src = image.dataUrl;
      img.alt = '';
      thumb.appendChild(img);
    } else {
      const ic = el('i', state === 'missing' ? 'ti ti-photo-off' : state === 'ok' ? 'ti ti-photo' : 'ti ti-loader-2');
      ic.setAttribute('aria-hidden', 'true');
      thumb.appendChild(ic);
    }

    const main = el('div', 'sm-row-main');
    const head = el('div', 'sm-row-head');
    head.appendChild(el('span', 'sm-kode', `${index + 1}. ${kodeBrand(it.kode)}`));
    if (state === 'ok') head.appendChild(tag('ok', it.manualImage ? 'Gambar manual' : 'Gambar dari bucket'));
    else if (state === 'missing') head.appendChild(tag('warn', 'Gambar belum ada'));
    else head.appendChild(tag('', 'Memuat gambar...'));

    const grid = el('div', 'sm-lp-fields');
    grid.appendChild(field('Deskripsi', input(it.deskripsi, 'deskripsi'), 'sm-lp-desc'));
    grid.appendChild(field('Qty', input(it.qty, 'qty', 'number'), 'sm-lp-qty'));

    const tools = el('div', 'sm-row-tools');
    const mk = (action, icon, label, extra, disabled) => {
      const b = el('button', 'sm-link-btn' + (extra ? ' ' + extra : ''));
      b.type = 'button';
      b.dataset.lp = action;
      b.dataset.set = String(set.id);
      b.dataset.item = String(it.id);
      if (disabled) b.disabled = true;
      const i = el('i', 'ti ' + icon);
      i.setAttribute('aria-hidden', 'true');
      b.appendChild(i);
      b.appendChild(document.createTextNode(' ' + label));
      return b;
    };
    tools.appendChild(mk('replace-image', 'ti-photo-up', 'Ganti gambar'));
    tools.appendChild(mk('move-up', 'ti-arrow-up', 'Naik', '', index === 0));
    tools.appendChild(mk('move-down', 'ti-arrow-down', 'Turun', '', index === set.items.length - 1));
    tools.appendChild(mk('remove-item', 'ti-x', 'Hapus', 'danger'));

    main.append(head, grid, tools);
    row.append(thumb, main);
    return row;
  }

  function renderRow(set, it) {
    const card = cardOf(set);
    const old = card && card.querySelector(`.sm-row[data-item="${it.id}"]`);
    if (!old) return;
    const a = document.activeElement;
    const f = old.contains(a) ? a.dataset.f : null;
    const caret = f && a.selectionStart != null && a.type === 'text' ? a.selectionStart : null;
    const fresh = buildRow(set, it, set.items.indexOf(it));
    old.replaceWith(fresh);
    if (f) {
      const n = fresh.querySelector(`[data-f="${f}"]`);
      if (n) { n.focus(); if (caret != null) try { n.setSelectionRange(caret, caret); } catch { /* ignore */ } }
    }
  }

  function renderRows(set) {
    const card = cardOf(set);
    if (!card) return;
    set.rendered = true;
    const list = card.querySelector('.sm-list');
    list.replaceChildren(...set.items.map((it, i) => buildRow(set, it, i)));
    if (!set.items.length) list.appendChild(el('div', 'sm-lp-empty', 'Belum ada item di set ini.'));
    updateMeta(set);
  }

  function buildSet(set) {
    const card = el('div', 'sm-set' + (set.open ? '' : ' is-closed'));
    card.dataset.set = String(set.id);

    const head = el('div', 'sm-set-head');
    const title = el('div', 'sm-set-title');
    const toggle = el('button', 'lp-toggle');
    toggle.type = 'button';
    toggle.dataset.lp = 'toggle';
    toggle.dataset.set = String(set.id);
    toggle.setAttribute('aria-label', 'Buka atau tutup set ' + set.kode);
    toggle.setAttribute('aria-expanded', set.open ? 'true' : 'false');
    const chev = el('i', 'ti ti-chevron-right');
    chev.setAttribute('aria-hidden', 'true');
    toggle.appendChild(chev);
    title.append(toggle, el('span', 'sm-kode', set.kode), el('span', 'lp-status'), el('span', 'sm-tag lp-meta'));

    const judul = input(set.judul, 'judul');
    judul.placeholder = 'Judul di bawah logo ROBUST';
    const judulF = field('Judul lampiran', judul, 'sm-lp-judul');

    const sortSel = document.createElement('select');
    sortSel.className = 'field-input';
    sortSel.dataset.sort = String(set.id);
    SORTS.forEach(([v, l]) => sortSel.appendChild(new Option(l, v)));
    sortSel.value = set.sort;
    const sortF = field('Urutan', sortSel, 'sm-lp-sort');

    const tools = el('div', 'sm-row-tools');
    const mk = (action, icon, label, extra) => {
      const b = el('button', 'sm-link-btn' + (extra ? ' ' + extra : ''));
      b.type = 'button';
      b.dataset.lp = action;
      b.dataset.set = String(set.id);
      const i = el('i', 'ti ' + icon);
      i.setAttribute('aria-hidden', 'true');
      b.append(i, document.createTextNode(' ' + label));
      return b;
    };
    tools.append(mk('preview-set', 'ti-eye', 'Preview'), mk('remove-set', 'ti-x', 'Hapus set', 'danger'));

    head.append(title, el('div', 'lp-sub'), el('div', 'sm-lp-controls'), tools);
    head.querySelector('.sm-lp-controls').append(judulF, sortF);
    card.append(head, el('div', 'sm-list'));
    return card;
  }

  function renderAll() {
    $('lpListCard').style.display = sets.length ? '' : 'none';
    $('lpSets').replaceChildren(...sets.map(buildSet));
    sets.forEach((s) => { if (s.open) { renderRows(s); ensureImages(s, () => !alive); } else updateMeta(s); });
    updateSummary();
    applyFilter();
    if (!sets.length) hidePreview();
  }

  function toggleSet(set, open) {
    const want = open == null ? !set.open : open;
    if (want === set.open) return;
    set.open = want;
    const card = cardOf(set);
    if (!card) return;
    card.classList.toggle('is-closed', !want);
    card.querySelector('.lp-toggle').setAttribute('aria-expanded', want ? 'true' : 'false');
    if (want) {
      ensureImages(set, () => !alive);        // mulai muat dulu supaya baris langsung tampil "Memuat"
      if (!set.rendered) renderRows(set);
    }
  }

  function applySort(set) {
    if (set.sort === 'kode') set.items.sort((a, b) => a.kode.localeCompare(b.kode, 'en', { numeric: true }));
    else if (set.sort === 'nama') set.items.sort((a, b) => a.deskripsi.localeCompare(b.deskripsi, 'en', { numeric: true }));
    else set.items.sort((a, b) => (a.dbOrder > b.dbOrder ? 1 : a.dbOrder < b.dbOrder ? -1 : 0));
  }

  // Kode di database berawalan RB (ROBUST); versi ADLER berawalan AD (RB10-... -> AD10-..., RBM- -> ADM-).
  const kodeBrand = (kode) => (brand === 'adler' ? String(kode).replace(/^RB/i, 'AD') : kode);

  // ---- PDF ----
  async function prepareEnv() {
    await loadScript(cfg.JSPDF_SRC, cfg.JSPDF_SRI);
    const [fonts, logos] = await Promise.all([loadLampiranFonts(brand), ensureLogos()]);
    if (brand === 'adler' && !logos.adler) throw new Error('Logo ADLER tidak ditemukan di /assets/adler-logo.png');
    return { fonts, logos };
  }

  // imgs: Map(item.id -> image|null) dari ensureImages, supaya pembuatan PDF tidak bergantung
  // pada isi cache yang bisa terbuang di tengah jalan.
  function makeDoc(set, env, imgs) {
    return buildLampiranPdf(window.jspdf.jsPDF, {
      brand,
      judul: set.judul.trim(),
      items: set.items.map((i) => ({
        kode: kodeBrand(i.kode),
        deskripsi: i.deskripsi.trim(),
        qty: Number(i.qty) || 0,
        image: i.manualImage || (imgs && imgs.get(i.id)) || null,
      })),
      logos: env.logos,
      fonts: env.fonts,
    });
  }

  function hidePreview() {
    const f = $('lpPreviewFrame');
    if (f) f.removeAttribute('src');
    const c = $('lpPreviewCard');
    if (c) c.style.display = 'none';
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  }

  async function previewSet(set) {
    if (!set || busy) return;
    try {
      const env = await prepareEnv();
      const imgs = await ensureImages(set, () => !alive);
      if (!alive) return;
      const doc = makeDoc(set, env, imgs);
      const url = URL.createObjectURL(doc.output('blob'));
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = url;
      $('lpPreviewFrame').src = url;
      $('lpPreviewTitle').textContent = 'Preview · ' + set.kode;
      const card = $('lpPreviewCard');
      card.style.display = '';
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      toast(err.message || 'Gagal membuat preview', 'error');
    }
  }

  const stampNow = () => {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  };

  // Antrean pembuatan: satu set per giliran; gambar set berikutnya dimuat selagi set ini dibuat.
  async function downloadAll() {
    if (busy || !sets.length) return;
    const todo = sets.filter((s) => s.found && s.items.length);
    const report = sets.filter((s) => !(s.found && s.items.length))
      .map((s) => ({ kode: s.kode, status: 'dilewati', catatan: s.found ? 'komposisi set kosong' : 'kode tidak ada di database' }));
    if (!todo.length) { toast('Tidak ada set yang bisa dibuat.', 'error', { detail: 'Kode tidak ditemukan atau komposisi set kosong.' }); return; }

    const myRun = runId;
    const stop = () => !alive || cancel;
    const stamp = stampNow();
    const multi = todo.length > 1;
    let zip = null;
    let zipBytes = 0;
    let zipFiles = 0;
    let parts = 0;
    let finished = 0;
    const used = new Set();
    const flushZip = async (final) => {
      if (!zip || !zipFiles) return;
      setProgress(finished, todo.length, 'Mengemas ZIP…');
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      parts++;
      triggerDownload(blob, `lampiran-set-${stamp}${final && parts === 1 ? '' : '-bagian' + parts}.zip`);
      zip = new window.JSZip();
      zipBytes = 0;
      zipFiles = 0;
    };

    setBusy(true);
    try {
      const env = await prepareEnv();
      if (multi) { await loadScript(cfg.JSZIP_SRC, cfg.JSZIP_SRI); zip = new window.JSZip(); }
      let upcoming = ensureImages(todo[0], stop);
      let i = 0;
      for (; i < todo.length && !stop(); i++) {
        const set = todo[i];
        setProgress(i, todo.length, `Membuat ${i + 1}/${todo.length} · ${set.kode}`);
        const imgs = await upcoming;
        upcoming = i + 1 < todo.length ? ensureImages(todo[i + 1], stop) : null;
        try {
          const doc = makeDoc(set, env, imgs);
          if (!multi) {
            triggerDownload(doc.output('blob'), namaFileLampiran(brand, set.judul, set.kode));
          } else {
            const buf = doc.output('arraybuffer');
            const name = uniqueName(used, namaFileLampiran(brand, set.judul, set.kode), (n) => namaFileLampiran(brand, set.judul, set.kode, n));
            if (perluFlush(zipBytes, buf.byteLength, ZIP_MAX_BYTES)) await flushZip(false);
            zip.file(name, buf);
            zipBytes += buf.byteLength;
            zipFiles++;
          }
          const w = setWarnings(set);
          report.push({ kode: set.kode, status: w.length ? 'peringatan' : 'ok', catatan: w.join(' · ') });
        } catch (err) {
          report.push({ kode: set.kode, status: 'gagal', catatan: err.message || 'gagal membuat PDF' });
        }
        finished = i + 1;
        updateMeta(set);
        await tick();          // lepas main thread supaya halaman tidak membeku
      }
      const dibatalkan = i < todo.length;
      for (; i < todo.length; i++) report.push({ kode: todo[i].kode, status: 'belum', catatan: '' });

      if (multi) {
        zip.file('_LAPORAN.txt', buildLaporan(report, { stamp, dibatalkan }));
        zipFiles++;
        await flushZip(true);
      }
      if (!alive || myRun !== runId) return;
      const n = (s) => report.filter((r) => r.status === s).length;
      const lengkap = n('ok');
      const perhatian = n('peringatan') + n('dilewati') + n('gagal');
      if (dibatalkan) toast(`Dibatalkan. ${finished} set sudah terunduh`, 'warning');
      else if (perhatian) toast(`${lengkap + n('peringatan')} set terunduh, ${perhatian} perlu dicek`, 'warning', { detail: multi ? 'Lihat _LAPORAN.txt di dalam ZIP.' : 'Set belum lengkap.' });
      else toast(multi ? `${lengkap} set terunduh` : 'PDF terunduh');
    } catch (err) {
      toast(err.message || 'Gagal membuat PDF', 'error');
    } finally {
      setBusy(false);
      setProgress(0, 0, '');
      applyFilter();
    }
  }

  // ---- actions ----
  async function resolveCodes() {
    if (busy) return;
    const codes = parseKode($('lpCodes').value);
    if (!codes.length) { toast('Isi minimal satu kode SET.', 'error'); return; }
    const myRun = ++runId;
    setBusy(true);
    try {
      setProgress(0, codes.length * 2, `Mencari set… 0/${codes.length}`);
      for (const [k, v] of known) if (v === 'missing') known.delete(k);   // coba lagi yang dulu kosong
      const { produk, rowsBySet } = await fetchSets(codes, myRun);
      if (!alive || myRun !== runId) return;
      const byKode = new Map(produk.map((p) => [String(p.kode_produk).toUpperCase(), p]));
      const open = codes.length <= AUTO_OPEN_MAX;
      sets = codes.map((c) => {
        const p = byKode.get(c.toUpperCase());
        const items = p ? (rowsBySet.get(String(p.id)) || []).map(makeItem) : [];
        const set = {
          id: nextId++, kode: p ? p.kode_produk : c, found: !!p, tipe: p ? String(p.tipe || '').toUpperCase() : '',
          judul: p ? judulBawaan(p.nama_produk) : '', sort: 'db', items, open, rendered: false,
        };
        applySort(set);
        return set;
      });
      filter = 'all';
      hidePreview();
      renderAll();
      const miss = sets.filter((s) => !s.found).length;
      if (miss) toast(`${miss} kode tidak ditemukan`, 'warning', { detail: 'Lihat set bertanda merah di daftar.' });
    } catch (err) {
      toast(err.message || 'Gagal mengambil data', 'error');
    } finally {
      setBusy(false);
      setProgress(0, 0, '');
    }
  }

  async function onFilePicked(file) {
    const p = pendingReplace;
    pendingReplace = null;
    const set = p && setById(p.setId);
    const it = itemOf(set, p && p.itemId);
    if (!it || !file) return;
    try {
      it.manualImage = await blobToPngImage(file);
      renderRow(set, it);
      updateMeta(set);
      updateSummary();
    } catch (err) {
      toast(err.message || 'Gagal membaca gambar', 'error');
    }
  }

  function move(set, it, delta) {
    const i = set.items.indexOf(it);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= set.items.length) return;
    set.items.splice(i, 1);
    set.items.splice(j, 0, it);
    set.sort = 'manual';
    const sel = panel.querySelector(`select[data-sort="${set.id}"]`);
    if (sel) { if (![...sel.options].some((o) => o.value === 'manual')) sel.appendChild(new Option('Urutan manual', 'manual')); sel.value = 'manual'; }
    renderRows(set);
  }

  listen(panel, 'click', (e) => {
    const b = e.target.closest('[data-lp]');
    if (!b || !panel.contains(b) || b.disabled) return;
    const action = b.dataset.lp;
    if (action === 'cancel') { cancel = true; return; }
    if (busy) return;                       // saat antrean berjalan, data tidak boleh berubah
    const set = setById(b.dataset.set);
    const it = itemOf(set, b.dataset.item);
    switch (action) {
      case 'resolve': resolveCodes(); break;
      case 'check-images': scanImages(); break;
      case 'toggle': if (set) toggleSet(set); break;
      case 'close-all': sets.forEach((s) => toggleSet(s, false)); break;
      case 'open-warn': sets.filter((s) => setWarnings(s).length && s.found).slice(0, 30).forEach((s) => toggleSet(s, true)); break;
      case 'filter': filter = b.dataset.v || 'all'; applyFilter(); break;
      case 'drop-missing':
        sets = sets.filter((s) => s.found);
        renderAll();
        break;
      case 'preview-first': previewSet(sets.find((s) => s.found && s.items.length) || sets[0]); break;
      case 'preview-set': previewSet(set); break;
      case 'download-all': downloadAll(); break;
      case 'replace-image':
        if (!it) break;
        pendingReplace = { setId: set.id, itemId: it.id };
        $('lpFileInput').click();
        break;
      case 'move-up': if (it) move(set, it, -1); break;
      case 'move-down': if (it) move(set, it, 1); break;
      case 'remove-item':
        if (!it) break;
        set.items = set.items.filter((x) => x !== it);
        renderRows(set);
        updateSummary();
        break;
      case 'remove-set':
        sets = sets.filter((s) => s !== set);
        renderAll();
        break;
      default: break;
    }
  });

  // edit field: update state tanpa render ulang supaya fokus aman
  listen(panel, 'input', (e) => {
    const n = e.target;
    const f = n.dataset && n.dataset.f;
    if (!f) return;
    const set = setById(n.closest('.sm-set')?.dataset.set);
    if (!set) return;
    if (f === 'judul') { set.judul = n.value; updateMeta(set); return; }
    const it = itemOf(set, n.closest('.sm-row')?.dataset.item);
    if (!it) return;
    if (f === 'qty') it.qty = n.value === '' ? 0 : Number(n.value);
    else it[f] = n.value;
    updateMeta(set);
  });

  listen(panel, 'change', (e) => {
    const n = e.target;
    if (n.id === 'lpBrand') {
      brand = n.value === 'adler' ? 'adler' : 'robust';
      sets.forEach((s) => { if (s.open && s.rendered) renderRows(s); });
      hidePreview();
      return;
    }
    if (n.id === 'lpFileInput') { onFilePicked(n.files && n.files[0]); n.value = ''; return; }
    if (n.dataset && n.dataset.sort) {
      const set = setById(n.dataset.sort);
      if (!set || n.value === 'manual') return;
      set.sort = n.value;
      applySort(set);
      renderRows(set);
    }
  });

  listen(panel, 'keydown', (e) => {
    if (e.target.id === 'lpCodes' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); resolveCodes(); }
  });

  return function unmountLampiran() {
    alive = false;
    cancel = true;
    runId++;
    if (dirtyTimer) { clearTimeout(dirtyTimer); dirtyTimer = null; }
    offs.forEach((off) => off());
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    imgCache.clear();
    known.clear();
    inflight.clear();
    sets = [];
    pendingReplace = null;
  };
}
