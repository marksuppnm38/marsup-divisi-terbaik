// Pembanding (tombol "Bandingkan" di kartu hasil Cari Produk, semua jenis produk).
// Dua sisi A dan B; masing-masing produk atau Clipboard. Mode ditentukan otomatis (lihat compare-core.js):
//   Atribut   : dua produk kepala-lawan-kepala (nama, spesifikasi, harga, brand, stok, ...), hanya yang beda disorot.
//   Komposisi : isi SET vs Clipboard atau SET vs SET, item disejajarkan, lalu draft "SET baru berbasis SET induk".
//               Tiap pasangan item punya "Detail": panel head-to-head satuan (render yang sama dengan mode Atribut),
//               datanya baru diambil saat diklik.
// Tidak ada yang disimpan ke database. Hasil hanya disalin (Excel/Sheets, atau Tempel Komposisi di Product Manager).
// Data komposisi: RPC bandingkan_input_set (sama dengan tab Cari SET). Logika murni: compare-core.js + set-banding-logic.js.
import { pesanError } from '../../../shared/pesan-error.js';
import { bangunBaris, hitungDraft, ringkasDraft, toTsv, toHtml, draftToTsv } from './set-banding-logic.js';
import {
  modeTersedia, isSetRow, profilProduk, bandingAtribut, teksSelisih, fmtRp, singkat,
  atributToTsv, atributToHtml, pilihanKomposisi, petaDariItemSet, setVsSetToTsv, setVsSetToHtml,
  hurufSisi, chipPasangan, potongNama, potongKode, urutKandidat
} from './compare-core.js';
import { tokensToHtml } from './auto-konversi/bandingkan.js';

