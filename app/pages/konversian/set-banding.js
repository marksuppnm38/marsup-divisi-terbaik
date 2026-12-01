// "Bandingkan SET dengan Clipboard" (tombol di kartu SET hasil Cari Produk).
// Kiri = isi Clipboard (permintaan RS yang sudah dikonversi), kanan = isi SET existing. Per baris user bisa
// memutuskan: ganti item SET dengan item Clipboard (substitusi), tambah item Clipboard yang belum ada di SET,
// atau buang item SET -> hasilnya "draft SET baru berbasis SET induk". Tabel & draft bisa disalin ke Excel/Sheets.
// Data perbandingan memakai RPC yang sudah ada (bandingkan_input_set, sama dengan tab Cari SET) -> tanpa migrasi DB.
// Logika murni ada di set-banding-logic.js (dites di Node); file ini hanya DOM + pemanggilan RPC.
import { bangunBaris, hitungDraft, ringkasDraft, toTsv, toHtml, draftToTsv, draftToTsvLengkap, STATUS_TXT, AKSI_BOLEH } from './set-banding-logic.js';

export function installSetBanding(S) {
  const esc = s => S.escapeHtmlAttr(s == null ? '' : String(s));
  const cmCm = mm => (mm == null ? '' : (Number(mm) / 10).toLocaleString('id-ID', { maximumFractionDigits: 2 }));
  let ctx = null; // { kodeSet, namaSet, rows }
  let overlay = null;

  function clipMap() {
    const m = new Map();
    (S.clipboard || []).forEach(c => {
      // Pakai kode_produk (RB…): isi SET juga memakai kode ini. kode_asli = kode vendor (AD… / ADLER), BUKAN kode yang kita jual.
      const kode = c.kode_produk;
      if (kode && !m.has(kode)) m.set(kode, { nama: c.nama_produk || '', qty: c.qty });
    });
    return m;
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.id = 'set-banding-modal';
    overlay.innerHTML = `<div class="modal-box sb-box" role="dialog" aria-modal="true" aria-labelledby="sb-title">
      <div class="sb-head">
        <div><div class="modal-title sb-title" id="sb-title">Bandingkan SET</div><div class="sb-sub" id="sb-sub"></div></div>
        <button type="button" class="sb-x" id="sb-close" aria-label="Tutup">&times;</button>
      </div>
      <div class="sb-chips" id="sb-chips"></div>
      <div class="sb-scroll" id="sb-body"></div>
      <div class="sb-foot">
        <div class="sb-draft" id="sb-draft"></div>
        <div class="sb-btns">
          <button type="button" class="setcari-detail-btn" id="sb-copy-tabel"><i class="ti ti-table-export"></i> Salin tabel</button>
          <button type="button" class="setcari-detail-btn" id="sb-copy-draft"><i class="ti ti-copy"></i> Salin draft SET baru</button>
        </div>
      </div>
    </div>`;
    (document.getElementById('app-root') || document.body).appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) tutup(); });
    overlay.querySelector('#sb-close').addEventListener('click', tutup);
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); tutup(); } });
    overlay.querySelector('#sb-copy-tabel').addEventListener('click', salinTabel);
    overlay.querySelector('#sb-copy-draft').addEventListener('click', salinDraft);
    overlay.querySelector('#sb-body').addEventListener('click', onAksiClick);
    return overlay;
  }
  function tutup() { if (overlay) overlay.classList.remove('open'); }

  // Salin ke clipboard sistem: HTML + TSV sekaligus. Excel/Sheets/Word memilih HTML (tabel berformat),
  // editor teks/terminal memilih TSV. Fallback writeText kalau ClipboardItem tidak tersedia.
  async function salin(plain, html, pesan) {
    try {
      if (html && window.ClipboardItem && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([plain], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        })]);
      } else {
        await navigator.clipboard.writeText(plain);
      }
      S.showToast(pesan);
    } catch (e) { S.showToast('Gagal menyalin: ' + e.message, 'error'); }
  }
  const salinTabel = () => ctx && salin(toTsv(ctx.rows), toHtml(ctx.rows), 'Tabel perbandingan disalin (tempel ke Excel/Sheets)');
  function salinDraft() {
    if (!ctx) return;
    const items = hitungDraft(ctx.rows);
    // Tanpa header & 2 kolom (kode, qty) = format "Tempel Komposisi" di Product Manager. Tabel berbentuk HTML ikut untuk Sheets.
    const html = `<table>${items.map(i => `<tr><td>${esc(i.kode)}</td><td>${i.qty}</td></tr>`).join('')}</table>`;
    salin(draftToTsv(items), html, `Draft ${items.length} item disalin: paste di Product Manager › SET › Tempel Komposisi`);
  }

  function onAksiClick(e) {
    const b = e.target.closest('[data-aksi]');
    if (!b || !ctx) return;
    const r = ctx.rows[Number(b.dataset.i)];
    if (!r) return;
    r.aksi = b.dataset.aksi;
    render();
  }

  function cell(kode, nama, uk, qty) {
    if (!kode && !nama) return '<div class="sc-cmp-kosong">—</div>';
    return `<div class="sc-cmp-kode">${esc(kode)}</div><div class="sc-cmp-nama">${esc(nama)}</div>`
      + (uk ? `<div class="sc-cmp-uk">${esc(uk)}</div>` : '')
      + (qty != null ? `<div class="sc-cmp-qty">qty ${qty}</div>` : '');
  }
  const AKSI_LABEL = {
    tetap: 'Pakai item SET', ganti: 'Ganti dgn item diminta', buang: 'Buang dari SET baru',
    tambah: 'Tambah ke SET baru', abaikan: 'Jangan tambah'
  };

  function render() {
    const rows = ctx.rows;
    const cnt = {};
    rows.forEach(r => { cnt[r.status] = (cnt[r.status] || 0) + 1; });
    overlay.querySelector('#sb-chips').innerHTML = Object.keys(STATUS_TXT).filter(k => cnt[k])
      .map(k => `<span class="sc-chip st-${k}">${cnt[k]} ${STATUS_TXT[k].toLowerCase()}</span>`).join('');
    overlay.querySelector('#sb-body').innerHTML = `<div class="sb-grid sb-gh"><div>Diminta (Clipboard)</div><div></div><div>Isi SET ${esc(ctx.kodeSet)}</div><div>Keputusan</div></div>`
      + rows.map((r, i) => {
        const opsi = (AKSI_BOLEH[r.status] || []);
        const sel = (r.status === 'substitusi' || r.status === 'beda_ukuran') && r.selisihMm != null ? `selisih ${cmCm(r.selisihMm)} cm` : '';
        const qtyWarn = r.setQty != null && r.inQty != null && r.setQty < r.inQty;
        return `<div class="sb-grid sb-row st-${r.status} aksi-${r.aksi}">
          <div>${r.status === 'hanya_set' ? '<div class="sc-cmp-kosong">tidak diminta</div>' : cell(r.inKode, r.inNama, '', r.inQty)}</div>
          <div class="sc-cmp-mid"><span class="sc-cmp-badge">${esc(STATUS_TXT[r.status] || r.status)}</span>${sel ? `<span class="sc-cmp-sel">${esc(sel)}</span>` : ''}</div>
          <div>${(r.status === 'hanya_input' || r.status === 'tidak_dikenal') ? '<div class="sc-cmp-kosong">tidak ada di SET</div>' : cell(r.setKode, r.setNama, '', r.setQty)}${qtyWarn ? '<div class="sc-cmp-qty warn">qty SET kurang dari diminta</div>' : ''}</div>
          <div class="sb-aksi">${opsi.length > 1 ? opsi.map(a => `<button type="button" class="sb-aksi-btn${r.aksi === a ? ' on' : ''}" data-aksi="${a}" data-i="${i}" aria-pressed="${r.aksi === a}">${AKSI_LABEL[a]}</button>`).join('') : '<span class="sc-cmp-kosong">—</span>'}</div>
        </div>`;
      }).join('');
    const d = ringkasDraft(rows), items = hitungDraft(rows);
    const bagian = [d.ganti && `${d.ganti} diganti`, d.tambah && `${d.tambah} ditambah`, d.buang && `${d.buang} dibuang`].filter(Boolean);
    overlay.querySelector('#sb-draft').innerHTML = `Draft SET baru: <b>${items.length}</b> item`
      + (bagian.length ? ` (${bagian.join(', ')} dari SET induk)` : ' (sama dengan SET induk)');
  }

  S.bukaBandingSet = async function bukaBandingSet(kodeSet) {
    const kodeList = [...clipMap().keys()];
    if (!kodeList.length) { S.showToast('Clipboard masih kosong — tambahkan item permintaan dulu.', 'error'); return; }
    ensureOverlay();
    overlay.classList.add('open');
    overlay.querySelector('#sb-title').textContent = 'Bandingkan dengan ' + kodeSet;
    overlay.querySelector('#sb-sub').textContent = `${kodeList.length} item di Clipboard`;
    overlay.querySelector('#sb-chips').innerHTML = '';
    overlay.querySelector('#sb-draft').textContent = '';
    overlay.querySelector('#sb-body').innerHTML = '<div class="sb-loading">Membandingkan…</div>';
    try {
      const r1 = await S.sesiFetch(`produk?kode_produk=eq.${encodeURIComponent(kodeSet)}&select=id,nama_produk&limit=1`);
      const p = (await r1.json())[0];
      if (!p) throw new Error('SET tidak ditemukan');
      // Toleransi/TC mengikuti pilihan di tab Cari SET kalau elemennya ada; default sama dengan tab itu.
      const tolEl = document.getElementById('setcari-tol'), tcEl = document.getElementById('setcari-tc-chk');
      const { data, error } = await S.rpc('bandingkan_input_set', {
        p_set_id: Number(p.id), kode_list: kodeList,
        p_toleransi_mm: tolEl ? Number(tolEl.value) : 5.01, p_lintas_tc: !!(tcEl && tcEl.checked)
      });
      if (error) throw new Error(error.message || 'Gagal membandingkan');
      ctx = { kodeSet, namaSet: p.nama_produk || '', rows: bangunBaris(data || [], clipMap()) };
      overlay.querySelector('#sb-sub').textContent = `${p.nama_produk || ''} · ${kodeList.length} item di Clipboard`;
      render();
    } catch (err) {
      overlay.querySelector('#sb-body').innerHTML = `<div class="sb-loading">Gagal: ${esc(err.message)}</div>`;
    }
  };
}