// Pembanding (tombol "Bandingkan" di kartu hasil Cari Produk, semua jenis produk).
// Dua sisi A dan B; masing-masing produk atau Clipboard. Mode ditentukan otomatis (lihat compare-core.js):
//   Atribut   : dua produk kepala-lawan-kepala (nama, spesifikasi, harga, brand, stok, ...), hanya yang beda disorot.
//   Komposisi : isi SET vs Clipboard atau SET vs SET, item disejajarkan, lalu draft "SET baru berbasis SET induk".
// Tidak ada yang disimpan ke database. Hasil hanya disalin (Excel/Sheets, atau Tempel Komposisi di Product Manager).
// Data komposisi: RPC bandingkan_input_set (sama dengan tab Cari SET). Logika murni: compare-core.js + set-banding-logic.js.
import { bangunBaris, hitungDraft, ringkasDraft, toTsv, toHtml, draftToTsv } from './set-banding-logic.js';
import {
  modeTersedia, isSetRow, profilProduk, bandingAtribut, teksSelisih, fmtRp, singkat,
  atributToTsv, atributToHtml, ketStatus, pilihanKomposisi, petaDariItemSet, setVsSetToTsv, setVsSetToHtml
} from './compare-core.js';
import { tokensToHtml } from './auto-konversi/bandingkan.js';