export function installSetBanding(S) {
  const esc = s => S.escapeHtmlAttr(s == null ? '' : String(s));

  // ── state ─────────────────────────────────────────────────────────────────────────────────
  let A = null, B = null;          // sisi: { kind:'produk', row } | { kind:'clipboard' }
  let tab = 'komposisi';           // komposisi | atribut
  let hanyaBeda = true;            // mode atribut
  let filter = 'perlu';            // mode komposisi: perlu | semua | sama
  let kom = null;                  // { rows, ctx, detail }  hasil komposisi aktif; detail: Map indeks baris -> panel yang pernah dibuka
  let kembali = null;              // keadaan Bandingkan SET saat sedang melihat perbandingan lengkap satu pasangan
  let overlay = null, pickerUntuk = null, pin = null, tray = null;
  let muatId = 0;
  let gbr = { a: undefined, b: undefined }; // url gambar per sisi: undefined = memuat, '' = belum ada gambar
  let gambarBuka = true;
  const extraCache = new Map();    // kode -> { id, spesifikasi, berat_gram }
  const rpcCache = new Map();      // kunci -> baris RPC

  const labSisi = s => (!s ? '' : s.kind === 'clipboard' ? 'Clipboard' : (s.row.nama_produk || s.row.kode_produk || ''));
  const clipKodeList = () => [...clipMap().keys()];
  function clipMap() {
    const m = new Map();
    (S.clipboard || []).forEach(c => {
      const kode = c.kode_produk; // kode_produk (RB…), sama dengan kode di isi SET. kode_asli = kode vendor, bukan yang kita jual.
      if (kode && !m.has(kode)) m.set(kode, { nama: c.nama_produk || '', qty: c.qty });
    });
    return m;
  }

  // ── data ──────────────────────────────────────────────────────────────────────────────────
  async function muatRow(kode) {
    const dari = S.getProduk ? S.getProduk(kode) : null;
    if (dari) return dari;
    const { produk } = await S.findProdukByKodeExact(kode);
    return produk || null;
  }

  // id + spesifikasi + berat dari tabel produk. Kolom opsional: kalau gagal, jatuh ke id saja supaya perbandingan tetap jalan.
  async function muatExtra(row) {
    const kode = row.kode_produk;
    if (extraCache.has(kode)) return extraCache.get(kode);
    let extra = { id: row.id || null, spesifikasi: '', berat_gram: null };
    for (const kolom of ['id,spesifikasi,berat_gram', 'id']) {
      try {
        const r = await S.sesiFetch(`produk?kode_produk=eq.${encodeURIComponent(kode)}&select=${kolom}&limit=1`);
        if (!r.ok) continue;
        const p = (await r.json())[0];
        if (p) { extra = { id: p.id ?? extra.id, spesifikasi: p.spesifikasi || '', berat_gram: p.berat_gram ?? null }; break; }
      } catch (_) { /* coba kolom yang lebih sedikit */ }
    }
    extraCache.set(kode, extra);
    return extra;
  }

  async function isiListSisi(sisi) {
    if (sisi.kind === 'clipboard') return clipMap();
    return petaDariItemSet(await S.getSetItems(sisi.row.kode_produk));
  }

  const opsiTol = () => {
    const tolEl = document.getElementById('setcari-tol'), tcEl = document.getElementById('setcari-tc-chk');
    return { tol: tolEl ? Number(tolEl.value) : 5.01, tc: !!(tcEl && tcEl.checked) };
  };

  // ── salin ─────────────────────────────────────────────────────────────────────────────────
  // HTML + TSV sekaligus: Excel/Sheets/Word memakai HTML (tabel bergaris), editor teks memakai TSV.
  async function salin(plain, html, pesan) {
    try {
      if (html && window.ClipboardItem && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([plain], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        })]);
      } else await navigator.clipboard.writeText(plain);
      S.showToast(pesan);
    } catch (e) { S.showToast('Gagal menyalin: ' + pesanError(e), 'error'); }
  }
  function salinTabel() {
    if (tab === 'atribut' && atr) {
      salin(atributToTsv(atr, labSisi(A), labSisi(B), hanyaBeda), atributToHtml(atr, labSisi(A), labSisi(B), hanyaBeda),
        'Tabel perbandingan disalin. Siap ditempel ke Excel atau Google Sheets.');
    } else if (kom) {
      const { rows, ctx } = kom;
      const clip = ctx.listKind === 'clipboard';
      salin(clip ? toTsv(rows, ctx.namaSet) : setVsSetToTsv(rows, ctx), clip ? toHtml(rows, ctx.namaSet) : setVsSetToHtml(rows, ctx),
        'Tabel perbandingan disalin. Siap ditempel ke Excel atau Google Sheets.');
    }
  }
  function salinDraft() {
    if (!kom) return;
    const items = hitungDraft(kom.rows);
    const html = `<table>${items.map(i => `<tr><td>${esc(i.kode)}</td><td>${i.qty}</td></tr>`).join('')}</table>`;
    salin(draftToTsv(items), html, `Komposisi SET baru (${items.length} item) disalin. Tempel melalui Manajemen Produk › Tempel Komposisi.`);
  }

  // ── muat + hitung ─────────────────────────────────────────────────────────────────────────
  let atr = null; // hasil bandingAtribut aktif

  async function hitung() {
    const id = ++muatId;
    kom = null; atr = null;
    muatGambar(id); // paralel dengan perhitungan, tidak menahan tabel
    const mode = modeTersedia(A, B);
    render(); // kerangka + "Membandingkan…"
    if (!mode.atribut && !mode.komposisi) { render(); return; }
    try {
      // 1) lengkapi tiap sisi produk (id, spesifikasi, berat)
      const ex = {};
      for (const [k, s] of [['a', A], ['b', B]]) if (s.kind === 'produk') ex[k] = await muatExtra(s.row);
      if (id !== muatId) return;
      // 2) atribut
      if (mode.atribut) {
        const firm = r => S.isProdukFirm(r);
        atr = bandingAtribut(profilProduk(A.row, ex.a, firm), profilProduk(B.row, ex.b, firm));
      }
      // 3) komposisi
      if (mode.komposisi) {
        const setSisi = mode.setSisi === 'a' ? A : B, listSisi = mode.setSisi === 'a' ? B : A;
        const setEx = mode.setSisi === 'a' ? ex.a : ex.b;
        if (!setEx || !setEx.id) throw new Error('SET tidak ditemukan');
        const peta = await isiListSisi(listSisi);
        if (id !== muatId) return;
        if (!peta.size) throw new Error(listSisi.kind === 'clipboard' ? 'Clipboard masih kosong. Tambahkan item permintaan terlebih dahulu.' : 'SET pembanding tidak punya item.');
        const kodeList = [...peta.keys()], o = opsiTol();
        const kunci = [setEx.id, kodeList.join('|'), o.tol, o.tc].join('#');
        let data = rpcCache.get(kunci);
        if (!data) {
          const res = await S.rpc('bandingkan_input_set', { p_set_id: Number(setEx.id), kode_list: kodeList, p_toleransi_mm: o.tol, p_lintas_tc: o.tc });
          if (res.error) throw new Error(res.error.message || 'Gagal membandingkan');
          data = res.data || [];
          rpcCache.set(kunci, data);
        }
        if (id !== muatId) return;
        const namaSet = setSisi.row.nama_produk || setSisi.row.kode_produk;
        const ctx = {
          listKind: listSisi.kind === 'clipboard' ? 'clipboard' : 'set', setDiKiri: mode.setSisi === 'a',
          namaSet, labSet: singkat(namaSet, 28), labList: listSisi.kind === 'clipboard' ? 'Clipboard' : singkat(labSisi(listSisi), 28),
          nItemList: peta.size
        };
        kom = { rows: bangunBaris(data, peta), ctx, detail: new Map() };
      }
      if (!mode.komposisi || (tab === 'komposisi' && !kom)) tab = 'atribut';
      if (tab === 'atribut' && !mode.atribut) tab = 'komposisi';
      render();
    } catch (err) {
      if (id !== muatId) return;
      overlay.querySelector('#cmp-body').innerHTML = `<div class="sb-empty">Perbandingan gagal: ${esc(pesanError(err).replace(/\.$/, ''))}. Ganti sisi atau tutup jendela ini lalu coba kembali.</div>`;
      ['#cmp-tabs', '#cmp-cover', '#cmp-bar', '#cmp-draft'].forEach(q => { overlay.querySelector(q).innerHTML = ''; });
    }
  }

  // Gambar produk (bucket 'thumbnails' privat): helper yang sama dengan Converter/Dictionary, satu request untuk dua sisi.
  async function muatGambar(id) {
    gbr = { a: undefined, b: undefined };
    const tugas = [['a', A], ['b', B]].filter(([, x]) => x && x.kind === 'produk');
    if (tugas.length < 2 || !S.resolveThumbUrls) { renderGambar(); return; }
    renderGambar();
    try {
      const peta = await S.resolveThumbUrls(tugas.map(([, x]) => x.row));
      if (id !== muatId) return;
      tugas.forEach(([k, x]) => { gbr[k] = peta.get(S.thumbKeyForItem(x.row)) || ''; });
    } catch (_) {
      if (id !== muatId) return;
      tugas.forEach(([k]) => { gbr[k] = ''; });
    }
    renderGambar();
  }
  function renderGambar() {
    if (!overlay) return;
    const el = overlay.querySelector('#cmp-gambar');
    const dua = A && B && A.kind === 'produk' && B.kind === 'produk';
    if (!dua || tab !== 'atribut') { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const kotak = (k, x) => {
      const u = gbr[k], nama = x.row.nama_produk || x.row.kode_produk;
      const isi = u === undefined ? '<span class="sb-none">Memuat gambar…</span>'
        : u ? `<button type="button" class="cmp-zoom" data-act="gbr-full" title="Lihat A dan B berdampingan layar penuh (L)" aria-label="Lihat gambar A dan B berdampingan layar penuh"><img src="${esc(u)}" alt="${esc(nama)}"></button>`
        : '<span class="sb-none">Belum ada gambar</span>';
      return `<figure class="cmp-fig"><span class="cmp-side-k">${k.toUpperCase()}</span><div class="cmp-fig-box">${isi}</div></figure>`;
    };
    const bisaFull = gambarBuka && gbr.a && gbr.b;
    const ikonFull = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>';
    el.innerHTML = `<div class="cmp-gbr-bar"><button type="button" class="sb-link cmp-gbr-toggle" data-act="gbr-toggle" aria-expanded="${gambarBuka}"><i class="ti ti-chevron-${gambarBuka ? 'down' : 'right'}" aria-hidden="true"></i> Gambar produk</button></div>`
      + (gambarBuka ? `<div class="cmp-figs">${kotak('a', A)}${kotak('b', B)}${bisaFull ? `<button type="button" class="cmp-fs" data-act="gbr-full" title="Layar penuh (L)" aria-label="Layar penuh">${ikonFull}</button>` : ''}</div>` : '');
    el.querySelectorAll('img').forEach(im => im.addEventListener('error', () => {
      const box = im.closest('.cmp-fig-box'); if (box) box.innerHTML = '<span class="sb-none">Gambar tidak bisa dimuat</span>';
    }));
  }

  // Layar penuh: A dan B head-to-head (seperti mode compare Lightroom). Esc, klik latar, atau L menutup.
  let lightbox = null, lbFokusBalik = null;
  function tutupLayarPenuh() {
    if (!lightbox || !lightbox.classList.contains('on')) return;
    lightbox.classList.remove('on');
    document.removeEventListener('keydown', onLbKey, true);
    if (lbFokusBalik && lbFokusBalik.isConnected) lbFokusBalik.focus();
  }
  function onLbKey(e) {
    if (e.key === 'Escape' || e.key === 'l' || e.key === 'L') { e.preventDefault(); e.stopPropagation(); tutupLayarPenuh(); }
  }
  function bukaLayarPenuh() {
    if (!A || !B || A.kind !== 'produk' || B.kind !== 'produk' || !gbr.a || !gbr.b) return;
    tampilLayarPenuh(A, B, gbr.a, gbr.b);
  }
  function tampilLayarPenuh(a, b, urlA, urlB) {
    if (!lightbox) {
      lightbox = document.createElement('div');
      lightbox.className = 'cmp-lb';
      lightbox.setAttribute('role', 'dialog');
      lightbox.setAttribute('aria-modal', 'true');
      lightbox.setAttribute('aria-label', 'Perbandingan gambar A dan B');
      lightbox.addEventListener('click', e => { if (!e.target.closest('.cmp-lb-img')) tutupLayarPenuh(); });
      (document.getElementById('app-root') || document.body).appendChild(lightbox);
    }
    const panel = (k, x, u) => `<figure class="cmp-lb-fig"><div class="cmp-lb-img">${u ? `<img src="${esc(u)}" alt="${esc(x.row.nama_produk || x.row.kode_produk)}">` : '<span class="sb-none">Belum ada gambar</span>'}</div><figcaption><span class="cmp-side-k">${k.toUpperCase()}</span>${esc(x.row.nama_produk || x.row.kode_produk)}<span class="cmp-lb-kode">${esc(x.row.kode_produk)}</span></figcaption></figure>`;
    lightbox.innerHTML = `<button type="button" class="cmp-lb-x" aria-label="Tutup layar penuh (Esc)"><i class="ti ti-x"></i><span class="cmp-lb-x-t">Esc</span></button><div class="cmp-lb-grid">${panel('a', a, urlA)}${panel('b', b, urlB)}</div>`;
    lightbox.querySelector('.cmp-lb-x').addEventListener('click', tutupLayarPenuh);
    lbFokusBalik = document.activeElement;
    lightbox.classList.add('on');
    document.addEventListener('keydown', onLbKey, true);
    lightbox.querySelector('.cmp-lb-x').focus();
  }

  // ── DOM ───────────────────────────────────────────────────────────────────────────────────
  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.id = 'set-banding-modal';
    overlay.innerHTML = `<div class="modal-box sb-box" role="dialog" aria-modal="true" aria-labelledby="cmp-title">
      <header class="sb-head">
        <div class="cmp-head-l">
          <button type="button" class="sb-link cmp-back" id="cmp-back" hidden><i class="ti ti-arrow-left"></i> Kembali ke Bandingkan SET</button>
          <h3 class="sb-title" id="cmp-title">Bandingkan</h3>
        </div>
        <button type="button" class="sb-x" id="cmp-close" aria-label="Tutup"><i class="ti ti-x"></i></button>
      </header>
      <div class="cmp-sides" id="cmp-sides"></div>
      <div class="cmp-main" id="cmp-main">
        <div class="cmp-picker" id="cmp-picker" hidden>
          <input type="search" id="cmp-q" class="cmp-q" placeholder="Cari nama atau kode produk (min. 3 huruf)" autocomplete="off" aria-label="Cari produk pembanding">
          <div class="cmp-picker-list" id="cmp-picker-list"></div>
        </div>
        <div class="cmp-gambar" id="cmp-gambar" hidden></div>
        <div class="sb-cover" id="cmp-cover"></div>
        <div class="cmp-stick" id="cmp-stick">
          <div class="sb-tabs cmp-tabs" id="cmp-tabs" role="tablist" aria-label="Mode"></div>
          <div class="sb-bar" id="cmp-bar"></div>
        </div>
        <div class="cmp-body" id="cmp-body"></div>
      </div>
      <footer class="sb-foot">
        <div class="sb-draft" id="cmp-draft" aria-live="polite"></div>
        <div class="sb-btns">
          <button type="button" class="sb-btn" id="cmp-copy-tabel" title="Tabel lengkap, siap ditempel ke Excel atau Google Sheets"><i class="ti ti-table-export"></i> Salin tabel perbandingan</button>
          <button type="button" class="sb-btn primary" id="cmp-copy-draft" hidden title="Kode dan qty komposisi SET baru. Tempel melalui Manajemen Produk › Tempel Komposisi"><i class="ti ti-copy"></i> Salin komposisi SET baru</button>
        </div>
      </footer>
    </div>`;
    (document.getElementById('app-root') || document.body).appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) tutup(); });
    overlay.addEventListener('keydown', e => {
      if ((e.key === 'l' || e.key === 'L') && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { if (gbr.a && gbr.b) { e.preventDefault(); bukaLayarPenuh(); } return; }
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (pickerUntuk) { tutupPicker(); return; }
      if (kembali) { kembaliKeSet(); return; }
      tutup();
    });
    overlay.querySelector('#cmp-close').addEventListener('click', tutup);
    overlay.querySelector('#cmp-back').addEventListener('click', kembaliKeSet);
    overlay.querySelector('#cmp-copy-tabel').addEventListener('click', salinTabel);
    overlay.querySelector('#cmp-copy-draft').addEventListener('click', salinDraft);
    overlay.querySelector('#cmp-body').addEventListener('click', onBodyClick);
    overlay.querySelector('#cmp-body').addEventListener('change', onBodyChange);
    overlay.querySelector('#cmp-sides').addEventListener('click', onSidesClick);
    overlay.querySelector('#cmp-gambar').addEventListener('click', e => {
      if (e.target.closest('[data-act="gbr-toggle"]')) { gambarBuka = !gambarBuka; renderGambar(); }
      else if (e.target.closest('[data-act="gbr-full"]')) bukaLayarPenuh();
    });
    overlay.querySelector('#cmp-tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      tab = b.dataset.tab; render();
    });
    overlay.querySelector('#cmp-bar').addEventListener('click', onBarClick);
    if (typeof ResizeObserver === 'function') {
      const main = overlay.querySelector('#cmp-main'), stick = overlay.querySelector('#cmp-stick');
      new ResizeObserver(() => main.style.setProperty('--stick-h', stick.offsetHeight + 'px')).observe(stick);
    }
    const q = overlay.querySelector('#cmp-q');
    let t = null;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => cariPicker(q.value), 300); });
    overlay.querySelector('#cmp-picker-list').addEventListener('click', onPickerClick);
    return overlay;
  }
  function tutup() { tutupLayarPenuh(); if (overlay) overlay.classList.remove('open'); tutupPicker(); kembali = null; }

  function onSidesClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'tukar') { [A, B] = [B, A]; hitung(); }
    else if (b.dataset.act === 'ganti') bukaPicker(b.dataset.sisi);
  }
  function onBarClick(e) {
    const b = e.target.closest('[data-bulk],[data-beda]'); if (!b) return;
    if (b.dataset.beda) { hanyaBeda = b.dataset.beda === '1'; render(); return; }
    if (!kom) return;
    const [dari, ke] = b.dataset.bulk.split(':');
    kom.rows.forEach(r => { if (r.status === dari || (dari === 'sub' && (r.status === 'substitusi' || r.status === 'beda_ukuran'))) r.aksi = ke; });
    render();
  }
  function onBodyClick(e) {
    const b = e.target.closest('[data-aksi],[data-detail],[data-sama],[data-lengkap],[data-ulang],[data-buka]');
    if (!b || !kom) return;
    const d = b.dataset;
    if (d.detail != null) { bukaTutupDetail(Number(d.detail)); return; }
    if (d.buka != null) { if (!String(window.getSelection())) bukaTutupDetail(Number(d.buka)); return; } // klik kartu; memblok teks untuk disalin tidak membuka
    if (d.ulang != null) { muatDetail(Number(d.ulang)); return; }
    if (d.sama != null) {
      const st = kom.detail.get(Number(d.sama));
      if (st) { st.semua = !st.semua; isiPanel(Number(d.sama)); const t = elPanel(Number(d.sama))?.querySelector('[data-sama]'); if (t) t.focus({ preventScroll: true }); }
      return;
    }
    if (d.lengkap != null) { bukaLengkap(Number(d.lengkap)); return; }
    const r = kom.rows[Number(d.i)];
    if (!r) return;
    r.aksi = d.aksi; render();
    const lagi = overlay.querySelector(`#cmp-body [data-i="${d.i}"][data-aksi="${d.aksi}"]`);
    if (lagi) lagi.focus({ preventScroll: true });
  }

  // ── detail per pasangan ───────────────────────────────────────────────────────────────────
  // Kode item di sisi A dan B untuk satu baris (SET induk bisa ada di B kalau A = Clipboard).
  // lawan = item sisi seberang yang dipilih sendiri, untuk baris yang tidak punya pasangan ("Hanya di A/B").
  const kodePasangan = (r, ctx, lawan) => {
    const setKode = r.status === 'hanya_input' ? lawan : r.setKode;
    const inKode = r.status === 'hanya_set' ? lawan : r.inKode;
    return ctx.setDiKiri ? [setKode, inKode] : [inKode, setKode];
  };
  const tanpaPasangan = r => r.status === 'hanya_set' || r.status === 'hanya_input';

  // Item di sisi seberang yang bisa dipilih. bebas = juga tidak punya pasangan (grup teratas).
  function kandidatLawan(r) {
    if (!tanpaPasangan(r)) return [];
    const dariDaftar = r.status === 'hanya_input'; // baris sisi daftar -> lawannya item SET, dan sebaliknya
    const semua = kom.rows
      .filter(x => x.status !== r.status && x.status !== 'tidak_dikenal')
      .map(x => ({ kode: dariDaftar ? x.setKode : x.inKode, nama: (dariDaftar ? x.setNama : x.inNama) || '', bebas: tanpaPasangan(x) }))
      .filter(k => k.kode);
    return urutKandidat(dariDaftar ? r.inNama : r.setNama, semua);
  }
  const elPanel = i => overlay.querySelector(`#cmp-pn-${i}`);

  async function muatProdukDetail(kode) {
    const m = await S.muatProduk(kode);
    if (!m.ok) throw new Error(m.status === 'tidak_ditemukan' ? `${kode} tidak ditemukan di katalog` : `${kode}: ${m.detail || 'gagal dimuat'}`);
    const row = { ...m.produk };
    if (row.stok_status === undefined || row.stok_pending) {
      try { await S.enrichResultsWithStok([row]); row.stok_pending = false; } catch (_) { /* stok hanya pelengkap */ }
    }
    return row;
  }

  async function muatDetail(i) {
    const k = kom;
    const st = k.detail.get(i);
    const urutan = st.urutan = (st.urutan || 0) + 1;
    st.status = 'muat'; isiPanel(i);
    try {
      const rows = await Promise.all(kodePasangan(k.rows[i], k.ctx, st.lawan).map(muatProdukDetail));
      const ex = await Promise.all(rows.map(muatExtra));
      const firm = r => S.isProdukFirm(r);
      if (st.urutan !== urutan) return; // pembanding sudah diganti selagi memuat
      st.rows = rows;
      st.atr = bandingAtribut(profilProduk(rows[0], ex[0], firm), profilProduk(rows[1], ex[1], firm));
      st.status = 'ok';
    } catch (err) { if (st.urutan !== urutan) return; st.status = 'gagal'; st.pesan = pesanError(err); }
    if (kom === k) isiPanel(i); // sisi sudah diganti / dihitung ulang: hasilnya dibuang
  }

  // Panel disisipkan / dilepas di barisnya saja, supaya posisi gulir dan fokus tombol tidak hilang.
  function bukaTutupDetail(i) {
    let st = kom.detail.get(i);
    if (!st) { st = { buka: false, semua: false, status: '' }; kom.detail.set(i, st); }
    st.buka = !st.buka;
    const tombol = overlay.querySelector(`#cmp-body [data-detail="${i}"]`);
    const baris = tombol.closest('.cmp-r');
    tombol.setAttribute('aria-expanded', String(st.buka));
    tombol.querySelector('i').className = `ti ti-chevron-${st.buka ? 'up' : 'down'}`;
    if (!st.buka) { const p = elPanel(i); if (p) p.remove(); return; }
    baris.insertAdjacentHTML('beforeend', panelHtml(i));
    if (tanpaPasangan(kom.rows[i]) && !st.lawan) { elPanel(i).querySelector('select').focus({ preventScroll: true }); return; }
    if (st.status !== 'ok' && st.status !== 'muat') muatDetail(i);
  }

  function onBodyChange(e) {
    const s = e.target.closest('[data-lawan]');
    if (!s || !kom) return;
    const i = Number(s.dataset.lawan), st = kom.detail.get(i);
    st.lawan = s.value; st.semua = false;
    if (st.lawan) muatDetail(i);
    else { st.urutan = (st.urutan || 0) + 1; st.status = ''; isiPanel(i); }
    elPanel(i).querySelector('select').focus({ preventScroll: true });
  }

  function isiPanel(i) {
    const p = overlay && elPanel(i);
    if (p) p.outerHTML = panelHtml(i);
  }

  function pemilihLawanHtml(i) {
    const r = kom.rows[i], st = kom.detail.get(i), h = hurufSisi(kom.ctx);
    const huruf = r.status === 'hanya_set' ? h.list : h.set;
    const semua = kandidatLawan(r);
    const grup = (judul, daftar) => (daftar.length ? `<optgroup label="${esc(judul)}">${daftar.map(k => `<option value="${esc(k.kode)}"${st.lawan === k.kode ? ' selected' : ''}>${esc(k.nama || k.kode)} (${esc(k.kode)})</option>`).join('')}</optgroup>` : '');
    return `<label class="cmp-pn-pick"><span>Bandingkan dengan item di ${huruf}</span><select data-lawan="${i}"><option value="">Pilih item…</option>${grup(`Hanya di ${huruf}`, semua.filter(k => k.bebas))}${grup('Sudah berpasangan', semua.filter(k => !k.bebas))}</select></label>`;
  }

  function panelHtml(i) {
    const st = kom.detail.get(i);
    const pemilih = tanpaPasangan(kom.rows[i]) ? pemilihLawanHtml(i) : '';
    const bungkus = isi => `<div class="cmp-pn" id="cmp-pn-${i}" role="region" aria-label="Perbandingan detail item">${pemilih}${isi}</div>`;
    if (pemilih && !st.lawan) return bungkus('<div class="cmp-pn-msg">Hanya untuk melihat perbedaan. Pilihan Masuk SET baru tidak ikut berubah.</div>');
    if (st.status === 'gagal') return bungkus(`<div class="cmp-pn-msg">Detail gagal dimuat: ${esc(st.pesan)}. <button type="button" class="sb-link" data-ulang="${i}">Coba lagi</button></div>`);
    if (st.status !== 'ok') return bungkus('<div class="cmp-pn-msg">Mengambil harga dan stok…</div>');
    // "Nama" tidak diulang kalau kedua kartu sudah tampil di baris itu; identitas diringkas jadi satu baris redup.
    const isi = st.atr.rows.filter(r => (pemilih || r.key !== 'nama') && !r.identitas);
    const beda = isi.filter(r => r.dihitung);
    const sama = isi.filter(r => !r.dihitung && !((r.a == null || r.a === '') && (r.b == null || r.b === '')));
    const ident = ['kode', 'akd'].map(k => st.atr.rows.find(r => r.key === k));
    const sisi = k => esc(ident.map(r => r[k]).filter(Boolean).join(' · ') || '—');
    const toggle = sama.length ? `<button type="button" class="sb-link" data-sama="${i}" aria-expanded="${st.semua}">${st.semua ? 'Sembunyikan' : 'Tampilkan'} ${sama.length} atribut yang sama</button>` : '';
    return bungkus(`
      ${ringkasanHtml(st.atr, { ringkas: true, aksi: `<button type="button" class="sb-link cmp-pn-full" data-lengkap="${i}">Buka perbandingan lengkap</button>` })}
      ${tabelAtributHtml(st.atr, st.semua ? beda.concat(sama) : beda)}
      <div class="cmp-grid cmp-row identitas"><div class="cmp-lab">Kode · AKD</div><div class="cmp-val">${sisi('a')}</div><div class="cmp-val">${sisi('b')}</div><div class="cmp-sel"></div></div>
      ${toggle}`);
  }

  // Modal satuan yang sama, A dan B terisi pasangan ini. Keputusan di Bandingkan SET disimpan untuk "Kembali".
  function bukaLengkap(i) {
    const st = kom.detail.get(i);
    if (!st || st.status !== 'ok') return;
    kembali = { A, B, tab, filter, hanyaBeda, kom, atr, i, scroll: overlay.querySelector('#cmp-main').scrollTop };
    A = { kind: 'produk', row: st.rows[0] }; B = { kind: 'produk', row: st.rows[1] };
    tab = 'atribut'; hanyaBeda = true;
    overlay.querySelector('#cmp-main').scrollTop = 0;
    hitung(); // render pertama menampilkan tombol Kembali
    overlay.querySelector('#cmp-back').focus({ preventScroll: true });
  }
  function kembaliKeSet() {
    if (!kembali) return;
    const k = kembali; kembali = null;
    const id = ++muatId; // batalkan perhitungan perbandingan satuan yang mungkin masih berjalan
    ({ A, B, tab, filter, hanyaBeda, kom, atr } = k);
    tutupPicker();
    muatGambar(id);
    render();
    overlay.querySelector('#cmp-main').scrollTop = k.scroll;
    const t = overlay.querySelector(`#cmp-body [data-detail="${k.i}"]`);
    if (t) t.focus({ preventScroll: true });
  }

  // ── picker sisi ───────────────────────────────────────────────────────────────────────────
  function bukaPicker(sisi) {
    pickerUntuk = sisi;
    const p = overlay.querySelector('#cmp-picker');
    p.hidden = false;
    overlay.querySelector('#cmp-picker-list').innerHTML = pilihanClipboardHtml();
    const q = overlay.querySelector('#cmp-q');
    q.value = ''; q.focus();
  }
  function tutupPicker() { pickerUntuk = null; if (overlay) overlay.querySelector('#cmp-picker').hidden = true; }
  function pilihanClipboardHtml() {
    const lain = pickerUntuk === 'a' ? B : A;
    if (lain && lain.kind === 'clipboard') return '';
    const n = clipKodeList().length;
    return n ? `<button type="button" class="cmp-pick cmp-pick-clip" data-pilih="clipboard"><i class="ti ti-clipboard-list"></i><span class="cmp-pick-nama">Clipboard</span><span class="cmp-pick-kode">${n} item</span></button>` : '';
  }
  let pickerRows = [];
  async function cariPicker(teks) {
    const q = String(teks || '').trim();
    const list = overlay.querySelector('#cmp-picker-list');
    if (q.length < 3) { pickerRows = []; list.innerHTML = pilihanClipboardHtml(); return; }
    list.innerHTML = pilihanClipboardHtml() + '<div class="sb-empty">Mencari…</div>';
    const untuk = q;
    try {
      const { data, error } = await S.rpc('search_produk_dengan_harga', { q, p_tipe: null, only_akd: false, only_kfa: false });
      if (overlay.querySelector('#cmp-q').value.trim() !== untuk) return; // sudah berganti ketikan
      if (error) throw new Error(error.message || 'Gagal mencari');
      pickerRows = (data || []).slice(0, 8);
      list.innerHTML = pilihanClipboardHtml() + (pickerRows.length
        ? pickerRows.map((r, i) => `<button type="button" class="cmp-pick" data-pilih="${i}"><span class="cmp-pick-nama">${esc(r.nama_produk || r.kode_produk)}</span><span class="cmp-pick-kode">${esc(r.kode_produk)}${isSetRow(r) ? ' · SET' : ''}</span></button>`).join('')
        : '<div class="sb-empty">Tidak ada produk yang cocok.</div>');
    } catch (err) { list.innerHTML = `<div class="sb-empty">Pencarian gagal: ${esc(pesanError(err))}</div>`; }
  }
  function onPickerClick(e) {
    const b = e.target.closest('[data-pilih]'); if (!b || !pickerUntuk) return;
    const sisi = b.dataset.pilih === 'clipboard' ? { kind: 'clipboard' } : (pickerRows[Number(b.dataset.pilih)] ? { kind: 'produk', row: pickerRows[Number(b.dataset.pilih)] } : null);
    if (!sisi) return;
    const lain = pickerUntuk === 'a' ? B : A;
    if (sisi.kind === 'clipboard' && lain && lain.kind === 'clipboard') return;
    if (pickerUntuk === 'a') A = sisi; else B = sisi;
    tutupPicker();
    hitung();
  }

  // ── render ────────────────────────────────────────────────────────────────────────────────
  function sidesHtml() {
    const mode = modeTersedia(A, B);
    const kartu = (s, k) => {
      const induk = mode.komposisi && mode.setSisi === k ? '<span class="cmp-induk" title="SET induk. SET aslinya tidak berubah dan tidak ada data yang disimpan. Untuk memakai SET lain sebagai induk, tukar A dan B.">INDUK</span>' : '';
      const isi = !s ? '<span class="sb-none">Belum dipilih</span>'
        : s.kind === 'clipboard' ? `<div class="sb-name">Clipboard</div><div class="sb-kode">${clipKodeList().length} item permintaan</div>`
        : `<div class="sb-name">${esc(s.row.nama_produk || s.row.kode_produk)}</div><div class="sb-kode">${esc(s.row.kode_produk)}${isSetRow(s.row) ? ' · SET' : ''}</div>`;
      return `<div class="cmp-side"><span class="cmp-side-k">${k.toUpperCase()}</span><div class="cmp-side-isi">${isi}</div>${induk}<button type="button" class="sb-link" data-act="ganti" data-sisi="${k}">Ganti</button></div>`;
    };
    return `${kartu(A, 'a')}<button type="button" class="cmp-swap" data-act="tukar" title="Tukar A dan B" aria-label="Tukar A dan B"><i class="ti ti-arrows-exchange"></i></button>${kartu(B, 'b')}`;
  }

  // ── render atribut (dipakai tab Atribut dan panel Detail per pasangan) ─────────────────────
  // Ringkasan sekilas: "bedanya apa" dalam chip (ukuran/ujung dari Nama dan Spesifikasi sudah digabung).
  // ringkas = versi panel: harga cukup persentasenya.
  function ringkasanHtml(hasil, { ringkas = false, aksi = '' } = {}) {
    if (!hasil) return '';
    const ch = hasil.ringkasan;
    const catatan = ringkas ? '' : '<div class="cmp-note">Kode, kode asli, AKD, dan KFA tidak dihitung karena pasti berbeda antar produk.</div>';
    if (!ch.length) return `<div class="cmp-verdict same"><i class="ti ti-equal"></i><span>Tidak ada perbedaan pada atribut yang dibandingkan</span>${aksi}</div>${catatan}`;
    const chip = c => {
      const cukupKet = ringkas && c.label === 'Harga' && c.ket;
      const nilai = !cukupKet && (c.a || c.b) ? `<span class="cmp-chip-v"><span class="cmp-a">${esc(c.a || '—')}</span><span class="cmp-arr" aria-hidden="true">→</span><span class="cmp-b">${esc(c.b || '—')}</span></span>` : '';
      return `<span class="cmp-chip"><b>${esc(c.label)}</b>${nilai}${c.ket ? `<em>${esc(c.ket)}</em>` : ''}</span>`;
    };
    return `<div class="cmp-verdict"><span class="cmp-verdict-h"><b>${ch.length}</b> perbedaan</span><div class="cmp-chips">${ch.map(chip).join('')}</div>${aksi}</div>${catatan}`;
  }

  // Grid Atribut | A | B | Selisih untuk baris yang diberikan.
  function tabelAtributHtml(hasil, rows) {
    const sel = (r, tok, nilai) => {
      if (r.teks && tok && tok.length) return tokensToHtml(tok, esc, 'Beda dari sisi lain');
      if (nilai == null || nilai === '') return '<span class="sb-none">—</span>';
      return r.harga ? `<b>${esc(fmtRp(nilai))}</b>` : esc(nilai);
    };
    const namaRow = rows.find(x => x.key === 'nama'); // panel Detail tidak menampilkan Nama, jadi tidak dirujuk
    return `<div class="cmp-grid cmp-gh" role="row"><div>Atribut</div><div>A</div><div>B</div><div>Selisih</div></div>`
      + rows.map(r => {
        const sub = (th) => (r.harga && th ? `<div class="sb-kode">Harga ${esc(th)}</div>` : '');
        const tk0 = teksSelisih(r);
        const tk = (r.key === 'spek' && namaRow && tk0 && tk0 === teksSelisih(namaRow)) ? 'sama seperti Nama' : tk0; // hindari selisih dobel
        const ket = tk ? esc(tk) : (r.info ? `<span class="cmp-info">${esc(r.info)}</span>` : '');
        return `<div class="cmp-grid cmp-row${r.dihitung ? ' beda' : ''}${r.identitas ? ' identitas' : ''}">
          <div class="cmp-lab">${esc(r.label)}</div>
          <div class="cmp-val${r.teks ? ' cmp-teks' : ''}">${sel(r, r.tokA, r.a)}${sub(r.tahunA)}</div>
          <div class="cmp-val${r.teks ? ' cmp-teks' : ''}">${sel(r, r.tokB, r.b)}${sub(r.tahunB)}</div>
          <div class="cmp-sel">${ket}</div>
        </div>`;
      }).join('');
  }

  function atributHtml() {
    if (!atr) return '<div class="sb-empty">Membandingkan…</div>';
    // Urutan: yang beda dulu, lalu yang sama, identitas (kode, AKD, KFA) paling bawah.
    const bobot = r => (r.dihitung ? 0 : r.identitas ? 2 : 1);
    const rows = atr.rows.map((r, i) => ({ r, i })).filter(({ r }) => !hanyaBeda || r.dihitung)
      .sort((x, y) => (bobot(x.r) - bobot(y.r)) || (x.i - y.i)).map(({ r }) => r);
    if (!rows.length) return `<div class="sb-empty">${atr.jumlahBeda ? '' : 'Tidak ada perbedaan pada atribut yang dibandingkan.'}</div>`;
    return tabelAtributHtml(atr, rows);
  }

  // ── render komposisi ──────────────────────────────────────────────────────────────────────
  const potonganHtml = (bagian, pemisah) => bagian.map(p => (p.beda ? `<i>${esc(p.t)}</i>` : esc(p.t))).join(pemisah);

  // Satu kartu item. status: 'pick' (masuk SET baru), 'off' (tidak masuk), '' (netral). pasangan = potongan sorotan.
  function kartuHtml({ sisi, kode, nama, qty, status, qtyBeda, potNama, potKode, kosong, buka }) {
    if (!kode && !nama) return `<div class="cmp-it vac" data-sisi="${sisi}">${esc(kosong)}</div>`;
    const q = qty == null ? '' : `<span class="cmp-q-chip${qtyBeda ? ' d' : ''}">×${qty}</span>`;
    return `<div class="cmp-it${status ? ' ' + status : ''}${buka == null ? '' : ' klik'}" data-sisi="${sisi}"${buka == null ? '' : ` data-buka="${buka}" title="Klik untuk membandingkan"`}>
      <div class="cmp-nm">${potNama ? potonganHtml(potNama, ' ') : esc(nama || kode)}${q}</div>
      <div class="cmp-kd">${potKode ? potonganHtml(potKode, '-') : esc(kode)}</div></div>`;
  }

  function komposisiHtml() {
    const { rows, ctx, detail } = kom;
    const PRIORITAS = { substitusi: 0, beda_ukuran: 0, hanya_input: 1, hanya_set: 2, tidak_dikenal: 3, persis: 4 };
    const PERLU = r => r.status !== 'persis';
    const PILIHAN = pilihanKomposisi(ctx);
    const h = hurufSisi(ctx), clip = ctx.listKind === 'clipboard';
    const tampil = rows.map((r, i) => ({ r, i }))
      .filter(({ r }) => filter === 'semua' || (filter === 'perlu' ? PERLU(r) : !PERLU(r)))
      .sort((a, b) => (PRIORITAS[a.r.status] - PRIORITAS[b.r.status]) || (a.i - b.i));
    if (!tampil.length) return '<div class="sb-empty">Tidak ada item pada tampilan ini.</div>';
    const judulSet = `Item di ${h.set} (${clip ? 'SET induk' : 'induk'})`;
    const judulList = clip ? `Permintaan RS (${h.list})` : `Item di ${h.list}`;
    const kosongSet = clip ? 'Tidak terdapat di SET' : `Tidak ada di ${h.set}`;
    const kosongList = clip ? 'Tidak diminta' : `Tidak ada di ${h.list}`;
    return `<div class="cmp-cols cmp-gh-set" role="row"><div>${esc(ctx.setDiKiri ? judulSet : judulList)}</div><div class="c">Bedanya</div><div>${esc(ctx.setDiKiri ? judulList : judulSet)}</div><div>Masuk SET baru</div></div>`
      + tampil.map(({ r, i }) => {
        const adaSet = r.status !== 'hanya_input' && r.status !== 'tidak_dikenal';
        const adaList = r.status !== 'hanya_set';
        const pasangan = adaSet && adaList && r.setKode && r.inKode && r.setKode !== r.inKode;
        // status kartu mengikuti keputusan: yang masuk SET baru disorot, yang tidak diredupkan
        const stSet = r.aksi === 'tetap' ? 'pick' : r.aksi === 'ganti' ? 'off' : 'off buang';
        const stList = r.status === 'persis' ? '' : (r.aksi === 'ganti' || r.aksi === 'tambah') ? 'pick' : 'off';
        const qtyBeda = adaSet && adaList && r.setQty != null && r.inQty != null && r.setQty !== r.inQty;
        let potN = [null, null], potK = [null, null]; // [sisi SET, sisi daftar]
        if (pasangan) {
          const n = potongNama(r.setNama || r.setKode, r.inNama || r.inKode), k = potongKode(r.setKode, r.inKode);
          potN = n; potK = k;
        }
        const bisa = pasangan || kandidatLawan(r).length > 0;
        const kSet = kartuHtml({ buka: bisa ? i : null, sisi: h.set, kode: adaSet ? r.setKode : '', nama: adaSet ? r.setNama : '', qty: r.setQty, status: stSet, qtyBeda, potNama: potN[0], potKode: potK[0], kosong: kosongSet });
        const kList = kartuHtml({ buka: bisa ? i : null, sisi: h.list, kode: adaList ? r.inKode : '', nama: adaList ? r.inNama : '', qty: r.inQty, status: stList, qtyBeda, potNama: potN[1], potKode: potK[1], kosong: kosongList });
        const st = detail.get(i), buka = !!(st && st.buka);
        const chips = chipPasangan(r, ctx).map(c => `<span class="cmp-cp ${c.jenis}">${esc(c.teks)}</span>`).join('');
        const tombol = bisa ? `<button type="button" class="cmp-dt" data-detail="${i}" aria-expanded="${buka}">${pasangan ? 'Detail' : 'Bandingkan'} <i class="ti ti-chevron-${buka ? 'up' : 'down'}" aria-hidden="true"></i></button>` : '';
        const opsi = PILIHAN[r.status];
        const ctl = opsi
          ? `<div class="cmp-sg" role="group" aria-label="Pilihan untuk baris ini">${opsi.map(([a, label]) => `<button type="button" data-aksi="${a}" data-i="${i}" aria-pressed="${r.aksi === a}" class="${r.aksi === a ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`
          : (r.status === 'persis' ? '<span class="cmp-ok"><i class="ti ti-check"></i> Digunakan</span>' : '<span class="sb-none">Tidak digunakan</span>');
        return `<div class="cmp-r st-${r.status}">
          ${ctx.setDiKiri ? kSet : kList}
          <div class="cmp-mid">${chips}${tombol}</div>
          ${ctx.setDiKiri ? kList : kSet}
          <div class="cmp-ctl">${ctl}</div>
          ${buka ? panelHtml(i) : ''}
        </div>`;
      }).join('');
  }

  function render() {
    if (!overlay) return;
    const mode = modeTersedia(A, B);
    overlay.querySelector('#cmp-sides').innerHTML = sidesHtml();
    overlay.querySelector('#cmp-title').textContent = mode.komposisi ? 'Bandingkan SET' : 'Bandingkan';
    overlay.querySelector('#cmp-back').hidden = !kembali;

    const tabs = [];
    const adaAtr = mode.atribut, adaKom = mode.komposisi;
    const t = (k, label, c) => `<button type="button" role="tab" class="sb-tab${tab === k ? ' on' : ''}" data-tab="${k}" aria-selected="${tab === k}">${label}${c == null ? '' : ` <span>${c}</span>`}</button>`;
    if (adaKom) tabs.push(t('komposisi', 'Isi SET', kom ? kom.rows.length : null));
    if (adaAtr) tabs.push(t('atribut', 'Atribut', atr ? atr.ringkasan.length + ' beda' : null));
    if (tab === 'atribut' && !adaAtr) tab = 'komposisi';
    if (tab === 'komposisi' && !adaKom) tab = 'atribut';
    overlay.querySelector('#cmp-tabs').innerHTML = tabs.length > 1 ? tabs.join('') : '';
    renderGambar();

    const cover = overlay.querySelector('#cmp-cover'), bar = overlay.querySelector('#cmp-bar'), body = overlay.querySelector('#cmp-body'), draft = overlay.querySelector('#cmp-draft');
    const salinDraftBtn = overlay.querySelector('#cmp-copy-draft'), salinTabelBtn = overlay.querySelector('#cmp-copy-tabel');

    if (!adaAtr && !adaKom) {
      cover.innerHTML = ''; bar.innerHTML = ''; draft.innerHTML = '';
      body.innerHTML = `<div class="sb-empty">${esc(mode.alasan || 'Pilih dua sisi untuk dibandingkan.')}</div>`;
      salinDraftBtn.hidden = true; salinTabelBtn.disabled = true;
      return;
    }
    salinTabelBtn.disabled = false;

    if (tab === 'atribut') {
      salinDraftBtn.hidden = true; draft.innerHTML = '';
      cover.innerHTML = ringkasanHtml(atr);
      bar.innerHTML = atr ? `<div class="sb-tabs"><button type="button" class="sb-tab${hanyaBeda ? ' on' : ''}" data-beda="1">Hanya yang beda</button><button type="button" class="sb-tab${hanyaBeda ? '' : ' on'}" data-beda="0">Semua atribut</button></div>` : '';
      body.innerHTML = atributHtml();
      return;
    }

    // komposisi
    if (!kom) { cover.innerHTML = ''; bar.innerHTML = ''; draft.innerHTML = ''; body.innerHTML = '<div class="sb-empty">Membandingkan…</div>'; salinDraftBtn.hidden = true; return; }
    const { rows, ctx } = kom;
    const n = k => rows.filter(r => r.status === k).length;
    const diminta = rows.filter(r => r.status !== 'hanya_set').length;
    const samaN = n('persis'), pengganti = n('substitusi') + n('beda_ukuran'), belum = n('hanya_input') + n('tidak_dikenal');
    const pct = diminta ? Math.round((samaN / diminta) * 100) : 0;
    const clip = ctx.listKind === 'clipboard';
    const h = hurufSisi(ctx);
    const lebar = k => (rows.length ? (k / rows.length) * 100 : 0).toFixed(2);
    const det = [pengganti && `${pengganti} dapat disubstitusi`, belum && `${belum} ${clip ? 'tidak terdapat di SET' : 'tidak ada di ' + h.set}`].filter(Boolean).join(' · ');
    cover.innerHTML = `<div class="cmp-sum">
      <span><b>${samaN}</b> dari ${diminta} item ${clip ? 'permintaan' : 'di ' + h.list} sesuai dengan ${h.set}</span>
      <div class="cmp-meter" role="img" aria-label="${pct} persen item sesuai"><span class="ok" style="width:${lebar(samaN)}%"></span><span class="sub" style="width:${lebar(pengganti)}%"></span><span class="lain" style="width:${lebar(rows.length - samaN - pengganti)}%"></span></div>
      <span class="cmp-sum-det">${det}</span></div>`;

    const perlu = rows.filter(r => r.status !== 'persis').length;
    if (filter === 'perlu' && !perlu) filter = 'semua';
    const ft = (k, label, c) => `<button type="button" class="sb-tab${filter === k ? ' on' : ''}" data-fk="${k}">${label} <span>${c}</span></button>`;
    const bulk = [];
    if (n('hanya_input')) bulk.push(`<button type="button" class="sb-link" data-bulk="hanya_input:tambah">Tambahkan semua item yang ${clip ? 'tidak terdapat di SET' : 'hanya ada di ' + h.list}</button>`);
    if (pengganti) bulk.push(`<button type="button" class="sb-link" data-bulk="sub:ganti">Pakai semua item ${clip ? 'permintaan' : h.list}</button>`);
    bar.innerHTML = `<div class="sb-tabs cmp-pills" role="tablist" aria-label="Tampilkan" id="cmp-ftabs">${ft('perlu', 'Perlu ditinjau', perlu)}${ft('semua', 'Semua', rows.length)}${ft('sama', 'Sesuai', samaN)}</div><div class="sb-bulk">${bulk.join('')}</div>`;
    bar.querySelectorAll('[data-fk]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.fk; render(); }));
    body.innerHTML = komposisiHtml();

    const d = ringkasDraft(rows), items = hitungDraft(rows);
    const bagian = [d.ganti && `${d.ganti} diganti`, d.tambah && `${d.tambah} ditambahkan`, d.buang && `${d.buang} dihapus`].filter(Boolean);
    draft.innerHTML = `<b>SET baru: ${items.length} item</b><span>${bagian.length ? bagian.join(' · ') : 'identik dengan ' + h.set}</span>`;
    salinDraftBtn.hidden = false;
  }

  // ── buka modal ────────────────────────────────────────────────────────────────────────────
  async function buka(a, b) {
    ensureOverlay();
    A = a; B = b; filter = 'perlu'; hanyaBeda = true; kembali = null;
    const mode = modeTersedia(A, B);
    tab = mode.komposisi ? 'komposisi' : 'atribut';
    overlay.classList.add('open');
    tutupPicker();
    overlay.querySelector('#cmp-close').focus();
    if (!A || !B) { render(); if (!B) bukaPicker('b'); return; }
    hitung();
  }

  // ── pin tray: pasang A di kartu, lalu klik "Bandingkan" di produk lain untuk B ──────────────
  function renderTray() {
    if (!tray) {
      tray = document.createElement('div');
      tray.className = 'cmp-tray';
      tray.setAttribute('role', 'status');
      tray.addEventListener('click', e => {
        const b = e.target.closest('[data-tray]'); if (!b) return;
        if (b.dataset.tray === 'batal') { setPin(null); }
        else if (b.dataset.tray === 'clip' && pin) { const a = { kind: 'produk', row: pin }; setPin(null); buka(a, { kind: 'clipboard' }); }
        else if (b.dataset.tray === 'buka' && pin) { const a = { kind: 'produk', row: pin }; setPin(null); buka(a, null); }
      });
      (document.getElementById('app-root') || document.body).appendChild(tray);
    }
    if (!pin) { tray.classList.remove('on'); return; }
    const adaClip = isSetRow(pin) && clipKodeList().length > 0;
    tray.innerHTML = `<span class="cmp-tray-a"><b>A</b> ${esc(singkat(pin.nama_produk || pin.kode_produk, 40))}</span>
      <span class="cmp-tray-hint">Klik <b>Bandingkan</b> di produk lain sebagai B</span>
      ${adaClip ? '<button type="button" class="sb-link" data-tray="clip">vs Clipboard</button>' : ''}
      <button type="button" class="sb-link" data-tray="buka">Cari B…</button>
      <button type="button" class="sb-x" data-tray="batal" aria-label="Batalkan pilihan A"><i class="ti ti-x"></i></button>`;
    tray.classList.add('on');
  }
  function setPin(row) {
    pin = row; S.cmpPin = row ? row.kode_produk : null;
    if (S.resultsEl) S.resultsEl.classList.toggle('cmp-pinning', !!row);
    renderTray();
    if (Array.isArray(S.lastResults) && typeof S.renderResults === 'function') S.renderResults(S.lastResults); // tandai kartu A
  }

  // Dipanggil dari tombol "Bandingkan" di kartu hasil.
  S.klikBanding = async function klikBanding(kode) {
    const row = await muatRow(kode);
    if (!row) { S.showToast('Produk tidak ditemukan', 'error'); return; }
    if (pin && pin.kode_produk === kode) { setPin(null); return; }
    if (pin) { const a = { kind: 'produk', row: pin }; setPin(null); buka(a, { kind: 'produk', row }); return; }
    // Kebiasaan lama: SET + Clipboard berisi → langsung bandingkan dengan Clipboard (B bisa diganti di dalam modal).
    if (isSetRow(row) && clipKodeList().length) { buka({ kind: 'produk', row }, { kind: 'clipboard' }); return; }
    setPin(row);
  };
  S.bukaBandingSet = kode => S.klikBanding(kode); // nama lama, dipertahankan

  // Dua kartu terpilih di Cari Produk: langsung bandingkan, tanpa langkah pilih A lalu B.
  S.bandingkanDua = (rowA, rowB) => {
    if (pin) setPin(null);
    buka({ kind: 'produk', row: rowA }, { kind: 'produk', row: rowB });
  };
  // Tombol mata dengan dua kartu terpilih: langsung gambar A dan B berdampingan layar penuh.
  S.bandingkanGambarDua = async (rowA, rowB) => {
    let peta = new Map();
    try { peta = await S.resolveThumbUrls([rowA, rowB]); }
    catch (_) { S.showToast('Gambar gagal dimuat, coba lagi', 'error'); return; }
    const url = r => peta.get(S.thumbKeyForItem(r)) || '';
    tampilLayarPenuh({ row: rowA }, { row: rowB }, url(rowA), url(rowB));
  };
}