export function installSetBanding(S) {
  const esc = s => S.escapeHtmlAttr(s == null ? '' : String(s));
  const cm = mm => (mm == null ? '' : (Number(mm) / 10).toLocaleString('id-ID', { maximumFractionDigits: 2 }));

  // ── state ─────────────────────────────────────────────────────────────────────────────────
  let A = null, B = null;          // sisi: { kind:'produk', row } | { kind:'clipboard' }
  let tab = 'komposisi';           // komposisi | atribut
  let hanyaBeda = true;            // mode atribut
  let filter = 'perlu';            // mode komposisi: perlu | semua | sama
  let kom = null;                  // { rows, ctx }  hasil komposisi aktif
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
    } catch (e) { S.showToast('Gagal menyalin: ' + e.message, 'error'); }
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
    salin(draftToTsv(items), html, `Komposisi SET baru (${items.length} item) disalin. Tempel melalui Product Manager › Tempel Komposisi.`);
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
        kom = { rows: bangunBaris(data, peta), ctx };
      }
      if (!mode.komposisi || (tab === 'komposisi' && !kom)) tab = 'atribut';
      if (tab === 'atribut' && !mode.atribut) tab = 'komposisi';
      render();
    } catch (err) {
      if (id !== muatId) return;
      overlay.querySelector('#cmp-body').innerHTML = `<div class="sb-empty">Perbandingan gagal: ${esc(err.message)}. Ganti sisi atau tutup jendela ini lalu coba kembali.</div>`;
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
    el.innerHTML = `<div class="cmp-gbr-bar"><button type="button" class="sb-link cmp-gbr-toggle" data-act="gbr-toggle" aria-expanded="${gambarBuka}"><span aria-hidden="true">${gambarBuka ? '▾' : '▸'}</span> Gambar produk</button></div>`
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
    if (!lightbox) {
      lightbox = document.createElement('div');
      lightbox.className = 'cmp-lb';
      lightbox.setAttribute('role', 'dialog');
      lightbox.setAttribute('aria-modal', 'true');
      lightbox.setAttribute('aria-label', 'Perbandingan gambar A dan B');
      lightbox.addEventListener('click', e => { if (!e.target.closest('.cmp-lb-img')) tutupLayarPenuh(); });
      (document.getElementById('app-root') || document.body).appendChild(lightbox);
    }
    const panel = (k, x, u) => `<figure class="cmp-lb-fig"><div class="cmp-lb-img"><img src="${esc(u)}" alt="${esc(x.row.nama_produk || x.row.kode_produk)}"></div><figcaption><span class="cmp-side-k">${k.toUpperCase()}</span>${esc(x.row.nama_produk || x.row.kode_produk)}<span class="cmp-lb-kode">${esc(x.row.kode_produk)}</span></figcaption></figure>`;
    lightbox.innerHTML = `<button type="button" class="cmp-lb-x" aria-label="Tutup layar penuh (Esc)"><i class="ti ti-x"></i><span class="cmp-lb-x-t">Esc</span></button><div class="cmp-lb-grid">${panel('a', A, gbr.a)}${panel('b', B, gbr.b)}</div>`;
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
        <h3 class="sb-title" id="cmp-title">Bandingkan</h3>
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
          <button type="button" class="sb-btn primary" id="cmp-copy-draft" hidden title="Kode dan qty komposisi SET baru. Tempel melalui Product Manager › Tempel Komposisi"><i class="ti ti-copy"></i> Salin komposisi SET baru</button>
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
      tutup();
    });
    overlay.querySelector('#cmp-close').addEventListener('click', tutup);
    overlay.querySelector('#cmp-copy-tabel').addEventListener('click', salinTabel);
    overlay.querySelector('#cmp-copy-draft').addEventListener('click', salinDraft);
    overlay.querySelector('#cmp-body').addEventListener('click', onBodyClick);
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
  function tutup() { tutupLayarPenuh(); if (overlay) overlay.classList.remove('open'); tutupPicker(); }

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
    const b = e.target.closest('[data-aksi]');
    if (!b || !kom) return;
    const r = kom.rows[Number(b.dataset.i)];
    if (r) { r.aksi = b.dataset.aksi; render(); }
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
    } catch (err) { list.innerHTML = `<div class="sb-empty">Pencarian gagal: ${esc(err.message)}</div>`; }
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
  const qtyChip = q => (q == null ? '' : `<span class="sb-qty">×${q}</span>`);
  function sisiHtml(kode, nama, qty, extra) {
    if (!kode && !nama) return '<span class="sb-none">—</span>';
    return `<div class="sb-name">${esc(nama || kode)}${qtyChip(qty)}</div><div class="sb-kode">${esc(kode)}</div>${extra || ''}`;
  }

  function sidesHtml() {
    const kartu = (s, k) => {
      const isi = !s ? '<span class="sb-none">Belum dipilih</span>'
        : s.kind === 'clipboard' ? `<div class="sb-name">Clipboard</div><div class="sb-kode">${clipKodeList().length} item permintaan</div>`
        : `<div class="sb-name">${esc(s.row.nama_produk || s.row.kode_produk)}</div><div class="sb-kode">${esc(s.row.kode_produk)}${isSetRow(s.row) ? ' · SET' : ''}</div>`;
      return `<div class="cmp-side"><span class="cmp-side-k">${k.toUpperCase()}</span><div class="cmp-side-isi">${isi}</div><button type="button" class="sb-link" data-act="ganti" data-sisi="${k}">Ganti</button></div>`;
    };
    return `${kartu(A, 'a')}<button type="button" class="cmp-swap" data-act="tukar" title="Tukar A dan B" aria-label="Tukar A dan B"><i class="ti ti-arrows-exchange"></i></button>${kartu(B, 'b')}`;
  }

  // Ringkasan sekilas: "bedanya apa" dalam chip (ukuran/ujung dari Nama dan Spesifikasi sudah digabung).
  function ringkasanHtml() {
    if (!atr) return '';
    const ch = atr.ringkasan;
    const catatan = '<div class="cmp-note">Kode, kode asli, AKD, dan KFA tidak dihitung karena pasti berbeda antar produk.</div>';
    if (!ch.length) return `<div class="cmp-verdict same"><i class="ti ti-equal"></i><span>Tidak ada perbedaan pada atribut yang dibandingkan</span></div>${catatan}`;
    const chip = c => `<span class="cmp-chip"><b>${esc(c.label)}</b>${c.a || c.b ? `<span class="cmp-chip-v"><span class="cmp-a">${esc(c.a || '—')}</span><span class="cmp-arr" aria-hidden="true">→</span><span class="cmp-b">${esc(c.b || '—')}</span></span>` : ''}${c.ket ? `<em>${esc(c.ket)}</em>` : ''}</span>`;
    return `<div class="cmp-verdict"><span class="cmp-verdict-h"><b>${ch.length}</b> perbedaan</span><div class="cmp-chips">${ch.map(chip).join('')}</div></div>${catatan}`;
  }

  function atributHtml() {
    if (!atr) return '<div class="sb-empty">Membandingkan…</div>';
    // Urutan: yang beda dulu, lalu yang sama, identitas (kode, AKD, KFA) paling bawah.
    const bobot = r => (r.dihitung ? 0 : r.identitas ? 2 : 1);
    const rows = atr.rows.map((r, i) => ({ r, i })).filter(({ r }) => !hanyaBeda || r.dihitung)
      .sort((x, y) => (bobot(x.r) - bobot(y.r)) || (x.i - y.i)).map(({ r }) => r);
    if (!rows.length) return `<div class="sb-empty">${atr.jumlahBeda ? '' : 'Tidak ada perbedaan pada atribut yang dibandingkan.'}</div>`;
    const sel = (r, tok, nilai) => {
      if (r.teks && tok && tok.length) return tokensToHtml(tok, esc, 'Beda dari sisi lain');
      if (nilai == null || nilai === '') return '<span class="sb-none">—</span>';
      return r.harga ? `<b>${esc(fmtRp(nilai))}</b>` : esc(nilai);
    };
    return `<div class="cmp-grid cmp-gh" role="row"><div>Atribut</div><div>A</div><div>B</div><div>Selisih</div></div>`
      + rows.map(r => {
        const sub = (th) => (r.harga && th ? `<div class="sb-kode">Harga ${esc(th)}</div>` : '');
        const namaRow = atr.rows.find(x => x.key === 'nama');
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

  function komposisiHtml() {
    const { rows, ctx } = kom;
    const PRIORITAS = { substitusi: 0, beda_ukuran: 0, hanya_input: 1, hanya_set: 2, tidak_dikenal: 3, persis: 4 };
    const PERLU = r => r.status !== 'persis';
    const PILIHAN = pilihanKomposisi(ctx);
    const tampil = rows.map((r, i) => ({ r, i }))
      .filter(({ r }) => filter === 'semua' || (filter === 'perlu' ? PERLU(r) : !PERLU(r)))
      .sort((a, b) => (PRIORITAS[a.r.status] - PRIORITAS[b.r.status]) || (a.i - b.i));
    if (!tampil.length) return '<div class="sb-empty">Tidak ada item pada tampilan ini.</div>';
    const labA = ctx.setDiKiri ? ctx.labSet : ctx.labList, labB = ctx.setDiKiri ? ctx.labList : ctx.labSet;
    const isiList = r => (r.status === 'hanya_set') ? `<span class="sb-none">${ctx.listKind === 'clipboard' ? 'Tidak diminta' : 'Tidak ada di ' + esc(ctx.labList)}</span>` : sisiHtml(r.inKode, r.inNama, r.inQty);
    const isiSet = r => {
      if (r.status === 'hanya_input' || r.status === 'tidak_dikenal') return `<span class="sb-none">${ctx.listKind === 'clipboard' ? 'Tidak terdapat di SET' : 'Tidak ada di ' + esc(ctx.labSet)}</span>`;
      const kurang = r.setQty != null && r.inQty != null && r.setQty < r.inQty ? `<div class="sb-warn">Qty di SET ${r.setQty}, diminta ${r.inQty}</div>` : '';
      return sisiHtml(r.setKode, r.setNama, r.setQty, kurang);
    };
    return `<div class="sb-grid sb-gh" role="row"><div>${ctx.listKind === 'clipboard' && !ctx.setDiKiri ? 'Permintaan RS' : esc(labA)}</div><div>${ctx.listKind === 'clipboard' && ctx.setDiKiri ? 'Permintaan RS' : esc(labB)}</div><div>Pada SET baru</div></div>`
      + tampil.map(({ r, i }) => {
        const opsi = PILIHAN[r.status];
        const sel = (r.status === 'substitusi' || r.status === 'beda_ukuran') && r.selisihMm ? `<span class="sb-sel">selisih ${cm(r.selisihMm)} cm</span>` : '';
        const kiri = ctx.setDiKiri ? isiSet(r) : isiList(r), kanan = ctx.setDiKiri ? isiList(r) : isiSet(r);
        const ctl = opsi
          ? `<div class="sb-seg" role="group" aria-label="Pilihan untuk baris ini">${opsi.map(([a, label]) => `<button type="button" data-aksi="${a}" data-i="${i}" aria-pressed="${r.aksi === a}" class="${r.aksi === a ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`
          : (r.status === 'persis' ? '<span class="sb-ok"><i class="ti ti-check"></i> Digunakan</span>' : '<span class="sb-none">Tidak digunakan</span>');
        // class sb-l / sb-r tetap berarti sisi-daftar / sisi-SET (dipakai CSS efek keputusan), bukan kiri / kanan.
        return `<div class="sb-grid sb-row st-${r.status} aksi-${r.aksi}">
          <div class="sb-c ${ctx.setDiKiri ? 'sb-r' : 'sb-l'}">${kiri}</div>
          <div class="sb-c ${ctx.setDiKiri ? 'sb-l' : 'sb-r'}">${kanan}</div>
          <div class="sb-c sb-d"><span class="sb-st">${esc(ketStatus(r.status, ctx))}${sel}</span>${ctl}</div>
        </div>`;
      }).join('');
  }

  function render() {
    if (!overlay) return;
    const mode = modeTersedia(A, B);
    overlay.querySelector('#cmp-sides').innerHTML = sidesHtml();
    overlay.querySelector('#cmp-title').textContent = 'Bandingkan';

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
      cover.innerHTML = ringkasanHtml();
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
    cover.innerHTML = `
      <div class="sb-cover-txt"><b>${samaN}</b> dari ${diminta} item ${clip ? 'permintaan' : 'di ' + esc(ctx.labList)} sesuai dengan isi ${clip ? 'SET' : esc(ctx.labSet)}
        <span class="sb-cover-det">${pengganti ? ` · ${pengganti} dapat disubstitusi` : ''}${belum ? ` · ${belum} ${clip ? 'tidak terdapat di SET' : 'tidak ada di ' + esc(ctx.labSet)}` : ''}</span></div>
      <div class="sb-meter" role="img" aria-label="${pct} persen item sesuai"><span style="width:${pct}%"></span></div>
      <div class="sb-how">SET induk: <b>${esc(ctx.namaSet)}</b>. SET induk dan sisi lain tidak berubah, tidak ada data yang disimpan.${clip ? '' : ' Untuk menjadikan SET lainnya sebagai induk, tukar A dan B.'}</div>`;

    const perlu = rows.filter(r => r.status !== 'persis').length;
    if (filter === 'perlu' && !perlu) filter = 'semua';
    const ft = (k, label, c) => `<button type="button" class="sb-tab${filter === k ? ' on' : ''}" data-fk="${k}">${label} <span>${c}</span></button>`;
    const bulk = [];
    if (n('hanya_input')) bulk.push(`<button type="button" class="sb-link" data-bulk="hanya_input:tambah">Tambahkan semua item yang ${clip ? 'tidak terdapat di SET' : 'hanya ada di ' + esc(ctx.labList)}</button>`);
    if (pengganti) bulk.push(`<button type="button" class="sb-link" data-bulk="sub:ganti">Gunakan semua item ${clip ? 'permintaan' : 'pembanding'}</button>`);
    bar.innerHTML = `<div class="sb-tabs" role="tablist" aria-label="Tampilkan" id="cmp-ftabs">${ft('perlu', 'Perlu ditinjau', perlu)}${ft('semua', 'Semua', rows.length)}${ft('sama', 'Sesuai', samaN)}</div><div class="sb-bulk">${bulk.join('')}</div>`;
    bar.querySelectorAll('[data-fk]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.fk; render(); }));
    body.innerHTML = komposisiHtml();

    const d = ringkasDraft(rows), items = hitungDraft(rows);
    const bagian = [d.ganti && `${d.ganti} diganti`, d.tambah && `${d.tambah} ditambahkan`, d.buang && `${d.buang} dihapus`].filter(Boolean);
    draft.innerHTML = `<b>SET baru: ${items.length} item</b><span>${bagian.length ? bagian.join(' · ') : 'identik dengan ' + esc(ctx.labSet)}</span>`;
    salinDraftBtn.hidden = false;
  }

  // ── buka modal ────────────────────────────────────────────────────────────────────────────
  async function buka(a, b) {
    ensureOverlay();
    A = a; B = b; filter = 'perlu'; hanyaBeda = true;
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
}
